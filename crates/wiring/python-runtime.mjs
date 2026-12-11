import { mkdirSync } from "node:fs";
import { REPOSITORY_ROOT, standRun } from "../../scripts/target-dir.mjs";

/** The clauses a requirement row may carry after the name it states: what the closure is read off, never what it pins. */
const CLAUSES = Object.freeze(["===", "==", "~=", "!=", "<=", ">=", "<", ">", ";", "@"]);

/**
 * The closure a `requirements.txt` states: the names of its rows, one each in the order the file states them. A row that
 * pins a version states the name the closure runs on and the pin the file resolved it to, and the name is what is read.
 */
export function closureOf(requirements) {
  const named = [];
  for (const row of requirements.split("\n")) {
    const stated = row.split(" #")[0].trim();
    if (stated === "" || stated.startsWith("#") || stated.startsWith("-")) continue;
    const cuts = CLAUSES.filter((clause) => stated.includes(clause)).map((clause) => stated.indexOf(clause));
    const name = (cuts.length === 0 ? stated : stated.slice(0, Math.min(...cuts))).split("[")[0].trim().toLowerCase();
    if (name !== "" && !named.includes(name)) named.push(name);
  }
  if (named.length === 0) {
    throw new Error("[python-runtime] the requirements file this app carries names no package, and the closure a backend runs on is the one it reads");
  }
  return named;
}

/**
 * The closure staged into the app when the product is made: every name the file states, resolved by the interpreter the
 * package carries and laid at the directory the payload names, so a host with no package index of its own still runs the
 * backend. Nothing is installed while the host runs.
 */
export function stagedClosure({ interpreter, requirements, packages, environment }) {
  const names = closureOf(requirements);
  mkdirSync(packages, { recursive: true });
  standRun(interpreter, [
    "-m", "pip", "install", "--disable-pip-version-check", "--no-input", "--ignore-requires-python", "--target", packages, ...names,
  ], { cwd: REPOSITORY_ROOT, environment });
  return Object.freeze({ names, packages });
}
