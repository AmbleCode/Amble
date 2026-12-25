require 'json'
require 'fileutils'
require 'xcodeproj'

# Configure whichever app project the current Expo config generated. The display
# name is Amble, so a fresh prebuild names the project Amble; older reused
# projects were named Amble. Resolve it instead of pinning the product name here.
app = File.realpath(ARGV.fetch(0))
settings = JSON.parse(File.read(ARGV.fetch(1)))
projects = Dir[File.join(app, 'ios/*.xcodeproj')]
raise 'Expected one generated Xcode project' unless projects.length == 1

project = Xcodeproj::Project.open(projects.first)
# The watch companion is also an application target, so resolve the phone app by
# its non-watchOS SDK rather than by count alone.
targets = project.targets.select do |item|
  next false unless item.respond_to?(:product_type) && item.product_type == 'com.apple.product-type.application'

  item.build_configurations.none? { |configuration| configuration.build_settings['SDKROOT'].to_s.include?('watchos') }
end
raise 'Expected one app target' unless targets.length == 1

target = targets.first
release = target.build_configurations.find { |item| item.name == 'Release' }
raise 'Expected a Release configuration' unless release

release.build_settings.merge!(
  'CODE_SIGN_STYLE' => 'Manual',
  'DEVELOPMENT_TEAM' => settings.fetch('team'),
  'CODE_SIGN_IDENTITY' => settings.fetch('certificate'),
  'PROVISIONING_PROFILE_SPECIFIER' => settings.fetch('uuid'),
  'CURRENT_PROJECT_VERSION' => settings.fetch('buildNumber')
)
info_path = File.join(app, 'ios', release.build_settings['INFOPLIST_FILE'] || "#{target.name}/Info.plist")
info = Xcodeproj::Plist.read_from_path(info_path)
info['CFBundleVersion'] = settings.fetch('buildNumber')
Xcodeproj::Plist.write_to_path(info, info_path)

# The optional watchOS companion ships inside this app, and Apple requires its
# CFBundleVersion and CFBundleShortVersionString to equal the phone app's (watch
# CFBundleVersion mismatch is error 90379). Expo's own ios.buildNumber is derived
# from the upstream package version, not this archive counter, and this counter is
# only applied above, so carry it to the watch targets here.
display_version = JSON.parse(File.read(File.join(app, 'amble-version.json'))).fetch('version')
raise 'Generated app version does not match amble-version.json' unless info['CFBundleShortVersionString'] == display_version
unquote = ->(value) { value.to_s.delete_prefix('"').delete_suffix('"') }
watch_targets = project.targets.select { |item| item.name.start_with?('AmbleWatch') }
if ENV['AMBLE_WATCH_COMPANION'] == '1'
  expected = %w[AmbleWatch AmbleWatchWidgets]
  unless watch_targets.map(&:name).sort == expected
    raise "Expected #{expected.join(' and ')} targets; rerun prebuild with AMBLE_WATCH_COMPANION=1"
  end
end
# Optional per-bundle App Store profile UUIDs for the watch app and its widget. They
# must be manual like the phone app: an archive that signs the phone with the
# distribution identity and the watch with a development one fails with "Embedded
# binary is not signed with the same certificate as the parent app".
watch_signing = settings['watch'] || {}
generated_watch_ids = watch_targets.map do |item|
  unquote.call(item.build_configurations.first.build_settings['PRODUCT_BUNDLE_IDENTIFIER'])
end
unless watch_signing.empty?
  unless watch_signing.keys.sort == generated_watch_ids.sort
    raise 'settings.json watch profiles do not match the generated watch bundle identifiers'
  end
end
if ENV['AMBLE_WATCH_COMPANION'] == '1' && watch_signing.empty?
  raise 'Add the watch App Store profile UUIDs under "watch" in settings.json before archiving the watch lane'
end
watch_targets.each do |item|
  bundle_id = unquote.call(item.build_configurations.first.build_settings['PRODUCT_BUNDLE_IDENTIFIER'])
  profile = watch_signing[bundle_id]
  item.build_configurations.each do |configuration|
    configuration.build_settings.merge!(
      'CURRENT_PROJECT_VERSION' => settings.fetch('buildNumber'),
      'MARKETING_VERSION' => display_version,
      'DEVELOPMENT_TEAM' => settings.fetch('team')
    )
    next unless profile

    configuration.build_settings.merge!(
      'CODE_SIGN_STYLE' => 'Manual',
      'CODE_SIGN_IDENTITY' => settings.fetch('certificate'),
      'PROVISIONING_PROFILE_SPECIFIER' => profile
    )
  end
end

# The watch face counts need one App Group shared by the watch app and its widget. The targets
# use it only when both installed watch profiles carry it, so an archive keeps working before
# the group is registered. AMBLE_WATCH_APP_GROUP=1 makes a missing group an error, 0 turns the
# counts off.
if !watch_targets.empty? && !watch_signing.empty?
  signer = File.expand_path('../../scripts/apple-signing.py', __dir__)
  answer = IO.popen(['python3', signer, 'watch-app-group', ARGV.fetch(1)], &:read).to_s.strip
  raise 'The watch App Group check failed; see the message above' unless $?.success? && %w[0 1].include?(answer)

  watch_targets.each do |item|
    entitlements = "#{item.name}/#{item.name}.entitlements"
    if answer == '1' && !File.file?(File.join(app, 'ios', entitlements))
      raise "Missing #{entitlements}; rerun prebuild with AMBLE_WATCH_COMPANION=1"
    end

    item.build_configurations.each do |configuration|
      if answer == '1'
        configuration.build_settings['CODE_SIGN_ENTITLEMENTS'] = entitlements
      else
        configuration.build_settings.delete('CODE_SIGN_ENTITLEMENTS')
      end
    end
  end
  puts(answer == '1' ? 'Watch face counts: on.' : 'Watch face counts: off.')
end


# The iOS share extension ships inside the phone app only when the lane is built with
# AMBLE_SHARE_IN=1. It is a second App ID and profile, so it needs the same build
# counter and manual signing as the phone app; Apple rejects an upload whose embedded
# extension is missing a profile or carries a different marketing version.
if ENV['AMBLE_SHARE_IN'] == '1'
  share_targets = project.targets.select { |item| item.name == 'ShareExtension' }
  raise 'Expected one ShareExtension target; rerun prebuild with AMBLE_SHARE_IN=1' unless share_targets.length == 1

  share_target = share_targets.first
  share_bundle_id = unquote.call(
    share_target.build_configurations.first.build_settings['PRODUCT_BUNDLE_IDENTIFIER']
  )
  share_profile = (settings['shareExtension'] || {})[share_bundle_id]
  raise 'Add the ShareExtension App Store profile UUID under "shareExtension" in settings.json before archiving the Share-in lane' unless share_profile

  share_target.build_configurations.each do |configuration|
    configuration.build_settings.merge!(
      'CODE_SIGN_STYLE' => 'Manual',
      'CODE_SIGN_IDENTITY' => settings.fetch('certificate'),
      'PROVISIONING_PROFILE_SPECIFIER' => share_profile,
      'CURRENT_PROJECT_VERSION' => settings.fetch('buildNumber'),
      'MARKETING_VERSION' => display_version,
      'DEVELOPMENT_TEAM' => settings.fetch('team'),
      'SKIP_INSTALL' => 'YES'
    )
  end
end

# The home screen widgets and reply Live Activity ship as one extension inside the phone app
# only when the lane is built with AMBLE_WIDGETS=1. Like the share extension it is its own App
# ID and App Store profile, and Apple requires its build and marketing version to match the app.
widgets_targets = project.targets.select { |item| item.name == 'AmbleWidgets' }
if ENV['AMBLE_WIDGETS'] == '1'
  raise 'Expected one AmbleWidgets target; rerun prebuild with AMBLE_WIDGETS=1' unless widgets_targets.length == 1

  widgets_target = widgets_targets.first
  widgets_bundle_id = unquote.call(
    widgets_target.build_configurations.first.build_settings['PRODUCT_BUNDLE_IDENTIFIER']
  )
  widgets_profile = (settings['widgets'] || {})[widgets_bundle_id]
  raise 'Add the AmbleWidgets App Store profile UUID under "widgets" in settings.json before archiving the widgets lane' unless widgets_profile

  widgets_target.build_configurations.each do |configuration|
    configuration.build_settings.merge!(
      'CODE_SIGN_STYLE' => 'Manual',
      'CODE_SIGN_IDENTITY' => settings.fetch('certificate'),
      'PROVISIONING_PROFILE_SPECIFIER' => widgets_profile,
      'CURRENT_PROJECT_VERSION' => settings.fetch('buildNumber'),
      'MARKETING_VERSION' => display_version,
      'DEVELOPMENT_TEAM' => settings.fetch('team'),
      'SKIP_INSTALL' => 'YES'
    )
  end
elsif !widgets_targets.empty?
  raise 'Found an AmbleWidgets target without AMBLE_WIDGETS=1; rerun prebuild with --clean'
end

# The development client adds a local-network entry that its own build phase removes from Release
# builds. With the watch app embedded, Xcode ran that phase before writing Info.plist, so the entry
# survived. Declaring the built Info.plist as its input orders it afterwards. The phase also moves to
# the end: writing Info.plist waits for the embedded watch app, so a consumer listed before that
# embed phase would be a build cycle.
if ENV['AMBLE_WATCH_COMPANION'] == '1'
  strip = target.shell_script_build_phases.find { |phase| phase.name.to_s.include?('Strip Local Network Keys') }
  raise 'Expected the development network cleanup phase on the app target' unless strip

  built_info = '$(TARGET_BUILD_DIR)/$(INFOPLIST_PATH)'
  strip.input_paths = strip.input_paths.to_a + [built_info] unless strip.input_paths.to_a.include?(built_info)
  target.build_phases.move(strip, target.build_phases.count - 1)
end

# Preserve an exact, offline legal directory in addition to Metro's runtime assets.
legal = File.join(app, 'ios/legal')
raise 'Generated legal directory already exists' if File.exist?(legal)
FileUtils.cp_r(File.join(app, 'assets/legal'), legal)
reference = project.main_group.new_file('legal', :group)
reference.last_known_file_type = 'folder'
target.resources_build_phase.add_file_reference(reference)
project.save
