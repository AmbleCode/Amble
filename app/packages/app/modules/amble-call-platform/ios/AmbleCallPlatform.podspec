Pod::Spec.new do |s|
  s.name = 'AmbleCallPlatform'
  s.version = '1.0.0'
  s.summary = 'Locked-screen call audio, incoming call push and CarPlay for Amble'
  s.description = s.summary
  s.license = 'LicenseRef-PolyForm-Shield-1.0.0'
  s.author = 'Amble Contributors'
  s.homepage = 'https://www.amblecode.com'
  s.platforms = { :ios => '15.1' }
  s.swift_version = '5.9'
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.weak_frameworks = 'CarPlay', 'CallKit', 'PushKit'
  s.source_files = '**/*.swift'
end
