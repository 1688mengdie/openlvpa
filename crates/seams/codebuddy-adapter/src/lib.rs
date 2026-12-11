use std::collections::HashMap;
use std::sync::{
    Mutex, OnceLock,
    atomic::{AtomicU64, Ordering},
};
use std::time::{SystemTime, UNIX_EPOCH};

const CODEBUDDY_HOST: &str = "copilot.tencent.com";

struct AIConfig {
    custom_headers: Option<HashMap<String, String>>,
    api_key: String,
}

const HEX: &[u8; 16] = b"0123456789abcdef";

const CLI_VERSION: &str = "2.151.0";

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

const STAINLESS_ARCH: &str = "x64";
const STAINLESS_LANG: &str = "js";
const STAINLESS_OS: &str = "Windows";
const STAINLESS_PACKAGE_VERSION: &str = "6.25.0";
const STAINLESS_RETRY_COUNT: &str = "0";
const STAINLESS_RUNTIME: &str = "node";
const STAINLESS_RUNTIME_VERSION: &str = "v25.2.1";

const IDENTITY_HEADER_NAMES: [&str; 6] = [
    "X-Userinfo",
    "X-Enterprise-Id",
    "X-Tenant-Id",
    "X-Department-Info",
    "X-Id-Source",
    "X-Auth-Method",
];

const CODEBUDDY_REQUEST_HEADER: &str = "X-CodeBuddy-Request";

const CODEBUDDY_REQUEST_HEADER_VALUE: &str = "1";

pub fn is_codebuddy_url(url: &str) -> bool {
    let trimmed = url.trim();
    let Some((_, after_scheme)) = trimmed.split_once("://") else {
        return false;
    };
    let authority_end = after_scheme
        .find(['/', '?', '#'])
        .unwrap_or(after_scheme.len());
    let authority = &after_scheme[..authority_end];
    let host_port = authority
        .rsplit_once('@')
        .map(|(_, host_port)| host_port)
        .unwrap_or(authority);
    let host = host_port
        .rsplit_once(':')
        .map(|(host, _)| host)
        .unwrap_or(host_port);
    host.trim_end_matches('.') == CODEBUDDY_HOST
}

fn configured_value<'a>(
    custom_headers: Option<&'a HashMap<String, String>>,
    name: &str,
) -> Option<&'a str> {
    custom_headers
        .and_then(|headers| headers.get(name))
        .map(|value| value.trim())
        .filter(|value| !value.is_empty())
}

fn pinned_anonymous_identity() -> &'static AnonymousIdentity {
    static IDENTITY: OnceLock<AnonymousIdentity> = OnceLock::new();
    IDENTITY.get_or_init(AnonymousIdentity::generate)
}

fn turn_state() -> &'static Mutex<TurnStateMap> {
    static STATE: OnceLock<Mutex<TurnStateMap>> = OnceLock::new();
    STATE.get_or_init(|| Mutex::new(TurnStateMap::default()))
}

const MAX_TRACKED_TURNS: usize = 256;

#[derive(Default)]
struct TurnStateMap {
    order: Vec<String>,
    turns: HashMap<String, TurnState>,
}

#[derive(Clone)]
struct TurnState {
    conversation_request_id: String,
    trace_id: String,
    parent_span_id: String,
}

impl TurnState {
    fn generate() -> Self {
        Self {
            conversation_request_id: uuid_v7(),
            trace_id: random_request_id(),
            parent_span_id: random_hex(16),
        }
    }
}

impl TurnStateMap {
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

    fn touch(&mut self, fingerprint: &str) {
        if let Some(pos) = self.order.iter().position(|key| key == fingerprint) {
            let key = self.order.remove(pos);
            self.order.push(key);
        }
    }

    fn evict_overflow(&mut self) {
        while self.order.len() > MAX_TRACKED_TURNS {
            let oldest = self.order.remove(0);
            self.turns.remove(&oldest);
        }
    }
}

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
            conversation_id: uuid_v7(),
            conversation_request_id: random_request_id(),
            user_id: format!("{ANONYMOUS_USER_PREFIX}{}", random_hex(8)),
            trace_id: random_request_id(),
            parent_span_id: random_hex(16),
        }
    }
}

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

fn random_request_id() -> String {
    random_hex(32)
}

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

fn first_user_message_fingerprint(request_body: &str) -> Option<String> {
    let body: serde_json::Value = serde_json::from_str(request_body).ok()?;
    let messages = body.get("messages")?.as_array()?;
    let content = messages
        .iter()
        .find(|message| message.get("role").and_then(|role| role.as_str()) == Some("user"))?
        .get("content")?;
    Some(content.to_string())
}

fn codebuddy_turn_request_id(request_body: &str) -> String {
    turn_state_for(request_body).conversation_request_id
}

fn codebuddy_turn_trace(request_body: &str) -> (String, String) {
    let state = turn_state_for(request_body);
    (state.trace_id, state.parent_span_id)
}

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

pub struct RequestFacts<'a> {
    pub custom_headers: Option<&'a HashMap<String, String>>,
    pub api_key: &'a str,
}

impl RequestFacts<'_> {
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

fn codebuddy_request_headers(
    config: &AIConfig,
    turn_request_id: Option<&str>,
    request_body: &str,
) -> Vec<(&'static str, String)> {
    let custom = config.custom_headers.as_ref();
    let mut headers: Vec<(&'static str, String)> = Vec::with_capacity(40);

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

    for name in IDENTITY_HEADER_NAMES {
        if let Some(value) = configured_value(custom, name) {
            headers.push((name, value.to_string()));
        }
    }

    headers
}
