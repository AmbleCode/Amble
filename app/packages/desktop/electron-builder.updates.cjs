// Update-enabled builds. Ordinary builds retain publish: null.
// --publish never still applies; the coordinated release job owns publication.
// The Mac lane requires signing/notarization. The Windows and Linux lanes accept
// the unsigned release builds: electron-updater skips Authenticode publisher
// verification when the packaged app carries no publisherName and enforces the
// feed SHA-512/size instead (see docs/releases/foundation-mac-updates.md).
// Linux in-place updates apply to AppImage installs only; deb/rpm stay manual.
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
