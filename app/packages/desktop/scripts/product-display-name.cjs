// Amble-owned packaging: every platform shows the product as "Amble" (renamed from "Amble"
// on 2026-11-06). productName is display only (installer title, shortcuts, Add/Remove Programs, exe properties,
// macOS bundle/helper names, Linux /opt folder and .desktop Name, DMG volume); install
// identity comes from appId and executableName. Fail the build if a configuration or
// command-line override brings a legacy name back.
const PRODUCT_DISPLAY_NAME = "Amble";

// The install identity per platform (ADR-0092, Windows renamed 2026-11-06). Windows moved
// to the Amble executable (Amble.exe, from Amble.exe and before that Amble Foundation.exe);
// macOS moved to the Amble.app bundle (from Amble Foundation.app) with the same appId, so an
// installed copy updates in place; Linux keeps "amble" until an Amble build is verified there.
const EXECUTABLE_IDENTITY = { win32: "Amble", linux: "amble", darwin: "Amble" };

function assertProductDisplayName(appInfo, platform = process.platform) {
  if (appInfo?.productName !== PRODUCT_DISPLAY_NAME) {
    throw new Error(
      `Packaged productName must be "${PRODUCT_DISPLAY_NAME}", not "${String(
        appInfo?.productName,
      )}".`,
    );
  }
  const expected = EXECUTABLE_IDENTITY[platform];
  if (expected === undefined || appInfo.productFilename !== expected) {
    // The install folder, bundle file name and uninstaller derive from executableName.
    throw new Error("Packaged executable identity changed; upgrades would not find the install.");
  }
}

module.exports = { EXECUTABLE_IDENTITY, PRODUCT_DISPLAY_NAME, assertProductDisplayName };
