// Stages the pinned Open Computer Use helper for the machine running this
// checkout, so a desktop dev run can exercise computer use without packaging.
// Packaged builds stage through before-pack with the target platform/arch.
const path = require("node:path");
const { stageComputerUse } = require("./stage-computer-use.cjs");

const outDir = path.join(__dirname, "..", "dist", "computer-use");

stageComputerUse({ platform: process.platform, arch: process.arch, outDir }).catch((error) => {
  console.error(`Open Computer Use staging failed: ${error.message}`);
  process.exit(1);
});
