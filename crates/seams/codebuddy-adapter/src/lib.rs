//! The repair a stream frame that names a terminal fact it did not reach is answered with.
//!
//! An OpenAI-compatible stream states its terminal reason as `null` or as one of the reasons the
//! protocol documents. A reason that is present and empty is neither of those, and the host reads it
//! as the unknown completion, which ends a tool call before the frames carrying its arguments arrive.
//! The decision reads nothing but the reason, so it stands on every frame of every provider.

/// Whether the terminal facts a frame states tell nothing, and so are dropped from the frame.
pub fn drops_degenerate_finish_reason(finish_reason: Option<&str>) -> bool {
    finish_reason.is_some_and(|reason| reason.trim().is_empty())
}
