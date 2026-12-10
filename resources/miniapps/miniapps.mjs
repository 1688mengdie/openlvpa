import { cpSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";

import { root } from "./desktop-nsh-package-common.mjs";

export const MINIAPPS_DIR = "miniapps";

export function miniappsResource({ resourceRoot }) {
  const into = join(resourceRoot, MINIAPPS_DIR);
  rmSync(into, { recursive: true, force: true });
  const landing = join(root, "target", "mirror", "openalgo", MINIAPPS_DIR);
  if (existsSync(landing)) {
    mkdirSync(into, { recursive: true });
    cpSync(landing, into, { recursive: true, dereference: true });
  }
  return [into, MINIAPPS_DIR, true];
}
