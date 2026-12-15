use crate::wasm::QoderWasm;

pub(crate) fn model_catalog(raw_body: &str) -> Option<Vec<String>> {
    let decrypted = match QoderWasm::instantiate() {
        Some(mut runtime) => runtime
            .decrypt_server_response(raw_body)
            .unwrap_or_else(|| raw_body.to_string()),
        None => raw_body.to_string(),
    };
    let payload: serde_json::Value = serde_json::from_str(&decrypted).ok()?;
    let scene = payload
        .get("chat")
        .or_else(|| payload.get("models"))
        .or_else(|| payload.as_array().map(|_| &payload))?;
    let items = match scene {
        serde_json::Value::Array(items) => items,
        _ => return None,
    };
    let models: Vec<String> = items
        .iter()
        .filter_map(|item| {
            let key = item.get("key").and_then(|value| value.as_str())?;
            let display = item.get("display_name").and_then(|value| value.as_str());
            
            let id = match display {
                Some(display) if key != "auto" => display.to_string(),
                _ => key.to_string(),
            };
            Some(id)
        })
        .collect();
    if models.is_empty() {
        return None;
    }
    Some(models)
}
