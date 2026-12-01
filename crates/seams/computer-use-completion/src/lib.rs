//! The wait the OCR pass reaches its async objects through.
//!
//! The series the host resolves hands back an operation the caller settles on the thread it called
//! from. The covered crate names that settle entry `join` once this repository's carrier lands the
//! statement, so the seam exports the trait the name resolves through beside the settle itself.

use windows::core::{Result, RuntimeType};
use windows::Foundation::IAsyncOperation;

/// A settled operation: the value the operation produces, or the failure it settled with, is what
/// the call that produced it states.
pub trait Join<T> {
    fn join(self) -> Result<T>;
}

impl<T: RuntimeType + 'static> Join<T> for IAsyncOperation<T> {
    fn join(self) -> Result<T> {
        self.get()
    }
}
