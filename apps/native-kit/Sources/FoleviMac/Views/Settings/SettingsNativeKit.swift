// Settings' pieces in the Mac's native look (docs/MAC_NATIVE_LOOK.md, 2026-11-18). The Settings window sets
// `settingsNative`, and SettingsKit's pieces (the card, text, switch, pop-up, field, buttons, terms, dialogs) then
// draw as stock macOS controls in Folevi's own type (MacLook.Text), with the MacLook metrics and colours; without it they draw as
// the web's (the iPad's wide layout, and the Mac's other callers of SettingsSwitch and SettingsSelect, keep that).
// The wrappers here (SButton, SIconButton, SSpinner, SIcon, sFont) are what the sections use in place of the web
// components, so one section's code draws both ways.
#if os(macOS) || os(iOS)
import SwiftUI
import FoleviDesign
#if os(macOS)
import AppKit
#endif

private struct NativeKey: EnvironmentKey {
    static let defaultValue = false
}

private struct HighlightKey: EnvironmentKey {
    static let defaultValue: String? = nil
}

extension EnvironmentValues {
    /// Settings draws in the Mac's native look (the Settings window). Never set on the iPad.
    var settingsNative: Bool {
        get { self[NativeKey.self] }
        set { self[NativeKey.self] = newValue }
    }

    /// The anchor of the card or row Settings' search went to: it shows a highlight for a moment.
    var settingsHighlight: String? {
        get { self[HighlightKey.self] }
        set { self[HighlightKey.self] = newValue }
    }
}

/// Where Settings' search can scroll to: a card by its title (or its own anchor), a switch row by its label.
enum SettingsAnchor {
    static func card(_ name: String) -> String { "card:\(name)" }
    static func row(_ name: String) -> String { "row:\(name)" }
}

/// `<Button>` in Settings: the web's button, or a native push button in the Settings window (primary is the
/// accent's prominent button, danger a destructive one, quiet a borderless one; `.sm` a small control).
struct SButton: View {
    let title: String
    var icon: WebIcon?
    var iconSize: CGFloat = 15
    var variant: WebButtonVariant = .secondary
    var size: WebButtonSize = .md
    let action: () -> Void
    @Environment(\.settingsNative) private var native

    init(_ title: String, icon: WebIcon? = nil, iconSize: CGFloat = 15, variant: WebButtonVariant = .secondary, size: WebButtonSize = .md, action: @escaping () -> Void = {}) {
        self.title = title
        self.icon = icon
        self.iconSize = iconSize
        self.variant = variant
        self.size = size
        self.action = action
    }

    var body: some View {
        if native {
            NativeSettingsButton(title: title, icon: icon, variant: variant, small: size == .sm, action: action)
        } else {
            WebButton(title, icon: icon, iconSize: iconSize, variant: variant, size: size, action: action)
        }
    }
}

/// `<IconButton>` in Settings: the web's, or a borderless symbol button with its tooltip in the Settings window.
struct SIconButton: View {
    let icon: WebIcon
    let label: String
    let action: () -> Void
    @Environment(\.settingsNative) private var native

    init(_ icon: WebIcon, label: String, action: @escaping () -> Void) {
        self.icon = icon
        self.label = label
        self.action = action
    }

    var body: some View {
        if native {
            Button(action: action) {
                // (Folevi's own icon, as the web's Settings: the owner, 2026-11-18.)
                WebIconView(icon, size: 16)
                    .frame(width: MacLook.iconButton, height: MacLook.compactControlHeight)
                    .contentShape(Rectangle())
            }
            .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: 6, style: .continuous))))
            .foregroundStyle(MacLook.Colors.secondary)
            .foleviTooltip(label)
            .accessibilityLabel(label)
        } else {
            WebIconButton(icon, label: label, action: action)
        }
    }
}

/// A spinner: the web's arc, or the system's small progress indicator.
struct SSpinner: View {
    var size: CGFloat = 14
    @Environment(\.settingsNative) private var native

    var body: some View {
        if native { ProgressView().controlSize(.small) } else { WebSpinner(size: size) }
    }
}

/// A Folevi line icon (in the Settings window, sized to the rows' icon column).
struct SIcon: View {
    let icon: WebIcon
    var size: CGFloat = 16
    @Environment(\.settingsNative) private var native

    init(_ icon: WebIcon, size: CGFloat = 16) {
        self.icon = icon
        self.size = size
    }

    var body: some View {
        if native {
            // (Folevi's own icon in the rows' icon column: the Mac's icons are the web's.)
            WebIconView(icon, size: 17).frame(width: MacLook.rowIconSlot)
        } else {
            WebIconView(icon, size: size)
        }
    }

    /// The SF Symbol standing for a Folevi icon Settings draws.
    static func symbol(_ icon: WebIcon) -> String? {
        switch icon {
        case .smartphone: "iphone"
        case .laptop: "laptopcomputer"
        case .triangleAlert: "exclamationmark.triangle"
        case .cloudDownload: "icloud.and.arrow.down"
        case .hourglass: "hourglass"
        case .keyRound: "key"
        case .check: "checkmark"
        case .cloud: "icloud"
        case .folder: "folder"
        case .hardDrive: "externaldrive"
        case .shieldAlert: "exclamationmark.shield"
        case .sun: "sun.max"
        case .moon: "moon"
        case .monitor: "desktopcomputer"
        case .refreshCw: "arrow.clockwise"
        case .upload: "square.and.arrow.up"
        case .folderUp: "folder.badge.plus"
        case .copy: "doc.on.doc"
        case .externalLink: "arrow.up.right.square"
        case .x: "xmark"
        case .pencil: "pencil"
        case .trash: "trash"
        default: nil
        }
    }
}

extension View {
    /// A web text style, or a system font in the Settings window.
    func sFont(_ web: WebTextStyle, _ mac: Font) -> some View { modifier(SettingsFont(web: web, mac: mac)) }

    /// A path or a key in the web's mono type, or the system's monospaced small type in the Settings window.
    func sMono() -> some View { modifier(SettingsMono()) }
}

private struct SettingsMono: ViewModifier {
    @Environment(\.settingsNative) private var native
    func body(content: Content) -> some View {
        content.font(native ? MacLook.pick(WebFont.uiMono(11), Font.subheadline.monospaced()) : WebFont.font(.mono, size: 12))
    }
}

/// A checkbox with its words: the web's, or the system's checkbox in the Settings window.
struct SCheckbox: View {
    let label: String
    @Binding var isOn: Bool
    @Environment(\.settingsNative) private var native

    init(_ label: String, isOn: Binding<Bool>) {
        self.label = label
        _isOn = isOn
    }

    var body: some View {
        if native {
            Toggle(label, isOn: $isOn).checkboxStyle().font(MacLook.Text.body).tint(MacLook.Colors.accent)
        } else {
            Toggle(label, isOn: $isOn).toggleStyle(WebCheckboxStyle()).webText(.role(.body))
        }
    }
}

private struct SettingsFont: ViewModifier {
    let web: WebTextStyle
    let mac: Font
    @Environment(\.settingsNative) private var native

    func body(content: Content) -> some View {
        if native { content.font(mac) } else { content.webText(web) }
    }
}

/// The Settings window's metrics on top of MacLook's (the window, its category list, the readable column); on the
/// iPad, Settings' sheet's.
enum MacSettingsLook {
    /// The category list's width: the longest category name, its symbol and the row insets, with room to spare.
    static let sidebarWidth: CGFloat = MacLook.pick(220, 280)
    /// The settings column's widest (it centres in a wider window; the title aligns with it).
    static let contentMaxWidth: CGFloat = MacLook.pick(640, 680)
    /// The column's least margin from the pane's edges.
    static let contentMargin: CGFloat = MacLook.Space.xl
    /// The gap between groups on a page.
    static let groupGap: CGFloat = MacLook.pick(cardGap, MacLook.Space.xl + MacLook.Space.xs)
    /// The gap between one card and the next card's name, on every page.
    static let cardGap: CGFloat = MacLook.pick(MacLook.Space.xl, 20)
    /// The window's first size, and the smallest it can be (the column and the list both still read whole).
    static let defaultSize = MacLook.pick(CGSize(width: 880, height: 640), CGSize(width: 1000, height: 760))
    static let minSize = MacLook.pick(CGSize(width: 660, height: 460), CGSize(width: 640, height: 480))
    /// A term's column in a list of terms and values.
    static let termWidth: CGFloat = MacLook.pick(132, 160)
    /// The least room over the content for the traffic lights (a plain title bar's).
    static let minChromeTop: CGFloat = 28
    /// How long a found card or row stays highlighted.
    static let highlightSeconds: Double = 2.2
}

/// A settings text style's role in the native look: its font and colour.
enum SettingsNativeText {
    static func font(_ style: String, weight: CGFloat?) -> Font {
        #if os(macOS)
        // (A weight is a font of its own here: `.weight()` doesn't reach Instrument Sans, so names asked for in
        // semibold came out regular.)
        let role = role(style)
        return WebFont.ui(role.size, weight ?? role.weight)
        #else
        let base: Font
        switch style {
        case "heading": base = MacLook.Text.title3Strong
        case "card.title", "empty.title": base = MacLook.Text.headline
        case "row.hint", "muted", "card.description", "hint", "device.sub", "device.when", "device.here", "key.status", "model.status",
             "created", "shortcut.hint", "ai.text", "ai.more", "empty.text", "progress", "can", "toggle.text":
            base = MacLook.Text.small
        default: base = MacLook.Text.body
        }
        guard let weight else { return base }
        return base.weight(weight >= 600 ? .semibold : weight >= 500 ? .medium : .regular)
        #endif
    }

    /// A style's size and weight on the Mac.
    static func role(_ style: String) -> (size: CGFloat, weight: CGFloat) {
        switch style {
        case "heading": (MacLook.Text.Size.title3, 600)
        case "card.title", "empty.title": (MacLook.Text.Size.body, 600)
        case "row.hint", "muted", "card.description", "hint", "device.sub", "device.when", "device.here", "key.status", "model.status",
             "created", "shortcut.hint", "ai.text", "ai.more", "empty.text", "progress", "can", "toggle.text":
            (MacLook.Text.Size.small, 400)
        default: (MacLook.Text.Size.body, 400)
        }
    }

    static func color(_ style: String) -> Color {
        switch style {
        case "row.hint", "muted", "card.description", "hint", "device.sub", "device.when", "device.here", "key.status", "model.status",
             "created", "shortcut.hint", "ai.text", "ai.more", "empty.text", "progress", "can", "toggle.text", "dt":
            MacLook.Colors.secondary
        default: MacLook.Colors.label
        }
    }
}

/// A card or row Settings' search went to: a soft accent wash and ring for a moment.
struct SettingsFoundHighlight: ViewModifier {
    let anchor: String
    var radius: CGFloat = 10
    var outset: CGFloat = 4
    @Environment(\.settingsHighlight) private var highlight
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        let on = highlight == anchor
        content
            .background {
                RoundedRectangle(cornerRadius: radius + outset, style: .continuous)
                    .fill(MacLook.Colors.accent.opacity(on ? 0.07 : 0))
                    .padding(-outset)
            }
            .overlay {
                RoundedRectangle(cornerRadius: radius + outset, style: .continuous)
                    .strokeBorder(MacLook.Colors.accent.opacity(on ? 0.55 : 0), lineWidth: 1.5)
                    .padding(-outset)
                    .allowsHitTesting(false)
            }
            .animation(reduceMotion ? nil : .easeOut(duration: 0.35), value: on)
            // (On the Mac the search scrolls to the ring's top, not the words', which cut the ring off.)
            .padding(.top, MacLook.pick(outset + 2, 0))
            .id(anchor)
            .padding(.top, MacLook.pick(-outset - 2, 0))
    }
}

/// Where a group's words start: the surface's edge on the Mac.
enum NativeSettingsHeading {
    static let inset: CGFloat = MacLook.pick(0, MacLook.Space.xs)
}

/// A Settings group in the native look, laid out as System Settings lays one out (the owner, 2026-11-18: "redo
/// the settings page"): the group's name as a 13 pt semibold heading, what it is for in small secondary words
/// under the name, and then one rounded surface that holds only the group's rows and controls. The explanation
/// used to sit inside the surface, over the controls, which made every group a wall of grey text.
struct NativeSettingsCard<Content: View>: View {
    let title: String
    let description: String?
    let anchor: String
    let content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // (No name: the page's own title already says it, as Foli AI's switch on the Foli AI page.)
            if !title.isEmpty {
                Text(title).font(MacLook.Text.headline).foregroundStyle(MacLook.Colors.label)
                    .padding(.horizontal, Self.wordsInset)
                    .accessibilityAddTraits(.isHeader)
            }
            if let description {
                Text(description).font(MacLook.Text.small).foregroundStyle(MacLook.Colors.secondary)
                    .lineSpacing(1)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: MacLook.pick(.infinity, 520), alignment: .leading)
                    .padding(.horizontal, Self.wordsInset)
                    .padding(.top, 3)
            }
            content
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, MacLook.Space.m)
                .padding(.vertical, MacLook.Space.s + 2)
                .background(MacLook.Colors.hover.opacity(0.35), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(MacLook.Colors.separator.opacity(0.5)))
                .padding(.top, title.isEmpty ? 0 : MacLook.Space.s)
        }
        .modifier(SettingsFoundHighlight(anchor: SettingsAnchor.card(anchor), radius: 12, outset: MacLook.pick(10, 4)))
        .accessibilityElement(children: .contain)
        .accessibilityLabel(title.isEmpty ? anchor : title)
    }

    /// The name and the line under it start on the surface's own edge (the page's title too), so a page has one
    /// left edge. (The iPad keeps its touch in.)
    static var wordsInset: CGFloat { NativeSettingsHeading.inset }
}

/// A native push button for Settings: bordered; the accent's prominent one for the primary action; red words for a
/// destructive one; borderless for a quiet one.
struct NativeSettingsButton: View {
    let title: String
    let icon: WebIcon?
    let variant: WebButtonVariant
    let small: Bool
    let action: () -> Void

    var body: some View {
        let button = Button(role: variant == .danger ? .destructive : nil, action: action) {
            #if os(macOS)
            // (Folevi's own icon at one size and line, and the words in the app's font: a system button's label takes
            // no font from round it.)
            HStack(spacing: 6) {
                if let icon { WebIconView(icon, size: 14) }
                Text(title).lineLimit(1)
            }
            .font(MacLook.Text.body)
            #else
            if let symbol = icon.flatMap(SIcon.symbol) { Label(title, systemImage: symbol) } else { Text(title) }
            #endif
        }
        // (One size and shape for every push button, as the card's screens: the system's large, a capsule. A
        // "small" one is the compact size, never the system's small.)
        .controlSize(small ? .regular : MacLook.controlSize)
        .buttonBorderShape(.capsule)
        .fixedSize()
        switch variant {
        case .primary:
            // (Not .borderedProminent: its white words would vanish on the near-white accent in dark mode.)
            button.buttonStyle(NativeAccentButtonStyle(small: small))
        case .danger:
            button.buttonStyle(.bordered).foregroundStyle(MacLook.Colors.red)
        case .quiet:
            #if os(macOS)
            // (Reads as something to click: the ink's color with a faint line under it, as every link in Settings. The
            // system's borderless button was plain grey words.)
            Button(action: action) { Text(title) }.buttonStyle(NativeQuietButtonStyle())
            #else
            button.buttonStyle(.borderless)
            #endif
        case .secondary, .ghost:
            button.buttonStyle(.bordered)
        }
    }
}

/// The one prominent action: a push button's shape and size filled with Folevi's accent, its words in the ink on
/// the accent (#1F1F22 with white in light, #F2F2F3 with near-black in dark), active or not.
struct NativeAccentButtonStyle: ButtonStyle {
    let small: Bool
    @Environment(\.isEnabled) private var enabled

    func makeBody(configuration: Configuration) -> some View {
        // (Off, on the Mac: a grey button with grey words that can still be read; the accent at 40% was light words on
        // mid grey.)
        let off = MacLook.pick(!enabled, false)
        return configuration.label
            .font(MacLook.Text.body)
            .foregroundStyle(off ? MacLook.Colors.secondary : MacLook.Colors.onAccent)
            .lineLimit(1)
            .padding(.horizontal, small ? MacLook.Space.m : 14)
            .frame(minHeight: small ? MacLook.compactControlHeight : MacLook.controlHeight)
            .background(off ? MacLook.Colors.hover : MacLook.Colors.accent, in: Capsule())
            .opacity(enabled ? (configuration.isPressed ? 0.82 : 1) : MacLook.pick(0.8, 0.4))
            .contentShape(Capsule())
    }
}

#if os(macOS)
/// A quiet action in Settings ("Forgot your current password?"): words in the ink's color, underlined faintly, fully
/// under the pointer.
struct NativeQuietButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { Face(configuration: configuration) }

    private struct Face: View {
        let configuration: ButtonStyleConfiguration
        @State private var hovered = false
        @Environment(\.isEnabled) private var enabled

        var body: some View {
            configuration.label
                .font(MacLook.Text.body)
                .foregroundStyle(MacLook.Colors.label)
                .underline(true, color: MacLook.Colors.label.opacity(hovered && enabled ? 1 : 0.3))
                .opacity(enabled ? (configuration.isPressed ? 0.6 : 1) : 0.45)
                .frame(minHeight: MacLook.compactControlHeight)
                .contentShape(Rectangle())
                .onHover { hovered = $0 }
        }
    }
}
#endif

/// A native switch for Settings: the small system switch, in the switch's own colour (FoleviSwitchTint).
struct NativeSettingsSwitch: View {
    let isOn: Binding<Bool>
    let label: String
    var body: some View {
        Toggle(label, isOn: isOn)
            .toggleStyle(.switch)
            .controlSize(.small)
            .labelsHidden()
            .tint(FoleviSwitchTint.on)
            .accessibilityLabel(label)
    }
}
#endif
