const { cpSync, mkdirSync, readFileSync, readdirSync, rmSync } = require("node:fs");
const path = require("node:path");

const providerSource = path.join(
  __dirname,
  "../../server/src/features/providers/provider-install/assets",
);
const providerLegacySource = path.join(
  __dirname,
  "../src/features/providers/provider-install/assets",
);
const providerTarget = path.join(__dirname, "../dist/features/providers/provider-install/assets");
rmSync(providerTarget, { recursive: true, force: true });
mkdirSync(providerTarget, { recursive: true });
for (const name of readdirSync(providerSource)) {
  if (!/^(codex|claude|opencode|opencode-v1|copilot|pi|omp)\.json$/.test(name))
    throw new Error("Unexpected provider build asset");
  if (
    !readFileSync(path.join(providerSource, name)).equals(
      readFileSync(path.join(providerLegacySource, name)),
    )
  )
    throw new Error(`Desktop provider lock mirror differs from daemon source: ${name}`);
  cpSync(path.join(providerSource, name), path.join(providerTarget, name));
}

const askSource = path.join(__dirname, "../src/features/screen-ask/ui");
const askTarget = path.join(__dirname, "../dist/features/screen-ask/ui");
rmSync(askTarget, { recursive: true, force: true });
cpSync(askSource, askTarget, { recursive: true });
