#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { OWN_CRATES, OWN_DEPENDENCIES } from "./own-crates.mjs";
import { targetDir, targetPath } from "./target-dir.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, "..");

export const WRAPPER_ENV = "LVPA_RUSTC_WRAPPER";

const REPOSITORY_ENV = "LVPA_REPO_ROOT";

export const CARGO_WRAPPER_ENV = 'CARGO_BUILD_RUSTC_WRAPPER';

export const CARGO_WORKSPACE_WRAPPER_ENV = 'CARGO_BUILD_RUSTC_WORKSPACE_WRAPPER';

export const RUSTC_WRAPPER_ENV = 'RUSTC_WRAPPER';

const CARRIED = /^(?:workspace\..+|patch\.crates-io)$/;

const DEPENDENCIES = "workspace.dependencies";

const AT_PATH = /=\s*\{\s*path\s*=\s*"([^"]*)"/;

const RELATIVE = /=\s*\{\s*path\s*=\s*([^,}"]+)/;

const PATH_INTO_MIRROR = /^\.lvpa\/mirror\/[^/]+\//;

const CARRIED_PATH = /third_party\/|^\.\.\/hack$|^\.\.\/\.\.\/\.\.\/\.\.\/third_party\//;

const ROOTED_PATH = /^(?:\/|[A-Za-z]:[\\/])/;

function staysOut(bench, line) {
  const at = AT_PATH.exec(line)?.[1] ?? RELATIVE.exec(line)?.[1].trim();
  if (at === undefined) return null;
  if (ROOTED_PATH.test(at)) return at;
  return existsSync(join(bench, at.replace(PATH_INTO_MIRROR, ""))) || CARRIED_PATH.test(at) ? null : at;
}

const SENTINEL = "# [upstream-sync]";

const PINNED = "rust-toolchain.toml";

const WRAPPER = "lvpa-rustc-wrapper";

const BINS = [WRAPPER];

export function wrapperBinary() {
  return join(targetDir(), "debug", `${WRAPPER}.exe`);
}

export const LAND = "--land-card-edges";

export const PUT_BACK = "--put-back-the-cards";

export function resolveGraph({ command, cwd = repository, environment = process.env, offline = false, noDeps = false, quiet = false, features = [] }) {
  const binary = wrapperBinary();
  const read = spawnSync(binary, [LAND], { cwd, env: environment, encoding: "utf8" });
  if (!quiet) process.stdout.write(`[${command}] the edges the cards state are landed in\n`);
  const args = ["metadata", "--format-version", "1", ...features];
  if (offline) args.push("--offline");
  if (noDeps) args.push("--no-deps");
  let settled;
  try {
    settled = spawnSync("cargo", args, { cwd, env: environment, encoding: "utf8", maxBuffer: 512 * 1024 * 1024 });
  } finally {
    spawnSync(binary, [PUT_BACK], { cwd, env: environment, encoding: "utf8" });
  }
  return settled.stdout ?? read.stdout ?? "";
}

export function wrapperEnvironment(environment = process.env) {
  const held = { ...environment };
  delete held.RUSTC_WRAPPER;
  delete held[CARGO_WRAPPER_ENV];
  held[REPOSITORY_ENV] = repository;
  held[WRAPPER_ENV] = wrapperBinary();
  const inherited = environment[WRAPPER_ENV];
  if (inherited !== undefined && inherited !== '' && existsSync(inherited)) held[WRAPPER_ENV] = inherited;
  return held;
}

export function compilerEnvironment(environment = process.env) {
  const held = wrapperEnvironment(environment);
  held[CARGO_WRAPPER_ENV] = held[WRAPPER_ENV];
  held.RUSTC_WRAPPER = '';
  held.RUSTC_WORKSPACE_WRAPPER = '';
  held[CARGO_WORKSPACE_WRAPPER_ENV] = '';
  return held;
}

export function wrapperArguments() {
  return [];
}

function copyTree(from, into) {
  if (!statSync(from).isDirectory()) {
    mkdirSync(dirname(into), { recursive: true });
    writeFileSync(into, readFileSync(from));
    return;
  }
  mkdirSync(into, { recursive: true });
  for (const name of readdirSync(from)) {
    if (name === "target" || name === "node_modules") continue;
    copyTree(join(from, name), join(into, name));
  }
}

function seamWrite(bench, card, text) {
  const members = OWN_CRATES.map((crate) => {
    const at = join(bench, ...crate.split("/"));
    copyTree(join(repository, ...crate.split("/")), at);
    return crate;
  });
  const own = new Map([...OWN_DEPENDENCIES.values()].flat());
  const rows = ["[workspace]", "resolver = \"2\"", "members = ["];
  for (const crate of members) rows.push(`"${crate}",`);
  rows.push("]");
  let open = null;
  let declared = false;
  const keyed = (line) => line.match(/^\s*([A-Za-z0-9_-]+)\s*=/)?.[1];
  for (const line of text.split(/\r?\n/)) {
    const header = line.trim().match(/^\[([^\]]+)\]$/);
    if (header !== null) {
      open = CARRIED.test(header[1]) ? header[1] : null;
      if (open !== null) rows.push("", `[${open}]`);
      continue;
    }
    if (open === null || line.trim() === "" || line.trim().startsWith(SENTINEL)) continue;
    const at = staysOut(bench, line);
    if (at !== null) {
      throw new Error(`[install-rustc-wrapper] ${card} names ${at} under [${open}], and the place it names stands nowhere from this bench: ${line}`);
    }
    if (open === DEPENDENCIES) {
      if (!declared) {
        rows.push(...[...own].map(([key, value]) => `${key} = ${value}`));
        declared = true;
      }
      if (own.has(keyed(line))) continue;
    }
    rows.push(line);
  }
  if (open !== null && !declared) rows.push(...[...own].map(([key, value]) => `${key} = ${value}`));
  writeFileSync(join(bench, "Cargo.toml"), `${rows.join("\n")}\n`, "utf8");
  writeFileSync(join(bench, PINNED), readFileSync(join(repository, PINNED)), "utf8");
  return members;
}

function seamBench() {
  const bench = mkdtempSync(join(tmpdir(), "lvpa-seam-workspace-"));
  const card = targetPath("Cargo.toml");
  if (!existsSync(card)) {
    throw new Error(`[install-rustc-wrapper] ${card} stands nowhere, and the tables this bench carries are the rows the merge writes there: the card the chain hands this step stands below the merge that writes it`);
  }
  return { bench, members: seamWrite(bench, card, readFileSync(card, "utf8")) };
}

export function buildWrapper() {
  const target = targetDir();
  mkdirSync(target, { recursive: true });

  const environment = wrapperEnvironment({ ...process.env, CARGO_TARGET_DIR: target });

  const { bench } = seamBench();
  try {
    const built = spawnSync("cargo", ["build", "--package", WRAPPER, "--bins"], {
      cwd: bench,
      env: environment,
      stdio: "inherit",
      shell: true,
    });
    if (built.error !== undefined) throw new Error(`[install-rustc-wrapper] ${BINS.join(", ")} neither comes up nor stands built (${built.error.message})`);
    if (built.status !== 0) throw new Error(`[install-rustc-wrapper] ${BINS.join(", ")} is not built and stands nowhere (cargo build answers ${built.status})`);
  } finally {
    rmSync(bench, { recursive: true, force: true });
  }
  if (!existsSync(wrapperBinary())) throw new Error(`[install-rustc-wrapper] ${wrapperBinary()} stands nowhere once ${BINS.join(", ")} is built, and the next step reads it there`);
  process.stdout.write(`[install-rustc-wrapper] built ${BINS.join(", ")} under ${join(target, "debug")}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    buildWrapper();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
