<div align="center">

[简体中文](README.zh-CN.md) · **English**

<h1>OpenLVPA</h1>
<p><b>An open-source Chinese localization and integration distribution package for multi-agent collaborative quantitative trading, integrating and localizing OpenBitFun and OpenAlgo</b></p>
<p>Built on two upstream open-source projects — OpenBitFun (NSH 2.0.0 native framework baseline) and OpenAlgo — with OpenAlgo embedded as a native built-in MiniApp of equal status.<br/>Initial distribution release (beta prerelease, `--prerelease`): <b>OpenLVPA 0.0.1</b> (GitHub tag <code>v0.0.1</code>).</p>

</div>

> **Unofficial localization distribution & risk notice**: OpenLVPA is a community/third-party Chinese localization and integration package — **not** an official release of OpenBitFun or OpenAlgo, and has **no affiliation with, sponsorship from, or endorsement by** their upstream authors. `OpenBitFun`, `OpenAlgo`, broker and exchange names and trademarks belong to their respective rights holders and are used only to identify origins and compatibility. Futures, options, crypto derivatives and leveraged trading carry high risk of losing all principal; AI outputs and backtests are not investment advice. See [Disclaimer (免责声明)](DISCLAIMER.md) (Chinese text with English Summary).

> **Versioning note**: OpenLVPA `0.0.1` is this integration package's initial beta prerelease version (published with `--prerelease`, not marked Latest), built on the OpenBitFun / **NSH `2.0.0` native kernel baseline** — it does not replace upstream or claim superiority over it. Package and product version fields for this release are unified to OpenLVPA `0.0.1`. The installer is `OpenLVPA-Desktop-0.0.1-windows-x64.exe` (distribution branding/naming); window titles and some internal components retain native OpenBitFun identifiers.

## Contents

- [Positioning and dual-source complementarity](#positioning-and-dual-source-complementarity)
- [Highlights](#highlights)
- [Quick start (installer users)](#quick-start-installer-users)
- [Source build and development](#source-build-and-development)
- [Documentation](#documentation)
- [Security and disclaimer](#security-and-disclaimer)
- [Licensing and source code](#licensing-and-source-code)

## Positioning and dual-source complementarity

OpenLVPA is an **open-source Chinese localization and integration distribution package for multi-agent collaborative quantitative trading, integrating and localizing OpenBitFun and OpenAlgo**. OpenLVPA is the name of the distribution package and release publisher, not an independent trading platform brand or a replacement for upstream. Original upstream capabilities and copyrights belong to their respective authors: OpenBitFun (<https://github.com/GCWing/BitFun>) and OpenAlgo (<https://github.com/marketcalls/openalgo>).

OpenLVPA's own contribution and modifications are: localization i18n (`zh-CN`, `zh-TW`, `en-US` locale word tables on native locale switching), integrating OpenAlgo as a native built-in MiniApp with native bridge adaptation (`window.app` RPC and `system.openExternal`), China futures and crypto data/broker plugin adaptations (`cngm`/`cntqsdk`/`cnhistory`/`cnquotes`), dispatch-enum extensions informed by LNFU mechanisms and multi-agent quantitative workflow integration, CodeBuddy/Qoder adapter wrappers and the 10s search-tool hard timeout. At **seed synthesis time** OpenLVPA integrates the two upstreams without rewriting either upstream's core: the product is primarily OpenBitFun (plus workspace path conversion and minimal seams), and OpenAlgo is built into its native runtime and seeded through OpenBitFun's native built-in MiniApp mechanism. Once released to the user configuration directory, the MiniApp is decoupled from the source tree, hot-updatable, and started/stopped by the NSH 2.0.0 frontend.

| Source | Core capabilities | Capabilities provided to the other upstream |
|:--|:--|:--|
| **OpenBitFun / NSH 2.0** (baseline `2.0.0`) | Multi-agent orchestration (`SessionControl`, `SessionMessage`, `AgentSpawn`, custom modes/subagents), cross-device remote access (desktop WebView, mobile app and browser sharing the same session), native `zh-CN`/`zh-TW`/`en-US`, MiniApp `srcdoc`/`window.app` RPC bridge and `system.openExternal`, coding/terminal/MCP tooling | Provides OpenAlgo with native remote multi-device access, multi-agent coordination, host i18n and managed MCP lifecycle |
| **OpenAlgo** (AGPL-3.0-only) | Unified broker `/api/v1/*` API, market/OI/aggressive-delta data layer, Sixiang & Qiankun custom indicators, OpenScript and Python strategy hosting/backtesting, Analyzer paper trading and approval risk controls, native MCP toolset (51 tools; 37 in read-only) | Provides OpenBitFun with unified broker connectivity, futures/options/crypto data, backtesting and paper-trading execution |

**Analysis boundary**: single-timeframe strategies and single-agent analysis only produce **single-timeframe price-volume-time-space analysis**, not direct buy/sell instructions. Cross-timeframe convergence and trading proposals are aggregated by the multi-agent trading workflow, passed through risk review and Analyzer paper/approval checks, and executed on the native chain only after explicit user confirmation.

## Highlights

| Area | Capability |
|:--|:--|
| Native OpenBitFun inheritance | Full NSH native runtime, sessions, terminal/Git/file tools, Skills, MCP and remote access, plus CodeBuddy and Qoder adapter wrappers (no trimmed public interfaces, WASM runtime preserved) |
| Extensions | Tool-level search hard timeout (Grep/Glob over 10s aborts the underlying search and fails with a hint to narrow path, file type, or pattern scope and retry) and LNFU dispatch-enum porting (`SessionControl`/`SessionMessage` and `AgentSpawn` accept custom mode/subagent types) |
| China futures & broker plugins | Native plugins `cngm` (JinRong/CNGM terminal `gmterm-serv` required, auto local token), `cntqsdk` (Tianqin, independent account login), `cnhistory`, `cnquotes`, alongside upstream brokers on native `/api/v1/*` routes |
| Data layer | Real `oi` from CNGM history; Tianqin `delta` estimated from live bid/ask tick rules into a separate WAL SQLite store (labelled as estimate, volume-conserving, no fabricated back-history); crypto 1m bars, OI and on-demand `aggTrades` persisted under `app/db/history_1m/` with disk guard and single-source OI continuity; trades are served via native `POST /api/v1/history` with `data_type: "aggTrades"`, and Binance UM falls back to Bybit/OKX public endpoints on source outage with single-source OI window switching and no fabricated zero |
| Sixiang & Qiankun | Native custom indicators `sixiang.js` (sub-pane) and `qiankun.js` (`onchart` 8-colour candle replacement), fixed constants, native `POST /api/v1/history` only, missing `oi`/`delta` becomes `null` (never zero-filled) |
| OpenAlgo built-in MiniApp | Released to `%APPDATA%\openbitfun\data\miniapps\openalgo` with bundled managed Python (`python/python.exe`) and self-starting Flask-SocketIO backend on an OS-assigned free port |
| i18n and hot update | Seed `locales.json` (14,472 keys: `en-US`/`zh-CN`/`zh-TW`) is the single word table, bundled once as the generated `.miniapp-locales-data` module inside `ui.js`. Both shell and converted business display slots look up strings via native `window.app.t`: at build time `miniappI18nPlugin` applies AST-based display-slot transforms (no runtime DOM rewriting) to component-owned `JSXText`, the 21 display attributes, the 17 object display keys (including object menu `label`) and qualifying `description` keys via getters, template literals with variables, and the first string argument of `toast`/`alert`. `Host` subscribes via `app.on('localeChange', cb)` and updates `<LocaleContext.Provider value={{ locale, t }}>`, re-rendering consumers in place (Context penetrates `React.memo`; `<App />` is never remounted, preserving router state and local state). Business enums/logic literals are never rewritten; easily ambiguous words such as `Open`/`Close`/`Low`/`High`/`Day`/`Week`/`Month`/`Year`/`Change` are disambiguated by AST context (sibling `value`/`get`/`id` and tag context) and stay in English outside precise contexts; business `value`, comparison literals, JSX inside class `render`, and module-top-level JSX without a component owner stay unchanged. `locales.json` is neither written to nor read from the user release root |
| Process management | `CREATE_NO_WINDOW` and per-generation Windows Job Object cleaned by explicit `openalgo_stop.py` (backend persists independently, not tied to host/worker exit); `openalgo_stop.py` only terminates the bundled interpreter; native MCP stdio `Stdio::piped()` with continuous stderr drain prevents pipe deadlocks |

## Quick start (installer users)

See [INSTALL.md](INSTALL.md) (Chinese) for full step-by-step details.

1. **Download and verify**: download `OpenLVPA-Desktop-0.0.1-windows-x64.exe` and `SHA256SUMS` (or matching `.sha256`) from [Releases](https://github.com/1688mengdie/openlvpa/releases), then in PowerShell:
   ```powershell
   Get-FileHash -Algorithm SHA256 .\OpenLVPA-Desktop-0.0.1-windows-x64.exe
   Get-Content .\SHA256SUMS
   ```
   The release build is **not Authenticode-signed**. If SmartScreen warns about an unknown publisher, verify the SHA256 first and choose **More info → Run anyway**.
2. **Install and launch**: run the Inno Setup installer and start the desktop app. Built-in seeding releases OpenAlgo into `%APPDATA%\openbitfun\data\miniapps\openalgo`.
3. **Open the OpenAlgo MiniApp**: click **OpenAlgo** in the NSH MiniApp list. Its UI bundle starts the backend via bundled `python/python.exe openalgo_start.py` on a dynamic free port (`openalgo-runtime.json` field `port`).
4. **Account and API key**: open `/setup` inside OpenAlgo to create the administrator account, sign in, then open `/apikey` to create/copy your API key. The SQLite database is `app/db/openalgo.db` and secrets live in `app/.env` (relative to the MiniApp root).
5. **Switch language**: change language in native NSH settings (`zh-CN` / `zh-TW` / `en-US`); the MiniApp follows the host locale.
6. **Connect broker or data source**: for `cngm` start and sign in to the local `gmterm-serv` JinRong terminal first; for `cntqsdk` log in with your Tianqin account password; `cnhistory`/`cnquotes` and crypto `binance`/`okx`/`bybit` provide public/data-specific feeds. Upstream inherited brokers not specifically tested here follow each broker's official API availability.
7. **Indicators**: on `/charts`, search an instrument and add `sixiang` (pane) and `qiankun` (`onchart`) from the Indicator Picker. Missing `oi`/`delta` stays `null`.
8. **Paper trade**: enable Analyzer mode, submit a paper order and confirm it in the order/position books.

## Source build and development

Run from the seed repository root:

```powershell
# Pre-expansion: steps 1-5 in one command, producing buildable .lvpa/
pnpm run expand

# Step 6A: build the Windows Inno Setup installer from .lvpa/ (installs Inno Setup 6 via winget if missing)
pnpm run desktop:build

# Step 6B: run the desktop app in development mode from .lvpa/
pnpm run desktop:dev
```

Cold-start sequence: (1) seed expansion (shallow-clone declared `main` branches from `scripts/absorbed-sources.json` into `.work/`, rebuild `.lvpa/`) → (2) install OpenAlgo dependencies → (3) build OpenAlgo native runtime → (4) synthesize OpenBitFun (adapters, seams and MiniApp inline bundle) → (5) OpenBitFun dependency install and web build in `.lvpa` → (6) build OpenBitFun. Steps 1–5 belong to `pnpm run expand`; step 6 belongs to `pnpm run desktop:build` / `pnpm run desktop:dev`. `run-chain.mjs` bootstraps rustup/Rust stable, `uv`, Node `22.24.0` and the declared `pnpm` version automatically.

## Documentation

Full index: [docs/INDEX.md](docs/INDEX.md).

- **Getting started**: [installation](docs/getting-started/installation.md), [first run & API key](docs/getting-started/first-run-and-apikey.md), [brokers & data](docs/getting-started/brokers-and-data.md), [indicators & charts](docs/getting-started/indicators-and-charts.md), [paper trading & Analyzer](docs/getting-started/paper-trading-and-analyzer.md)
- **Agent & trading workflow**: [model & modes](docs/agent/model-and-modes.md), [OpenAlgo MCP](docs/agent/openalgo-mcp.md), [roles & prompts](docs/agent/agent-roles-and-prompts.md), [multi-agent trading workflow](docs/agent/multi-agent-trading-workflow.md)
- **Strategy & indicators**: [Python strategies](docs/strategy/python-strategies.md), [OpenScript](docs/strategy/openscript.md), [custom indicators](docs/strategy/custom-indicators.md), [Sixiang & Qiankun](docs/strategy/sixiang-qiankun.md)
- **Remote, i18n & ops**: [remote access](docs/remote-i18n-ops/remote-access.md), [i18n](docs/remote-i18n-ops/i18n.md), [directories & backup](docs/remote-i18n-ops/directories-and-backup.md), [troubleshooting](docs/remote-i18n-ops/troubleshooting-and-faq.md)
- **Release & governance**: [verify downloads](docs/releasing/verify-downloads.md), [releasing](docs/releasing/releasing.md), [CONTRIBUTING](CONTRIBUTING.md), [CODE_OF_CONDUCT](CODE_OF_CONDUCT.md), [SECURITY](SECURITY.md), [CHANGELOG](CHANGELOG.md), [DISCLAIMER](DISCLAIMER.md), [release notes source](scripts/release-notes/0.0.1.md)

## Security and disclaimer

- **Research only**: AI outputs, indicator signals, cross-timeframe convergence and backtests are not investment advice, an offer to trade, or a promise of returns.
- **Leverage risk**: futures, options, crypto derivatives and leveraged trading can lose your entire principal.
- **MCP write access**: OpenAlgo MCP can call order-writing tools. Keep `OPENALGO_MCP_READ_ONLY=1` by default (37 of 51 tools exposed; 14 write tools removed), validate in Analyzer paper trading or Tianqin `TqKq` first, and never blindly resend a write timeout with `retry_safe: false`.
- **AS IS**: provided "as is" without warranty of any kind. Full text: [DISCLAIMER.md](DISCLAIMER.md) (Chinese with English summary).

## Licensing and source code

- **Unofficial distribution notice**: OpenLVPA is a community/third-party open-source software localization and integration distribution (汉化整合包), **not** an official release of OpenBitFun or OpenAlgo, and is neither affiliated with nor sponsored or endorsed by their upstream authors. The names and trademarks `OpenBitFun`, `OpenAlgo`, brokers and exchanges are used solely to identify upstream origins and compatible targets and belong to their respective rights holders (see [DISCLAIMER.md](DISCLAIMER.md)).

- **License layering**: Root [LICENSE](LICENSE) is the standard MIT text recognizable by GitHub (keeping `LICENSE-MIT`'s copyright line verbatim); license layering and third-party attribution for OpenLVPA integration code, OpenBitFun (MIT) and OpenAlgo (AGPL-3.0-only) are in [NOTICE](NOTICE), [LICENSE-MIT](LICENSE-MIT) and [LICENSE-AGPL-3.0](LICENSE-AGPL-3.0): **MIT** applies to OpenLVPA's original integration patches and code (excluding OpenAlgo-derived parts, including OpenBitFun-side assembly, adapter wrappers and seams) and to **OpenBitFun** upstream and its derivatives (`Copyright (c) 2026 CWing`, upstream <https://github.com/GCWing/BitFun>). **AGPL-3.0-only** (without Section 7 additional terms) applies to **OpenAlgo** upstream and OpenAlgo-derived integration parts (OpenAlgo-side MiniApp adaptation, Chinese Simplified/Traditional locale tables, OpenAlgo custom broker/data plugins and `scripts/openalgo-*` synthesis scripts): [LICENSE-AGPL-3.0](LICENSE-AGPL-3.0). LNFU is used only as a mechanism reference (no LNFU source files copied).
- **Complete source code**:
  - OpenLVPA synthesis, customizations and docs: <https://github.com/1688mengdie/openlvpa> (release tag `v0.0.1` or release commit)
  - OpenAlgo upstream: <https://github.com/marketcalls/openalgo>
  - OpenBitFun upstream: <https://github.com/GCWing/BitFun>
