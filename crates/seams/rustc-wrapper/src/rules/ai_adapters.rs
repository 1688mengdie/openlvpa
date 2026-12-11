use super::{CrateSpec, HostedSeam, Located, OwnedCrate, Rule, Seam, SeamDependency};

const CODEBUDDY_PACKAGE: &str = "lvpa-codebuddy-adapter";

const QODER_PACKAGE: &str = "lvpa-qoder-adapter";

const CODEBUDDY: &str = "lvpa_codebuddy_adapter";

const QODER: &str = "lvpa_qoder_adapter";

const CODEBUDDY_LANDED: &str = "lvpa_codebuddy_adapter";

const QODER_LANDED: &str = "lvpa_qoder_adapter";

const CODEBUDDY_PATH: &str = "crates/seams/codebuddy-adapter";

const QODER_PATH: &str = "crates/seams/qoder-adapter";

const CODEBUDDY_SOURCE: &str = "src/lib.rs";

/** The crate every rule of this spec is written for: a seam lands once, and each file it lands in names the one seam of it. */
const PROFILE: &str = "ai_adapters";

/** The provider whose requests the affinity headers go on, read off the tree rather than restated here. */
const PROVIDERS: &str = "third_party/agent-sdk/src/crates/providers/src/providers";

const CRATE_ROOT: &str = "third_party/agent-sdk/src/crates/providers";

const ADAPTER_ROOT: &str = "src/crates/adapters/ai-adapters";

const CODEBUDDY_MEMBER: SeamDependency = SeamDependency::seam_crate(CODEBUDDY_PACKAGE, CODEBUDDY_PATH, None);

const QODER_MEMBER: SeamDependency = SeamDependency::seam_crate(QODER_PACKAGE, QODER_PATH, None);

static SEAMS: &[Seam] = &[
    Seam {
        owned: OwnedCrate {
            path: CODEBUDDY_PATH,
            package: CODEBUDDY_PACKAGE,
            module: CODEBUDDY,
            landed: CODEBUDDY_LANDED,
            source: CODEBUDDY_SOURCE,
        },
        edges: &[CODEBUDDY_MEMBER, SeamDependency::member("serde_json")],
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
        ],
    },
];

static HOSTED: &[HostedSeam] = &[
    HostedSeam::of(&SEAMS[0], "openbitfun", ADAPTER_ROOT, PROFILE),
    HostedSeam::of(&SEAMS[1], "openbitfun", ADAPTER_ROOT, PROFILE),
];

pub static SPEC: CrateSpec = CrateSpec {
    crate_root: CRATE_ROOT,
    source_tree: "openbitfun",
    package: "obf-agent-providers",
    hosted: HOSTED,
    seams: SEAMS,
    rules: &[
        Rule {
            id: "qoder.response.envelope",
            file: "third_party/agent-sdk/src/crates/providers/src/stream/stream_handler/openai.rs",
            hold_back_in: None,
            profile: QODER,
            seam: QODER,
            entry: None,
            name: "handle_openai_stream",
            kind: Located::Fn,
            host: None,
        },
        Rule {
            id: "codebuddy.terminal.empty_reason",
            file: "third_party/agent-sdk/src/crates/providers/src/stream/types/openai.rs",
            hold_back_in: None,
            profile: CODEBUDDY,
            seam: CODEBUDDY,
            entry: None,
            name: "into_unified_response_parts",
            kind: Located::Fn,
            host: None,
        },
        Rule {
            id: "qoder.request",
            file: "third_party/agent-sdk/src/crates/providers/src/providers/openai/chat.rs",
            hold_back_in: None,
            profile: QODER,
            seam: QODER,
            entry: None,
            name: "send_stream",
            kind: Located::Fn,
            host: None,
        },
        Rule {
            id: "codebuddy.affinity",
            file: "third_party/agent-sdk/src/crates/providers/src/providers/shared.rs",
            hold_back_in: None,
            profile: CODEBUDDY,
            seam: CODEBUDDY,
            entry: None,
            name: "apply_affinity_headers",
            kind: Located::Fn,
            host: None,
        },
    ],
};
