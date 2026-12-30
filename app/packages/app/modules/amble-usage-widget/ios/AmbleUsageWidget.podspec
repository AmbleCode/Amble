Pod::Spec.new do |s|
  s.name           = 'AmbleUsageWidget'
  s.version        = '0.1.0'
  s.summary        = 'Amble Plan limits Home Screen widget bridge'
  s.description    = 'Asks WidgetKit to reload the Plan limits timeline after the app writes a snapshot.'
  s.license        = 'LicenseRef-PolyForm-Shield-1.0.0'
  s.author         = 'Lyre LLC'
  s.homepage       = 'https://www.amblecode.com'
  s.platforms      = { :ios => '15.1', :tvos => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.weak_frameworks = 'WidgetKit'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = "**/*.{h,m,mm,swift}"
end
