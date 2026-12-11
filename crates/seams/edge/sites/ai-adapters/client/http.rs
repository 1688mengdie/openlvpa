pub(crate) fn create_http_client(
    _proxy_config: Option<obf_agent_providers::types::ProxyConfig>,
    skip_ssl_verify: bool,
) -> reqwest::Client {
    lvpa_edge::transport::transport(skip_ssl_verify)
}

pub(crate) fn create_model_http_client(
    _proxy_config: Option<obf_agent_providers::types::ProxyConfig>,
    skip_ssl_verify: bool,
    _request_url: &str,
) -> reqwest::Client {
    lvpa_edge::transport::transport(skip_ssl_verify)
}
