pub mod rewrite;
mod sources;

pub use rewrite::forward;
pub use sources::{in_product, product_root, seams_applied, seams_of};
