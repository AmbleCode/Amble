Pod::Spec.new do |s|
  s.name           = 'AmbleWake'
  s.version        = '0.1.0'
  s.summary        = 'Amble local Wake-on-LAN sender'
  s.description    = 'Sends fixed-format wake packets to local IPv4 broadcast addresses.'
  s.license        = 'LicenseRef-PolyForm-Shield-1.0.0'
  s.author         = 'Lyre LLC'
  s.homepage       = 'https://www.amblecode.com'
  # Match the Expo application's minimum so autolinking retains the sender.
  s.platforms      = { :ios => '15.1', :tvos => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
