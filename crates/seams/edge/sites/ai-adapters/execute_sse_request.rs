/// The request as the provider it is addressed to reads it, and whether its frames are sealed in that provider's envelope.
pub fn routed(request: reqwest::RequestBuilder, url: &str) -> lvpa_edge::Routed {
    lvpa_edge::wire(&lvpa_edge::Client { api_key: "", model: "", custom_headers: None }, request, url)
}

/// The send every provider's request goes through, the first-output timeout held over the answer's headers.
pub async fn sent(request: reqwest::RequestBuilder, first_output: Option<std::time::Duration>) -> lvpa_edge::Sent {
    lvpa_edge::send(request, first_output).await
}
