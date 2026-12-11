import { cpSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const MINIAPPS = "miniapps";
const RUNTIMES = "runtimes";
const COMPONENT = "python";
const CURRENT = "current";

/**
 * The carried root of one package: what the host reads back once it stands beside the executable, laid under the one
 * root `packaged_resource_root` names. The app lands at `miniapps/<app id>`, the place `PathManager::miniapps_dir`
 * opens, and the interpreter below `runtimes/python/current`, the component root `ManagedRuntimeResolver` reads. A
 * landing that never came to stand throws rather than shipping a package that answers by nothing.
 */
export function carriedResources({ resourceRoot, python, landing }) {
  for (const [from] of [[landing], [python]]) {
    if (!existsSync(from)) {
      throw new Error(`${from} stands nowhere, and the 合成 step is the one writer of the resources a package carries`);
    }
  }
  const app = join(resourceRoot, MINIAPPS);
  mkdirSync(app, { recursive: true });
  cpSync(landing, join(app, landing.split(/[\\/]/).pop()), { recursive: true, dereference: true });
  const component = join(resourceRoot, RUNTIMES, COMPONENT);
  mkdirSync(component, { recursive: true });
  cpSync(python, join(component, CURRENT), { recursive: true, dereference: true });
}
