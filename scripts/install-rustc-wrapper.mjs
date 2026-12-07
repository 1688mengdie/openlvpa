#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mirrorWorkspaceRoot } from "./absorbed-sources.mjs";
import { OWN_CRATES, OWN_DEPENDENCIES, SEAM_CRATES, SEAM_HOST, SEAM_HOST_PACKAGE } from "./own-crates.mjs";
import { targetDir } from "./target-dir.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repository = resolve(here, "..");

export const WRAPPER_ENV = "LVPA_RUSTC_WRAPPER";

export const LAND = "--land-card-edges";

export const PUT_BACK = "--put-back-the-cards";

const PINNED = "rust-toolchain.toml";

const WRAPPER = "lvpa-rustc-wrapper";

const BINS = [WRAPPER];

const CARGO_DIRECTORY = ".cargo";

const CARGO_CARD = "config.toml";

const HOST_CARD = "Cargo.toml";

const MEMBERS_ROW = /^\s*members\s*=\s*\[/u;

const DEPENDENCIES_HEAD = "[dependencies]";

const PACKAGE_HEAD = "[workspace.package]";

export function wrapperBinary() {
  return join(targetDir(), "debug", `${WRAPPER}.exe`);
}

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
  held[WRAPPER_ENV] = wrapperBinary();
  const inherited = environment[WRAPPER_ENV];
  if (inherited !== undefined && inherited !== "" && existsSync(inherited)) held[WRAPPER_ENV] = inherited;
  return held;
}

/// The card every compile the mirror is built by reads the wrapper off: cargo takes the compiler it wraps out of the `[build]`
/// table of the card standing at the root of the workspace it resolves, so the binary stands written there and no command of this
/// chain hands it one through the environment.
function wrapperCard() {
  const card = join(mirrorWorkspaceRoot(), CARGO_DIRECTORY, CARGO_CARD);
  mkdirSync(dirname(card), { recursive: true });
  writeFileSync(card, `[build]\nrustc-wrapper = ${JSON.stringify(wrapperBinary().replace(/\\/g, "/"))}\n`, "utf8");
  return card;
}

export function wrapperArguments() {
  return [];
}

/// The entries a members table holds, read from the bracket opening the value its key states to the bracket closing that value:
/// the entries stand any number to a line, and no row past that bracket is an entry of that list. A card that opens and closes
/// the array on the row its key stands on states its entries on that row, so the value is read from there and no row past it.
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

/// The row a crate the workspace the seams stand in reads stands under: read from the card of that workspace to the place the
/// crate holds below the mirror root, so no card of the mirror counts the levels here.
function seamRows(card) {
  return SEAM_CRATES.map((crate) => {
    const name = `lvpa-${crate.split("/").pop()}`;
    const path = relative(dirname(card), join(mirrorWorkspaceRoot(), ...crate.split("/"))).replace(/\\/g, "/");
    return { name, path, row: `${name} = { path = "${path}" }` };
  });
}

/// A crate enters the workspace the mirror builds by the place it stands at from the card of that workspace: the entries of the
/// members table are written inside the array its key opens, and a run that finds every entry there writes nothing, so a second
/// run of this step reads the list this one wrote. The closing bracket is the one that closes the value the key opens: a card
/// that holds it on the row the array opens and a card that holds it on a row of its own state one array, and an entry written
/// past that bracket stands on no array at all.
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

/// A crate reads an adapter by the place that adapter holds in the mirror: the rows stand in the dependencies table of the crate
/// the seams are injected into, and a key the table already states is a key no run states again.
function addDependencyRows(card) {
  const text = readFileSync(card, "utf8");
  const rows = text.split("\n");
  const stated = new Set(rows.map((line) => (line.includes("=") ? line.slice(0, line.indexOf("=")).trim() : "")));
  const missing = seamRows(card).filter(({ name }) => !stated.has(name)).map(({ row }) => row);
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

/// The bench card is written out of `own-crates.mjs` alone: the crates this repository keeps beside no absorbed tree, and the
/// edges each of them reads. Those two lists are the one statement of the crates and edges the bench resolves, and the fields
/// the crates inherit are the seed card's `[workspace.package]` table, which is where the seed states them. No card of the
/// working root is read here, so the bench stands the same whether or not a merge has run.
function seamWrite(bench) {
  const members = OWN_CRATES.map((crate) => {
    const at = join(bench, ...crate.split("/"));
    copyTree(join(repository, ...crate.split("/")), at);
    return crate;
  });
  const rows = ["[workspace]", "members = ["];
  for (const crate of members) rows.push(`"${crate}",`);
  rows.push("]", "");
  const card = readFileSync(join(repository, HOST_CARD), "utf8").split("\n");
  const opened = card.findIndex((line) => line.trim() === PACKAGE_HEAD);
  const closed = card.findIndex((line, at) => at > opened && /^\s*\[/.test(line));
  rows.push(PACKAGE_HEAD, ...card.slice(opened + 1, closed === -1 ? card.length : closed).filter((line) => !/^#\s*\[upstream-sync\]/.test(line)));
  rows.push("[workspace.dependencies]");
  const declared = new Map();
  for (const [key, value] of [...OWN_DEPENDENCIES.values()].flat()) declared.set(key, value);
  for (const [key, value] of declared) rows.push(`${key} = ${value}`);
  writeFileSync(join(bench, HOST_CARD), `${rows.join("\n")}\n`, "utf8");
  writeFileSync(join(bench, PINNED), readFileSync(join(repository, PINNED)), "utf8");
  return members;
}

function seamBench() {
  const bench = mkdtempSync(join(tmpdir(), "lvpa-seam-workspace-"));
  return { bench, members: seamWrite(bench) };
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
  } finally {
    rmSync(bench, { recursive: true, force: true });
  }
  if (!existsSync(wrapperBinary())) throw new Error(`[install-rustc-wrapper] ${wrapperBinary()} stands nowhere once ${BINS.join(", ")} is built, and the next step reads it there`);
  process.stdout.write(`[install-rustc-wrapper] built ${BINS.join(", ")} under ${join(target, "debug")}\n`);
}

/// The cards of the workspace the adapter seams are injected into, written once the mirror stands: the crate stands a member of
/// the workspace it is built in, and the crate itself reads the two adapters by the places they hold in the mirror. No card of
/// that workspace answers a run before the mirror is laid, so the write stands below the step that lays it.
export function seamHostCards() {
  const host = join(mirrorWorkspaceRoot(), ...SEAM_HOST.split("/"));
  addMembers(join(host, HOST_CARD));
  addDependencyRows(join(host, ...SEAM_HOST_PACKAGE.split("/"), HOST_CARD));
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
