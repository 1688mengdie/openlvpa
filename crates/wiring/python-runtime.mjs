import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { REPOSITORY_ROOT, bench, onPath, standRun } from "../../scripts/target-dir.mjs";

/// The interpreter this package carries: the standalone build the release states for the target below, read off the
/// release's own checksum list rather than off anything this repository would have to state again. A tag or a target
/// moves with the release, so both are stated here and no digest of any asset is.
const DISTRIBUTION = "https://github.com/astral-sh/python-build-standalone/releases/download";

const TAG = "latest";

const TARGETS = new Map([
  ["win32-x64", { target: "x86_64-pc-windows-msvc", starts: ["python.exe"] }],
  ["win32-arm64", { target: "aarch64-pc-windows-msvc", starts: ["python.exe"] }],
  ["linux-x64", { target: "x86_64-unknown-linux-gnu", starts: ["bin", "python3"] }],
  ["linux-arm64", { target: "aarch64-unknown-linux-gnu", starts: ["bin", "python3"] }],
  ["darwin-x64", { target: "x86_64-apple-darwin", starts: ["bin", "python3"] }],
  ["darwin-arm64", { target: "aarch64-apple-darwin", starts: ["bin", "python3"] }],
]);

const SUMS = "SHA256SUMS";

/** The minor a backend states it runs on, read off the file that states the closure it installs. */
export function pythonMinor(requirements) {
  const wanted = requirements.split("\n").map((row) => /^python_version\s*>=\s*"(\d+)\.(\d+)"/u.exec(row.trim())).find((row) => row !== null);
  if (wanted === undefined) {
    throw new Error('[python-runtime] the closure a backend states names no `python_version >= "x.y"`, and the interpreter this package carries is built at the one minor its closures run on');
  }
  return Number(wanted[2]);
}

/** The interpreter a package carries, laid under `root` and read back at the file that starts it. */
export function carriedPython({ root, minor, environment }) {
  const target = TARGETS.get(`${process.platform}-${process.arch}`);
  if (target === undefined) {
    throw new Error(`[python-runtime] ${process.platform}-${process.arch} stands at no target the standalone builds are laid for, and the interpreter a package carries is built for the host it runs on`);
  }
  const tag = releaseTag(environment);
  const named = new RegExp(`^cpython-${minor}\\.\\d+\\+\\d+-${target.target}-install_only\\.tar\\.gz$`, "u");
  const held = fetch(`${DISTRIBUTION}/${tag}/${SUMS}`, environment)
    .toString("utf8")
    .split("\n")
    .map((row) => /^([0-9a-f]{64})\s+(\S+)$/u.exec(row.trim()))
    .filter((row) => row !== null && named.test(row[2]));
  if (held.length !== 1) {
    throw new Error(`[python-runtime] ${DISTRIBUTION}/${tag}/${SUMS} states ${held.length} archive(s) for cpython ${minor}.x on ${target.target}, and the interpreter a package carries is the one of them`);
  }
  const start = join(root, ...target.starts);
  if (!existsSync(start)) lay(root, tag, held[0][2], held[0][1], environment);
  if (!existsSync(start)) {
    throw new Error(`${start} stands nowhere once cpython ${minor} is laid at ${root}, and the interpreter a backend runs on is the one this package carries`);
  }
  return start;
}

function releaseTag(environment) {
  if (TAG !== "latest") return TAG;
  const held = JSON.parse(fetch("https://api.github.com/repos/astral-sh/python-build-standalone/releases/latest", environment).toString("utf8"));
  if (typeof held?.tag_name !== "string" || held.tag_name === "") {
    throw new Error("[python-runtime] the standalone builds state no latest release, and the interpreter a package carries is taken from one release of them");
  }
  return held.tag_name;
}

/// One release of the standalone builds, unpacked under `root`: the archive is checked against the digest the release
/// states, and nothing of it reaches the interpreter this chain runs on.
function lay(root, tag, name, digest, environment) {
  const holding = mkdtempSync(join(bench("python"), "archive-"));
  const archive = join(holding, name);
  try {
    writeFileSync(archive, fetch(`${DISTRIBUTION}/${tag}/${name}`, environment));
    const held = createHash("sha256").update(readFileSync(archive)).digest("hex");
    if (held !== digest) {
      throw new Error(`[python-runtime] ${name} reads ${held} and the release states ${digest}, so this chain unpacks none of it`);
    }
    mkdirSync(root, { recursive: true });
    standRun(onPath("tar", environment), ["-xzf", archive, "-C", root, "--strip-components=1"], { cwd: root, environment });
  } finally {
    rmSync(holding, { recursive: true, force: true });
  }
}

function fetch(address, environment) {
  const curl = onPath("curl", environment);
  if (existsSync(curl)) {
    const held = standRun(curl, ["-fsSL", address], { cwd: REPOSITORY_ROOT, environment, encoding: "buffer" }).read;
    return Buffer.isBuffer(held) ? held : Buffer.from(String(held));
  }
  throw new Error(`[python-runtime] ${address} stands unfetched: the host this chain reads lays curl nowhere, so the interpreter a package carries stands nowhere either`);
}
