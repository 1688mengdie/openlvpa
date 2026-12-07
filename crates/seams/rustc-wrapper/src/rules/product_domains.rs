use super::{CrateSpec, Landing, Managed, SeamDependency};

/// The crate the patches on `services-integrations` and the desktop shell write a body against: it is no seam, so its spec
/// carries no seam and no rule, and the one edge it owes is the crate its own card reads.
const SERVICES_CORE: &str = "openbitfun-services-core";

static DEPENDENCIES: &[SeamDependency] = &[SeamDependency {
    name: SERVICES_CORE,
    package: SERVICES_CORE,
    version: None,
    path: "src/crates/services/services-core",
    declared: "",
    features: &[],
    stands_down: false,
    read_by: Some("openbitfun"),
    landing: Landing::MemberManifest,
    managed: Managed::Host,
}];

pub static SPEC: CrateSpec = CrateSpec {
    crate_root: "src/crates/contracts/product-domains",
    source_dir: "src/crates/contracts/product-domains/src",
    source_tree: "openbitfun",
    package: "openbitfun-product-domains",
    crate_name: "openbitfun_product_domains",
    package_module: None,
    dependencies: DEPENDENCIES,
    seams: &[],
    rules: &[],
};
