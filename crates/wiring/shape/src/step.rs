#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Step {
    Wrapper,
    Take,
    Absorb,
    Settle,
    Merge,
    Mirror,
    Strip,
    Deshell,
    Seam,
    Patches,
    Install,
    Frontend,
    Dev,
    Build,
}

pub struct Guarantee {
    pub on_disk: &'static [&'static str],
    pub leaves: &'static [&'static str],
}

impl Step {
    /// The step this one is read after, and `None` for the step the chain opens with: two entrances
    /// share one order up to the step each of them ends at, so the order a run takes is read off
    /// this rather than off one table both of them would have to end at.
    pub fn after(self) -> Option<Step> {
        match self {
            Step::Wrapper => None,
            Step::Take => Some(Step::Wrapper),
            Step::Absorb => Some(Step::Take),
            Step::Settle => Some(Step::Absorb),
            Step::Merge => Some(Step::Settle),
            Step::Strip => Some(Step::Merge),
            Step::Mirror => Some(Step::Strip),
            Step::Deshell => Some(Step::Mirror),
            Step::Seam => Some(Step::Deshell),
            Step::Patches => Some(Step::Seam),
            Step::Install => Some(Step::Patches),
            Step::Frontend => Some(Step::Install),
            Step::Build => Some(Step::Frontend),
            Step::Dev => Some(Step::Frontend),
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Step::Wrapper => "wrapper",
            Step::Take => "take",
            Step::Absorb => "absorb",
            Step::Merge => "merge",
            Step::Strip => "strip",
            Step::Deshell => "deshell",
            Step::Mirror => "mirror",
            Step::Seam => "seam",
            Step::Settle => "settle",
            Step::Patches => "patches",
            Step::Install => "install",
            Step::Frontend => "frontend",
            Step::Dev => "dev",
            Step::Build => "build",
        }
    }

    pub fn guarantee(self) -> Guarantee {
        match self {
            Step::Wrapper => Guarantee {
                on_disk: &["host-manifest", "host-lock"],
                leaves: &["rustc-wrapper", "capability-panorama", "rustc-wrapper-build-dir"],
            },
            Step::Take => Guarantee {
                on_disk: &["obf-tree", "openalgo-desktop-tree"],
                leaves: &["obf-tree", "openalgo-desktop-tree"],
            },
            Step::Absorb => Guarantee {
                on_disk: &["obf-tree", "openalgo-desktop-tree"],
                leaves: &["host-notice"],
            },
            Step::Settle => Guarantee {
                on_disk: &["obf-tree", "openalgo-desktop-tree"],
                leaves: &["settle"],
            },
            Step::Merge => Guarantee {
                on_disk: &["settle", "host-manifest", "host-pnpm-workspace", "host-gitattributes"],
                leaves: &["host-manifest", "host-lock", "host-pnpm-workspace", "host-pnpm-lock", "host-gitattributes"],
            },
            Step::Strip => Guarantee {
                on_disk: &["settle"],
                leaves: &["obf-tree", "openalgo-desktop-tree"],
            },
            Step::Mirror => Guarantee {
                on_disk: &["obf-tree", "openalgo-desktop-tree"],
                leaves: &["mirror"],
            },
            Step::Deshell => Guarantee {
                on_disk: &["host-manifest"],
                leaves: &["openalgo-desktop-backend"],
            },
            Step::Seam => Guarantee {
                on_disk: &["seam-crates", "host-manifest"],
                leaves: &["host-manifest", "seam-run-record"],
            },
            Step::Patches => Guarantee {
                on_disk: &["patch-declarations", "host-manifest"],
                leaves: &["host-manifest"],
            },
            Step::Install => Guarantee {
                on_disk: &[
                    "host-manifest",
                    "host-lock",
                    "host-pnpm-workspace",
                    "host-pnpm-lock",
                    "trees-carry-no-artifact",
                ],
                leaves: &["build-bench", "pnpm-store"],
            },
            Step::Frontend => Guarantee {
                on_disk: &[
                    "host-pnpm-workspace",
                    "host-pnpm-lock",
                    "patch-declarations",
                    "build-bench",
                ],
                leaves: &["miniapp-payload"],
            },
            Step::Dev => Guarantee {
                on_disk: &["own-crates", "trees-carry-no-artifact"],
                leaves: &["run"],
            },
            Step::Build => Guarantee {
                on_disk: &["own-crates", "trees-carry-no-artifact"],
                leaves: &["bundle", "run"],
            },
        }
    }
}

/// Every step the chain carries, once each: the table a step's guarantee is declared against, so a step
/// stands here whether or not both entrances take it. The order a run takes is not read off this -- an
/// entrance stops at its own terminus, and the two entrances part at the last two steps -- but off `Step::after`.
pub static ORDER: &[Step] = &[
    Step::Wrapper,
    Step::Take,
    Step::Absorb,
    Step::Settle,
    Step::Merge,
    Step::Strip,
    Step::Mirror,
    Step::Deshell,
    Step::Seam,
    Step::Patches,
    Step::Install,
    Step::Frontend,
    Step::Dev,
    Step::Build,
];

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Entrance {
    Dev,
    Build,
}

impl Entrance {
    pub fn name(self) -> &'static str {
        match self {
            Entrance::Dev => "dev",
            Entrance::Build => "build",
        }
    }

    pub fn terminus(self) -> Step {
        match self {
            Entrance::Dev => Step::Dev,
            Entrance::Build => Step::Build,
        }
    }

    /// Every step a run of this entrance takes, in the order it takes them.
    pub fn path(self) -> Vec<Step> {
        let mut held = Vec::new();
        let mut at = Some(self.terminus());
        while let Some(step) = at {
            held.push(step);
            at = step.after();
        }
        held.reverse();
        held
    }
}
