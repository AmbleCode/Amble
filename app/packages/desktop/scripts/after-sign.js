// Modified by Amble Contributors. See app/MODIFICATIONS.md.
const path = require("node:path");

const { smokePackagedDesktopApp } = require("../e2e/packaged-app-smoke.js");

// The macOS bundle is named from electron-builder's productFilename (executableName), not productName.
function macAppPath(context) {
  const productFilename = context.packager?.appInfo?.productFilename;
  if (typeof productFilename !== "string" || productFilename.trim().length === 0) {
    throw new Error("Signed macOS app is missing electron-builder productFilename.");
  }
  return path.join(context.appOutDir, `${productFilename}.app`);
}

exports.default = async function afterSign(context) {
  if (process.env.PASEO_DESKTOP_SMOKE !== "1") {
    return;
  }

  if (context.electronPlatformName !== "darwin") {
    return;
  }

  await smokePackagedDesktopApp({
    appPath: macAppPath(context),
  });
};
