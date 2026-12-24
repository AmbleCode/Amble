const assert = require("node:assert/strict");
const path = require("node:path");
const test = require("node:test");
const { execFileSync } = require("node:child_process");
const appRoot = path.resolve(__dirname, "..");
const original = process.env.AMBLE_SAFETY_REPORTS_ENABLED;
test.after(() => {
  if (original === undefined) delete process.env.AMBLE_SAFETY_REPORTS_ENABLED;
  else process.env.AMBLE_SAFETY_REPORTS_ENABLED = original;
});
for (const variant of ["production", "development"]) {
  for (const flag of [undefined, "false", "TRUE", "0", "true"]) {
    test(`${variant} phone/web/Electron configuration with ${flag} follows the public-build rule`, () => {
      if (flag === undefined) delete process.env.AMBLE_SAFETY_REPORTS_ENABLED;
      else process.env.AMBLE_SAFETY_REPORTS_ENABLED = flag;
      const previous = process.env.APP_VARIANT;
      process.env.APP_VARIANT = variant;
      try {
        const value = execFileSync(
          process.execPath,
          [
            "-e",
            "const { getConfig } = require('@expo/config'); process.stdout.write(JSON.stringify(getConfig(process.cwd(), { skipPlugins: true }).exp.extra.ambleSafetyReportsEnabled));",
          ],
          { cwd: appRoot, env: { ...process.env }, encoding: "utf8", windowsHide: true },
        );
        // Public (production) builds always expose reporting; receiver checks authorize delivery.
        // Development stays opt-in through the flag.
        assert.equal(JSON.parse(value), variant === "production" || flag === "true");
      } finally {
        if (previous === undefined) delete process.env.APP_VARIANT;
        else process.env.APP_VARIANT = previous;
      }
    });
  }
}
test("packaged EAS profiles declare reporting: on for public builds, off for development", () => {
  const { build } = require("../eas.json");
  for (const profile of Object.values(build)) {
    const env = profile.extends ? build[profile.extends].env : profile.env;
    assert.equal(
      env.AMBLE_SAFETY_REPORTS_ENABLED,
      env.APP_VARIANT === "production" ? "true" : "false",
    );
  }
});
