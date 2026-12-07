use super::{
    CrateEdges, CrateSpec, Landing, Locate, Managed, Rule, Seam, SeamBody, SeamDependency, SeamHost, SeamMember,
    SeamSeed,
};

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
        landing: Landing::HostManifest,
        managed: Managed::Consolidated,
        within: "",
    },
    SeamDependency {
        name: QODER_PACKAGE,
        package: QODER_PACKAGE,
        version: None,
        path: "crates/seams/qoder-adapter",
        declared: "",
        features: &[],
        stands_down: false,
        landing: Landing::HostManifest,
        managed: Managed::Consolidated,
        within: "",
    },
];

const CODEBUDDY: &str = "lvpa_codebuddy_adapter";

const QODER: &str = "lvpa_qoder_adapter";

/// The edges a card below a tree reads that this table writes: the managed runtime a MiniApp that states a backend runs on is
/// resolved by the crate that owns runtimes, and the card of the domain that asks for it takes that crate in under its own name.
const PRODUCT_DOMAINS_DEPENDENCIES: &[CrateEdges] = &[CrateEdges::of(
    "src/crates/services/services-core",
    "openbitfun-services-core",
    "openbitfun_services_core",
    &["process-runtime"],
)];

/// 包裹的是同一函数自己的调用：`handle_openai_stream` 的接缝体按写定的顺序调它一次，整段体落在那一次调用之前，
/// 函数签名、参数与可见性因此原样不动，只改它自己的函数体。
const ENVELOPE_HOST: &str = "handle_openai_stream";

/// 接缝体把宿主读到的每一条 SSE 帧先交 Qoder 适配器展开：信封展开成宿主本来就懂的形态，展开不出的信封照旧告警，
/// 非信封的帧原样交回，宿主读到的仍是它原本会读到的那一条。
const ENVELOPE: &str = "lvpa_qoder_stage: {\n                let lvpa_qoder_frames = match lvpa_qoder_adapter::unfold_frame(&sse.data) { Some(lvpa_qoder_adapter::UnfoldedFrame::Data(payload)) => vec![payload], Some(lvpa_qoder_adapter::UnfoldedFrame::Done) => vec![\"[DONE]\".to_string()], Some(lvpa_qoder_adapter::UnfoldedFrame::Skip) => Vec::new(), None => { if lvpa_qoder_adapter::envelope_is_unfamiliar(&sse.data) { warn!(\"Qoder envelope this adapter cannot unfold: {:?}\", sse.data); } vec![sse.data] } };\n                for raw in lvpa_qoder_frames {";

const DEGENERATE_REASONS: &str = "let finish_reason = finish_reason.filter(|reason| !lvpa_codebuddy_adapter::drops_degenerate_finish_reason(Some(reason.as_str())));";

const REQUEST_POLICY: &str = "|| {\n            let identity = lvpa_codebuddy_adapter::RequestFacts {\n                custom_headers: client.config.custom_headers.as_ref(),\n                api_key: &client.config.api_key,\n            }\n            .blind_affinity_headers(&url, &request_body.to_string());\n            let mut builder = shared::apply_affinity_headers(\n                client,\n                common::apply_headers(client, client.client.post(&lvpa_qoder_outgoing.url)),\n                &lvpa_qoder_outgoing.url,\n                request_context.as_ref(),\n            );\n            for (lvpa_codebuddy_name, lvpa_codebuddy_value) in identity.headers {\n                builder = builder.header(lvpa_codebuddy_name, lvpa_codebuddy_value);\n            }\n            for (lvpa_qoder_name, lvpa_qoder_value) in lvpa_qoder_outgoing.headers.iter() {\n                builder = builder.header(lvpa_qoder_name, lvpa_qoder_value);\n            }\n            match lvpa_session.header() {\n                Some(lvpa_cookie) => builder.header(reqwest::header::COOKIE, lvpa_cookie),\n                None => builder,\n            }\n        }";

const COSY_REQUEST: &str = "let mut request_body = try_build_request_body_with_context(\n        client,\n        &url,\n        openai_messages,\n        openai_tools,\n        extra_body,\n        request_context.as_ref(),\n    )?;\n    let mut lvpa_session = lvpa_qoder_adapter::AffinitySession::of_turn(\n        request_context.as_ref().and_then(|context| context.conversation_scope.as_ref()),\n    );\n    let lvpa_qoder_outgoing = lvpa_qoder_adapter::qoder_signed_outgoing(\n        &lvpa_qoder_adapter::QoderSigningInput {\n            model: client.config.model.clone(),\n            api_key: client.config.api_key.clone(),\n            custom_headers: client.config.custom_headers.clone(),\n            request: lvpa_qoder_adapter::QoderUnsignedRequest {\n                url: url.clone(),\n                body: request_body.to_string(),\n            },\n        },\n        None,\n    );\n    if lvpa_qoder_outgoing.url != url {\n        request_body = serde_json::Value::String(lvpa_qoder_outgoing.body.clone());\n    }";

static SEAMS: &[Seam] = &[
    Seam {
        module: CODEBUDDY,
        host: SeamHost::of("crates/seams/codebuddy-adapter/src/lib.rs"),
        body: SeamBody::of("crates/seams/codebuddy-adapter/src/lib.rs"),
        seed: SeamSeed::Module,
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
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
                within: "",
            },
            SeamDependency {
                name: "reqwest",
                package: "reqwest",
                version: Some("0.12"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
                within: "",
            },
        ],
    },
    Seam {
        module: QODER,
        host: SeamHost::of("crates/seams/qoder-adapter/src/lib.rs"),
        body: SeamBody::of("crates/seams/qoder-adapter/src/lib.rs"),
        seed: SeamSeed::Module,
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
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
                within: "",
            },
            SeamDependency {
                name: "serde_json",
                package: "serde_json",
                version: Some("1"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
                within: "",
            },
            SeamDependency {
                name: "reqwest",
                package: "reqwest",
                version: Some("0.13.4"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
                within: "",
            },
            SeamDependency {
                name: "rustls",
                package: "rustls",
                version: Some("0.23"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
                within: "",
            },
            SeamDependency {
                name: "tokio",
                package: "tokio",
                version: Some("1"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
                within: "",
            },
            SeamDependency {
                name: "wasmi",
                package: "wasmi",
                version: Some("0.31.2"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
                within: "",
            },
            SeamDependency {
                name: "getrandom",
                package: "getrandom",
                version: Some("0.2"),
                path: "",
                declared: "",
                features: &[],
                stands_down: false,
                landing: Landing::MemberManifest,
                managed: Managed::Replaced,
                within: "",
            },
        ],
    },
];

pub static PRODUCT_DOMAINS: CrateSpec = CrateSpec {
    crate_root: "src/crates/contracts/product-domains",
    source_dir: "src/crates/contracts/product-domains/src",
    source_tree: "openbitfun",
    package: "openbitfun-product-domains",
    crate_name: "openbitfun_product_domains",
    package_module: None,
    read_edges: PRODUCT_DOMAINS_DEPENDENCIES,
    dependencies: &[],
    seams: &[],
    rules: &[],
};

pub static SPEC: CrateSpec = CrateSpec {
    crate_root: "third_party/agent-sdk/src/crates/providers",
    source_dir: "third_party/agent-sdk/src/crates/providers/src",
    source_tree: "openbitfun",
    package: "obf-agent-providers",
    crate_name: "obf_agent_providers",
    package_module: None,
    read_edges: &[],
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
            id: "adapters.request.policy",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: "|| {\n            let builder = shared::apply_affinity_headers(\n                client,\n                common::apply_headers(client, client.client.post(&url)),\n                &url,\n                request_context.as_ref(),\n            );\n            builder\n        },",
                to: REQUEST_POLICY,
                seam: CODEBUDDY,
            }),
        },
        Rule {
            id: "adapters.request.establish",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: "let mut request_body = try_build_request_body_with_context(\n        client,\n        &url,\n        openai_messages,\n        openai_tools,\n        extra_body,\n        request_context.as_ref(),\n    )?;",
                to: COSY_REQUEST,
                seam: QODER,
            }),
        },
        Rule {
            id: "qoder.response.affinity",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Verified(super::passage::Narrowing {
                from: "move |response, tx, tx_raw, remaining_ttft_timeout| {\n            handle_openai_stream(",
                to: "move |mut response, tx, tx_raw, remaining_ttft_timeout| {\n            lvpa_session.follow(&mut response);\n            handle_openai_stream(",
                seam: QODER,
            }),
        },
    ],
};
