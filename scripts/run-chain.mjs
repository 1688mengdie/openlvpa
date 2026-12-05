#!/usr/bin/env node
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT } from './absorbed-sources.mjs';
import { buildWrapper, wrapperBinary } from './install-rustc-wrapper.mjs';
import { runStep } from './sync-upstream.mjs';

export { REPO_ROOT };

/// 次序的唯一正文是 `crates/wiring/shape/src/step.rs` 的 `Entrance::path`。
/// 本文件不写第二份次序：两入口各自的格由那处派生，此处只按名派工。
const CHAIN = ['wrapper', 'take', 'absorb', 'merge', 'patches', 'install', 'lock'];

const ENTRANCES = new Map([
  ['dev', [...CHAIN, 'frontend', 'dev']],
  ['build', [...CHAIN, 'frontend', 'start']],
]);

function wrapper() {
  buildWrapper();
  process.stdout.write(`[run-chain] wrapper: ${wrapperBinary()} is in place\n`);
}

const RECIPES = new Map([
  ['wrapper', wrapper],
  ['take', () => runStep('take')],
  ['absorb', () => runStep('absorb')],
  ['merge', () => runStep('merge')],
  ['patches', () => runStep('patches')],
]);

/// 尚未按 2.0 基线写出的格。每一格在此点名，链跑到此停下并说出缺的是什么，
/// 不以读不到的文件抛 import 错。写出一格即从此表删去，不在别处留别名。
const UNWRITTEN = new Map([
  ['install', '按 2.0 基线的依赖安装面未写出：前置是 merge 已据 2.0 的树写出仓根 members 与依赖表。'],
  ['lock', '按 2.0 基线的锁面未写出：仓根 Cargo.lock 与 pnpm-lock.yaml 由 merge 重生成后在此定稿。'],
  ['frontend', '按 2.0 基线的前端构建面未写出：前端根为 src/nsh-ui 与 src/apps/desktop-nsh，见 scripts/absorbed-sources.json。'],
  ['dev', '按 2.0 基线的开发入口未写出：2.0 的原生外壳走 scripts/desktop-nsh-dev.mjs，Tauri 已退役。'],
  ['start', '按 2.0 基线的出包入口未写出：2.0 的原生外壳走 scripts/desktop-nsh-package.mjs，Tauri 已退役。'],
]);

export async function runChain(entranceName) {
  const wanted = ENTRANCES.get(entranceName) ?? [entranceName];
  for (const name of wanted) {
    if (UNWRITTEN.has(name)) {
      throw new Error(`[run-chain] ${name}: ${UNWRITTEN.get(name)}`);
    }
    const recipe = RECIPES.get(name);
    if (recipe === undefined) {
      throw new Error(`[run-chain] ${name} is in the order and has no recipe`);
    }
    await recipe();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const requested = process.argv.slice(2);
  if (requested[0] === 'order') {
    process.stdout.write(`${(ENTRANCES.get(requested[1] ?? 'dev') ?? []).join('\n')}\n`);
  } else {
    runChain(requested[requested[0] === 'step' ? 1 : 0]);
  }
}
