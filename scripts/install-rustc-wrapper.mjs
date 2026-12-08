#!/usr/bin/env node
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, existsSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { REPO_ROOT, mirrorRoot, rootCardPath, seriesHome } from "./absorbed-sources.mjs";
import { OWN_CRATES, OWN_DEPENDENCIES, SEAM_CRATES, SEAM_HOST, SEAM_HOST_PACKAGE } from "./own-crates.mjs";
import { bench, chainEnvironment, standRun, targetDir, targetPath } from "./target-dir.mjs";

export const WRAPPER_ENV = "LVPA_RUSTC_WRAPPER";

export const LAND = "--land-card-edges";

export const PUT_BACK = "--put-back-the-cards";

const PINNED = "rust-toolchain.toml";

const WRAPPER = "lvpa-rustc-wrapper";

const BINS = [WRAPPER];

const CARGO_DIRECTORY = ".cargo";

const CARGO_CARD = "config.toml";

const CARGO_HOME = "CARGO_HOME";

const HOST_CARD = "Cargo.toml";

const MEMBERS_ROW = /^\s*members\s*=\s*\[/u;

const DEPENDENCIES_HEAD = "[dependencies]";

const PACKAGE_HEAD = "[workspace.package]";

export function wrapperBinary() {
  return targetPath("debug", `${WRAPPER}.exe`);
}

export function runsThroughWrapper(args) {
  return args.some((arg) => arg === LAND || arg === PUT_BACK);
}

function runCargo(args, { cwd, environment }) {
  return standRun("cargo", args, { cwd, environment: runsThroughWrapper(args) ? environment : wrapperEnvironment(environment) });
}

export function wrapperEnvironment(environment = process.env) {
  const held = chainEnvironment({ [WRAPPER_ENV]: wrapperBinary(), LVPA_REPO_ROOT: REPO_ROOT, CARGO_TARGET_DIR: targetDir() }, environment);
  delete held.RUSTC_WRAPPER;
  delete held[CARGO_HOME];
  return held;
}

export function ownEnvironment(environment) {
  const held = wrapperEnvironment(environment);
  return chainEnvironment({ [CARGO_HOME]: ownCargoHome() }, held);
}

function ownCargoHome() {
  const inherited = repositoryCargoHome();
  const home = existsSync(wrapperBinary()) ? targetPath("cargo-home") : inherited;
  if (home === undefined) {
    throw new Error(
      `[install-rustc-wrapper] no CARGO_HOME stands stated, and a run of this repository under a home of its own reads the ` +
        `${CARGO_DIRECTORY}/${CARGO_CARD} of that home alone`,
    );
  }
  return home;
}

function repositoryCargoHome() {
  const stated = process.env[CARGO_HOME];
  if (stated === undefined || stated === "") {
    const home = process.env.USERPROFILE ?? process.env.HOME ?? "";
    return home === "" ? undefined : join(home, ".cargo");
  }
  const held = resolve(stated);
  const under = relative(targetDir(), held);
  return under === "" || (!under.startsWith("..") && !isAbsolute(under)) ? undefined : held;
}

function wrapperCard() {
  const card = join(targetDir(), CARGO_DIRECTORY, CARGO_CARD);
  mkdirSync(dirname(card), { recursive: true });
  writeFileSync(card, `[build]\nrustc-wrapper = ${JSON.stringify(relative(targetDir(), wrapperBinary()).replace(/\\/g, "/"))}\n`, "utf8");
  return card;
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
  const root = targetDir();
  return SEAM_CRATES.map((crate) => {
    const name = `lvpa-${crate.split("/").pop()}`;
    const path = relative(root, join(root, ...crate.split("/"))).replace(/\\/g, "/");
    return { name, path, row: `${name} = { path = "${path}" }` };
  });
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
  const opened = rows.findIndex((line) => line.trim() === DEPENDENCIES_HEAD);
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
    const at = join(bench, ...crate.split("/"));
    copyTree(join(REPO_ROOT, ...crate.split("/")), at);
    return crate;
  });
  const rows = ["[workspace]", "members = ["];
  for (const crate of members) rows.push(`"${crate}",`);
  rows.push("]", "");
  const card = readFileSync(join(REPO_ROOT, HOST_CARD), "utf8").split("\n");
  const opened = card.findIndex((line) => line.trim() === PACKAGE_HEAD);
  const closed = card.findIndex((line, at) => at > opened && /^\s*\[/.test(line));
  rows.push(PACKAGE_HEAD, ...card.slice(opened + 1, closed === -1 ? card.length : closed).filter((line) => !/^#\s*\[upstream-sync\]/.test(line)));
  rows.push("[workspace.dependencies]");
  const declared = new Map();
  for (const [key, value] of [...OWN_DEPENDENCIES.values()].flat()) declared.set(key, value);
  for (const [key, value] of declared) rows.push(`${key} = ${value}`);
  writeFileSync(join(bench, HOST_CARD), `${rows.join("\n")}\n`, "utf8");
  writeFileSync(join(bench, PINNED), readFileSync(join(REPO_ROOT, PINNED)), "utf8");
  return members;
}

function seamBench() {
  const held = bench("seam");
  return { bench: held, members: benchCard(held) };
}

export function buildWrapper() {
  const { bench: seam } = seamBench();
  try {
    runCargo(["build", "--package", WRAPPER, "--bins"], { cwd: seam, environment: ownEnvironment() });
  } finally {
    rmSync(seam, { recursive: true, force: true });
  }
  if (!existsSync(wrapperBinary())) throw new Error(`[install-rustc-wrapper] ${wrapperBinary()} stands nowhere once ${BINS.join(", ")} is built, and the next step reads it there`);
  process.stdout.write(`[install-rustc-wrapper] built ${BINS.join(", ")} beside ${targetDir()} as ${relative(targetDir(), wrapperBinary())}\n`);
}

export function seamHostCards() {
  const host = join(mirrorRoot(seriesHome()), ...SEAM_HOST.split("/"));
  addMembers(join(host, HOST_CARD));
  addDependencyRows(join(host, ...SEAM_HOST_PACKAGE.split("/"), HOST_CARD));
  addMembers(rootCardPath());
}

export function wrapperCardAt() {
  return wrapperCard();
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    buildWrapper();
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
