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

impl Step {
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
}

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
