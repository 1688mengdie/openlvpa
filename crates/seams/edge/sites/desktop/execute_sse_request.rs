pub use openbitfun_ai_adapters::*;

/// The same transport, for a build that names no endpoint of its own.
pub fn create_http_client(skip_ssl_verify: bool) -> reqwest::Client {
    lvpa_edge::transport(skip_ssl_verify)
}
