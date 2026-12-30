import assert from "node:assert/strict";
import test from "node:test";
import { createHash, X509Certificate } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { auditWearPayload, crc32 } from "./audit-foundation-android-payload.mjs";
import { safeReleaseFailure } from "./foundation-non-apple-release.mjs";
import { appPath, moduleOutputRoots } from "./lib/foundation-android-candidate.mjs";
import {
  checkAndroidKeystore,
  describeCharacterClasses,
  describeSigningFailure,
  signAndroid,
  validateSigningInputs,
} from "./sign-foundation-android.mjs";

test("every app module with Android code may leave its Gradle build output", () => {
  const modules = join(import.meta.dirname, "..", appPath, "modules");
  const missing = readdirSync(modules)
    .filter((name) => existsSync(join(modules, name, "android", "build.gradle")))
    .map((name) => `${appPath}/modules/${name}/android/build`)
    .filter((root) => !moduleOutputRoots.has(root));
  assert.deepEqual(missing, []);
});

test("the iOS archive gets the heap its JS bundle needs", () => {
  const text = readFileSync(
    new URL("../.github/workflows/mobile-release.yml", import.meta.url),
    "utf8",
  );
  assert.ok(
    text.includes(
      "NODE_OPTIONS=--max-old-space-size=6144 xcodebuild -workspace",
    ),
  );
});

test("a watch build runs the development network cleanup after Info.plist is written", () => {
  const configure = readFileSync(
    new URL("../config/apple/configure-ios.rb", import.meta.url),
    "utf8",
  );
  const block = configure.slice(
    configure.indexOf("Strip Local Network Keys") - 200,
  );
  assert.ok(block.includes("if ENV['LYRE_WATCH_COMPANION'] == '1'"));
  assert.ok(
    block.includes("built_info = '$(TARGET_BUILD_DIR)/$(INFOPLIST_PATH)'"),
  );
  assert.ok(
    block.includes(
      "target.build_phases.move(strip, target.build_phases.count - 1)",
    ),
  );
});

test("Android producer/signing imports need no external CommonJS packages; ASAR inspection still does", () => {
  const script = `
    import assert from 'node:assert/strict';
    import Module, { isBuiltin } from 'node:module';
    import { isAbsolute } from 'node:path';
    const load = Module._load;
    Module._load = function(name, ...args) {
      if (!isBuiltin(name) && !name.startsWith('.') && !isAbsolute(name))
        throw new Error('EXTERNAL_PACKAGE_BLOCKED');
      return load.call(this, name, ...args);
    };
    await import(${JSON.stringify(new URL("./package-foundation-android.mjs", import.meta.url).href)});
    await import(${JSON.stringify(new URL("./sign-foundation-android.mjs", import.meta.url).href)});
    const { inspectDesktopArchive } = await import(${JSON.stringify(new URL("./check-desktop-package.mjs", import.meta.url).href)});
    assert.throws(() => inspectDesktopArchive('not-opened.asar'), /EXTERNAL_PACKAGE_BLOCKED/);
  `;
  const result = spawnSync(
    process.execPath,
    ["--input-type=module", "-e", script],
    {
      env: { ...process.env, NODE_PATH: "" },
      encoding: "utf8",
      timeout: 30_000,
      windowsHide: true,
    },
  );
  assert.equal(result.status, 0, result.stderr);
});

test("Android build resolves staged dependencies and signing probes run before credential injection", () => {
  const build = readFileSync(
    new URL(
      "../.github/workflows/foundation-android-build.yml",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(
    build,
    /NODE_PATH: \$\{\{ env\.STAGE \}\}\/app\/node_modules\n(?:          [A-Z_]+: .+\n)*        run: node scripts\/foundation-non-apple-release\.mjs android-build/,
  );
  // The frozen-source check fails without the locked source-map tooling the other lanes prepare.
  const tooling = build.indexOf(
    "npm ci --prefix ../scripts/lib/source-map-policy/tooling --ignore-scripts",
  );
  assert.ok(
    tooling > 0 &&
      tooling < build.indexOf("foundation-non-apple-release.mjs android-build"),
  );
  const workflow = readFileSync(
    new URL("../.github/workflows/mobile-release.yml", import.meta.url),
    "utf8",
  );
  assert.match(
    workflow,
    /android-build:\n(?:.*\n)*?    uses: \.\/\.github\/workflows\/foundation-android-build\.yml/,
  );
  const signing = workflow.slice(workflow.indexOf("  android-sign:"));
  const probe = signing.indexOf(
    "node --test scripts/android-release-preflight.test.mjs",
  );
  assert.ok(probe > 0 && probe < signing.indexOf("ANDROID_KEYSTORE_BASE64:"));
});

test("a signing identity is read only from its own prefixed inputs", () => {
  const unprefixed = {
    KEYSTORE_BASE64: Buffer.from("disposable keystore bytes").toString(
      "base64",
    ),
    KEYSTORE_PASSWORD: "store-password",
    KEY_PASSWORD: "key-password",
    KEY_ALIAS: "amble-apk",
    SIGNING_CERT_SHA256: "c".repeat(64),
  };
  const prefixed = (prefix) =>
    Object.fromEntries(
      Object.entries(unprefixed).map(([key, value]) => [prefix + key, value]),
    );
  assert.equal(
    validateSigningInputs(prefixed("AMBLE_APK_"), "AMBLE_APK_"),
    "c".repeat(64),
  );
  assert.equal(
    validateSigningInputs(prefixed("ANDROID_"), "ANDROID_"),
    "c".repeat(64),
  );
  // A complete set under one prefix is never readable through the other.
  assert.throws(
    () => validateSigningInputs(prefixed("AMBLE_APK_"), "ANDROID_"),
    /ANDROID_KEYSTORE_BASE64/,
  );
  assert.throws(
    () => validateSigningInputs(prefixed("ANDROID_"), "AMBLE_APK_"),
    /AMBLE_APK_KEYSTORE_BASE64/,
  );
  assert.throws(
    () => validateSigningInputs(prefixed("AMBLE_APK_"), "amble_apk_"),
    /upper-case/,
  );
  assert.throws(
    () => validateSigningInputs({}, "AMBLE_APK_"),
    /AMBLE_APK_KEYSTORE_BASE64/,
  );
  assert.throws(
    () =>
      validateSigningInputs(
        { ...prefixed("AMBLE_APK_"), AMBLE_APK_SIGNING_CERT_SHA256: undefined },
        "AMBLE_APK_",
      ),
    /AMBLE_APK_SIGNING_CERT_SHA256/,
  );
});

test("safe release diagnostics expose fixed phase/error classes only", () => {
  const result = safeReleaseFailure("android-producer-import", {
    code: "MODULE_NOT_FOUND",
    message: "private value",
    stack: "secret path",
  });
  assert.deepEqual(result, {
    code: "NON_APPLE_RELEASE_FAILED",
    phase: "android-producer-import",
    cause: "MODULE_NOT_FOUND",
  });
  assert.deepEqual(
    safeReleaseFailure("secret phase", { code: "secret code" }),
    {
      code: "NON_APPLE_RELEASE_FAILED",
      phase: "release-inputs",
      cause: "UNCLASSIFIED",
    },
  );
});

test("the CLI bin entry is committed executable, so installing dependencies leaves the frozen source clean", () => {
  const entry = spawnSync(
    "git",
    ["ls-files", "-s", "app/packages/cli/bin/paseo"],
    { encoding: "utf8" },
  );
  assert.match(entry.stdout, /^100755 /);
});

test("the Android source preflight accepts this repository, so a release build does not stop on a stale guard or legal manifest", async () => {
  const { preflight } = await import("./prepare-foundation-android-test.mjs");
  const root = new URL("..", import.meta.url).pathname.replace(
    /^\/([A-Za-z]:)/,
    "$1",
  );
  assert.doesNotThrow(() => preflight({ source: root, distribution: "play" }));
});

test("the generated release block audit reads both signingConfig spellings", async () => {
  const { releaseSigningValue } =
    await import("./lib/foundation-android-candidate.mjs");
  assert.equal(
    releaseSigningValue("    signingConfig = ambleUploadSigning\n"),
    "ambleUploadSigning",
  );
  assert.equal(releaseSigningValue("    signingConfig null\n"), "null");
  assert.equal(
    releaseSigningValue("    signingConfig = signingConfigs.debug\n"),
    "signingConfigs.debug",
  );
  assert.equal(releaseSigningValue("    minifyEnabled true\n"), undefined);
});

test("restored Markdown grammars are accepted only when they equal the committed inventory", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } =
    await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const {
    verifyPreparedGrammars,
    writePreparedInventory,
    vendorRelative,
    inventoryRelative,
  } = await import("./lib/prepared-grammars.mjs");
  const root = mkdtempSync(join(tmpdir(), "grammar-inventory-"));
  try {
    const vendor = join(root, vendorRelative);
    mkdirSync(join(vendor, "grammars/json"), { recursive: true });
    mkdirSync(join(vendor, "tree-sitter/src"), { recursive: true });
    writeFileSync(join(vendor, "grammars/json/parser.c"), "parser");
    writeFileSync(join(vendor, "grammars/.stamp"), "stamp\n");
    writeFileSync(join(vendor, "tree-sitter/src/lib.c"), "runtime");
    mkdirSync(join(root, inventoryRelative, ".."), { recursive: true });
    assert.equal(writePreparedInventory(root), 3);
    assert.deepEqual(verifyPreparedGrammars(root, { required: true }), {
      present: true,
      files: 3,
    });
    writeFileSync(join(vendor, "grammars/extra.c"), "x");
    assert.throws(
      () => verifyPreparedGrammars(root),
      /differ from the committed inventory/,
    );
    rmSync(join(vendor, "grammars/extra.c"));
    writeFileSync(join(vendor, "grammars/json/parser.c"), "changed");
    assert.throws(() => verifyPreparedGrammars(root), /parser\.c/);
    writeFileSync(join(vendor, "grammars/json/parser.c"), "parser");
    rmSync(join(vendor, "tree-sitter"), { recursive: true });
    assert.throws(
      () => verifyPreparedGrammars(root),
      /differ from the committed inventory/,
    );
    rmSync(join(vendor, "grammars"), { recursive: true });
    assert.deepEqual(verifyPreparedGrammars(root), {
      present: false,
      files: 0,
    });
    assert.throws(
      () => verifyPreparedGrammars(root, { required: true }),
      /not restored/,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the committed grammar inventory covers the grammars and the runtime, and nothing else", async () => {
  const { readPreparedInventory, preparedRoots } =
    await import("./lib/prepared-grammars.mjs");
  const root = new URL("..", import.meta.url).pathname.replace(
    /^\/([A-Za-z]:)/,
    "$1",
  );
  const { files } = readPreparedInventory(root);
  assert.ok(files.length > 100);
  assert.ok(
    files.every((file) =>
      preparedRoots.some((name) => file.path.startsWith(name + "/")),
    ),
  );
  assert.ok(files.some((file) => file.path === "grammars/.stamp"));
  assert.ok(files.some((file) => file.path === "tree-sitter/src/lib.c"));
});

test("both mobile lanes install the locked Skia libraries before building", async () => {
  const { readFileSync } = await import("node:fs");
  for (const [file, build] of [
    [
      ".github/workflows/foundation-android-build.yml",
      "foundation-non-apple-release.mjs android-build",
    ],
    [".github/workflows/mobile-release.yml", "npm run build:app-deps"],
  ]) {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    // In the iOS workflow only the build job itself is in scope.
    const lane = file.endsWith("mobile-release.yml")
      ? text.slice(text.indexOf("IOS_DISTRIBUTION: app-store"))
      : text;
    const skia = lane.indexOf("react-native-skia/scripts/install-libs.js");
    assert.ok(skia > 0, `${file} must install the Skia libraries`);
    assert.ok(
      skia < lane.indexOf(build),
      `${file} must install the Skia libraries before building`,
    );
  }
});

test("the Linux packaged smoke is given the unpacked app folder, not the executable", () => {
  const text = readFileSync(
    new URL(
      "../.github/workflows/foundation-desktop-release.yml",
      import.meta.url,
    ),
    "utf8",
  );
  assert.ok(text.includes('--app "packages/desktop/release/linux-unpacked"'));
});

test("desktop release lanes prepare their own packaging prerequisites", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (name) =>
    readFileSync(
      new URL(`../.github/workflows/${name}`, import.meta.url),
      "utf8",
    );
  const release = read("foundation-desktop-release.yml");
  const tooling = release.indexOf("source-map-policy/tooling");
  assert.ok(
    tooling > 0 &&
      tooling < release.indexOf("npm run build:desktop:linux:updates"),
  );
  const mac = read("foundation-macos-test.yml");
  assert.ok(!mac.includes("gem install --no-document ruby-build"));
  assert.match(mac, /ruby_build_commit=[0-9a-f]{40}\n/);
});

test("the iOS build waits for the app type-check, which runs where it fits in memory", () => {
  const text = readFileSync(
    new URL("../.github/workflows/mobile-release.yml", import.meta.url),
    "utf8",
  );
  const job = text.slice(
    text.indexOf("  ios-types:"),
    text.indexOf("[plan, checks, ios-number, ios-types]"),
  );
  assert.ok(job.includes("runs-on: ubuntu-24.04"));
  const server = job.indexOf("tsc -p tsconfig.server.json");
  assert.ok(
    server > 0 &&
      server < job.indexOf("npm run typecheck --workspace=@getpaseo/app"),
  );
  assert.ok(text.includes("needs: [plan, checks, ios-number, ios-types]"));
});

test("the Android Metro bundle gets the reviewed 8 GiB heap from the packager, not the workflow", async () => {
  const { readFileSync } = await import("node:fs");
  const text = readFileSync(
    new URL("./package-foundation-android.mjs", import.meta.url),
    "utf8",
  );
  assert.match(text, /NODE_OPTIONS: '--max-old-space-size=8192'/);
});

test("the desktop launcher is committed executable, so the packaged app can run it", () => {
  const entry = spawnSync(
    "git",
    ["ls-files", "-s", "app/packages/desktop/bin/paseo"],
    { encoding: "utf8" },
  );
  assert.match(entry.stdout, /^100755 /);
});

test("the Linux desktop export has the heap and worker limit its web bundle needs", async () => {
  const { readFileSync } = await import("node:fs");
  const text = readFileSync(
    new URL(
      "../.github/workflows/foundation-desktop-release.yml",
      import.meta.url,
    ),
    "utf8",
  );
  assert.ok(text.includes("NODE_OPTIONS: '--max-old-space-size=8192'"));
  assert.ok(text.includes("LYRE_DESKTOP_EXPORT_MAX_WORKERS: '2'"));
});

test("post-build verification admits exactly the reviewed native module output folders", () => {
  const text = readFileSync(
    new URL("./lib/foundation-android-candidate.mjs", import.meta.url),
    "utf8",
  );
  const block = text.slice(
    text.indexOf("const moduleOutputRoots"),
    text.indexOf("function verifyModuleOutput"),
  );
  const roots = [
    ...block.matchAll(
      /(?:modules\/([a-z-]+)|app\/packages\/([a-z-]+))\/android\/(build|\.cxx)/g,
    ),
  ].map((match) => `${match[1] ?? match[2]}/${match[3]}`);
  assert.deepEqual(roots.sort(), [
    "amble-client-preview/build",
    "amble-wake/build",
    "amble-watch-companion/build",
    "expo-two-way-audio/build",
    "paseo-compression/build",
    "paseo-diff-prototype/.cxx",
    "paseo-diff-prototype/build",
    "paseo-display-metrics/build",
    "paseo-hardware-keyboard/build",
    "paseo-native-trace/build",
    "paseo-press-feedback/build",
    "paseo-saved-state/build",
    "paseo-scroll/build",
    "paseo-terminal/build",
    "paseo-window-layout/build",
    "react-native-enriched-markdown/build",
  ]);
});

test("the signed Mac desktop build limits export workers and raises the heap", () => {
  const workflow = readFileSync(
    ".github/workflows/foundation-macos-test.yml",
    "utf8",
  );
  const start = workflow.indexOf("name: Build Developer ID signed DMG and ZIP");
  assert.ok(start >= 0);
  const step = workflow.slice(start, workflow.indexOf("name: Notarize", start));
  assert.ok(step.includes("NODE_OPTIONS: '--max-old-space-size=8192'"));
  assert.ok(step.includes("LYRE_DESKTOP_EXPORT_MAX_WORKERS: '2'"));
});

test("the iOS app type-check runs single-threaded to stay within the runner memory", () => {
  const workflow = readFileSync(".github/workflows/mobile-release.yml", "utf8");
  assert.ok(
    workflow.includes(
      "npm run typecheck --workspace=@getpaseo/app -- --singleThreaded",
    ),
  );
});

test("the Mac image helper reads the Node headers beside the running Node install", () => {
  const script = readFileSync(
    "app/packages/server/src/features/file-previews/image-input/build-native.mjs",
    "utf8",
  );
  assert.ok(
    script.includes(
      'path.resolve(path.dirname(process.execPath), "../include/node")',
    ),
  );
});

test("the mobile Android signer receives the planned release version", () => {
  const workflow = readFileSync(".github/workflows/mobile-release.yml", "utf8");
  const end = workflow.indexOf(
    "run: node scripts/sign-foundation-android.mjs\n",
  );
  const start = workflow.lastIndexOf(
    "- name: Sign and verify exact audited Android artifacts",
    end,
  );
  assert.ok(start >= 0 && end > start);
  assert.ok(
    workflow
      .slice(start, end)
      .includes("VERSION: ${{ needs.plan.outputs.version }}"),
  );
});

test("both Mac build steps let the packaging audit resolve the app modules", () => {
  const workflow = readFileSync(
    ".github/workflows/foundation-macos-test.yml",
    "utf8",
  );
  for (const name of [
    "Build unsigned private DMG and ZIP",
    "Build Developer ID signed DMG and ZIP",
  ]) {
    const start = workflow.indexOf("- name: " + name);
    assert.ok(start >= 0);
    const step = workflow.slice(start, workflow.indexOf("run: |", start));
    assert.ok(
      step.includes("NODE_PATH: ${{ github.workspace }}/app/node_modules"),
      name,
    );
  }
});

test("the Windows candidate build gets the web export memory settings", () => {
  const text = readFileSync(
    new URL(
      "../.github/workflows/foundation-windows-test.yml",
      import.meta.url,
    ),
    "utf8",
  );
  assert.ok(text.includes("NODE_OPTIONS: '--max-old-space-size=8192'"));
  assert.ok(text.includes("LYRE_DESKTOP_EXPORT_MAX_WORKERS: '2'"));
});

test("the packaged image smoke uses the long form of the temporary directory", () => {
  const smoke = readFileSync(
    "app/packages/desktop/e2e/packaged-image-smoke.js",
    "utf8",
  );
  assert.ok(
    smoke.includes(
      "const temporaryParent = fs.realpathSync.native(os.tmpdir());",
    ),
  );
});

test("the bundled macOS Ruby is installed outside the runner home folder", () => {
  const mac = readFileSync(
    new URL("../.github/workflows/foundation-macos-test.yml", import.meta.url),
    "utf8",
  );
  assert.ok(mac.includes("ruby_prefix=/private/tmp/amble-ruby"));
  assert.ok(mac.includes('--ruby-dir "$ruby_prefix"'));
  assert.ok(!mac.includes('$RUNNER_TEMP/amble-ruby"'));
});

test("the macOS legal audit requires the same notices as the other desktop audits", async () => {
  const { legalNames } = await import("./lib/foundation-desktop-candidate.mjs");
  const mac = readFileSync(
    new URL("../.github/workflows/foundation-macos-test.yml", import.meta.url),
    "utf8",
  );
  const listed = mac.split("const names = [")[1].split("].sort();")[0];
  assert.deepEqual(
    listed
      .split(",")
      .map((name) => name.slice(1, -1))
      .sort(),
    [...legalNames].sort(),
  );
});

test("the macOS notarization step hands over the key under names the script reads", () => {
  const workflow = readFileSync(
    ".github/workflows/foundation-macos-test.yml",
    "utf8",
  );
  const script = readFileSync("scripts/notarize-macos-artifacts.mjs", "utf8");
  const resolver = script.slice(
    script.indexOf("function resolveInputs"),
    script.indexOf("function requireFile"),
  );
  const exported = [...workflow.matchAll(/export ([A-Z_]*ASC_[A-Z_]+)=/g)].map(
    (match) => match[1],
  );
  assert.equal(exported.length, 3);
  for (const name of exported)
    assert.ok(resolver.includes(`'${name}'`), `${name} is not read`);
});

// Placeholder values only. No JDK, SDK or key is needed: tools are stubbed.
const secretMarker = "do-not-print-this";
const placeholderInputs = {
  ANDROID_KEYSTORE_BASE64: Buffer.from(secretMarker).toString("base64"),
  ANDROID_KEYSTORE_PASSWORD: secretMarker,
  ANDROID_KEY_PASSWORD: secretMarker,
  ANDROID_KEY_ALIAS: "lyre-upload",
  ANDROID_SIGNING_CERT_SHA256: "a".repeat(64),
};
const caught = (work) => {
  try {
    work();
  } catch (error) {
    return error;
  }
  throw new Error("Expected a failure.");
};
const line = describeSigningFailure;
const prefix = "ANDROID_SIGNING_FAILED: no signed candidate accepted. ";

function signingFixture(t) {
  const root = mkdtempSync(join(tmpdir(), "amble-signing-phases-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const input = join(root, "unsigned");
  mkdirSync(input);
  const commit = "b".repeat(40);
  const version = "0.2.4";
  const artifacts = [
    "app-release-unsigned.apk",
    "app-release.aab",
    "wear-release-unsigned.apk",
    "wear-release.aab",
  ].map(
    (name) => {
      writeFileSync(join(input, name), name);
      return {
        name,
        bytes: name.length,
        sha256: createHash("sha256").update(name).digest("hex"),
      };
    },
  );
  writeFileSync(
    join(input, "unsigned.json"),
    JSON.stringify({
      commit,
      version,
      applicationId: "net.lyrestudio.lyre",
      artifacts,
    }),
  );
  return {
    input,
    output: join(root, "signed"),
    temporary: join(root, "temporary"),
    commit,
    version,
    sdk: join(root, "sdk"),
    javaHome: join(root, "jdk"),
  };
}

test("each rejected input is named with a fixed reason and never echoed", () => {
  const base64 = placeholderInputs.ANDROID_KEYSTORE_BASE64;
  const cases = [
    [{ ANDROID_KEYSTORE_BASE64: undefined }, "keystore-base64-missing"],
    [
      { ANDROID_KEYSTORE_BASE64: `\uFEFF${base64}` },
      "keystore-base64-has-byte-order-mark",
    ],
    [
      { ANDROID_KEYSTORE_BASE64: `${base64}\n` },
      "keystore-base64-has-whitespace",
    ],
    [
      { ANDROID_KEYSTORE_BASE64: `-----BEGIN X-----${base64}` },
      "keystore-base64-has-pem-header",
    ],
    [{ ANDROID_KEYSTORE_BASE64: `"${base64}"` }, "keystore-base64-is-quoted"],
    [
      { ANDROID_KEYSTORE_BASE64: "ab-_cd" },
      "keystore-base64-uses-url-safe-alphabet",
    ],
    [
      { ANDROID_KEYSTORE_BASE64: "C:\\keys\\x" },
      "keystore-base64-has-other-characters",
    ],
    [
      { ANDROID_KEYSTORE_BASE64: "A".repeat(60_000) },
      "keystore-base64-too-long",
    ],
    [{ ANDROID_KEYSTORE_PASSWORD: "" }, "keystore-password-missing"],
    [
      { ANDROID_KEYSTORE_PASSWORD: `\uFEFF${secretMarker}` },
      "keystore-password-has-byte-order-mark-or-line-break",
    ],
    [
      { ANDROID_KEY_PASSWORD: `${secretMarker}\r\n` },
      "key-password-has-byte-order-mark-or-line-break",
    ],
    [{ ANDROID_KEY_ALIAS: "two words" }, "key-alias-malformed"],
    [
      { ANDROID_SIGNING_CERT_SHA256: "abc" },
      "certificate-fingerprint-malformed",
    ],
  ];
  for (const [change, reason] of cases) {
    const error = caught(() =>
      validateSigningInputs({ ...placeholderInputs, ...change }),
    );
    assert.equal(error.reason, reason);
    const detail = reason.endsWith("line-break")
      ? " " +
        describeCharacterClasses(
          { ...placeholderInputs, ...change }[
            reason.startsWith("key-")
              ? "ANDROID_KEY_PASSWORD"
              : "ANDROID_KEYSTORE_PASSWORD"
          ],
        )
      : "";
    assert.equal(
      line(error),
      `${prefix}phase=startup reason=${reason}${detail}`,
    );
  }
});

test("a password with a bad character reports its class and length, never its text", () => {
  const cases = [
    ["\uFEFF", "found=byte-order-mark", "start"],
    ["\r\n", "found=carriage-return+line-feed", "end"],
    ["\n", "found=line-feed", "end"],
    ["\r", "found=carriage-return", "end"],
    [" \n", "found=line-feed+other-whitespace", "end"],
  ];
  for (const [extra, found, where] of cases) {
    const value = extra.startsWith("\uFEFF")
      ? `${extra}${secretMarker}`
      : `${secretMarker}${extra}`;
    for (const name of ["ANDROID_KEYSTORE_PASSWORD", "ANDROID_KEY_PASSWORD"]) {
      const error = caught(() =>
        validateSigningInputs({ ...placeholderInputs, [name]: value }),
      );
      const text = describeSigningFailure(error);
      assert.match(
        text,
        new RegExp(
          `${found.replace("+", "\\+")} length=${value.length} where=${where}$`,
        ),
      );
      assert.ok(
        !text.includes(secretMarker),
        "the message must not contain the secret",
      );
      assert.ok(
        !text.includes(value.trim()),
        "the message must not contain any secret text",
      );
    }
  }
  assert.equal(
    describeCharacterClasses("abc"),
    "found=none length=3 where=inside",
  );
  assert.equal(
    describeCharacterClasses("a\tb\n"),
    "found=line-feed+other-whitespace length=4 where=end",
  );
});

test("signing failures name the phase that stopped", (t) => {
  const options = signingFixture(t);
  const sign = (
    change,
    env = placeholderInputs,
    run = () => ({ status: 1, stdout: secretMarker }),
  ) => line(caught(() => signAndroid({ ...options, ...change }, env, run)));
  assert.equal(
    sign({}, { ...placeholderInputs, ANDROID_KEYSTORE_BASE64: "not base64" }),
    `${prefix}phase=inputs reason=keystore-base64-has-whitespace`,
  );
  assert.equal(
    sign({ version: "next" }),
    `${prefix}phase=release-identity reason=version-unsupported`,
  );
  assert.equal(
    sign({ commit: "c".repeat(40) }),
    `${prefix}phase=unsigned-artifacts reason=receipt-commit-differs`,
  );
  assert.equal(
    sign({ input: join(options.input, "absent") }),
    `${prefix}phase=unsigned-artifacts reason=ENOENT`,
  );
  const tools = [
    [{ error: { code: "ENOENT" } }, "tool-not-found"],
    [
      { status: 1, stdout: "keytool error: keystore password was incorrect" },
      "keystore-password-rejected",
    ],
    [
      {
        status: 1,
        stdout: `keytool error: Alias <${secretMarker}> does not exist`,
      },
      "alias-not-found",
    ],
    [
      { status: 1, stderr: "java.security.UnrecoverableKeyException" },
      "key-password-rejected",
    ],
    [
      { status: 1, stdout: "DerInputStream.getLength(): lengthTag=109" },
      "not-a-keystore",
    ],
    [{ status: 1, stderr: secretMarker }, "tool-exit-nonzero"],
  ];
  for (const [result, reason] of tools) {
    const message = sign({}, placeholderInputs, () => result);
    assert.equal(message, `${prefix}phase=keystore reason=${reason}`);
    assert.ok(!message.includes(secretMarker));
    assert.equal(existsSync(options.temporary), false);
    assert.equal(existsSync(options.output), false);
  }
});

test("an unknown error reports no message text", () => {
  const error = Object.assign(new Error(secretMarker), { code: secretMarker });
  assert.equal(line(error), `${prefix}phase=startup reason=unexpected`);
});

test("the keystore check stops on the same input rules and removes its workspace", (t) => {
  const { temporary, javaHome } = signingFixture(t);
  const check = (env) =>
    line(
      caught(() =>
        checkAndroidKeystore({ temporary, javaHome }, env, () => ({
          status: 1,
        })),
      ),
    );
  assert.equal(
    check({ ...placeholderInputs, ANDROID_KEY_ALIAS: "" }),
    `${prefix}phase=inputs reason=key-alias-missing`,
  );
  assert.equal(
    check(placeholderInputs),
    `${prefix}phase=keystore reason=tool-exit-nonzero`,
  );
  assert.equal(existsSync(temporary), false);
});

// Runs the real signer with the real JDK and build tools on synthetic packages and a
// disposable key made here. It reads no release credential. Needs JAVA_HOME and
// ANDROID_HOME with build-tools 36.0.0 and platform android-36.
function rehearseSigning(t) {
  const javaHome = process.env.JAVA_HOME;
  const sdk = process.env.ANDROID_HOME;
  assert.ok(javaHome && sdk, "Set JAVA_HOME and ANDROID_HOME.");
  const root = mkdtempSync(join(tmpdir(), "amble-signing-rehearsal-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const exe = process.platform === "win32" ? ".exe" : "";
  const tool = (name) => join(javaHome, "bin", name + exe);
  const password = "disposable-test-password";
  const run = (command, args) => {
    const result = spawnSync(command, args, {
      env: { ...process.env, TEST_PASSWORD: password },
      windowsHide: true,
    });
    assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
    return result.stdout;
  };
  // The release key's shape: RSA 4096 in PKCS12.
  const key = join(root, "test-key.p12");
  const entry = [
    "-alias",
    "disposable-upload",
    "-keystore",
    key,
    "-storepass:env",
    "TEST_PASSWORD",
  ];
  run(tool("keytool"), [
    "-genkeypair",
    ...entry,
    "-keyalg",
    "RSA",
    "-keysize",
    "4096",
    "-sigalg",
    "SHA256withRSA",
    "-validity",
    "3650",
    "-dname",
    "CN=Disposable Amble Signing Test",
    "-storetype",
    "PKCS12",
  ]);
  const cert = new X509Certificate(
    run(tool("keytool"), ["-exportcert", ...entry]),
  );

  const input = join(root, "unsigned");
  mkdirSync(input);
  const manifest = join(root, "AndroidManifest.xml");
  writeFileSync(
    manifest,
    '<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="org.ambleai.signingfixture" android:versionCode="1" android:versionName="0.1.1"><uses-sdk android:minSdkVersion="29" android:targetSdkVersion="36"/><application android:hasCode="false"/></manifest>',
  );
  run(join(sdk, "build-tools/36.0.0", `aapt2${exe}`), [
    "link",
    "-I",
    join(sdk, "platforms/android-36/android.jar"),
    "--manifest",
    manifest,
    "-o",
    join(input, "app-release-unsigned.apk"),
  ]);
  // A JAR exercises the AAB signing mechanics; it is not a valid Android App Bundle.
  const content = join(root, "bundle");
  mkdirSync(join(content, "base", "root", "META-INF"), { recursive: true });
  writeFileSync(join(content, "base", "payload.txt"), "synthetic payload");
  writeFileSync(join(content, "base", "root", "META-INF", "a.version"), "1");
  run(tool("jar"), [
    "--create",
    "--file",
    join(input, "app-release.aab"),
    "-C",
    content,
    ".",
  ]);
  for (const [from, to] of [
    ["app-release-unsigned.apk", "wear-release-unsigned.apk"],
    ["app-release.aab", "wear-release.aab"],
  ])
    writeFileSync(join(input, to), readFileSync(join(input, from)));
  const commit = "a".repeat(40);
  const version = "0.1.1";
  const artifacts = [
    "app-release-unsigned.apk",
    "app-release.aab",
    "wear-release-unsigned.apk",
    "wear-release.aab",
  ].map(
    (name) => {
      const data = readFileSync(join(input, name));
      return {
        name,
        bytes: data.length,
        sha256: createHash("sha256").update(data).digest("hex"),
      };
    },
  );
  writeFileSync(
    join(input, "unsigned.json"),
    JSON.stringify({
      commit,
      version,
      applicationId: "net.lyrestudio.lyre",
      artifacts,
    }),
  );

  const env = {
    ...process.env,
    ANDROID_KEYSTORE_BASE64: readFileSync(key).toString("base64"),
    ANDROID_KEYSTORE_PASSWORD: password,
    ANDROID_KEY_PASSWORD: password,
    ANDROID_KEY_ALIAS: "disposable-upload",
    ANDROID_SIGNING_CERT_SHA256: cert.fingerprint256,
  };
  const options = {
    input,
    output: join(root, "signed"),
    temporary: join(root, "secret-temp"),
    commit,
    version,
    sdk,
    javaHome,
  };
  const keyOnly = { temporary: join(root, "check-temp"), javaHome };
  checkAndroidKeystore(keyOnly, env);
  assert.deepEqual(
    signAndroid(options, env).map((file) => file.name),
    ["android-arm64.apk", "android-arm64.aab", "wear-os.apk", "wear-os.aab"].map(
      (suffix) => `Amble-Foundation-${version}-${suffix}`,
    ),
  );
  assert.equal(existsSync(options.temporary), false);

  const rejected = {
    ...options,
    output: join(root, "rejected"),
    temporary: join(root, "rejected-temp"),
  };
  const cases = [
    [
      { ANDROID_KEYSTORE_PASSWORD: "wrong-password" },
      "keystore-password-rejected",
    ],
    [{ ANDROID_KEY_ALIAS: "absent-alias" }, "alias-not-found"],
    [{ ANDROID_SIGNING_CERT_SHA256: "b".repeat(64) }, "certificate-differs"],
    [
      {
        ANDROID_KEYSTORE_BASE64:
          Buffer.from("not a keystore").toString("base64"),
      },
      "not-a-keystore",
    ],
  ];
  for (const [change, reason] of cases) {
    for (const work of [
      () => signAndroid(rejected, { ...env, ...change }),
      () => checkAndroidKeystore(keyOnly, { ...env, ...change }),
    ]) {
      assert.throws(work, (error) => {
        assert.ok(
          describeSigningFailure(error).endsWith(
            `phase=keystore reason=${reason}`,
          ),
          describeSigningFailure(error),
        );
        return true;
      });
    }
  }
  // PKCS12 lets keytool open the certificate with a wrong key password; signing refuses it.
  const wrongKey = { ...env, ANDROID_KEY_PASSWORD: "wrong-password" };
  for (const [work, phase] of [
    [() => checkAndroidKeystore(keyOnly, wrongKey), "keystore"],
    [() => signAndroid(rejected, wrongKey), "apk-sign"],
  ]) {
    assert.throws(work, (error) => {
      assert.ok(
        describeSigningFailure(error).endsWith(
          `phase=${phase} reason=key-password-rejected`,
        ),
        describeSigningFailure(error),
      );
      return true;
    });
  }
  assert.equal(existsSync(keyOnly.temporary), false);
  assert.equal(existsSync(rejected.temporary), false);
  assert.equal(existsSync(rejected.output), false);
}

// Registered only on request, because it needs a JDK and the Android SDK.
if (process.env.AMBLE_SIGNING_REHEARSAL === "1")
  test(
    "real tools sign with a disposable key and name each rejection",
    rehearseSigning,
  );

test("an Android-only mobile release skips every iOS job and the store submission", () => {
  const text = readFileSync(
    new URL("../.github/workflows/mobile-release.yml", import.meta.url),
    "utf8",
  );
  const condition = (job) => {
    const body = text
      .split(new RegExp(`^  ${job}:$`, "m"))[1]
      ?.split(/^  [a-z0-9-]+:$/m)[0];
    assert.ok(body, `${job} is in the workflow`);
    return /^    if: (.*)$/m.exec(body)?.[1] ?? "";
  };
  assert.match(text, /^      android_only:$/m);
  for (const job of [
    "ios-number",
    "ios-types",
    "ios",
    "testflight",
    "store-submission",
  ])
    assert.ok(
      condition(job).includes("inputs.android_only != true"),
      `${job} skips for android_only`,
    );
  for (const job of [
    "checks",
    "android-code",
    "android-key",
    "android-build",
    "android-sign",
    "android-internal",
  ])
    assert.ok(
      !condition(job).includes("android_only"),
      `${job} still runs for android_only`,
    );
});

test("a version bump keeps the Watch app and leaves App Review to an explicit opt-in", () => {
  const text = readFileSync(
    new URL("../.github/workflows/mobile-release.yml", import.meta.url),
    "utf8",
  ).replace(/\r\n/g, "\n");
  assert.match(
    text,
    /^      watch_companion:\n        description: [^\n]+\n        type: boolean\n        default: true$/m,
  );
  assert.ok(
    text.includes(
      "      LYRE_WATCH_COMPANION: ${{ (github.event_name == 'push' || inputs.watch_companion) && '1' || '' }}\n",
    ),
  );
  for (const secret of [
    "IOS_WATCH_APP_STORE_PROFILE_BASE64",
    "IOS_WATCH_WIDGETS_APP_STORE_PROFILE_BASE64",
  ])
    assert.ok(
      text.includes(
        `          ${secret}: \${{ env.LYRE_WATCH_COMPANION == '1' && secrets.${secret} || '' }}\n`,
      ),
      secret,
    );
  assert.ok(
    text.includes(
      "      - name: Submit the TestFlight build for App Review\n        if: vars.IOS_APP_REVIEW == 'submit' && inputs.skip_ios_review != true\n",
    ),
  );
});

test("iPhone widgets ship in normal release builds and a hand run can turn them off", () => {
  const text = readFileSync(
    new URL("../.github/workflows/mobile-release.yml", import.meta.url),
    "utf8",
  );
  assert.match(
    text,
    /^      home_widgets:\n        description: [^\n]+\n        type: boolean\n        default: true$/m,
  );
  assert.ok(
    text.includes(
      "      LYRE_WIDGETS: ${{ (github.event_name == 'push' || inputs.home_widgets) && '1' || '' }}\n",
    ),
  );
  const reads = text.match(/secrets\.IOS_WIDGETS_APP_STORE_PROFILE_BASE64/g) ?? [];
  assert.equal(reads.length, 1);
  assert.ok(
    text.includes(
      "          IOS_WIDGETS_APP_STORE_PROFILE_BASE64: ${{ (github.event_name == 'push' || inputs.home_widgets) && secrets.IOS_WIDGETS_APP_STORE_PROFILE_BASE64 || '' }}\n",
    ),
  );
  const install = text.indexOf("run: python3 scripts/apple-signing.py install");
  const step = text.lastIndexOf("- name: Import the App Store distribution signer", install);
  assert.ok(step >= 0 && text.indexOf("IOS_WIDGETS_APP_STORE_PROFILE_BASE64", step) < install);

  const configure = readFileSync(
    new URL("../config/apple/configure-ios.rb", import.meta.url),
    "utf8",
  );
  const block = configure.slice(configure.indexOf("widgets_targets = "));
  assert.ok(block.startsWith("widgets_targets = project.targets.select { |item| item.name == 'AmbleWidgets' }"));
  assert.ok(block.includes("if ENV['LYRE_WIDGETS'] == '1'"));
  assert.ok(block.includes("widgets_profile = (settings['widgets'] || {})[widgets_bundle_id]"));
  for (const setting of [
    "'CODE_SIGN_STYLE' => 'Manual'",
    "'PROVISIONING_PROFILE_SPECIFIER' => widgets_profile",
    "'CURRENT_PROJECT_VERSION' => settings.fetch('buildNumber')",
    "'MARKETING_VERSION' => display_version",
  ])
    assert.ok(block.includes(setting), setting);
});

test("Siri Call a Bot ships in iOS releases while CallKit stays off", () => {
  const text = readFileSync(
    new URL("../.github/workflows/mobile-release.yml", import.meta.url),
    "utf8",
  );
  assert.ok(text.includes("      LYRE_BOT_CALLS: '1'\n"));
  assert.equal(text.includes("LYRE_BOT_CALLKIT"), false);
  const product = readFileSync(new URL("../app/packages/app/amble-product.cjs", import.meta.url), "utf8");
  assert.ok(product.includes('env.LYRE_BOT_CALLKIT === "1"'));
});

test("the share sheet ships in normal releases with its profile and all shared content types", () => {
  const workflow = readFileSync(new URL("../.github/workflows/mobile-release.yml", import.meta.url), "utf8");
  assert.ok(workflow.includes("      LYRE_SHARE_IN: '1'\n"));
  assert.ok(
    workflow.includes(
      "          IOS_SHARE_EXTENSION_APP_STORE_PROFILE_BASE64: ${{ env.LYRE_SHARE_IN == '1' && secrets.IOS_SHARE_EXTENSION_APP_STORE_PROFILE_BASE64 || '' }}\n",
    ),
  );
  const config = readFileSync(new URL("../app/packages/app/app.config.js", import.meta.url), "utf8");
  assert.match(config, /NSExtensionActivationSupportsText: true/);
  assert.match(config, /NSExtensionActivationSupportsWebURLWithMaxCount: 1/);
  assert.match(config, /NSExtensionActivationSupportsFileWithMaxCount: 10/);
  assert.ok(config.includes('androidIntentFilters: ["*/*"]'));
  const signer = readFileSync(new URL("./apple-signing.py", import.meta.url), "utf8");
  assert.match(signer, /SHARE_EXTENSION_PROFILE_SECRET = "IOS_SHARE_EXTENSION_APP_STORE_PROFILE_BASE64"/);
  assert.match(signer, /def install_share_extension_profile/);
});

test("the iOS payload audit expects the app's own permission wording", async () => {
  const { iosUsageDescriptions } = await import("./audit-foundation-ios-payload.mjs");
  const config = readFileSync(
    new URL("../app/packages/app/app.config.js", import.meta.url),
    "utf8",
  );
  const purpose = (name) =>
    new RegExp(`const ${name} =\\s*"([^"]+)";`).exec(config)?.[1]?.replaceAll("$(PRODUCT_NAME)", "Amble");
  assert.equal(iosUsageDescriptions.NSCameraUsageDescription, purpose("cameraPurpose"));
  assert.equal(iosUsageDescriptions.NSMicrophoneUsageDescription, purpose("microphonePurpose"));
});

test("the iOS payload audit accepts an extension's own profile and nothing deeper", () => {
  const audit = readFileSync(
    new URL("./audit-foundation-ios-payload.mjs", import.meta.url),
    "utf8",
  );
  const source = /const extensionProfile = \/(.+)\/\.test\(relative\);/.exec(audit)?.[1];
  assert.ok(source);
  const pattern = new RegExp(source);
  assert.ok(pattern.test("PlugIns/AmbleWidgets.appex/embedded.mobileprovision"));
  assert.ok(pattern.test("PlugIns/ShareExtension.appex/embedded.mobileprovision"));
  assert.ok(!pattern.test("PlugIns/AmbleWidgets.appex/nested/embedded.mobileprovision"));
  assert.ok(!pattern.test("Frameworks/x.framework/embedded.mobileprovision"));
  assert.ok(!pattern.test("PlugIns/AmbleWidgets.appex/stray.mobileprovision"));
});

test("the reusable Android release enables share-in through the sanitized Play build environment", async () => {
  const workflow = readFileSync(
    new URL("../.github/workflows/foundation-android-build.yml", import.meta.url),
    "utf8",
  );
  assert.match(workflow, /^      LYRE_SHARE_IN: '1'$/m);
  const { engineeringEnvironment } = await import("./package-foundation-android.mjs");
  const options = { evidence: "candidate", distribution: "play" };
  const ambient = {
    LYRE_SHARE_IN: "1",
    EXPO_PUBLIC_SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co",
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_" + "a".repeat(32),
  };
  assert.equal(engineeringEnvironment(options, ambient).LYRE_SHARE_IN, "1");
  assert.equal(
    engineeringEnvironment(options, { ...ambient, LYRE_SHARE_IN: "0" }).LYRE_SHARE_IN,
    undefined,
  );
  assert.equal(
    engineeringEnvironment({ ...options, distribution: "fdroid" }, ambient).LYRE_SHARE_IN,
    undefined,
  );
});

test("mobile release jobs supply the Google sign-in client ID, which is not committed", () => {
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  assert.doesNotMatch(read("app/packages/app/eas.json"), /googleusercontent/);
  assert.doesNotMatch(read("scripts/package-foundation-android.mjs"), /eas\.json'\), 'utf8'/);
  const build = read(".github/workflows/foundation-android-build.yml");
  assert.match(build, /environment: mobile-clients/);
  assert.match(
    build,
    /EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: \$\{\{ secrets\.AMBLE_GOOGLE_WEB_CLIENT_ID \}\}\s+run: node scripts\/foundation-non-apple-release\.mjs android-build/,
  );
  // Only the phone app signs in. The Wear OS APK beside it has no app config to read.
  assert.match(build, /unzip -p "\$ANDROID_UNSIGNED\/app-release-unsigned\.apk" assets\/app\.config/);
  assert.doesNotMatch(build, /"\$ANDROID_UNSIGNED"\/\*\.apk/);
  const workflow = read(".github/workflows/mobile-release.yml");
  for (const step of [
    "Generate the iOS project with locked pods",
    "Archive and export App Store IPA without uploading",
    "Verify the exact exported app and stage only the IPA",
  ]) {
    const start = workflow.indexOf(`- name: ${step}`);
    assert.match(
      workflow.slice(start, workflow.indexOf("- name:", start + 1)),
      /secrets\.AMBLE_GOOGLE_WEB_CLIENT_ID/,
      step,
    );
  }
});

// A stored-entry ZIP and a one-segment arm64 ELF are enough for the Wear OS payload audit.
function storedZip(file, entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [entryName, data] of entries) {
    const name = Buffer.from(entryName);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt32LE(crc32(data), 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, name, data);
    centrals.push(central, name);
    offset += 30 + name.length + data.length;
  }
  const directory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  writeFileSync(file, Buffer.concat([...locals, directory, end]));
}

function arm64Library(alignment = 16384) {
  const bytes = Buffer.alloc(120);
  bytes.set([0x7f, 69, 76, 70, 2, 1, 1]);
  bytes.writeUInt16LE(183, 18);
  bytes.writeBigUInt64LE(64n, 32);
  bytes.writeUInt16LE(56, 54);
  bytes.writeUInt16LE(1, 56);
  bytes.writeUInt32LE(1, 64);
  bytes.writeUInt32LE(5, 68);
  bytes.writeBigUInt64LE(120n, 96);
  bytes.writeBigUInt64LE(120n, 104);
  bytes.writeBigUInt64LE(BigInt(alignment), 112);
  return bytes;
}

test("the Wear OS app may carry AndroidX's path library and no other native code", () => {
  const root = mkdtempSync(join(tmpdir(), "amble-wear-audit-"));
  const audit = (kind, name, data = arm64Library()) => {
    const file = join(root, `wear.${kind}`);
    storedZip(file, [[name, data]]);
    return auditWearPayload(file, kind);
  };
  const library = "lib/arm64-v8a/libandroidx.graphics.path.so";
  try {
    assert.equal(audit("aab", `base/${library}`).files, 1);
    for (const name of [
      "base/lib/arm64-v8a/libother.so",
      "base/lib/arm64-v8a/extra/libandroidx.graphics.path.so",
      "base/assets/libandroidx.graphics.path.so",
      library,
    ])
      assert.throws(() => audit("aab", name), /Excluded Wear OS payload input/);
    assert.throws(() => audit("aab", `base/${library}`, arm64Library(4096)), /16 KB aligned/);
    assert.throws(() => audit("apk", library), /ZIP alignment is not 16 KB/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
