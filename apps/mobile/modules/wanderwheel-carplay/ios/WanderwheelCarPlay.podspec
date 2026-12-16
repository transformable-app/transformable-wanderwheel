Pod::Spec.new do |s|
  s.name           = 'WanderwheelCarPlay'
  s.version        = '0.1.0'
  s.summary        = 'CarPlay integration for Wanderwheel'
  s.description    = 'Native CarPlay templates, audio briefing, Apple Music soundtrack, and nav app handoff for Wanderwheel.'
  s.homepage       = 'https://wanderwheel.formable.app'
  s.license        = 'MIT'
  s.author         = 'Wanderwheel'
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.frameworks = 'CarPlay', 'MapKit', 'MediaPlayer', 'AVFoundation'
  s.source_files = '**/*.{h,m,mm,swift}'
end
