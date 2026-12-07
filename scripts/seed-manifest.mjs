#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT, absorbedProjects, joinsWorkspace, mirrorRoot, mirrorWorkspaceRoot, treeMember } from './absorbed-sources.mjs';
import { OWN_CRATES } from './own-crates.mjs';
import { readStringArray } from './toml-lines.mjs';

const HOST_ROOT_FILES = ['rust-toolchain.toml', '.npmrc'];

const CARGO_CARD = '.cargo/config.toml';

const TREE_CARD = 'Cargo.toml';

/// Every path the seed lays at the mirror root, as the places they stand at below it: each crate of this repository with every
/// file it carries, each member directory of every tree with every file it carries, and the three cards the mirror root itself
/// carries. A member directory holds a card of its own, and a member naming a directory that holds none is no directory this
/// manifest reads.
export function seedManifest() {
  const start = mirrorWorkspaceRoot();
  const held = new Set([...HOST_ROOT_FILES, CARGO_CARD]);
  for (const crate of OWN_CRATES) for (const file of filesUnder(crate)) held.add(file);
  for (const project of absorbedProjects()) {
    for (const member of treeMembers(project)) for (const file of filesUnder(`${project.id}/${member}`)) held.add(file);
  }
  return [...held].every((path) => existsSync(join(start, ...path.split('/'))));
}

function treeMembers(project) {
  if (!joinsWorkspace(project)) return [];
  const card = join(mirrorRoot(project), TREE_CARD);
  const members = readStringArray(readFileSync(card, 'utf8'), 'members', card)
    .map((member) => treeMember(member))
    .filter((member) => member !== '');
  return members.length === 0 ? [''] : members;
}

/// The files one directory carries below the repository root, each read off version control so a file the working tree holds
/// and this repository does not carry is no file of the seed.
function filesUnder(directory) {
  const listed = spawnSync('git', ['ls-files', '-z', '--', directory], { cwd: REPO_ROOT, encoding: 'buffer', maxBuffer: 512 * 1024 * 1024 });
  return String(listed.stdout ?? '')
    .split('\u0000')
    .filter((path) => path !== '');
}
