#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Step {
    Wrapper,
    Take,
    Absorb,
    Merge,
    Patches,
    Install,
    Lock,
    Frontend,
    Dev,
    Build,
    Start,
}

impl Step {
    pub fn after(self) -> Option<Step> {
        match self {
            Step::Wrapper => None,
            Step::Take => Some(Step::Wrapper),
            Step::Absorb => Some(Step::Take),
            Step::Merge => Some(Step::Absorb),
            Step::Patches => Some(Step::Merge),
            Step::Lock => Some(Step::Patches),
            Step::Install => Some(Step::Lock),
            Step::Frontend => Some(Step::Install),
            Step::Build => Some(Step::Frontend),
            Step::Start => Some(Step::Build),
            Step::Dev => Some(Step::Frontend),
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Step::Wrapper => "wrapper",
            Step::Take => "take",
            Step::Absorb => "absorb",
            Step::Merge => "merge",
            Step::Patches => "patches",
            Step::Install => "install",
            Step::Lock => "lock",
            Step::Frontend => "frontend",
            Step::Dev => "dev",
            Step::Build => "build",
            Step::Start => "start",
        }
    }
}

pub static ORDER: &[Step] = &[
    Step::Wrapper,
    Step::Take,
    Step::Absorb,
    Step::Merge,
    Step::Patches,
    Step::Lock,
    Step::Install,
    Step::Frontend,
    Step::Dev,
    Step::Build,
    Step::Start,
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
            Entrance::Build => Step::Start,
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
