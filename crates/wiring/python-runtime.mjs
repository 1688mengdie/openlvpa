import { existsSync } from "node:fs";

/**
 * The python a package carries, read off the declaration that names it. It stands nowhere on a machine of the user's:
 * the closure and the backend a MiniApp runs on it both run on this one.
 */
export function snapshotPython(snapshot) {
  if (typeof snapshot !== "string" || snapshot === "" || !existsSync(snapshot)) {
    throw new Error(
      `${snapshot} stands nowhere, and the python a MiniApp backend runs on is the one this package carries rather than one the user's machine happens to hold`,
    );
  }
  return snapshot;
}
