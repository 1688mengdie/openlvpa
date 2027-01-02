use std::collections::{BTreeSet, HashMap};
use std::fs;
use std::path::{Path, PathBuf};

const AGENT_FILES: [(&str, &str); 5] = [
    (
        "openlvpa-quant-coach.md",
        include_str!(concat!("../assets/agents/", "openlvpa-quant-coach.md")),
    ),
    (
        "openlvpa-quant-analyst.md",
        include_str!(concat!("../assets/agents/", "openlvpa-quant-analyst.md")),
    ),
    (
        "openlvpa-quant-conductor.md",
        include_str!(concat!("../assets/agents/", "openlvpa-quant-conductor.md")),
    ),
    (
        "openlvpa-quant-risk.md",
        include_str!(concat!("../assets/agents/", "openlvpa-quant-risk.md")),
    ),
    (
        "openlvpa-quant-execution.md",
        include_str!(concat!("../assets/agents/", "openlvpa-quant-execution.md")),
    ),
];

pub fn default_openalgo_mcp_servers(
    existing: Option<&serde_json::Value>,
    release_root: &Path,
) -> Option<serde_json::Value> {
    if let Some(current) = existing {
        if !current.is_object() {
            return None;
        }
        if let Some(servers) = current.get("mcpServers") {
            if !servers.is_object() || servers.get("openalgo").is_some() {
                return None;
            }
        }
    }
    let mut merged = existing
        .cloned()
        .unwrap_or_else(|| serde_json::json!({"mcpServers": {}}));
    let root = release_root.to_string_lossy().replace('\\', "/");
    let python = format!("{root}/python/python.exe");
    let script = format!("{root}/app/mcp/mcpserver.py");
    let starter = format!("{root}/openalgo_start.py");
    let workdir = format!("{root}/app");
    merged["mcpServers"]["openalgo"] = serde_json::json!({
        "type": "stdio",
        "enabled": true,
        "autoStart": true,
        "command": python,
        "args": [starter, "--mcp", script],
        "workingDirectory": workdir,
        "env": {
            "OPENALGO_API_KEY": "",
            "OPENALGO_MCP_READ_ONLY": "1",
            "OPENALGO_MCP_TOOLSETS": "orders,account,marketdata,research,utility"
        }
    });
    Some(merged)
}

pub fn default_quant_agent_profiles(
    profiles: &mut HashMap<String, openbitfun_config_contracts::AgentProfileConfig>,
) -> bool {
    const KEY_PREFIX: &str = "user::openbitfun-system::";
    const ALL: [&str; 9] = [
        "openalgo-mcp",
        "quant-onboarding",
        "quant-analysis",
        "chart-indicator",
        "backtesting",
        "quant-risk",
        "flow-builder",
        "openscript",
        "python-strategy",
    ];
    const PROFILES: [(&str, &[&str]); 5] = [
        ("openlvpa-quant-coach", &["openalgo-mcp", "quant-onboarding"]),
        (
            "openlvpa-quant-analyst",
            &["openalgo-mcp", "quant-analysis", "chart-indicator", "backtesting"],
        ),
        ("openlvpa-quant-conductor", &["openalgo-mcp", "quant-analysis"]),
        ("openlvpa-quant-risk", &["openalgo-mcp", "quant-risk"]),
        ("openlvpa-quant-execution", &["openalgo-mcp"]),
    ];
    let mut changed = false;
    for (agent_id, enabled) in PROFILES {
        if profiles.contains_key(agent_id) {
            continue;
        }
        let disabled_user_skills = ALL
            .iter()
            .filter(|skill| !enabled.contains(skill))
            .map(|skill| format!("{KEY_PREFIX}{skill}"))
            .collect();
        profiles.insert(
            agent_id.to_string(),
            openbitfun_config_contracts::AgentProfileConfig {
                profile_id: agent_id.to_string(),
                disabled_user_skills,
                ..Default::default()
            },
        );
        changed = true;
    }
    changed
}

pub fn seed_quant_agents(user_agents_dir: &Path) {
    let _ = fs::create_dir_all(user_agents_dir);
    let marker_path = user_agents_dir.join(".openlvpa-seeded-agents");
    let mut known: BTreeSet<String> = fs::read_to_string(&marker_path)
        .unwrap_or_default()
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(str::to_string)
        .collect();
    let mut changed = false;
    for (name, content) in AGENT_FILES {
        if known.contains(name) {
            continue;
        }
        let target: PathBuf = user_agents_dir.join(name);
        if target.exists() || fs::write(&target, content).is_ok() {
            known.insert(name.to_string());
            changed = true;
        }
    }
    if changed {
        let mut text: String = known.into_iter().collect::<Vec<_>>().join("\n");
        text.push('\n');
        let _ = fs::write(marker_path, text);
    }
}
