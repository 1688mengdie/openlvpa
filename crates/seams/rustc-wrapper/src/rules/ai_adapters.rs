use super::{CrateSpec, HostedSeam, Located, OwnedCrate, Rule, Seam, SeamDependency};

/// The two crates this repository adds for the two providers, each stated once: the place it stands at, the package its
/// card states, the name it lands under, and the face its body is read from.
const CODEBUDDY: OwnedCrate = OwnedCrate {
    path: "crates/seams/codebuddy-adapter",
    package: "lvpa-codebuddy-adapter",
    landed: "lvpa_codebuddy_adapter",
    source: "src/lib.rs",
};

const QODER: OwnedCrate = OwnedCrate {
    path: "crates/seams/qoder-adapter",
    package: "lvpa-qoder-adapter",
    landed: "lvpa_qoder_adapter",
    source: "src/lib.rs",
};

const PROVIDERS: &str = "third_party/agent-sdk/src/crates/providers";

/// The packages the faces of these two crates read. A card of this repository states a version once, and the lock under the
/// workspace it resolves fixes it.
const CODEBUDDY_READS: &[SeamDependency] = &[SeamDependency::member("serde_json")];

const QODER_READS: &[SeamDependency] = &[
    SeamDependency::member("anyhow"),
    SeamDependency::member("getrandom"),
    SeamDependency::member("hex"),
    SeamDependency::member("reqwest"),
    SeamDependency::member("serde_json"),
    SeamDependency::member("sha2"),
    SeamDependency::member("wasmi"),
];

const SEAMS: &[Seam] = &[
    Seam {
        owned: CODEBUDDY,
        edges: CODEBUDDY_READS,
    },
    Seam {
        owned: QODER,
        edges: QODER_READS,
    },
];

const HOSTED: &[HostedSeam] = &[
    HostedSeam::of(&SEAMS[0], "openbitfun", "src/crates/adapters"),
    HostedSeam::of(&SEAMS[1], "openbitfun", "src/crates/adapters"),
];

const ADD: &[SeamDependency] = &[
    SeamDependency::seam_crate(CODEBUDDY.package, CODEBUDDY.path, Some("openbitfun")),
    SeamDependency::seam_crate(QODER.package, QODER.path, Some("openbitfun")),
];

pub static SPEC: CrateSpec = CrateSpec {
    crate_root: PROVIDERS,
    source_tree: "openbitfun",
    package: "obf-agent-providers",
    hosted: HOSTED,
    seams: SEAMS,
    rules: &[
        Rule {
            id: "openai.chat.affinity",
            file: "third_party/agent-sdk/src/crates/providers/src/providers/openai/chat.rs",
            seam: CODEBUDDY.landed,
            name: "send_stream",
            kind: Located::Fn,
        },
        Rule {
            id: "openai.wire.body",
            file: "third_party/agent-sdk/src/crates/providers/src/providers/openai/chat.rs",
            seam: QODER.landed,
            name: "try_build_request_body_with_context",
            kind: Located::Fn,
        },
        Rule {
            id: "openai.wire.envelope",
            file: "third_party/agent-sdk/src/crates/providers/src/providers/openai/chat.rs",
            seam: QODER.landed,
            name: "handle_openai_stream",
            kind: Located::Use,
        },
    ],
};
