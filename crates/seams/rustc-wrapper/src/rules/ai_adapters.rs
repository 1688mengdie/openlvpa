use super::{CrateSpec, Landing, Locate, Managed, Rule, SeamDependency};

static ADAPTER_DEPENDENCIES: &[SeamDependency] = &[
    SeamDependency {
        name: "lvpa-codebuddy-adapter",
        package: "lvpa-codebuddy-adapter",
        version: None,
        path: "crates/seams/codebuddy-adapter",
        declared: "",
        features: &[],
        stands_down: false,
        landing: Landing::HostManifest,
        managed: Managed::Consolidated,
    },
    SeamDependency {
        name: "lvpa-qoder-adapter",
        package: "lvpa-qoder-adapter",
        version: None,
        path: "crates/seams/qoder-adapter",
        declared: "",
        features: &[],
        stands_down: false,
        landing: Landing::HostManifest,
        managed: Managed::Consolidated,
    },
];

const ENVELOPE: &str = "let raw = match lvpa_qoder_adapter::unfold_frame(&sse.data) { Some(lvpa_qoder_adapter::UnfoldedFrame::Data(payload)) => payload, Some(lvpa_qoder_adapter::UnfoldedFrame::Done) => \"[DONE]\".to_string(), Some(lvpa_qoder_adapter::UnfoldedFrame::Skip) => continue, None => { if lvpa_qoder_adapter::envelope_is_unfamiliar(&sse.data) { warn!(\"Qoder envelope this adapter cannot unfold: {:?}\", sse.data); } sse.data } };";

const DEGENERATE_REASON: &str = "let finish_reason = finish_reason.filter(|reason| !reason.trim().is_empty());";

const DEGENERATE_REASONS: &str = "let finish_reason = finish_reason.filter(|reason| !lvpa_codebuddy_adapter::drops_degenerate_finish_reason(Some(reason.as_str())));";

pub static SPEC: CrateSpec = CrateSpec {
    crate_path: "src/crates/adapters/ai-adapters/src",
    source_tree: "openbitfun",
    package: "openbitfun-ai-adapters",
    crate_name: "openbitfun_ai_adapters",
    package_module: None,
    root: None,
    dependencies: ADAPTER_DEPENDENCIES,
    seams: &[],
    rules: &[
        Rule {
            id: "qoder.response.envelope",
            file: "stream/stream_handler/openai.rs",
            hold_back_in: None,
            locate: Locate::Surround(super::rename::Surround {
                from: "let raw = sse.data;",
                to: ENVELOPE,
                seam: "",
                assembled: None,
                row: None,
            }),
        },
        Rule {
            id: "codebuddy.terminal.empty_reason",
            file: "stream/types/openai.rs",
            hold_back_in: None,
            locate: Locate::Surround(super::rename::Surround {
                from: DEGENERATE_REASON,
                to: DEGENERATE_REASONS,
                seam: "",
                assembled: None,
                row: None,
            }),
        },
    ],
};
