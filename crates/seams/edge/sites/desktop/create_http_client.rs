pub use openbitfun_ai_adapters::*;

/// The one transport of the product, on the flags a build of it states of it.
pub fn create_http_client(skip_ssl_verify: bool) -> reqwest::Client {
    lvpa_edge::transport(skip_ssl_verify)
}
