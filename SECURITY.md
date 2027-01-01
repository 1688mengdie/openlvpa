# Security Policy

[中文版](./SECURITY_CN.md)

OpenLVPA is an open-source Chinese localization and integration distribution package for multi-agent collaborative quantitative trading, integrating and localizing OpenBitFun (desktop AI agent runtime, NSH 2.0 kernel) and OpenAlgo (quantitative trading MiniApp and local backend). It is an unofficial community integration distribution, not an official release of OpenBitFun or OpenAlgo. It runs on the user's machine with broad capabilities: filesystem, terminal, Git, MCP child processes, remote control, and access to broker accounts and market/trading APIs. Because of these permissions, security reports are prioritized.

## Supported Versions

OpenLVPA starts its release line at **`0.0.1`** beta prerelease (published with `--prerelease`, not marked Latest) and ships as a rolling release. Security fixes land on the latest release; older versions are not patched separately.

| Version | Supported |
| ------- | --------- |
| Latest release (`0.0.x` latest tag on `main`) | ✅ |
| Older releases | ❌ |

Before reporting a bug, upgrade to the latest [release](https://github.com/1688mengdie/openlvpa/releases) and confirm it still reproduces.

## Reporting a Vulnerability

**Do not open a public issue, discussion, or pull request for security vulnerabilities.** Public disclosure before a fix is available puts users' funds and accounts at risk.

Report privately through GitHub Security Advisories:

➡️ **[Report a vulnerability](https://github.com/1688mengdie/openlvpa/security/advisories/new)**

This opens a private channel visible only to the maintainers. If you cannot use GitHub Security Advisories, open a minimal public issue containing **only** the sentence "I'd like to report a security issue privately" — without any technical details or credentials — and a maintainer will set up a private channel.

Please include where possible:

- A clear description of the vulnerability and its impact (account takeover, order placement, data leak, privilege escalation, etc.)
- The affected component (NSH Rust core, desktop shell, OpenAlgo MiniApp bridge `ui.js`/`worker.js`, OpenAlgo Python backend, MCP server `app/mcp/mcpserver.py`, broker plugin, installer, etc.)
- Step-by-step reproduction instructions or a minimal proof of concept using **dummy** keys
- Affected OpenLVPA version, OS version and relevant non-secret configuration

**Never paste real API keys, `.env` files, `openalgo.db` databases, session cookies or account statements into an advisory or issue.**

## Secrets and Local Data Protection

OpenLVPA stores sensitive material locally. Treat the following as highly confidential:

1. **OpenAlgo API Key and broker credentials**: generated/managed at `/apikey` and broker settings inside OpenAlgo.
2. **MiniApp `.env` file**: `<MiniApp根>/app/.env` (typically `%APPDATA%\openbitfun\data\miniapps\openalgo\app\.env`). It holds `APP_KEY`, `API_KEY_PEPPER` and `FERNET_SALT`, which are used via PBKDF2-derived Fernet encryption to encrypt stored broker credentials, API keys and TOTP secrets in the database.
3. **SQLite databases**: the main database is **`app/db/openalgo.db`** (relative to the MiniApp root; some older notes incorrectly wrote `data/openalgo.db` — **always treat the live `app/db/openalgo.db` as authoritative**). Local 1m/OI/trade archives live in `app/db/history_1m/`. A database file alone cannot be decrypted without its matching `app/.env`, and exposing both exposes all stored broker secrets.

Operational guidance:

- **Back up `app/.env` and `app/db/openalgo.db` together**, and store backups encrypted or offline. Never modify `API_KEY_PEPPER` or `FERNET_SALT` by hand (doing so makes existing encrypted columns undecryptable). `app/.env` is preserved and merged across built-in MiniApp re-seeding, and `app/db/` is preserved whole.
- Do not share cloud-synced or publicly accessible folders containing these files. Restrict Windows NTFS permissions to your own user account.
- `openalgo-runtime.json` contains runtime PIDs and the local `port` of the Flask-SocketIO backend on `127.0.0.1`. It is not a password file, but never expose the loopback backend port directly to the public internet.

## MCP Risk Model and Safe Defaults

OpenAlgo's stdio MCP server (`python/python.exe` + `app/mcp/mcpserver.py`) exposes **51 native tools** across 5 toolsets (`orders` 11, `account` 9, `marketdata` 17, `utility` 5, `research` 9):

- **14 tools are write/destructive** (including order placement/cancellation, position closing, `analyzer_toggle`, and external Telegram/Slack/Discord alert senders). Once the MCP process receives a valid platform API key at launch, it can call those tools unless restricted.
- **Default recommendation: set `OPENALGO_MCP_READ_ONLY=1` in the MCP `env` block.** This removes all 14 write tools from MCP registration (`tools/list`), leaving **37 read-only tools**. Also use `OPENALGO_MCP_TOOLSETS=marketdata,account,research` (comma-separated lowercase names) to narrow exposure further if order account data is not needed.
- **Analyzer mode and `analyzer_toggle`**: `analyzer_toggle` itself is marked as a write tool (`orders` toolset, `destructive=True`) and is hidden in read-only mode. Switch Analyzer paper-trading mode manually in the OpenAlgo UI rather than granting unrestricted order tools to an agent just to toggle it.
- **`retry_safe: false` and write timeouts**: order requests do not carry a client idempotency key. When a write operation times out and returns `retry_safe: false` (`verify_first: true`), the broker may already have received and filled or queued the order. **Never blindly retry**: first use read tools such as `get_order_book`, `get_trade_book` or `get_position_book` (the `verify_with` hint) to verify actual state.
- **API key resolution at launch (not stored in app.json)**: the persisted openalgo config in `config/app.json` (`mcp_servers` / `mcpServers.openalgo`) defaults to `"command": ".../python/python.exe"` and `"args": [".../openalgo_start.py", "--mcp", ".../app/mcp/mcpserver.py"]`. At launch, `openalgo_start.py`'s `run_mcp` reads the actual port from `openalgo-runtime.json`, checks backend health, decrypts the platform API key from the runtime database (`app/db/openalgo.db`), and sets `sys.argv` to `[".../mcpserver.py", "<API_KEY>", "http://127.0.0.1:<port>"]` in process memory via `runpy`, without writing the key back to `app.json` or passing it on the wrapper command line. Do not hardcode a key into `args` in `config/app.json` yourself. If you bypass the wrapper and run `app/mcp/mcpserver.py` directly (native contract: `sys.argv[1]` = API key, `sys.argv[2]` = base URL), the key appears on that child process command line; redact it from process listings / command-line dumps before sharing them publicly.
- **Custom indicators and Python strategies**: custom `.js` indicators in `app/strategies/indicators/` run as non-sandboxed ES modules in the browser page (full DOM/network access). OpenScript is sandboxed (no file/network/DOM access), but Python strategies run as real Python subprocesses. Only install scripts and indicators from trusted sources.

## Disclosure Process

- We aim to acknowledge new reports within **5 business days**.
- We will work with you to confirm the issue, assess severity and determine a fix timeline, keeping you updated on progress.
- Once a fix is released, we will publish a security advisory and credit the reporter unless you prefer to remain anonymous.
- We follow coordinated disclosure: please give us a reasonable window to ship a fix before any public disclosure.

## Scope

In scope:

- OpenLVPA seed synthesis and seams (`crates/seams/`, `crates/wiring/`, `scripts/`), the OpenLVPA MiniApp bridge/worker/start/stop scripts, bundled broker plugins and OpenLVPA-specific configurations in this repository.
- OpenLVPA release packaging and installer behavior. (Upstream OpenBitFun / NSH and upstream OpenAlgo core bugs can also be reported upstream, but please tell us privately when OpenLVPA users need an update.)

Out of scope:

- Issues in third-party dependencies that require upstream fixes with no OpenLVPA-specific exposure (report upstream first).
- Attacks that require a pre-compromised machine, physical access, or already-elevated administrator privileges on the host.
- Losses resulting from market movements, strategy logic decisions, or orders placed within permissions and write access you explicitly granted to an Agent (granting write tools is your choice; vulnerabilities that bypass configured read-only or auth controls **are** in scope).

## Safe Harbor

We will not pursue or support legal action against researchers who, in good faith, discover and report vulnerabilities in accordance with this policy and who avoid privacy violations, real-account trading, data destruction and service disruption during testing.
