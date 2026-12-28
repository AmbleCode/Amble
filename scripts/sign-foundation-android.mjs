import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { openAndroidZip } from "./audit-foundation-android-payload.mjs";
import { regular } from "./lib/foundation-android-candidate.mjs";
import { sha256 } from "./lib/foundation-desktop-candidate.mjs";
import { isSupportedAndroidDisplayVersion } from "./prepare-foundation-android-test.mjs";

// The prefix names a signing identity's inputs. The Play upload lane keeps the
// historical ANDROID_ names; the direct-download APK lane passes AMBLE_APK_ so a
// release key and an upload key can never be read from the same variables.
export const DEFAULT_SIGNING_ENV_PREFIX = "ANDROID_";

export function validateSigningPrefix(prefix) {
  assert.match(
    prefix ?? "",
    /^[A-Z0-9_]+$/,
    "Signing input prefix must be upper-case letters, digits or underscores.",
  );
  return prefix;
}

// A failure may say only which step stopped and why, as one of the fixed words in this file.
// Input values, tool output, paths and error messages are never reported.
function failure(reason, message) {
  return Object.assign(new assert.AssertionError({ message }), { reason });
}
function check(condition, reason, message) {
  if (!condition) throw failure(reason, message);
}
function inPhase(phase, work) {
  try {
    return work();
  } catch (error) {
    throw Object.assign(error, { phase: error.phase ?? phase });
  }
}
const systemCodes = [
  "EACCES",
  "EEXIST",
  "ENOENT",
  "ENOMEM",
  "ENOSPC",
  "EPERM",
  "ERR_ASSERTION",
];
export function describeSigningFailure(error) {
  const code = systemCodes.includes(error?.code) ? error.code : "unexpected";
  const detail = typeof error?.detail === "string" ? ` ${error.detail}` : "";
  return `ANDROID_SIGNING_FAILED: no signed candidate accepted. phase=${error?.phase ?? "startup"} reason=${error?.reason ?? code}${detail}`;
}

const fingerprint = (value) => {
  check(
    /^(?:[a-fA-F0-9]{64}|(?:[a-fA-F0-9]{2}:){31}[a-fA-F0-9]{2})$/.test(
      value ?? "",
    ),
    "certificate-fingerprint-malformed",
    "Certificate SHA-256 is malformed.",
  );
  return value.replaceAll(":", "").toLowerCase();
};
// Says which kinds of character a password input carries, how long it is and whether they sit
// at its start or end. Only fixed words and counts are returned, never any part of the value.
export function describeCharacterClasses(value) {
  const found = [
    ["byte-order-mark", /\uFEFF/],
    ["carriage-return", /\r/],
    ["line-feed", /\n/],
    ["other-whitespace", /[^\S\r\n\uFEFF]/],
  ]
    .filter(([, pattern]) => pattern.test(value))
    .map(([name]) => name);
  const edge = /^[\s\uFEFF]/.test(value)
    ? "start"
    : /[\s\uFEFF]$/.test(value)
      ? "end"
      : "inside";
  return `found=${found.join("+") || "none"} length=${value.length} where=${edge}`;
}
// Names the first thing that makes a value something other than one line of base64.
function base64Problem(value) {
  if (value.includes("\uFEFF")) return "has-byte-order-mark";
  if (value.includes("-----")) return "has-pem-header";
  if (/\s/.test(value)) return "has-whitespace";
  if (/^["']|["']$/.test(value)) return "is-quoted";
  if (/^[A-Za-z0-9_-]+={0,2}$/.test(value)) return "uses-url-safe-alphabet";
  return "has-other-characters";
}
export function validateSigningInputs(
  env,
  prefix = DEFAULT_SIGNING_ENV_PREFIX,
) {
  validateSigningPrefix(prefix);
  const input = (name) => env[`${prefix}${name}`];
  const present = (name) =>
    check(
      input(name),
      `${name.toLowerCase().replaceAll("_", "-")}-missing`,
      `Missing signing input: ${prefix}${name}`,
    );
  for (const key of [
    "KEYSTORE_BASE64",
    "KEYSTORE_PASSWORD",
    "KEY_ALIAS",
    "KEY_PASSWORD",
  ])
    present(key);
  check(
    /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(input("KEY_ALIAS")) &&
      !/\s/.test(input("KEY_ALIAS")),
    "key-alias-malformed",
    "Key alias is malformed.",
  );
  const encoded = input("KEYSTORE_BASE64");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))
    throw failure(
      `keystore-base64-${base64Problem(encoded)}`,
      "Keystore input is not one line of base64.",
    );
  check(
    encoded.length < 60_000,
    "keystore-base64-too-long",
    "Keystore exceeds secret limit.",
  );
  // A byte order mark or line break comes from how a secret was saved, never from the password.
  for (const name of ["KEYSTORE_PASSWORD", "KEY_PASSWORD"])
    if (/[\uFEFF\r\n]/.test(input(name)))
      throw Object.assign(
        failure(
          `${name.toLowerCase().replaceAll("_", "-")}-has-byte-order-mark-or-line-break`,
          "Password input carries a byte order mark or line break.",
        ),
        { detail: describeCharacterClasses(input(name)) },
      );
  present("SIGNING_CERT_SHA256");
  return fingerprint(input("SIGNING_CERT_SHA256"));
}

// The tools report a rejected password or alias only as text. Reduce it to a fixed word.
function toolProblem(result) {
  if (result.error?.code === "ENOENT") return "tool-not-found";
  if (result.error) return "tool-could-not-run";
  const text = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  if (
    /keystore password was incorrect|password verification failed|Wrong password\?/i.test(
      text,
    )
  )
    return "keystore-password-rejected";
  if (
    /Alias <[^>]*> does not exist|does not contain (?:a )?key|entry "[^"]*" does not/i.test(
      text,
    )
  )
    return "alias-not-found";
  if (
    /Cannot recover key|UnrecoverableKeyException|Failed to obtain key|not a private key/i.test(
      text,
    )
  )
    return "key-password-rejected";
  if (
    /Invalid keystore format|DerInputStream|DER input|Unrecognized keystore/i.test(
      text,
    )
  )
    return "not-a-keystore";
  return "tool-exit-nonzero";
}

// Writes the decoded keystore into an existing private directory and proves, before any
// artifact is touched, that the passwords open the intended release key.
function openKeystore({ temporary, javaHome, prefix, expected }, env, run) {
  const signingInput = (name) => env[`${prefix}${name}`];
  const keystore = join(temporary, "release.keystore");
  writeFileSync(
    keystore,
    Buffer.from(signingInput("KEYSTORE_BASE64"), "base64"),
    {
      flag: "wx",
      mode: 0o600,
    },
  );
  const childEnv = {
    PATH: env.PATH,
    JAVA_HOME: javaHome,
    LANG: "C.UTF-8",
    ...(process.platform === "win32"
      ? { SystemRoot: env.SystemRoot, TEMP: env.TEMP, TMP: env.TMP }
      : {}),
    ANDROID_KEYSTORE_PASSWORD: signingInput("KEYSTORE_PASSWORD"),
    ANDROID_KEY_PASSWORD: signingInput("KEY_PASSWORD"),
  };
  const execute = (command, args) => {
    const result = run(command, args, {
      env: childEnv,
      encoding: "utf8",
      maxBuffer: 8 * 1024 ** 2,
      windowsHide: true,
    });
    // Do not print or retain tool output containing keystore details.
    if (result.error || result.status !== 0)
      throw failure(
        toolProblem(result),
        "Android signing or verification tool failed.",
      );
    return result.stdout ?? "";
  };
  const javaTool = (name) =>
    join(javaHome, "bin", name + (process.platform === "win32" ? ".exe" : ""));
  const entry = [
    "-keystore",
    keystore,
    "-alias",
    signingInput("KEY_ALIAS"),
    "-storepass:env",
    "ANDROID_KEYSTORE_PASSWORD",
  ];
  const cert = new X509Certificate(
    execute(javaTool("keytool"), ["-exportcert", "-rfc", ...entry]),
  );
  check(
    fingerprint(cert.fingerprint256) === expected,
    "certificate-differs",
    "Keystore certificate differs from intended signer.",
  );
  check(
    !/CN=Android Debug/i.test(cert.subject),
    "debug-certificate",
    "Debug signer forbidden.",
  );
  check(
    Date.parse(cert.validTo) > Date.now() &&
      Date.parse(cert.validFrom) <= Date.now(),
    "certificate-not-current",
    "Signing certificate is not currently valid.",
  );
  check(
    cert.publicKey.asymmetricKeyType === "rsa",
    "key-not-rsa",
    "Android signing requires the configured RSA key.",
  );
  return { keystore, execute, javaTool };
}

// The same input and key checks as signing, with no artifacts, so a bad secret stops a
// release before the builds rather than after them.
export function checkAndroidKeystore(
  { temporary, javaHome, envPrefix = DEFAULT_SIGNING_ENV_PREFIX },
  env = process.env,
  run = spawnSync,
) {
  const prefix = validateSigningPrefix(envPrefix);
  const expected = inPhase("inputs", () => validateSigningInputs(env, prefix));
  inPhase("workspace", () => mkdirSync(temporary, { mode: 0o700 }));
  try {
    inPhase("keystore", () => {
      const { keystore, execute, javaTool } = openKeystore(
        { temporary, javaHome, prefix, expected },
        env,
        run,
      );
      // Only signing proves the key password: for PKCS12, keytool ignores a different one.
      const content = join(temporary, "probe.txt");
      const archive = join(temporary, "probe.jar");
      writeFileSync(content, "probe");
      execute(javaTool("jar"), [
        "--create",
        "--file",
        archive,
        "-C",
        temporary,
        "probe.txt",
      ]);
      execute(javaTool("jarsigner"), [
        "-keystore",
        keystore,
        "-storepass:env",
        "ANDROID_KEYSTORE_PASSWORD",
        "-keypass:env",
        "ANDROID_KEY_PASSWORD",
        archive,
        env[`${prefix}KEY_ALIAS`],
      ]);
    });
    return expected;
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

// Signatures may add metadata; every original application entry must retain its bytes.
export function compareSignedPayload(unsigned, signed) {
  const original = openAndroidZip(unsigned);
  try {
    const result = openAndroidZip(signed, { allowSigningBlock: true });
    try {
      const entries = new Map(
        result.entries.map((entry) => [entry.name, entry]),
      );
      for (const entry of original.entries) {
        if (entry.name === "META-INF/MANIFEST.MF") continue; // jarsigner rewrites its digest table.
        check(
          entries.has(entry.name),
          "entry-removed",
          "Signing removed a payload entry.",
        );
        check(
          original.read(entry).equals(result.read(entries.get(entry.name))),
          "entry-changed",
          "Signing changed application payload.",
        );
      }
      const originals = new Set(original.entries.map((entry) => entry.name));
      for (const entry of result.entries)
        check(
          originals.has(entry.name) ||
            /^META-INF\/(?:MANIFEST\.MF|LYRE\.(?:SF|RSA|DSA|EC))$/.test(
              entry.name,
            ),
          "entry-added",
          "Unexpected entry added during signing.",
        );
      return { bytes: result.size, sha256: result.sha256() };
    } finally {
      result.close();
    }
  } finally {
    original.close();
  }
}

export function verifyApkCertificate(output, expected) {
  const matches = [
    ...output.matchAll(
      /^Signer #\d+ certificate SHA-256 digest: ([a-fA-F0-9]+)\s*$/gm,
    ),
  ];
  check(
    matches.length === 1,
    "apk-signer-count",
    "Expected exactly one APK signer.",
  );
  check(
    fingerprint(matches[0][1]) === fingerprint(expected),
    "apk-certificate-differs",
    "APK signer differs from intended certificate.",
  );
}

function readUnsignedReceipt(input, commit, version) {
  const names = [
    "app-release-unsigned.apk",
    "app-release.aab",
    "wear-release-unsigned.apk",
    "wear-release.aab",
  ];
  check(
    readdirSync(input).sort().join("\n") ===
      [...names, "unsigned.json"].sort().join("\n"),
    "unexpected-files",
    "Unsigned artifact has unexpected files.",
  );
  regular(join(input, "unsigned.json"));
  const receipt = JSON.parse(readFileSync(join(input, "unsigned.json")));
  check(
    receipt.commit === commit,
    "receipt-commit-differs",
    "Receipt commit differs.",
  );
  check(
    receipt.version === version,
    "receipt-version-differs",
    "Receipt version differs.",
  );
  check(
    receipt.applicationId === "net.lyrestudio.lyre",
    "receipt-application-differs",
    "Receipt application differs.",
  );
  check(
    receipt.artifacts
      .map((file) => file.name)
      .sort()
      .join("\n") === [...names].sort().join("\n"),
    "receipt-files-differ",
    "Receipt lists other files.",
  );
  for (const file of receipt.artifacts) {
    regular(join(input, file.name), 2 * 1024 ** 3);
    const data = readFileSync(join(input, file.name));
    check(
      data.length === file.bytes,
      "size-differs",
      "Unsigned artifact size mismatch.",
    );
    check(
      sha256(data) === file.sha256,
      "digest-differs",
      "Unsigned artifact digest mismatch.",
    );
  }
  return receipt;
}

export function signAndroid(
  {
    input,
    output,
    temporary,
    commit,
    version,
    sdk,
    javaHome,
    envPrefix = DEFAULT_SIGNING_ENV_PREFIX,
  },
  env = process.env,
  run = spawnSync,
) {
  assert.ok(
    ["win32", "linux", "darwin"].includes(process.platform),
    "Unsupported signing host.",
  );
  const prefix = validateSigningPrefix(envPrefix);
  const signingInput = (name) => env[`${prefix}${name}`];
  let phase = "inputs";
  const expected = inPhase(phase, () => validateSigningInputs(env, prefix));
  inPhase("release-identity", () => {
    check(
      /^[a-f0-9]{40}$/.test(commit),
      "commit-malformed",
      "Commit is malformed.",
    );
    check(
      isSupportedAndroidDisplayVersion(version),
      "version-unsupported",
      "Unsupported Android release version.",
    );
    check(
      !existsSync(output) && !existsSync(temporary),
      "directory-already-exists",
      "Signing directories must be new.",
    );
  });
  const receipt = inPhase("unsigned-artifacts", () =>
    readUnsignedReceipt(input, commit, version),
  );
  inPhase("workspace", () => mkdirSync(temporary, { mode: 0o700 }));
  try {
    phase = "keystore";
    const { keystore, execute, javaTool } = openKeystore(
      { temporary, javaHome, prefix, expected },
      env,
      run,
    );
    const apksigner = [
      "-jar",
      join(sdk, "build-tools/36.0.0/lib/apksigner.jar"),
    ];
    const zipalign = join(
      sdk,
      "build-tools/36.0.0",
      process.platform === "win32" ? "zipalign.exe" : "zipalign",
    );
    // The phone app and the Wear OS app are signed with the same key: the Data Layer links
    // two apps only when their package name and signer match.
    const apps = [
      { suffix: "android-arm64", module: "app" },
      { suffix: "wear-os", module: "wear" },
    ].map(({ suffix, module }) => ({
      apk: join(temporary, `Amble-Foundation-${version}-${suffix}.apk`),
      aab: join(temporary, `Amble-Foundation-${version}-${suffix}.aab`),
      unsignedApk: join(input, `${module}-release-unsigned.apk`),
      unsignedAab: join(input, `${module}-release.aab`),
    }));
    for (const { apk, aab, unsignedApk, unsignedAab } of apps) {
      phase = "apk-sign";
      execute(javaTool("java"), [
        ...apksigner,
        "sign",
        "--ks",
        keystore,
        "--ks-key-alias",
        signingInput("KEY_ALIAS"),
        "--ks-pass",
        "env:ANDROID_KEYSTORE_PASSWORD",
        "--key-pass",
        "env:ANDROID_KEY_PASSWORD",
        "--v1-signing-enabled",
        "false",
        "--v2-signing-enabled",
        "true",
        "--v3-signing-enabled",
        "true",
        "--v4-signing-enabled",
        "false",
        "--out",
        apk,
        unsignedApk,
      ]);
      phase = "apk-verify";
      verifyApkCertificate(
        execute(javaTool("java"), [
          ...apksigner,
          "verify",
          "--verbose",
          "--print-certs",
          apk,
        ]),
        expected,
      );
      phase = "apk-align";
      execute(zipalign, ["-c", "-P", "16", "4", apk]);
      phase = "aab-sign";
      execute(javaTool("jarsigner"), [
        "-keystore",
        keystore,
        "-storepass:env",
        "ANDROID_KEYSTORE_PASSWORD",
        "-keypass:env",
        "ANDROID_KEY_PASSWORD",
        "-digestalg",
        "SHA-256",
        "-sigalg",
        "SHA256withRSA",
        "-sigfile",
        "LYRE",
        "-signedjar",
        aab,
        unsignedAab,
        signingInput("KEY_ALIAS"),
      ]);
      phase = "aab-verify";
      // Supplying the pinned keystore/alias trusts this self-signed Android certificate,
      // while strict verification still rejects unsigned entries or another signing key.
      execute(javaTool("jarsigner"), [
        "-verify",
        "-strict",
        "-keystore",
        keystore,
        "-storepass:env",
        "ANDROID_KEYSTORE_PASSWORD",
        aab,
        signingInput("KEY_ALIAS"),
      ]);
    }
    phase = "payload-compare";
    const artifacts = apps.flatMap(({ apk, aab, unsignedApk, unsignedAab }) => [
      { name: basename(apk), ...compareSignedPayload(unsignedApk, apk) },
      { name: basename(aab), ...compareSignedPayload(unsignedAab, aab) },
    ]);
    phase = "stage-output";
    mkdirSync(output);
    for (const artifact of artifacts)
      copyFileSync(join(temporary, artifact.name), join(output, artifact.name));
    writeFileSync(
      join(output, "SHA256SUMS.txt"),
      artifacts.map((file) => `${file.sha256}  ${file.name}`).join("\n") + "\n",
    );
    writeFileSync(
      join(output, "signing.json"),
      JSON.stringify(
        {
          commit,
          version,
          applicationId: receipt.applicationId,
          certificateSha256: expected,
          keyEnvironmentPrefix: prefix,
          artifacts,
          publication: "never",
          installation: "not performed",
          readyForDistribution: false,
          aabPurpose:
            "Play upload; Play App Signing chooses the distributed APK signer",
        },
        null,
        2,
      ),
    );
    return artifacts;
  } catch (error) {
    // The keystore already opened by now, so a password refused while signing is the key's.
    if (
      phase.endsWith("-sign") &&
      error.reason === "keystore-password-rejected"
    )
      error.reason = "key-password-rejected";
    throw Object.assign(error, { phase: error.phase ?? phase });
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  try {
    const shared = {
      temporary: join(process.env.RUNNER_TEMP, "amble-android-signing"),
      javaHome: process.env.JAVA_HOME,
      envPrefix:
        process.env.ANDROID_SIGNING_ENV_PREFIX || DEFAULT_SIGNING_ENV_PREFIX,
    };
    if (process.argv[2] === "--check-keystore") {
      checkAndroidKeystore(shared);
      console.log("Android signing inputs open the intended release key.");
    } else {
      signAndroid({
        ...shared,
        input: process.env.ANDROID_UNSIGNED,
        output: process.env.ANDROID_SIGNED,
        commit: process.env.GITHUB_SHA,
        version: process.env.VERSION,
        sdk: process.env.ANDROID_HOME,
      });
      console.log(
        "Android signatures and unchanged application payload verified.",
      );
    }
  } catch (error) {
    console.error(describeSigningFailure(error));
    process.exitCode = 1;
  }
}
