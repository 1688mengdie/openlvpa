pub struct EmbeddedFolder {
    pub folder: &'static str,
    pub files: &'static [(&'static str, &'static str)],
    pub borrowed: &'static [(&'static str, &'static str)],
}

macro_rules! page {
    ($skill:literal, $path:literal) => {
        (
            $path,
            include_str!(concat!("../../../../resources/.claude/skills/", $skill, "/", $path)),
        )
    };
}

const OPENSCRIPT: EmbeddedFolder = EmbeddedFolder {
    folder: ".claude/skills/openscript",
    files: &[
        page!("openscript", "SKILL.md"),
        page!("openscript", "examples/intraday-session.oscript"),
        page!("openscript", "examples/long-only.oscript"),
        page!("openscript", "examples/mtf-ema-crossover.oscript"),
        page!("openscript", "examples/short-only.oscript"),
        page!("openscript", "examples/stop-and-reverse.oscript"),
        page!("openscript", "examples/stop-and-target.oscript"),
        page!("openscript", "examples/study-bands.oscript"),
        page!("openscript", "reference/library.md"),
        page!("openscript", "reference/pitfalls.md"),
        page!("openscript", "reference/porting-from-javascript.md"),
        page!("openscript", "reference/strategies.md"),
    ],
    borrowed: &[],
};

const FLOW_BUILDER: EmbeddedFolder = EmbeddedFolder {
    folder: ".claude/skills/flow-builder",
    files: &[
        page!("flow-builder", "SKILL.md"),
        page!("flow-builder", "reference/nodes.md"),
        (
            "reference/flow-import-format.md",
            include_str!("../../../../resources/docs/prompt/flow-import-format.md"),
        ),
    ],
    borrowed: &[],
};

pub const SHIPPED: &[EmbeddedFolder] = &[OPENSCRIPT, FLOW_BUILDER];
