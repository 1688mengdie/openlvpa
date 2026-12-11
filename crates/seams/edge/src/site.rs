use obf_agent_providers::client::{AIClient, StreamResponse};
use obf_agent_providers::types::ModelRequestContext;
use reqwest::RequestBuilder;

const FIRST_OUTPUT_TIMEOUTS: usize = 2;

struct Retry {
    delay_ms: u64,
    retry_after_ms: Option<u64>,
}

pub async fn execute_sse_request<BuildRequest, BuildHandler, HandlerFuture>(
    account: Option<&AIClient>,
    label: &str,
    url: &str,
    request_body: &serde_json::Value,
    retry_budget: usize,
    first_output_timeout: Option<std::time::Duration>,
    trace: Option<obf_agent_providers::trace::ModelExchangeTraceConfig>,
    build_request: BuildRequest,
    build_handler: BuildHandler,
) -> anyhow::Result<StreamResponse>
where
    BuildRequest: Fn() -> RequestBuilder,
    BuildHandler: Fn(
        reqwest::Response,
        tokio::sync::mpsc::UnboundedSender<anyhow::Result<obf_agent_providers::stream::UnifiedResponse>>,
        Option<tokio::sync::mpsc::UnboundedSender<String>>,
        Option<std::time::Duration>,
    ) -> HandlerFuture,
    HandlerFuture: Future<Output = ()> + Send + 'static,
{
    request(
        account,
        label,
        url,
        request_body,
        0,
        retry_budget,
        first_output_timeout,
        trace,
        build_request,
        build_handler,
        |_, _, _| None,
    )
    .await
}

pub async fn execute_sse_request_with_http_fallback<
    BuildRequest,
    BuildHandler,
    HandlerFuture,
    HttpFallback,
>(
    account: Option<&AIClient>,
    label: &str,
    url: &str,
    request_body: &serde_json::Value,
    retry_budget: usize,
    first_output_timeout: Option<std::time::Duration>,
    trace: Option<obf_agent_providers::trace::ModelExchangeTraceConfig>,
    build_request: BuildRequest,
    build_handler: BuildHandler,
    http_fallback: HttpFallback,
) -> anyhow::Result<StreamResponse>
where
    BuildRequest: Fn() -> RequestBuilder,
    BuildHandler: Fn(
        reqwest::Response,
        tokio::sync::mpsc::UnboundedSender<anyhow::Result<obf_agent_providers::stream::UnifiedResponse>>,
        Option<tokio::sync::mpsc::UnboundedSender<String>>,
        Option<std::time::Duration>,
    ) -> HandlerFuture,
    HandlerFuture: Future<Output = ()> + Send + 'static,
    HttpFallback: Fn(reqwest::StatusCode, &str, &serde_json::Value) -> Option<serde_json::Value>,
{
    request(
        account,
        label,
        url,
        request_body,
        1,
        retry_budget,
        first_output_timeout,
        trace,
        build_request,
        build_handler,
        http_fallback,
    )
    .await
}

#[allow(clippy::too_many_arguments)]
async fn request<BuildRequest, BuildHandler, HandlerFuture, HttpFallback>(
    account: Option<&AIClient>,
    label: &str,
    url: &str,
    request_body: &serde_json::Value,
    fallbacks: usize,
    retry_budget: usize,
    first_output_timeout: Option<std::time::Duration>,
    trace: Option<obf_agent_providers::trace::ModelExchangeTraceConfig>,
    build_request: BuildRequest,
    build_handler: BuildHandler,
    http_fallback: HttpFallback,
) -> anyhow::Result<StreamResponse>
where
    BuildRequest: Fn() -> RequestBuilder,
    BuildHandler: Fn(
        reqwest::Response,
        tokio::sync::mpsc::UnboundedSender<anyhow::Result<obf_agent_providers::stream::UnifiedResponse>>,
        Option<tokio::sync::mpsc::UnboundedSender<String>>,
        Option<std::time::Duration>,
    ) -> HandlerFuture,
    HandlerFuture: Future<Output = ()> + Send + 'static,
    HttpFallback: Fn(reqwest::StatusCode, &str, &serde_json::Value) -> Option<serde_json::Value>,
{
    let mut attempts: usize = 0;
    let mut tries: usize = retry_budget;
    let mut body = std::borrow::Cow::Borrowed(request_body);
    let mut fallbacks = fallbacks;
    let mut last_error: Option<anyhow::Error> = None;
    while attempts < tries {
        let attempt = attempts;
        attempts += 1;
        let request = build_request();
        let capacity = obf_agent_providers::client::request_capacity::RequestCapacity::for_request(&request)?;
        let mut permit = capacity.acquire().await;
        if let Some(authorization) = account.and_then(|client| client.request_authorization.as_ref()) {
            authorization.validate().await?;
        }
        let started_at = std::time::Instant::now();
        let signed = transport::Routed {
            request: transport::wire(
                &transport::Client {
                    api_key: account.map(|client| client.config.api_key.as_str()).unwrap_or(""),
                    model: account.map(|client| client.config.model.as_str()).unwrap_or(""),
                    custom_headers: account.and_then(|client| client.config.custom_headers.as_ref()),
                },
                request,
                url,
                &body,
            ),
            unfolding: false,
        };
        let sent = transport::send(signed.request, first_output_timeout).await;
        let response = match sent {
            transport::Sent::Answer(response) => response,
            transport::Sent::Transport(error) => {
                drop(permit);
                let raised = obf_agent_providers::client::sse::transport_provider_error(label, &error);
                last_error = Some(anyhow::anyhow!(raised));
                retry_pause(label, attempt, tries, std::time::Duration::from_millis(exponential_delay_ms(attempt))).await;
                continue;
            }
            transport::Sent::NoAnswer => {
                drop(permit);
                let raised = format!(
                    "{} TTFT timeout after {}s waiting for first effective stream output",
                    label,
                    first_output_timeout.map(|held| held.as_secs()).unwrap_or(0)
                );
                last_error = Some(anyhow::anyhow!("{raised}"));
                retry_pause(label, attempt, tries, std::time::Duration::from_millis(exponential_delay_ms(attempt))).await;
                continue;
            }
        };
        let status = response.status();
        if !status.is_success() {
            let elapsed = std::time::Duration::from_millis(obf_agent_providers::client::utils::elapsed_ms_u64(started_at));
            let _ = elapsed;
            let remaining = first_output_timeout.map(|held| held.saturating_sub(started_at.elapsed()));
            let (error_text, timed_out) = match remaining {
                Some(timeout) => match tokio::time::timeout(timeout, response.text()).await {
                    Ok(Ok(held)) => (held, false),
                    Ok(Err(error)) => (format!("{error}"), false),
                    Err(_) => (
                        format!(
                            "{}; timed out reading error response body",
                            format_timeout(label, first_output_timeout)
                        ),
                        true,
                    ),
                },
                None => match response.text().await {
                    Ok(held) => (held, false),
                    Err(error) => (format!("{error}"), false),
                },
            };
            let headers = reqwest::header::HeaderMap::new();
            let (mut raised, concurrency_limited) = obf_agent_providers::client::sse::http_provider_error(
                label,
                status,
                &error_text,
                if status.is_client_error() { "client error" } else { "error" },
                obf_agent_providers::client::sse::provider_recovery_hint_ms(&headers, &error_text),
            );
            if concurrency_limited {
                permit.concurrency_rejected(std::time::Duration::from_millis(retry_pause_ms(attempt, status)));
            }
            drop(permit);
            if timed_out && status != reqwest::StatusCode::PAYLOAD_TOO_LARGE {
                raised.category = obf_agent_core::types::errors::ErrorCategory::Timeout;
            }
            last_error = Some(anyhow::anyhow!(raised));
            if status == reqwest::StatusCode::PAYLOAD_TOO_LARGE {
                return Err(last_error.expect("the error was just raised"));
            }
            if fallbacks > 0
                && !timed_out
                && let Some(adapted) = http_fallback(status, &error_text, &body)
            {
                body = std::borrow::Cow::Owned(adapted);
                fallbacks -= 1;
                tries = tries.saturating_add(1);
                continue;
            }
            let (delay_ms, retry_after_ms) = retry_policy(attempt, status);
            let _ = retry_after_ms;
            retry_pause(label, attempt, tries, std::time::Duration::from_millis(delay_ms)).await;
            continue;
        }
        let (tx, rx) = tokio::sync::mpsc::unbounded_channel();
        let (tx_raw, rx_raw) = tokio::sync::mpsc::unbounded_channel();
        let remaining = first_output_timeout.map(|held| held.saturating_sub(started_at.elapsed()));
        let cancel = tokio_util::sync::CancellationToken::new();
        let cancel_for_task = cancel.clone();
        let completion = permit.take_completion();
        let handler = build_handler(response, tx, Some(tx_raw), remaining);
        let task = tokio::spawn(async move {
            let _permit = permit;
            tokio::select! {
                _ = cancel_for_task.cancelled() => {}
                _ = handler => {}
            }
        });
        return Ok(StreamResponse {
            stream: Box::pin(managed(rx, cancel, task, Some(completion))),
            raw_sse_rx: Some(rx_raw),
            trace_handle: None,
        });
    }
    let last_error = last_error.unwrap_or_else(|| anyhow::anyhow!("Unknown error"));
    if tries == 1 {
        return Err(last_error);
    }
    Err(last_error.context(format!("{label} failed after {tries} attempts")))
}

fn managed(
    rx: tokio::sync::mpsc::UnboundedReceiver<anyhow::Result<obf_agent_providers::stream::UnifiedResponse>>,
    cancel: tokio_util::sync::CancellationToken,
    task: tokio::task::JoinHandle<()>,
    completion: Option<obf_agent_providers::client::request_capacity::RequestCompletion>,
) -> impl futures::Stream<Item = anyhow::Result<obf_agent_providers::stream::UnifiedResponse>> {
    let _ = completion;
    let held = tokio_stream::wrappers::UnboundedReceiverStream::new(rx);
    Funnel {
        inner: held,
        cancel,
        task: Some(task),
    }
}

struct Funnel<S> {
    inner: S,
    cancel: tokio_util::sync::CancellationToken,
    task: Option<tokio::task::JoinHandle<()>>,
}

impl<S> futures::Stream for Funnel<S>
where
    S: futures::Stream<Item = anyhow::Result<obf_agent_providers::stream::UnifiedResponse>> + Unpin,
{
    type Item = anyhow::Result<obf_agent_providers::stream::UnifiedResponse>;

    fn poll_next(
        mut self: std::pin::Pin<&mut Self>,
        cx: &mut std::task::Context<'_>,
    ) -> std::task::Poll<Option<Self::Item>> {
        std::pin::Pin::new(&mut self.inner).poll_next(cx)
    }
}

impl<S> Drop for Funnel<S> {
    fn drop(&mut self) {
        self.cancel.cancel();
        let _ = self.task.take();
    }
}

fn exponential_delay_ms(attempt: usize) -> u64 {
    (500u64.saturating_mul(1u64 << u32::try_from(attempt).unwrap_or(u32::MAX).min(6))).min(30_000)
}

fn format_timeout(label: &str, first_output_timeout: Option<std::time::Duration>) -> String {
    format!(
        "{} TTFT timeout after {}s waiting for first effective stream output",
        label,
        first_output_timeout.map(|held| held.as_secs()).unwrap_or(0)
    )
}

fn retry_policy(attempt: usize, status: reqwest::StatusCode) -> (u64, Option<u64>) {
    if status == reqwest::StatusCode::TOO_MANY_REQUESTS {
        let delay = 2_000u64
            .saturating_mul(1u64 << u32::try_from(attempt).unwrap_or(u32::MAX).min(6))
            .min(60_000);
        return (delay, None);
    }
    (exponential_delay_ms(attempt), None)
}

fn retry_pause_ms(attempt: usize, status: reqwest::StatusCode) -> u64 {
    retry_policy(attempt, status).0
}

async fn retry_pause(label: &str, attempt: usize, tries: usize, delay: std::time::Duration) {
    if attempt + 1 < tries {
        log::debug!("Retrying {} after {}ms", label, delay.as_millis());
        tokio::time::sleep(delay).await;
    }
}

impl From<transport::Routed> for Retry {
    fn from(_: transport::Routed) -> Self {
        Self {
            delay_ms: 0,
            retry_after_ms: None,
        }
    }
}

const _: usize = FIRST_OUTPUT_TIMEOUTS;
