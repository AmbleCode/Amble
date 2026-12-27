Pod::Spec.new do |s|
  s.name = 'AmbleWatchCompanion'
  s.version = '0.1.0'
  s.summary = 'Amble iPhone bridge for the optional watchOS companion'
  s.description = 'Bounded WatchConnectivity requests; no host credentials or standalone connection.'
  s.license = 'LicenseRef-PolyForm-Shield-1.0.0'
  s.author = 'Amble Contributors'
  s.homepage = 'https://www.amblecode.com'
  s.platforms = { :ios => '15.1' }
  s.source = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks = 'WatchConnectivity'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.swift'
end
