import AVFoundation
import CarPlay
import Foundation
import MapKit
import MediaPlayer

final class CarPlayBridgeState {
  static let shared = CarPlayBridgeState()

  var snapshot: [String: Any] = [:]
  weak var sceneDelegate: CarPlaySceneDelegate?

  var onCheckIn: ((String, Int) -> Void)?
  var onPlayBriefing: (() -> Void)?
  var onToggleLiveShare: (() -> Void)?
  var onSelectDay: ((Int) -> Void)?
  var onSelectTrip: ((String) -> Void)?
  var onRequestPitStops: ((String) -> Void)?
  var onAddPitStop: ((String) -> Void)?

  private let synthesizer = AVSpeechSynthesizer()

  func updateSnapshot(_ next: [String: Any]) {
    snapshot = next
    DispatchQueue.main.async { [weak self] in
      self?.sceneDelegate?.reloadTemplates()
    }
  }

  func speak(_ text: String) {
    let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard !trimmed.isEmpty else { return }

    let session = AVAudioSession.sharedInstance()
    try? session.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers, .interruptSpokenAudioAndMixWithOthers])
    try? session.setActive(true, options: [])

    if synthesizer.isSpeaking {
      synthesizer.stopSpeaking(at: .immediate)
    }
    let utterance = AVSpeechUtterance(string: trimmed)
    utterance.rate = AVSpeechUtteranceDefaultSpeechRate
    synthesizer.speak(utterance)
  }

  func stopSpeaking() {
    if synthesizer.isSpeaking {
      synthesizer.stopSpeaking(at: .immediate)
    }
    try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
  }

  func navigateTo(lat: Double, lng: Double, name: String, navApp: String) {
    DispatchQueue.main.async {
      if navApp == "google_maps",
         let url = URL(string: "comgooglemaps://?daddr=\(lat),\(lng)&directionsmode=driving"),
         UIApplication.shared.canOpenURL(url) {
        UIApplication.shared.open(url, options: [:], completionHandler: nil)
        return
      }
      if navApp == "waze",
         let url = URL(string: "waze://?ll=\(lat),\(lng)&navigate=yes"),
         UIApplication.shared.canOpenURL(url) {
        UIApplication.shared.open(url, options: [:], completionHandler: nil)
        return
      }
      let placemark = MKPlacemark(coordinate: CLLocationCoordinate2D(latitude: lat, longitude: lng))
      let item = MKMapItem(placemark: placemark)
      item.name = name
      item.openInMaps(launchOptions: [
        MKLaunchOptionsDirectionsModeKey: MKLaunchOptionsDirectionsModeDriving
      ])
    }
  }

  func appleMusicNowPlaying() -> [String: Any]? {
    let status = MPMediaLibrary.authorizationStatus()
    guard status == .authorized else { return nil }
    guard let item = MPMusicPlayerController.systemMusicPlayer.nowPlayingItem,
          let title = item.title, !title.isEmpty else {
      return nil
    }
    var result: [String: Any] = [
      "title": title,
      "source": "apple_music"
    ]
    if let artist = item.artist, !artist.isEmpty {
      result["artist"] = artist
    }
    if let album = item.albumTitle, !album.isEmpty {
      result["album"] = album
    }
    return result
  }
}

@objc(CarPlaySceneDelegate)
public class CarPlaySceneDelegate: UIResponder, CPTemplateApplicationSceneDelegate {
  private var interfaceController: CPInterfaceController?
  private var todayTemplate: CPListTemplate?
  private var pitStopsTemplate: CPListTemplate?
  private var tripsTemplate: CPListTemplate?

  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didConnect interfaceController: CPInterfaceController
  ) {
    self.interfaceController = interfaceController
    CarPlayBridgeState.shared.sceneDelegate = self
    let root = buildRootTabBar()
    interfaceController.setRootTemplate(root, animated: true, completion: nil)
  }

  public func templateApplicationScene(
    _ templateApplicationScene: CPTemplateApplicationScene,
    didDisconnectInterfaceController interfaceController: CPInterfaceController
  ) {
    self.interfaceController = nil
    if CarPlayBridgeState.shared.sceneDelegate === self {
      CarPlayBridgeState.shared.sceneDelegate = nil
    }
  }

  private func buildRootTabBar() -> CPTabBarTemplate {
    let today = CPListTemplate(title: "Today", sections: buildTodaySections())
    today.tabImage = UIImage(systemName: "sun.max.fill")

    let pitStops = CPListTemplate(title: "Pit Stops", sections: buildPitStopCategorySections())
    pitStops.tabImage = UIImage(systemName: "fuelpump.fill")

    let trips = CPListTemplate(title: "Trips", sections: buildTripsSections())
    trips.tabImage = UIImage(systemName: "map.fill")

    self.todayTemplate = today
    self.pitStopsTemplate = pitStops
    self.tripsTemplate = trips

    return CPTabBarTemplate(templates: [today, pitStops, trips])
  }

  func reloadTemplates() {
    todayTemplate?.updateSections(buildTodaySections())
    pitStopsTemplate?.updateSections(buildPitStopCategorySections())
    tripsTemplate?.updateSections(buildTripsSections())
  }

  private func buildTodaySections() -> [CPListSection] {
    let snap = CarPlayBridgeState.shared.snapshot
    let dayTitle = (snap["dayTitle"] as? String) ?? "Today"
    let weather = (snap["weatherSummary"] as? String) ?? "Tap to hear daily briefing"
    let sharing = (snap["sharingLocation"] as? Bool) ?? false
    let canEdit = (snap["canEdit"] as? Bool) ?? false
    let navApp = (snap["preferredNavApp"] as? String) ?? "apple_maps"

    let briefingItem = CPListItem(text: "Play Daily Briefing", detailText: "\(dayTitle) · \(weather)")
    briefingItem.handler = { _, completion in
      CarPlayBridgeState.shared.onPlayBriefing?()
      completion()
    }

    let shareItem = CPListItem(
      text: sharing ? "Sharing Live Van Location" : "Share Live Van Location",
      detailText: sharing ? "Tap to stop sharing" : "Tap to start sharing"
    )
    shareItem.handler = { _, completion in
      CarPlayBridgeState.shared.onToggleLiveShare?()
      completion()
    }

    let actionsSection = CPListSection(items: [briefingItem, shareItem], header: "Copilot", sectionIndexTitle: nil)

    let rawStops = (snap["stops"] as? [[String: Any]]) ?? []
    let stopItems: [CPListItem] = rawStops.prefix(10).map { stop in
      let name = (stop["name"] as? String) ?? "Stop"
      let timeLabel = (stop["timeLabel"] as? String) ?? ""
      let status = (stop["status"] as? String) ?? "planned"
      let kind = (stop["kind"] as? String) ?? "stop"
      let detail = [timeLabel, kind.capitalized, status == "logged" ? "Visited" : "Planned"]
        .filter { !$0.isEmpty }
        .joined(separator: " · ")

      let item = CPListItem(text: name, detailText: detail)
      item.handler = { [weak self] _, completion in
        self?.openStopDetail(stop, canEdit: canEdit, navApp: navApp)
        completion()
      }
      return item
    }

    let stopsSection = CPListSection(
      items: stopItems.isEmpty ? [CPListItem(text: "No stops scheduled today", detailText: "Add stops on iPhone or via Pit Stops")] : stopItems,
      header: dayTitle,
      sectionIndexTitle: nil
    )

    return [actionsSection, stopsSection]
  }

  private func openStopDetail(_ stop: [String: Any], canEdit: Bool, navApp: String) {
    let stopId = (stop["id"] as? String) ?? ""
    let name = (stop["name"] as? String) ?? "Stop"
    let kind = (stop["kind"] as? String) ?? "stop"
    let status = (stop["status"] as? String) ?? "planned"
    let timeLabel = (stop["timeLabel"] as? String) ?? ""
    let note = (stop["note"] as? String) ?? ""
    let revision = (stop["revision"] as? Int) ?? 1

    var infoItems: [CPInformationItem] = [
      CPInformationItem(title: "Status", detail: status == "logged" ? "Visited" : "Planned"),
      CPInformationItem(title: "Type", detail: kind.capitalized)
    ]
    if !timeLabel.isEmpty {
      infoItems.append(CPInformationItem(title: "Time", detail: timeLabel))
    }
    if !note.isEmpty {
      infoItems.append(CPInformationItem(title: "Notes", detail: note))
    }

    var actions: [CPTextButton] = []

    if let lat = stop["lat"] as? Double, let lng = stop["lng"] as? Double {
      let navBtn = CPTextButton(title: "Navigate", textStyle: .confirm) { _ in
        CarPlayBridgeState.shared.navigateTo(lat: lat, lng: lng, name: name, navApp: navApp)
      }
      actions.append(navBtn)
    }

    if canEdit && status != "logged" && !stopId.isEmpty {
      let checkInBtn = CPTextButton(title: "Check In", textStyle: .normal) { [weak self] _ in
        CarPlayBridgeState.shared.onCheckIn?(stopId, revision)
        self?.interfaceController?.popTemplate(animated: true, completion: nil)
      }
      actions.append(checkInBtn)
    }

    if !note.isEmpty {
      let speakBtn = CPTextButton(title: "Read Notes", textStyle: .normal) { _ in
        CarPlayBridgeState.shared.speak("\(name). \(note)")
      }
      actions.append(speakBtn)
    }

    let template = CPInformationTemplate(title: name, layout: .leading, items: infoItems, actions: actions)
    interfaceController?.pushTemplate(template, animated: true, completion: nil)
  }

  private func buildPitStopCategorySections() -> [CPListSection] {
    let categories: [(String, String, String)] = [
      ("fuel", "Fuel & EV Chargers", "Projected stations along your route"),
      ("camp", "Campgrounds", "Overnight & RV parks nearby"),
      ("utility", "Van Utilities", "Water, dump stations & rest areas"),
      ("food", "Food & Coffee", "Diners, cafes & local stops")
    ]

    let items: [CPListItem] = categories.map { (key, title, detail) in
      let item = CPListItem(text: title, detailText: detail)
      item.handler = { [weak self] _, completion in
        CarPlayBridgeState.shared.onRequestPitStops?(key)
        self?.openPitStopPOI(category: key, title: title)
        completion()
      }
      return item
    }
    return [CPListSection(items: items)]
  }

  private func openPitStopPOI(category: String, title: String) {
    let snap = CarPlayBridgeState.shared.snapshot
    let navApp = (snap["preferredNavApp"] as? String) ?? "apple_maps"
    let canEdit = (snap["canEdit"] as? Bool) ?? false
    let rawPitStops = (snap["pitStops"] as? [[String: Any]]) ?? []
    let filtered = rawPitStops.filter { ($0["category"] as? String) == category }

    let pois: [CPPointOfInterest] = filtered.prefix(12).compactMap { stop in
      guard let lat = stop["lat"] as? Double,
            let lng = stop["lng"] as? Double else { return nil }
      let id = (stop["id"] as? String) ?? ""
      let name = (stop["name"] as? String) ?? "Stop"
      let subtitle = (stop["subtitle"] as? String) ?? ""
      let placemark = MKPlacemark(coordinate: CLLocationCoordinate2D(latitude: lat, longitude: lng))
      let mapItem = MKMapItem(placemark: placemark)
      mapItem.name = name

      let poi = CPPointOfInterest(
        location: mapItem,
        title: name,
        subtitle: subtitle,
        summary: subtitle,
        detailTitle: name,
        detailSubtitle: subtitle,
        detailSummary: nil,
        pinImage: nil
      )

      poi.primaryButton = CPTextButton(title: "Navigate", textStyle: .confirm) { _ in
        CarPlayBridgeState.shared.navigateTo(lat: lat, lng: lng, name: name, navApp: navApp)
      }
      if canEdit && !id.isEmpty {
        poi.secondaryButton = CPTextButton(title: "Add to Today", textStyle: .normal) { _ in
          CarPlayBridgeState.shared.onAddPitStop?(id)
        }
      }
      return poi
    }

    let poiTemplate = CPPointOfInterestTemplate(title: title, pointsOfInterest: pois, selectedIndex: NSNotFound)
    interfaceController?.pushTemplate(poiTemplate, animated: true, completion: nil)
  }

  private func buildTripsSections() -> [CPListSection] {
    let snap = CarPlayBridgeState.shared.snapshot
    let tripTitle = (snap["tripTitle"] as? String) ?? "Wanderwheel"
    let dayIndex = (snap["dayIndex"] as? Int) ?? 0
    let isOffline = (snap["isOffline"] as? Bool) ?? false
    let isDemo = (snap["isDemo"] as? Bool) ?? true

    let statusText = isDemo ? "Demo Mode" : (isOffline ? "Offline · Using Cached Data" : "Synced")
    let statusItem = CPListItem(text: tripTitle, detailText: statusText)
    let statusSection = CPListSection(items: [statusItem], header: "Active Trip", sectionIndexTitle: nil)

    let rawDays = (snap["days"] as? [[String: Any]]) ?? []
    let dayItems: [CPListItem] = rawDays.enumerated().prefix(12).map { (idx, day) in
      let city = (day["label"] as? String) ?? (day["city"] as? String) ?? "Day \(idx + 1)"
      let date = (day["date"] as? String) ?? ""
      let activeMarker = idx == dayIndex ? "Active · " : ""
      let item = CPListItem(text: "Day \(idx + 1) · \(city)", detailText: "\(activeMarker)\(date)")
      item.handler = { _, completion in
        CarPlayBridgeState.shared.onSelectDay?(idx)
        completion()
      }
      return item
    }
    let daysSection = CPListSection(items: dayItems, header: "Switch Day", sectionIndexTitle: nil)

    let rawTrips = (snap["trips"] as? [[String: Any]]) ?? []
    let tripItems: [CPListItem] = rawTrips.prefix(8).map { trip in
      let id = (trip["id"] as? String) ?? ""
      let title = (trip["title"] as? String) ?? "Trip"
      let status = (trip["status"] as? String) ?? "planned"
      let item = CPListItem(text: title, detailText: status.capitalized)
      item.handler = { _, completion in
        if !id.isEmpty {
          CarPlayBridgeState.shared.onSelectTrip?(id)
        }
        completion()
      }
      return item
    }
    let tripsSection = CPListSection(items: tripItems, header: "Switch Trip", sectionIndexTitle: nil)

    return tripItems.isEmpty ? [statusSection, daysSection] : [statusSection, daysSection, tripsSection]
  }
}
