import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

import { MANAGED_PYTHON_DIR, MANAGED_PYTHON_VERSION, packageTargetTriple, root, run } from "./desktop-nsh-package-common.mjs";

// The release and the digests a package lays are stated by `resources/python/managed-python.json`; the version tree
// below the resource root is the one `MANAGED_PYTHON_VERSION` names, and no second copy of it stands here.
let card = null;

function managedPythonCard() {
  card ??= JSON.parse(readFileSync(join(root, "resources/python/managed-python.json"), "utf8"));
  return card;
}

const EXECUTABLES = ["python.exe", "python3.exe", "python3", "python"];

function managedPythonDestination() {
  return `resources/${MANAGED_PYTHON_DIR}/${MANAGED_PYTHON_VERSION}`;
}

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

/**
 * The python a package carries, as `[tree, destination, carried]` for `backendResources`: the interpreter a MiniApp
 * backend runs on, unpacked once from the asset the card states for the triple this package is built for, below the
 * resource root the backend releases it out of. A triple the card states no asset for throws, and the digest is
 * checked against the one the asset states.
 */
export function managedPythonResource(target) {
  const card = managedPythonCard();
  const buildRoot = join(root, "target/managed-python");
  const triple = packageTargetTriple(target);
  const asset = card.assets[triple];
  if (asset === undefined) {
    throw new Error(`the release states no python asset for ${triple}, and a package carries the interpreter it ships: ${Object.keys(card.assets).join(", ")}`);
  }
  const unpacked = join(buildRoot, asset.name);
  const tree = join(unpacked, "python");
  if (EXECUTABLES.some(name => existsSync(join(tree, "bin", name)))) return [tree, managedPythonDestination(), true];
  const archive = join(buildRoot, asset.name);
  mkdirSync(buildRoot, { recursive: true });
  rmSync(tree, { recursive: true, force: true });
  if (!existsSync(archive) || sha256(archive) !== asset.sha256) {
    run("gh", ["release", "download", card.release, "--repo", card.source, "--pattern", asset.name, "--dir", buildRoot, "--clobber"]);
  }
  if (sha256(archive) !== asset.sha256) {
    throw new Error(`the python asset does not match the digest the card states: ${archive}`);
  }
  mkdirSync(unpacked, { recursive: true });
  run("tar", ["-xf", archive, "-C", unpacked]);
  for (const name of EXECUTABLES) {
    const executable = join(tree, "bin", name);
    if (existsSync(executable)) chmodSync(executable, 0o755);
  }
  return [tree, managedPythonDestination(), true];
}