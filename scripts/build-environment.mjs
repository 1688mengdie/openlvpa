import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { chainEnvironment, targetDir } from "./target-dir.mjs";

const WRAPPER = "lvpa-rustc-wrapper";

const CARGO_HOME = "CARGO_HOME";

const CARGO_DIRECTORY = ".cargo";

const CARD = "config.toml";

const OWN_HOME = "cargo-home";

const WRAPPED_HOME = "cargo-wrapped";

export const WRAPPER_ENV = "LVPA_RUSTC_WRAPPER";

export function wrapperBinary() {
  return join(targetDir(), "debug", `${WRAPPER}.exe`);
}

export function wrapperCard() {
  const card = join(targetDir(), CARGO_DIRECTORY, CARD);
  mkdirSync(dirname(card), { recursive: true });
  writeFileSync(card, `[build]\nrustc-wrapper = ${JSON.stringify(wrapperBinary().replace(/\\/g, "/"))}\n`, "utf8");
  return card;
}

export function homeCard() {
  const card = join(targetDir(), WRAPPED_HOME, CARGO_DIRECTORY, CARD);
  mkdirSync(dirname(card), { recursive: true });
  writeFileSync(card, `[build]\nrustc-wrapper = ${JSON.stringify(wrapperBinary().replace(/\\/g, "/"))}\n`, "utf8");
  return card;
}

export function wrapperEnvironment(environment) {
  return chainEnvironment({ [WRAPPER_ENV]: wrapperBinary(), CARGO_TARGET_DIR: targetDir() }, productEnvironment(environment));
}

export function productEnvironment(environment) {
  return chainEnvironment({ [CARGO_HOME]: join(targetDir(), WRAPPED_HOME), CARGO_TARGET_DIR: targetDir() }, ownEnvironment(environment));
}

export function ownEnvironment(environment) {
  const held = { ...environment };
  delete held.RUSTC_WRAPPER;
  delete held[WRAPPER_ENV];
  delete held.CARGO_TARGET_DIR;
  const home = inheritedHome();
  if (home !== undefined) held[CARGO_HOME] = home;
  return held;
}

function inheritedHome() {
  const stated = process.env[CARGO_HOME];
  if (stated !== undefined && stated !== "") return stated;
  const profile = process.env.USERPROFILE ?? process.env.HOME ?? "";
  return profile === "" ? undefined : join(profile, CARGO_DIRECTORY);
}
