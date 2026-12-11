use std::collections::HashMap;
use std::pin::Pin;
use std::task::{ready, Context, Poll};
use std::time::Duration;

use bytes::Bytes;
use lvpa_qoder_adapter::{is_qoder_url, qoder_header_pairs, unfold_frame, QoderSigningInput};
use reqwest::{Client as HttpClient, RequestBuilder};

pub mod stream;

/// The client facts a request carries: the key it authenticates with, the model it names, the body it sends, and the headers
/// the configuration states.
pub struct Client<'a> {
    pub api_key: &'a str,
    pub model: &'a str,
    pub body: &'a str,
    pub custom_headers: Option<&'a HashMap<String, String>>,
}

/// One request as the provider it is addressed to reads it, and whether its answer is sealed in that provider's envelope.
pub struct Routed {
    pub request: RequestBuilder,
    pub unfolding: bool,
}

/// One frame of a stream a provider this product answers for carries: the payload the envelope holds, the end of the
/// stream, and a frame that carries nothing.
pub use lvpa_qoder_adapter::UnfoldedFrame as Frame;

/// Whether a provider this product answers for is the one the request is addressed to.
pub fn answers_for(url: &str) -> bool {
    lvpa_codebuddy_adapter::is_codebuddy_url(url) || is_qoder_url(url)
}

/// The one transport every request of the product goes through, on the flags the host states of it: the bounds the host's
/// own client carries, and the certificate check only where the host states that it stands off.
pub fn transport(skip_ssl_verify: bool) -> HttpClient {
    HttpClient::builder()
        .connect_timeout(Duration::from_secs(30))
        .pool_idle_timeout(Duration::from_secs(30))
        .tcp_keepalive(Duration::from_secs(60))
        .danger_accept_invalid_certs(skip_ssl_verify)
        .build()
        .expect("the product's transport states no option a client cannot be built with")
}

/// The request as the provider it is addressed to reads it: every header the provider states of its own, which stand beside
/// the ones the host already set, and the address its gateway answers on. Every other provider's request stands as it is.
pub fn wire(client: &Client<'_>, request: RequestBuilder, url: &str) -> Routed {
    if lvpa_codebuddy_adapter::is_codebuddy_url(url) {
        let turn_request_id = lvpa_codebuddy_adapter::codebuddy_turn_request_id(client.body);
        let pairs = lvpa_codebuddy_adapter::codebuddy_request_headers_from(
            client.custom_headers,
            client.api_key,
            url,
            Some(turn_request_id.as_str()),
            client.body,
        );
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
    let signing = QoderSigningInput {
        model: client.model.to_string(),
        api_key: client.api_key.to_string(),
        custom_headers: client.custom_headers.cloned(),
    };
    let Some((signed_url, encrypted)) = lvpa_qoder_adapter::qoder_body_override_input(&signing, url, client.body) else {
        return Routed {
            request: headers(
                request,
                qoder_header_pairs(&signing, url, client.body, None),
            ),
            unfolding: true,
        };
    };
    let pairs = qoder_header_pairs(&signing, url, client.body, Some(encrypted.as_str()));
    Routed {
        request: headers(request.url(signed_url).body(encrypted), pairs),
        unfolding: true,
    }
}

fn headers(request: RequestBuilder, pairs: Vec<(&'static str, String)>) -> RequestBuilder {
    pairs
        .into_iter()
        .fold(request, |held, (name, value)| held.header(name, value))
}

/// The frames a stream of a provider this product answers for carries, read out of the envelope the gateway seals them in,
/// and every frame of every other provider handed on as it stands.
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

    fn poll_next(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Option<Self::Item>> {
        let held = self.get_mut();
        loop {
            let chunk = match ready!(Pin::new(&mut held.inner).poll_next(cx)) {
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
                match unfold_frame(line.trim_end()) {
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

/// What one send came back with, each shape the host already reads.
pub enum Sent {
    Answer(reqwest::Response),
    Transport(reqwest::Error),
    NoAnswer,
}

/// The send every request of the product makes, the first-output timeout held over the answer's headers.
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
