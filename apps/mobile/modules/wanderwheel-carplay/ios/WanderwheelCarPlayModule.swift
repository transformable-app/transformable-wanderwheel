import ExpoModulesCore

public class WanderwheelCarPlayModule: Module {
  public func definition() -> ModuleDefinition {
    Name("WanderwheelCarPlay")

    Events(
      "onCarPlayCheckIn",
      "onCarPlayPlayBriefing",
      "onCarPlayToggleLiveShare",
      "onCarPlaySelectDay",
      "onCarPlaySelectTrip",
      "onCarPlayRequestPitStops",
      "onCarPlayAddPitStop"
    )

    OnCreate {
      let state = CarPlayBridgeState.shared
      state.onCheckIn = { [weak self] stopId, revision in
        self?.sendEvent("onCarPlayCheckIn", ["stopId": stopId, "revision": revision])
      }
      state.onPlayBriefing = { [weak self] in
        self?.sendEvent("onCarPlayPlayBriefing", [:])
      }
      state.onToggleLiveShare = { [weak self] in
        self?.sendEvent("onCarPlayToggleLiveShare", [:])
      }
      state.onSelectDay = { [weak self] index in
        self?.sendEvent("onCarPlaySelectDay", ["index": index])
      }
      state.onSelectTrip = { [weak self] tripId in
        self?.sendEvent("onCarPlaySelectTrip", ["tripId": tripId])
      }
      state.onRequestPitStops = { [weak self] category in
        self?.sendEvent("onCarPlayRequestPitStops", ["category": category])
      }
      state.onAddPitStop = { [weak self] pitStopId in
        self?.sendEvent("onCarPlayAddPitStop", ["pitStopId": pitStopId])
      }
    }

    Function("setSnapshot") { (snapshot: [String: Any]) in
      CarPlayBridgeState.shared.updateSnapshot(snapshot)
    }

    Function("speakBriefing") { (text: String) in
      CarPlayBridgeState.shared.speak(text)
    }

    Function("stopSpeaking") {
      CarPlayBridgeState.shared.stopSpeaking()
    }

    Function("navigateTo") { (lat: Double, lng: Double, name: String, navApp: String) in
      CarPlayBridgeState.shared.navigateTo(lat: lat, lng: lng, name: name, navApp: navApp)
    }

    AsyncFunction("getAppleMusicNowPlaying") { () -> [String: Any]? in
      return CarPlayBridgeState.shared.appleMusicNowPlaying()
    }
  }
}
