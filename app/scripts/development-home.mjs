import { existsSync } from "node:fs";
import path from "node:path";

// Reuse existing development storage in place while new homes use Amble names.
export function developmentHomeDir(projectRoot, { test = false, secondary = false } = {}) {
  const devRoot = path.join(projectRoot, ".dev");
  let suffix = "";
  if (secondary) suffix = "-2";
  else if (test) suffix = "-test";
  const canonical = path.join(devRoot, `amble-home${suffix}`);
  const legacy = path.join(devRoot, `paseo-home${suffix}`);
  return existsSync(canonical) || !existsSync(legacy) ? canonical : legacy;
}
