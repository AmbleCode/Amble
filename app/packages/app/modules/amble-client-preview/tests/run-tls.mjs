import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const options = Object.fromEntries(
  Array.from({ length: (process.argv.length - 2) / 2 }, (_, index) => [
    process.argv[2 + index * 2],
    process.argv[3 + index * 2],
  ]),
);
for (const name of ["--java-home", "--bcprov", "--bcpkix", "--bcutil", "--output"])
  assert(options[name], `Required ${name}`);
const moduleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.resolve(options["--output"]);
assert(!existsSync(output), "Preserve all previous attempts; choose a fresh output path");
mkdirSync(output, { recursive: true });
const javaHome = path.resolve(options["--java-home"]);
const jars = ["--bcprov", "--bcpkix", "--bcutil"].map((name) => path.resolve(options[name]));
const sources = ["PreviewTls.java", "PreviewCertificates.java"].map((name) =>
  path.join(moduleRoot, "android/src/main/java/org/amble/preview", name),
);
sources.push(path.join(moduleRoot, "tests/TlsProtocols.java"));
const sha = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const inputs = [...sources, ...jars, fileURLToPath(import.meta.url)].map((file) => ({
  file,
  sha256: sha(file),
}));
const attempts = [];
const run = (name, tool, args) => {
  const binary = path.join(javaHome, "bin", tool + (process.platform === "win32" ? ".exe" : ""));
  const start = Date.now();
  const result = spawnSync(binary, args, {
    encoding: "utf8",
    windowsHide: true,
    timeout: 60000,
    maxBuffer: 1024 * 1024,
  });
  const log = path.join(output, `${name}.log`);
  writeFileSync(log, (result.stdout ?? "") + (result.stderr ?? ""));
  attempts.push({
    name,
    command: [binary, ...args],
    startedUtc: new Date(start).toISOString(),
    durationSeconds: (Date.now() - start) / 1000,
    exitCode: result.status,
    error: result.error?.code,
    log,
    logSha256: sha(log),
    binarySha256: sha(binary),
    ownChildClosed: true,
  });
  writeFileSync(
    path.join(output, "result.json"),
    JSON.stringify(
      {
        state: result.status === 0 ? "ATTEMPT_PASS_SEQUENCE_NOT_YET_CLOSED" : "FAIL",
        inputs,
        attempts,
      },
      null,
      2,
    ) + "\n",
  );
  assert.equal(result.status, 0, `TLS ${name} failed; preserve and inspect ${log}`);
  return result;
};
const classes = path.join(output, "classes");
mkdirSync(classes);
run("compile", "javac", [
  "-J-Xmx256m",
  "--release",
  "8",
  "-cp",
  jars.join(path.delimiter),
  "-d",
  classes,
  ...sources,
]);
const execution = run("handshakes", "java", [
  "-Xmx256m",
  "-cp",
  [classes, ...jars].join(path.delimiter),
  "org.amble.preview.TlsProtocols",
]);
assert.match(execution.stdout, /TLS_PROTOCOLS_PASS/);
assert(
  inputs.every((input) => sha(input.file) === input.sha256),
  "TLS inputs changed during the attempt",
);
writeFileSync(
  path.join(output, "result.json"),
  JSON.stringify(
    {
      state: "PASS_JVM_SOURCE_ONLY",
      inputs,
      attempts,
      scope:
        "Actual production certificate listener/TLS policy and synthetic client identities; not Android, WebView pinning, packaged/R8 or physical-device acceptance.",
    },
    null,
    2,
  ) + "\n",
);
process.stdout.write(execution.stdout);
