/// The answer a provider made of a request: the events it carries beside the frames they were read from, which is the shape
/// every stream of the host carries and every reader of one already reads.
pub fn read_stream(frames: impl futures::Stream<Item = reqwest::Result<bytes::Bytes>> + Send + Unpin + 'static, unfolding: bool) -> obf_agent_providers::client::StreamResponse {
    lvpa_edge::stream::frames(frames, unfolding)
}
