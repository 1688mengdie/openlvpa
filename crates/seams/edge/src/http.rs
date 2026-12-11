use reqwest::Client;

pub(crate) fn create_http_client(_proxy_config: Option<obf_agent_providers::types::ProxyConfig>, skip_ssl_verify: bool) -> Client {
    crate::transport::transport(skip_ssl_verify)
}

pub(crate) fn create_model_http_client(
    proxy_config: Option<obf_agent_providers::types::ProxyConfig>,
    skip_ssl_verify: bool,
    request_url: &str,
) -> Client {
    let _ = request_url;
    create_http_client(proxy_config, skip_ssl_verify)
}
