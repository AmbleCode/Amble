Pod::Spec.new do |s|
  s.name           = 'AmbleLiveReply'
  s.version        = '0.1.0'
  s.summary        = 'Amble Live Activity for a running reply'
  s.description    = 'Starts, updates and ends the Live Activity on this device. No push updates.'
  s.license        = 'LicenseRef-PolyForm-Shield-1.0.0'
  s.author         = 'Lyre LLC'
  s.homepage       = 'https://www.amblecode.com'
  s.platforms      = { :ios => '15.1', :tvos => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.weak_frameworks = 'ActivityKit'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = "**/*.{h,m,mm,swift}"
end
