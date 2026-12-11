use lvpa_codebuddy_adapter as codebuddy;
use lvpa_qoder_adapter as qoder;

/// The two providers this product answers for, each one a crate this repository carries beside the crate it lands in. A
/// request addressed to a provider's own host is the one that provider signs: CodeBuddy states the headers it fixes for a
/// conversation, and Qoder states the headers its gateway route signs, together with the body its signer states. Both land
/// on the request the host was already building, and no unit of the host is rewritten.
pub(crate) fn signed_by_provider(
    client: &AIClient,
    url: &str,
    body: Option<&Value>,
    mut builder: RequestBuilder,
) -> (RequestBuilder, Option<String>) {
    let stated = body.map(Value::to_string).unwrap_or_default();
    let custom = client.config.custom_headers.as_ref();
    if codebuddy::is_codebuddy_url(url) {
        let facts = codebuddy::Headers {
            custom_headers: custom,
            api_key: client.config.api_key.as_str(),
        };
        for (name, value) in codebuddy::headers(facts, &stated) {
            builder = builder.header(name, value);
        }
        return (builder, None);
    }
    if !qoder::is_qoder_url(url) {
        return (builder, None);
    }
    let signing = qoder::Signing {
        model: client.config.model.as_str(),
        api_key: client.config.api_key.as_str(),
        custom_headers: custom,
        request: qoder::UnsignedRequest { url, body: &stated },
    };
    let signed = qoder::signed_outgoing(&signing, Some(&stated));
    for (name, value) in signed.headers {
        builder = builder.header(name, value);
    }
    (builder, Some(signed.body))
}
