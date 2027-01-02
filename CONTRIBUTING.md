# Contributing

[中文版 / Chinese](./CONTRIBUTING_CN.md)

## 中文导读

OpenLVPA 是**多 Agent 协同量化交易开源软件汉化整合包**（基于 OpenBitFun 与 OpenAlgo 的开源汉化与整合发行包），非上游官方发行版、不取代上游；首版 `0.0.1`（beta 预发布）为整合包发行版号（底座 OpenBitFun NSH 2.0.0 内核 + OpenAlgo）。中文完整贡献指南见 **[CONTRIBUTING_CN.md](CONTRIBUTING_CN.md)**。核心要点：种子仓（git 远端仓库）是唯一交付物与唯一写面；`openbitfun` / `openalgo` 吸收树只读零改动；`.lvpa/` 是每次重展开生成的成品，不入远端，禁止就地修改后作为持久成果。分支用 `feat/<issue号>-<短名>` / `fix/<issue号>-<短名>` / `docs/<短名>` / `chore/<短名>`；commit 一行不超过 72 字符、末尾带 issue 号；PR 首行必须保留 `Closes #<issue号>`（军团 PR 契约兼容）。本仓**不引入 CI/e2e 构建门禁工作流**，也不写未经源码核实的命令、路径、端口或功能。

OpenLVPA is an open-source Chinese localization and integration distribution package for multi-agent collaborative quantitative trading, integrating and localizing OpenBitFun (NSH 2.0 multi-agent runtime, remote control and native i18n) and OpenAlgo (quantitative trading, brokers, data and MiniApp runtime). It is an unofficial integration distribution (beta prerelease `0.0.1` on the OpenBitFun NSH 2.0.0 kernel + OpenAlgo), not an official upstream release and not a replacement for either upstream. This guide describes how to contribute code, documentation and reviews while preserving these boundaries.

## Code of Conduct

Be respectful, kind and constructive. All participants must follow [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md). Never post API keys, broker credentials, `.env` secrets or private account data in issues, PRs or review comments.

## 1. Seed, Absorbed Trees and Product Boundaries

Read these three concepts before opening a PR:

| Concept | Location | Rule |
|:--|:--|:--|
| **Seed (种子)** | This repository (`https://github.com/1688mengdie/openlvpa`) | The only deliverable and the only write surface for persistent changes |
| **Absorbed trees (吸收树)** | Cloned during expansion into `.work/` per [`scripts/absorbed-sources.json`](scripts/absorbed-sources.json) (`openbitfun` `main` and `openalgo` `main` on GitHub) | Read-only source material. **Zero edits inside absorbed trees.** Removed after use |
| **Product (成品)** | `.lvpa/` in the repository root, synthesized by `pnpm run expand` | Not committed to git; deleted and rebuilt on every expand. Never edit `.lvpa/` in place as a durable fix |

Key rules derived from these boundaries:

1. **Solve everything at synthesis time.** All OpenLVPA customizations must live in seed files (`crates/seams/...`, `scripts/*.mjs`, `crates/wiring/seams.json`, etc.) and take effect during seed synthesis. Never fix a symptom only inside `.lvpa/` and never commit `.lvpa/`.
2. **Reuse native mechanisms first.** Reuse OpenBitFun and OpenAlgo native mechanisms, MiniApp release lifecycle, broker routes, auth/session distribution and `PathManager`. Do not build private HTTP servers, private `/api/v1/*` bypass routes, hard-coded proxy ports or duplicate implementations of existing upstream features.
3. **Feature code only, no added gate logic.** Do not add judgment gates, validation wrappers, fake assertions or stub implementations that interfere with runtime features or slow down builds. Search tool hard timeout (Grep/Glob over 10s aborts the search and fails with a hint to narrow path, file type, or pattern scope and retry) is an intentional product feature, not a gate to remove.
4. **No placeholder or fake behavior.** Never fabricate market data, `oi` or `delta` values, order successes or test results. Missing real data stays `null` or returns an explicit error per upstream mechanisms.
5. **Protected surfaces (保护面).** Features already verified and passing — notably the Four Symbols / `sixiang.js` and Qiankun / `qiankun.js` indicator formulas and semantics — are protected. Do not rewrite or "clean up" their formulas. Only tested, verified native paths should be changed when there is a root-cause reason.

## 2. Environment Setup and Common Commands

### Prerequisites

- **Windows 10/11 x64** (the primary desktop release target; WebView2 required at runtime)
- **Git** and **PowerShell 5.1+**
- **Network access** to GitHub, npm registry, crates.io and Python package sources (seed expansion clones from GitHub declared branches)
- Optional preinstalled: MSVC C++ build tools (VS 2022 Build Tools VCTools workload), `rustup`/Rust stable, Node `22.24.0`, `pnpm` (matching the version declared in `.lvpa/package.json` `packageManager`), `uv`, Inno Setup 6. If absent, `scripts/target-dir.mjs` and `scripts/run-chain.mjs` install or stage them automatically (MSVC Build Tools and Inno Setup via `winget`; MSVC environment loaded via `vswhere` and `vcvars64.bat`).

### Seed commands (run at seed root)

```powershell
# Step 1-5: clone declared branches, synthesize .lvpa/, install OpenAlgo & OpenBitFun deps, build frontends
pnpm run expand

# Step 6 (release): build Windows installer from existing .lvpa/
pnpm run desktop:build

# Step 6 (dev): run desktop development mode from existing .lvpa/
pnpm run desktop:dev
```

- `desktop:build` and `desktop:dev` expect `.lvpa/` to already exist from a prior `pnpm run expand`. They run `pnpm run <target>` **inside `.lvpa/`**, not in the seed root.
- To run upstream's isolated-data dev mode without touching your real user profile, run from `.lvpa/`: `pnpm run desktop:dev -- --isolated-data` (or set process-scoped `OPENBITFUN_USER_ROOT` and `OPENBITFUN_HOME` to dedicated temporary directories).

## 3. Code Style, Seams and Synthesis

- **Rust / TypeScript / Python inheritance**: code copied from `openbitfun` or `openalgo` keeps upstream conventions and license headers. Seed patches should be minimal, anchored to stable upstream identifiers/lines rather than brittle line numbers, and removed if upstream merges the equivalent natively.
- **No unnamed auto-variables or unexplained deletes**: identify the exact hit set before editing a seam statement; never use unbounded recursive deletion outside the intended target.
- **Paths and ports**: OpenAlgo backend binds an OS-assigned free loopback port written to `openalgo-runtime.json` field `port` (no `18741`, no `proxy_port`). MiniApp requests go through `window.app` RPC to `worker.js` (`http` RPC), and external links through `system.openExternal`.
- **MCP**: 5 toolsets (`orders`, `account`, `marketdata`, `utility`, `research`), 51 tools total, 37 exposed when `OPENALGO_MCP_READ_ONLY=1`. Default stdio `command` is `<MiniApp>/python/python.exe` and `args` are `["<MiniApp>/openalgo_start.py", "--mcp", "<MiniApp>/app/mcp/mcpserver.py"]`; the wrapper `run_mcp` resolves the backend port (runtime `port` or `.env` `FLASK_PORT`) at startup and reads the platform API key from `env.OPENALGO_API_KEY` (pre-set to `""` for the user to fill from `/apikey`; empty key exits 1 into native `Failed` with `statusMessage` guidance), then sets `sys.argv = [".../mcpserver.py", "<API_KEY>", "http://127.0.0.1:<port>"]` in-process via `runpy`. Running `app/mcp/mcpserver.py` directly without the wrapper follows the upstream native contract (`sys.argv[1]` = API key, `sys.argv[2]` = base URL).

## 4. Branches, Commits and Pull Requests

### Branch naming

Branch off up-to-date `main` (or the exact issue branch specified by the legion task order):

- `feat/<issue号>-<短名>` — new capability or customization
- `fix/<issue号>-<短名>` — bug fix
- `docs/<短名>` — documentation-only change
- `chore/<短名>` — maintenance without product behavior change

Never force-push `main`, reuse merged branches for unrelated work, push tags, or create/publish a GitHub Release without explicit L0 owner instruction.

### Commit format

- One commit does one logical thing.
- Commit message is a single line **≤ 72 characters**, states clearly what changed, and **ends with the issue number** (e.g. `docs: add seed boundary rules to contributing guide (#39)`).
- Use conventional prefixes (`feat:`, `fix:`, `docs:`, `chore:`, `refactor:`) where helpful.
- Keep generated build output, `.lvpa/`, `.work/`, temporary scripts and personal absolute machine paths out of commits. Remove temporary scratch files before pushing.

### Pull Request contract (legion-compatible)

- Open PRs targeting `main` and reference the tracking issue.
- **The first line of the PR body must be `Closes #<issue号>`** (except pure `chore/` maintenance explicitly exempted by project rules). Legion task PRs must preserve this exact first line; append additional summary sections below it.
- Use `.github/PULL_REQUEST_TEMPLATE.md` and fill in the seed/product boundary checklist and the doc-vs-source fact checklist.
- Keep each PR small and focused on its stated scope (写面). Do not modify files outside the assigned write surface in an atomic legion task.
- **No CI/e2e gate workflows**: do not add `.github/workflows/` or introduce new CI/e2e/build gate checks that block merging or slow builds. Upstream CI/e2e definitions in absorbed trees are not adopted as OpenLVPA judgment gates.

## 5. Verification and Build Acceptance Division

- Do not "test once to guess a fix" (不造探针、不跑一次看结果反推改法). Locate root causes by reading the code structure and logic forward from the requirement spec, then change at the layer that fails.
- Respect the project's **build acceptance division (构建验收分工)**:
  - Source/execution segments do not run ad-hoc business test scripts, probes, browser automation, backend endpoint probes or temporary verification scripts.
  - Build verification runs only the official build commands (`pnpm run expand`, `pnpm run desktop:build`, `pnpm run desktop:dev`) and inspects produced artifacts, when explicitly dispatched by the commander for build acceptance.
  - Never touch the repository owner's running NSH desktop instance, JinRong terminal (`gmterm-serv`) or live `%APPDATA%\openbitfun` data during isolated verification. Use a dedicated install directory, isolated `OPENBITFUN_USER_ROOT` + `OPENBITFUN_HOME` and remove temporary test directories afterwards.
- Cross-review rule: one seat's self-check is not acceptance; another seat reads the delivered artifact on disk or in the PR to confirm.

## 6. Documentation Contributions and Fact Verification

All user-facing documentation must match real source code on disk; do not document planned features as supported:

- **Verify commands and entry points** against `package.json` and `scripts/run-chain.mjs` (seed) or `.lvpa/package.json` (product), and page routes against OpenAlgo `frontend/src/App.tsx` (chart page is `/charts`, not `/trading`; `/setup` and `/apikey` exist).
- **Verify paths**: database `app/db/openalgo.db`, env `app/.env` (no `data/.env` mirror), 1m store `app/db/history_1m/`, MCP script `app/mcp/mcpserver.py` under MiniApp root `<user_root>/data/miniapps/openalgo`.
- **Verify tool/mode facts**: there is no `Session` tool — session tools are `SessionControl` and `SessionMessage`; `AgentSpawn` takes `agent_id`, `agent_type`, `prompt` (not `subagent_type`). Minimal mode has no orchestration tools and does not mount MCP.
- **Verify indicator facts**: `sixiang.js` is `placement: 'pane'`, `qiankun.js` is `placement: 'onchart'` with fixed constant `T = 1` (`sixiang.js` has `SZ=0, DL=1`). Both query `POST /api/v1/history` and propagate `null` for missing `oi`/`delta`.
- **Timezone**: Python strategy and OpenScript schedules are hard-coded to IST (`Asia/Kolkata`), which is UTC+5:30 (2.5 hours behind Beijing UTC+8) and not configurable. Always state IST explicitly in scheduling examples.
- **No stale mechanisms**: never document `/api/v1/orderflow`, port `18741`, `proxy_port`, `data/openalgo.db` auto-migration, or `Session` tool dispatch as current behavior. Never pre-fill uncomputed SHA256 hashes or claim an installer was tested/signed when it was not.
- **Encoding & links**: write UTF-8 without BOM, keep Chinese free of `<连续问号>` replacement artifacts, and check that every relative Markdown link points to an existing or confirmed target file.
- **Release notes**: write per-version release notes to `scripts/release-notes/<version>.md` (starting with `scripts/release-notes/0.0.1.md`). Follow OpenBitFun's releasing style: tag `v<version>` (e.g. `v0.0.1`), no `--target` flag on the tag-first `gh release create` flow (method A).

## 7. Security and Licensing Compliance

- **Do not commit secrets**: no API keys, `.env` files, `openalgo.db` with live broker tokens, TOTP secrets, certificates or personal account screenshots. Report vulnerabilities privately via [SECURITY.md](SECURITY.md) — never in public issues.
- **Licensing split** (see `NOTICE`, `LICENSE-MIT`, `LICENSE-AGPL-3.0`):
  - OpenBitFun-derived assembly, adapter wrappers and OpenBitFun-side seam code: **MIT** (retain copyright `Copyright (c) 2026 CWing` and MIT notice).
  - OpenAlgo upstream code and OpenAlgo-specific customizations (OpenAlgo MiniApp adaptation, Chinese/TW locale word tables, custom broker/data Python plugins and `scripts/openalgo-*` synthesis scripts): **AGPL-3.0-only** without Section 7 additional terms.
- When changing OpenAlgo-side customizations, keep the visible **「完整源码 (AGPL-3.0)」** link and corresponding source availability intact (`https://github.com/1688mengdie/openlvpa` plus upstream `https://github.com/marketcalls/openalgo`).
