use super::{
    CrateSpec, Locate, Managed, Rule, Seam, SeamBody, SeamDependency, SeamHost, SeamSeed,
};

const SEAM: &str = "crates/seams/qoder-adapter/src/lib.rs";

static SEAM_DEPENDENCIES: &[SeamDependency] = &[SeamDependency {
    name: "lvpa-qoder-adapter",
    package: "lvpa-qoder-adapter",
    version: None,
    path: "crates/seams/qoder-adapter",
    declared: "",
    features: &[],
    stands_down: false,
    landing: super::Landing::HostManifest,
    managed: Managed::Consolidated,
}];

pub static SEAMS: &[Seam] = &[Seam {
    module: "qoder_adapter",
    host: SeamHost::checked(SEAM),
    body: SeamBody::checked(SEAM),
    seed: SeamSeed::Module,
    seeds: &[SEAM],
    dependencies: SEAM_DEPENDENCIES,
}];

const SIGNED_HEADERS: &str = "let builder = {\n    let request_body_text = request_body.to_string();\n    let qoder_input = qoder_adapter::QoderSigningInput {\n        model: client.config.model.clone(),\n        api_key: client.config.api_key.clone(),\n        custom_headers: client.config.custom_headers.clone(),\n    };\n    let qoder_signed = qoder_adapter::qoder_body_override_input(&qoder_input, &url, &request_body_text);\n    let mut target = shared::apply_affinity_headers(\n        client,\n        common::apply_headers(client, client.client.post(&url)),\n        &url,\n        request_context.as_ref(),\n    );\n    if let Some((signed_url, signed_body)) = qoder_signed {\n        let mut signed = common::apply_headers(client, client.client.post(&signed_url));\n        for (name, value) in qoder_adapter::qoder_header_pairs(&qoder_input, &signed_url, &signed_body, Some(&signed_body)) {\n            signed = signed.header(name, value);\n        }\n        target = signed;\n    }\n    target\n};";

const ENVELOPE: &str = "let raw = match qoder_adapter::unfold_frame(&sse.data) {\n    Some(qoder_adapter::UnfoldedFrame::Data(payload)) => payload,\n    Some(qoder_adapter::UnfoldedFrame::Done) => \"[DONE]\".to_string(),\n    Some(qoder_adapter::UnfoldedFrame::Skip) => continue,\n    None => {\n        if qoder_adapter::envelope_is_unfamiliar(&sse.data) {\n            warn!(target: AI_STREAM_RESPONSE_TARGET, \"Qoder envelope this adapter cannot unfold: {:?}\", sse.data);\n        }\n        sse.data\n    }\n};";

pub static SPEC: CrateSpec = CrateSpec {
    crate_path: "src/crates/adapters/ai-adapters/src",
    source_tree: "openbitfun",
    package: "openbitfun-ai-adapters",
    crate_name: "openbitfun_ai_adapters",
    package_module: None,
    root: None,
    dependencies: SEAM_DEPENDENCIES,
    seams: SEAMS,
    rules: &[
        Rule {
            id: "qoder.request.signed_headers",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Surround(super::rename::Surround {
                from: "shared::apply_affinity_headers(client)",
                to: SIGNED_HEADERS,
                seam: "qoder_adapter",
                assembled: None,
                row: None,
            }),
        },
        Rule {
            id: "qoder.response.envelope",
            file: "stream/stream_handler/openai.rs",
            hold_back_in: None,
            locate: Locate::Surround(super::rename::Surround {
                from: "let raw = sse.data;",
                to: ENVELOPE,
                seam: "qoder_adapter",
                assembled: None,
                row: None,
            }),
        },
    ],
    carries: &[],
};
