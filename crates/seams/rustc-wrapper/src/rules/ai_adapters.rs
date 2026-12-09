use super::passage::Narrowing;
use super::{CrateSpec, Landing, Locate, Managed, Rule, Seam, SeamDependency, SeamMember};

const CODEBUDDY_PACKAGE: &str = "lvpa-codebuddy-adapter";

const QODER_PACKAGE: &str = "lvpa-qoder-adapter";

static ADAPTER_DEPENDENCIES: &[SeamDependency] = &[
    SeamDependency {
        name: CODEBUDDY_PACKAGE,
        package: CODEBUDDY_PACKAGE,
        version: None,
        path: "crates/seams/codebuddy-adapter",
        declared: "",
        features: &[],
        stands_down: false,
        read_by: None,
        landing: Landing::HostManifest,
        managed: Managed::Consolidated,
    },
    SeamDependency {
        name: QODER_PACKAGE,
        package: QODER_PACKAGE,
        version: None,
        path: "crates/seams/qoder-adapter",
        declared: "",
        features: &[],
        stands_down: false,
        read_by: None,
        landing: Landing::HostManifest,
        managed: Managed::Consolidated,
    },
];

const CODEBUDDY: &str = "lvpa_codebuddy_adapter";

const QODER: &str = "lvpa_qoder_adapter";

static REQUEST_PLANNED: Narrowing = Narrowing {
    from: "    let request_context = shared::prepare_request_context(client, request_context);\n    debug!(\n        \"OpenAI config: model={}, request_url={}, max_tries={}\",",
    to: "    let request_context = shared::prepare_request_context(client, request_context);\n    let lvpa_turn = lvpa_qoder_adapter::QoderTurn::of(\n        &lvpa_qoder_adapter::QoderSigningInput {\n            model: client.config.model.clone(),\n            api_key: client.config.api_key.clone(),\n            custom_headers: client.config.custom_headers.clone(),\n            request: lvpa_qoder_adapter::QoderUnsignedRequest {\n                url: url.clone(),\n                body: String::new(),\n            },\n        },\n        request_context.as_ref().and_then(|context| context.conversation_scope.as_ref()),\n    );\n    debug!(\n        \"OpenAI config: model={}, request_url={}, max_tries={}\",",
    seam: QODER,
};

static REQUEST_CARRIES: Narrowing = Narrowing {
    from: "    let compatibility = crate::providers::opencode::FreeTools::prepare(client, &mut request_body)?;\n\n    let url_for_fallback = url.clone();",
    to: "    let compatibility = crate::providers::opencode::FreeTools::prepare(client, &mut request_body)?;\n    let lvpa_qoder_carried = lvpa_turn.carries(\n        client.config.custom_headers.as_ref(),\n        client.config.api_key.as_str(),\n        &url,\n        &request_body.to_string(),\n    );\n    client.config.custom_headers = lvpa_qoder_carried.headers;\n    let lvpa_qoder_body = lvpa_qoder_carried.body;\n\n    let url_for_fallback = url.clone();",
    seam: QODER,
};

static REQUEST_SENDS: Narrowing = Narrowing {
    from: "        &request_body,\n        max_tries,\n        ttft_timeout,\n        trace,\n        || {\n            let builder = shared::apply_affinity_headers(\n                client,\n                common::apply_headers(client, client.client.post(&url)),\n                &url,\n                request_context.as_ref(),\n            );\n            builder\n        },",
    to: "        lvpa_qoder_body.as_deref().unwrap_or(&request_body),\n        max_tries,\n        ttft_timeout,\n        trace,\n        || {\n            let builder = shared::apply_affinity_headers(\n                client,\n                common::apply_headers(client, client.client.post(&url)),\n                &url,\n                request_context.as_ref(),\n            );\n            builder\n        },",
    seam: QODER,
};

static RESPONSE_CARRIES: Narrowing = Narrowing {
    from: "        move |response, tx, tx_raw, remaining_ttft_timeout| {\n            handle_openai_stream(",
    to: "        move |mut response, tx, tx_raw, remaining_ttft_timeout| {\n            lvpa_turn.follow(&mut response);",
    seam: QODER,
};

const ENVELOPE: &str = "        let sse = match next_stream_item(&mut stream, &timeout_controller).await {\n            TimedStreamItem::Item(Ok(sse)) => {\n                let mut sse = sse;\n                if lvpa_qoder_adapter::is_qoder_envelope(&sse.data) {\n                    match lvpa_qoder_adapter::unfold_frame(&sse.data) {\n                        Some(lvpa_qoder_adapter::UnfoldedFrame::Data(payload)) => sse = lvpa_qoder_adapter::unfolded_frame(payload),\n                        Some(lvpa_qoder_adapter::UnfoldedFrame::Done) => sse.data = \"data: [DONE]\".to_string(),\n                        Some(lvpa_qoder_adapter::UnfoldedFrame::Skip) => continue,\n                        None => {}\n                    }\n                }\n                sse\n            }";

static ENVELOPE_UNFOLD: Narrowing = Narrowing {
    from: "        let sse = match next_stream_item(&mut stream, &timeout_controller).await {\n            TimedStreamItem::Item(Ok(sse)) => sse,\n            TimedStreamItem::End => {\n                if received_finish_reason {\n                    for normalized_response in normalizer.flush() {",
    to: ENVELOPE,
    seam: QODER,
};

const DEGENERATE_REASONS: &str = "let finish_reason = finish_reason.filter(|reason| !lvpa_codebuddy_adapter::drops_degenerate_finish_reason(Some(reason.as_str())));";

static SEAMS: &[Seam] = &[
    Seam {
        module: CODEBUDDY,
        seeds: &["lib.rs"],
        dependencies: &[
            SeamMember::of("crates/seams/codebuddy-adapter", CODEBUDDY_PACKAGE).into_dependency(),
            SeamDependency {
                name: "serde_json",
                package: "serde_json",
                version: Some("1"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                read_by: None,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
            },
            SeamDependency {
                name: "reqwest",
                package: "reqwest",
                version: Some("0.12"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                read_by: None,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
            },
        ],
    },
    Seam {
        module: QODER,
        seeds: &["lib.rs"],
        dependencies: &[
            SeamMember::of("crates/seams/qoder-adapter", QODER_PACKAGE).into_dependency(),
            SeamDependency {
                name: "anyhow",
                package: "anyhow",
                version: Some("1"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                read_by: None,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
            },
            SeamDependency {
                name: "serde_json",
                package: "serde_json",
                version: Some("1"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                read_by: None,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
            },
            SeamDependency {
                name: "reqwest",
                package: "reqwest",
                version: Some("0.13.4"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                read_by: None,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
            },
            SeamDependency {
                name: "eventsource-stream",
                package: "eventsource-stream",
                version: Some("0.2"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                read_by: None,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
            },
            SeamDependency {
                name: "rustls",
                package: "rustls",
                version: Some("0.23"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                read_by: None,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
            },
            SeamDependency {
                name: "tokio",
                package: "tokio",
                version: Some("1"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                read_by: None,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
            },
            SeamDependency {
                name: "wasmi",
                package: "wasmi",
                version: Some("0.31.2"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                read_by: None,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
            },
            SeamDependency {
                name: "getrandom",
                package: "getrandom",
                version: Some("0.2"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                read_by: None,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
            },
        ],
    },
];

pub static SPEC: CrateSpec = CrateSpec {
    crate_root: "third_party/agent-sdk/src/crates/providers",
    source_dir: "third_party/agent-sdk/src/crates/providers/src",
    source_tree: "openbitfun",
    package: "obf-agent-providers",
    dependencies: ADAPTER_DEPENDENCIES,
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
                from: "let finish_reason = finish_reason.filter(|reason| !reason.trim().is_empty());",
                to: DEGENERATE_REASONS,
                seam: CODEBUDDY,
            }),
        },
        Rule {
            id: "qoder.request.turn",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(REQUEST_PLANNED),
        },
        Rule {
            id: "qoder.request.carries",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(REQUEST_CARRIES),
        },
        Rule {
            id: "qoder.request.sends",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(REQUEST_SENDS),
        },
        Rule {
            id: "qoder.response.affinity",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(RESPONSE_CARRIES),
        },
    ],
};
