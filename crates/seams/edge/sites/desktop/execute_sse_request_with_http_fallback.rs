pub use openbitfun_ai_adapters::*;

/// The one client every send of the product goes through, whichever entry point of it asks.
pub(crate) fn create_transport_client(skip_ssl_verify: bool) -> reqwest::Client {
    create_http_client(skip_ssl_verify)
}
