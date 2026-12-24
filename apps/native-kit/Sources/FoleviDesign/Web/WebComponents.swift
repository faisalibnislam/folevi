// The web app's components drawn natively from its computed styles (Generated/WebStyles.swift): Button and
// IconButton (components/ui/Button.tsx), the Select trigger, text inputs (.ui-input), menus (ui/Menu.tsx),
// dialogs (ui/Dialog.tsx), cards (.ui-card), chips and key caps. Each is a sample of the screenshot diffs.
import SwiftUI

public enum WebButtonVariant: String, Sendable, CaseIterable {
    case primary, secondary, ghost, quiet, danger
}

public enum WebButtonSize: String, Sendable {
    case sm, md
}

/// `<Button variant size>`: a label, with an optional leading icon.
public struct WebButton: View {
    let title: String
    let icon: WebIcon?
    let variant: WebButtonVariant
    let size: WebButtonSize
    let iconSize: CGFloat
    let iconOpacity: CGFloat
    let styleName: String?
    /// A height of its own (the top bar's buttons take the tabs' height).
    let height: CGFloat?
    let action: () -> Void
    @Environment(\.isEnabled) private var enabled
    @Environment(\.colorScheme) private var scheme
    @Environment(\.nativeChrome) private var chrome

    /// `iconSize`: the icon's size where the web gives it one (`<Upload size={14} />`); 15 otherwise.
    /// `styleName`: the button's own measured style where it has one (the top bar's New note), and `iconOpacity`
    /// its icon's.
    public init(_ title: String, icon: WebIcon? = nil, iconSize: CGFloat = 15, iconOpacity: CGFloat = 1, styleName: String? = nil, variant: WebButtonVariant = .secondary, size: WebButtonSize = .md, height: CGFloat? = nil, action: @escaping () -> Void = {}) {
        self.title = title
        self.height = height
        self.icon = icon
        self.iconSize = iconSize
        self.iconOpacity = iconOpacity
        self.styleName = styleName
        self.variant = variant
        self.size = size
        self.action = action
    }

    /// Its measured style, at `height` when it has one.
    private var style: WebStylePair {
        let base = WebStyles.named(styleName ?? "button.\(variant.rawValue).\(size == .sm && icon != nil ? "sm" : size.rawValue)")
        guard let height else { return base }
        var light = base.light, dark = base.dark
        light.height = height
        dark.height = height
        return WebStylePair(light: light, dark: dark)
    }

    public var body: some View {
        if let chrome {
            nativeBody(chrome)
        } else {
            webBody
        }
    }

    /// The Mac's native look (NativeChrome): the system's push button. Primary is the one prominent action, in the
    /// accent; danger a destructive button; secondary a bordered one; ghost and quiet borderless with a hover fill.
    @ViewBuilder private func nativeBody(_ chrome: NativeChrome) -> some View {
        let label = HStack(spacing: 6) {
            if let icon { WebIconView(icon, size: 14).opacity(iconOpacity) }
            Text(title).lineLimit(1).fixedSize()
        }
        #if os(macOS)
        // (On the label itself: a system button takes no font from round it, so every push button's words were in San
        // Francisco beside Instrument Sans.)
        .font(WebFont.ui(chrome.body))
        #endif
        // One size and one shape for every push button (the owner, 2026-11-18): the control size the screen sets
        // (the system's large, 28 pt), a capsule. The web's small buttons are the same size here: nothing is small.
        Group {
            switch variant {
            case .primary:
                Button(action: action) { label.modifier(NativeAccentInk(chrome)) }
                    .buttonStyle(.borderedProminent)
                    .tint(chrome.accent)
            case .danger:
                Button(role: .destructive, action: action) { label }
                    .buttonStyle(.bordered)
            case .secondary:
                Button(action: action) { label }
                    .buttonStyle(.bordered)
            case .ghost, .quiet:
                Button(action: action) { label.foregroundStyle(variant == .quiet ? .secondary : .primary) }
                    .buttonStyle(NativeBorderlessStyle(chrome))
            }
        }
        .buttonBorderShape(.capsule)
    }

    @ViewBuilder private var webBody: some View {
        Button(action: action) {
            WebButtonLabel(title: title, icon: icon, style: style, iconSize: iconSize, iconOpacity: iconOpacity)
        }
        .buttonStyle(WebPressStyle())
        // Its hover (globals.css): a primary or danger button a touch brighter, the others the glass hover fill.
        .modifier(WebButtonHover(variant: variant, radius: style.resolve(scheme).radius))
        // (CSS opacity fades the button as one picture, not its fill and label each.)
        .compositingGroup()
        .opacity(enabled ? 1 : Self.disabledOpacity)
    }

    /// `.ui-btn:disabled`: 0.5, and 0.4 on the Mac (`[data-desktop="mac"]`).
    static var disabledOpacity: CGFloat {
        #if os(macOS)
        0.4
        #else
        0.5
        #endif
    }
}

/// `.ui-btn-*:hover:not(:disabled)`: `filter: brightness(1.05)` on a filled button, the glass hover elsewhere.
struct WebButtonHover: ViewModifier {
    let variant: WebButtonVariant
    let radius: CGFloat

    func body(content: Content) -> some View {
        switch variant {
        case .primary, .danger: content.webBrightHover()
        case .secondary, .ghost, .quiet: content.webHover(radius: radius)
        }
    }
}

struct WebButtonLabel: View {
    let title: String
    let icon: WebIcon?
    let style: WebStylePair
    var iconSize: CGFloat = 15
    var iconOpacity: CGFloat = 1
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let s = style.resolve(scheme)
        HStack(spacing: s.gap) {
            if let icon {
                WebIconView(icon, size: iconSize).opacity(iconOpacity)
            }
            Text(title).webText(s.text).lineLimit(1).fixedSize()
        }
        .webElement(style)
    }
}

/// `<IconButton>`: a 28 pt square (on the Mac) with one icon; `pressed` is `aria-pressed`.
public struct WebIconButton: View {
    let icon: WebIcon
    let label: String
    let pressed: Bool
    let action: () -> Void
    @Environment(\.colorScheme) private var scheme

    public init(_ icon: WebIcon, label: String, pressed: Bool = false, action: @escaping () -> Void = {}) {
        self.icon = icon
        self.label = label
        self.pressed = pressed
        self.action = action
    }

    public var body: some View {
        let style = WebStyles.named(pressed ? "button.quiet.icon.pressed" : "button.quiet.icon")
        let s = style.resolve(scheme)
        Button(action: action) {
            // (On the iPad as wide as it is tall: touchSized only makes the box 44 points tall.)
            WebIconView(icon, size: 16)
                .frame(width: WebStyles.touchSide(s.width), height: s.height)
                .webBox(style)
        }
        .buttonStyle(WebIconButtonStyle(radius: s.radius, ink: s.color, pressedLook: pressed))
        .foleviTooltip(label)
        .accessibilityLabel(label)
    }
}

/// The quiet icon button's states (globals.css `.ui-btn-quiet`): under the pointer the glass hover fill at its radius
/// and the icon in the heading colour; pressed, `--mac-press` on the Mac (a dip on iPhone and iPad); a disabled one
/// takes no hover (MAC-16).
struct WebIconButtonStyle: ButtonStyle {
    let radius: CGFloat
    let ink: RGBA
    /// `aria-pressed`: its own fill already, so no hover over it.
    var pressedLook = false

    func makeBody(configuration: Configuration) -> some View {
        Body(label: configuration.label, pressed: configuration.isPressed, radius: radius, ink: ink, pressedLook: pressedLook)
    }

    struct Body<L: View>: View {
        let label: L
        let pressed: Bool
        let radius: CGFloat
        let ink: RGBA
        let pressedLook: Bool
        @State private var over = false
        @Environment(\.colorScheme) private var scheme
        @Environment(\.isEnabled) private var enabled

        var body: some View {
            let hot = over && enabled && !pressedLook
            let heading = WebStyles.vars["color-heading"]?.resolve(scheme).color ?? ink.color
            label
                .foregroundStyle(hot ? heading : ink.color)
                #if os(macOS)
                // (A disabled icon looked like one that works.)
                .opacity(enabled ? 1 : WebButton.disabledOpacity)
                #endif
                .background {
                    #if os(macOS)
                    if pressed, enabled, let fill = WebStyles.vars["mac-press"] {
                        RoundedRectangle(cornerRadius: radius, style: .circular).fill(fill.resolve(scheme).color)
                    } else if hot, let fill = WebStyles.vars["glass-hover"] {
                        RoundedRectangle(cornerRadius: radius, style: .circular).fill(fill.resolve(scheme).color)
                    }
                    #else
                    if hot, let fill = WebStyles.vars["glass-hover"] {
                        RoundedRectangle(cornerRadius: radius, style: .circular).fill(fill.resolve(scheme).color)
                    }
                    #endif
                }
                .contentShape(Rectangle())
                #if !os(macOS)
                .pressDip(pressed)
                #endif
                .onHover { over = $0 }
        }
    }
}

/// No system highlight: the web shows its own hover and press states (pressed: darker on the Mac, a dip elsewhere).
struct WebPressStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.contentShape(Rectangle()).pressDip(configuration.isPressed)
    }
}

/// A menu row pressed. iOS: the ink at 10% under it at once, fading back over 150 ms, and no dip (globals.css
/// `.ui-menu-item:active` under data-iphone/data-native="ios": a full-width row that shrank read as the menu
/// moving). Elsewhere the usual press (the Mac darkens).
struct WebMenuRowPressStyle: ButtonStyle {
    let radius: CGFloat
    @Environment(\.colorScheme) private var scheme

    func makeBody(configuration: Configuration) -> some View {
        #if os(iOS)
        configuration.label
            .contentShape(Rectangle())
            .background {
                if configuration.isPressed {
                    RoundedRectangle(cornerRadius: radius, style: .circular)
                        .fill(FoleviTokens.Chrome.ink.resolve(scheme).color.opacity(0.10))
                }
            }
            .animation(configuration.isPressed ? nil : .easeOut(duration: 0.15), value: configuration.isPressed)
        #else
        configuration.label.contentShape(Rectangle()).pressDip(configuration.isPressed)
        #endif
    }
}

/// The Select trigger (ui/Select.tsx) in an input well: the chosen label and a chevron.
public struct WebSelectTrigger: View {
    let label: String
    let minWidth: CGFloat
    @Environment(\.colorScheme) private var scheme

    public init(_ label: String, minWidth: CGFloat = 160) {
        self.label = label
        self.minWidth = minWidth
    }

    public var body: some View {
        let style = WebStyles.named("select.trigger")
        let s = style.resolve(scheme)
        let chevron = WebStyles.named("select.trigger.chevron").resolve(scheme)
        HStack(spacing: s.gap) {
            Text(label).webText(s.text).lineLimit(1)
            Spacer(minLength: 0)
            WebIconView(.chevronDown, size: 14).opacity(chevron.opacity)
        }
        .padding(s.padding.edgeInsets)
        .frame(minWidth: minWidth, maxWidth: minWidth > 0 ? minWidth : nil)
        .frame(height: s.height)
        .foregroundStyle(s.color.color)
        .webBox(style)
    }
}

extension EnvironmentValues {
    /// Drawn into a picture (ImageRenderer, the iOS screenshot diffs): no UIKit views, which a picture can't hold.
    /// Text fields are drawn as their text, glass without its live blur.
    @Entry public var webSnapshot = false
}

/// A one-line text field drawn as `.ui-input`.
public struct WebTextField: View {
    @Binding var text: String
    let placeholder: String
    let width: CGFloat?
    @Environment(\.colorScheme) private var scheme
    @Environment(\.webSnapshot) private var asText
    @Environment(\.nativeChrome) private var chrome

    public init(_ placeholder: String = "", text: Binding<String>, width: CGFloat? = nil) {
        self.placeholder = placeholder
        _text = text
        self.width = width
    }

    public var body: some View {
        if chrome != nil, !asText {
            // The Mac's native look (NativeChrome): the Mac app's one field (NativeField).
            TextField(placeholder, text: $text)
                .nativeTextField()
                .frame(width: width)
        } else {
            webBody
        }
    }

    @ViewBuilder private var webBody: some View {
        let style = WebStyles.named("input")
        let s = style.resolve(scheme)
        Group {
            if asText {
                Text(text.isEmpty ? placeholder : text).frame(maxWidth: .infinity, alignment: .leading)
            } else {
                TextField(placeholder, text: $text).textFieldStyle(.plain)
            }
        }
            .webText(s.text)
            .lineLimit(1)
            #if os(macOS)
            // AppKit's field editor sets its text 1.125 pt right of and 1 pt above where CSS puts an input's
            // text (measured by the screenshot diffs, components-controls); this puts it back.
            .offset(x: asText ? 0 : -1.125, y: asText ? 0 : 1.035)
            #endif
            .padding(s.padding.edgeInsets)
            .frame(width: width, height: s.height)
            .foregroundStyle(s.color.color)
            .webBox(style)
    }
}

/// One row of a Folevi menu.
public struct WebMenuItem: Identifiable, Sendable {
    public enum Kind: Sendable { case item, heading, separator }
    public var id: String
    public var kind: Kind
    public var title: String
    public var icon: WebIcon?
    public var shortcut: String?
    public var danger: Bool
    public var checked: Bool
    /// Foli AI's flower (ai/AiIcon.tsx) in place of an icon, as the web's AI items draw it.
    public var aiMark = false
    /// A second, quieter line under the label (MenuItem.description).
    public var description: String?
    /// A quiet note after the label (MenuItem.detail).
    public var detail: String?
    /// Whether the item can be on or off (MenuItem.checked set): a menu with any such item shows the checkmark.
    public var checkable = false
    /// A colour square in the icon's place (the tag menu's "Color: Moss").
    public var swatch: Color?
    /// Shown but not offered (`disabled` on the web's MenuItem): 40% on the Mac, no hover fill, takes no click.
    public var disabled = false

    /// The same row, offered or not.
    public func disabled(_ off: Bool) -> WebMenuItem {
        var item = self
        item.disabled = off
        return item
    }

    public static func item(_ title: String, icon: WebIcon? = nil, shortcut: String? = nil, danger: Bool = false, checked: Bool? = nil, description: String? = nil, detail: String? = nil, swatch: Color? = nil, id: String? = nil) -> WebMenuItem {
        WebMenuItem(id: id ?? title, kind: .item, title: title, icon: icon, shortcut: shortcut, danger: danger, checked: checked ?? false, description: description, detail: detail, checkable: checked != nil, swatch: swatch)
    }

    /// A Foli AI item: the flower in the icon's place.
    public static func ai(_ title: String, shortcut: String? = nil, id: String? = nil) -> WebMenuItem {
        WebMenuItem(id: id ?? title, kind: .item, title: title, icon: nil, shortcut: shortcut, danger: false, checked: false, aiMark: true)
    }

    public static func heading(_ title: String) -> WebMenuItem {
        WebMenuItem(id: "h:\(title)", kind: .heading, title: title, icon: nil, shortcut: nil, danger: false, checked: false)
    }

    public static func separator(_ n: Int = 0) -> WebMenuItem {
        WebMenuItem(id: "sep:\(n)", kind: .separator, title: "", icon: nil, shortcut: nil, danger: false, checked: false)
    }
}

/// A Folevi menu's panel (ui/Menu.tsx on the Mac): headings, rows with icon, label and shortcut, separators.
/// `highlighted` is the row under the pointer or keyboard. On iPhone and iPad it's drawn as the web draws its menus
/// there (globals.css, the iOS menu rules): at least 250 wide, the icon after the label, hairlines between rows,
/// headings as written rather than in capitals.
public struct WebMenuPanel: View {
    let items: [WebMenuItem]
    let width: CGFloat
    let highlighted: String?
    /// A select's list (ui/Select.tsx's listbox) rather than a menu: the chosen option semibold with its check,
    /// every row keeping the check's room, the soft glass hover, at least `width` (no 200 floor).
    let select: Bool
    let onSelect: (WebMenuItem) -> Void
    /// The row the pointer is on (nil when it leaves them all), for a menu that keeps its own highlight (the
    /// keyboard's too). Without it the panel keeps the pointer's row itself.
    let onHover: ((String?) -> Void)?
    @State private var pointerRow: String?
    @Environment(\.colorScheme) private var scheme

    public init(_ items: [WebMenuItem], width: CGFloat = 200, highlighted: String? = nil, select: Bool = false, onSelect: @escaping (WebMenuItem) -> Void = { _ in }, onHover: ((String?) -> Void)? = nil) {
        self.items = items
        self.width = width
        self.highlighted = highlighted
        self.select = select
        self.onHover = onHover
        self.onSelect = onSelect
    }

    /// The row drawn highlighted: under the pointer (with a Mac mouse or an iPad's pointer) or chosen by the keyboard.
    private var current: String? { onHover == nil ? (pointerRow ?? highlighted) : highlighted }

    /// The pointer came onto a row or left it.
    private func hover(_ id: String, _ over: Bool) {
        if over {
            pointerRow = id
            onHover?(id)
        } else if pointerRow == id {
            pointerRow = nil
            onHover?(nil)
        }
    }

    private var checks: Bool { items.contains { $0.checkable } }

    public var body: some View {
        let panel = WebStyles.named("menu.panel")
        let p = panel.resolve(scheme)
        VStack(alignment: .leading, spacing: 0) {
            ForEach(items) { item in
                row(item)
            }
        }
        .padding(p.padding.edgeInsets)
        // (iOS: at least 250, the menu's own width, and wider for a longer row up to 340, so a row's words are
        // shown whole ("Subscribe to a calendar"); the Mac: at least 200 and as wide as its longest row, as the
        // web's popover sizes itself there.)
        #if os(iOS)
        .frame(minWidth: max(width, 250), maxWidth: max(width, 340), alignment: .topLeading)
        #else
        .frame(minWidth: select ? width : max(width, Self.minWidth), alignment: .topLeading)
        .fixedSize(horizontal: true, vertical: false)
        #endif
        .webBox(panel)
    }

    /// The least width of a menu on the Mac (globals.css: `min-width: 200px` for menus in Folevi for Mac).
    public static let minWidth: CGFloat = 200

    private static var ios: Bool {
        #if os(iOS)
        true
        #else
        false
        #endif
    }

    /// Whether any item is checked (the web draws the check column for the whole menu then).
    private var hasChecks: Bool { items.contains { $0.checked } }

    /// `--iphone-separator`, the hairline between a section's rows on iOS.
    private var hairline: Color {
        (scheme == .dark ? RGBA(84, 84, 88, 0.5) : RGBA(60, 60, 67, 0.16)).color
    }

    /// Whether the row before this one is also an item (the web's `.ui-menu-item + .ui-menu-item`).
    private func followsItem(_ item: WebMenuItem) -> Bool {
        guard let i = items.firstIndex(where: { $0.id == item.id }), i > 0 else { return false }
        return items[i - 1].kind == .item
    }

    @ViewBuilder
    private func row(_ item: WebMenuItem) -> some View {
        switch item.kind {
        case .heading:
            let h = WebStyles.named("menu.heading").resolve(scheme)
            Text(Self.ios ? item.title : item.title.uppercased())
                .webText(h.text)
                .lineLimit(1)
                .foregroundStyle(h.color.color)
                .padding(h.padding.edgeInsets)
                .frame(maxWidth: .infinity, alignment: .leading)
        case .separator:
            let sep = WebStyles.named("menu.separator").resolve(scheme)
            Rectangle().fill(sep.background.color)
                .frame(height: sep.height)
                .padding(sep.margin.edgeInsets)
        case .item where select:
            selectRow(item)
        case .item:
            let on = current == item.id && !item.disabled
            // (A destructive row keeps its red words and takes the soft hover fill under them.)
            let styleId = item.danger ? "menu.item.danger" : on ? "menu.item.highlighted" : "menu.item"
            let style = WebStyles.named(styleId)
            let s = style.resolve(scheme)
            let icon = WebStyles.named("menu.item.icon").resolve(scheme)
            let shortcut = WebStyles.named("menu.item.shortcut").resolve(scheme)
            Button { onSelect(item) } label: {
                HStack(spacing: s.gap) {
                    // iOS: a menu with checks gives every item a 16 pt column before its words (globals.css
                    // `[data-menu-part="check"]`: order -1, 2 pt pulled in), the tick in the ink when chosen.
                    if Self.ios, hasChecks {
                        ZStack {
                            if item.checked {
                                WebIconView(.check, size: 16, strokeWidth: 2.6)
                                    .foregroundStyle(FoleviTokens.Chrome.ink.resolve(scheme).color)
                            }
                        }
                        .frame(width: 16)
                        .padding(.trailing, -2)
                    }
                    // (The Mac draws a menu's icons at 16 in the icon's muted colour, a destructive row's too: only its
                    // words turn red. globals.css "[data-menu-part=icon] svg".)
                    if let i = item.icon, !Self.ios {
                        WebIconView(i, size: icon.width)
                            .frame(width: icon.width, height: icon.height)
                            .foregroundStyle(icon.color.color)
                    } else if item.aiMark {
                        AiMarkGlyph(size: icon.width).frame(width: icon.width, height: icon.height)
                    } else if let c = item.swatch {
                        // (h-2.5 w-2.5 rounded-tiny)
                        RoundedRectangle(cornerRadius: 4, style: .circular).fill(c).frame(width: 10, height: 10)
                    }
                    // The label takes the room left (flex-1): no spacer, whose own gap would widen the menu.
                    Group {
                        if let d = item.description {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(item.title).webText(s.text).lineLimit(1)
                                Text(d).webText(.role(.footnote)).lineLimit(1).truncationMode(.tail).foregroundStyle(icon.color.color)
                            }
                        } else {
                            Text(item.title).webText(s.text).lineLimit(1)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    if let d = item.detail {
                        Text(d).webText(.role(.footnote)).lineLimit(1).foregroundStyle(icon.color.color)
                    }
                    if let k = item.shortcut {
                        Text(k).webText(shortcut.text).lineLimit(1).foregroundStyle(shortcut.color.color).padding(.leading, shortcut.padding.left)
                    }
                    // iOS: the icon last (`order: 5`), 20 pt with a 1.9 stroke in a 22 pt column, in the row's ink.
                    if let i = item.icon, Self.ios {
                        WebIconView(i, size: 20, strokeWidth: 1.9)
                            .frame(width: 22, height: icon.height)
                    }
                    // The Mac: the checkmark at the end, as the web's desktop menus draw it (Check 14, stroke 2.5).
                    if !Self.ios, checks && item.checked {
                        WebIconView(.check, size: 14, strokeWidth: 2.5).frame(width: 14, height: 14)
                    }
                }
                .padding(s.padding.edgeInsets)
                .padding(.vertical, item.description == nil ? 0 : 8 - s.padding.edgeInsets.top)
                .frame(maxWidth: .infinity, minHeight: s.height, maxHeight: item.description == nil ? s.height : nil, alignment: .leading)
                .foregroundStyle(s.color.color)
                .webBox(style)
                .background {
                    if item.danger && on {
                        RoundedRectangle(cornerRadius: WebStyles.named("menu.item.highlighted").resolve(scheme).radius, style: .circular)
                            .fill(WebStyles.named("menu.item.highlighted").resolve(scheme).background.color)
                    }
                }
                .overlay(alignment: .top) {
                    if Self.ios, followsItem(item) {
                        Rectangle().fill(hairline).frame(height: 0.5)
                    }
                }
            }
            .buttonStyle(WebMenuRowPressStyle(radius: s.radius)) // (hover: the row highlight, onHover below)
            // A disabled row (MAC-01): faded, never highlighted, takes no click (the menu stays open, as the web's).
            .disabled(item.disabled)
            .opacity(item.disabled ? Self.disabledOpacity : 1)
            .onHover { hover(item.id, $0 && !item.disabled) }
        }
    }

    /// `.ui-menu-item:disabled`: 0.4 on the Mac, 0.35 in the iPhone's and iPad's menus.
    static var disabledOpacity: CGFloat { ios ? 0.35 : 0.4 }
}

extension WebMenuPanel {
    /// An option of a select's list (ui/Select.tsx `li[role=option]` with the Mac's row: 26 tall, 3 / 8 padding,
    /// gap 8, the chip radius): the active one on the glass hover in the heading colour, the chosen one semibold with
    /// its check (14, stroke 2.5), the others keeping the check's room (w-3.5).
    @ViewBuilder
    func selectRow(_ item: WebMenuItem) -> some View {
        let base = WebStyles.named("menu.item").resolve(scheme)
        let heading = WebStyles.vars["color-heading"]?.resolve(scheme).color ?? .primary
        let ink = WebStyles.vars["color-ink"]?.resolve(scheme).color ?? .primary
        let hoverFill = WebStyles.vars["glass-hover"]?.resolve(scheme).color ?? .clear
        let active = current == item.id && !item.disabled
        Button { onSelect(item) } label: {
            HStack(spacing: 8) {
                Text(item.title).webText(item.checked ? base.text.weight(600) : base.text).lineLimit(1).truncationMode(.tail)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Group {
                    if item.checked { WebIconView(.check, size: 14, strokeWidth: 2.5) } else { Color.clear }
                }
                .frame(width: 14, height: 14)
            }
            .padding(EdgeInsets(top: 3, leading: 8, bottom: 3, trailing: 8))
            .frame(maxWidth: .infinity, minHeight: 26, alignment: .leading)
            .foregroundStyle(active || item.checked ? heading : ink)
            .background(RoundedRectangle(cornerRadius: FoleviTokens.Radius.chip, style: .circular).fill(active ? hoverFill : .clear))
            .contentShape(Rectangle())
        }
        .buttonStyle(WebPressStyle())
        .disabled(item.disabled)
        .opacity(item.disabled ? Self.disabledOpacity : 1)
        .onHover { self.hover(item.id, $0 && !item.disabled) }
    }
}

/// A web dialog (ui/Dialog.tsx as the Mac shows it): title, description, body and a footer of buttons.
public struct WebDialog<Body: View, Footer: View>: View {
    let title: String
    let description: String?
    let width: CGFloat?
    /// The header's × (ui/Dialog.tsx's Close button); none when nil.
    let close: (() -> Void)?
    let content: Body
    let footer: Footer
    @Environment(\.colorScheme) private var scheme
    @Environment(\.nativeChrome) private var chrome

    public init(_ title: String, description: String? = nil, width: CGFloat? = nil, close: (() -> Void)? = nil, @ViewBuilder content: () -> Body, @ViewBuilder footer: () -> Footer) {
        self.title = title
        self.description = description
        self.close = close
        // (The Mac's sheet keeps a medium dialog, `max-w-lg`, to 480: globals.css `dialog.ui-pop.max-w-lg`.)
        #if os(macOS)
        self.width = width == 512 ? 480 : width
        #else
        self.width = width
        #endif
        self.content = content()
        self.footer = footer()
    }

    public var body: some View {
        if chrome != nil { nativeBody } else { webBody }
    }

    /// The Mac's native look (the owner, 2026-11-18: the Vault's Add dialog "needs huge improvement"): one plain
    /// panel with 24 pt of room at its sides, a 15 pt title with what it's for under it, the form, then the actions
    /// on a quiet band behind a hairline. Its edge is a hairline; its shadow is the presenter's (the overlay level).
    private var nativeBody: some View {
        let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 3) {
                    Text(title).font(WebFont.ui(15, 600)).foregroundStyle(Color.primary).lineLimit(1).truncationMode(.middle)
                    if let description {
                        Text(description).font(WebFont.ui(12)).foregroundStyle(Color.primary.opacity(0.62)).fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if let close {
                    WebIconButton(.x, label: "Close", action: close)
                        .padding(.top, -5)
                        .padding(.trailing, -8)
                }
            }
            .padding(.horizontal, 24).padding(.top, 20).padding(.bottom, 16)
            content
                .padding(.horizontal, 24).padding(.bottom, 20)
                .frame(maxWidth: .infinity, alignment: .leading)
            Rectangle().fill(Color.primary.opacity(0.09)).frame(height: 1)
            HStack(spacing: 8) {
                Spacer(minLength: 0)
                footer
            }
            .padding(.horizontal, 24).padding(.vertical, 14)
            .frame(maxWidth: .infinity)
            .background(Color.primary.opacity(0.03))
        }
        .frame(width: width ?? WebStyles.named("dialog.panel").resolve(scheme).width)
        .background(scheme == .dark ? Color(white: 0.17) : Color.white)
        .clipShape(shape)
        .overlay(shape.strokeBorder(Color.primary.opacity(scheme == .dark ? 0.14 : 0.1), lineWidth: 1))
    }

    private var webBody: some View {
        let panel = WebStyles.named("dialog.panel")
        let p = panel.resolve(scheme)
        let header = WebStyles.named("dialog.header").resolve(scheme)
        let t = WebStyles.named("dialog.title").resolve(scheme)
        let d = WebStyles.named("dialog.description").resolve(scheme)
        let bodyStyle = WebStyles.named("dialog.body").resolve(scheme)
        let footerStyle = WebStyles.named("dialog.footer")
        let f = footerStyle.resolve(scheme)
        return VStack(alignment: .leading, spacing: 0) {
            HStack(alignment: .top, spacing: 12) {
                VStack(alignment: .leading, spacing: 0) {
                    // (One line, cut in the middle: a long name inside the title loses its middle, never the end of the
                    // question, MAC-11.)
                    Text(title).webText(t.text).foregroundStyle(t.color.color).lineLimit(1).truncationMode(.middle)
                    if let description {
                        Text(description).webText(d.text).foregroundStyle(d.color.color).padding(.top, 4)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if let close {
                    WebIconButton(.x, label: "Close", action: close)
                        .padding(.top, -4)
                        .padding(.trailing, -6)
                }
            }
            .padding(header.padding.edgeInsets)
            .frame(maxWidth: .infinity, alignment: .leading)
            content
                .padding(bodyStyle.padding.edgeInsets)
                .frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: f.gap) {
                Spacer(minLength: 0)
                footer
            }
            .padding(f.padding.edgeInsets)
            .frame(maxWidth: .infinity)
            .webBox(footerStyle)
        }
        .frame(width: width ?? p.width)
        .clipShape(RoundedRectangle(cornerRadius: p.radius, style: .circular))
        .webBox(panel)
    }
}

/// `.ui-card` with its padding.
public struct WebCard<Content: View>: View {
    let content: Content
    let width: CGFloat?

    public init(width: CGFloat? = nil, @ViewBuilder content: () -> Content) {
        self.width = width
        self.content = content()
    }

    @Environment(\.colorScheme) private var scheme

    public var body: some View {
        let style = WebStyles.named("card")
        let s = style.resolve(scheme)
        content
            .padding(s.padding.edgeInsets)
            .frame(width: width, alignment: .topLeading)
            .webBox(style)
    }
}

/// `.ui-chip`.
public struct WebChip: View {
    let title: String
    @Environment(\.colorScheme) private var scheme

    public init(_ title: String) { self.title = title }

    public var body: some View {
        let style = WebStyles.named("chip")
        let s = style.resolve(scheme)
        Text(title).webText(s.text).lineLimit(1).fixedSize().webElement(style)
    }
}

/// `.ui-kbd`: a key cap.
public struct WebKbd: View {
    let keys: String
    @Environment(\.colorScheme) private var scheme

    public init(_ keys: String) { self.keys = keys }

    public var body: some View {
        let style = WebStyles.named("kbd")
        let s = style.resolve(scheme)
        Text(keys).webText(s.text).lineLimit(1).fixedSize().webElement(style)
    }
}
