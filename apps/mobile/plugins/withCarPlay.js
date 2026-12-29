const {
  withDangerousMod,
  withAppDelegate,
  withEntitlementsPlist,
  withInfoPlist,
  withXcodeProject,
} = require('expo/config-plugins')
const fs = require('node:fs')
const path = require('node:path')

function withCarPlay(config, options = {}) {
  const entitlementKey =
    options.entitlement || 'com.apple.developer.carplay-driving-task'

  if (options.enableEntitlement === true) {
    config = withEntitlementsPlist(config, (mod) => {
      mod.modResults[entitlementKey] = true
      return mod
    })
  }

  // iOS 27 requires the app's main window to be created through a scene delegate.
  // Keep this in the config plugin because apps/mobile/ios is generated and ignored.
  config = withAppDelegate(config, (mod) => {
    if (mod.modResults.language !== 'swift') return mod

    mod.modResults.contents = mod.modResults.contents.replace(
        /#if os\(iOS\) \|\| os\(tvOS\)[\s\S]*?#endif\n\n/,
        '    // The window is created and React Native is started by SceneDelegate.\n\n'
      )

    return mod
  })

  config = withDangerousMod(config, [
    'ios',
    async (mod) => {
      const sceneDelegatePath = path.join(
        mod.modRequest.platformProjectRoot,
        'Wanderwheel',
        'SceneDelegate.swift'
      )
      fs.writeFileSync(
        sceneDelegatePath,
        `import Expo\n\n@objc(SceneDelegate)\nclass SceneDelegate: UIResponder, UIWindowSceneDelegate {\n  var window: UIWindow?\n\n  func scene(\n    _ scene: UIScene,\n    willConnectTo session: UISceneSession,\n    options connectionOptions: UIScene.ConnectionOptions\n  ) {\n    guard\n      let windowScene = scene as? UIWindowScene,\n      let appDelegate = UIApplication.shared.delegate as? AppDelegate,\n      let factory = appDelegate.reactNativeFactory\n    else { return }\n\n    let window = UIWindow(windowScene: windowScene)\n    appDelegate.window = window\n    self.window = window\n    factory.startReactNative(withModuleName: "main", in: window, launchOptions: nil)\n  }\n}\n`
      )
      return mod
    },
  ])

  config = withXcodeProject(config, (mod) => {
    const project = mod.modResults
    const target = project.getFirstTarget()
    const filePath = 'Wanderwheel/SceneDelegate.swift'
    if (!project.hasFile(filePath)) {
      const wanderwheelGroup = project.findPBXGroupKey({ name: 'Wanderwheel' })
      project.addSourceFile(filePath, { target: target.uuid }, wanderwheelGroup)
    }
    return mod
  })

  config = withInfoPlist(config, (mod) => {
    const info = mod.modResults

    // Background audio (for spoken briefings) and location (for live van sharing)
    const bgModes = new Set(Array.isArray(info.UIBackgroundModes) ? info.UIBackgroundModes : [])
    bgModes.add('audio')
    bgModes.add('location')
    info.UIBackgroundModes = Array.from(bgModes)

    // Allow external navigation app handoff
    const schemes = new Set(
      Array.isArray(info.LSApplicationQueriesSchemes) ? info.LSApplicationQueriesSchemes : [],
    )
    schemes.add('comgooglemaps')
    schemes.add('waze')
    info.LSApplicationQueriesSchemes = Array.from(schemes)

    if (!info.NSAppleMusicUsageDescription) {
      info.NSAppleMusicUsageDescription =
        'Wanderwheel can optionally record the currently playing Apple Music track on trip check-ins.'
    }

    const sceneManifest = info.UIApplicationSceneManifest || {}
    const sceneConfigurations = sceneManifest.UISceneConfigurations || {}
    const phoneScenes = sceneConfigurations.UIWindowSceneSessionRoleApplication || []
    if (!phoneScenes.some((scene) => scene.UISceneDelegateClassName === '$(PRODUCT_MODULE_NAME).SceneDelegate')) {
      phoneScenes.push({
        UISceneConfigurationName: 'Default Configuration',
        UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).SceneDelegate',
      })
    }
    info.UIApplicationSceneManifest = {
      ...sceneManifest,
      UIApplicationSupportsMultipleScenes: options.enableCarPlay === true,
      UISceneConfigurations: {
        ...sceneConfigurations,
        UIWindowSceneSessionRoleApplication: phoneScenes,
      },
    }

    // Keep Expo's generated iPhone scene setup intact while CarPlay is disabled.
    // Preserve the phone scene while optionally adding CarPlay's scene role.
    if (options.enableCarPlay === true) {
      info.UIApplicationSceneManifest.UISceneConfigurations.CPTemplateApplicationSceneSessionRoleApplication = [
        {
          UISceneConfigurationName: 'CarPlay Configuration',
          UISceneDelegateClassName: 'WanderwheelCarPlay.CarPlaySceneDelegate',
        },
      ]
    }

    return mod
  })

  return config
}

module.exports = withCarPlay
