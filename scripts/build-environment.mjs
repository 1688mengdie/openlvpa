import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { REPOSITORY_ROOT } from "./target-dir.mjs";
import { statedPlace, targetDir } from "./absorbed-sources.mjs";

const WRAPPER = "lvpa-rustc-wrapper";

const CARGO_DIRECTORY = ".cargo";

const CARD = "config.toml";

const DECLARATION = join(REPOSITORY_ROOT, "scripts", "absorbed-sources.json");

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

function carriedChain() {
  return {
    CARGO_TARGET_DIR: targetDir(),
    LVPA_REPO_ROOT: REPOSITORY_ROOT,
    LVPA_MIRROR_ROOT: mirrorDirectory(),
    LVPA_ABSORBED_SOURCES: DECLARATION,
    [WRAPPER_VARIABLE]: wrapperBinary(),
  };
}

/** The chain a build that lays the wrapper runs under: the same values, without the wrapper it stands building. */
export function chainBuildingWrapper() {
  const { [WRAPPER_VARIABLE]: _building, ...rest } = carriedChain();
  return rest;
}

function mirrorDirectory() {
  return statedPlace("成品仓");
}

export function wrapperBinary() {
  return join(targetDir(), WRAPPER_PROFILE, `${WRAPPER}.exe`);
}

export function wrapperCard() {
  const card = join(mirrorDirectory(), CARGO_DIRECTORY, CARD);
  mkdirSync(dirname(card), { recursive: true });
  writeFileSync(card, `[build]\nrustc-wrapper = ${JSON.stringify(wrapperBinary().replace(/\\/g, "/"))}\n`, "utf8");
  return card;
}
