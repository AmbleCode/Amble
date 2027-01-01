"use strict";

// Separate v26 configuration: never merge direct-distribution hooks/resources.
// Signing options move under `sign` in builder v27; preflight pins this schema.
const path = require("node:path");
const { filePatterns, unpackPatterns } = require("../../../scripts/mas/policy.cjs");
const hooks = require("../../../scripts/mas/hooks.cjs");
const { configuredRuntime } = require("../../../scripts/mas/prepared-inputs.cjs");

module.exports = {
  extends: null,
  appId: "net.lyrestudio.lyre.mas-host",
  productName: "Amble",
  executableName: "Lyre Foundation",
  npmRebuild: false,
  electronVersion: require("./package.json").devDependencies.electron,
  electronDist: configuredRuntime(__dirname),
  forceCodeSigning: true,
  publish: null,
  extraMetadata: {
    ambleEdition: "mac-app-store-host",
    ambleMacUpdates: false,
    ambleWindowsUpdates: false,
    ambleLinuxUpdates: false,
  },
  // An explicit external output is required by beforePack. This relative value
  // permits read-only configuration inspection without a Mac environment.
  directories: {
    output: process.env.LYRE_BUILD_OUTPUT
      ? path.join(process.env.LYRE_BUILD_OUTPUT, "mas")
      : "release-mas",
    buildResources: "build",
  },
  protocols: [
    {
      name: "Amble Foundation agent link",
      schemes: ["amble", "lyre", "amble-foundation", "lyre-foundation"],
    },
  ],
  files: [...filePatterns],
  asar: { smartUnpack: false },
  asarUnpack: [...unpackPatterns],
  extraResources: [
    { from: "../../../scripts/mas/amble-edition.json", to: "amble-edition.json" },
    { from: "../app/dist", to: "app-dist" },
    { from: "../app/assets/legal", to: "legal" },
    { from: "assets/editor-targets", to: "editor-target-icons" },
    { from: "assets/icon.png", to: "icon.png" },
    { from: "dist/mas-host", to: "mas-host", filter: ["amble-bookmarks.node"] },
    // Already shipped first-party plugins remain immutable bundle resources.
    // Runtime installation/compilation of additional plugins is edition-gated.
    { from: "../server/dist/server/builtin-plugins", to: "builtin-plugins" },
    { from: "../server/dist/server/addons", to: "addons" },
  ],
  electronFuses: {
    // The existing supervisor/daemon uses the signed Electron executable as Node.
    runAsNode: true,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    onlyLoadAppFromAsar: true,
    enableEmbeddedAsarIntegrityValidation: true,
    grantFileProtocolExtraPrivileges: false,
  },
  beforePack: hooks.beforePack,
  afterPack: hooks.afterPack,
  afterExtract: hooks.afterExtract,
  // builder v26 MAS signing may bypass afterSign; afterAllArtifactBuild is also
  // required and rechecks the actual signed bundle before accepting any result.
  afterSign: hooks.afterSign,
  afterAllArtifactBuild: hooks.afterAllArtifactBuild,
  mac: {
    target: ["mas-dev"],
    category: "public.app-category.developer-tools",
    minimumSystemVersion: "13.0.0",
    icon: "assets/icon.icns",
    notarize: false,
    hardenedRuntime: false,
    extendInfo: {
      NSLocalNetworkUsageDescription:
        "Amble connects your authorized devices on your local network.",
      NSBonjourServices: ["_originai._tcp"],
      NSMicrophoneUsageDescription: "Amble uses your microphone when you start voice input.",
    },
  },
  mas: {
    type: "distribution",
    identity: process.env.LYRE_MAS_IDENTITY,
    provisioningProfile: process.env.LYRE_MAS_PROFILE,
    entitlements: "build/entitlements.mas.plist",
    entitlementsInherit: "build/entitlements.mas.inherit.plist",
    hardenedRuntime: false,
    notarize: false,
    artifactName: "Amble-Store-${version}-${arch}.${ext}",
  },
  masDev: {
    type: "development",
    identity: process.env.LYRE_MAS_DEV_IDENTITY,
    provisioningProfile: process.env.LYRE_MAS_DEV_PROFILE,
    entitlements: "build/entitlements.mas.plist",
    entitlementsInherit: "build/entitlements.mas.inherit.plist",
    hardenedRuntime: false,
    notarize: false,
  },
};
