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

/// 宿主读到的每一条 SSE 帧先交 Qoder 适配器展开：信封展开成宿主本来就懂的形态，展开不出的信封照旧告警，
/// 非信封的帧原样交回，宿主读到的仍是它原本会读到的那一条。展开出的帧由适配器排在同一列里，宿主按列取帧，
/// 不另行一次等待，也不另动它的超时控制器。
const ENVELOPE_HOST: &str = "let lvpa_qoder_frame = match lvpa_qoder_unfolded.pop_front() {
            Some(lvpa_qoder_frame) => lvpa_qoder_frame,
            None => match next_stream_item(&mut stream, &timeout_controller).await {
                TimedStreamItem::Item(Ok(sse)) => match lvpa_qoder_adapter::unfold_frame(&sse.data) {
                    Some(lvpa_qoder_adapter::UnfoldedFrame::Data(payload)) => lvpa_qoder_adapter::unfolded_frame(payload),
                    Some(lvpa_qoder_adapter::UnfoldedFrame::Done) => lvpa_qoder_adapter::unfolded_frame(\"[DONE]\".to_string()),
                    Some(lvpa_qoder_adapter::UnfoldedFrame::Skip) => continue,
                    None => sse,
                },
                TimedStreamItem::End => TimedStreamItem::End,
                TimedStreamItem::TimedOut(stage) => TimedStreamItem::TimedOut(stage),
            },
        };";

const ENVELOPE: &str = "let mut lvpa_qoder_unfolded = std::collections::VecDeque::new();\n        let lvpa_qoder_frame = match lvpa_qoder_unfolded.pop_front() {\n            Some(lvpa_qoder_frame) => lvpa_qoder_frame,\n            None => match next_stream_item(&mut stream, &timeout_controller).await {\n                TimedStreamItem::Item(Ok(sse)) => match lvpa_qoder_adapter::unfold_frame(&sse.data) {\n                    Some(lvpa_qoder_adapter::UnfoldedFrame::Data(payload)) => lvpa_qoder_adapter::unfolded_frame(payload),\n                    Some(lvpa_qoder_adapter::UnfoldedFrame::Done) => lvpa_qoder_adapter::unfolded_frame(\"[DONE]\".to_string()),\n                    Some(lvpa_qoder_adapter::UnfoldedFrame::Skip) => continue,\n                    None => sse,\n                },\n                TimedStreamItem::End => TimedStreamItem::End,\n                TimedStreamItem::TimedOut(stage) => TimedStreamItem::TimedOut(stage),\n            },\n        };";

static REQUEST_ESTABLISH: Narrowing = Narrowing {
    from: "let mut request_body = try_build_request_body_with_context(\n        client,\n        &url,\n        openai_messages,\n        openai_tools,\n        extra_body,\n        request_context.as_ref(),\n    )?;",
    to: "let mut request_body = try_build_request_body_with_context(\n        client,\n        &url,\n        openai_messages,\n        openai_tools,\n        extra_body,\n        request_context.as_ref(),\n    )?;\n    let lvpa_qoder_outgoings = if !lvpa_qoder_adapter::is_qoder_url(&url) {\n        Vec::new()\n    } else {\n        let lvpa_qoder_signed = lvpa_qoder_adapter::qoder_signed_outgoing(\n            &lvpa_qoder_adapter::QoderSigningInput {\n                model: client.config.model.clone(),\n                api_key: client.config.api_key.clone(),\n                custom_headers: client.config.custom_headers.clone(),\n                request: lvpa_qoder_adapter::QoderUnsignedRequest {\n                    url: url.clone(),\n                    body: request_body.to_string(),\n                },\n            },\n            None,\n        );\n        if lvpa_qoder_signed.url != url {\n            request_body = serde_json::Value::String(lvpa_qoder_signed.body.clone());\n        }\n        vec![lvpa_qoder_signed]\n    };\n    let lvpa_qoder_sends = std::sync::Arc::new(std::sync::Mutex::new(lvpa_qoder_outgoings.into_iter()));\n    let lvpa_qoder_next_send = std::sync::Arc::clone(&lvpa_qoder_sends);",
    seam: QODER,
};

static REQUEST_POLICY: Narrowing = Narrowing {
    from: "|| {\n            let identity = lvpa_codebuddy_adapter::RequestFacts {\n                custom_headers: client.config.custom_headers.as_ref(),\n                api_key: &client.config.api_key,\n            }\n            .blind_affinity_headers(&url, &request_body.to_string());\n            let mut builder = shared::apply_affinity_headers(\n                client,\n                common::apply_headers(client, client.client.post(&url)),\n                &url,\n                request_context.as_ref(),\n            );\n            for (lvpa_codebuddy_name, lvpa_codebuddy_value) in identity.headers {\n                builder = builder.header(lvpa_codebuddy_name, lvpa_codebuddy_value);\n            }\n            match lvpa_qoder_session.header() {\n                Some(lvpa_qoder_cookie) => builder.header(reqwest::header::COOKIE, lvpa_qoder_cookie),\n                None => builder,\n            }\n        },",
    to: "|| {\n            let identity = lvpa_codebuddy_adapter::RequestFacts {\n                custom_headers: client.config.custom_headers.as_ref(),\n                api_key: &client.config.api_key,\n            }\n            .blind_affinity_headers(&url, &request_body.to_string());\n            let lvpa_qoder_send = lvpa_qoder_next_send\n                .lock()\n                .expect(\"the turn's sends are not held across a panic\")\n                .next()\n                .expect(\"every attempt of a turn is one of its sends\");\n            let mut builder = shared::apply_affinity_headers(\n                client,\n                common::apply_headers(client, client.client.post(&lvpa_qoder_send.url)),\n                &lvpa_qoder_send.url,\n                request_context.as_ref(),\n            );\n            for (lvpa_codebuddy_name, lvpa_codebuddy_value) in identity.headers {\n                builder = builder.header(lvpa_codebuddy_name, lvpa_codebuddy_value);\n            }\n            for (lvpa_qoder_name, lvpa_qoder_value) in lvpa_qoder_send.headers.iter() {\n                builder = builder.header(lvpa_qoder_name, lvpa_qoder_value);\n            }\n            builder\n        },",
    seam: QODER,
};

static RESPONSE_CARRIES: Narrowing = Narrowing {
    from: "move |mut response, tx, tx_raw, remaining_ttft_timeout| {\n            lvpa_qoder_session.follow(&mut response);",
    to: "move |response, tx, tx_raw, remaining_ttft_timeout| {\n            let mut response = response;\n            lvpa_qoder_session.follow(&mut response);",
    seam: QODER,
};

static SEAMS_REQUEST: Narrowing = Narrowing {
    from: "let mut lvpa_qoder_session = lvpa_qoder_adapter::AffinitySession::of_turn(\n        request_context.as_ref().and_then(|context| context.conversation_scope.as_ref()),\n    );",
    to: "let lvpa_qoder_session = lvpa_qoder_adapter::AffinitySession::of_turn(\n        request_context.as_ref().and_then(|context| context.conversation_scope.as_ref()),\n    );",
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
            locate: Locate::Composition(super::composition::Composition::Envelope {
                host: ENVELOPE_HOST,
                envelope: ENVELOPE,
                seam: QODER,
                entry: ENVELOPE_HOST,
            }),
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
            id: "qoder.request.session",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(SEAMS_REQUEST),
        },
        Rule {
            id: "qoder.request.establish",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(REQUEST_ESTABLISH),
        },
        Rule {
            id: "adapters.request.policy",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(REQUEST_POLICY),
        },
        Rule {
            id: "qoder.response.affinity",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(RESPONSE_CARRIES),
        },
    ],
};
