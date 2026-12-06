// Which build a report comes from: the DSN from the app's Info.plist (`FoleviSentryDSN`, from the build setting
// FOLEVI_SENTRY_DSN, empty in Debug so local runs and tests never report), the release name
// `com.folevi.<app>@<version>` (the build number goes in `dist`, never shown anywhere) and the environment.
import Foundation

public enum DiagnosticsRelease {
    /// The Info.plist key that holds the DSN.
    public static let dsnInfoKey = "FoleviSentryDSN"

    /// The DSN when it is set to a real https URL (an unexpanded "$(FOLEVI_SENTRY_DSN)" or blank counts as unset).
    public static func dsn(_ value: Any?) -> String? {
        guard let s = (value as? String)?.trimmingCharacters(in: .whitespacesAndNewlines), !s.isEmpty else { return nil }
        guard s.hasPrefix("https://"), !s.contains("$("), URL(string: s)?.host != nil else { return nil }
        return s
    }

    /// `com.folevi.mac@1.9.90`, `com.folevi.ios@1.9.90`.
    public static func releaseName(app: String, version: String) -> String {
        "com.folevi.\(app)@\(version)"
    }

    /// "testflight" for a TestFlight build of the iPhone and iPad app (its receipt is a sandbox receipt),
    /// "production" for everything else.
    public static func environment(receiptFileName: String?) -> String {
        receiptFileName == "sandboxReceipt" ? "testflight" : "production"
    }
}
