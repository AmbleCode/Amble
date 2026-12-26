// electron-builder hooks for the Nix macOS app (see desktop-package.nix). The release hooks in
// packages/desktop/scripts compile Swift helpers, download binaries and audit a signed release,
// none of which a Nix build can do. The app still needs its local network purpose text.
const path = require("node:path");

const {
  applyMacPermissionDescriptions,
} = require("../packages/desktop/scripts/mac-permissions.cjs");

exports.default = async function afterPack(context) {
  const name = `${context.packager.appInfo.productFilename}.app`;
  applyMacPermissionDescriptions(path.join(context.appOutDir, name));
};
