use super::{
    CrateSpec, Landing, Locate, Managed, Rule, Seam, SeamBody, SeamDependency, SeamHost, SeamSeed,
};

const SEAM: &str = "crates/seams/codebuddy-adapter/src/lib.rs";

pub static SEAM_DEPENDENCIES: &[SeamDependency] = &[SeamDependency {
    name: "lvpa-codebuddy-adapter",
    package: "lvpa-codebuddy-adapter",
    version: None,
    path: "crates/seams/codebuddy-adapter",
    declared: "",
    features: &[],
    stands_down: false,
    landing: Landing::HostManifest,
    managed: Managed::Consolidated,
}];

pub static SEAMS: &[Seam] = &[Seam {
    module: "codebuddy_adapter",
    host: SeamHost::checked(SEAM),
    body: SeamBody::checked(SEAM),
    seed: SeamSeed::Module,
    seeds: &[SEAM],
    dependencies: SEAM_DEPENDENCIES,
}];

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
            id: "codebuddy.finish_reason_degenerate",
            file: "stream/stream_handler/openai.rs",
            hold_back_in: None,
            locate: Locate::Surround(super::rename::Surround {
                from: "self.inline_think_parser.normalize_response(response)",
                to: "self.inline_think_parser.normalize_response(response)",
                seam: "codebuddy_adapter",
                assembled: None,
                row: None,
            }),
        },
        Rule {
            id: "codebuddy.request_identity_headers",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Surround(super::rename::Surround {
                from: "shared::apply_affinity_headers(client)",
                to: "shared::apply_affinity_headers(client)",
                seam: "codebuddy_adapter",
                assembled: None,
                row: None,
            }),
        },
    ],
    carries: &[],
};
