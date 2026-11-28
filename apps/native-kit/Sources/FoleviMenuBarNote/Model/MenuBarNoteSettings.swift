// The menu bar note panel's own settings (from Notlet's AppSettings): its size, pin, window mode, and per place what's
// written and not saved yet and where notes go. Kept in the defaults the Mac app hands in (Folevi Dev has its own).
import AppKit
import Observation

@MainActor
@Observable
public final class MenuBarNoteSettings {
    public enum PanelSize: String, CaseIterable, Identifiable, Sendable {
        case small, medium, large, gigantic
        public var id: String { rawValue }
        public var size: CGSize {
            switch self {
            case .small: CGSize(width: 400, height: 260)
            case .medium: CGSize(width: 440, height: 320)
            case .large: CGSize(width: 540, height: 440)
            case .gigantic: CGSize(width: 680, height: 600)
            }
        }
        var title: String {
            switch self {
            case .small: "Small"
            case .medium: "Medium"
            case .large: "Large"
            case .gigantic: "Extra large"
            }
        }
    }

    enum ScreenshotFormat: String, CaseIterable, Identifiable { case automatic, png, jpeg; var id: String { rawValue } }

    /// The smallest the panel resizes to: the footer (Saves to, its place, Add as a task, Screenshot, Save), a row of
    /// screenshots and a few lines of text still fit.
    static let minimumPanelSize = CGSize(width: 400, height: 260)

    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private var isLoading = true

    enum Key {
        static let prefix = "folevi.menubarnote."
        static let panelWidth = prefix + "panelWidth", panelHeight = prefix + "panelHeight"
        static let panelPinned = prefix + "pinned", panelDetached = prefix + "detached", pinnedOrigin = prefix + "pinnedOrigin"
        static let drafts = prefix + "drafts", destination = prefix + "destination", recent = prefix + "recentDestinations"
        static let screenshotSound = prefix + "screenshotSound"
    }

    var animatePopover = true
    var screenshotFormat: ScreenshotFormat = .automatic
    var screenshotDownscale = true
    var screenshotSound = true { didSet { save(screenshotSound, Key.screenshotSound) } }
    /// It starts at the smallest size (the owner, 2026-11-28); resized, it's remembered.
    var panelSize = PanelSize.small.size {
        didSet {
            guard !isLoading else { return }
            defaults.set(Double(panelSize.width), forKey: Key.panelWidth)
            defaults.set(Double(panelSize.height), forKey: Key.panelHeight)
        }
    }
    public var isPinned = false { didSet { save(isPinned, Key.panelPinned) } }
    public var isDetached = false { didSet { save(isDetached, Key.panelDetached) } }
    /// What's written in the box and not saved yet, per place: kept when the panel closes or Folevi quits.
    var drafts: [String: String] = [:] { didSet { guard !isLoading else { return }; defaults.set(drafts, forKey: Key.drafts) } }
    var pinnedOrigin: CGPoint? {
        didSet {
            guard !isLoading else { return }
            if let p = pinnedOrigin { defaults.set([Double(p.x), Double(p.y)], forKey: Key.pinnedOrigin) } else { defaults.removeObject(forKey: Key.pinnedOrigin) }
        }
    }
    /// Where "Save to note" puts a dot, remembered per place (`NoteDestination`).
    var destinations: [String: NoteDestination] = [:] {
        didSet {
            guard !isLoading, let data = try? JSONEncoder().encode(destinations) else { return }
            defaults.set(data, forKey: Key.destination)
        }
    }

    /// The places picked last, newest first, per place (the picker's Recent).
    var recentDestinations: [String: [NoteDestination]] = [:] {
        didSet {
            guard !isLoading, let data = try? JSONEncoder().encode(recentDestinations) else { return }
            defaults.set(data, forKey: Key.recent)
        }
    }

    public init(defaults: UserDefaults) {
        self.defaults = defaults
        let d = defaults
        if d.object(forKey: Key.screenshotSound) != nil { screenshotSound = d.bool(forKey: Key.screenshotSound) }
        let w = d.double(forKey: Key.panelWidth), h = d.double(forKey: Key.panelHeight)
        if w > 0, h > 0 { panelSize = CGSize(width: max(Self.minimumPanelSize.width, w), height: max(Self.minimumPanelSize.height, h)) }
        isPinned = d.bool(forKey: Key.panelPinned)
        isDetached = d.bool(forKey: Key.panelDetached)
        drafts = (d.dictionary(forKey: Key.drafts) as? [String: String]) ?? [:]
        if let p = d.array(forKey: Key.pinnedOrigin) as? [Double], p.count == 2 { pinnedOrigin = CGPoint(x: p[0], y: p[1]) }
        if let data = d.data(forKey: Key.destination), let saved = try? JSONDecoder().decode([String: NoteDestination].self, from: data) { destinations = saved }
        if let data = d.data(forKey: Key.recent), let saved = try? JSONDecoder().decode([String: [NoteDestination]].self, from: data) { recentDestinations = saved }
        isLoading = false
    }

    private func save(_ value: Any, _ key: String) {
        guard !isLoading else { return }
        defaults.set(value, forKey: key)
    }

    /// The panel follows the Mac's appearance, as Folevi's other panels do.
    var nsAppearance: NSAppearance? { nil }
}
