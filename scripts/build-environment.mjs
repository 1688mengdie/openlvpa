import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { REPOSITORY_NAME, productRoot, segmentsOf } from "./absorbed-sources.mjs";
import { CARRIED_CRATES } from "./own-crates.mjs";

const WRAPPER_NAME = "lvpa-rustc-wrapper";

/** The binary the wrapper crate lays below itself in the product, at the profile every build of it runs. */
const WRAPPER = `${WRAPPER_NAME}.exe`;

const CARGO_DIRECTORY = ".cargo";

const CARD = "config.toml";

/** The directory `cargo` lays a crate's binary in below the crate, which the card of a build names the wrapper below. */
const TARGET_DIRECTORY = "target";

/** The package directory and the crate of it, stated beside each other: a relative wrapper reads a crate of the product. */
const PACKAGE_MARKER = "[build.lvpa-package]";

const PACKAGE_ROW = `package = ${JSON.stringify(`${REPOSITORY_NAME}/${segmentsOf(CARRIED_CRATES.lvpa_edge).join("/")}`)}`;

export const WRAPPER_VARIABLE = "RUSTC_WRAPPER";

export const WRAPPER_PROFILE = "debug";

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
  return Object.freeze({ ...host, ...carriedChain() });
}

/**
 * The one value a build of the product runs under, and nothing of this repository: the wrapper is the one the product
 * carries, named relative to the crate that carries it. It is the value the product's own card states, read from that card.
 */
function carriedChain() {
  return { [WRAPPER_VARIABLE]: productWrapper() };
}

/** Every value a pass of the chain that builds the product itself runs under: neither wrapper, and nothing of this repository. */
export function chainBuildingProduct(environment) {
  const { [WRAPPER_VARIABLE]: _unrun, ...rest } = environment;
  return rest;
}

export function productWrapper() {
  return join(REPOSITORY_NAME, ...segmentsOf(CARRIED_CRATES.lvpa_rustc_wrapper), TARGET_DIRECTORY, WRAPPER_PROFILE, WRAPPER).replace(/\\/g, "/");
}

/**
 * The wrapper every build of the product runs, stated at the product root and named relative to that one card: the row
 * carries no path of this repository, so the product builds where it stands and nowhere else.
 */
export function wrapperCard() {
  const card = join(productRoot(), CARGO_DIRECTORY, CARD);
  mkdirSync(dirname(card), { recursive: true });
  writeFileSync(card, `[build]\nrustc-wrapper = ${JSON.stringify(productWrapper())}\n${PACKAGE_MARKER}\n${PACKAGE_ROW}\n`, "utf8");
  return card;
}
