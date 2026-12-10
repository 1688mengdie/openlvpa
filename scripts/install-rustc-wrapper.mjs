#!/usr/bin/env node
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, existsSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { REPOSITORY_ROOT, bench, standRun, targetDir } from "./target-dir.mjs";
import { mirrorRoot, rootCardPath, seriesHome } from "./absorbed-sources.mjs";
import { hostEnvironment, chainOf, wrapperBinary } from "./build-environment.mjs";
import { OWN_CRATES, SEAM_CRATES, SEAM_HOST } from "./own-crates.mjs";
import { liveTableEntries, readStringArray } from "./toml-lines.mjs";

const PINNED = "rust-toolchain.toml";

const CLANG = "clang.exe";

const WRAPPER = "lvpa-rustc-wrapper";

const BINS = [WRAPPER];

const HOST_CARD = "Cargo.toml";

const MEMBERS_ROW = /^\s*members\s*=\s*\[/u;

const DEPENDENCIES_HEAD = "[dependencies]";

const PACKAGE_HEAD = "[workspace.package]";

const DEPENDENCY_HOLD = "Cargo.lock";

const SEAM_DEPENDENCIES = new Set([
  "anyhow",
  "getrandom",
  "lvpa-codebuddy-adapter",
  "lvpa-qoder-adapter",
  "reqwest",
  "rustls",
  "serde_json",
  "tokio",
  "wasmi",
]);

const DEPENDENCY_ROW = /^\s*([A-Za-z0-9_-]+)\s*=\s*(\{[^}]*\}|"[^"]*")/u;

const EDGE_SOURCE = ".git";

const VENDOR = "vendor";

const CARGO_CARD = "config.toml";

function edgeTables(text, head) {
  const rows = text.split("\n");
  const held = new Map();
  let table = null;
  for (const line of rows) {
    const opened = /^\s*\[([^\[\]]+)\]\s*$/u.exec(line);
    if (opened !== null) {
      table = opened[1];
      continue;
    }
    if (table !== null && /^\[\s*upstream-sync\s*\]/u.test(line)) {
      table = null;
      continue;
    }
    if (table === null || table !== head) continue;
    const found = DEPENDENCY_ROW.exec(line);
    if (found === null) continue;
    const name = found[1].replace(/-/gu, "_");
    if (!held.has(name)) held.set(name, [name, found[1], found[2]]);
  }
  return [...held.values()];
}

function edgeRows(rows) {
  const held = [];
  for (const row of rows) {
    const found = DEPENDENCY_ROW.exec(row);
    if (found !== null) held.push([found[1].replace(/-/gu, "_"), found[2]]);
  }
  return held;
}

function seamDependencyRows(bench) {
  const held = new Map();
  for (const crate of SEAM_CRATES) {
    for (const [name, key, row] of edgeTables(readFileSync(join(bench, ...crate.split("/"), HOST_CARD), "utf8"), "dependencies")) {
      if (SEAM_DEPENDENCIES.has(name) && !held.has(name)) held.set(name, [name, key, row]);
    }
  }
  return [...held.values()];
}

function runCargo(args, { cwd, environment }) {
  return standRun("cargo", args, { cwd, environment });
}

function memberEntries(text) {
  const lines = text.split("\n");
  const opened = lines.findIndex((line) => MEMBERS_ROW.test(line));
  if (opened === -1) return new Set();
  const from = lines[opened].indexOf("=") + 1;
  const closed = closingBracket(lines[opened], from);
  const held = new Set();
  for (const found of lines[opened].slice(from, closed === -1 ? undefined : closed).matchAll(/"([^"]*)"/gu)) held.add(found[1]);
  if (closed !== -1) return held;
  for (const line of lines.slice(opened + 1)) {
    for (const found of line.matchAll(/"([^"]*)"/gu)) held.add(found[1]);
    if (line.includes("]")) break;
  }
  return held;
}

function seamRows(card) {
  const from = dirname(card);
  return SEAM_CRATES.map((crate) => {
    const name = `lvpa-${crate.split("/").pop()}`;
    const path = relative(from, join(targetDir(), ...crate.split("/"))).replace(/\\/g, "/");
    return { name, path, row: `${name} = { path = "${path}" }` };
  });
}

function hostDirectory() {
  return join(mirrorRoot(seriesHome()), ...SEAM_HOST.split("/"));
}

function addMembers(card) {
  const text = readFileSync(card, "utf8");
  const rows = text.split("\n");
  const opened = rows.findIndex((line) => MEMBERS_ROW.test(line));
  if (opened === -1) return;
  const held = memberEntries(text);
  const missing = seamRows(card).map(({ path }) => path).filter((path) => !held.has(path));
  if (missing.length === 0) return;
  const inRow = closingBracket(rows[opened], rows[opened].indexOf("["));
  if (inRow !== -1) {
    const entries = missing.map((path) => JSON.stringify(path));
    rows[opened] = `${rows[opened].slice(0, inRow).trimEnd()}, ${entries.join(", ")},${rows[opened].slice(inRow)}`;
  } else {
    const closed = rows.findIndex((line, at) => at > opened && /^\s*\]/u.test(line));
    const entered = missing.map((path) => `    ${JSON.stringify(path)},`);
    if (closed === -1) rows.splice(opened + 1, 0, ...entered, "]");
    else rows.splice(closed, 0, ...entered);
  }
  writeFileSync(card, rows.join("\n"), "utf8");
}

function closingBracket(line, from) {
  let quote = null;
  for (let at = from; at < line.length; at += 1) {
    const character = line[at];
    if (quote !== null) {
      if (character === "\\") at += 1;
      else if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (character === "]") return at;
  }
  return -1;
}

function addDependencyRows(card) {
  const text = readFileSync(card, "utf8");
  const rows = text.split("\n");
  const stated = new Set(rows.map((line) => (line.includes("=") ? line.slice(0, line.indexOf("=")).trim() : "")));
  const missing = seamRows(card).filter(({ name }) => !stated.has(name)).map(({ row }) => row);
  if (missing.length === 0) return;
  const head = rows.some((line) => line.trim() === "[workspace]") ? "[workspace.dependencies]" : DEPENDENCIES_HEAD;
  const opened = rows.findIndex((line) => line.trim() === head);
  const end = rows.findIndex((line, at) => opened !== -1 && at > opened && /^\s*\[/u.test(line));
  const at = end === -1 ? rows.length : end;
  rows.splice(at, 0, ...missing);
  writeFileSync(card, rows.join("\n"), "utf8");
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

function benchCard(bench) {
  const members = OWN_CRATES.map((crate) => {
    copyTree(join(REPOSITORY_ROOT, ...crate.split("/")), join(bench, ...crate.split("/")));
    return crate;
  });
  const rows = ["[workspace]", "members = ["];
  for (const crate of members) rows.push(`"${crate}",`);
  rows.push("]", "");
  const card = readFileSync(join(REPOSITORY_ROOT, HOST_CARD), "utf8").split("\n");
  const opened = card.findIndex((line) => line.trim() === PACKAGE_HEAD);
  const closed = card.findIndex((line, at) => at > opened && /^\s*\[/.test(line));
  rows.push(PACKAGE_HEAD, ...card.slice(opened + 1, closed === -1 ? card.length : closed).filter((line) => !/^#\s*\[upstream-sync\]/.test(line)), "");
  const inherited = edgeRows(card.slice(opened + 1, closed === -1 ? card.length : closed));
  const stated = new Set(["serde_json", ...inherited.map(([name]) => name)]);
  const missing = seamDependencyRows(bench).filter(([name]) => !stated.has(name));
  if (missing.length !== 0) rows.push(DEPENDENCIES_HEAD, "serde_json = \"1\"", ...missing.map(([, key, row]) => `${key} = ${row}`), "");
  writeFileSync(join(bench, HOST_CARD), `${rows.join("\n")}\n`, "utf8");
  writeFileSync(join(bench, PINNED), readFileSync(join(REPOSITORY_ROOT, PINNED)), "utf8");
  writeFileSync(join(bench, DEPENDENCY_HOLD), readFileSync(join(REPOSITORY_ROOT, DEPENDENCY_HOLD)), "utf8");
  mkdirSync(join(bench, ".cargo"), { recursive: true });
  writeFileSync(join(bench, ".cargo", CARGO_CARD), `[source.crates-io]\nreplace-with = "${VENDOR}"\n\n[source.${VENDOR}]\ndirectory = ${JSON.stringify(join(REPOSITORY_ROOT, VENDOR).replace(/\\/g, "/"))}\n`, "utf8");
  mkdirSync(join(bench, EDGE_SOURCE), { recursive: true });
  return members;
}

function seamBench() {
  const held = bench("seam");
  benchCard(held);
  return { bench: held };
}

export function buildWrapper(environment) {
  const { bench: seam } = seamBench();
  try {
    runCargo(["build", "--package", WRAPPER, "--bins"], { cwd: seam, environment });
  } finally {
    rmSync(seam, { recursive: true, force: true });
  }
  if (!existsSync(wrapperBinary())) throw new Error(`[install-rustc-wrapper] ${wrapperBinary()} stands nowhere once ${BINS.join(", ")} is built, and the next step reads it there`);
  process.stdout.write(`[install-rustc-wrapper] built ${BINS.join(", ")} beside ${targetDir()} as ${relative(targetDir(), wrapperBinary())}\n`);
}

function pinnedCard() {
  return join(REPOSITORY_ROOT, PINNED);
}

function pinnedChannel() {
  const card = pinnedCard();
  const stated = liveTableEntries(readFileSync(card, "utf8"), "toolchain", card).find((entry) => entry.key === "channel")?.value;
  const named = /^"([^"]+)"$/u.exec(stated ?? "")?.[1];
  if (named === undefined) throw new Error(`[install-rustc-wrapper] ${card} states no channel, and the step below reads the toolchain it pins`);
  return named;
}

function pinnedTargets() {
  const card = pinnedCard();
  const stated = liveTableEntries(readFileSync(card, "utf8"), "toolchain", card).find((entry) => entry.key === "targets")?.value;
  const named = /^\[(.*)\]$/u.exec(stated ?? "")?.[1];
  const held = named === undefined ? [] : [...named.matchAll(/"([^"]*)"/gu)].map((found) => found[1]);
  if (held.length === 0) throw new Error(`[install-rustc-wrapper] ${card} states no targets, and the step below reads the targets it pins`);
  return held;
}

export function cratesLock(environment) {
  const card = rootCardPath();
  const members = readStringArray(readFileSync(card, "utf8"), "members", card);
  const channel = pinnedChannel();
  const targets = pinnedTargets();
  const own = Object.freeze({ ...environment, RUSTUP_TOOLCHAIN: channel });
  standRun("rustup", ["toolchain", "install", channel, ...targets.flatMap((target) => ["--target", target])], { cwd: REPOSITORY_ROOT, environment: own });
  standRun("cargo", ["generate-lockfile"], { cwd: dirname(card), environment: own });
  if (clangWithWasm(environment) === null) {
    throw new Error(
      `[install-rustc-wrapper] no ${CLANG} compiles wasm32 among the directories the chain hands this step, and nsh builds its browser ` +
        "module against one: the chain states that compiler as CC_wasm32_unknown_unknown or lays it on the PATH it hands",
    );
  }
  const cargo = join(dirname(card), "Cargo.lock");
  if (!existsSync(cargo)) throw new Error(`[install-rustc-wrapper] ${card} stands resolved and ${cargo} stands nowhere, so the step below this one reads no lock`);
  const held = (readFileSync(cargo, "utf8").match(/^\[\[package\]\]/gmu) ?? []).length;
  if (held < members.length) {
    throw new Error(`[install-rustc-wrapper] ${cargo} states ${held} package(s) and ${card} lists ${members.length} member(s): a lock under the workspace it resolves is no lock`);
  }
  process.stdout.write(`[install-rustc-wrapper] lock: ${cargo} stands resolved over the ${members.length} member(s) of ${card}\n`);
}

function clangWithWasm(environment) {
  const held = environment.CC_wasm32_unknown_unknown ?? environment["CC_wasm32-unknown-unknown"];
  if (held !== undefined && held !== "") return held;
  const stated = (environment.PATH ?? environment.Path ?? "").split(";").filter((one) => one !== "");
  stated.push(...["ProgramFiles", "ProgramFiles(x86)"].flatMap((name) => (environment[name] === undefined ? [] : [join(environment[name], "LLVM", "bin")])));
  return stated.map((dir) => join(dir, CLANG)).find((at) => existsSync(at)) ?? null;
}

export function seamHostCards() {
  const card = workspaceRootCard(hostDirectory());
  if (card === null) return;
  addDependencyRows(card);
  addMembers(card);
}

function workspaceRootCard(host) {
  for (let at = host; ; at = dirname(at)) {
    const card = join(at, HOST_CARD);
    if (existsSync(card) && /^[ \t]*\[workspace\][ \t]*$/mu.test(readFileSync(card, "utf8"))) return card;
    if (dirname(at) === at) return null;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    buildWrapper(chainOf(hostEnvironment(process.env)));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
