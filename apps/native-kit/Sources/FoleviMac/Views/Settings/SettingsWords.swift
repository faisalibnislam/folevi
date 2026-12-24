// What the account and workspace pages share: lists of the server's rows, and its dates, sizes and prices in the
// web's words (BillingSection.tsx, AiCredits.tsx, lib/format.ts).
#if os(macOS) || os(iOS)
import SwiftUI
import FoleviDesign
import FoleviEngine

/// A row of a list the server sent, for ForEach.
struct SettingsJRow: Identifiable {
    var id: String
    var j: J
    static func list(_ rows: [J], key: String = "id") -> [SettingsJRow] {
        rows.enumerated().map { SettingsJRow(id: $0.element[key].string ?? "\($0.offset)", j: $0.element) }
    }
}

enum SettingsWords {
    /// No prices, and nothing about buying, in the iPad app (App Store 3.1.1, docs/IOS.md).
    #if os(iOS)
    static let sellsHere = false
    #else
    static let sellsHere = true
    #endif

    private static func utc(_ ms: Double, _ format: String) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = format
        return f.string(from: Date(timeIntervalSince1970: ms / 1000))
    }

    /// "Dec 28, 2026": billing dates are UTC, as the server's and Polar's.
    static func billingDate(_ ms: Double) -> String { utc(ms, "MMM d, yyyy") }

    /// "October 1", with the year when it isn't this one (creditDate).
    static func creditDate(_ ms: Double, now: Date = Date()) -> String {
        let year = utc(ms, "yyyy") == utc(now.timeIntervalSince1970 * 1000, "yyyy")
        return utc(ms, year ? "MMMM d" : "MMMM d, yyyy")
    }

    /// "Oct 3" for a "2026-10-03" day.
    static func shortDay(_ day: String) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd"
        return f.date(from: day).map { utc($0.timeIntervalSince1970 * 1000, "MMM d") } ?? day
    }

    /// "2 hours ago", "in 5 days".
    static func relative(_ ms: Double, now: Date = Date()) -> String {
        let date = Date(timeIntervalSince1970: ms / 1000)
        if abs(date.timeIntervalSince(now)) < 60 { return "just now" }
        let f = RelativeDateTimeFormatter()
        f.locale = Locale(identifier: "en_US")
        return f.localizedString(for: date, relativeTo: now)
    }

    static func count(_ n: Double) -> String { Int(n).formatted(.number.locale(Locale(identifier: "en_US"))) }
    static func plural(_ n: Double, _ word: String) -> String { "\(count(n)) \(word)\(Int(n) == 1 ? "" : "s")" }
    /// "12 AI credits".
    static func credits(_ n: Double) -> String { plural(n, "AI credit") }

    /// "$8", "$8.50".
    static func price(_ cents: Double) -> String {
        let c = Int(cents.rounded())
        return c % 100 == 0 ? "$\(c / 100)" : String(format: "$%.2f", Double(c) / 100)
    }

    /// "1 GB", "1.5 GB", "20 GB", counted as plans are.
    static func bytes(_ n: Double) -> String {
        func fixed(_ v: Double, _ small: Bool) -> String {
            let s = String(format: small ? "%.1f" : "%.0f", v)
            return s.hasSuffix(".0") ? String(s.dropLast(2)) : s
        }
        let kb = 1024.0, mb = kb * kb, gb = mb * kb
        if n < mb { return "\(max(0, Int((n / kb).rounded()))) KB" }
        if n < gb { return "\(fixed(n / mb, n < 10 * mb)) MB" }
        return "\(fixed(n / gb, n < 10 * gb)) GB"
    }

    static func tier(_ t: String?) -> String {
        switch t {
        case "free": "Free"
        case "core": "Core"
        case "pro": "Pro"
        case "pro_ai": "Pro AI"
        default: "Plan"
        }
    }

    static func per(_ interval: String?) -> String { interval == "year" ? "year" : "month" }

    static func places(_ j: J) -> String {
        let p = j["places"].array.compactMap(\.string)
        return p.isEmpty ? "no places" : p.joined(separator: ", ")
    }

    static func capitalized(_ s: String) -> String { s.prefix(1).uppercased() + s.dropFirst() }
}

/// A small label beside a name ("Active", "Past due", "View only").
struct SettingsChip: View {
    let text: String
    var danger = false
    @Environment(\.colorScheme) private var scheme

    init(_ text: String, danger: Bool = false) { self.text = text; self.danger = danger }

    var body: some View {
        Text(text).sFont(.role(.footnote), MacLook.Text.small).lineLimit(1).fixedSize()
            .foregroundStyle(SettingsColor.v(danger ? "color-danger" : "color-muted", scheme))
            .padding(.horizontal, 7).padding(.vertical, 2)
            .background(Capsule().fill(danger ? SettingsColor.v("color-danger", scheme).opacity(0.12) : SettingsColor.v("glass-hover", scheme)))
    }
}

/// How much of something is used or left. `left`: it turns red when little is.
struct SettingsMeter: View {
    let label: String
    let fraction: Double
    var left = false

    var body: some View {
        let f = min(1, max(0, fraction))
        ProgressView(value: f).tint((left ? f < 0.1 : f > 0.9) ? .red : nil)
            .accessibilityLabel(label).accessibilityValue("\(Int((f * 100).rounded()))%")
    }
}

/// A secret shown once: selectable, with Copy.
struct SettingsSecret: View {
    let value: String
    let copied: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            Text(value).sMono().textSelection(.enabled).lineLimit(2).truncationMode(.middle).frame(maxWidth: .infinity, alignment: .leading)
            SButton("Copy", icon: .copy) {
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(value, forType: .string)
                copied()
            }
        }
    }
}
#endif
