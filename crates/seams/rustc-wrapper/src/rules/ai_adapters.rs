use super::holds::Site;
use super::{CrateSpec, HostedSeam, OwnedCrate, Seam, SeamDependency};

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

/// The one directory this repository's own crates stand under, which is where a body a site lands is read from.
const SEED: &str = "crates/wiring/seams";

/// The members a seam crate is read with: the packages its face states, at the versions the lock the workspace takes
/// resolves them to.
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

/// The unit of the crate's client the two providers are read at: the one call that puts a configured header on a request,
/// and the seed file stating the headers the two providers answer with. The call stands as the tree states it, and the
/// headers land in a module beside it, so a crate the host already builds reads two providers more and none of its own
/// units is rewritten.
const HOLDS: &[Site] = &[Site {
    file: "src/providers/shared.rs",
    form: "call",
    name: "apply_custom_headers",
    writes: "crates/wiring/seams/providers.headers.rs",
}];

pub static SPEC: CrateSpec = CrateSpec {
    crate_root: PROVIDERS,
    source_tree: "openbitfun",
    seed_root: SEED,
    hosted: HOSTED,
    seams: SEAMS,
    holds: HOLDS,
};
