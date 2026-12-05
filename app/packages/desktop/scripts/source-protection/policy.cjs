const fs = require("node:fs");
const path = require("node:path");

const PACKAGES = ["desktop", "server", "cli", "client", "protocol", "relay", "highlight", "plugin"];
const OBFUSCATED_FILES = new Set([
  "server/dist/server/features/agent-session/task-budgets/controller.js",
]);
const MANIFEST = "dist/amble-source-protection.json";
const BANNER =
  "// Modified by Amble for release; attribution and modification notices are in the bundled legal resources.";
const JAVASCRIPT = /\.(?:c|m)?js$/i;
const OMIT =
  /(?:^|\/)(?:__tests__|__fixtures__|coverage)(?:\/|$)|\.(?:map|tsbuildinfo|[cm]?tsx?)$|\.(?:test|spec|e2e)\.[^/]+$/i;

// Vendored Kokoro frontend files are SHA-256 pinned at runtime (english-frontend.ts) and by
// copy-speech-assets.mjs. They must ship byte for byte: no minification, no banner. Their
// attribution lives in kokoro/vendor/{LICENSE,NOTICE,CMU-NOTICE.txt}, which ship unchanged.
const KOKORO_ROOT = path.resolve(
  __dirname,
  "../../../server/src/server/speech/providers/local/kokoro",
);
const VERBATIM_VENDOR = /^(?:server|src)\/server\/speech\/providers\/local\/kokoro\/vendor\//;
let pins;
function verbatimPins() {
  pins ||= JSON.parse(fs.readFileSync(path.join(KOKORO_ROOT, "vendor-pins.json"), "utf8"));
  return pins;
}
// `rest` is the path below a package's dist directory, e.g. "server/server/speech/...".
function isVerbatimVendor(rest) {
  return VERBATIM_VENDOR.test(rest);
}
// Pinned hash for a verbatim file, or undefined when the file has no pin (a release error).
function verbatimPin(rest) {
  return verbatimPins()[rest.replace(VERBATIM_VENDOR, "")];
}
function verbatimRest(location, name) {
  const match = /^node_modules\/@getpaseo\/server\/dist\/(.+)$/.exec(name);
  return location === "archive" && match ? match[1] : undefined;
}

function inputsForDesktop(desktop) {
  return [
    ...PACKAGES.map((name) => ({
      name,
      from: path.resolve(desktop, "..", name, "dist"),
      to: name === "desktop" ? "dist" : `node_modules/@getpaseo/${name}/dist`,
      location: "archive",
      platform: "node",
    })),
    {
      name: "app",
      from: path.resolve(desktop, "../app/dist"),
      to: "app-dist",
      location: "resources",
      platform: "browser",
    },
  ];
}

function isProtectedJavascript(location, name) {
  if (!JAVASCRIPT.test(name)) return false;
  const rest = verbatimRest(location, name);
  if (rest !== undefined && isVerbatimVendor(rest)) return false;
  if (location === "resources") return name.startsWith("app-dist/");
  return (
    name.startsWith("dist/") ||
    PACKAGES.some((pkg) => name.startsWith(`node_modules/@getpaseo/${pkg}/dist/`))
  );
}

module.exports = {
  PACKAGES,
  OBFUSCATED_FILES,
  MANIFEST,
  BANNER,
  JAVASCRIPT,
  OMIT,
  inputsForDesktop,
  isProtectedJavascript,
  isVerbatimVendor,
  pins: verbatimPins,
  verbatimPin,
  verbatimRest,
};
