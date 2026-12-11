use lvpa_codebuddy_adapter as codebuddy;
use lvpa_qoder_adapter as qoder;

/// The headers the transport states of its own, and the body it states in their place: a request addressed to a provider
/// this product carries a face for goes on the wire as that face states it, and every other request keeps the builder and
/// the body the transport was handed. A body stands replaced only where the face states one.
pub(crate) fn signed_by_provider(
    client: &AIClient,
    builder: RequestBuilder,
    url: &str,
    body: &mut serde_json::Value,
) -> RequestBuilder {
    let stated = body.to_string();
    let custom = client.config.custom_headers.as_ref();
    if codebuddy::is_codebuddy_url(url) {
        let facts = codebuddy::Headers {
            custom_headers: custom,
            api_key: client.config.api_key.as_str(),
        };
        return codebuddy::headers(facts, &stated)
            .into_iter()
            .fold(builder, |held, (name, value)| held.header(name, value));
    }
    if !qoder::is_qoder_url(url) {
        return builder;
    }
    let signing = qoder::Signing {
        model: client.config.model.as_str(),
        api_key: client.config.api_key.as_str(),
        custom_headers: custom,
        request: qoder::UnsignedRequest { url, body: &stated },
    };
    let signed = qoder::signed_outgoing(&signing, Some(&stated));
    if let Ok(wire) = serde_json::from_str::<serde_json::Value>(&signed.body) {
        *body = wire;
    }
    signed
        .headers
        .into_iter()
        .fold(builder, |held, (name, value)| held.header(name, value))
}
