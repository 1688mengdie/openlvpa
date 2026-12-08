import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { chainEnvironment, targetDir } from "./target-dir.mjs";

const WRAPPER = "lvpa-rustc-wrapper";

const CARGO_HOME = "CARGO_HOME";

const CARGO_DIRECTORY = ".cargo";

const CARD = "config.toml";

const HOME = "cargo-home";

export const WRAPPER_ENV = "LVPA_RUSTC_WRAPPER";

export function wrapperBinary() {
  return join(targetDir(), "debug", `${WRAPPER}.exe`);
}

export function wrapperCard() {
  const card = join(targetDir(), CARGO_DIRECTORY, CARD);
  mkdirSync(dirname(card), { recursive: true });
  writeFileSync(card, `[build]\nrustc-wrapper = ${JSON.stringify(relative(targetDir(), wrapperBinary()).replace(/\\/g, "/"))}\n`, "utf8");
  return card;
}

export function homeCard() {
  const card = join(targetDir(), HOME, CARGO_DIRECTORY, CARD);
  mkdirSync(dirname(card), { recursive: true });
  writeFileSync(card, `[build]\nrustc-wrapper = ${JSON.stringify(relative(join(targetDir(), HOME), wrapperBinary()).replace(/\\/g, "/"))}\n`, "utf8");
  return card;
}

export function wrapperEnvironment(environment) {
  const held = ownEnvironment(environment);
  delete held[CARGO_HOME];
  return chainEnvironment({ [WRAPPER_ENV]: wrapperBinary(), CARGO_TARGET_DIR: targetDir() }, held);
}

export function ownEnvironment(environment) {
  const held = { ...environment };
  delete held.RUSTC_WRAPPER;
  delete held[WRAPPER_ENV];
  delete held.CARGO_TARGET_DIR;
  delete held[CARGO_HOME];
  return held;
}
