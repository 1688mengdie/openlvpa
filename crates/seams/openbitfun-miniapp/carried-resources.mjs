import { cpSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const MINIAPPS = "miniapps";
const RUNTIMES = "runtimes";
const COMPONENT = "python";
const CURRENT = "current";

/**
 * The carried root of one package: what the host reads back once it stands beside the executable. No value of the
 * product stands here — the host names the root from its own compile-time identity and `release_carried` lays it below
 * the user root, so this chain writes only the path from `resources/` down. The app lands at `miniapps/<app id>`, where
 * `PathManager::miniapps_dir` opens one, and the interpreter below `runtimes/python/current`, where
 * `ManagedRuntimeResolver` reads a component. A landing that never came to stand throws rather than shipping a package
 * that answers by nothing.
 */
export function carriedResources({ resourceRoot, python, landing }) {
  for (const from of [landing, python.root]) {
    if (!existsSync(from)) {
      throw new Error(`${from} stands nowhere, and the 合成 step is the one writer of the resources a package carries`);
    }
  }
  const app = join(resourceRoot, MINIAPPS);
  mkdirSync(app, { recursive: true });
  cpSync(landing, join(app, landing.split(/[\\/]/).pop()), { recursive: true, dereference: true });
  const component = join(resourceRoot, RUNTIMES, COMPONENT);
  mkdirSync(component, { recursive: true });
  cpSync(python.root, join(component, CURRENT), { recursive: true, dereference: true });
}
