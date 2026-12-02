use super::{
    carry, CrateSpec, Landing, Locate, Managed, Rule, Seam, SeamBody, SeamDependency, SeamHost,
    SeamSeed,
};

const SEAM: &str = "crates/seams/openalgo-backend/src/lib.rs";

const APP_ENTRY: &str = "fn main() {\n    // `openalgo-desktop mcp ...`: the MCP stdio server for AI clients. It\n    // talks to the running app over loopback and never starts Tauri or\n    // opens the data directory (crate::mcp::stdio).\n    let args: Vec<String> = std::env::args().collect();\n    if args.get(1).map(String::as_str) == Some(\"mcp\") {\n        std::process::exit(openalgo_desktop_lib::mcp::stdio::main(&args[2..]));\n    }\n    openalgo_desktop_lib::run()\n}";

const SHELL_ENTRY: &str = "fn main() {\n    // `openalgo-desktop mcp ...`: the MCP stdio server for AI clients. It\n    // talks to the running app over loopback and never starts Tauri or\n    // opens the data directory (crate::mcp::stdio).\n    let args: Vec<String> = std::env::args().collect();\n    if args.get(1).map(String::as_str) == Some(\"mcp\") {\n        std::process::exit(openalgo_desktop_lib::mcp::stdio::main(&args[2..]));\n    }\n    openalgo_backend::run()\n}";

pub static SEAM_DEPENDENCIES: &[SeamDependency] = &[SeamDependency {
    name: "lvpa-openalgo-backend",
    package: "lvpa-openalgo-backend",
    version: None,
    path: "crates/seams/openalgo-backend",
    declared: "",
    features: &[],
    stands_down: false,
    landing: Landing::HostManifest,
    managed: Managed::Consolidated,
}];

pub static SEAMS: &[Seam] = &[Seam {
    module: "openalgo_backend",
    host: SeamHost::checked(SEAM),
    body: SeamBody::checked(SEAM),
    seed: SeamSeed::Module,
    seeds: &[SEAM],
    dependencies: SEAM_DEPENDENCIES,
}];

pub static SPEC: CrateSpec = CrateSpec {
    crate_path: "src-tauri/src",
    source_tree: "openalgo-desktop",
    package: "openalgo-desktop",
    crate_name: "openalgo_desktop_lib",
    package_module: None,
    root: None,
    dependencies: SEAM_DEPENDENCIES,
    seams: SEAMS,
    rules: &[Rule {
        id: "openalgo.entry.is_the_shell_main_window",
        file: "main.rs",
        hold_back_in: None,
        locate: Locate::Passage(carry::Passage {
            function: "main",
            from: APP_ENTRY,
            to: SHELL_ENTRY,
            seam: "openalgo_backend",
        }),
    }],
    carries: &[],
};
