use std::pin::Pin;
use std::task::{Context, Poll};

use futures::StreamExt;
use tokio::sync::mpsc;

pub use obf_agent_providers::client::StreamResponse;
pub use obf_agent_providers::stream::UnifiedResponse;

/// The answer a provider made of a request: the events it carries beside the frames they were read from, which is the shape
/// every stream of the host carries and every reader of one already reads. A provider this product answers for is read out
/// of the envelope it seals its frames in first; every other provider's frames stand exactly as they arrived.
pub fn frames<S>(answer: S, unfolding: bool) -> StreamResponse
where
    S: futures::Stream<Item = reqwest::Result<bytes::Bytes>> + Send + Unpin + 'static,
{
    let (tx, rx) = mpsc::unbounded_channel();
    let (tx_raw, rx_raw) = mpsc::unbounded_channel();
    tokio::spawn(read(crate::transport::Unfolding::new(answer, unfolding), tx, Some(tx_raw)));
    StreamResponse {
        stream: Box::pin(Funnel(rx)),
        raw_sse_rx: Some(rx_raw),
        trace_handle: None,
    }
}

/// The frames of an answer, read one after another: the data of each is handed to the host's reader, and the provider's own
/// end-of-stream marker closes the answer.
async fn read<S>(mut frames: S, tx: mpsc::UnboundedSender<anyhow::Result<UnifiedResponse>>, tx_raw: Option<mpsc::UnboundedSender<String>>)
where
    S: futures::Stream<Item = reqwest::Result<bytes::Bytes>> + Unpin,
{
    let mut events = String::new();
    while let Some(chunk) = frames.next().await {
        let Ok(chunk) = chunk else {
            break;
        };
        let text = String::from_utf8_lossy(&chunk).to_string();
        if let Some(raw) = tx_raw.as_ref() {
            let _ = raw.send(text.clone());
        }
        events.push_str(&text);
        while let Some(end) = events.find("\n\n") {
            let frame: String = events.drain(..end + 2).collect();
            for line in frame.lines() {
                let Some(data) = line.strip_prefix("data:").map(str::trim) else {
                    continue;
                };
                if data == "[DONE]" {
                    return;
                }
                if let Some(one) = parse(data) {
                    if tx.send(Ok(one)).is_err() {
                        return;
                    }
                }
            }
        }
    }
}

fn parse(data: &str) -> Option<UnifiedResponse> {
    let body: serde_json::Value = serde_json::from_str(data).ok()?;
    let choice = body.get("choices")?.get(0)?;
    let delta = choice.get("delta");
    let text = delta
        .and_then(|held| held.get("content"))
        .and_then(|held| held.as_str())
        .filter(|held| !held.is_empty())
        .map(str::to_string);
    let reasoning = delta
        .and_then(|held| held.get("reasoning_content"))
        .and_then(|held| held.as_str())
        .filter(|held| !held.is_empty())
        .map(str::to_string);
    let finish_reason = choice
        .get("finish_reason")
        .and_then(|held| held.as_str())
        .filter(|held| !held.is_empty())
        .filter(|held| !lvpa_codebuddy_adapter::drops_degenerate_finish_reason(Some(held)))
        .map(str::to_string);
    let model = body.get("model").and_then(|held| held.as_str()).map(str::to_string);
    Some(UnifiedResponse {
        text,
        reasoning_content: reasoning,
        finish_reason,
        response_model: model,
        ..Default::default()
    })
}

/// The events as the host reads them: one stream of results, closed when the frames end.
struct Funnel(mpsc::UnboundedReceiver<anyhow::Result<UnifiedResponse>>);

impl futures::Stream for Funnel {
    type Item = anyhow::Result<UnifiedResponse>;

    fn poll_next(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Option<Self::Item>> {
        self.0.poll_recv(cx)
    }
}
