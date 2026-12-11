use super::passage::Rewrite;
use super::{CrateSpec, Locate, Located, OwnedCrate, Rule, Seam, SeamDependency};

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
            locate: Locate::Named(Rewrite {
                name: "handle_openai_stream",
                kind: Located::Fn,
                seam: QODER,
                entry: None,
                host: None,
            }),
        },
        Rule {
            id: "codebuddy.terminal.empty_reason",
            file: "stream/types/openai.rs",
            hold_back_in: None,
            locate: Locate::Named(Rewrite {
                name: "into_unified_response_parts",
                kind: Located::Fn,
                seam: CODEBUDDY,
                entry: None,
                host: None,
            }),
        },
        Rule {
            id: "qoder.request",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Named(Rewrite {
                name: "send_stream",
                kind: Located::Fn,
                seam: QODER,
                entry: None,
                host: None,
            }),
        },
        Rule {
            id: "qoder.request.headers",
            file: "providers/openai/chat.rs",
            hold_back_in: None,
            locate: Locate::Named(Rewrite {
                name: "send_stream",
                kind: Located::Fn,
                seam: QODER,
                entry: None,
                host: None,
            }),
        },
    ],
};
