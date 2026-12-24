import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import publicConfig from "../packages/desktop/scripts/build-account-public-config.cjs";

const foundation = fileURLToPath(new URL("../", import.meta.url));
const app = resolve(foundation, "packages/app");
const require = createRequire(new URL("../package.json", import.meta.url));

export async function desktopExportEnvironment({
  environment = process.env,
  dotenv = resolve(foundation, "../.env"),
} = {}) {
  // Reuse the host's validated public pair; never copy private dotenv values.
  const inputs = await publicConfig.publicDevelopmentEnvironment(dotenv, environment);
  const config = publicConfig.publicAccountConfig(inputs);
  if (!config && environment.AMBLE_REQUIRE_ACCOUNT_CONFIG === "1")
    throw new Error("DESKTOP_PUBLIC_CONFIG_REQUIRED");
  return {
    ...environment,
    AMBLE_WEB_PLATFORM: "electron",
    EXPO_NO_DOTENV: "1",
    ...(config
      ? {
          SUPABASE_URL: config.url,
          SUPABASE_PUBLISHABLE_KEY: config.publishableKey,
          EXPO_PUBLIC_SUPABASE_URL: config.url,
          EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: config.publishableKey,
        }
      : {}),
  };
}

export async function exportDesktop({ args = [], run = spawnSync, ...options } = {}) {
  const env = await desktopExportEnvironment(options);
  const workerLimit = env.AMBLE_DESKTOP_EXPORT_MAX_WORKERS;
  const explicitWorkers = args.some(
    (argument) => argument === "--max-workers" || argument.startsWith("--max-workers="),
  );
  if (
    !explicitWorkers &&
    workerLimit !== undefined &&
    (!/^[1-9]\d*$/.test(workerLimit) || !Number.isSafeInteger(Number(workerLimit)))
  )
    throw new Error("DESKTOP_EXPORT_WORKERS_INVALID");
  const exportArgs =
    !explicitWorkers && workerLimit !== undefined ? ["--max-workers", workerLimit, ...args] : args;
  const cli = resolve(dirname(require.resolve("expo/package.json")), "bin/cli");
  // Clear Metro's cached environment substitution when public build inputs change.
  const result = run(
    process.execPath,
    [cli, "export", "--platform", "web", "--clear", ...exportArgs],
    {
      cwd: app,
      env,
      stdio: "inherit",
      windowsHide: true,
    },
  );
  if (result.error || result.signal) throw new Error("DESKTOP_RENDERER_EXPORT_FAILED");
  return result.status ?? 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  exportDesktop({ args: process.argv.slice(2) })
    .then((status) => {
      process.exitCode = status;
      return status;
    })
    .catch(() => {
      console.error(
        "DESKTOP_RENDERER_EXPORT_FAILED: Check the public service configuration and build prerequisites.",
      );
      process.exitCode = 1;
    });
}
