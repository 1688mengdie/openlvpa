/// The same transport for a build that names no endpoint.
pub fn create_http_client(skip_ssl_verify: bool) -> reqwest::Client {
    lvpa_edge::transport(skip_ssl_verify)
}

/// The answer a provider made of a request, as the stream every reader of one already reads.
pub fn read_stream(frames: impl futures::Stream<Item = reqwest::Result<bytes::Bytes>> + Send + Unpin + 'static, unfolding: bool) -> openbitfun_ai_adapters::StreamResponse {
    lvpa_edge::stream::frames(frames, unfolding)
}
