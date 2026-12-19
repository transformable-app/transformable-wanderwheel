# Wanderwheel iOS TestFlight release

This guide covers the Expo iOS app in `apps/mobile`. Its configured identity is display name **Wanderwheel**, workspace `ios/Wanderwheel.xcworkspace`, scheme/product `Wanderwheel`, bundle ID `app.transformable.wanderwheel`, and Expo marketing version `0.1.0` / configured build number `2` (`apps/mobile/app.json`). Treat these as checked-in configuration, not proof of the values in an App Store Connect upload. No signing team or successful upload history is asserted here; inspect the current Xcode account and App Store Connect record for each release.

## Before building

1. From the repository root, inspect `git status --short`, `apps/mobile/app.json`, `apps/mobile/ios/Wanderwheel.xcodeproj/project.pbxproj`, and `apps/mobile/ios/Wanderwheel/Info.plist`. Preserve unrelated work and do not change the bundle ID or marketing version for a routine upload.
2. In App Store Connect, confirm the existing app record for `app.transformable.wanderwheel` and choose a build number that is unused and newer than the latest uploaded build. Verify the latest upload in App Store Connect; do not infer it from `app.json`.
3. Inspect Xcode's available Apple account/team and project signing settings. Use this project's verified team and automatic signing; never copy credentials into commands, logs, or documentation. An App Store Connect app record is required. If it is missing, have the app owner create it, then retry export/upload from the archive.
4. This project is Expo with generated iOS native files and a custom `withCarPlay` plugin. Review native diffs before prebuild. When the native project is intentionally synchronized, from `apps/mobile` run `pnpm generate:icons` if the icon sources changed, then `EXPO_OFFLINE=1 pnpm exec expo prebuild --platform ios --no-install`. Do not apply prebuild blindly over native-only changes. If sandbox restrictions block prebuild, request host access and retry; do not abandon a partial operation without checking/restoring its effects.

## Archive and upload

Set `TEAM` to the team verified in Xcode for this app and `BUILD` to the unused build selected above. Set `REL` to a unique temporary release directory. Run from `apps/mobile`:

```sh
TEAM='YOUR_VERIFIED_TEAM_ID'
BUILD='NEXT_UNUSED_BUILD_NUMBER'
REL="${TMPDIR:-/tmp}/wanderwheel-release-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$REL"
```

Inspect `ios/Wanderwheel/Info.plist` first. If it contains a literal `CFBundleVersion` that Xcode's `CURRENT_PROJECT_VERSION` does not override, save that exact file outside the project and temporarily set the archive build number in the plist. Install a cleanup trap that restores the saved file on success, failure, or interruption. Check for concurrent edits before restoration; never overwrite someone else's changes. If Xcode resolves the build number from build settings, avoid editing the plist.

Archive using the verified workspace and scheme:

```sh
xcodebuild -workspace ios/Wanderwheel.xcworkspace \
  -scheme Wanderwheel -configuration Release \
  -destination 'generic/platform=iOS' \
  -archivePath "$REL/Wanderwheel.xcarchive" \
  -allowProvisioningUpdates DEVELOPMENT_TEAM="$TEAM" \
  CODE_SIGN_STYLE=Automatic CURRENT_PROJECT_VERSION="$BUILD" \
  archive 2>&1 | tee "$REL/archive.log"
```

Do not add a deployment target override unless this project's build demonstrates it is needed. A different project may need an Xcode/CocoaPods compatibility override; retain Wanderwheel's existing higher minimum if present.

Verify the archive before upload. Inspect `Products/Applications/Wanderwheel.app/Info.plist` and archive `Info.plist` `ApplicationProperties` for bundle ID, marketing version, build number, and signing team. Confirm the display name is Wanderwheel, and verify archive path, scheme, and product. Then run:

```sh
codesign --verify --deep --strict --verbose=2 "$REL/Wanderwheel.xcarchive/Products/Applications/Wanderwheel.app"
```

Create `$REL/ExportOptions.plist` using the following values, replacing the team placeholder with the verified team:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>destination</key><string>upload</string>
  <key>method</key><string>app-store-connect</string>
  <key>signingStyle</key><string>automatic</string>
  <key>teamID</key><string>YOUR_VERIFIED_TEAM_ID</string>
  <key>manageAppVersionAndBuildNumber</key><true/>
</dict></plist>
```

`manageAppVersionAndBuildNumber` lets export manage the version/build values; inspect exported metadata/logs to confirm the final build identity. Export and upload:

```sh
xcodebuild -exportArchive \
  -archivePath "$REL/Wanderwheel.xcarchive" \
  -exportPath "$REL/export" \
  -exportOptionsPlist "$REL/ExportOptions.plist" \
  -allowProvisioningUpdates 2>&1 | tee "$REL/upload.log"
```

Treat the upload as complete only after the logs show `EXPORT SUCCEEDED` and `Upload succeeded`. A message that the package is processing means Apple received it; processing and tester availability are separate later states. Report warnings, including symbol/dSYM warnings, even when upload succeeds.

## Closeout

Restore any temporary plist edit with the cleanup trap, inspect `git status --short` and `git diff`, and confirm no unintended project changes remain. Record archive identity and upload result separately. Do not claim TestFlight availability until App Store Connect finishes processing and exposes the build to testers. Keep release logs and archives in the unique temporary release directory, not in source control. Never write Apple passwords, API keys, or private signing material into this guide.
