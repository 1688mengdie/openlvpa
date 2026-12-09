import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { REPOSITORY_ROOT, chainEnvironment, targetDir } from "./target-dir.mjs";
import { mirrorDirectory } from "./absorbed-sources.mjs";

const WRAPPER = "lvpa-rustc-wrapper";

const CARGO_DIRECTORY = ".cargo";

const CARD = "config.toml";

const CONTROLLED = Object.freeze(["CARGO_TARGET_DIR", "RUSTC_WRAPPER"]);

const DECLARATION = join(REPOSITORY_ROOT, "scripts", "absorbed-sources.json");

export function ownEnvironment(environment) {
  const held = { ...environment };
  for (const name of CONTROLLED) delete held[name];
  const wrapper = wrapperBinary();
  const carried = {
    CARGO_TARGET_DIR: targetDir(),
    LVPA_REPO_ROOT: REPOSITORY_ROOT,
    LVPA_MIRROR_ROOT: mirrorDirectory(),
    LVPA_ABSORBED_SOURCES: DECLARATION,
    ...(existsSync(wrapper) ? { RUSTC_WRAPPER: wrapper } : {}),
  };
  return chainEnvironment(carried, held);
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
