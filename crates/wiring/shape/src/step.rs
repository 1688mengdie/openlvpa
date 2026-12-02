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
    Patches,
    Install,
    Lock,
    Frontend,
    Dev,
    Build,
}

impl Step {
    pub fn after(self) -> Option<Step> {
        match self {
            Step::Wrapper => None,
            Step::Take => Some(Step::Wrapper),
            Step::Settle => Some(Step::Take),
            Step::Merge => Some(Step::Settle),
            Step::Strip => Some(Step::Merge),
            Step::Absorb => Some(Step::Strip),
            Step::Mirror => Some(Step::Absorb),
            Step::Deshell => Some(Step::Mirror),
            Step::Patches => Some(Step::Deshell),
            Step::Install => Some(Step::Patches),
            Step::Lock => Some(Step::Install),
            Step::Frontend => Some(Step::Lock),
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
            Step::Settle => "settle",
            Step::Patches => "patches",
            Step::Install => "install",
            Step::Lock => "lock",
            Step::Frontend => "frontend",
            Step::Dev => "dev",
            Step::Build => "build",
        }
    }
}

pub static ORDER: &[Step] = &[
    Step::Wrapper,
    Step::Take,
    Step::Settle,
    Step::Merge,
    Step::Strip,
    Step::Absorb,
    Step::Mirror,
    Step::Deshell,
    Step::Patches,
    Step::Install,
    Step::Lock,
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
