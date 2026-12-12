// Update-enabled builds. Ordinary builds retain publish: null.
// --publish never still applies; the coordinated release job owns publication.
// The Mac lane requires signing/notarization. The Linux lane accepts the
// unsigned release build. The Windows lane signs when the release workflow
// supplies a signing configuration and stays unsigned otherwise: electron-updater
// skips Authenticode publisher verification when the packaged app carries no
// publisherName and enforces the feed SHA-512/size instead (see
// docs/releases/foundation-mac-updates.md).
// Linux in-place updates apply to AppImage installs only; deb/rpm stay manual.
const { electronBuilderSigning } = require("./scripts/windows-signing.cjs");

// Empty unless the environment carries a complete signing configuration.
const windowsSigning = electronBuilderSigning(process.env);

module.exports = {
  extends: "./electron-builder.yml",
  forceCodeSigning: true,
  extraMetadata: { ambleMacUpdates: true, ambleWindowsUpdates: true, ambleLinuxUpdates: true },
  mac: {
    notarize: true,
    publish: {
      provider: "github",
      owner: "AmbleCode",
      repo: "amble-releases",
      private: false,
      releaseType: "release",
    },
  },
  win: {
    publish: {
      provider: "github",
      owner: "AmbleCode",
      repo: "amble-releases",
      private: false,
      releaseType: "release",
    },
    ...windowsSigning,
  },
  linux: {
    publish: {
      provider: "github",
      owner: "AmbleCode",
      repo: "amble-releases",
      private: false,
      releaseType: "release",
    },
  },
};
