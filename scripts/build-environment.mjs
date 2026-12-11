import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { REPOSITORY_NAME, productRoot, rootCardPath, segmentsOf } from "./absorbed-sources.mjs";
import { EDGE_CRATE } from "./own-crates.mjs";
import { transportSites } from "./seams.mjs";
import { standRun } from "./target-dir.mjs";

const WRAPPER_NAME = "lvpa-rustc-wrapper";

/** The binary that crate lays below itself, and the profile it stands built at: the one value before the card names it. */
const WRAPPER = `${WRAPPER_NAME}.exe`;

const WRAPPER_PROFILE = "debug";

const CARGO_DIRECTORY = ".cargo";

const CARD = "config.toml";

/** The package directory the wrapper reads the crate it hands every compiler invocation off, stated beside the card. */
const PACKAGE_MARKER = "[build.lvpa-package]";

export const WRAPPER_VARIABLE = "RUSTC_WRAPPER";

/** The directory every crate of the product reads the adapters at: the one value its card states of them. */
export const PACKAGE_VARIABLE = "LVPA_PACKAGE";

/** The statements the wrapper carries, stated to the pass that builds it as the one value it inlines. */
export const SEAM_VARIABLE = "LVPA_SEAMS";

/** The one value the pass that builds the adapters runs under: the relay the product itself publishes behind, or none. */
export const RELAY_VARIABLE = "LVPA_RELAY";

const HOST_VARIABLES = [
  ["PATH", "Path"],
  ["PATHEXT", "Pathext"],
  ["COMSPEC", "ComSpec"],
  ["SYSTEMROOT", "SystemRoot"],
  ["SYSTEMDRIVE", "SystemDrive"],
  ["WINDIR", "windir"],
  ["TEMP", "Temp"],
  ["TMP", "Tmp"],
  ["APPDATA", "Appdata"],
  ["PNPM_HOME", "PnpmHome"],
  ["LOCALAPPDATA", "Localappdata"],
  ["USERPROFILE", "UserProfile"],
  ["HOME", "Home"],
  ["HOMEDRIVE", "Homedrive"],
  ["HOMEPATH", "Homepath"],
  ["PROGRAMFILES", "ProgramFiles"],
  ["PROGRAMFILES(X86)", "ProgramFiles(x86)"],
  ["PROGRAMDATA", "ProgramData"],
  ["ALLUSERSPROFILE", "AllUsersProfile"],
  ["USERNAME", "UserName"],
  ["USERDOMAIN", "UserDomain"],
  ["OS", "Os"],
  ["PROCESSOR_ARCHITECTURE", "ProcessorArchitecture"],
  ["NUMBER_OF_PROCESSORS", "NumberOfProcessors"],
  ["COMPUTERNAME", "ComputerName"],
  ["CARGO_HOME", "CargoHome"],
  ["RUSTUP_HOME", "RustupHome"],
  ["RUSTC_WRAPPER", "RustcWrapper"],
  ["LANG", "Lang"],
  ["CI", "Ci"],
  ["GITHUB_PATH", "GithubPath"],
  ["CC_wasm32_unknown_unknown", "CC_wasm32-unknown-unknown"],
];

export function hostEnvironment(environment) {
  if (environment === undefined) throw new Error("[build-environment] hostEnvironment reads the host the chain entry gives it once, and this call gave none: no step of the chain reads the host");
  const held = {};
  for (const [stated, cased] of HOST_VARIABLES) {
    const value = environment[stated] ?? environment[cased];
    if (value === undefined) continue;
    held[stated] = value;
    held[cased] = value;
  }
  return Object.freeze({ ...environment, ...held });
}

export function chainOf(host) {
  if (host === undefined) throw new Error("[build-environment] chainOf reads the environment the chain gives it, and this call gave none: the chain states it once and no step of it reads the host");
  return Object.freeze({ ...host, ...wrapperRow() });
}

/** The one value a build of the product runs under, and the directory it reads the adapters at. */
function wrapperRow() {
  return { [WRAPPER_VARIABLE]: wrapperPath(), [PACKAGE_VARIABLE]: packageDir() };
}

/** Every value a pass of the chain that builds the product itself runs under: no wrapper, and nothing of this repository. */
export function chainBuildingProduct(environment) {
  const { [WRAPPER_VARIABLE]: _unrun, [PACKAGE_VARIABLE]: _unread, ...rest } = environment;
  return rest;
}

/** The binary the wrapper crate lays below itself in the product, as an invocation of the product names one. */
export function wrapperPath() {
  return [WRAPPER_PROFILE, WRAPPER].join("/");
}

/** The directory the adapters stand in: the crate every invocation of the product is handed them through. */
function packageDir() {
  return segmentsOf(EDGE_CRATE).join("/");
}

/**
 * The wrapper every build of the product runs, stated at the product root and named relative to that card: neither row
 * carries a path of this repository, so the product builds where it stands and nowhere else.
 */
export function wrapperCard() {
  const card = join(productRoot(), CARGO_DIRECTORY, CARD);
  mkdirSync(dirname(card), { recursive: true });
  writeFileSync(card, `[build]\nrustc-wrapper = ${JSON.stringify(`${REPOSITORY_NAME}/${wrapperPath()}`)}\n${PACKAGE_MARKER}\npackage = ${JSON.stringify(`${REPOSITORY_NAME}/${packageDir()}`)}\n`, "utf8");
  return card;
}

/** The pass that builds the wrapper, with the statements it carries handed to it as the one value it inlines. */
export function wrapperEnvironment(environment) {
  return Object.freeze({ ...chainBuildingProduct(environment), [SEAM_VARIABLE]: seamRows() });
}

/**
 * The pass that builds the adapters: the wrapper the product carries runs over every crate of the product, and the one
 * relay this repository publishes behind is the route the adapters answer at.
 */
export function adapterEnvironment(environment) {
  return Object.freeze({ ...chainOf(environment), [RELAY_VARIABLE]: environment[RELAY_VARIABLE] ?? '' });
}

/**
 * Every crate of the product built through the wrapper it carries, so no statement this repository takes over stands as the host
 * wrote it. The pass holds no other value: a statement and the text written in its place are stated once in this repository, and
 * read by the crate the wrapper is built out of.
 */
export function buildAdapters(environment) {
  standRun('cargo', ['build', '--workspace', '--manifest-path', rootCardPath()], { cwd: dirname(rootCardPath()), environment: adapterEnvironment(environment) });
  process.stdout.write(`[build-environment] every crate of ${rootCardPath()} stands built with the statements this product takes over written\n`);
}

/** The text each statement is written by, stated as the Rust row the wrapper carries: one row per crate, one row per statement. */
function seamRows() {
  const crates = transportSites();
  const rows = crates.map(({ crate, statements }) => {
    const taken = statements.map(
      ({ file, function: named, head, replacement }) =>
        `        Seam { file: ${quoted(file)}, function: ${quoted(named)}, head: ${quoted(head)}, replacement: ${quoted(replacement)} },`,
    );
    return `    (${quoted(crate)}, &[\n${taken.join("\n")}\n    ]),`;
  });
  return `pub static CARD: [(&str, &[Seam]); ${crates.length}] = [\n${rows.join("\n")}\n];\n`;
}

function quoted(text) {
  return JSON.stringify(text);
}
