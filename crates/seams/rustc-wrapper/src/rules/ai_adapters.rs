use super::passage::Narrowing;
use super::{CrateSpec, Locate, OwnedCrate, Rule, Seam, SeamDependency};

const CODEBUDDY_PACKAGE: &str = "lvpa-codebuddy-adapter";

const QODER_PACKAGE: &str = "lvpa-qoder-adapter";

const CODEBUDDY: &str = "lvpa_codebuddy_adapter";

const QODER: &str = "lvpa_qoder_adapter";

const CODEBUDDY_LANDED: &str = "lvpa_codebuddy_adapter";

const QODER_LANDED: &str = "lvpa_qoder_adapter";

const CODEBUDDY_PATH: &str = "crates/seams/codebuddy-adapter";

const QODER_PATH: &str = "crates/seams/qoder-adapter";

const SEAM_SOURCE: &str = "src/lib.rs";

const CODEBUDDY_MEMBER: SeamDependency = SeamDependency::seam_crate(CODEBUDDY_PACKAGE, CODEBUDDY_PATH, None);

const QODER_MEMBER: SeamDependency = SeamDependency::seam_crate(QODER_PACKAGE, QODER_PATH, None);

static REQUEST_SIGNED: Narrowing = Narrowing {
    from: "    let compatibility = crate::providers::opencode::FreeTools::prepare(client, &mut request_body)?;\n\n    let url_for_fallback = url.clone();\n    execute_sse_request_with_http_fallback(\n        Some(client),\n        \"OpenAI Streaming API\",\n        &url,\n        &request_body,\n        max_tries,\n        ttft_timeout,\n        trace,",
    to: "    let compatibility = crate::providers::opencode::FreeTools::prepare(client, &mut request_body)?;\n    let lvpa_outgoing = lvpa_qoder_adapter::qoder_signed_outgoing(\n        &lvpa_qoder_adapter::QoderSigningInput {\n            model: client.config.model.clone(),\n            api_key: client.config.api_key.clone(),\n            custom_headers: client.config.custom_headers.clone(),\n            request: lvpa_qoder_adapter::QoderUnsignedRequest {\n                url: url.clone(),\n                body: request_body.to_string(),\n            },\n        },\n        Some(&request_body.to_string()),\n    );\n    let is_codebuddy = lvpa_codebuddy_adapter::is_codebuddy_url(&url);\n    let lvpa_url = lvpa_outgoing.url.clone();\n    let lvpa_headers = lvpa_codebuddy_adapter::RequestFacts {\n        custom_headers: client.config.custom_headers.as_ref(),\n        api_key: client.config.api_key.as_str(),\n    }\n    .blind_affinity_headers(is_codebuddy, &request_body.to_string())\n    .into_iter()\n    .chain(lvpa_outgoing.headers)\n    .collect::<Vec<(String, String)>>();\n    let lvpa_body = serde_json::from_slice::<serde_json::Value>(&lvpa_outgoing.body)\n        .unwrap_or_else(|_| request_body.clone());\n\n    let url_for_fallback = url.clone();\n    execute_sse_request_with_http_fallback(\n        Some(client),\n        \"OpenAI Streaming API\",\n        &lvpa_url,\n        &lvpa_body,\n        max_tries,\n        ttft_timeout,\n        trace,",
    seam: QODER,
};

static REQUEST_HEADERS: Narrowing = Narrowing {
    from: "            let builder = shared::apply_affinity_headers(\n                client,\n                common::apply_headers(client, client.client.post(&url)),\n                &url,\n                request_context.as_ref(),\n            );\n            builder\n        },",
    to: "            let builder = shared::apply_affinity_headers(\n                client,\n                common::apply_headers(client, client.client.post(&lvpa_url)),\n                &lvpa_url,\n                request_context.as_ref(),\n            );\n            let builder = lvpa_headers\n                .iter()\n                .fold(builder, |stated, (name, value)| stated.header(name, value));\n            builder\n        },",
    seam: QODER,
};

const ENVELOPE: &str = "        let sse = match next_stream_item(&mut stream, &timeout_controller).await {\n            TimedStreamItem::Item(Ok(sse)) => {\n                let mut sse = sse;\n                if lvpa_qoder_adapter::is_qoder_envelope(&sse.data) {\n                    match lvpa_qoder_adapter::unfold_frame(&sse.data) {\n                        Some(lvpa_qoder_adapter::UnfoldedFrame::Data(payload)) => sse = lvpa_qoder_adapter::unfolded_frame(payload),\n                        Some(lvpa_qoder_adapter::UnfoldedFrame::Done) => sse.data = \"data: [DONE]\".to_string(),\n                        Some(lvpa_qoder_adapter::UnfoldedFrame::Skip) => continue,\n                        None => {}\n                    }\n                }\n                sse\n            }";

static ENVELOPE_UNFOLD: Narrowing = Narrowing {
    from: "        let sse = match next_stream_item(&mut stream, &timeout_controller).await {\n            TimedStreamItem::Item(Ok(sse)) => sse,\n            TimedStreamItem::End => {\n                if received_finish_reason {\n                    for normalized_response in normalizer.flush() {",
    to: ENVELOPE,
    seam: QODER,
};

static SEAMS: &[Seam] = &[
    Seam {
        owned: OwnedCrate {
            path: CODEBUDDY_PATH,
            package: CODEBUDDY_PACKAGE,
            module: CODEBUDDY,
            landed: CODEBUDDY_LANDED,
            source: SEAM_SOURCE,
        },
        edges: &[
            CODEBUDDY_MEMBER,
            SeamDependency::member("serde_json"),
            SeamDependency::member("reqwest"),
        ],
    },
    Seam {
        owned: OwnedCrate {
            path: QODER_PATH,
            package: QODER_PACKAGE,
            module: QODER,
            landed: QODER_LANDED,
            source: SEAM_SOURCE,
        },
        edges: &[
            QODER_MEMBER,
            SeamDependency::member("anyhow"),
            SeamDependency::member("serde_json"),
            SeamDependency::member("reqwest"),
            SeamDependency::member("rustls"),
            SeamDependency::member("tokio"),
            SeamDependency::member("wasmi"),
            SeamDependency::member("getrandom"),
        ],
    },
];

pub static SPEC: CrateSpec = CrateSpec {
    crate_root: "third_party/agent-sdk/src/crates/providers",
    source_tree: "openbitfun",
    package: "obf-agent-providers",
    dependencies: &[CODEBUDDY_MEMBER.hosted(), QODER_MEMBER.hosted()],
    seams: SEAMS,
    rules: &[
        Rule {
            id: "qoder.response.envelope",
            file: "stream/stream_handler/openai.rs",
            hold_back_in: None,
            locate: Locate::Verified(ENVELOPE_UNFOLD),
        },
        Rule {
            id: "codebuddy.terminal.empty_reason",
            file: "stream/types/openai.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: "        if let Some(finish_reason) = finish_reason {\n            if let Some(last_response) = responses.last_mut() {",
                to: "        let lvpa_finish_reason = finish_reason;\n        let finish_reason = lvpa_finish_reason.filter(|reason| !lvpa_codebuddy_adapter::drops_degenerate_finish_reason(Some(reason.as_str())));\n        if let Some(finish_reason) = finish_reason {\n            if let Some(last_response) = responses.last_mut() {",
                seam: CODEBUDDY,
            }),
        },
        Rule {
            id: "qoder.request",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(REQUEST_SIGNED),
        },
        Rule {
            id: "qoder.request.headers",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(REQUEST_HEADERS),
        },
    ],
};
