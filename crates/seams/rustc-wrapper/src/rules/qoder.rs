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
    host: SeamHost::of(SEAM),
    body: SeamBody::of(SEAM),
    seed: SeamSeed::Module,
    seeds: &[SEAM],
    dependencies: SEAM_DEPENDENCIES,
}];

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
};
