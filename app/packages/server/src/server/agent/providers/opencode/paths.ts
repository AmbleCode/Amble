// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import path from "node:path";

import { resolveAmbleHome } from "../../../amble-home-compat.js";

const OPENCODE_HOME_DIRNAME = "opencode-home";

export function resolveOpenCodeHomeDir(env: NodeJS.ProcessEnv = process.env): string {
  return path.join(resolveAmbleHome(env), OPENCODE_HOME_DIRNAME);
}
