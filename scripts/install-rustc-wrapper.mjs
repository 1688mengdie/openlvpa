#!/usr/bin/env node
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, existsSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { REPO_ROOT, lockPath, mirrorRoot, rootCardPath, seriesHome } from "./absorbed-sources.mjs";
import { hostEnvironment, ownEnvironment, wrapperBinary, wrapperCard } from "./build-environment.mjs";
import { OWN_CRATES, SEAM_CRATES, SEAM_HOST, SEAM_HOST_PACKAGE } from "./own-crates.mjs";
import { bench, standRun, targetDir } from "./target-dir.mjs";
import { liveTableEntries, readStringArray } from "./toml-lines.mjs";

export const LAND = "--land-card-edges";

export const PUT_BACK = "--put-back-the-cards";

const PINNED = "rust-toolchain.toml";

const CLANG = "clang.exe";

const WRAPPER = "lvpa-rustc-wrapper";

const BINS = [WRAPPER];

const HOST_CARD = "Cargo.toml";

const MEMBERS_ROW = /^\s*members\s*=\s*\[/u;

const DEPENDENCIES_HEAD = "[dependencies]";

const PACKAGE_HEAD = "[workspace.package]";

export function runsThroughWrapper(args) {
  return args.some((arg) => arg === LAND || arg === PUT_BACK);
}

function runCargo(args, { cwd, environment }) {
  return standRun("cargo", args, { cwd, environment });
}

export function wrapperArguments() {
  return [];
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

function seamRows() {
  const from = dirname(workspaceRootCard(hostDirectory()));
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
  const missing = seamRows().map(({ path }) => path).filter((path) => !held.has(path));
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
  const missing = seamRows().filter(({ name }) => !stated.has(name)).map(({ row }) => row);
  if (missing.length === 0) return;
  const head = cardHeadOf(rows);
  const opened = rows.findIndex((line) => line.trim() === head);
  const end = rows.findIndex((line, at) => opened !== -1 && at > opened && /^\s*\[/u.test(line));
  const at = end === -1 ? rows.length : end;
  rows.splice(at, 0, ...missing);
  writeFileSync(card, rows.join("\n"), "utf8");
}

function cardHeadOf(rows) {
  const root = rows.some((line) => line.trim() === "[workspace]");
  return root ? "[workspace.dependencies]" : DEPENDENCIES_HEAD;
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
    copyTree(join(REPO_ROOT, ...crate.split("/")), join(bench, ...crate.split("/")));
    return crate;
  });
  const rows = ["[workspace]", "members = ["];
  for (const crate of members) rows.push(`"${crate}",`);
  rows.push("]", "");
  const card = readFileSync(join(REPO_ROOT, HOST_CARD), "utf8").split("\n");
  const opened = card.findIndex((line) => line.trim() === PACKAGE_HEAD);
  const closed = card.findIndex((line, at) => at > opened && /^\s*\[/.test(line));
  rows.push(PACKAGE_HEAD, ...card.slice(opened + 1, closed === -1 ? card.length : closed).filter((line) => !/^#\s*\[upstream-sync\]/.test(line)));
  writeFileSync(join(bench, HOST_CARD), `${rows.join("\n")}\n`, "utf8");
  writeFileSync(join(bench, PINNED), readFileSync(join(REPO_ROOT, PINNED)), "utf8");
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
    runCargo(["build", "--package", WRAPPER, "--bins"], { cwd: seam, environment: ownEnvironment(environment) });
  } finally {
    rmSync(seam, { recursive: true, force: true });
  }
  if (!existsSync(wrapperBinary())) throw new Error(`[install-rustc-wrapper] ${wrapperBinary()} stands nowhere once ${BINS.join(", ")} is built, and the next step reads it there`);
  process.stdout.write(`[install-rustc-wrapper] built ${BINS.join(", ")} beside ${targetDir()} as ${relative(targetDir(), wrapperBinary())}\n`);
}

function pinnedCard() {
  return join(REPO_ROOT, PINNED);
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
  const own = ownEnvironment({ ...environment, RUSTUP_TOOLCHAIN: channel });
  standRun("rustup", ["toolchain", "install", channel, ...targets.flatMap((target) => ["--target", target])], { cwd: REPO_ROOT, environment: own });
  standRun("cargo", ["generate-lockfile"], { cwd: dirname(card), environment: own });
  if (clangWithWasm(environment) === null) {
    throw new Error(
      `[install-rustc-wrapper] no ${CLANG} compiles wasm32 among the directories the chain hands this step, and nsh builds its browser ` +
        "module against one: the chain states that compiler as CC_wasm32_unknown_unknown or lays it on the PATH it hands",
    );
  }
  const cargo = lockPath();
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
  const host = hostDirectory();
  addDependencyRows(workspaceRootCard(host));
  addMembers(join(host, HOST_CARD));
}

function workspaceRootCard(host) {
  for (let at = host; ; at = dirname(at)) {
    const card = join(at, HOST_CARD);
    if (existsSync(card) && /^[ \t]*\[workspace\][ \t]*$/mu.test(readFileSync(card, "utf8"))) return card;
    if (dirname(at) === at) {
      throw new Error(`[install-rustc-wrapper] no ${HOST_CARD} states a [workspace] among ${host} and the directories above it, and the seam crates join that one`);
    }
  }
}

export function wrapperCardAt() {
  return wrapperCard();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    buildWrapper(ownEnvironment(hostEnvironment(process.env)));
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
