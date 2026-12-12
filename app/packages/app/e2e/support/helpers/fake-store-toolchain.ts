import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * Deterministic, local stand-ins for the store/publish CLIs the daemon probes.
 *
 * `planStoreSubmission` runs `fastlane --version` and `java -version`; the web provider
 * inspection checks CLI versions and Vercel's signed-in account. The release actions run the same binaries with
 * other arguments, so each stub records a marker file only for non-probe invocations. That
 * lets a test prove the command owner was never invoked during setup/review.
 *
 * This is fixture dependency injection: the daemon executes the same probes it always does,
 * and nothing here reads a credential or contacts a network.
 */
export interface FakeStoreToolchain {
  binDir: string;
  markerDir: string;
  androidHome: string;
  /** Value for the daemon `PATH`: the stub bin dir first, then the inherited PATH. */
  pathValue: string;
  /** Marker files written by a real (non-probe) CLI invocation, e.g. `vercel-action`. */
  actionMarkers(): string[];
  reset(): void;
  dispose(): void;
}

/** POSIX single-quote a value for embedding in a shell script. */
function shQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function createFakeStoreToolchain(): FakeStoreToolchain {
  const root = mkdtempSync(path.join(tmpdir(), "paseo-fake-store-tools-"));
  const binDir = path.join(root, "bin");
  const markerDir = path.join(root, "markers");
  const androidHome = path.join(root, "android-sdk");
  mkdirSync(binDir, { recursive: true });
  mkdirSync(markerDir, { recursive: true });
  mkdirSync(androidHome, { recursive: true });

  const writeExecutable = (name: string, source: string): void => {
    const file = path.join(binDir, name);
    writeFileSync(file, source);
    chmodSync(file, 0o755);
  };

  const probeOrRecord = (
    markerName: string,
    probeOutput: string,
    actionOutput: string,
    signedOutProbe?: string,
  ): string =>
    [
      "#!/bin/sh",
      ...(signedOutProbe
        ? [`if [ "$#" -eq 1 ] && [ "$1" = ${shQuote(signedOutProbe)} ]; then exit 1; fi`]
        : []),
      `if [ "$1" = "--version" ]; then printf '%s\\n' ${shQuote(probeOutput)}; exit 0; fi`,
      `printf '%s' "$*" > ${shQuote(path.join(markerDir, markerName))}`,
      `printf '%s\\n' ${shQuote(actionOutput)}`,
      "exit 0",
      "",
    ].join("\n");

  writeExecutable("java", "#!/bin/sh\nprintf '%s\\n' 'openjdk version \"17.0.0\"'\nexit 0\n");
  writeExecutable("fastlane", probeOrRecord("fastlane-action", "fastlane 2.0.0", "fastlane done"));
  writeExecutable(
    "vercel",
    probeOrRecord("vercel-action", "Vercel CLI 0.0.0", "https://fixture.invalid", "whoami"),
  );
  // Shadow any real Netlify/Railway install so the provider setup state is deterministic.
  writeExecutable("netlify", "#!/bin/sh\nexit 1\n");
  writeExecutable("railway", "#!/bin/sh\nexit 1\n");

  return {
    binDir,
    markerDir,
    androidHome,
    pathValue: `${binDir}${path.delimiter}${process.env.PATH ?? ""}`,
    actionMarkers: () => {
      try {
        return readdirSync(markerDir);
      } catch {
        return [];
      }
    },
    reset: () => {
      for (const entry of readdirSync(markerDir)) {
        rmSync(path.join(markerDir, entry), { force: true });
      }
    },
    dispose: () => rmSync(root, { recursive: true, force: true }),
  };
}
