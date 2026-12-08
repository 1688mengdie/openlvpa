import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { chainEnvironment, targetDir } from "./target-dir.mjs";

const WRAPPER = "lvpa-rustc-wrapper";

const CARGO_DIRECTORY = ".cargo";

const CARD = "config.toml";

const CONTROLLED = Object.freeze(["CARGO_TARGET_DIR", "RUSTC_WRAPPER"]);

export function ownEnvironment(environment) {
  const held = { ...environment };
  for (const name of CONTROLLED) delete held[name];
  const wrapper = wrapperBinary();
  return chainEnvironment({ CARGO_TARGET_DIR: targetDir(), ...(existsSync(wrapper) ? { RUSTC_WRAPPER: wrapper } : {}) }, held);
}

export function wrapperBinary() {
  return join(targetDir(), "debug", `${WRAPPER}.exe`);
}

export function wrapperCard() {
  const card = join(targetDir(), CARGO_DIRECTORY, CARD);
  mkdirSync(dirname(card), { recursive: true });
  writeFileSync(card, `[build]\nrustc-wrapper = ${JSON.stringify(wrapperBinary().replace(/\\/g, "/"))}\n`, "utf8");
  return card;
}
