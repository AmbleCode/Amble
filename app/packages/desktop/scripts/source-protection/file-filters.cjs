const path = require("node:path");
const { sourceConfiguration } = require("./index.cjs");
const {
  getMainFileMatchers,
  getNodeModuleFileMatcher,
  FileMatcher,
} = require("app-builder-lib/out/fileMatcher");

// Reuse builder's resolved filters before replacing input directories. Staging
// must retain every existing omission, including platform and compiled QA files.
function createSourceInclusion(context) {
  const { packager, outDir, arch } = context;
  const desktop = packager.projectDir;
  const config = sourceConfiguration(packager.config);
  const filterInfo = {
    config,
    projectDir: desktop,
    buildResourcesDir: packager.info.buildResourcesDir,
    debugLogger: packager.info.debugLogger,
  };
  const options = packager.platformSpecificBuildOptions;
  const macro = (pattern) => packager.expandMacro(pattern, arch, { "/*": "{,/**/*}" });
  const destination = path.join(outDir, "app");
  const main = getMainFileMatchers(
    desktop,
    destination,
    macro,
    options,
    { info: filterInfo },
    outDir,
    false,
  ).map((matcher) => matcher.createFilter());
  const modules = getNodeModuleFileMatcher(
    desktop,
    destination,
    macro,
    options,
    filterInfo,
  ).createFilter();
  const renderer = config.extraResources.find((input) => input.to === "app-dist");
  if (!renderer) throw new Error("RELEASE_RENDERER_MAPPING_REQUIRED");
  const app = new FileMatcher(
    path.resolve(desktop, renderer.from),
    destination,
    macro,
    renderer.filter || ["**/*"],
  ).createFilter();
  return (input, local, stat) => {
    if (input.location === "resources") return app(path.join(input.from, local), stat);
    const source = path.join(desktop, input.to, local);
    return input.name === "desktop"
      ? main.some((filter) => filter(source, stat))
      : modules(source, stat);
  };
}

module.exports = { createSourceInclusion };
