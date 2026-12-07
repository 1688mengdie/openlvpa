use super::{CrateSpec, Landing, Locate, Managed, Rule, Seam, SeamDependency, SeamMember};

const CODEBUDDY_PACKAGE: &str = "lvpa-codebuddy-adapter";

const QODER_PACKAGE: &str = "lvpa-qoder-adapter";

/// The keys the adapter crates read through `workspace = true`, stated by the seam crate that reads them: the crate the seams
/// are injected into names them itself, so the module written into it reads every key its source already spells. The registry
/// settings `reqwest` inherits come with the mirror root, which states that one series for every crate of its workspace.
static MEMBER_EDGES: &[SeamDependency] = &[
    SeamMember::member("serde"), SeamMember::member("anyhow"), SeamMember::member("rustls"),
    SeamMember::member("tokio"), SeamMember::member("wasmi"), SeamMember::member("getrandom"),
];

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

const DEGENERATE_REASONS: &str = "let finish_reason = finish_reason.filter(|reason| !lvpa_codebuddy_adapter::drops_degenerate_finish_reason(Some(reason.as_str())));";

const REQUEST_POLICY: &str = "|| {\n            let lvpa_session = lvpa_qoder_adapter::AffinitySession::of_turn(\n                request_context.as_ref().and_then(|context| context.conversation_scope.as_ref()),\n            );
            let identity = lvpa_codebuddy_adapter::RequestFacts {
                custom_headers: client.config.custom_headers.as_ref(),
                api_key: &client.config.api_key,
            }
            .blind_affinity_headers(&url, &request_body.to_string());
            let mut builder = shared::apply_affinity_headers(
                client,
                common::apply_headers(client, client.client.post(&lvpa_qoder_outgoing.url)),
                &lvpa_qoder_outgoing.url,
                request_context.as_ref(),
            );
            for (lvpa_codebuddy_name, lvpa_codebuddy_value) in identity.headers {
                builder = builder.header(lvpa_codebuddy_name, lvpa_codebuddy_value);
            }
            for (lvpa_qoder_name, lvpa_qoder_value) in lvpa_qoder_outgoing.headers.iter() {
                builder = builder.header(lvpa_qoder_name, lvpa_qoder_value);
            }
            let builder = match *lvpa_session.lock().header() {
                Some(lvpa_cookie) => builder.header(reqwest::header::COOKIE, lvpa_cookie),
                None => builder,
            };
            builder
        }";

const COSY_REQUEST: &str = "    let lvpa_qoder_signed = lvpa_qoder_adapter::qoder_signed_outgoing(\n        &lvpa_qoder_adapter::QoderSigningInput {\n            model: client.config.model.clone(),\n            api_key: client.config.api_key.clone(),\n            custom_headers: client.config.custom_headers.clone(),\n            request: lvpa_qoder_adapter::QoderUnsignedRequest {\n                url: url.clone(),\n                body: request_body.to_string(),\n            },\n        },\n        None,\n    );\n    if lvpa_qoder_signed.url != url {\n        request_body = serde_json::Value::String(lvpa_qoder_signed.body.clone());\n    }";

static SEAMS: &[Seam] = &[
    Seam {
        module: CODEBUDDY,
        seeds: &["lib.rs"],
        dependencies: MEMBER_EDGES,
    },
    Seam {
        module: QODER,
        seeds: &["lib.rs"],
        dependencies: MEMBER_EDGES,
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
            id: "adapters.request.establish",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: "    let mut request_body = try_build_request_body_with_context(\n        client,\n        &url,\n        openai_messages,\n        openai_tools,\n        extra_body,\n        request_context.as_ref(),\n    )?;",
                to: COSY_REQUEST,
                seam: QODER,
            }),
        },
        Rule {
            id: "adapters.request.policy",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: "let mut builder = shared::apply_affinity_headers(\n                client,\n                common::apply_headers(client, client.client.post(&url)),\n                &url,\n                request_context.as_ref(),\n            );",
                to: REQUEST_POLICY,
                seam: CODEBUDDY,
            }),
        },
        Rule {
            id: "qoder.response.affinity",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: "move |mut response, tx, tx_raw, remaining_ttft_timeout| {\n            handle_openai_stream(",
                to: "move |mut response, tx, tx_raw, remaining_ttft_timeout| {\n            lvpa_session.lock().follow(&mut response);\n            handle_openai_stream(",
                seam: QODER,
            }),
        },
    ],
};
