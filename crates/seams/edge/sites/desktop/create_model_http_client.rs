pub use openbitfun_ai_adapters::*;

/// The one transport of the product, whichever client a build of it asks to have built.
pub fn create_model_http_client(_endpoint: &str, skip_ssl_verify: bool) -> reqwest::Client {
    lvpa_edge::transport(skip_ssl_verify)
}
