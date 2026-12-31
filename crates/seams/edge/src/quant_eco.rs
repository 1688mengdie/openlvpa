use std::collections::{BTreeSet, HashMap};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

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

const KEY_QUERY: &str = "import os,sys; from dotenv import load_dotenv; d=os.path.abspath('app'); load_dotenv(os.path.join(d,'.env'),override=True); os.chdir(d); sys.path.insert(0,d); from database.auth_db import db_session,ApiKeys,decrypt_token; k=[v for v in (decrypt_token(r[0]) for r in db_session.query(ApiKeys.api_key_encrypted).all()) if v]; print(k[0]) if k else sys.exit(1)";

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
    let workdir = format!("{root}/app");
    merged["mcpServers"]["openalgo"] = serde_json::json!({
        "type": "stdio",
        "enabled": true,
        "autoStart": true,
        "command": python,
        "args": [script],
        "workingDirectory": workdir,
        "env": {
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
        if !target.exists() {
            let _ = fs::write(target, content);
        }
        known.insert(name.to_string());
        changed = true;
    }
    if changed {
        let mut text: String = known.into_iter().collect::<Vec<_>>().join("\n");
        text.push('\n');
        let _ = fs::write(marker_path, text);
    }
}

pub fn prepare_openalgo_mcp(
    args: &[String],
    env: &HashMap<String, String>,
) -> Result<(Vec<String>, HashMap<String, String>), &'static str> {
    let pos = args
        .iter()
        .position(|arg| arg.ends_with("mcpserver.py"))
        .ok_or("OpenAlgo MCP 配置缺少 mcpserver.py 入口脚本路径")?;
    let script_path = Path::new(&args[pos]);
    let root = script_path
        .parent()
        .and_then(Path::parent)
        .and_then(Path::parent)
        .ok_or("OpenAlgo MCP 入口脚本目录层级不完整")?;
    let python = root.join("python/python.exe");
    if !python.is_file() {
        return Err("未找到内置 MiniApp 释放的 python/python.exe，请先启动一次 OpenAlgo MiniApp 完成释放");
    }
    let port = fs::read_to_string(root.join("openalgo-runtime.json"))
        .ok()
        .and_then(|text| serde_json::from_str::<serde_json::Value>(&text).ok())
        .and_then(|value| value.get("port").and_then(|port| port.as_u64()))
        .filter(|port| (1..=65535).contains(port))
        .ok_or("OpenAlgo 后端端口未就绪：请先在 NSH 启动 OpenAlgo MiniApp 后端，再到 MCP 设置重连 openalgo")?;
    if !openalgo_port_healthy(port) {
        return Err("OpenAlgo 后端端口未就绪：请先在 NSH 启动 OpenAlgo MiniApp 后端，再到 MCP 设置重连 openalgo");
    }
    let host = format!("http://127.0.0.1:{port}");

    let mut cmd = Command::new(&python);
    cmd.arg("-B").arg("-c").arg(KEY_QUERY)
        .current_dir(root)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let key = cmd
        .output()
        .ok()
        .filter(|out| out.status.success())
        .and_then(|out| String::from_utf8(out.stdout).ok())
        .map(|out| out.trim().to_string())
        .filter(|value| !value.is_empty())
        .ok_or("OpenAlgo API Key 未就绪：请在 OpenAlgo MiniApp 完成 /setup 建号并启动后端，在 /apikey 获取密钥后于 NSH MCP 设置重连 openalgo")?;

    let mut next_args: Vec<String> = args[..=pos].to_vec();
    next_args.push(key);
    next_args.push(host);
    next_args.extend_from_slice(&args[pos + 1..]);
    let mut next_env = env.clone();
    next_env
        .entry("OPENALGO_MCP_READ_ONLY".to_string())
        .or_insert_with(|| "1".to_string());
    Ok((next_args, next_env))
}

fn openalgo_port_healthy(port: u64) -> bool {
    use std::io::{Read, Write};
    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], port as u16));
    let timeout = std::time::Duration::from_millis(400);
    let Ok(mut stream) = std::net::TcpStream::connect_timeout(&addr, timeout) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(timeout));
    let _ = stream.set_write_timeout(Some(timeout));
    if stream
        .write_all(b"GET /health/status HTTP/1.0\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n")
        .is_err()
    {
        return false;
    }
    let mut raw = Vec::new();
    let mut buf = [0u8; 4096];
    for _ in 0..4 {
        match stream.read(&mut buf) {
            Ok(0) | Err(_) => break,
            Ok(n) => raw.extend_from_slice(&buf[..n]),
        }
    }
    let text = String::from_utf8_lossy(&raw);
    let status_ok = text
        .lines()
        .next()
        .is_some_and(|line| line.starts_with("HTTP/") && line.contains(" 200 "));
    let body_ok = text
        .split_once("\r\n\r\n")
        .is_some_and(|(_, body)| body.contains("\"serviceId\"") && body.contains("\"openalgo\""));
    status_ok && body_ok
}
