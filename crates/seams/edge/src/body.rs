pub(crate) fn ordered_text(body: &serde_json::Value) -> String {
    obf_agent_providers::providers::ordered_provider_body(body).to_string()
}
