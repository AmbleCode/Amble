Pod::Spec.new do |s|
  s.name = 'AmbleAgeAssurance'
  s.version = '1.0.0'
  s.summary = 'Regional Apple age assurance and significant-update consent for Amble'
  s.description = s.summary
  s.license = 'LicenseRef-PolyForm-Shield-1.0.0'
  s.author = 'Amble Contributors'
  s.homepage = 'https://www.amblecode.com'
  s.platforms = { :ios => '15.1' }
  s.swift_version = '5.9'
  s.source = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.weak_frameworks = 'DeclaredAgeRange', 'PermissionKit', 'StoreKit'
  s.source_files = '**/*.swift'
  s.resource_bundles = { 'LyreAgeAssuranceResources' => ['Resources/lyre-symbol.png'] }
end
