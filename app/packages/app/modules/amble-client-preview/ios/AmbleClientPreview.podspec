Pod::Spec.new do |s|
  s.name           = 'AmbleClientPreview'
  s.version        = '0.1.0'
  s.summary        = 'Amble client preview and local host discovery'
  s.description    = 'Provides the existing Amble client preview bridge and bounded DNS-SD discovery.'
  s.license        = 'LicenseRef-PolyForm-Shield-1.0.0'
  s.author         = 'Lyre LLC'
  s.homepage       = 'https://www.amblecode.com'
  # Match the Expo application's minimum so autolinking retains host discovery.
  s.platforms      = { :ios => '15.1', :tvos => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
end
