import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const options = Object.fromEntries(
  Array.from({ length: (process.argv.length - 2) / 2 }, (_, i) => [
    process.argv[2 + i * 2],
    process.argv[3 + i * 2],
  ]),
);
for (const name of ["--java-home", "--r8", "--bcprov", "--bcpkix", "--bcutil", "--output"])
  assert(options[name], `Required ${name}`);
const moduleRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.resolve(options["--output"]);
assert(!fs.existsSync(out), "Preserve previous R8 test output");
fs.mkdirSync(out, { recursive: true });
const javaHome = path.resolve(options["--java-home"]);
const binary = (name) =>
  path.join(javaHome, "bin", name + (process.platform === "win32" ? ".exe" : ""));
const jars = ["--bcprov", "--bcpkix", "--bcutil"].map((name) => path.resolve(options[name]));
const source = path.join(
  moduleRoot,
  "android/src/main/java/org/amble/preview/PreviewCertificates.java",
);
const fixture = path.join(moduleRoot, "tests/R8Certificates.java");
const consumerRules = path.join(moduleRoot, "android/consumer-rules.pro");
const results = [];
function run(name, tool, args) {
  const result = spawnSync(tool, args, {
    encoding: "utf8",
    windowsHide: true,
    timeout: 120000,
    maxBuffer: 8 * 1024 ** 2,
  });
  fs.writeFileSync(path.join(out, name + ".log"), (result.stdout ?? "") + (result.stderr ?? ""));
  results.push({ name, exitCode: result.status, error: result.error?.code });
  return result;
}
const classes = path.join(out, "classes");
fs.mkdirSync(classes);
// javac emits a real call here. R8 must inline/fold it while retaining the public
// entry point, proving that this regression exercises optimization, not only shrinking.
const optimizationProbe = path.join(out, "R8OptimizationProbe.java");
fs.writeFileSync(
  optimizationProbe,
  `package org.amble.preview;
public final class R8OptimizationProbe {
  public static int value() { return calculate(20); }
  private static int calculate(int input) { return input * 2 + 2; }
}
`,
);
assert.equal(
  run("compile", binary("javac"), [
    "-J-Xmx256m",
    "--release",
    "8",
    "-cp",
    jars.join(path.delimiter),
    "-d",
    classes,
    source,
    path.join(path.dirname(source), "PreviewTls.java"),
    fixture,
    optimizationProbe,
  ]).status,
  0,
);
const input = path.join(out, "fixture.jar");
assert.equal(run("jar", binary("jar"), ["cf", input, "-C", classes, "."]).status, 0);
function inspectProbe(name, classpath) {
  const result = run(name, binary("javap"), [
    "-J-Xmx256m",
    "-c",
    "-p",
    "-classpath",
    classpath,
    "org.amble.preview.R8OptimizationProbe",
  ]);
  assert.equal(result.status, 0, "Optimization probe disassembly failed");
  const method = result.stdout.match(/public static int value\(\);\s+Code:\s+([\s\S]*?ireturn)/);
  assert(method, "Optimization probe entry point missing");
  return method[1];
}
assert.match(inspectProbe("unoptimized-probe", input), /invokestatic/);
const rules = path.join(out, "entry.pro");
fs.writeFileSync(
  rules,
  "-keep class org.amble.preview.R8Certificates { public static void main(java.lang.String[]); }\n" +
    "-keep,allowoptimization class org.amble.preview.R8OptimizationProbe { public static int value(); }\n",
);
const r8 = path.resolve(options["--r8"]);
const optimizedOutputs = [];
for (const kept of [false, true]) {
  const name = kept ? "with-consumer-rules" : "without-consumer-rules";
  const output = path.join(out, name + ".jar");
  const configuration = path.join(out, name + ".pro");
  const configRules = path.join(out, name + "-print.pro");
  fs.writeFileSync(configRules, `-printconfiguration '${configuration.replaceAll("\\", "/")}'\n`);
  const args = [
    "-Xmx2048m",
    "-cp",
    r8,
    "com.android.tools.r8.R8",
    "--release",
    "--classfile",
    "--lib",
    javaHome,
    "--pg-conf",
    rules,
    "--pg-conf",
    configRules,
    ...(kept ? ["--pg-conf", consumerRules] : []),
    "--output",
    output,
    input,
    ...jars,
  ];
  assert.equal(
    run(name + "-shrink", binary("java"), args).status,
    0,
    "R8 producer failed; inspect retained log",
  );
  // The CLI optimizer is on by default, as in the optimizing Android default.
  // Retain its actual merged configuration and prove the bytecode was optimized.
  assert.doesNotMatch(
    fs.readFileSync(configuration, "utf8"),
    /^\s*-(?:dontoptimize|dontshrink|dontobfuscate)\b/m,
    "R8 regression must not disable optimization, shrinking or minification",
  );
  const optimizedProbe = inspectProbe(name + "-optimized-probe", output);
  assert.doesNotMatch(optimizedProbe, /invoke/, "R8 did not optimize the helper call");
  assert.match(optimizedProbe, /bipush\s+42/, "Optimized probe must still return 42");
  optimizedOutputs.push(output, configuration, configRules);
  const executed = run(name + "-execute", binary("java"), [
    "-Xmx256m",
    "-cp",
    output,
    "org.amble.preview.R8Certificates",
  ]);
  if (kept) {
    assert.equal(executed.status, 0, "Kept certificate path failed");
    assert.match(executed.stdout, /R8_CERTIFICATES_PASS/);
  } else {
    assert.notEqual(executed.status, 0, "Missing keep rules must reproduce the defect");
    assert.match(executed.stderr, /no such algorithm: SHA256WITHRSA for provider BC/);
  }
}
const pins = [
  fileURLToPath(import.meta.url),
  source,
  path.join(path.dirname(source), "PreviewTls.java"),
  fixture,
  consumerRules,
  optimizationProbe,
  rules,
  ...optimizedOutputs,
  r8,
  ...jars,
].map((file) => ({
  file,
  sha256: createHash("sha256").update(fs.readFileSync(file)).digest("hex"),
}));
fs.writeFileSync(
  path.join(out, "result.json"),
  JSON.stringify(
    {
      status: "pass",
      results,
      pins,
      optimization:
        "Verified helper-call folding in both R8 outputs; no optimization/shrinking/obfuscation disable directives",
      scope:
        "Optimizing R8 certificate regression on JVM; merged Android rules, resource shrinking and final Android runtime acceptance are separate",
    },
    null,
    2,
  ) + "\n",
);
process.stdout.write(
  "Optimizing R8 certificate regression passed: bytecode optimized, missing rules fail, scoped rules pass.\n",
);
