#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Step {
    Wrapper,
    Take,
    Absorb,
    Merge,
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
            Step::Absorb => Some(Step::Take),
            Step::Merge => Some(Step::Absorb),
            Step::Strip => Some(Step::Merge),
            Step::Deshell => Some(Step::Strip),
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
    Step::Absorb,
    Step::Merge,
    Step::Strip,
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
