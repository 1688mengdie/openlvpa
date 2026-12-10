#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { targetDir } from './target-dir.mjs';
import {
  TREE_PACKAGE_MANIFEST,
  TREE_WORKSPACE_CARD,
  absorbedProjects,
  frontendMember,
  frontendRoots,
  mechanism,
  memberLanding,
  mirrorCardOf,
  mirrorRoot,
  payloadFrontendRoot,
  rootCardSettings,
  workspaceMembers,
} from './absorbed-sources.mjs';
import { payloadDeclaration, payloadProject } from './miniapp-entry.mjs';
import { readJsonText } from './toml-lines.mjs';

const SENTINEL = '# [upstream-sync]';
const REGION_KEY = 'absorbed frontend packages';
const SETTINGS_KEY = 'absorbed frontend settings';
const TREE_WORKSPACE_ONLY = new Set(['shamefullyHoist']);

export function hostWorkspace() {
  return join(targetDir(), TREE_WORKSPACE_CARD);
}

export function writeFrontendText(card, text) {
  const written = !existsSync(card) || readFileSync(card, 'utf8') !== text;
  writeFileSync(card, text, 'utf8');
  return written;
}

function readManifest(text, where) {
  try {
    return readJsonText(text, where);
  } catch (error) {
    throw new Error(
      `[sync-absorbed-frontend] ${where} is not readable as JSON (${error.message}), so the closure cannot tell which ` +
        'packages that tree names',
    );
  }
}

function miniappRoot(project) {
  return payloadFrontendRoot(project) === null ? memberLanding(project, '') : payloadLandingOf(project);
}

function segment(key = REGION_KEY) {
  return {
    begin: `${SENTINEL} ${key} (generated; do not edit by hand)`,
    end: `${SENTINEL} ${key} end`,
  };
}

function renderRegion(lines, key, rows, anchorPattern) {
  const { begin, end } = segment(key);
  const body = [begin, ...rows, end];
  const kept = [];
  let inside = false;
  for (const line of lines) {
    const bare = line.replace(/\r$/, '');
    if (bare === begin) {
      inside = true;
      continue;
    }
    if (bare === end) {
      inside = false;
      continue;
    }
    if (!inside) kept.push(bare);
  }
  const anchor = kept.findIndex((line) => anchorPattern.test(line));
  if (anchor === -1) return kept.concat(['packages:'], body);
  const head = kept.slice(0, anchor + 1);
  if (/^packages:\s*\[\s*\]\s*$/.test(head[anchor])) head[anchor] = 'packages:';
  return head.concat(body, kept.slice(anchor + 1));
}

function render(paths) {
  const lines = renderRegion([], REGION_KEY, paths.map((path) => `  - ${JSON.stringify(path)}`), /^packages:/);
  return lines.join('\n');
}

function renderSettings(settings) {
  const { begin, end } = segment(SETTINGS_KEY);
  const stated = new Set(settings.map(([key]) => key));
  const own = rootCardSettings().filter(([key]) => !stated.has(key));
  const rows = [];
  for (const [key, value, body, notes] of settings.concat(own.map(([key, value]) => [key, value, [], []]))) {
    rows.push(...notes, value === '' ? `${key}:` : `${key}: ${value}`, ...body);
  }
  return [begin, ...rows, end].join('\n');
}

function rootHoistPattern(project) {
  if (project === undefined) return ['publicHoistPattern', '[]', [], []];
  const stated = mirrorCardOf(project, TREE_PACKAGE_MANIFEST);
  const card = readManifest(stated, `${project.id}/${TREE_PACKAGE_MANIFEST}`);
  const names = [...new Set(['dependencies', 'devDependencies'].flatMap((field) => Object.keys(card[field] ?? {})))].sort();
  return ['publicHoistPattern', JSON.stringify(names), [], []];
}

function workspaceSettings(text) {
  const lines = text.split('\n').map((line) => line.replace(/\r$/, ''));
  const settings = [];
  for (let at = 0; at < lines.length; at += 1) {
    const named = /^([A-Za-z][A-Za-z0-9]*):(?:\s+(.*))?$/.exec(lines[at]);
    if (named === null || named[1] === 'packages' || TREE_WORKSPACE_ONLY.has(named[1])) continue;
    const notes = [];
    for (let above = at - 1; above >= 0 && /^\s*#/.test(lines[above]); above -= 1) notes.unshift(lines[above]);
    const value = [];
    for (let below = at + 1; below < lines.length && (lines[below].trim() === '' || /^\s/.test(lines[below])); below += 1) {
      value.push(lines[below]);
    }
    at += value.length;
    const body = trimmed(value);
    settings.push([named[1], named[2] ?? '', body, notes]);
  }
  return settings;
}

function trimmed(rows) {
  const held = [...rows];
  while (held.length > 0 && held[held.length - 1].trim() === '') held.pop();
  return held;
}

export function frontendMembers() {
  const projects = absorbedProjects();
  const carrier = payloadProject(projects, payloadDeclaration());
  const landing = { id: carrier.id, root: miniappRoot(carrier) };
  const collected = [];
  const settings = [];
  let carried = 0;
  let carrying = null;
  for (const project of projects) {
    if (mechanism(project) !== 'cargo-workspace') continue;
    carrying ??= project;
    settings.push(...workspaceSettings(mirrorCardOf(project, TREE_WORKSPACE_CARD)));
    const paths = workspaceMembers(mirrorRoot(project)) ?? [];
    if (paths.length === 0) continue;
    carried += 1;
    collected.push(...paths.map(frontendMember));
  }
  settings.push(rootHoistPattern(carrying));
  const unique = [...new Set(collected)].sort();
  const adopted = [...new Set([landing.root, ...frontendRoots(carrier).map((root) => memberLanding(carrier, root))])];
  const outside = adopted.filter((path) => unique.includes(path));
  if (outside.length > 0) {
    throw new Error(
      `[sync-absorbed-frontend] ${outside.join(', ')} is reached from a frontend root of ${landing.id} and is also a root the ` +
        'one frontend closure carries, and one root is resolved by one set of packages',
    );
  }
  const nextText = [render(unique), renderSettings(settings)].join('\n\n');
  return { nextText, unique, carrier, carried };
}

export function frontendEntries() {
  const { nextText, unique } = frontendMembers();
  if (unique.length === 0) {
    throw new Error(
      `[sync-absorbed-frontend] no member of any workspace card at the take stands in ${hostWorkspace()}, and a card stating no ` +
        'member is no closure the install resolves',
    );
  }
  return { nextText, packages: unique.length };
}
