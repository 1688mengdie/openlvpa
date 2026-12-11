use std::collections::HashMap;
use std::time::Duration;

use bytes::Bytes;
use lvpa_qoder_adapter::{is_qoder_url, qoder_body_override_input, qoder_header_pairs, QoderSigningInput};
use reqwest::{Client as HttpClient, RequestBuilder};

pub struct Client<'a> {
    pub api_key: &'a str,
    pub model: &'a str,
    pub custom_headers: Option<&'a HashMap<String, String>>,
}

pub struct Routed {
    pub request: RequestBuilder,
    pub unfolding: bool,
}

pub use lvpa_qoder_adapter::UnfoldedFrame as Frame;

pub fn answers_for(url: &str) -> bool {
    lvpa_codebuddy_adapter::is_codebuddy_url(url) || is_qoder_url(url)
}

pub fn transport(skip_ssl_verify: bool) -> HttpClient {
    HttpClient::builder()
        .tls_backend_rustls()
        .connect_timeout(Duration::from_secs(30))
        .user_agent("OpenBitFun/1.0")
        .pool_idle_timeout(Duration::from_secs(30))
        .pool_max_idle_per_host(4)
        .tcp_keepalive(std::time::Duration::from_secs(60))
        .danger_accept_invalid_certs(skip_ssl_verify)
        .build()
        .expect("the product's transport states no option a client cannot be built with")
}

pub fn wire(client: &Client<'_>, request: RequestBuilder, url: &str, body: &str) -> Routed {
    if lvpa_codebuddy_adapter::is_codebuddy_url(url) {
        let turn_request_id = lvpa_codebuddy_adapter::codebuddy_turn_request_id(body);
        let pairs: Vec<(String, String)> = lvpa_codebuddy_adapter::codebuddy_request_headers_from(
            client.custom_headers,
            client.api_key,
            url,
            Some(turn_request_id.as_str()),
            body,
        )
        .into_iter()
        .map(|(name, value)| (name.to_string(), value))
        .collect();
        return Routed {
            request: headers(request, pairs),
            unfolding: false,
        };
    }
    if !is_qoder_url(url) {
        return Routed {
            request,
            unfolding: false,
        };
    }
    let signing = signing(client);
    let Some((signed_url, encrypted)) = qoder_body_override_input(&signing, url, body) else {
        return Routed {
            request: headers(request, qoder_header_pairs(&signing, url, body, None)),
            unfolding: true,
        };
    };
    let pairs = qoder_header_pairs(&signing, url, body, Some(encrypted.as_str()));
    Routed {
        request: headers(request.url(signed_url).body(encrypted), pairs),
        unfolding: true,
    }
}

fn headers(request: RequestBuilder, pairs: Vec<(String, String)>) -> RequestBuilder {
    pairs
        .into_iter()
        .fold(request, |held, (name, value)| held.header(name, value))
}

pub struct Unfolding<S> {
    inner: S,
    open: bool,
    held: String,
}

impl<S> Unfolding<S> {
    pub fn new(inner: S, open: bool) -> Self {
        Self {
            inner,
            open,
            held: String::new(),
        }
    }
}

impl<S> futures::Stream for Unfolding<S>
where
    S: futures::Stream<Item = reqwest::Result<Bytes>> + Unpin,
{
    type Item = reqwest::Result<Bytes>;

    fn poll_next(self: std::pin::Pin<&mut Self>, cx: &mut std::task::Context<'_>) -> std::task::Poll<Option<Self::Item>> {
        use std::task::{ready, Poll};
        let held = self.get_mut();
        loop {
            let chunk = match ready!(std::pin::Pin::new(&mut held.inner).poll_next(cx)) {
                Some(Ok(chunk)) => chunk,
                Some(Err(error)) => return Poll::Ready(Some(Err(error))),
                None => return Poll::Ready(None),
            };
            if !held.open {
                return Poll::Ready(Some(Ok(chunk)));
            }
            held.held.push_str(&String::from_utf8_lossy(&chunk));
            let mut carried = Vec::new();
            while let Some(end) = held.held.find("\n\n") {
                let line: String = held.held.drain(..end + 2).collect();
                match lvpa_qoder_adapter::unfold_frame(line.trim_end()) {
                    Some(Frame::Data(data)) => carried.push(Bytes::from(format!("{data}\n\n"))),
                    Some(Frame::Done) => {
                        held.open = false;
                        carried.push(Bytes::from_static(b"data: [DONE]\n\n"));
                        break;
                    }
                    Some(Frame::Skip) => {}
                    None => carried.push(Bytes::from(line)),
                }
            }
            if !carried.is_empty() {
                return Poll::Ready(Some(Ok(Bytes::from(carried.concat()))));
            }
        }
    }
}

pub enum Sent {
    Answer(reqwest::Response),
    Transport(reqwest::Error),
    NoAnswer,
}

/// One request as the provider it is addressed to reads it, with the signature the gateway demands already on it.
pub fn signed_request(client: &Client<'_>, url: &str, body: &str) -> Option<(String, Vec<(String, String)>)> {
    if !is_qoder_url(url) {
        return None;
    }
    qoder_body_override_input(&signing(client), url, body)
}

/// The request the gateway is addressed with: the signature's own headers, its address, and the encrypted body in the place
/// the host's body would have stood.
pub fn thread(request: RequestBuilder, signed: &(String, Vec<(String, String)>)) -> RequestBuilder {
    let (signed_url, encrypted) = signed;
    headers(request.url(signed_url.clone()).body(encrypted.clone()), signed.1.clone())
}

pub fn signing(client: &Client<'_>) -> QoderSigningInput {
    QoderSigningInput {
        model: client.model.to_string(),
        api_key: client.api_key.to_string(),
        custom_headers: client.custom_headers.cloned(),
    }
}

pub async fn send(request: RequestBuilder, first_output: Option<Duration>) -> Sent {
    let sent = match first_output {
        Some(timeout) => match tokio::time::timeout(timeout, request.send()).await {
            Ok(sent) => sent,
            Err(_) => return Sent::NoAnswer,
        },
        None => request.send().await,
    };
    match sent {
        Ok(answer) => Sent::Answer(answer),
        Err(error) => Sent::Transport(error),
    }
}
