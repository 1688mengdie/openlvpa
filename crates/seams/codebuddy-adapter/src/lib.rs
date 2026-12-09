//! User-side adapter (OUTSIDE the upstream git tree).
//!
//! Purpose: repair `finish_reason: ""` frames emitted by CodeBuddy, and state
//! the identity headers and the request id its requests are built with.
//!
//! Why unconditional: the OpenAI wire contract only ever carries `null` or a
//! documented terminal reason on a terminal frame. An empty / whitespace-only
//! string is therefore a protocol deviation, never a legitimate terminal
//! signal, for ANY OpenAI-compatible provider. Cleaning it unconditionally
//! needs no provider id, no URL match, and no kernel signature change.

use std::collections::HashMap;
use std::sync::{
    Mutex, OnceLock,
    atomic::{AtomicU64, Ordering},
};
use std::time::{SystemTime, UNIX_EPOCH};

/// Host suffix every CodeBuddy request targets; kept in sync with the single
/// value-level seam in the upstream openai chat builder.
const CODEBUDDY_HOST: &str = "copilot.tencent.com";

/// The subset of the host's config the header path reads.
///
/// This is deliberately a local type, not the host's: naming the host's
/// `AIConfig` across the boundary would drag the host crate into this seam's
/// dependency graph, so this crate's build would resolve its own instance of
/// that crate and the two builds would disagree on a type of the same name. Only
/// the fields the header path consults are carried.
struct AIConfig {
    custom_headers: Option<HashMap<String, String>>,
    api_key: String,
}

/// Lowercase hex alphabet used to render the conversation request id.
const HEX: &[u8; 16] = b"0123456789abcdef";

/// Official CodeBuddy CLI version this adapter impersonates on the wire.
/// Bumped in step with the official CLI (installed CLI baseline: 2.151.0).
const CLI_VERSION: &str = "2.151.0";

/// Fixed CLI disguise values; identity headers are never defaulted.
const DEFAULT_INTENT: &str = "craft";
const DEFAULT_IDE_TYPE: &str = "CLI";
const DEFAULT_IDE_NAME: &str = "CLI";
const DEFAULT_IDE_VERSION: &str = CLI_VERSION;
const DEFAULT_USER_AGENT: &str = "CLI/2.151.0 CodeBuddy/2.151.0";
const DEFAULT_AGENT_PURPOSE: &str = "conversation";
const DEFAULT_AGENT_TYPE: &str = "main";
const DEFAULT_REQUESTED_WITH: &str = "XMLHttpRequest";
const DEFAULT_PRODUCT: &str = "SaaS";
const DEFAULT_PRIVATE_DATA: &str = "true";
const ANONYMOUS_USER_PREFIX: &str = "anonymous_";

/// X-Stainless-* telemetry set captured from the official CLI runtime.
const STAINLESS_ARCH: &str = "x64";
const STAINLESS_LANG: &str = "js";
const STAINLESS_OS: &str = "Windows";
const STAINLESS_PACKAGE_VERSION: &str = "6.25.0";
const STAINLESS_RETRY_COUNT: &str = "0";
const STAINLESS_RUNTIME: &str = "node";
const STAINLESS_RUNTIME_VERSION: &str = "v25.2.1";

/// Identity headers only ever come from user configuration (absent-only on
/// the anonymous wire channel; login state is injected via custom_headers).
const IDENTITY_HEADER_NAMES: [&str; 6] = [
    "X-Userinfo",
    "X-Enterprise-Id",
    "X-Tenant-Id",
    "X-Department-Info",
    "X-Id-Source",
    "X-Auth-Method",
];

/// The header the disguise set states its own request on.
const CODEBUDDY_REQUEST_HEADER: &str = "X-CodeBuddy-Request";

/// The value [`CODEBUDDY_REQUEST_HEADER`] carries, stated once so the header
/// and its value are never written apart.
const CODEBUDDY_REQUEST_HEADER_VALUE: &str = "1";

/// Whether `url` targets [`CODEBUDDY_HOST`] exactly.
///
/// Anchored host comparison, mirroring the upstream gate in the openai chat
/// builder (which parses the URL and compares `host_str()`); a substring test
/// would also match a hostile URL that merely embeds the host in its path,
/// query, userinfo, or as a suffix domain. Implemented without a URL crate so
/// this adapter keeps its dependency set and cycles unchanged.
///
/// Credential policy on the host side hangs off this predicate: the gateway
/// authenticates with a COSY signature whose header family already carries
/// `Authorization: Bearer COSY.<jwt>`, so the host must suppress its ordinary
/// `Bearer <api-key>` for this host. Emitting both would leave two
/// `Authorization` values on one request (`RequestBuilder::header` appends),
/// which the gateway answers with 400.
///
/// This is the one place the provider an outgoing request belongs to is judged;
/// the host asks [`RequestFacts::blind_affinity_headers`] with the answer, so the
/// identity set is stated for this host and withheld for every other.
pub fn is_codebuddy_url(url: &str) -> bool {
    let trimmed = url.trim();
    // Strip the scheme; without one there is no URL to anchor.
    let Some((_, after_scheme)) = trimmed.split_once("://") else {
        return false;
    };
    // Strip the query and fragment, which are not part of the authority.
    let authority_end = after_scheme
        .find(['/', '?', '#'])
        .unwrap_or(after_scheme.len());
    let authority = &after_scheme[..authority_end];
    // A userinfo section (anything before the last `@`) is attacker-controlled
    // and must never be read as the host, so keep only what follows it.
    let host_port = authority
        .rsplit_once('@')
        .map(|(_, host_port)| host_port)
        .unwrap_or(authority);
    // Drop the port and the root-dot form; IPv6 literals are never the host here.
    let host = host_port
        .rsplit_once(':')
        .map(|(host, _)| host)
        .unwrap_or(host_port);
    host.trim_end_matches('.') == CODEBUDDY_HOST
}

/// Look up a header override without treating whitespace as a real value.
fn configured_value<'a>(
    custom_headers: Option<&'a HashMap<String, String>>,
    name: &str,
) -> Option<&'a str> {
    custom_headers
        .and_then(|headers| headers.get(name))
        .map(|value| value.trim())
        .filter(|value| !value.is_empty())
}

/// Process-pinned anonymous identity: the first request generates the values,
/// every later request reuses them. The official CLI keeps conversation id
/// and user id constant within a session; per-request regeneration would
/// defeat provider prefix caches bucketed by user/conversation. The
/// conversation request id is derived per turn from the request body (see
/// [`codebuddy_turn_request_id`]); the pinned value is the fallback used when
/// the body cannot be parsed.
fn pinned_anonymous_identity() -> &'static AnonymousIdentity {
    static IDENTITY: OnceLock<AnonymousIdentity> = OnceLock::new();
    IDENTITY.get_or_init(AnonymousIdentity::generate)
}

/// Turn-keyed state for the request-body-derived conversation request id.
///
/// The upstream seam only hands over the serialized request body, so the turn
/// boundary is observed from the body itself: the first user message of
/// `messages` is the user prompt of the turn, and every later request of that
/// same turn (tool follow-ups, retries, stream re-issues) repeats it verbatim.
/// A different first user message means the next user turn started, so a new
/// id is minted.
///
/// The map is keyed by that fingerprint because several conversations share
/// this one process-wide singleton and interleave their requests. A single
/// "last turn" slot would let one conversation evict another's entry on every
/// interleaved request, so each conversation's follow-up would look like a
/// brand-new turn and split the backend usage-aggregation group again. Keying
/// by fingerprint keeps every in-flight turn independent.
fn turn_state() -> &'static Mutex<TurnStateMap> {
    static STATE: OnceLock<Mutex<TurnStateMap>> = OnceLock::new();
    STATE.get_or_init(|| Mutex::new(TurnStateMap::default()))
}

/// Upper bound on tracked in-flight turns.
///
/// Bounded so a long process cannot grow the map without limit. Eviction is
/// insertion-ordered (see [`TurnStateMap::remember`]); entries are refreshed
/// on every hit, so a live turn is never the oldest candidate for long.
const MAX_TRACKED_TURNS: usize = 256;

/// Insertion-ordered map from a turn fingerprint to the per-turn values handed
/// to the provider for that turn.
#[derive(Default)]
struct TurnStateMap {
    order: Vec<String>,
    turns: HashMap<String, TurnState>,
}

/// Values that stay constant for every request of one user turn: the request
/// group id, the trace id, and the parent span id.
#[derive(Clone)]
struct TurnState {
    conversation_request_id: String,
    trace_id: String,
    parent_span_id: String,
}

impl TurnState {
    /// Mint a fresh turn state: a UUIDv7 request-group id plus the 32-hex trace
    /// id and 16-hex parent span id that the trace propagation set reuses for
    /// the whole turn.
    fn generate() -> Self {
        Self {
            conversation_request_id: uuid_v7(),
            trace_id: random_request_id(),
            parent_span_id: random_hex(16),
        }
    }
}

impl TurnStateMap {
    /// Return the state already bound to `fingerprint`, or mint and bind a new
    /// one. A hit also refreshes insertion order so active turns survive
    /// eviction.
    fn remember(&mut self, fingerprint: String, mint: impl FnOnce() -> TurnState) -> TurnState {
        if let Some(existing) = self.turns.get(&fingerprint) {
            let existing = existing.clone();
            self.touch(&fingerprint);
            return existing;
        }
        let state = mint();
        self.turns.insert(fingerprint.clone(), state.clone());
        self.order.push(fingerprint);
        self.evict_overflow();
        state
    }

    /// Move `fingerprint` to the most-recent position.
    fn touch(&mut self, fingerprint: &str) {
        if let Some(pos) = self.order.iter().position(|key| key == fingerprint) {
            let key = self.order.remove(pos);
            self.order.push(key);
        }
    }

    /// Drop the oldest entries once the bound is exceeded.
    fn evict_overflow(&mut self) {
        while self.order.len() > MAX_TRACKED_TURNS {
            let oldest = self.order.remove(0);
            self.turns.remove(&oldest);
        }
    }
}

/// Anonymous defaults for `X-Conversation-Id` / `X-Conversation-Request-ID` /
/// `X-User-Id` / the trace group, fixed per process.
struct AnonymousIdentity {
    conversation_id: String,
    conversation_request_id: String,
    user_id: String,
    trace_id: String,
    parent_span_id: String,
}

impl AnonymousIdentity {
    fn generate() -> Self {
        Self {
            // Official X-Conversation-Id shape is UUIDv7 (48-bit ms
            // timestamp prefix); v4 has no time semantics.
            conversation_id: uuid_v7(),
            conversation_request_id: random_request_id(),
            user_id: format!("{ANONYMOUS_USER_PREFIX}{}", random_hex(8)),
            trace_id: random_request_id(),
            parent_span_id: random_hex(16),
        }
    }
}

/// `len` lowercase hex chars of entropy from the wall clock plus an atomic
/// counter, so consecutive calls on the same millisecond still differ without
/// new deps.
fn random_hex(len: usize) -> String {
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos() as u64)
        .unwrap_or(0);
    let counter = COUNTER.fetch_add(1, Ordering::Relaxed);
    let mut state = nanos
        ^ counter
        ^ (counter << 32)
        ^ (nanos.rotate_left(17).wrapping_mul(0x9E37_79B9_7F4A_7C15));
    let mut chars = vec![b'0'; len];
    for (index, byte) in chars.iter_mut().enumerate() {
        state = state
            .wrapping_mul(6364136223846793005)
            .wrapping_add(1442695040888963407);
        let shifted = state >> ((index % 13) * 5);
        let mixed = (shifted & 0x0F) ^ ((counter >> (index % 16 * 4)) & 0x0F);
        *byte = HEX[mixed as usize & 0x0F];
    }
    String::from_utf8(chars).expect("hex digits are ASCII")
}

/// 32 hex chars, used for request ids and trace ids.
fn random_request_id() -> String {
    random_hex(32)
}

/// RFC 9562 version-7 UUID rendered from the shared hex entropy stream:
/// 48-bit big-endian millisecond Unix timestamp followed by random bits,
/// with the version nibble pinned to `7` and the variant nibble in `[89ab]`.
fn uuid_v7() -> String {
    let hex = random_hex(32);
    let chars: Vec<char> = hex.chars().collect();
    let join = |range: std::ops::Range<usize>| chars[range].iter().collect::<String>();
    let variant = ["8", "9", "a", "b"][(chars[16] as usize) % 4];
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0);
    let timestamp = format!("{millis:012x}");
    let mut out = String::with_capacity(36);
    out.push_str(&timestamp[0..8]);
    out.push('-');
    out.push_str(&timestamp[8..12]);
    out.push_str("-7");
    out.push_str(&join(0..3));
    out.push('-');
    out.push_str(variant);
    out.push_str(&join(3..6));
    out.push('-');
    out.push_str(&join(6..18));
    out
}

/// Extract the serialized content of the first `user` entry of `messages`.
///
/// Returns `None` when the payload does not expose a usable first user
/// message (not JSON, no `messages` array, no `user` role, non-string
/// content), which is the "cannot judge the turn" signal.
fn first_user_message_fingerprint(request_body: &str) -> Option<String> {
    let body: serde_json::Value = serde_json::from_str(request_body).ok()?;
    let messages = body.get("messages")?.as_array()?;
    let content = messages
        .iter()
        .find(|message| message.get("role").and_then(|role| role.as_str()) == Some("user"))?
        .get("content")?;
    Some(content.to_string())
}

/// Resolve the turn-stable request-group id for one outgoing request.
///
/// `request_body` is the serialized request the upstream seam is about to
/// send. The returned id is stable for every request of one user turn
/// (retries and tool follow-ups included) and changes when the user starts a
/// new turn. A UUIDv7 is minted per turn; when the body cannot be parsed the
/// process-pinned anonymous conversation request id is returned so the caller
/// always receives a usable value.
fn codebuddy_turn_request_id(request_body: &str) -> String {
    turn_state_for(request_body).conversation_request_id
}

/// Resolve the turn-stable trace group for one outgoing request.
///
/// Returns `(trace_id, parent_span_id)`, both constant for every request of
/// one user turn, judged from the same request-body fingerprint as
/// [`codebuddy_turn_request_id`] so the trace group and the request-group id
/// share one turn boundary and one lifecycle.
fn codebuddy_turn_trace(request_body: &str) -> (String, String) {
    let state = turn_state_for(request_body);
    (state.trace_id, state.parent_span_id)
}

/// Resolve the turn-stable state for `request_body`, falling back to the
/// process-pinned anonymous identity when the body cannot define a turn.
fn turn_state_for(request_body: &str) -> TurnState {
    let Some(fingerprint) = first_user_message_fingerprint(request_body) else {
        let anonymous = pinned_anonymous_identity();
        return TurnState {
            conversation_request_id: anonymous.conversation_request_id.clone(),
            trace_id: anonymous.trace_id.clone(),
            parent_span_id: anonymous.parent_span_id.clone(),
        };
    };
    let mut state = turn_state()
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    state.remember(fingerprint, TurnState::generate)
}

/// The host facts the header path reads, as the host hands them over.
pub struct RequestFacts<'a> {
    pub custom_headers: Option<&'a HashMap<String, String>>,
    pub api_key: &'a str,
}

/// The disguise header set for one outgoing request.
///
/// The turn-stable request-group id and the trace group are judged from the
/// serialized request body, so the caller hands over the body it is about to
/// send rather than any value it resolved itself. `reqwest::RequestBuilder`
/// carries generic parameters that cannot cross a seam at all, so the host owns
/// its own builder and this returns the pairs to state on it: nothing host-typed
/// crosses either way.
impl RequestFacts<'_> {
    /// The disguise header set for one outgoing request, stated when `is_codebuddy`
    /// says the request is this adapter's and withheld otherwise.
    ///
    /// The supplier of the request judges which provider it belongs to and hands
    /// that answer in, so this path states no gate of its own: a request the host
    /// builds for another provider is answered with no header at all, and one it
    /// builds for Qoder still receives that provider's own family from its seam.
    pub fn blind_affinity_headers(
        &self,
        is_codebuddy: bool,
        request_body: &str,
    ) -> Vec<(String, String)> {
        if !is_codebuddy {
            return Vec::new();
        }
        let turn_id = codebuddy_turn_request_id(request_body);
        let config = AIConfig {
            custom_headers: self.custom_headers.cloned(),
            api_key: self.api_key.to_string(),
        };
        codebuddy_request_headers(&config, Some(&turn_id), request_body)
            .into_iter()
            .map(|(name, value)| (name.to_string(), value))
            .collect()
    }
}

/// The header-construction core behind [`RequestFacts::blind_affinity_headers`].
fn codebuddy_request_headers(
    config: &AIConfig,
    turn_request_id: Option<&str>,
    request_body: &str,
) -> Vec<(&'static str, String)> {
    let custom = config.custom_headers.as_ref();
    let mut headers: Vec<(&'static str, String)> = Vec::with_capacity(40);

    // --- transport + stainless telemetry ---
    headers.push(("X-Requested-With", DEFAULT_REQUESTED_WITH.to_string()));
    headers.push(("X-Stainless-Arch", STAINLESS_ARCH.to_string()));
    headers.push(("X-Stainless-Lang", STAINLESS_LANG.to_string()));
    headers.push(("X-Stainless-Os", STAINLESS_OS.to_string()));
    headers.push((
        "X-Stainless-Package-Version",
        STAINLESS_PACKAGE_VERSION.to_string(),
    ));
    headers.push(("X-Stainless-Retry-Count", STAINLESS_RETRY_COUNT.to_string()));
    headers.push(("X-Stainless-Runtime", STAINLESS_RUNTIME.to_string()));
    headers.push((
        "X-Stainless-Runtime-Version",
        STAINLESS_RUNTIME_VERSION.to_string(),
    ));

    // --- conversation / agent identity ---
    let anonymous = pinned_anonymous_identity();
    headers.push((
        "X-Conversation-Id",
        configured_value(custom, "X-Conversation-Id")
            .unwrap_or(&anonymous.conversation_id)
            .to_string(),
    ));
    headers.push(("X-Agent-Intent", DEFAULT_INTENT.to_string()));
    headers.push(("X-Agent-Purpose", DEFAULT_AGENT_PURPOSE.to_string()));
    headers.push(("X-IDE-Type", DEFAULT_IDE_TYPE.to_string()));
    headers.push((
        "X-IDE-Name",
        configured_value(custom, "X-IDE-Name")
            .unwrap_or(DEFAULT_IDE_NAME)
            .to_string(),
    ));
    headers.push((
        "X-IDE-Version",
        configured_value(custom, "X-IDE-Version")
            .unwrap_or(DEFAULT_IDE_VERSION)
            .to_string(),
    ));
    headers.push(("X-CodeBuddy-Request", CODEBUDDY_REQUEST_HEADER_VALUE.to_string()));
    headers.push(("X-Private-Data", DEFAULT_PRIVATE_DATA.to_string()));
    headers.push(("X-Api-Key", config.api_key.clone()));
    let conversation_request_id = configured_value(custom, "X-Conversation-Request-ID")
        .map(str::to_string)
        .or_else(|| {
            turn_request_id
                .map(str::to_string)
                .filter(|turn_id| !turn_id.is_empty())
        })
        .unwrap_or_else(|| anonymous.conversation_request_id.clone());
    let request_id = random_request_id();
    headers.push(("X-Request-ID", request_id.clone()));
    headers.push(("X-Conversation-Message-ID", request_id));
    headers.push(("X-Root-Request-Id", conversation_request_id.clone()));
    headers.push(("X-Conversation-Request-ID", conversation_request_id));
    headers.push(("X-Agent-Type", DEFAULT_AGENT_TYPE.to_string()));

    // --- trace propagation set (W3C traceparent + B3 multi-header) ---
    let (trace_id, parent_span_id) = codebuddy_turn_trace(request_body);
    let trace_id = configured_value(custom, "X-B3-TraceId")
        .unwrap_or(&trace_id)
        .to_string();
    let parent_span_id = configured_value(custom, "X-B3-ParentSpanId")
        .unwrap_or(&parent_span_id)
        .to_string();
    let span_id = random_hex(16);
    headers.push(("traceparent", format!("00-{trace_id}-{span_id}-01")));
    headers.push(("b3", format!("{trace_id}-{span_id}-1-{parent_span_id}")));
    headers.push(("X-B3-TraceId", trace_id.clone()));
    headers.push(("X-B3-ParentSpanId", parent_span_id));
    headers.push(("X-B3-SpanId", span_id));
    headers.push(("X-B3-Sampled", "1".to_string()));
    headers.push(("X-Trace-Id", trace_id));

    // --- user identity (anonymous default, custom-overridable) ---
    headers.push((
        "X-User-Id",
        configured_value(custom, "X-User-Id")
            .unwrap_or(&anonymous.user_id)
            .to_string(),
    ));
    headers.push(("X-Product", DEFAULT_PRODUCT.to_string()));
    headers.push((
        "User-Agent",
        configured_value(custom, "User-Agent")
            .unwrap_or(DEFAULT_USER_AGENT)
            .to_string(),
    ));

    // --- login-state identity headers: absent-only on the anonymous wire ---
    for name in IDENTITY_HEADER_NAMES {
        if let Some(value) = configured_value(custom, name) {
            headers.push((name, value.to_string()));
        }
    }

    headers
}

/// Whether a response's terminal fact must be dropped as degenerate.
pub fn drops_degenerate_finish_reason(finish_reason: Option<&str>) -> bool {
    finish_reason.is_some_and(|reason| reason.trim().is_empty())
}
