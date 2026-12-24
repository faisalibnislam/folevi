// The note inspector's shared pieces: one surface, one track, one tile, one field, one button and one swatch for all
// six panels (Style, Format, Insert, Foli AI, Related, Info), so a chosen thing looks chosen the same way everywhere.
// The panel sits on the window's translucent material, whose colour follows the desktop: every fill here is a neutral
// white or black over it, strong enough to read in dark, where the card's own dark fill looked like a hole.
import AppKit
import SwiftUI
import FoleviDesign
import FoleviMac

enum PanelLook {
    /// Buttons, fields and pop-ups.
    static let control: CGFloat = 30
    /// A choice's tile.
    static let tile: CGFloat = 34
    static let radius: CGFloat = 8
    static let gap: CGFloat = 6
    /// Between a panel's sections.
    static let section: CGFloat = 20
    static let swatch: CGFloat = 26

    static let fill = dynamic(light: NSColor(white: 0, alpha: 0.055), dark: NSColor(white: 1, alpha: 0.075))
    static let hover = dynamic(light: NSColor(white: 0, alpha: 0.10), dark: NSColor(white: 1, alpha: 0.14))
    static let track = dynamic(light: NSColor(white: 0, alpha: 0.075), dark: NSColor(white: 1, alpha: 0.085))
    /// The chosen tile or segment, raised out of its track.
    static let chosen = dynamic(light: .white, dark: NSColor(white: 1, alpha: 0.25))
    static let chosenEdge = dynamic(light: NSColor(white: 0, alpha: 0.10), dark: NSColor(white: 1, alpha: 0.26))
    /// The ring round a chosen tile, theme or swatch.
    static let ring = dynamic(light: NSColor(white: 0, alpha: 0.72), dark: NSColor(white: 1, alpha: 0.86))
    static let edge = dynamic(light: NSColor(white: 0, alpha: 0.08), dark: NSColor(white: 1, alpha: 0.09))
    /// A swatch's edge: a near black one still shows on the dark panel, a white one on the light.
    static let swatchEdge = dynamic(light: NSColor(white: 0, alpha: 0.20), dark: NSColor(white: 1, alpha: 0.38))
    /// Pictures of blocks and themes sit on this.
    static let picture = dynamic(light: .white, dark: NSColor(white: 1, alpha: 0.09))

    private static func dynamic(light: NSColor, dark: NSColor) -> Color {
        Color(nsColor: NSColor(name: nil) { $0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua ? dark : light })
    }

    static var shape: RoundedRectangle { RoundedRectangle(cornerRadius: radius, style: .continuous) }
}

/// A section: its heading, sometimes the chosen thing's name beside it or an action at its end, and its controls.
struct PanelSection<Content: View, Trailing: View>: View {
    let title: String
    var value: String?
    let trailing: Trailing
    let content: Content

    init(_ title: String, value: String? = nil, @ViewBuilder content: () -> Content, @ViewBuilder trailing: () -> Trailing) {
        self.title = title
        self.value = value
        self.content = content()
        self.trailing = trailing()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                InspectorSectionLabel(title)
                if let value {
                    Text(value).font(EonFonts.small).foregroundStyle(MacLook.Colors.secondary).lineLimit(1)
                }
                Spacer(minLength: 0)
                trailing
            }
            .frame(minHeight: 14)
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

extension PanelSection where Trailing == EmptyView {
    init(_ title: String, value: String? = nil, @ViewBuilder content: () -> Content) {
        self.init(title, value: value, content: content, trailing: { EmptyView() })
    }
}

struct InspectorSectionLabel: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text)
            .font(EonFonts.smallStrong)
            .foregroundStyle(MacLook.Colors.secondary)
            .accessibilityAddTraits(.isHeader)
    }
}

/// The words that open a panel's list or theme gallery, at a heading's end.
struct PanelLink: View {
    let title: String
    let action: () -> Void
    init(_ title: String, action: @escaping () -> Void) {
        self.title = title
        self.action = action
    }

    var body: some View {
        Button(action: action) {
            Text(title)
                .font(EonFonts.smallMedium)
                .foregroundStyle(MacLook.Colors.label)
                .padding(.horizontal, 8)
                .frame(height: 22)
                .contentShape(Capsule())
        }
        .buttonStyle(QuietHoverStyle(shape: AnyShape(Capsule())))
        // (Its hover reaches past the words; the words keep the panel's edge and the heading its height.)
        .padding(.trailing, -8)
        .padding(.vertical, -4)
    }
}

// MARK: - Tracks

/// The pill track: the inspector's tabs, a choice of a few, or a row of switches (bold, italic).
struct PanelTrack<Content: View>: View {
    @ViewBuilder let content: Content
    var body: some View {
        HStack(spacing: 0) { content }
            .padding(MacLook.capsuleInset)
            .frame(height: MacLook.segmentHeight)
            .background(PanelLook.track, in: Capsule())
    }
}

/// One segment of a track: the raised pill while it's on.
struct PanelSegment<Label: View>: View {
    let on: Bool
    let help: String
    /// The track's own namespace for a choice of one: the pill slides to the new choice.
    var pill: Namespace.ID?
    let action: () -> Void
    @ViewBuilder let label: Label
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        Button {
            withAnimation(MacLook.animation(reduceMotion)) { action() }
        } label: {
            label
                .foregroundStyle(on ? MacLook.Colors.label : MacLook.Colors.secondary)
                .lineLimit(1)
                .frame(maxWidth: .infinity)
                .frame(height: MacLook.segmentHeight - MacLook.capsuleInset * 2)
                .background {
                    if on {
                        if let pill {
                            face.matchedGeometryEffect(id: "pill", in: pill)
                        } else {
                            face
                        }
                    }
                }
                .contentShape(Capsule())
        }
        .buttonStyle(QuietHoverStyle(shape: AnyShape(Capsule()), active: !on))
        .opacity(isEnabled ? 1 : 0.4)
        .foleviTooltip(help)
        .accessibilityLabel(help)
        .accessibilityAddTraits(on ? .isSelected : [])
    }

    private var face: some View {
        Capsule().fill(PanelLook.chosen)
            .overlay(Capsule().strokeBorder(PanelLook.chosenEdge, lineWidth: 0.5))
            .nativeShadow(.raised)
    }
}

/// A choice of one in a track.
struct PanelChoice<Item: Hashable, Label: View>: View {
    let items: [Item]
    let selection: Item?
    let help: (Item) -> String
    let pick: (Item) -> Void
    @ViewBuilder let label: (Item, Bool) -> Label
    @Namespace private var pill

    var body: some View {
        PanelTrack {
            ForEach(items, id: \.self) { item in
                PanelSegment(on: item == selection, help: help(item), pill: pill, action: { pick(item) }) {
                    label(item, item == selection)
                }
            }
        }
    }
}

// MARK: - Tiles, buttons, fields

/// The fill of anything pressable in the panel: resting, under the pointer, pressed, and chosen (raised, with a ring).
struct PanelTileStyle: ButtonStyle {
    var on = false
    func makeBody(configuration: Configuration) -> some View { Face(configuration: configuration, on: on) }

    private struct Face: View {
        let configuration: Configuration
        let on: Bool
        @State private var hovering = false
        @Environment(\.isEnabled) private var isEnabled

        var body: some View {
            configuration.label
                .background(PanelLook.shape.fill(on ? PanelLook.chosen : hovering && isEnabled ? PanelLook.hover : PanelLook.fill))
                .overlay { if on { PanelLook.shape.strokeBorder(PanelLook.ring, lineWidth: 1.25) } }
                .contentShape(PanelLook.shape)
                .opacity(isEnabled ? (configuration.isPressed ? 0.8 : 1) : 0.4)
                .onHover { hovering = $0 }
        }
    }
}

/// A tile with an icon, a word, or both, centred.
struct PanelTile: View {
    var icon: WebIcon?
    let title: String
    var font: Font = EonFonts.body
    let on: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                if let icon { WebIconView(icon, size: 14) }
                Text(title).font(font).lineLimit(1).minimumScaleFactor(0.85)
            }
            .foregroundStyle(MacLook.Colors.label)
            .padding(.horizontal, 6)
            .frame(maxWidth: .infinity, minHeight: PanelLook.tile)
        }
        .buttonStyle(PanelTileStyle(on: on))
        .accessibilityLabel(title)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// A push button in a panel. `prominent`: the one main action.
struct EonCapsuleButtonStyle: ButtonStyle {
    var prominent = false

    func makeBody(configuration: Configuration) -> some View { Face(configuration: configuration, prominent: prominent) }

    private struct Face: View {
        let configuration: Configuration
        let prominent: Bool
        @State private var hovering = false
        @Environment(\.isEnabled) private var isEnabled

        var body: some View {
            configuration.label
                .font(prominent ? EonFonts.headline : EonFonts.body)
                .foregroundStyle(prominent ? MacLook.Colors.onAccent : MacLook.Colors.label)
                .lineLimit(1)
                .padding(.horizontal, 12)
                .frame(minHeight: PanelLook.control)
                .background(Capsule().fill(prominent ? MacLook.Colors.accent.opacity(hovering && isEnabled ? 0.88 : 1) : hovering && isEnabled ? PanelLook.hover : PanelLook.fill))
                .contentShape(Capsule())
                .opacity(isEnabled ? (configuration.isPressed ? 0.8 : 1) : 0.4)
                .onHover { hovering = $0 }
        }
    }
}

/// The panel's one text field: search, a tag, a link.
struct PanelField: View {
    @Binding var text: String
    let placeholder: String
    var icon: WebIcon?
    var clears = false
    var focus: Binding<Bool>?
    var onSubmit: () -> Void = {}
    /// The down arrow, for a field over a list.
    var onDown: (() -> Void)?
    /// Takes the keyboard as it appears.
    var startsFocused = false
    @FocusState private var focused: Bool
    @Environment(\.isEnabled) private var isEnabled

    var body: some View {
        HStack(spacing: 6) {
            if let icon {
                WebIconView(icon, size: 13).foregroundStyle(MacLook.Colors.secondary).accessibilityHidden(true)
            }
            TextField(placeholder, text: $text, prompt: Text(placeholder).foregroundStyle(MacLook.Colors.secondary))
                .textFieldStyle(.plain)
                .font(EonFonts.body)
                .focused($focused)
                .onSubmit(onSubmit)
                .onChange(of: focused) { _, now in focus?.wrappedValue = now }
                .onKeyPress(.downArrow) {
                    guard let onDown else { return .ignored }
                    onDown()
                    return .handled
                }
                .onExitCommand { if text.isEmpty { focused = false } else { text = "" } }
            if clears, !text.isEmpty {
                Button { text = "" } label: {
                    WebIconView(.x, size: 12)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .frame(width: 20, height: 20)
                        .contentShape(Circle())
                }
                .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
                .foleviTooltip("Clear")
                .accessibilityLabel("Clear")
            }
        }
        .padding(.leading, 10)
        .padding(.trailing, clears && !text.isEmpty ? 5 : 10)
        .frame(height: PanelLook.control)
        .background(PanelLook.fill, in: PanelLook.shape)
        .overlay(PanelLook.shape.strokeBorder(focused ? MacLook.Colors.label.opacity(0.55) : PanelLook.edge, lineWidth: focused ? 1 : 0.5))
        .contentShape(PanelLook.shape)
        .onTapGesture { focused = true }
        .task {
            // (A moment later: the view isn't in its window yet as it appears, and the note's page has the keyboard.)
            guard startsFocused else { return }
            try? await Task.sleep(for: .milliseconds(40))
            focused = true
        }
        .opacity(isEnabled ? 1 : 0.5)
    }
}

/// A field to search a panel's own list.
struct InspectorSearchBox: View {
    @Binding var text: String
    let placeholder: String
    var body: some View { PanelField(text: $text, placeholder: placeholder, icon: .search, clears: true) }
}

// MARK: - Swatches

/// One colour of a row. The first of a row is the automatic one: an "A" in the colours it stands for, or a struck
/// circle where it means no colour at all.
struct ColorDotButton: View {
    enum Kind { case color, auto(ink: Color), none }
    let fill: Color
    var kind: Kind = .color
    let selected: Bool
    let label: String
    let action: () -> Void
    @State private var hovering = false

    var body: some View {
        Button(action: action) {
            ZStack {
                Circle().fill(fill)
                switch kind {
                case .color: EmptyView()
                case .auto(let ink):
                    Text("A").font(EonFonts.sans(size: 11, weight: 600)).foregroundStyle(ink)
                case .none:
                    Capsule().fill(MacLook.Colors.red).frame(width: 15, height: 1.25).rotationEffect(.degrees(-45))
                }
            }
            .frame(width: 19, height: 19)
            .overlay(Circle().strokeBorder(PanelLook.swatchEdge, lineWidth: 0.75))
            .frame(width: PanelLook.swatch, height: PanelLook.swatch)
            .overlay {
                if selected {
                    Circle().strokeBorder(PanelLook.ring, lineWidth: 1.5)
                } else if hovering {
                    Circle().strokeBorder(PanelLook.swatchEdge, lineWidth: 1)
                }
            }
            .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .onHover { hovering = $0 }
        .foleviTooltip(label)
        .accessibilityLabel(label)
        .accessibilityAddTraits(selected ? .isSelected : [])
    }
}

/// A row of swatches from the panel's one edge to the other, on a second line when there are more than fit: none is
/// cut, none is hidden behind a scroll.
struct SwatchRow<Content: View>: View {
    @ViewBuilder let content: Content
    @Environment(\.isEnabled) private var isEnabled
    var body: some View {
        FlowRow(spacing: 8, lineSpacing: 6) { content }
            .opacity(isEnabled ? 1 : 0.45)
    }
}

/// Lays its views out left to right and wraps them: swatches, tags, a path's names.
struct FlowRow: Layout {
    var spacing: CGFloat = 6
    var lineSpacing: CGFloat = 6

    /// Where each view goes in `width`, and the height they take. A view wider than the row gets the row's width.
    static func place(_ sizes: [CGSize], in width: CGFloat, spacing: CGFloat, lineSpacing: CGFloat) -> (frames: [CGRect], height: CGFloat) {
        var frames: [CGRect] = []
        var x: CGFloat = 0, y: CGFloat = 0, line: CGFloat = 0
        for size in sizes {
            let w = min(size.width, width)
            // (Half a point of slack: widths that add up to exactly the row's stay on it.)
            if x > 0, x + w > width + 0.5 {
                x = 0
                y += line + lineSpacing
                line = 0
            }
            frames.append(CGRect(x: x, y: y, width: w, height: size.height))
            x += w + spacing
            line = max(line, size.height)
        }
        return (frames, y + line)
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let sizes = subviews.map { $0.sizeThatFits(.unspecified) }
        let width = proposal.width ?? sizes.reduce(0) { $0 + $1.width + spacing }
        return CGSize(width: width, height: Self.place(sizes, in: width, spacing: spacing, lineSpacing: lineSpacing).height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let placed = Self.place(subviews.map { $0.sizeThatFits(.unspecified) }, in: bounds.width, spacing: spacing, lineSpacing: lineSpacing)
        for (view, frame) in zip(subviews, placed.frames) {
            view.place(at: CGPoint(x: bounds.minX + frame.minX, y: bounds.minY + frame.minY), proposal: ProposedViewSize(frame.size))
        }
    }
}

// MARK: - Rows

/// A quiet row that opens a note, runs a suggestion: its words keep the panel's edge, its hover reaches past them.
struct PanelRowStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View { Face(configuration: configuration) }

    private struct Face: View {
        let configuration: Configuration
        @State private var hovering = false
        @Environment(\.isEnabled) private var isEnabled
        var body: some View {
            configuration.label
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.horizontal, 8)
                .padding(.vertical, 6)
                .background(PanelLook.shape.fill(configuration.isPressed ? PanelLook.hover : hovering && isEnabled ? PanelLook.fill : .clear))
                .contentShape(PanelLook.shape)
                .onHover { hovering = $0 }
                .padding(.horizontal, -8)
        }
    }
}

/// A list's empty or loading words, in the middle of the panel's width.
struct PanelEmpty: View {
    let icon: WebIcon
    let title: String
    let message: String
    var body: some View {
        VStack(spacing: 6) {
            WebIconView(icon, size: 22).foregroundStyle(MacLook.Colors.secondary).padding(.bottom, 4)
            Text(title).font(EonFonts.headline).foregroundStyle(MacLook.Colors.label)
            Text(message).font(EonFonts.small).foregroundStyle(MacLook.Colors.secondary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .padding(.vertical, 28)
    }
}

extension View {
    /// A group of rows on one rounded surface.
    func panelCard() -> some View {
        background(PanelLook.fill, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(PanelLook.edge, lineWidth: 0.5))
    }
}
