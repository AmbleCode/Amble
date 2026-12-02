// Fail early, with the exact fix, when a desktop build prerequisite is missing.
// Cheap file-system checks only; the full verification stays in before-pack.js.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const foundation = fileURLToPath(new URL("../", import.meta.url));
const repository = path.resolve(foundation, "..");

export function checkDesktopBuildPrerequisites({
  platform = process.platform,
  arch = process.arch,
  exists = existsSync,
  tarPath = () => {
    const probe = spawnSync(platform === "win32" ? "where" : "which", ["tar"], {
      encoding: "utf8",
    });
    return probe.status === 0 ? probe.stdout.split(/\r?\n/).filter(Boolean) : [];
  },
} = {}) {
  const problems = [];
  const tooling = path.join(repository, "scripts/lib/source-map-policy/tooling/node_modules/acorn");
  if (!exists(tooling))
    problems.push(
      "The source-map policy tooling is not installed. Run: npm ci --prefix scripts/lib/source-map-policy/tooling --workspaces=false (from the repository root).",
    );
  if (
    !exists(path.join(foundation, "node_modules/.bin")) ||
    !exists(path.join(foundation, "node_modules/electron-builder"))
  )
    problems.push(
      "Dependencies are not installed. Run: npm ci --ignore-scripts, with app/node_modules/.bin on PATH (see the prerequisites document).",
    );
  const speechTarget = `${platform}-${arch}`;
  const speechAssets = path.join(
    foundation,
    "packages/server/src/server/speech/providers/local/sherpa/native-runtime/assets",
    speechTarget,
  );
  // A target whose payload is not qualified ships none (the runtime denies it), so nothing is staged.
  let speechPending = false;
  try {
    const descriptor = JSON.parse(
      readFileSync(
        path.join(
          foundation,
          "packages/server/src/server/speech/providers/local/sherpa/native-runtime/source.json",
        ),
        "utf8",
      ),
    );
    const record = descriptor.targets?.[speechTarget];
    speechPending = record !== undefined && record.qualification !== "qualified";
  } catch {
    speechPending = false;
  }
  if (!speechPending && !exists(speechAssets))
    problems.push(
      `The pinned speech payload for ${speechTarget} is not staged. Run: node packages/server/scripts/prepare-speech-runtime.mjs --target ${speechTarget} --download (from app/).`,
    );
  if (platform === "win32") {
    const first = tarPath()[0] ?? "";
    if (!first || /[\/]usr[\/]bin[\/]tar(?:\.exe)?$/i.test(first))
      problems.push(
        "tar resolves to Git's tar (or is missing); it fails on C: paths. Put C:WindowsSystem32 ahead of Git's usr\bin on PATH so Windows tar.exe is used.",
      );
  }
  return problems;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const problems = checkDesktopBuildPrerequisites();
  if (problems.length) {
    console.error("DESKTOP_BUILD_PREREQUISITES_MISSING");
    for (const problem of problems) console.error(`- ${problem}`);
    process.exit(1);
  }
}
