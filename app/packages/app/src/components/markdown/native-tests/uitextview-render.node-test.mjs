import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const nativeDirectory =
  process.env.AMBLE_UITEXTVIEW_TEST_SOURCE ??
  fileURLToPath(
    new URL("../../../../../../node_modules/react-native-uitextview/ios/", import.meta.url),
  );
const skip = process.platform !== "darwin" ? "UIKit/Simulator requires macOS" : false;

test(
  "UIKit applies complete text, geometry and selection without a parent redraw",
  { skip },
  () => {
    const simulator = process.env.AMBLE_IOS_SIMULATOR_UDID;
    assert.ok(
      simulator,
      "Set AMBLE_IOS_SIMULATOR_UDID to an explicitly reserved, booted iOS simulator",
    );
    const directory = mkdtempSync(path.join(tmpdir(), "amble-uitextview-render-"));
    const bundleId = `net.lyrestudio.uitextviewtest.p${process.pid}`;
    let installed = false;
    function run(args, timeout = 60_000) {
      const result = spawnSync("xcrun", args, {
        encoding: "utf8",
        timeout,
        maxBuffer: 8 * 1024 * 1024,
      });
      assert.ifError(result.error);
      assert.equal(result.status, 0, result.stdout + result.stderr);
      return result.stdout + result.stderr;
    }
    try {
      const devices = JSON.parse(run(["simctl", "list", "devices", "booted", "--json"]));
      assert.ok(
        Object.entries(devices.devices).some(
          ([runtime, entries]) =>
            runtime.includes("iOS") && entries.some((device) => device.udid === simulator),
        ),
        "The selected iOS simulator must already be booted; this test never boots or shuts down devices",
      );
      const source = readFileSync(path.join(nativeDirectory, "RNUITextView.mm"), "utf8").replace(
        /^#import .*$/gm,
        "",
      );
      const fixture = readFileSync(
        new URL("uitextview-render.mm", import.meta.url),
        "utf8",
      ).replace("// INSERT_NATIVE_VIEW", source);
      const file = path.join(directory, "render.mm");
      writeFileSync(file, fixture);
      const app = path.join(directory, "TextTest.app");
      mkdirSync(app);
      writeFileSync(
        path.join(app, "Info.plist"),
        `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${bundleId}</string>
<key>CFBundleExecutable</key><string>TextTest</string>
<key>CFBundleName</key><string>TextTest</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>LSRequiresIPhoneOS</key><true/>
<key>MinimumOSVersion</key><string>15.0</string>
</dict></plist>
`,
      );
      const sdk = run(["--sdk", "iphonesimulator", "--show-sdk-path"]).trim();
      const architecture = process.arch === "arm64" ? "arm64" : "x86_64";
      run([
        "--sdk",
        "iphonesimulator",
        "clang++",
        "-std=c++17",
        "-fobjc-arc",
        "-isysroot",
        sdk,
        "-target",
        `${architecture}-apple-ios15.0-simulator`,
        "-framework",
        "UIKit",
        "-framework",
        "Foundation",
        file,
        "-o",
        path.join(app, "TextTest"),
      ]);
      run(["simctl", "install", simulator, app]);
      installed = true;
      const output = run(["simctl", "launch", "--console", simulator, bundleId]);
      assert.match(output, /AMBLE_UITEXTVIEW_PASS 8/, output);
      assert.doesNotMatch(output, /AMBLE_UITEXTVIEW_FAIL/, output);
    } finally {
      try {
        if (installed) run(["simctl", "uninstall", simulator, bundleId]);
      } finally {
        assert.equal(path.dirname(directory), path.resolve(tmpdir()));
        assert.ok(path.basename(directory).startsWith("amble-uitextview-render-"));
        rmSync(directory, { recursive: true, force: true });
      }
    }
  },
);
