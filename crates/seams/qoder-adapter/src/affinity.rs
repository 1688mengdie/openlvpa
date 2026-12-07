//! Qoder affinity cookie: the third proprietary protocol the Qoder CN gateway
//! states, beside the per-chunk envelope and the COSY signature.
//!
//! The gateway pins a single-turn conversation to one upstream node by
//! answering the turn's first frame with a `Set-Cookie` carrying its affinity
//! cookie, and serves the rest of that turn from the node the cookie names. The
//! host builds every request of a call from the client's static header table and
//! `reqwest::Request` carries no cookie jar, so the cookie is held here, and its
//! only holder is the turn's own session.

use std::sync::{Arc, Mutex};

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

/// The affinity one turn holds: [`AffinitySession::follow`] reads it off the
/// response at the stream's opening, and [`AffinitySession::header`] states it
/// for every request the turn sends after that.
///
/// The turn is the runtime's execution-lifetime identity, handed in as the scope
/// the turn is stated on: the gateway pins a turn by answering its first frame,
/// so every request numbered from that frame on belongs to the same scope, and
/// two turns holding two scopes never read each other's cookie. That scope is the
/// one value [`AffinitySession::follow`] and [`AffinitySession::header`] both
/// take their reading from.
#[derive(Debug, Clone, Default)]
pub struct AffinitySession {
    /// The turn this value is the session of: the one value the turn's scope is
    /// held in, so the boundary between two turns stands in the session rather
    /// than in the order its requests happen to be built.
    turn: Option<Arc<String>>,
    /// The cookie read off the turn's first frame. The host states the turn's
    /// requests and reads its responses on two sides of one transport call, so
    /// the value is held behind a shared cell rather than in the reader's hand.
    cue: Arc<Mutex<Option<AffinityCue>>>,
}

impl AffinitySession {
    /// The session of the turn `turn` names, with no cookie read yet.
    pub fn of_turn(turn: Option<&Arc<String>>) -> Self {
        Self {
            turn: turn.cloned(),
            cue: Arc::new(Mutex::new(None)),
        }
    }

    /// The `Cookie` header every request of this turn carries from here on.
    pub fn header(&self) -> Option<String> {
        self.cue
            .lock()
            .ok()
            .and_then(|cue| cue.as_ref().map(AffinityCue::header))
    }

    /// Keeps the affinity cookie this response set for its turn.
    pub fn follow(&self, response: &mut reqwest::Response) {
        let found = response
            .headers()
            .get_all(reqwest::header::SET_COOKIE)
            .iter()
            .filter_map(|value| value.to_str().ok())
            .find_map(AffinityCue::of_set_cookie);
        if let Some(cue) = found
            && let Ok(mut held) = self.cue.lock()
        {
            *held = Some(cue);
        }
    }
}
