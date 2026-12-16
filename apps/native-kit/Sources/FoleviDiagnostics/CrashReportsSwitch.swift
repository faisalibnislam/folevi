// The per-device "Send crash reports" switch (the owner, 2026-12-01): on by default, kept in UserDefaults under
// `folevi.crashReports`, shown in Settings > About on the Mac, the iPad and the iPhone. FoleviCrashReporter starts
// Sentry when it's on and stops it when it's turned off, without a relaunch.
import Foundation
import Observation

@MainActor @Observable
public final class CrashReportsSwitch {
    /// The UserDefaults key (a Bool; missing means on).
    public nonisolated static let defaultsKey = "folevi.crashReports"
    /// What Settings says.
    public nonisolated static let title = "Send crash reports"
    public nonisolated static let subtitle = "Crash reports help fix bugs. They never include your notes."

    public static let shared = CrashReportsSwitch()

    public private(set) var isOn: Bool

    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private var listeners: [@MainActor (Bool) -> Void] = []

    public init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        self.isOn = Self.isOn(in: defaults)
    }

    /// Turns reports on or off on this device; the listeners (the reporter) hear it at once.
    public func set(_ on: Bool) {
        defaults.set(on, forKey: Self.defaultsKey)
        guard on != isOn else { return }
        isOn = on
        for listener in listeners { listener(on) }
    }

    /// Called with the new value each time the switch changes.
    public func onChange(_ listener: @escaping @MainActor (Bool) -> Void) {
        listeners.append(listener)
    }

    /// The stored value, readable off the main actor (Sentry calls beforeSend on its own queues).
    public nonisolated static func isOn(in defaults: UserDefaults = .standard) -> Bool {
        defaults.object(forKey: defaultsKey) as? Bool ?? true
    }
}
