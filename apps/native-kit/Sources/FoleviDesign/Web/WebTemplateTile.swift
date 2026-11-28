// A built-in template's icon on its pastel tile, shared by the Mac and iPad Templates screen (FoleviMac) and the
// iPhone's (FoleviPhone), as the web's ui/TemplateIcon.tsx TemplateTile.
import SwiftUI

/// A built-in template's icon on its pastel tile (ui/TemplateIcon.tsx TemplateTile).
public struct WebTemplateTile: View {
    let name: String
    public init(name: String) { self.name = name }
    @Environment(\.colorScheme) private var scheme

    /// The web's icon names in its order (the tint follows the position).
    static let icons: [(String, WebIcon?)] = [
        ("book-open", .bookOpen), ("briefcase", .briefcase), ("bug", .bug), ("calendar-check", .calendarCheck), ("calendar-range", .calendarRange),
        ("chef-hat", .chefHat), ("clipboard-list", .clipboardList), ("compass", .compass), ("dumbbell", .dumbbell), ("flask-conical", .flaskConical),
        ("graduation-cap", .graduationCap), ("heart", .heart), ("history", .rotateCcwClock), ("lightbulb", .lightbulb), ("messages-square", .messagesSquare),
        ("party-popper", .partyPopper), ("pen-line", .penLine), ("plane", .plane), ("refresh-cw", .refreshCw), ("scale", .scale),
        ("sun", .sun), ("target", .target), ("timer", .timer), ("user-round-search", .userRoundSearch), ("users", .users), ("wallet", .wallet),
    ]
    static let tints = ["#e0607e", "#e8844a", "#d6a21e", "#6fa83a", "#2fa58a", "#3a9cc9", "#5b7fe0", "#8a6ee0", "#c465c9", "#d9738f"]

    public var body: some View {
        let index = Self.icons.firstIndex { $0.0 == name }
        let hue = RGBA(hex: Self.tints[index.map { ($0 * 3) % Self.tints.count } ?? 0]) ?? RGBA(224, 96, 126)
        let icon = index.flatMap { Self.icons[$0].1 } ?? .fileText
        WebIconView(icon, size: 18, strokeWidth: 1.75)
            .foregroundStyle(hue.oklabMix((WebStyles.vars["color-heading"]?.resolve(scheme) ?? RGBA(0, 0, 0, 1)), 0.78).color)
            .frame(width: 36, height: 36)
            .background(RoundedRectangle(cornerRadius: FoleviTokens.Radius.control, style: .circular).fill(hue.opacity(0.17).color))
    }
}
