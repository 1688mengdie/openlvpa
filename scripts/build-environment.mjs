import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { REPOSITORY_NAME, productRoot, segmentsOf, targetDir } from "./absorbed-sources.mjs";
import { CARRIED_CRATES } from "./own-crates.mjs";

const WRAPPER = "lvpa-rustc-wrapper";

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
  ["CARGO_TARGET_DIR", "CargoTargetDir"],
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
 * The values a build of the product runs under, and nothing of this repository: the target directory stands inside the
 * product, and the wrapper is the one the product carries, named by the crate that carries it. The product reads neither
 * this repository nor a take.
 */
function carriedChain() {
  return {
    CARGO_TARGET_DIR: targetDir(),
    [WRAPPER_VARIABLE]: wrapperBinary(),
  };
}

/** The chain a build that lays the wrapper runs under: the same values, without the wrapper it stands building. */
export function chainBuildingWrapper() {
  const { [WRAPPER_VARIABLE]: _building, ...rest } = carriedChain();
  return rest;
}

export function productWrapper() {
  return join(REPOSITORY_NAME, ...segmentsOf(CARRIED_CRATES.lvpa_rustc_wrapper), TARGET_DIRECTORY, WRAPPER_PROFILE, WRAPPER).replace(/\\/g, "/");
}

export function wrapperBinary() {
  return join(targetDir(), WRAPPER_PROFILE, `${WRAPPER}.exe`);
}

/**
 * The card a build of the product reads the wrapper off: stated at the product root, the wrapper stands named relative to
 * the card, which is the one row of it that carries no path of this repository.
 */
export function wrapperCard() {
  const card = join(productRoot(), CARGO_DIRECTORY, CARD);
  mkdirSync(dirname(card), { recursive: true });
  writeFileSync(card, `[build]\nrustc-wrapper = ${JSON.stringify(productWrapper())}\n${PACKAGE_MARKER}\n${PACKAGE_ROW}\n`, "utf8");
  return card;
}
