import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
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
  writeFileSync(card, `[build]\nrustc-wrapper = ${JSON.stringify(relative(join(targetDir(), WRAPPED_HOME), wrapperBinary()).replace(/\\/g, "/"))}\n`, "utf8");
  return card;
}

export function wrapperEnvironment(environment) {
  return chainEnvironment({ [WRAPPER_ENV]: wrapperBinary() }, productEnvironment(environment));
}

export function productEnvironment(environment) {
  const held = ownEnvironment(environment);
  held[CARGO_HOME] = join(targetDir(), WRAPPED_HOME);
  return chainEnvironment({ CARGO_TARGET_DIR: targetDir() }, held);
}

export function ownEnvironment(environment) {
  const held = { ...environment };
  delete held.RUSTC_WRAPPER;
  delete held[WRAPPER_ENV];
  delete held.CARGO_TARGET_DIR;
  held[CARGO_HOME] = join(targetDir(), OWN_HOME);
  return held;
}
