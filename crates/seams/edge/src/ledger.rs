use std::sync::{Mutex, OnceLock};

struct Sealed {
    url: String,
    body: String,
}

fn sealed() -> &'static Mutex<Vec<Sealed>> {
    static HELD: OnceLock<Mutex<Vec<Sealed>>> = OnceLock::new();
    HELD.get_or_init(|| Mutex::new(Vec::new()))
}

pub fn seal(url: &str, body: &str) {
    if !lvpa_qoder_adapter::is_qoder_url(url) {
        return;
    }
    let mut held = sealed().lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if held.iter().any(|one| one.url == url && one.body == body) {
        return;
    }
    held.push(Sealed {
        url: url.to_string(),
        body: body.to_string(),
    });
    let overflow = held.len().saturating_sub(64);
    held.drain(0..overflow);
}

pub fn straighten(
    request: reqwest::RequestBuilder,
    request_body: &serde_json::Value,
) -> Option<reqwest::RequestBuilder> {
    let body = request_body.to_string();
    let mut held = sealed().lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    let at = held.iter().position(|one| one.body == body)?;
    let one = held.remove(at);
    Some(
        request
            .header(reqwest::header::CONTENT_LENGTH, one.body.len().to_string())
            .body(one.body),
    )
}
