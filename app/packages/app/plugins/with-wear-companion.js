const fs = require("node:fs");
const path = require("node:path");
const {
  withFinalizedMod,
  withProjectBuildGradle,
  withSettingsGradle,
} = require("expo/config-plugins");

// Play takes each version code once per app, across the phone and watch releases.
const WEAR_VERSION_OFFSET = 1_000_000_000;
const COMPOSE_CLASSPATH =
  "classpath(\"org.jetbrains.kotlin:compose-compiler-gradle-plugin:${findProperty('android.kotlinVersion') ?: '2.1.20'}\")";

function wearVersionCode(phoneVersionCode) {
  if (
    !Number.isSafeInteger(phoneVersionCode) ||
    phoneVersionCode <= 0 ||
    phoneVersionCode >= WEAR_VERSION_OFFSET
  )
    throw new Error("WEAR_CONFIGURATION: A release Android versionCode is required.");
  return WEAR_VERSION_OFFSET + phoneVersionCode;
}

function addWearModule(contents) {
  return contents.includes("include ':wear'")
    ? contents
    : `${contents.trimEnd()}\ninclude ':wear'\n`;
}

function addComposeCompiler(contents) {
  if (contents.includes("compose-compiler-gradle-plugin")) return contents;
  if (!/dependencies\s*\{/.test(contents))
    throw new Error("WEAR_CONFIGURATION: No buildscript dependencies in build.gradle.");
  return contents.replace(/dependencies\s*\{/, (block) => `${block}\n    ${COMPOSE_CLASSPATH}`);
}

function wearBuildGradle(template, { applicationId, versionCode, versionName }) {
  if (!/^[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)+$/.test(applicationId ?? ""))
    throw new Error("WEAR_CONFIGURATION: An application identifier is required.");
  return template
    .replace("__APPLICATION_ID__", applicationId)
    .replace("__VERSION_CODE__", String(wearVersionCode(versionCode)))
    .replace("__VERSION_NAME__", String(versionName).replace(/[^0-9A-Za-z.+-]/g, ""));
}

/** Copies wearos/ to android/wear and gives it the phone app's identity and launcher icon. */
function writeWearProject(projectRoot, platformRoot, identity) {
  const target = path.join(platformRoot, "wear");
  fs.rmSync(path.join(target, "src"), { recursive: true, force: true });
  fs.cpSync(path.join(projectRoot, "wearos"), target, { recursive: true });
  const gradle = path.join(target, "build.gradle");
  fs.writeFileSync(gradle, wearBuildGradle(fs.readFileSync(gradle, "utf8"), identity));
  const res = path.join(platformRoot, "app", "src", "main", "res");
  for (const folder of fs.readdirSync(res)) {
    if (!folder.startsWith("mipmap-")) continue;
    fs.cpSync(path.join(res, folder), path.join(target, "src", "main", "res", folder), {
      recursive: true,
    });
  }
  // Adaptive icons point at this color.
  const colors = path.join(res, "values", "colors.xml");
  if (!fs.existsSync(colors)) return;
  const background = /<color name="iconBackground">[^<]*<\/color>/.exec(
    fs.readFileSync(colors, "utf8"),
  );
  if (background)
    fs.writeFileSync(
      path.join(target, "src", "main", "res", "values", "colors.xml"),
      `<resources>\n  ${background[0]}\n</resources>\n`,
    );
}

function withWearCompanion(config) {
  config = withSettingsGradle(config, (modConfig) => {
    modConfig.modResults.contents = addWearModule(modConfig.modResults.contents);
    return modConfig;
  });
  config = withProjectBuildGradle(config, (modConfig) => {
    modConfig.modResults.contents = addComposeCompiler(modConfig.modResults.contents);
    return modConfig;
  });
  // Last, so the launcher icons already exist.
  return withFinalizedMod(config, [
    "android",
    (modConfig) => {
      writeWearProject(modConfig.modRequest.projectRoot, modConfig.modRequest.platformProjectRoot, {
        applicationId: modConfig.android?.package,
        versionCode: modConfig.android?.versionCode,
        versionName: modConfig.version,
      });
      return modConfig;
    },
  ]);
}

module.exports = withWearCompanion;
module.exports.addComposeCompiler = addComposeCompiler;
module.exports.addWearModule = addWearModule;
module.exports.wearBuildGradle = wearBuildGradle;
module.exports.wearVersionCode = wearVersionCode;
module.exports.writeWearProject = writeWearProject;
