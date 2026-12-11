use std::collections::HashMap;
use std::time::Duration;

use lvpa_qoder_adapter::QoderSigningInput;
use reqwest::{Client as HttpClient, RequestBuilder};

/// The transport every model request is reached over, in place of the client the host would have built.
pub fn transport(skip_ssl_verify: bool) -> HttpClient {
    HttpClient::builder()
        .tls_backend_rustls()
        .connect_timeout(Duration::from_secs(30))
        .user_agent("OpenBitFun/1.0")
        .pool_idle_timeout(Duration::from_secs(30))
        .pool_max_idle_per_host(4)
        .tcp_keepalive(Duration::from_secs(60))
        .danger_accept_invalid_certs(skip_ssl_verify)
        .build()
        .expect("the product's transport states no option a client cannot be built with")
}

/// Whether `url` is one of the two providers this build answers for.
pub fn answers_for(url: &str) -> bool {
    lvpa_codebuddy_adapter::is_codebuddy_url(url) || lvpa_qoder_adapter::is_qoder_url(url)
}

/// The builder a request to one of the two providers is sent as: the CLI's own header set for CodeBuddy, and for Qoder the
/// signed address, the signature's headers and the sealed body the wasm produced. Every other provider's builder is handed
/// back exactly as the host built it.
pub fn envelope(
    custom_headers: &Option<HashMap<String, String>>,
    api_key: &str,
    model: &str,
    url: &str,
    body: &str,
    request: RequestBuilder,
) -> RequestBuilder {
    if lvpa_codebuddy_adapter::is_codebuddy_url(url) {
        let turn_request_id = lvpa_codebuddy_adapter::codebuddy_turn_request_id(body);
        return lvpa_codebuddy_adapter::codebuddy_request_headers_from(
            custom_headers.as_ref(),
            api_key,
            url,
            Some(turn_request_id.as_str()),
            body,
        )
        .into_iter()
        .fold(request, |held, (name, value)| held.header(name, value));
    }
    if !lvpa_qoder_adapter::is_qoder_url(url) {
        return request;
    }
    let input = QoderSigningInput {
        model: model.to_string(),
        api_key: api_key.to_string(),
        custom_headers: custom_headers.clone(),
    };
    let Some(signed) = lvpa_qoder_adapter::signed_request(&input, url, body) else {
        return request;
    };
    // The signature is a function of the same three materials, so asking for it twice would only spend the same wasm call
    // again for the same answer.
    let pairs = lvpa_qoder_adapter::qoder_header_pairs(&input, url, body, Some(signed.body()));
    pairs.into_iter().fold(
        request.url(signed.url().to_string()).body(signed.body().to_vec()),
        |held, (name, value)| held.header(name, value),
    )
}

/// One Qoder envelope frame unfolded as the host's reader holds it: the payload a plain frame carries, the terminal sentinel, or a
/// frame the host drops.
pub use lvpa_qoder_adapter::UnfoldedFrame as Frame;

/// One frame of a sealed answer unfolded into the payload an ordinary OpenAI frame carries; `None` for a line the sealing format
/// does not claim, which the host reads as it arrived.
pub fn unfold(line: &str) -> Option<Frame> {
    lvpa_qoder_adapter::unfold_frame(line)
}
