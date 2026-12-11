import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import { MINIAPPS_DIR } from "./desktop-nsh-package-common.mjs";

/**
 * `[source, destination, carried]` for `backendResources`: the directory the `合成` step laid the payload at and the name
 * the host releases that tree below. The writer is one and the reader is one: a package carries the name the release
 * reads, and a landing that never came to stand throws here rather than shipping a package that answers by nothing.
 */
export function miniappsResource({ resourceRoot, landing }) {
  const into = join(resourceRoot, MINIAPPS_DIR);
  rmSync(into, { recursive: true, force: true });
  if (!existsSync(landing)) {
    throw new Error(`${landing} stands nowhere, and the 合成 step is the one writer of the payload a package carries`);
  }
  mkdirSync(into, { recursive: true });
  cpSync(landing, into, { recursive: true, dereference: true });
  return [into, MINIAPPS_DIR, true];
}