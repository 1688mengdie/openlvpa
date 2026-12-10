import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

import { REPO_ROOT } from "./absorbed-sources.mjs";
import { standRun } from "./target-dir.mjs";

const CARD = JSON.parse(readFileSync(join(REPO_ROOT, "resources/python/managed-python.json"), "utf8"));
const EXECUTABLES = ["python.exe", "python3.exe", "python3", "python"];
const BUILD_ROOT = join(REPO_ROOT, "target/managed-python");

export function managedPythonCard() {
  return CARD;
}

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

export function managedPythonResource(triple) {
  const asset = CARD.assets[triple];
  if (asset === undefined) {
    throw new Error(`the release ${CARD.release} states no python asset for ${triple}: ${Object.keys(CARD.assets).join(", ")}`);
  }
  const unpacked = join(BUILD_ROOT, asset.name);
  const tree = join(unpacked, "python");
  if (EXECUTABLES.some((name) => existsSync(join(tree, "bin", name)))) return [tree, `resources/python/${CARD.version}`, true];
  const archive = join(BUILD_ROOT, asset.name);
  mkdirSync(BUILD_ROOT, { recursive: true });
  rmSync(tree, { recursive: true, force: true });
  if (!existsSync(archive) || sha256(archive) !== asset.sha256) {
    standRun("gh", ["release", "download", CARD.release, "--repo", CARD.source, "--pattern", asset.name, "--dir", BUILD_ROOT, "--clobber"]);
  }
  if (sha256(archive) !== asset.sha256) {
    throw new Error(`${archive} does not match the digest the card states for ${triple}`);
  }
  mkdirSync(unpacked, { recursive: true });
  standRun("tar", ["-xf", archive, "-C", unpacked]);
  for (const name of EXECUTABLES) {
    const executable = join(tree, "bin", name);
    if (existsSync(executable)) chmodSync(executable, 0o755);
  }
  return [tree, `resources/python/${CARD.version}`, true];
}
