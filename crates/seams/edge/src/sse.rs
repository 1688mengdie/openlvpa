use std::borrow::Cow;
use std::future::Future;
use std::pin::Pin;
use std::task::{Context, Poll};
use std::time::Duration;

use anyhow::{anyhow, Result};
use chrono::{DateTime, Utc};
use obf_agent_core::stream::ToolCallCompletion;
use obf_agent_core::types::errors::ErrorCategory;
use obf_agent_providers::client::request_capacity::{RequestCapacity, RequestCompletion};
use obf_agent_providers::client::utils::elapsed_ms_u64;
use obf_agent_providers::client::{sse as host_sse, AIClient, StreamResponse};
use obf_agent_providers::stream::UnifiedResponse;
use obf_agent_providers::trace::{ModelExchangeRequestAttempt, ModelExchangeTraceConfig};
use reqwest::header::{HeaderMap, RETRY_AFTER};
use reqwest::{RequestBuilder, StatusCode};
use tokio::sync::mpsc;
use tokio::task::JoinHandle;
use tokio_stream::wrappers::UnboundedReceiverStream;
use tokio_util::sync::CancellationToken;

use crate::transport::{self, Client, Sent};

pub use obf_agent_providers::client::sse::{
    http_provider_error, provider_recovery_hint_ms, transport_provider_error,
};

const BASE_RETRY_DELAY_MS: u64 = 500;
const RATE_LIMIT_BASE_RETRY_DELAY_MS: u64 = 2_000;
const MAX_EXPONENTIAL_DELAY_MS: u64 = 30_000;
const MAX_RETRY_EXPONENT_SHIFT: u32 = 6;
const MAX_RETRY_AFTER_DELAY_MS: u64 = 60_000;
const MAX_PROVIDER_RECOVERY_HINT_MS: u64 = 8 * 24 * 60 * 60 * 1000;

enum StreamSendOutcome {
    Response(reqwest::Response),
    Transport(reqwest::Error),
    TtftTimeout,
}

async fn send_stream_request(
    face: &Client<'_>,
    request: RequestBuilder,
    url: &str,
    request_body: &serde_json::Value,
    ttft_timeout: Option<Duration>,
) -> StreamSendOutcome {
    let ordered = crate::body::ordered_text(request_body);
    let signed = transport::signed_request(face, url, &ordered);
    let sent = match &signed {
        Some(signed) => transport::send(transport::thread(request, signed), ttft_timeout).await,
        None => transport::send(transport::wire(face, request, url, &ordered).request, ttft_timeout).await,
    };
    match sent {
        Sent::Answer(response) => StreamSendOutcome::Response(response),
        Sent::Transport(error) => StreamSendOutcome::Transport(error),
        Sent::NoAnswer => StreamSendOutcome::TtftTimeout,
    }
}

fn format_ttft_timeout_error(label: &str, ttft_timeout: Option<Duration>) -> String {
    format!(
        "{} TTFT timeout after {}s waiting for first effective stream output",
        label,
        ttft_timeout.map(|timeout| timeout.as_secs()).unwrap_or(0)
    )
}

fn remaining_ttft_timeout(started_at: std::time::Instant, ttft_timeout: Option<Duration>) -> Option<Duration> {
    ttft_timeout.map(|timeout| timeout.saturating_sub(started_at.elapsed()))
}

fn exponential_retry_delay_ms(attempt: usize) -> u64 {
    let shift = u32::try_from(attempt).unwrap_or(u32::MAX).min(MAX_RETRY_EXPONENT_SHIFT);
    BASE_RETRY_DELAY_MS
        .saturating_mul(1u64 << shift)
        .min(MAX_EXPONENTIAL_DELAY_MS)
}

fn rate_limit_retry_delay_ms(attempt: usize) -> u64 {
    let shift = u32::try_from(attempt).unwrap_or(u32::MAX).min(MAX_RETRY_EXPONENT_SHIFT);
    RATE_LIMIT_BASE_RETRY_DELAY_MS
        .saturating_mul(1u64 << shift)
        .min(MAX_RETRY_AFTER_DELAY_MS)
}

fn retry_after_hint_ms(headers: &HeaderMap) -> Option<u64> {
    let value = headers.get(RETRY_AFTER)?.to_str().ok()?.trim();
    if let Ok(seconds) = value.parse::<u64>() {
        return Some(seconds.saturating_mul(1000).min(MAX_PROVIDER_RECOVERY_HINT_MS));
    }
    let retry_at = DateTime::parse_from_rfc2822(value).ok()?.with_timezone(&Utc);
    Some(delay_until_ms(retry_at.timestamp(), Utc::now().timestamp()))
}

fn delay_until_ms(at: i64, now: i64) -> u64 {
    u64::try_from(at.saturating_sub(now).max(0))
        .unwrap_or(0)
        .saturating_mul(1000)
        .min(MAX_PROVIDER_RECOVERY_HINT_MS)
}

fn body_recovery_hint_ms(body: &str, now: i64) -> Option<u64> {
    let value: serde_json::Value = serde_json::from_str(body).ok()?;
    let error = value.get("error").unwrap_or(&value);
    if let Some(at) = error.get("resets_at").and_then(serde_json::Value::as_i64) {
        return (at > now).then(|| delay_until_ms(at, now));
    }
    error
        .get("resets_in_seconds")
        .and_then(serde_json::Value::as_u64)
        .filter(|seconds| *seconds > 0)
        .map(|seconds| seconds.saturating_mul(1000).min(MAX_PROVIDER_RECOVERY_HINT_MS))
}

fn recovery_hint_ms(headers: &HeaderMap, body: &str) -> Option<u64> {
    retry_after_hint_ms(headers).max(body_recovery_hint_ms(body, Utc::now().timestamp()))
}

fn retry_after_delay_ms(headers: &HeaderMap) -> Option<u64> {
    retry_after_hint_ms(headers).map(|delay| delay.min(MAX_RETRY_AFTER_DELAY_MS))
}

fn retry_delay_ms(attempt: usize, headers: &HeaderMap, status: StatusCode) -> u64 {
    let fallback = if status == StatusCode::TOO_MANY_REQUESTS {
        rate_limit_retry_delay_ms(attempt)
    } else {
        exponential_retry_delay_ms(attempt)
    };
    match retry_after_delay_ms(headers) {
        Some(retry_after) if status == StatusCode::TOO_MANY_REQUESTS => {
            retry_after.max(fallback).min(MAX_RETRY_AFTER_DELAY_MS)
        }
        Some(retry_after) if retry_after > 0 => retry_after,
        Some(_) | None => fallback,
    }
}

struct ManagedResponseStream {
    inner: UnboundedReceiverStream<Result<UnifiedResponse>>,
    handler_cancel: CancellationToken,
    handler_task: Option<JoinHandle<()>>,
    completion: Option<RequestCompletion>,
    normal_completion: bool,
}

impl ManagedResponseStream {
    fn new(
        rx: mpsc::UnboundedReceiver<Result<UnifiedResponse>>,
        handler_cancel: CancellationToken,
        handler_task: JoinHandle<()>,
        completion: Option<RequestCompletion>,
    ) -> Self {
        Self {
            inner: UnboundedReceiverStream::new(rx),
            handler_cancel,
            handler_task: Some(handler_task),
            completion,
            normal_completion: false,
        }
    }
}

impl futures::Stream for ManagedResponseStream {
    type Item = Result<UnifiedResponse>;

    fn poll_next(mut self: std::pin::Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Option<Self::Item>> {
        let next = std::pin::Pin::new(&mut self.inner).poll_next(cx);
        match &next {
            Poll::Ready(Some(Ok(chunk))) => {
                if let Some(completion) = chunk.tool_call_completion {
                    if matches!(
                        completion,
                        ToolCallCompletion::NormalToolUse | ToolCallCompletion::NormalNoToolUse
                    ) {
                        self.normal_completion = true;
                    } else {
                        self.completion.take();
                    }
                }
            }
            Poll::Ready(Some(Err(_))) => {
                self.completion.take();
            }
            Poll::Ready(None) => {
                let handler_succeeded = match self.handler_task.as_mut() {
                    Some(task) => match std::pin::Pin::new(task).poll(cx) {
                        Poll::Pending => return Poll::Pending,
                        Poll::Ready(result) => result.is_ok(),
                    },
                    None => false,
                };
                self.handler_task.take();
                if let Some(completion) = self.completion.take()
                    && self.normal_completion
                    && handler_succeeded
                    && !self.handler_cancel.is_cancelled()
                {
                    completion.succeeded();
                }
            }
            Poll::Pending => {}
        }
        next
    }
}

impl Drop for ManagedResponseStream {
    fn drop(&mut self) {
        self.handler_cancel.cancel();
        let _ = self.handler_task.take();
    }
}

pub(crate) async fn execute_sse_request<BuildRequest, BuildHandler, HandlerFuture>(
    account_client: Option<&AIClient>,
    label: &str,
    url: &str,
    request_body: &serde_json::Value,
    max_tries: usize,
    ttft_timeout: Option<Duration>,
    trace: Option<ModelExchangeTraceConfig>,
    build_request: BuildRequest,
    build_handler: BuildHandler,
) -> Result<StreamResponse>
where
    BuildRequest: Fn() -> RequestBuilder,
    BuildHandler: Fn(
        reqwest::Response,
        mpsc::UnboundedSender<Result<UnifiedResponse>>,
        Option<mpsc::UnboundedSender<String>>,
        Option<Duration>,
    ) -> HandlerFuture,
    HandlerFuture: Future<Output = ()> + Send + 'static,
{
    execute_sse_request_with_http_fallback(
        account_client,
        label,
        url,
        request_body,
        max_tries,
        ttft_timeout,
        trace,
        build_request,
        build_handler,
        |_, _, _| None,
    )
    .await
}

pub(crate) async fn execute_sse_request_with_http_fallback<
    BuildRequest,
    BuildHandler,
    HandlerFuture,
    HttpFallback,
>(
    account_client: Option<&AIClient>,
    label: &str,
    url: &str,
    request_body: &serde_json::Value,
    mut max_tries: usize,
    ttft_timeout: Option<Duration>,
    trace: Option<ModelExchangeTraceConfig>,
    build_request: BuildRequest,
    build_handler: BuildHandler,
    http_fallback: HttpFallback,
) -> Result<StreamResponse>
where
    BuildRequest: Fn() -> RequestBuilder,
    BuildHandler: Fn(
        reqwest::Response,
        mpsc::UnboundedSender<Result<UnifiedResponse>>,
        Option<mpsc::UnboundedSender<String>>,
        Option<Duration>,
    ) -> HandlerFuture,
    HandlerFuture: Future<Output = ()> + Send + 'static,
    HttpFallback: Fn(StatusCode, &str, &serde_json::Value) -> Option<serde_json::Value>,
{
        let face = Client {
            api_key: account_client.map(|client| client.config.api_key.as_str()).unwrap_or(""),
            model: account_client.map(|client| client.config.model.as_str()).unwrap_or(""),
            custom_headers: account_client.and_then(|client| client.config.custom_headers.as_ref()),
        };
        let mut last_error = None;
        let mut request_body = Cow::Borrowed(request_body);
        let mut fallback_used = false;
        let mut attempts = 0;
        while attempts < max_tries {
            let attempt = attempts;
            attempts += 1;
            let request = build_request();
            let capacity = RequestCapacity::for_request(&request)?;
            let queue_started_at = std::time::Instant::now();
            let mut request_permit = capacity.acquire().await;
            if let Some(authorization) = account_client.and_then(|client| client.request_authorization.as_ref()) {
                authorization.validate().await?;
            }
            let queue_wait_ms = elapsed_ms_u64(queue_started_at);
            if queue_wait_ms > 0 {
                log::debug!("{label} request admission queue released: queue_wait_ms={queue_wait_ms}");
            }
            let trace_handle = if let Some(trace) = trace.as_ref() {
                trace
                    .sink
                    .request_attempt_started(&ModelExchangeRequestAttempt {
                        request_url: url.to_string(),
                        request_body: trace.capture_request_body.then(|| request_body.as_ref().clone()),
                        attempt_number: attempt + 1,
                        round_attempt: trace.round_attempt().cloned(),
                    })
                    .await
            } else {
                None
            };
            let request_start_time = std::time::Instant::now();
            let send_outcome = send_stream_request(&face, request, url, &request_body, ttft_timeout).await;

            let response = match send_outcome {
                StreamSendOutcome::Response(resp) => {
                    let connect_time = elapsed_ms_u64(request_start_time);
                    let status = resp.status();
                    let http_version = resp.version();
                    let headers = resp.headers().clone();
                    if status.is_success() {
                        log::debug!(
                            "{label} request connected: {connect_time}ms, status: {status}, protocol: {http_version:?}, transport_attempt: {}/{max_tries}",
                            attempt + 1
                        );
                        resp
                    } else {
                        let read_error_body = async {
                            resp.text()
                                .await
                                .unwrap_or_else(|e| format!("Failed to read error response: {e}"))
                        };
                        let (error_text, error_body_timed_out) =
                            match remaining_ttft_timeout(request_start_time, ttft_timeout) {
                                Some(timeout) => match tokio::time::timeout(timeout, read_error_body).await {
                                    Ok(body) => (body, false),
                                    Err(_) => (
                                        format!(
                                            "{}; timed out reading error response body",
                                            format_ttft_timeout_error(label, ttft_timeout)
                                        ),
                                        true,
                                    ),
                                },
                                None => (read_error_body.await, false),
                            };
                        let error_kind = if status.is_client_error() { "client error" } else { "error" };
                        let (mut provider_error, concurrency_limited) = host_sse::http_provider_error(
                            label,
                            status,
                            &error_text,
                            error_kind,
                            recovery_hint_ms(&headers, &error_text),
                        );
                        let retry_status = if provider_error.category == ErrorCategory::RateLimit {
                            StatusCode::TOO_MANY_REQUESTS
                        } else {
                            status
                        };
                        if concurrency_limited {
                            request_permit.concurrency_rejected(Duration::from_millis(retry_delay_ms(
                                attempt,
                                &headers,
                                retry_status,
                            )));
                            log::warn!("{label} provider concurrency limit reached; subsequent requests will wait for stream capacity");
                        }
                        drop(request_permit);
                        if error_body_timed_out && status != StatusCode::PAYLOAD_TOO_LARGE {
                            provider_error.category = ErrorCategory::Timeout;
                        }
                        let error = anyhow!(provider_error);
                        log::warn!(
                            "{label} request failed: {connect_time}ms, transport_attempt {}/{max_tries}, error: {error}",
                            attempt + 1
                        );
                        if let Some(trace) = trace.as_ref() {
                            trace
                                .sink
                                .request_attempt_failed(trace_handle.as_ref(), &error.to_string())
                                .await;
                        }
                        if status == StatusCode::PAYLOAD_TOO_LARGE {
                            return Err(error);
                        }
                        last_error = Some(error);
                        if !fallback_used
                            && !error_body_timed_out
                            && let Some(adapted_body) = http_fallback(status, &error_text, &request_body)
                        {
                            request_body = Cow::Owned(adapted_body);
                            fallback_used = true;
                            max_tries = max_tries.saturating_add(1);
                            log::warn!("{label} retrying with provider compatibility fallback after HTTP {status}");
                            continue;
                        }
                        if attempt < max_tries - 1 {
                            let delay_ms = retry_delay_ms(attempt, &headers, retry_status);
                            log::debug!(
                                "Retrying {label} after {delay_ms}ms (transport_attempt {}, status {status})",
                                attempt + 2
                            );
                            tokio::time::sleep(Duration::from_millis(delay_ms)).await;
                        }
                        continue;
                    }
                }
                StreamSendOutcome::Transport(e) => {
                    drop(request_permit);
                    let connect_time = request_start_time.elapsed().as_millis();
                    let provider_error = host_sse::transport_provider_error(label, &e);
                    let error_msg = provider_error.message.clone();
                    let error = anyhow!(provider_error);
                    log::warn!(
                        "{label} request failed: {connect_time}ms, transport_attempt {}/{max_tries}, error: {error_msg}",
                        attempt + 1
                    );
                    last_error = Some(error);
                    if let Some(trace) = trace.as_ref() {
                        trace
                            .sink
                            .request_attempt_failed(trace_handle.as_ref(), &error_msg)
                            .await;
                    }
                    if attempt < max_tries - 1 {
                        let delay_ms = exponential_retry_delay_ms(attempt);
                        log::debug!("Retrying {label} after {delay_ms}ms (transport_attempt {})", attempt + 2);
                        tokio::time::sleep(Duration::from_millis(delay_ms)).await;
                    }
                    continue;
                }
                StreamSendOutcome::TtftTimeout => {
                    drop(request_permit);
                    let connect_time = request_start_time.elapsed().as_millis();
                    let error_msg = format_ttft_timeout_error(label, ttft_timeout);
                    let error = anyhow!("{error_msg}");
                    log::warn!(
                        "{label} request failed: {connect_time}ms, transport_attempt {}/{max_tries}, error: {error_msg}",
                        attempt + 1
                    );
                    last_error = Some(error);
                    if let Some(trace) = trace.as_ref() {
                        trace
                            .sink
                            .request_attempt_failed(trace_handle.as_ref(), &error_msg)
                            .await;
                    }
                    if attempt < max_tries - 1 {
                        let delay_ms = exponential_retry_delay_ms(attempt);
                        log::debug!("Retrying {label} after {delay_ms}ms (transport_attempt {})", attempt + 2);
                        tokio::time::sleep(Duration::from_millis(delay_ms)).await;
                    }
                    continue;
                }
            };

            let (tx, rx) = mpsc::unbounded_channel();
            let (tx_raw, rx_raw) = mpsc::unbounded_channel();
            let remaining_ttft_timeout = remaining_ttft_timeout(request_start_time, ttft_timeout);
            let handler_cancel = CancellationToken::new();
            let handler_cancel_for_task = handler_cancel.clone();
            let completion = request_permit.take_completion();
            let handler_future = build_handler(response, tx, Some(tx_raw), remaining_ttft_timeout);
            let handler_task = tokio::spawn(async move {
                let _request_permit = request_permit;
                tokio::select! {
                    _ = handler_cancel_for_task.cancelled() => {}
                    _ = handler_future => {}
                }
            });

            return Ok(StreamResponse {
                stream: Box::pin(ManagedResponseStream::new(
                    rx,
                    handler_cancel,
                    handler_task,
                    Some(completion),
                )),
                raw_sse_rx: Some(rx_raw),
                trace_handle,
            });
        }

        let last_error = last_error.unwrap_or_else(|| anyhow!("Unknown error"));
        if max_tries == 1 {
            return Err(last_error);
        }
        let error_context = format!("{label} failed after {max_tries} attempts");
        log::error!("{error_context}: {last_error}");
        Err(last_error.context(error_context))
    }
}
