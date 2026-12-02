const { withPodfile } = require("expo/config-plugins");

const POST_INSTALL_ANCHOR = "      :ccache_enabled => ccache_enabled?(podfile_properties),\n    )";
const MINIMUM_TARGET = "15.1";
const POD_TARGET_FIX = `
    # Xcode 27 rejects pod resource targets below the app's iOS minimum.
    installer.pods_project.targets.each do |target|
      target.build_configurations.each do |configuration|
        current = configuration.build_settings['IPHONEOS_DEPLOYMENT_TARGET']
        next unless current && Gem::Version.new(current) < Gem::Version.new('${MINIMUM_TARGET}')
        configuration.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${MINIMUM_TARGET}'
      end
    end`;
const HERMES_STAMP_FIX = `
    # Pod installation restores Debug Hermes; force the next build to select its configuration.
    hermes_stamp = File.join(installer.sandbox.root.to_s, '.last_build_configuration')
    File.delete(hermes_stamp) if File.file?(hermes_stamp)`;

function configureIosPodDeploymentTarget(contents) {
  if (contents.includes(POD_TARGET_FIX) && contents.includes(HERMES_STAMP_FIX)) return contents;
  if (!contents.includes(POST_INSTALL_ANCHOR)) {
    throw new Error("Could not locate Expo's CocoaPods post-install hook");
  }
  const additions = [
    contents.includes(POD_TARGET_FIX) ? "" : POD_TARGET_FIX,
    contents.includes(HERMES_STAMP_FIX) ? "" : HERMES_STAMP_FIX,
  ].join("");
  return contents.replace(POST_INSTALL_ANCHOR, `${POST_INSTALL_ANCHOR}${additions}`);
}

function withIosPodDeploymentTarget(config) {
  return withPodfile(config, (mod) => {
    mod.modResults.contents = configureIosPodDeploymentTarget(mod.modResults.contents);
    return mod;
  });
}

module.exports = withIosPodDeploymentTarget;
module.exports.configureIosPodDeploymentTarget = configureIosPodDeploymentTarget;
