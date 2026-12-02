const assert = require("node:assert/strict");
const { test } = require("node:test");
const { configureIosPodDeploymentTarget } = require("./with-ios-pod-deployment-target");

const podfile = `target 'Amble' do
  post_install do |installer|
    react_native_post_install(
      installer,
      config[:reactNativePath],
      :ccache_enabled => ccache_enabled?(podfile_properties),
    )
  end
end
`;

test("raises outdated pod targets within Expo's post-install hook", () => {
  const configured = configureIosPodDeploymentTarget(podfile);
  assert.match(configured, /installer\.pods_project\.targets\.each/);
  assert.match(configured, /Gem::Version\.new\(current\) < Gem::Version\.new\('15\.1'\)/);
  assert.match(configured, /IPHONEOS_DEPLOYMENT_TARGET'\] = '15\.1'/);
  assert.match(configured, /File\.delete\(hermes_stamp\) if File\.file\?\(hermes_stamp\)/);
  assert.equal(configureIosPodDeploymentTarget(configured), configured);
});

test("refuses an unfamiliar Podfile instead of silently skipping the fix", () => {
  assert.throws(
    () => configureIosPodDeploymentTarget("post_install do |installer|\nend\n"),
    /Could not locate Expo's CocoaPods post-install hook/,
  );
});

test("adds the Hermes reset when the deployment fix is already present", () => {
  const previous = configureIosPodDeploymentTarget(podfile).replace(
    /\n    # Pod installation restores Debug Hermes; force the next build to select its configuration\.\n    hermes_stamp = File\.join\(installer\.sandbox\.root\.to_s, '\.last_build_configuration'\)\n    File\.delete\(hermes_stamp\) if File\.file\?\(hermes_stamp\)/,
    "",
  );
  const configured = configureIosPodDeploymentTarget(previous);
  assert.equal(configured.match(/installer\.pods_project\.targets\.each/g)?.length, 1);
  assert.equal(configured.match(/File\.delete\(hermes_stamp\)/g)?.length, 1);
});
