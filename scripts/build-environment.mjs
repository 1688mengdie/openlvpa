import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { chainEnvironment, targetDir } from "./target-dir.mjs";

const CARGO_HOME = "CARGO_HOME";

const WRAPPER = "lvpa-rustc-wrapper";

const CARGO_DIRECTORY = ".cargo";

const CARD = "config.toml";

const WRAPPED_HOME = "cargo-wrapped";

export const LVPA_RUSTC_WRAPPER = "LVPA_RUSTC_WRAPPER";

export function ownEnvironment(environment) {
  const held = { ...environment };
  delete held.RUSTC_WRAPPER;
  delete held[LVPA_RUSTC_WRAPPER];
  delete held.CARGO_TARGET_DIR;
  delete held[CARGO_HOME];
  return chainEnvironment({ CARGO_TARGET_DIR: targetDir() }, held);
}

export function wrapperBinary() {
  return join(targetDir(), "debug", `${WRAPPER}.exe`);
}

export function wrapperEnvironment(environment) {
  return chainEnvironment(
    { [LVPA_RUSTC_WRAPPER]: wrapperBinary(), CARGO_TARGET_DIR: targetDir() },
    productEnvironment(environment),
  );
}

export function productEnvironment(environment) {
  return chainEnvironment({ [CARGO_HOME]: join(targetDir(), WRAPPED_HOME) }, ownEnvironment(environment));
}

export function wrapperCard() {
  return laid(join(targetDir(), CARGO_DIRECTORY, CARD));
}

export function homeCard() {
  return laid(join(targetDir(), WRAPPED_HOME, CARGO_DIRECTORY, CARD));
}

function laid(card) {
  mkdirSync(dirname(card), { recursive: true });
  writeFileSync(card, `[build]\nrustc-wrapper = ${JSON.stringify(wrapperBinary().replace(/\\/g, "/"))}\n`, "utf8");
  return card;
}
