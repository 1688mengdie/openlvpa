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

function stateRow(text, at, row) {
  const lines = text.split("\n");
  lines.splice(at, 0, row);
  return lines.join("\n");
}

/// The entries a members table holds, read from the bracket opening the value its key states to the bracket closing that value:
/// the entries stand any number to a line, entry text alone opens and closes nothing, and a row past the row closing the value is no entry.
function memberEntries(rows) {
  const held = new Set();
  for (const row of memberValue(rows).entries) {
    for (const found of entryText(row).matchAll(/"([^"]*)"/gu)) held.add(found[1]);
  }
  return held;
}

/// The value the members key states, cut at the bracket closing it: the row before that bracket stands as written up to it, the rows the
/// value runs over stand between the brackets, and the closing row keeps what it carries after that bracket. A value opening and closing on
/// the one row holds its entries on that row, and that row is read again on the elements it states, so a bracket an element carries closes
/// nothing and the row stands as it is written.
function memberValue(rows) {
  const opened = rows.findIndex((line) => MEMBERS_ROW.test(line));
  const from = rows[opened];
  let depth = 0;
  let quote = null;
  for (let at = from.search(/\[/u); at < from.length; at += 1) {
    const character = from[at];
    if (quote !== null) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (character === "[") depth += 1;
    else if (character === "]") depth -= 1;
    if (depth !== 0) continue;
    return { lines: [from], entries: elementsOf(from.slice(at + 1)), notes: trailingNotes(from.slice(at + 1)), rest: rows.slice(opened + 1) };
  }
  const closing = rows.findIndex((line, at) => at > opened && /^\s*\]/u.test(line));
  const end = closing === -1 ? rows.length : closing;
  return {
    lines: [from, ...rows.slice(opened + 1, end)],
    entries: [...new Set([...rows.slice(opened + 1, end), rows[end] ?? ""])],
    notes: closing === -1 ? "" : rows[closing].slice(rows[closing].search(/\]/u) + 1),
    rest: closing === -1 ? [] : rows.slice(end + 1),
  };
}

/// The elements one row states beside the entries of a list, each written with the comma closing it: an element opens at a quote or a
/// bracket and runs to the comma at its own depth, so a bracket or a comma an element carries opens and closes nothing of the list.
function elementsOf(held) {
  const elements = [];
  let depth = 0;
  let quote = null;
  let from = 0;
  for (let at = 0; at < held.length; at += 1) {
    const character = held[at];
    if (quote !== null) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (character === "{" || character === "(") depth += 1;
    else if (character === "}" || character === ")") depth -= 1;
    if (character !== "," || depth !== 0) continue;
    elements.push(held.slice(from, at + 1).trim());
    from = at + 1;
  }
  return elements;
}

/// What a row states after the entries it carries: the note standing outside any string, and the bracket closing the value.
function trailingNotes(held) {
  let quote = null;
  for (let at = 0; at < held.length; at += 1) {
    const character = held[at];
    if (quote !== null) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (character === "#") return held.slice(at).trim();
  }
  return "";
}

/// The entries one members row states, as the text that row states: a row of entries stands as it is written, and the row closing the
/// value carries only what stands ahead of the bracket closing it.
function entryText(row) {
  return /^\s*\]/u.test(row) ? row.slice(0, row.search(/\]/u)) : row;
}

/// The rows the members value stands written over, with the entries the list lacks ahead of the bracket closing it: the row closing the
/// value is written last whether the value opened and closed on one row or ran over several.
function membersRows(value, entered) {
  return [...value.lines, ...value.entries, ...entered, `]${value.notes}`].map((row) => `${row}\n`);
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
/// run of this step reads the list this one wrote.
function addMembers(card) {
  const text = readFileSync(card, "utf8");
  const rows = text.split("\n");
  const opened = rows.findIndex((line) => MEMBERS_ROW.test(line));
  if (opened === -1) return;
  const held = memberEntries(rows);
  const missing = seamRows(card).map(({ path }) => path).filter((path) => !held.has(path));
  if (missing.length === 0) return;
  const value = memberValue(rows);
  const entered = missing.map((path) => `"${path}",`);
  const landed = [...rows.slice(0, opened), ...membersRows(value, entered), ...value.rest];
  writeFileSync(card, landed.join("\n"), "utf8");
}

/// The toolchain a member card inherits is stated by the table above every member, and the workspace the seams stand in states
/// none of it: the row stands at the opening of that table with the value the seed's own table carries, read there and written
/// here rather than counted off any card. A key the table already states is a key no run states again, and no row it finds
/// written is rewritten.
function addPackage(card) {
  const text = readFileSync(card, "utf8");
  const rows = text.split("\n");
  const opened = rows.findIndex((line) => line.trim() === PACKAGE_HEAD);
  if (opened === -1 || rows.slice(opened + 1).some((line) => /^\s*"?(?:rust-version)"?\s*=/u.test(line))) return;
  const seed = readFileSync(join(repository, HOST_CARD), "utf8");
  const stated = seed.split("\n").find((line) => /^\s*rust-version\s*=\s*"/u.test(line));
  writeFileSync(card, stateRow(text, opened + 1, `rust-version = ${stated.slice(stated.indexOf("=") + 1).trim()}`), "utf8");
}

/// A crate reads an adapter by the place that adapter holds in the mirror: the rows stand in the dependencies table of the crate
/// the seams are injected into, and a key the table already states is a key no run states again.
function addDependencyRows(card) {
  const text = readFileSync(card, "utf8");
  const rows = text.split("\n");
  const stated = new Set(rows.map((line) => (line.includes("=") ? line.slice(0, line.indexOf("=")).trim() : "")));
  const wanted = seamRows(card);
  const missing = wanted.filter(({ name }) => !stated.has(name)).map(({ row }) => row);
  if (missing.length === 0) return;
  const opened = rows.findIndex((line) => line.trim() === DEPENDENCIES_HEAD);
  const end = rows.findIndex((line, at) => opened !== -1 && at > opened && /^\s*\[/u.test(line));
  writeFileSync(card, stateRow(text, end === -1 ? rows.length : end, missing.join("\n")), "utf8");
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
/// the workspace it is built in, the table above every member answers the toolchain it declares, and the crate itself reads the
/// two adapters by the places they hold in the mirror. No card of that workspace answers a run before the mirror is laid, so the
/// write stands below the step that lays it.
export function seamHostCards() {
  const host = join(mirrorWorkspaceRoot(), ...SEAM_HOST.split("/"));
  addMembers(join(host, HOST_CARD));
  addPackage(join(host, HOST_CARD));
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
