//! Qoder affinity cookie: the third proprietary protocol the Qoder CN gateway
//! states, beside the per-chunk envelope and the COSY signature.
//!
//! The gateway pins a single-turn conversation to one upstream node by
//! answering the turn's first frame with a `Set-Cookie` carrying its affinity
//! cookie, and serves the rest of that turn from the node the cookie names. The
//! host builds every request of a call from the client's static header table and
//! `reqwest::Request` carries no cookie jar, so the cookie is held here, against
//! the turn's `conversation_scope`, and stated for every request the turn issues
//! after it.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, OnceLock};

/// The cookie the gateway pins a turn with.
pub const AFFINITY_COOKIE: &str = "affinity";

/// The cookie the gateway returned for one turn, and which every later request
/// of that turn carries.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AffinityCue {
    /// The cookie as the gateway named it.
    pub name: String,
    /// Its value, verbatim.
    pub value: String,
}

impl AffinityCue {
    /// The cookie a `Set-Cookie` line names, when the gateway's affinity cookie
    /// is the one it names. Every other line, and every attribute beside the
    /// name and value, is ignored so an unrelated cookie cannot be replayed.
    pub fn of_set_cookie(line: &str) -> Option<Self> {
        let pair = line.trim().split(';').next()?;
        let (name, value) = pair.split_once('=')?;
        let name = name.trim();
        if !name.eq_ignore_ascii_case(AFFINITY_COOKIE) {
            return None;
        }
        let value = value.trim();
        if value.is_empty()
            || value
                .chars()
                .any(|one| !one.is_ascii_graphic() || one == ',' || one == ';')
        {
            return None;
        }
        Some(Self {
            name: name.to_string(),
            value: value.to_string(),
        })
    }

    /// The `Cookie` header the turn's requests carry.
    pub fn header(&self) -> String {
        format!("{}={}", self.name, self.value)
    }
}

/// The affinity one turn holds: [`affinity_session`] reads it off the response
/// at the stream's opening, and [`AffinitySession::header`] states it for every
/// request the turn sends after that.
#[derive(Debug, Clone, Default)]
pub struct AffinitySession {
    turn: Option<String>,
    cue: Option<AffinityCue>,
}

impl AffinitySession {
    /// The turn `conversation_scope` names, with no cookie read yet.
    pub fn of_turn(conversation_scope: Option<&Arc<String>>) -> Self {
        Self {
            turn: conversation_scope.map(|scope| scope.as_str().to_string()),
            cue: None,
        }
    }

    /// The `Cookie` header every request of this turn carries from here on.
    pub fn header(&self) -> Option<String> {
        let turn = self.turn.as_ref()?;
        let held = held().lock().ok()?.get(turn).cloned();
        held.or_else(|| self.cue.clone()).map(|cue| cue.header())
    }

    /// Keeps the affinity cookie this response set for its turn.
    pub fn follow(&mut self, response: &mut reqwest::Response) {
        let found = response
            .headers()
            .get_all(reqwest::header::SET_COOKIE)
            .iter()
            .filter_map(|value| value.to_str().ok())
            .find_map(AffinityCue::of_set_cookie);
        let Some(cue) = found else {
            return;
        };
        if let Some(turn) = &self.turn {
            if let Ok(mut held) = held().lock() {
                held.insert(turn.clone(), cue.clone());
            }
        }
        self.cue = Some(cue);
    }
}

fn held() -> &'static Mutex<HashMap<String, AffinityCue>> {
    static HELD: OnceLock<Mutex<HashMap<String, AffinityCue>>> = OnceLock::new();
    HELD.get_or_init(|| Mutex::new(HashMap::new()))
}
