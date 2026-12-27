// Home and every note list drawn as the web app's (views/HomeDashboard.tsx, DocumentBrowser.tsx,
// OrganizeIndex.tsx, SelectionBar.tsx, ai/CatchUp.tsx, ai/AskAiChat.tsx's launcher), from the live app's computed
// styles (WebStyles "notes.*", app-styles/notes.json). The data is the shared screens' models (FoleviScreens
// HomeModel, NotesListModel); menus are Folevi's own (WebMenus), never the system's.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviScreens

@MainActor
private func notesStyle(_ id: String, _ scheme: ColorScheme) -> WebComputedStyle { WebStyles.named("notes.\(id)").resolve(scheme) }

private func webVar(_ name: String, _ scheme: ColorScheme) -> RGBA { WebStyles.vars[name]?.resolve(scheme) ?? RGBA(0, 0, 0, 0) }

// MARK: shared pieces

/// A note in a grid or a carousel: the card, its "…" menu on hover (and focus), its right-click menu, a click to
/// open it, ⌘-click and ⇧-click to select, a drag that carries it (or the whole selection) to a folder.
struct WebNoteCell: View {
    let card: NoteCardModel
    let drag: NoteDragItem
    let selected: Bool
    let compact: Bool
    let unsynced: Bool
    let menu: @MainActor () -> [WebMenuEntry]
    let open: @MainActor () -> Void
    var select: (@MainActor (_ range: Bool) -> Void)?
    var useTemplate: (@MainActor () -> Void)?
    @State private var hovered = false
    /// The card's width (a bookmarked card's "…" sits clear of its ribbon, 11% in).
    @State private var cardWidth: CGFloat = 0
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        ZStack(alignment: .topTrailing) {
            // (A button, so the card dips while pressed and springs back: FoleviSpring.press.)
            Button {
                let flags = NSEvent.modifierFlags
                if let select, let click = ListSelection.click(command: flags.contains(.command), shift: flags.contains(.shift), option: flags.contains(.option)) { select(click == .range) } else { open() }
            } label: {
                Group {
                    if compact {
                        WebCompactNoteCard(card, hovered: hovered)
                    } else {
                        WebNoteCard(card, unsynced: unsynced, hovered: hovered)
                            // The "…" is always there on the iPad: the title wraps short of it.
                            .environment(\.webCardMenuRoom, TouchReveal.always ? menuInset + Self.menuWidth(useTemplate != nil) : 0)
                    }
                }
                .offset(y: hovered ? -2 : 0)
                .animation(Self.lift, value: hovered)
            }
            .buttonStyle(PressDipButtonStyle())
            #if os(iOS)
            // (The lifted card keeps its own shape, not a square white plate behind it.)
            .contentShape(.dragPreview, WebCornersShape.noteCard)
            #endif
            .draggable(drag)
            // Always there (shown on hover), placed as the folder card's is: a "…" put in only on hover let the click
            // through to the card, which opened the note.
            GeometryReader { geo in
                HStack(spacing: 4) {
                    if let useTemplate { WebButton("Use", icon: .filePlusCorner, variant: .secondary, size: .sm, action: useTemplate) }
                    WebCardMenuButton(label: moreActionsLabel(card.title), entries: menu)
                }
                .fixedSize()
                // Clear of a bookmarked card's ribbon (DocumentCard.tsx: right 11cqw + 4px).
                .position(x: geo.size.width - menuInset(width: geo.size.width) - Self.menuWidth(useTemplate != nil) / 2, y: 8 + WebCardMenuButton.size / 2)
            }
            // It rises with the card it belongs to.
            .offset(y: hovered ? -2 : 0)
            .animation(Self.lift, value: hovered)
            .opacity(hovered || TouchReveal.always ? 1 : 0)
            .allowsHitTesting(hovered || TouchReveal.always)
            if selected {
                RoundedRectangle(cornerRadius: FoleviTokens.Radius.chip + 4, style: .circular)
                    .strokeBorder(webVar("color-heading", scheme).color, lineWidth: 2)
                    .padding(-6)
                    .allowsHitTesting(false)
                WebSelectedCheck().offset(x: -8, y: -8)
            }
        }
        .aspectRatio(compact ? nil : WebNoteCard.aspect, contentMode: .fit)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { cardWidth = $0 }
        .onHover { hovered = $0 }
        .webContextMenu(menu)
    }

    /// The width of the "…" (and Use, for a template) row, to place it by its right edge.
    private static func menuWidth(_ withUse: Bool) -> CGFloat { WebCardMenuButton.size + (withUse ? 64 : 0) }

    /// The card's hover lift, which its "…" shares.
    private static let lift = Animation.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.2)

    /// How far the "…" row sits in from the card's right edge: 8 points, or clear of a bookmarked card's ribbon.
    private func menuInset(width: CGFloat) -> CGFloat { card.starred && !compact ? width * 0.11 + 4 : 8 }

    /// The same, for the card's title (the ribbon's share taken at the card's usual width; only the iPad asks).
    private var menuInset: CGFloat { menuInset(width: cardWidth) }
}

/// The check in a selected card's top-left corner (SelectionBar.tsx SelectedCheck).
struct WebSelectedCheck: View {
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: FoleviTokens.Radius.chip, style: .circular).fill(webVar("color-heading", scheme).color)
                .nativeShadow(.raised)
            WebIconView(.check, size: 14, strokeWidth: 3).foregroundStyle(webVar("color-canvas", scheme).color)
        }
        .frame(width: 24, height: 24)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// A card's "…" (a note's and a folder's alike, the owner, 5 November 2026: they look the same): a raised chip
/// (`.ui-raised rounded-chip`) with the ellipsis, opening the card's menu.
struct WebCardMenuButton: View {
    let label: String
    let entries: @MainActor () -> [WebMenuEntry]
    @Environment(\.colorScheme) private var scheme
    @Environment(\.macNativeLook) private var native

    static var size: CGFloat { WebStyles.named("notes.card.menu").light.height }

    var body: some View {
        #if os(iOS)
        // The iPad's native look: a finger can't hover, so the "…" is always on every card; the web's raised chip
        // read as a heavy dark square there. A small Liquid Glass circle instead (a control floating over content).
        if native, #available(iOS 26, *) {
            WebMenuButton(width: 200, hover: nil, entries: entries) {
                WebIconView(.ellipsis, size: 16)
                    .foregroundStyle(MacLook.Colors.label)
                    .frame(width: Self.size, height: Self.size)
                    .glassEffect(.regular.interactive(), in: Circle())
                    .contentShape(Circle())
                    .fingerTarget(width: Self.size, height: Self.size)
            }
            .accessibilityLabel(label)
        } else {
            chip
        }
        #else
        chip
        #endif
    }

    @ViewBuilder private var chip: some View {
        let raised = WebStyles.named("notes.card.menu")
        let r = raised.resolve(scheme)
        let button = notesStyle("card.menu.button", scheme)
        WebMenuButton(width: 200, hover: nil, entries: entries) {
            WebIconView(.ellipsis, size: 16)
                .foregroundStyle(button.color.color)
                .frame(width: r.width, height: r.height)
                .webBox(raised)
                .listHoverTint(radius: r.radius, fill: "color-accent-soft")
                .contentShape(Rectangle())
        }
        .foleviTooltip(label)
        .accessibilityLabel(label)
    }
}

/// A note's "…" button, named for VoiceOver and its tooltip after the note (QA audit F21).
func moreActionsLabel(_ title: String) -> String { "More actions for \(title.isEmpty ? "Untitled" : title)" }

/// A folder card with its link, hover lift, the "…" menu over the cover on hover, a right-click menu, and notes or
/// another folder dropped on it moving inside (a folder as in Finder: the card's own folder can't take itself).
struct WebFolderCell: View {
    let card: FolderCardModel
    var labelScale: CGFloat = 1
    let menu: @MainActor () -> [WebMenuEntry]
    let open: @MainActor () -> Void
    let drop: @MainActor ([NoteDragItem]) -> Void
    var dropFolder: (@MainActor (FolderDragItem) -> Void)? = nil
    /// The folder this card sits in (nil: the top level), which its drag carries.
    var parentId: String? = nil
    /// Cards that can be put in order (the Folders page): a folder held over the card's left or right quarter goes
    /// before or after it, over the middle inside it.
    var reorder: FolderCardReorder? = nil
    /// Picked in a multi-selection (ListSelection): the drop target's wash and a check in the corner.
    var selected = false
    /// ⌘-click (`range` false) or ⇧-click (`range` true) selects instead of opening (a list that multi-selects).
    var select: (@MainActor (_ range: Bool) -> Void)? = nil
    /// Set while the card is part of a selection of several: its drag carries the whole selection.
    var selectionDrag: NoteDragItem? = nil
    @State private var hovered = false
    @State private var width: CGFloat = 0
    /// Set while a note or folder is held over the card.
    @State private var dropZone: FolderRules.Zone?
    @State private var spring = SpringLoader()
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        ZStack {
            if dropZone == .inside || (dropZone != nil && reorder == nil) || selected {
                RoundedRectangle(cornerRadius: FoleviTokens.Radius.panel, style: .circular)
                    .fill(webVar("glass-active", scheme).color)
                    .overlay(RoundedRectangle(cornerRadius: FoleviTokens.Radius.panel, style: .circular).strokeBorder(webVar("color-heading", scheme).color, lineWidth: 2))
                    .padding(-8)
            }
            Group {
                let button = Button {
                    let flags = NSEvent.modifierFlags
                    if let select, let click = ListSelection.click(command: flags.contains(.command), shift: flags.contains(.shift), option: flags.contains(.option)) { select(click == .range) } else { open() }
                } label: {
                    WebFolderCard(card, labelScale: labelScale, hovered: hovered, menuRoom: true)
                }
                .buttonStyle(PressDipButtonStyle())
                if let selectionDrag {
                    button.draggable(selectionDrag)
                } else {
                    button.draggable({
                        // (Read when the drag begins: the page knows which card is in the air.)
                        reorder?.began()
                        return FolderDragItem(id: card.id, name: card.name, parentId: parentId)
                    }())
                }
            }
            if selected { WebSelectedCheck().offset(x: -8, y: -8) }
            // The "…" in the frosted front's top-right corner, 8 pt in from its top and right edges, as a note card's
            // (FolderCardArt.tsx FOLDER_CARD_MENU; the owner, 20 November 2026). It rises with the card on hover.
            GeometryReader { geo in
                let inset: CGFloat = 8
                let half = WebCardMenuButton.size / 2
                WebCardMenuButton(label: "Folder options for \(card.name)", entries: menu)
                    .position(x: geo.size.width - inset - half, y: geo.size.height * WebFolderCard.frontTop + inset + half + (hovered ? -4 : 0))
                    .opacity(hovered || TouchReveal.always ? 1 : 0)
                    .allowsHitTesting(hovered || TouchReveal.always)
            }
        }
        .aspectRatio(WebFolderCard.aspect, contentMode: .fit)
        .accessibilityAddTraits(selected ? .isSelected : [])
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { width = $0 }
        .onHover { hovered = $0 }
        .webContextMenu(menu)
        // Notes and folders through one target (FolderDrop): anywhere on the card is inside it, unless the cards can
        // be put in order (then its left and right quarters are the gaps before and after it).
        .onDrop(of: dropFolder == nil ? [.foleviNoteRef] : [.foleviNoteRef, .foleviFolderRef], delegate: FolderDrop(
            folderId: card.id, axis: .horizontal, length: reorder == nil ? 0 : width, zone: $dropZone, spring: spring,
            onNotes: { items in drop(items) },
            onFolder: { item, zone in
                if zone != .inside, let reorder { reorder.drop(item, zone) } else if item.id != card.id { dropFolder?(item) }
            },
            onZone: reorder?.hover
        ))
    }
}

/// What a folder card on the Folders page tells the page about a drag (WebFoldersIndex: the gap the cards open).
struct FolderCardReorder {
    /// A drag of this card begins.
    var began: @MainActor () -> Void
    /// Where over the card a dragged folder is held (nil: it left).
    var hover: @MainActor (FolderRules.Zone?) -> Void
    /// A folder dropped before or after the card.
    var drop: @MainActor (FolderDragItem, FolderRules.Zone) -> Void
}

/// The folder menu's rows (the web's FolderMenu, WebFolderMenu.swift) as Folevi menu entries.
@MainActor
func folderMenuEntries(_ folder: MenuFolder, context: FolderMenuContext, actions: NoteActions, dialogs: FolderDialogState, navigator: ScreenNavigator, feedback: ScreenFeedback, frame: FrameModel) -> [WebMenuEntry] {
    WebFolderMenu.entries(folder, context: context, frame: frame)
}

/// A note's actions (the web's DocMenu, desktop order): shared by its "…" button and its right-click menu.
@MainActor
/// `arrange: false` on Home, whose cards have no Move up / Move down (HomeDashboard.tsx).
func noteMenuEntries(_ row: NoteRow, list: NotesListModel, frame: FrameModel, recent: Bool = false, canSelect: Bool = true, arrange: Bool = true) -> [WebMenuEntry] {
    let run: (NotesListModel.RowAction) -> Void = { a in Task { await list.run(a, on: row) } }
    let selected = list.selection.contains(row.id)
    if list.isTrash {
        var out = [WebMenuEntry(.item("Restore", icon: .undo2)) { run(.restore) }]
        if canSelect && list.selectable { out.append(WebMenuEntry(.item(selected ? "Deselect" : "Select", icon: .squareCheckBig)) { list.toggle(row.id) }) }
        out.append(.separator())
        out.append(WebMenuEntry(.item("Delete permanently…", icon: .trash, danger: true)) { run(.deleteForever) })
        return out
    }
    let template = row.kind == "template"
    var out: [WebMenuEntry] = []
    if template {
        out.append(WebMenuEntry(.item("New page from template", icon: .filePlusCorner)) {
            Task { if let id = await list.actions.create(folderId: nil, templateId: row.id, title: row.title) { frame.open(.note(id)) } }
        })
    }
    // (The iPad has no Open: a tap on the card opens it, and the menu comes from a finger already on the card.)
    if template || !TouchReveal.always {
        out.append(WebMenuEntry(.item(template ? "Edit template" : "Open", icon: .externalLink)) { frame.open(.note(row.id)) })
    }
    if !template && frame.host?.frameCanFloatNotes == true {
        out.append(WebMenuEntry(.item("Float this note", icon: .pin)) { frame.floatNote(row.id) })
    }
    let starred = list.isStarred(row)
    out.append(WebMenuEntry(.item(starred ? "Remove bookmark" : "Bookmark", icon: starred ? .bookmarkOff : .bookmark)) { run(starred ? .unstar : .star) })
    out.append(WebMenuEntry(.item("Duplicate", icon: .copy)) { run(.duplicate) })
    if !template { out.append(WebMenuEntry(.item("Move to folder…", icon: .folderInput)) { run(.move) }) }
    if !list.copyTargets.isEmpty { out.append(WebMenuEntry(.item(PlaceItems.label, icon: .copyPlus)) { run(.copyTo) }) }
    out.append(WebMenuEntry(.item(row.archived ? "Unarchive" : "Archive", icon: row.archived ? .archiveRestore : .archive)) { run(row.archived ? .unarchive : .archive) })
    if recent { out.append(WebMenuEntry(.item("Remove from recent", icon: .eyeOff)) { Task { await list.actions.removeFromRecent([row.id]) } }) }
    if canSelect && list.selectable { out.append(WebMenuEntry(.item(selected ? "Deselect" : "Select", icon: .squareCheckBig)) { list.toggle(row.id) }) }
    if arrange && list.canArrange {
        out.append(.separator(1))
        out.append(WebMenuEntry(.item("Move up", icon: .arrowUp)) { run(.moveUp) })
        out.append(WebMenuEntry(.item("Move down", icon: .arrowDown)) { run(.moveDown) })
    }
    out.append(.separator(2))
    out.append(WebMenuEntry(.item("Move to Trash", icon: .trash, danger: true)) { run(.trash) })
    return out
}

/// The floating "Ask Foli AI" button (ai/AskAiChat.tsx AskAiLauncher), bottom right of the content card.
struct WebAskFoliPill: View {
    let action: @MainActor () -> Void
    @State private var hovered = false
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let style = WebStyles.named("notes.ask")
        let s = style.resolve(scheme)
        Button(action: action) {
            HStack(spacing: s.gap) {
                WebAiMark(size: 17)
                Text("Ask Foli AI").webText(notesStyle("ask.label", scheme).text).lineLimit(1)
            }
            .foregroundStyle(s.color.color)
            .padding(s.padding.edgeInsets)
            .frame(height: s.height)
            .background(RoundedRectangle(cornerRadius: s.radius, style: .circular).fill(hovered ? RGBA(28, 28, 31).color : s.background.color))
            .webBox(WebStylePair(light: Self.shadowOnly(style.light), dark: Self.shadowOnly(style.dark)))
            #if !os(macOS)
            // (No lift on the Mac, MAC-58 and globals.css `.ui-fab:hover { translate: none }`: nothing moves under
            // the pointer there, and the click area stays put.)
            .offset(y: hovered ? -2 : 0)
            #endif
            .animation(.easeOut(duration: 0.2), value: hovered)
        }
        .buttonStyle(.webPlain)
        .onHover { hovered = $0 }
        .accessibilityLabel("Ask Foli AI")
    }

    static func shadowOnly(_ s: WebComputedStyle) -> WebComputedStyle {
        var c = s
        c.background = RGBA(0, 0, 0, 0)
        return c
    }

    /// Where it sits: 28 pt in from the content card's bottom right corner.
    static let inset: CGFloat = 28

    /// The screens this area draws it on (Home, the note lists, Folders and Tags).
    static func shows(on route: FrameRoute) -> Bool {
        switch route {
        case .home, .notes, .folder, .tag: return true
        case .web(let p): return p == "/folders" || p == "/tags"
        default: return false
        }
    }
}

/// The web's `.ui-seg` layout switch (one icon per choice).
struct WebSegmented<T: Hashable>: View {
    let options: [(T, WebIcon, String)]
    @Binding var value: T
    let prefix: String
    /// A title row's height (2 pt around the segments) in place of the toolbar's.
    var height: CGFloat? = nil
    @Environment(\.colorScheme) private var scheme
    @Environment(\.webRowTray) private var inTray
    @Environment(\.nativeChrome) private var chrome

    var body: some View {
        if chrome != nil {
            // The Mac's native look: the system's segmented control.
            NativeLayoutPicker(options.map { ($0.0, Self.symbol($0.1), $0.2) }, value: $value)
        } else {
            webBody
        }
    }

    /// The layout switch's icons as SF Symbols.
    static func symbol(_ icon: WebIcon) -> String {
        switch icon {
        case .layoutGrid: "square.grid.2x2"
        case .rows3: "rectangle.grid.1x2"
        case .list: "list.bullet"
        default: "square"
        }
    }

    @ViewBuilder private var webBody: some View {
        let seg = WebStyles.named("notes.\(prefix).seg")
        let s = seg.resolve(scheme)
        let inset: CGFloat? = height == nil ? nil : inTray ? 0 : 2
        HStack(spacing: s.gap) {
            ForEach(options, id: \.0) { option in
                let on = option.0 == value
                let b = WebStyles.named("notes.\(prefix).seg.\(on ? "on" : "off")")
                let bs = b.resolve(scheme)
                Button { value = option.0 } label: {
                    WebIconView(option.1, size: 15)
                        .foregroundStyle(bs.color.color)
                        .frame(width: bs.width, height: height.map { $0 - 2 * (inset ?? 0) } ?? bs.height)
                        .webBox(b)
                        .listHoverTint(radius: bs.radius, enabled: !on)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.webPlain)
                .foleviTooltip(option.2)
                .accessibilityLabel(option.2)
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(inset.map { EdgeInsets(top: $0, leading: $0, bottom: $0, trailing: $0) } ?? s.padding.edgeInsets)
        .frame(height: height ?? s.height)
        // In a title row's tray the tray is the well: no second box around the segments.
        .webBox(seg, unless: inTray)
        // The chosen segment eases across, as a macOS segmented control's does.
        .animation(WebMotion.change(WebMotion.viewSwitch), value: value)
    }
}

/// "Sort [Last edited ⌄]": the web's Select, opening a Folevi menu with the choice checked.
struct WebSortSelect<T: Hashable>: View {
    let options: [(T, String)]
    @Binding var value: T
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let sort = notesStyle("toolbar.sort", scheme)
        let label = notesStyle("toolbar.sort.label", scheme)
        let select = notesStyle("toolbar.select", scheme)
        HStack(spacing: sort.gap) {
            Text("Sort").webText(label.text).lineLimit(1).foregroundStyle(label.color.color)
            WebMenuButton(select: true, hover: nil, entries: {
                options.map { o in WebMenuEntry(.item(o.1, checked: o.0 == value)) { value = o.0 } }
            }) {
                trigger(options.first { $0.0 == value }?.1 ?? "")
            }
        }
    }
}

extension WebSortSelect {
    /// The Select trigger at its content's width (label, 6 pt, chevron), as `.ui-input` draws it.
    func trigger(_ label: String) -> some View {
        let style = WebStyles.named("notes.toolbar.select")
        let s = style.resolve(scheme)
        let chevron = WebStyles.named("select.trigger.chevron").resolve(scheme)
        return HStack(spacing: s.gap) {
            Text(label).webText(notesStyle("toolbar.select.label", scheme).text).lineLimit(1)
            WebIconView(.chevronDown, size: 14).opacity(chevron.opacity)
        }
        .padding(s.padding.edgeInsets)
        .frame(height: s.height)
        .foregroundStyle(s.color.color)
        .webBox(style)
        .listHoverTint(radius: s.radius)
        .fixedSize()
    }
}

/// Sort as one compact control in a title row (ListPageHeader.tsx's RowSort): the sort icon, the current choice and
/// a chevron, opening the sort menu with the choice checked. No "Sort" label: it's the control's name and tooltip.
struct WebRowSort<T: Hashable>: View {
    let options: [(T, String)]
    @Binding var value: T
    @Environment(\.colorScheme) private var scheme
    @Environment(\.webRowTray) private var tray
    @Environment(\.nativeChrome) private var chrome

    /// In a web tray (the native look has none: the trigger keeps its own pop-up box, at a native control's height).
    private var inTray: Bool { tray && chrome == nil }

    var body: some View {
        let style = WebStyles.named("notes.toolbar.select")
        let s = style.resolve(scheme)
        let chevron = WebStyles.named("select.trigger.chevron").resolve(scheme)
        WebMenuButton(select: true, hover: nil, entries: {
            options.map { o in WebMenuEntry(.item(o.1, checked: o.0 == value)) { value = o.0 } }
        }) {
            HStack(spacing: s.gap) {
                WebIconView(.arrowDownUp, size: 14).foregroundStyle(webVar("color-ink-muted", scheme).color)
                Text(options.first { $0.0 == value }?.1 ?? "").webText(notesStyle("toolbar.select.label", scheme).text).lineLimit(1)
                WebIconView(.chevronDown, size: 14).opacity(chevron.opacity)
            }
            .padding(.leading, inTray ? 8 : 10)
            .padding(.trailing, inTray ? 6 : 8)
            .frame(height: chrome != nil ? 24 : inTray ? WebListPageHeaderMetrics.trayItemHeight : WebListPageHeaderMetrics.controlHeight)
            .foregroundStyle(s.color.color)
            .webBox(style, unless: inTray)
            .listHoverTint(radius: inTray ? WebListPageHeaderMetrics.trayItemRadius : s.radius)
            .fixedSize()
        }
        .foleviTooltip("Sort")
        .accessibilityLabel("Sort")
        .accessibilityValue(options.first { $0.0 == value }?.1 ?? "")
    }
}

/// The floating bar while notes and folders are selected (SelectionBar.tsx, Finder-style multi-select): how many,
/// Select all while not everything is, the actions every selected item can take (ListSelection.actions), and ×.
struct WebSelectionBar: View {
    let count: Int
    let total: Int
    let actions: [BulkAction]
    var label = "Selected notes"
    let run: @MainActor (BulkAction) -> Void
    let selectAll: @MainActor () -> Void
    let clear: @MainActor () -> Void
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        HStack(spacing: 2) {
            Text("\(count.formatted()) selected").webText(.role(.subheadline, weight: 600)).monospacedDigit().lineLimit(1).foregroundStyle(webVar("color-heading", scheme).color).padding(.horizontal, 10)
            if count < total {
                barButton("Select all", icon: nil, muted: true, action: selectAll)
            }
            divider
            ForEach(actions) { a in
                barButton(bulkTitle(a), icon: bulkIcon(a), danger: a.destructive) { run(a) }
            }
            divider
            barButton(nil, icon: .x, muted: true, action: clear)
                .foleviTooltip("Clear selection (Esc)")
                .accessibilityLabel("Clear selection")
        }
        .padding(6)
        .modifier(SelectionBarSurface())
        .accessibilityElement(children: .contain)
        .accessibilityLabel(label)
    }

    /// The bar's surface: the web's menu panel, or (the Mac's native look) a glass capsule, as small floating
    /// controls are.
    private struct SelectionBarSurface: ViewModifier {
        @Environment(\.colorScheme) private var scheme
        @Environment(\.nativeChrome) private var chrome
        func body(content: Content) -> some View {
            if chrome != nil {
                content.padding(.horizontal, 6).nativeGlass(Capsule())
            } else {
                web(content)
            }
        }

        private func web(_ content: Content) -> some View {
            content
                .background(RoundedRectangle(cornerRadius: FoleviTokens.Radius.panel, style: .circular).fill(WebStyles.named("menu.panel").resolve(scheme).background.color))
                .webBox(WebStyles.named("menu.panel"))
        }
    }

    private var divider: some View {
        Rectangle().fill(webVar("color-line", scheme).color).frame(width: 1, height: 24).padding(.horizontal, 4)
    }

    private func barButton(_ title: String?, icon: WebIcon?, muted: Bool = false, danger: Bool = false, action: @escaping @MainActor () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 6) {
                if let icon { WebIconView(icon, size: 15) }
                if let title { Text(title).webText(.role(.subheadline, weight: 500)).lineLimit(1) }
            }
            .foregroundStyle((danger ? webVar("color-danger", scheme) : muted ? webVar("color-ink-muted", scheme) : webVar("color-ink", scheme)).color)
            .padding(.horizontal, title == nil ? 0 : 10)
            .frame(minWidth: 36, minHeight: 36)
            .contentShape(Rectangle())
        }
        .buttonStyle(WebHoverRowStyle(radius: FoleviTokens.Radius.chip, hover: danger ? WebStyles.vars["color-danger-soft"] : WebStyles.vars["color-accent-soft"], press: nil, selected: false))
    }
}

/// A selection action's words in the bar and the right-click menu (the web's useSelectionActions LABELS).
func bulkTitle(_ a: BulkAction) -> String {
    switch a {
    case .openTabs: "Open in new tabs"
    case .move: "Move to folder…"
    case .copy: PlaceItems.label
    case .color: "Change color…"
    case .trash: "Move to Trash"
    case .deleteForever: "Delete permanently…"
    case .deleteFolders: "Delete folders…"
    default: a.title
    }
}

func bulkIcon(_ a: BulkAction) -> WebIcon {
    switch a {
    case .openTabs: .appWindow
    case .move: .folderInput
    case .copy: .copyPlus
    case .star: .bookmark
    case .unstar: .bookmarkOff
    case .tags: .hash
    case .color: .palette
    case .archive: .archive
    case .unarchive: .archiveRestore
    case .trash, .deleteForever, .deleteFolders: .trash
    case .restore: .undo2
    }
}

/// The right-click menu on an item of a selection of several: the bar's actions, then Clear selection.
@MainActor
func selectionMenuEntries(_ actions: [BulkAction], run: @escaping @MainActor (BulkAction) -> Void, clear: @escaping @MainActor () -> Void) -> [WebMenuEntry] {
    var out: [WebMenuEntry] = []
    for (i, a) in actions.enumerated() {
        if a.destructive { out.append(.separator(i)) }
        out.append(WebMenuEntry(.item(bulkTitle(a), icon: bulkIcon(a), danger: a.destructive)) { run(a) })
    }
    out.append(.separator(100))
    out.append(WebMenuEntry(.item("Clear selection", icon: .x)) { clear() })
    return out
}

// MARK: Home

struct WebHomeScreen: View {
    let frame: FrameModel
    let home: HomeModel
    let list: NotesListModel
    let allFolders: ValueStore<FolderCardsValue>
    @State private var planner: PlannerTasks
    @State private var sharedList: ValueStore<SharedValue>?
    @State private var templatesList: ListStore<NoteRow>?
    @State private var builtInTemplates: ValueStore<BuiltInTemplatesValue>?
    @State private var pinnedFallbackMeta: NoteMeta?
    @Environment(\.colorScheme) private var scheme
    /// The Mac's native look (NativeChrome): system type, native buttons, flat panels.
    @Environment(\.nativeChrome) private var chrome
    @Environment(\.screenNavigator) private var navigator
    @Environment(\.screenFeedback) private var feedback

    init(frame: FrameModel, home: HomeModel, list: NotesListModel, allFolders: ValueStore<FolderCardsValue>) {
        self.frame = frame
        self.home = home
        self.list = list
        self.allFolders = allFolders
        _planner = State(initialValue: PlannerTasks(frame: frame, host: home.dashboard.tasks))
    }

    private var dash: HomeDashboardModel { home.dashboard }

    /// Home's page: at most 1,320 pt wide (HomeDashboard.tsx `max-w-[1320px]`).
    static let maxWidth: CGFloat = 1320
    /// The gap between the cards of a row (24 px).
    static let cardGap: CGFloat = 24

    /// Recent notes, Bookmarks and Recent folders are one row of cards: six at full width, fewer when narrower.
    static func columns(_ width: CGFloat) -> Int { max(1, min(6, Int((width + cardGap) / (168 + cardGap)))) }

    var body: some View {
        let content = notesStyle("home.content", scheme)
        GeometryReader { geo in
            let inner = min(Self.maxWidth, geo.size.width) - content.padding.left - content.padding.right
            QuietScrollView(.vertical) {
                TimelineView(.periodic(from: .now, by: 60)) { tl in
                    let now = ScreenClock.fixed ?? tl.date
                    page(width: inner, now: now)
                }
                .padding(content.padding.edgeInsets)
                .frame(maxWidth: Self.maxWidth, alignment: .topLeading)
                .frame(maxWidth: .infinity)
            }
            .scrollIndicators(.automatic)
        }
        .folderDialogs(home.dialogs, actions: home.actions, tree: home.tree.value?.folders ?? [])
        .notesListSheets(list)
        .onAppear {
            home.setVisible(true)
            dash.setVisible(true)
            dash.openNote = { [frame] id in frame.open(.note(id)) }
            dash.loadFolders()
        }
        .onDisappear {
            home.setVisible(false)
            dash.setVisible(false)
            sharedList?.cancel()
            sharedList = nil
            templatesList?.cancel()
            templatesList = nil
            builtInTemplates?.cancel()
            builtInTemplates = nil
        }
        .accessibilityIdentifier("screen.home")
    }

    @ViewBuilder private func page(width: CGFloat, now: Date) -> some View {
        let wide = width >= 860
        VStack(alignment: .leading, spacing: 0) {
            if chrome != nil {
                // The Mac's native look: the page's title is the toolbar's (HIG toolbars), not repeated here.
                Color.clear.frame(height: 12)
            }
            HomeTopLine(now: now, editing: dash.editing, toggle: { withAnimation(.easeOut(duration: 0.18)) { dash.editing.toggle() } }, reset: { dash.reset() })
            // The opening: the greeting, Catch me up (while Foli AI is on), the capture field, today's reviews.
            VStack(alignment: .leading, spacing: 24) {
                HomeGreeting(HomeWords.greeting(hour: Calendar.current.component(.hour, from: now), name: home.profileName), size: wide ? 44 : WebTypeRole.largeTitle.metrics.size)
                catchUp
                HomeCaptureField(model: dash, templates: { frame.open(.web("/templates"), .newTab) }) { destinationMenu }
                reviews
            }
            .padding(.top, 4)
            // This person's blocks in their order; Customize moves them, takes them off Home and adds them back.
            VStack(alignment: .leading, spacing: 56) {
                ForEach(dash.rows, id: \.self) { row in
                    switch row {
                    case .one(let b):
                        block(b, width: width, paired: false, now: now)
                    case .pair(let main, let side):
                        if wide {
                            let gap: CGFloat = 40
                            let left = ((width - gap) / 2.15).rounded(.down)
                            HStack(alignment: .top, spacing: gap) {
                                VStack(alignment: .leading, spacing: 40) { ForEach(main, id: \.self) { block($0, width: left, paired: true, now: now) } }
                                    .frame(width: left)
                                VStack(alignment: .leading, spacing: 40) { ForEach(side, id: \.self) { block($0, width: width - gap - left, paired: true, now: now) } }
                                    .frame(width: width - gap - left)
                            }
                        } else {
                            VStack(alignment: .leading, spacing: 40) {
                                ForEach(main + side, id: \.self) { block($0, width: width, paired: false, now: now) }
                            }
                        }
                    }
                }
                if dash.editing {
                    HomeAddBlockTile(hidden: dash.hiddenBlocks) { dash.show($0) }
                }
            }
            .padding(.top, 56)
            .padding(.bottom, 48)
        }
    }

    // MARK: blocks

    private func block(_ b: HomeBlockId, width: CGFloat, paired: Bool, now: Date) -> some View {
        HomeBlockFrame(block: b, editing: dash.editing, first: dash.isFirst(b), last: dash.isLast(b), move: { dash.move(b, by: $0) }, hide: { dash.hide(b) }) {
            VStack(alignment: .leading, spacing: 16) {
                blockBody(b, width: width, paired: paired, now: now)
            }
            .frame(width: width, alignment: .leading)
        }
    }

    @ViewBuilder private func blockBody(_ b: HomeBlockId, width: CGFloat, paired: Bool, now: Date) -> some View {
        switch b {
        case .recent:
            HomeSectionHead("Recent notes", icon: .clock3) { frame.open(.notes(.all), .newTab) }
            if home.recentsLoaded && home.recents.isEmpty {
                WebEmptyState(icon: nil, title: "No notes yet", message: "Notes you open show up here.", page: false)
            } else if !home.recentsLoaded && home.recents.isEmpty {
                ListSkeleton(shape: .carousel(width: width))
            } else {
                noteRow(home.recents, width: width, recent: true)
            }
        case .bookmarks:
            HomeSectionHead("Bookmarks", icon: .bookmark) { frame.open(.notes(.starred), .newTab) }
            if home.value != nil && home.starred.isEmpty {
                HomeBookmarksEmpty()
            } else {
                noteRow(home.starred, width: width, recent: false)
            }
        case .folders:
            HomeSectionHead("Recent folders", icon: .folder) { frame.open(.web("/folders"), .newTab) }
            foldersRow(width: width)
        case .stats:
            HomeSectionHead("At a glance", icon: .chartColumn, link: nil)
            HomeStatsGrid(stats: dash.stats.value, now: now)
        case .dna:
            HomeSectionHead("Foli DNA · this week", icon: .waypoints, link: "Open Foli DNA") { frame.open(.web("/graph"), .newTab) }
            HomeDnaMap(week: dash.dnaWeek(now: now)) { frame.open(.note($0)) }
                .onAppear { dash.loadGraph() }
        case .today:
            HomeSectionHead("Today", icon: .calendarDays, link: "Calendar") { frame.open(.calendar(nil), .newTab) }
            HomeTodayCard(now: now, agenda: dash.agenda(now: now, time: { $0.formatted(date: .omitted, time: .shortened) }), due: dash.dueCount,
                          color: { calendarColor($0).resolve(scheme).color }, openCalendar: { frame.open(.calendar(nil)) }, openTasks: { frame.open(.tasks(.today)) })
        case .tasks:
            HomeSectionHead("My tasks", icon: .listChecks) { frame.open(.tasks(.all), .newTab) }
            tasksList(twoColumns: !paired && width >= 640, width: width)
        case .shared:
            HomeSectionHead("Shared with me", icon: .users) { frame.open(.shared, .newTab) }
            homeSharedBlock(width: width)
        case .templates:
            HomeSectionHead("Templates", icon: .layoutTemplate) { frame.open(.web("/templates"), .newTab) }
            homeTemplatesBlock(width: width)
        case .pinned:
            HomeSectionHead("Pinned note", icon: .pin, link: nil)
            pinned(width: width)
        }
    }

    private func hint(_ text: String) -> some View {
        Text(text).webText(.role(.subheadline)).foregroundStyle(webVar("color-ink-muted", scheme).color)
    }

    /// One row of note cards (as many as fit, six at most).
    private func noteRow(_ rows: [NoteRow], width: CGFloat, recent: Bool) -> some View {
        let cols = Self.columns(width)
        let colW = ((width - Self.cardGap * CGFloat(cols - 1)) / CGFloat(cols)).rounded(.down)
        return HStack(alignment: .top, spacing: Self.cardGap) {
            ForEach(Array(rows.prefix(cols)), id: \.id) { row in
                WebNoteCell(card: list.card(row), drag: NoteDragItem(id: row.id, title: row.title, folderId: row.folder?.id), selected: false, compact: false, unsynced: row.sync != .saved, menu: {
                    noteMenuEntries(row, list: list, frame: frame, recent: recent, canSelect: false, arrange: false)
                }, open: { frame.open(.note(row.id)) })
                .frame(width: colW)
            }
        }
        .padding(.top, 8)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(recent ? "Recent notes" : "Bookmarked notes")
    }

    /// Recent folders (organization.recentFolders): the most recently changed first, one row; nested ones say where
    /// they are.
    @ViewBuilder private func foldersRow(width: CGFloat) -> some View {
        let cols = Self.columns(width)
        let colW = ((width - Self.cardGap * CGFloat(cols - 1)) / CGFloat(cols)).rounded(.down)
        let all = allFolders.value?.folders ?? home.folders
        let recent = all.sorted { $0.updatedAt != $1.updatedAt ? $0.updatedAt > $1.updatedAt : $0.createdAt < $1.createdAt }
        if (allFolders.value != nil || home.value != nil) && all.isEmpty {
            WebEmptyState(icon: nil, title: "No folders yet", message: "Folders keep related notes together.", page: false)
        } else {
            HStack(alignment: .top, spacing: Self.cardGap) {
                ForEach(Array(recent.prefix(cols)), id: \.id) { f in
                    let model = CardMapping.folderCard(f, parentName: f.path)
                    WebFolderCell(card: model, menu: {
                        folderMenuEntries(MenuFolder(f), context: FolderMenuContext(session: home.session.value, places: home.places.value, links: home.folderLinks, locks: home.locks.error == nil ? home.locks.value : nil), actions: home.actions, dialogs: home.dialogs, navigator: navigator, feedback: feedback, frame: frame)
                    }, open: { frame.openFolder(f.id, name: f.name) }, drop: { items in Task { await home.dropNotes(items, on: f) } },
                       dropFolder: { item in Task { await home.dropFolder(item, on: f, zone: .inside) } }, parentId: f.parentId)
                    .onMiddleClick { frame.openInBackground(.folder(f.id), title: f.name) }
                    .frame(width: colW)
                }
            }
            .padding(.top, 8)
        }
    }

    /// My tasks: the next open tasks by due date as the Tasks page's rows, in two columns when the block has the row
    /// to itself.
    @ViewBuilder private func tasksList(twoColumns: Bool, width: CGFloat) -> some View {
        if let open = dash.openTasks {
            if open.isEmpty {
                hint("No open tasks.")
            } else {
                let shown = Array(open.prefix(twoColumns ? 6 : 5))
                if twoColumns {
                    let half = (shown.count + 1) / 2
                    HStack(alignment: .top, spacing: 40) {
                        VStack(spacing: 0) { ForEach(shown.prefix(half), id: \.id) { PlannerTaskRow(raw: $0, tasks: planner) } }
                        VStack(spacing: 0) { ForEach(shown.dropFirst(half), id: \.id) { PlannerTaskRow(raw: $0, tasks: planner) } }
                    }
                } else {
                    VStack(spacing: 0) { ForEach(shown, id: \.id) { PlannerTaskRow(raw: $0, tasks: planner) } }
                }
            }
        } else {
            hint("Loading…")
        }
    }

    @ViewBuilder private func homeSharedBlock(width: CGFloat) -> some View {
        let rows = sharedList?.value?.rows ?? []
        Group {
            if sharedList?.value == nil && sharedList?.status == .loading {
                hint("Loading shared notes…")
            } else if rows.isEmpty {
                hint("Notes people share with you appear here.")
            } else {
                let cols = Self.columns(width)
                let colW = ((width - Self.cardGap * CGFloat(cols - 1)) / CGFloat(cols)).rounded(.down)
                HStack(alignment: .top, spacing: Self.cardGap) {
                    ForEach(Array(rows.prefix(cols)), id: \.id) { row in
                        Button {
                            frame.open(.note(row.id))
                        } label: {
                            VStack(alignment: .leading, spacing: 6) {
                                Text(row.title.isEmpty ? "Untitled" : row.title)
                                    .webText(.role(.headline, weight: 600))
                                    .foregroundStyle(webVar("color-heading", scheme).color)
                                    .lineLimit(2)
                                if !row.excerpt.isEmpty {
                                    Text(row.excerpt)
                                        .webText(.role(.subheadline))
                                        .foregroundStyle(webVar("color-ink-muted", scheme).color)
                                        .lineLimit(2)
                                }
                                Text("By \(row.ownerName ?? row.sharedBy)")
                                    .webText(.role(.caption2))
                                    .foregroundStyle(webVar("color-ink-muted", scheme).color)
                                    .lineLimit(1)
                            }
                            .padding(12)
                            .frame(width: colW, height: 112, alignment: .topLeading)
                            .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(webVar("color-surface", scheme).color))
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(webVar("color-line", scheme).color, lineWidth: 1))
                        }
                        .buttonStyle(.webHover(radius: 12))
                    }
                }
                .padding(.top, 8)
            }
        }
        .onAppear {
            if sharedList == nil {
                sharedList = frame.client.watch(.sharedList, snapshotKey: "shared.list")
            }
        }
    }

    @ViewBuilder private func homeTemplatesBlock(width: CGFloat) -> some View {
        let custom = templatesList?.rows ?? []
        let builtIn = builtInTemplates?.value?.templates ?? []
        Group {
            if custom.isEmpty && builtIn.isEmpty {
                hint("Start a note from one of your templates or a built-in one.")
            } else {
                let cols = Self.columns(width)
                let colW = ((width - Self.cardGap * CGFloat(cols - 1)) / CGFloat(cols)).rounded(.down)
                HStack(alignment: .top, spacing: Self.cardGap) {
                    ForEach(Array(custom.prefix(cols)), id: \.id) { row in
                        WebNoteCell(
                            card: list.card(row),
                            drag: NoteDragItem(id: row.id, title: row.title, folderId: row.folder?.id),
                            selected: false,
                            compact: false,
                            unsynced: false,
                            menu: { noteMenuEntries(row, list: list, frame: frame, recent: false, canSelect: false, arrange: false) },
                            open: { frame.open(.note(row.id)) },
                            useTemplate: { frame.newNote(template: row.id) }
                        )
                        .frame(width: colW)
                    }
                    let remaining = max(0, cols - custom.count)
                    ForEach(Array(builtIn.prefix(remaining)), id: \.key) { tpl in
                        Button {
                            frame.newNote(template: tpl.key)
                        } label: {
                            VStack(alignment: .leading, spacing: 6) {
                                Text(tpl.name)
                                    .webText(.role(.headline, weight: 600))
                                    .foregroundStyle(webVar("color-heading", scheme).color)
                                    .lineLimit(2)
                                Text(tpl.description)
                                    .webText(.role(.subheadline))
                                    .foregroundStyle(webVar("color-ink-muted", scheme).color)
                                    .lineLimit(3)
                            }
                            .padding(12)
                            .frame(width: colW, height: 112, alignment: .topLeading)
                            .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(webVar("color-surface", scheme).color))
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(webVar("color-line", scheme).color, lineWidth: 1))
                        }
                        .buttonStyle(.webHover(radius: 12))
                    }
                }
                .padding(.top, 8)
            }
        }
        .onAppear {
            if templatesList == nil {
                templatesList = frame.client.watchList(.notesList(view: .templates))
                templatesList?.setVisible(true)
            }
            if builtInTemplates == nil {
                builtInTemplates = frame.client.watch(.templatesBuiltIn)
            }
        }
    }

    /// The Pinned note: the note this person pinned (homePrefs), or a menu of recent notes to pin.
    @ViewBuilder private func pinned(width: CGFloat) -> some View {
        let pinnedRow = dash.pinnedNote.flatMap { id in (home.recents + home.starred).first { $0.id == id } }
        HStack(alignment: .center, spacing: 16) {
            if let row = pinnedRow {
                WebNoteCell(card: list.card(row), drag: NoteDragItem(id: row.id, title: row.title, folderId: row.folder?.id), selected: false, compact: false, unsynced: false,
                            menu: { [WebMenuEntry(.item("Unpin from Home", icon: .pinOff)) { Task { await dash.pin(nil) } }] }, open: { frame.open(.note(row.id)) })
                    .frame(width: (width - Self.cardGap * 5) / 6)
            } else if let meta = pinnedFallbackMeta, meta.found, meta.id == dash.pinnedNote {
                Button {
                    frame.open(.note(meta.id))
                } label: {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(meta.title.isEmpty ? "Untitled" : meta.title)
                            .webText(.role(.headline, weight: 600))
                            .foregroundStyle(webVar("color-heading", scheme).color)
                            .lineLimit(2)
                        if let folder = meta.folder {
                            WebFolderBadge(name: folder.name, colorId: folder.color)
                        }
                    }
                    .padding(12)
                    .frame(width: (width - Self.cardGap * 5) / 6, alignment: .topLeading)
                    .background(RoundedRectangle(cornerRadius: 12, style: .continuous).fill(webVar("color-surface", scheme).color))
                    .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(webVar("color-line", scheme).color, lineWidth: 1))
                }
                .buttonStyle(.webHover(radius: 12))
                .webContextMenu { [WebMenuEntry(.item("Unpin from Home", icon: .pinOff)) { Task { await dash.pin(nil) } }] }
            } else {
                hint(dash.pinnedNote == nil ? "Pin a note to keep it here." : "Loading pinned note…")
            }
            WebMenuButton(width: 260, align: .start, entries: {
                home.recents.prefix(12).map { r in WebMenuEntry(.item(r.title.isEmpty ? "Untitled" : r.title, checked: r.id == dash.pinnedNote)) { Task { await dash.pin(r.id) } } }
            }) {
                HomeDestinationLabel(pinnedRow == nil && pinnedFallbackMeta?.found != true ? "Choose a note" : "Change", folderColor: nil)
            }
        }
        .task(id: dash.pinnedNote) {
            guard let id = dash.pinnedNote else { pinnedFallbackMeta = nil; return }
            if (home.recents + home.starred).contains(where: { $0.id == id }) {
                pinnedFallbackMeta = nil
                return
            }
            pinnedFallbackMeta = try? await frame.client.query(.noteMeta(id: id))
        }
    }

    /// "Saves to: Drafts ▾": Personal and each workspace, then Drafts or a folder in it.
    private var destinationMenu: some View {
        let w = dash.where_
        let folder = w.flatMap { w in w.folderId.flatMap { id in dash.folders(in: w.space).first { $0.id == id } } }
        return WebMenuButton(width: 260, align: .start, entries: {
            dash.loadFolders()
            var out: [WebMenuEntry] = []
            for s in dash.spaces {
                if !out.isEmpty { out.append(.separator(out.count)) }
                out.append(.heading(s.name))
                out.append(WebMenuEntry(.item("Drafts", icon: .notebookText, checked: w?.space == s.id && w?.folderId == nil, id: "\(s.id):drafts")) { dash.pick(HomeCaptureDest(space: s.id, folderId: nil)) })
                for f in dash.folders(in: s.id) {
                    let name = String(repeating: "  ", count: f.depth) + f.name
                    out.append(WebMenuEntry(.item(name, checked: w?.space == s.id && w?.folderId == f.id, swatch: FolderColor.resolve(f.color).color.color, id: "\(s.id):\(f.id)")) { dash.pick(HomeCaptureDest(space: s.id, folderId: f.id)) })
                }
            }
            return out
        }) {
            HomeDestinationLabel(dash.destLabel, folderColor: folder.map { FolderColor.resolve($0.color).color.color })
        }
    }

    // MARK: Catch me up (ai/CatchUp.tsx: the button, then the "Your week" card in its place on Home)

    @ViewBuilder private var catchUp: some View {
        switch home.catchUp {
        case .hidden:
            EmptyView()
        case .offer(let error):
            catchUpOffer(error: error)
        case .running:
            WebCatchUpCard(brief: nil, frame: frame, home: home)
        case .ready(let brief):
            WebCatchUpCard(brief: brief, frame: frame, home: home)
        }
    }

    private func catchUpOffer(error: String?) -> some View {
        let b = WebStyles.named("notes.catchup.button")
        let bs = b.resolve(scheme)
        let hint = notesStyle("catchup.hint", scheme)
        return VStack(alignment: .leading, spacing: 8) {
            // `flex flex-wrap gap-3`: the words go under the button when the row is too narrow for both (the iPad).
            let button = CatchUpButton(style: b, native: chrome != nil) { frame.runCatchUp() }
            let words = Text("A quick AI brief of this week’s notes and what’s due.").webText(hint.text).lineLimit(1).foregroundStyle(hint.color.color)
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 12) {
                    button
                    words
                }
                VStack(alignment: .leading, spacing: 12) {
                    button
                    words
                }
            }
            if let error {
                Text(error).webText(.role(.subheadline)).foregroundStyle(webVar("color-danger", scheme).color)
            }
        }
        .accessibilityIdentifier("home.catchUp")
    }

    struct CatchUpButton: View {
        let style: WebStylePair
        var native = false
        let action: () -> Void
        @State private var hovered = false
        @Environment(\.colorScheme) private var scheme

        var body: some View {
            let s = style.resolve(scheme)
            if native {
                // The Mac's native look: a bordered push button with Foli AI's mark.
                Button(action: action) {
                    HStack(spacing: 6) {
                        WebAiMark(size: 13)
                        Text("Catch me up")
                    }
                }
                .buttonStyle(.bordered)
                .fixedSize()
            } else {
                web(s)
            }
        }

        private func web(_ s: WebComputedStyle) -> some View {
            Button(action: action) {
                HStack(spacing: s.gap) {
                    WebAiMark(size: 15)
                    Text("Catch me up").webText(s.text).lineLimit(1)
                }
                .foregroundStyle(s.color.color)
                .padding(s.padding.edgeInsets)
                .frame(height: s.height)
                .webBox(style)
                #if os(macOS)
                // (No lift on the Mac, MAC-58: nothing moves under the pointer there; the glass hover answers instead.)
                .webHover(radius: s.radius)
                #else
                .offset(y: hovered ? -1 : 0)
                #endif
                .contentShape(Rectangle())
            }
            .buttonStyle(.webPlain)
            .onHover { hovered = $0 }
        }
    }

    // MARK: Today's reviews

    @ViewBuilder private var reviews: some View {
        if let row = home.rows.first(where: { $0.id == .reviews }) {
            let n = row.count ?? 0
            HStack(spacing: 16) {
                WebIconView(.layers, size: 17, strokeWidth: 1.9)
                    .frame(width: 32, height: 32)
                    .foregroundStyle(webVar("color-heading", scheme).color)
                    .background(RoundedRectangle(cornerRadius: FoleviTokens.Radius.chip, style: .circular).fill(webVar("glass-hover", scheme).color))
                VStack(alignment: .leading, spacing: 0) {
                    Text("Today’s reviews").webText(.role(.body, weight: 600)).lineLimit(1).foregroundStyle(webVar("color-heading", scheme).color)
                    Text(HomeModel.reviewsText(waiting: n, later: row.later)).webText(.role(.subheadline)).lineLimit(1).foregroundStyle(webVar("color-ink-muted", scheme).color)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if n > 0 {
                    WebButton("Start review", variant: .primary) { frame.open(.web("/review")) }
                }
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 16)
            // (The Mac's native look: a flat panel fill, as the inspector's.)
            .background(RoundedRectangle(cornerRadius: FoleviTokens.Radius.container, style: .continuous).fill(chrome != nil ? NativeLook.hover.opacity(0.6) : webVar("glass-active", scheme).color))
        }
    }

    // MARK: sections

    private func section<Body: View>(_ title: String, icon: WebIcon, route: FrameRoute, top: CGFloat, count: String?, @ViewBuilder body: () -> Body) -> some View {
        let header = notesStyle("section.header", scheme)
        let t = notesStyle("section.title", scheme)
        let tile = notesStyle("section.icon", scheme)
        let c = notesStyle("section.count", scheme)
        return VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: header.gap) {
                if chrome != nil {
                    // The Mac's native look: a section title (15 pt semibold) after its symbol, the count secondary.
                    HStack(spacing: 8) {
                        WebIconView(icon, size: 15).foregroundStyle(NativeLook.secondary)
                        Text(title).font(NativeLook.sectionTitle).lineLimit(1).foregroundStyle(NativeLook.label)
                        if let count { Text(count).font(NativeLook.body).monospacedDigit().lineLimit(1).foregroundStyle(NativeLook.secondary) }
                    }
                    .accessibilityAddTraits(.isHeader)
                } else {
                    HStack(spacing: t.gap) {
                        WebIconView(icon, size: 17, strokeWidth: 1.9)
                            .frame(width: tile.width, height: tile.height)
                            .foregroundStyle(tile.color.color)
                            .background(RoundedRectangle(cornerRadius: tile.radius, style: .circular).fill(tile.background.color))
                        Text(title).webText(t.text).lineLimit(1).foregroundStyle(t.color.color)
                        if let count {
                            Text(count).webText(c.text).lineLimit(1).foregroundStyle(c.color.color).padding(.leading, c.margin.left)
                        }
                    }
                    .accessibilityAddTraits(.isHeader)
                }
                Spacer(minLength: 0)
                SeeAll(title: title) { frame.open(route, .newTab) }
            }
            .frame(height: chrome != nil ? 32 : header.height)
            .padding(.bottom, chrome != nil ? 12 : header.margin.bottom)
            body()
        }
        .padding(.top, top)
    }

    struct SeeAll: View {
        let title: String
        let action: () -> Void
        @Environment(\.colorScheme) private var scheme
        @Environment(\.nativeChrome) private var chrome

        var body: some View {
            if let chrome {
                // The Mac's native look: a borderless button, secondary, with a hover fill.
                Button(action: action) {
                    HStack(spacing: 4) {
                        Text("See all")
                        WebIconView(.chevronRight, size: 13)
                    }
                    .font(NativeLook.body)
                    .foregroundStyle(NativeLook.secondary)
                }
                .buttonStyle(NativeBorderlessStyle(chrome))
                .accessibilityLabel("See all \(title.lowercased())")
            } else {
                web
            }
        }

        private var web: some View {
            let s = notesStyle("section.seeAll", scheme)
            return Button(action: action) {
                HStack(spacing: s.gap) {
                    Text("See all").webText(s.text).lineLimit(1)
                    WebIconView(.arrowRight, size: 13)
                }
                .foregroundStyle(s.color.color)
                .padding(s.padding.edgeInsets)
                .frame(height: s.height)
                .contentShape(Rectangle())
            }
            .buttonStyle(WebHoverRowStyle(radius: s.radius, hover: WebStyles.vars["color-accent-soft"], press: nil, selected: false))
            .accessibilityLabel("See all \(title.lowercased())")
        }
    }

}

/// One row of note cards scrolling sideways (NoteCarousel), with arrow buttons and fades at the ends while there's
/// more to see that way.
struct WebNoteCarousel: View {
    let label: String
    let rows: [NoteRow]
    let width: CGFloat
    let list: NotesListModel
    let frame: FrameModel
    let recent: Bool
    /// Where the row is scrolled to, kept outside the view's state: written on every scroll frame, it re-ran the
    /// body (every card in the row) each frame. The body needs only whether either end is reached (`ends`).
    @State private var offset = Offset()
    @State private var ends: Ends?
    @State private var contentWidth: CGFloat = 0
    @State private var hovered = false
    @State private var position = ScrollPosition(edge: .leading)
    @Environment(\.colorScheme) private var scheme

    static let cardWidth: CGFloat = MacCards.s(250)
    static let gap: CGFloat = MacCards.g(32)

    /// The row's height: its 8 pt top, one card and its 48 pt of room for the shadow and the hover lift. The web's
    /// measured height (326) is for full-size cards; the Mac's are 25% smaller, and the shorter row centred in the
    /// web's height left a gap above and below it (the owner, 21 November 2026). The iPad still comes to 326.
    static func height(_ ul: WebComputedStyle) -> CGFloat {
        ul.padding.top + (cardWidth / WebNoteCard.aspect).rounded(.up) + ul.padding.bottom
    }

    final class Offset { var x: CGFloat = 0 }
    struct Ends: Equatable { var start: Bool; var end: Bool }

    var body: some View {
        let ul = notesStyle("carousel", scheme)
        let visible = width - ul.margin.left - ul.margin.right
        let rowHeight = Self.height(ul)
        let atStart = ends?.start ?? true
        let atEnd = ends?.end ?? (visible >= contentWidth - 2)
        ZStack(alignment: .topLeading) {
            ScrollView(.horizontal) {
                HStack(alignment: .top, spacing: ul.gap) {
                    ForEach(rows, id: \.id) { row in
                        WebNoteCell(card: list.card(row), drag: NoteDragItem(id: row.id, title: row.title, folderId: row.folder?.id), selected: false, compact: false, unsynced: row.sync != .saved, menu: {
                            noteMenuEntries(row, list: list, frame: frame, recent: recent, canSelect: false, arrange: false)
                        }, open: { frame.open(.note(row.id)) })
                        .frame(width: Self.cardWidth)
                    }
                }
                .padding(ul.padding.edgeInsets)
                .scrollTargetLayout()
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { contentWidth = $0 }
            }
            .scrollIndicators(.never)
            .scrollTargetBehavior(.viewAligned)
            .scrollPosition($position)
            .onScrollGeometryChange(for: CGFloat.self) { $0.contentOffset.x } action: { _, x in offset.x = x }
            .onScrollGeometryChange(for: Ends.self) { g in
                Ends(start: g.contentOffset.x <= 2, end: g.contentOffset.x + g.containerSize.width >= g.contentSize.width - 2)
            } action: { _, e in ends = e }
            // The cards' shadows and the hover lift never stop at the row's edge (the owner, 21 November 2026): the
            // row doesn't clip, and its fade masks reach well above and below it, so they only fade the two ends.
            .scrollClipDisabled()
            .mask {
                HStack(spacing: 0) {
                    LinearGradient(colors: [atStart ? .black : .clear, .black], startPoint: .leading, endPoint: .trailing).frame(width: 64)
                    Color.black
                    LinearGradient(colors: [.black, atEnd ? .black : .clear], startPoint: .leading, endPoint: .trailing).frame(width: 64)
                }
                .padding(.vertical, -60)
            }
            .frame(width: visible, height: rowHeight)
            .padding(.leading, ul.margin.left)
            arrows(visible: visible, atStart: atStart, atEnd: atEnd, height: rowHeight)
        }
        .frame(width: width, height: rowHeight + ul.margin.bottom, alignment: .topLeading)
        .onHover { hovered = $0 }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(label)
    }

    private func arrows(visible: CGFloat, atStart: Bool, atEnd: Bool, height: CGFloat) -> some View {
        let style = WebStyles.named("notes.carousel.arrow")
        let s = style.resolve(scheme)
        let y = (height + notesStyle("carousel", scheme).margin.bottom) / 2 - 10
        return ZStack {
            if !atStart {
                arrow(.chevronLeft, style: style, size: s.width, label: "Scroll \(label.lowercased()) back") { scroll(-1, visible: visible) }
                    .position(x: s.width / 2, y: y)
            }
            if !atEnd {
                arrow(.chevronRight, style: style, size: s.width, label: "Scroll \(label.lowercased()) forward") { scroll(1, visible: visible) }
                    .position(x: width - s.width / 2, y: y)
            }
        }
        .frame(width: width, height: height)
        .opacity(hovered ? 1 : 0)
        // (Hidden, they'd still take a tap at the row's ends: on the iPad the finger scrolls the row instead.)
        .allowsHitTesting(hovered)
    }

    private func arrow(_ icon: WebIcon, style: WebStylePair, size: CGFloat, label: String, action: @escaping () -> Void) -> some View {
        var pair = style
        pair = WebStylePair(light: Self.visible(style.light), dark: Self.visible(style.dark))
        return Button(action: action) {
            WebIconView(icon, size: 18)
                .foregroundStyle(pair.resolve(scheme).color.color)
                .frame(width: size, height: size)
                .webBox(pair)
                .listHoverTint(radius: pair.resolve(scheme).radius)
                .contentShape(Rectangle())
        }
        .buttonStyle(.webPlain)
        .accessibilityLabel(label)
    }

    static func visible(_ s: WebComputedStyle) -> WebComputedStyle {
        var c = s
        c.opacity = 1
        return c
    }

    private func scroll(_ dir: CGFloat, visible: CGFloat) {
        let step = max(Self.cardWidth + Self.gap, visible - Self.cardWidth / 2)
        let target = max(0, min(contentWidth - visible, offset.x + dir * step))
        withAnimation(.easeInOut(duration: 0.35)) { position.scrollTo(x: target) }
    }
}

// MARK: the note lists

enum WebNotesLayout: String, Hashable { case grid, compact, list }

struct WebNoteBrowser: View {
    let frame: FrameModel
    @Bindable var model: NotesListModel
    let builtIns: [BuiltInTemplate]
    @AppStorage private var layoutRaw: String
    @Environment(\.colorScheme) private var scheme
    @Environment(\.screenNavigator) private var navigator
    @Environment(\.screenFeedback) private var feedback
    @FocusState private var focused: Bool
    @State private var cards = SelectionFrames()
    /// The content column's width inside the scroll view (the toolbar spans it).
    @State private var columnWidth: CGFloat = 0
    /// The Mac's native look (NativeChrome).
    @Environment(\.nativeChrome) private var chrome
    /// The List layout's row under the pointer (its separators hide beside it).
    /// The card's glass controls take this page's controls (the Mac's native look): no header row here.
    @Environment(\.cardSlot) private var slot

    init(frame: FrameModel, model: NotesListModel) {
        self.frame = frame
        self.model = model
        self.builtIns = model.builtIns?.value?.templates ?? []
        let view = model.kind.view
        _layoutRaw = AppStorage(wrappedValue: (view == .trash || view == .archive) ? WebNotesLayout.list.rawValue : WebNotesLayout.grid.rawValue, "folevi.web.layout.\(view.rawValue)")
    }

    /// Grid or List: the Compact cards view is gone (the owner, 28 November 2026, as the web); a saved "compact" shows the grid.
    private var layout: WebNotesLayout { WebNotesLayout(rawValue: layoutRaw).map { $0 == .compact ? .grid : $0 } ?? .grid }

    /// "Filter notes" shows wherever there are notes to narrow, and stays while it has words so they can be cleared.
    private var showsFilter: Bool { model.total > 0 || model.isFiltering }

    /// "Filter notes" in a title row (the web's FilterField: its width follows the window's, up to 300).
    @ViewBuilder private var rowFilter: some View {
        if showsFilter {
            WebIndexSearch(placeholder: "Filter notes", text: $model.filter, width: min(300, max(160, columnWidth * 0.26)), height: WebListPageHeaderMetrics.controlHeight)
        }
    }

    /// The Mac's page runs to the window's own width (its cards add columns), so its bar and its cards share their
    /// edges; the web's column stays 1180.
    private var pageWidth: CGFloat { slot != nil ? MacLook.contentMaxWidth : 1180 }

    var body: some View {
        let content = notesStyle("browser.content", scheme)
        GeometryReader { geo in
            // The column's own width as the scroll view lays it out (a window's scroller can take some of the
            // window's): the grid fills exactly the title row's and toolbar's width, edge to edge.
            // (With the page's controls in the card's glass controls there's no header row to measure: the column is
            // the scroll view's own width, which a wide grid can't feed back into.)
            // Never wider than the page's space now: the cards hold the title row at least as wide as they are, so a
            // page made narrower (the iPad turned upright, its sidebar shown) would keep its old width for good.
            let room = max(0, min(pageWidth, geo.size.width) - content.padding.left - content.padding.right)
            let inner = columnWidth > 0 && slot == nil ? min(columnWidth, room) : room
            ZStack(alignment: .bottom) {
                QuietScrollView(.vertical) {
                    VStack(alignment: .leading, spacing: 0) {
                        // A folder's page: one compact title row with Sort and the view switch, no toolbar under it.
                        Group {
                            if slot != nil {
                                // Every control of the page is in the card's bar, on one line with its title
                                // (this row only keeps the column's measure).
                                Color.clear.frame(maxWidth: .infinity).frame(height: MacLook.contentTop)
                            } else if model.kind.view == .folder { folderHeader } else { toolbar }
                        }
                        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { columnWidth = $0 }
                        // While filtering, only the notes that match: a folder's folders step aside.
                        if !model.subfolders.isEmpty && !model.isFiltering { subfolders }
                        if model.kind.view == .templates, !builtIns.isEmpty { builtInTemplates(width: inner) }
                        if model.isLoading {
                            // Placeholders while the first page comes (MAC-47), not a blank gap.
                            ListSkeleton(shape: layout == .list ? .rows : .cards(width: inner))
                        } else if model.total == 0 || (model.isFiltering && model.slots.isEmpty) {
                            empty
                        } else {
                            // A folder with folders and notes names both sections (the owner, 28 November 2026).
                            if !model.subfolders.isEmpty && !model.isFiltering {
                                caps("Notes").accessibilityAddTraits(.isHeader)
                            }
                            // Grid, Compact cards and List trade places with a short crossfade.
                            Group {
                                switch layout {
                                case .list: listLayout
                                case .grid, .compact: gridLayout(width: inner)
                                }
                            }
                            .id(layout)
                            .transition(.opacity)
                            .animation(WebMotion.change(WebMotion.viewSwitch), value: layout)
                        }
                    }
                    .padding(content.padding.edgeInsets)
                    .frame(maxWidth: pageWidth, alignment: .topLeading)
                    .frame(maxWidth: .infinity, minHeight: geo.size.height, alignment: .top)
                    // A click on empty space clears the selection, a drag there picks the cards it touches.
                    .selectionSurface(cards, enabled: model.selectable, shown: { model.selectableOrder }, picked: { model.selection }, pick: { model.selection = $0 })
                }
                NativeGlassContainer(spacing: 0) {
                    if !model.selection.isEmpty {
                        WebSelectionBar(count: model.selection.count, total: model.selectableOrder.count, actions: model.bulkActions(tabs: true, tags: true), label: selectionLabel, run: runBulk, selectAll: { model.selectAll() }, clear: { model.selection.removeAll() })
                            .glassArrival()
                    }
                }
                .padding(.bottom, 20)
            }
        }
        .background(tint)
        .focusable()
        .focusEffectDisabled()
        .focused($focused)
        .onKeyPress(.escape) {
            guard !model.selection.isEmpty else { return .ignored }
            model.selection.removeAll()
            return .handled
        }
        .onKeyPress(characters: ["a"], phases: .down) { press in
            guard press.modifiers.contains(.command), model.selectable else { return .ignored }
            model.selectAll()
            return .handled
        }
        .animation(.easeOut(duration: 0.16), value: model.selection.isEmpty)
        .notesListSheets(model)
        .onAppear {
            model.setVisible(true)
            focused = true
        }
        .onDisappear { model.setVisible(false) }
        .accessibilityIdentifier("screen.list.\(model.kind.view.rawValue)")
        .cardItems(key: cardKey) { cardItems }
    }

    // MARK: the card's glass controls (CardItems.swift)

    /// Everything the card's controls show for this page.
    private var cardKey: String {
        [layoutRaw, "\(showsFilter)", model.filter, "\(model.sort)", "\(model.total)", "\(model.isLoading)", "\(model.isFiltering ? model.slots.count : -1)", model.title,
         model.ancestors.map(\.id).joined(separator: "/"), "\(frame.session.value?.capabilities.sharing ?? false)",
         "\(model.screenActions.contains(.generateTemplate))", "\(builtIns.count)", "\(model.menuFolder(model.kind.folderId ?? "") != nil)"].joined(separator: "|")
    }

    /// The count after the title, Sort, the layout switch, a folder's way up and Share, New template, and the rest
    /// (a folder's options, Empty Trash, Generate with Foli AI) in "…".
    private var cardItems: CardItems {
        let n = model.isFiltering ? model.slots.count : model.total
        var items = CardItems()
        if !model.isLoading {
            items.subtitle = model.kind.view == .templates ? NotesListModel.templatesCountText(builtIn: builtIns.count, custom: n) : n.formatted()
        }
        // The filter, Sort, then the view switch, as the web's page has them.
        let model = self.model
        if showsFilter {
            items.trailing.append(.filter(model.kind.view == .templates ? "Filter templates" : "Filter notes", text: Binding(get: { model.filter }, set: { model.filter = $0 })))
        }
        items.trailing.append(.sort(model.sortOptions.map { ($0.0, $0.1) }, value: model.sort) { model.sort = $0 })
        let layouts: [(WebNotesLayout, WebIcon, String)] = [(.grid, .layoutGrid, "Grid"), (.list, .list, "List")]
        items.trailing.append(.segmented("layout", "View as", layouts.map { CardOption(id: $0.0.rawValue, title: $0.2, symbol: WebSegmented<WebNotesLayout>.symbol($0.1)) }, selected: layout.rawValue) { id in
            layoutRaw = id
        })
        let frame = self.frame
        let id = model.kind.folderId ?? ""
        if model.kind.view == .folder {
            if !model.ancestors.isEmpty {
                let path = model.ancestors.map { a in WebPageStep(id: a.id, label: a.name, color: a.color) { frame.open(.folder(a.id)) } }
                let title = model.title, color = model.folder?.color
                items.trailing.append(.pullDown("path", "Enclosing folders", symbol: "folder", help: "Enclosing folders") {
                    WebPathMenuButton.entries(title: title, color: color, path: path) { frame.open(.web("/folders")) }
                })
            }
            if frame.session.value?.capabilities.sharing ?? false {
                let name = model.title
                items.trailing.append(.button("share", "Share", symbol: "square.and.arrow.up", help: "Share this folder") { _ in FrameDialogs.folderShare(frame, folderId: id, name: name) })
            }
        }
        if model.kind.view == .templates {
            items.trailing.append(.button("newTemplate", "New template", symbol: "doc.badge.plus", help: "New template") { _ in
                Task { if let id = await model.actions.createTemplate() { frame.open(.note(id)) } }
            })
        }
        let navigator = self.navigator, feedback = self.feedback
        var more: [WebMenuEntry] = []
        if model.kind.view == .templates, model.screenActions.contains(.generateTemplate) {
            more.append(WebMenuEntry(.item("Generate with Foli AI…", icon: .sparkles, id: "generate")) { model.startGenerating() })
        }
        if model.isTrash && model.total > 0 {
            more.append(WebMenuEntry(.item("Empty Trash…", icon: .trash, danger: true, id: "emptyTrash")) { model.confirmation = .emptyTrash(model.total) })
        }
        if model.kind.view == .folder, model.menuFolder(id) != nil {
            items.trailing.append(.more("Folder options for \(model.title)") {
                guard let f = model.menuFolder(id) else { return [] }
                return folderMenuEntries(f, context: model.folderContext, actions: model.actions, dialogs: model.dialogs, navigator: navigator, feedback: feedback, frame: frame)
            })
        } else if !more.isEmpty {
            items.trailing.append(.more { more })
        }
        return items
    }

    // MARK: multi-select (ListSelection)

    private var selectionLabel: String {
        let folders = model.selectedFolderIds.count
        return folders == 0 ? "Selected notes" : folders == model.selection.count ? "Selected folders" : "Selected items"
    }

    /// A selection action from the bar or the right-click menu. Tabs, Move and colour are the window's (its tab strip
    /// and dialogs); the rest the list's.
    private func runBulk(_ a: BulkAction) {
        let folders = model.selectedFolderIds
        let notes = model.selectedIds
        switch a {
        case .openTabs:
            for id in folders { frame.openInBackground(.folder(id), title: model.subfolders.first { $0.id == id }?.name) }
            for id in notes { frame.openInBackground(.note(id), title: model.loadedRows.first { $0.id == id }?.title) }
            let n = folders.count + notes.count
            frame.toast(n == 1 ? "Opened in a new tab" : "Opened \(n.formatted()) new tabs", tone: .success)
        case .move:
            let rows = model.loadedRows.filter { notes.contains($0.id) }
            let shared: String?? = folders.isEmpty && !rows.isEmpty && rows.allSatisfy({ $0.folder?.id == rows[0].folder?.id }) ? .some(rows[0].folder?.id) : nil
            FrameDialogs.moveItems(frame, notes: notes, folders: folders, title: rows.first?.title, currentFolderId: shared) { target in
                Task { await model.moveItems(notes: notes, folders: folders, to: FoleviScreens.FolderTarget(id: target.id, name: target.name)) }
            }
        case .color:
            let nodes = (model.tree.value?.folders ?? []).filter { folders.contains($0.id) }
            FrameDialogs.folderColors(frame, nodes)
        case .deleteFolders:
            let named = folders.map { id in (id: id, name: model.subfolders.first { $0.id == id }?.name ?? "Folder") }
            FrameDialogs.deleteFolders(frame, named) { model.selection.removeAll() }
        default:
            Task { await model.runBulk(a) }
        }
    }

    /// The right-click menu of an item: the selection's when it's one of several selected, else its own.
    private func menu(for id: String, own: @escaping @MainActor () -> [WebMenuEntry]) -> @MainActor () -> [WebMenuEntry] {
        {
            guard model.selection.contains(id), model.selection.count > 1 else { return own() }
            return selectionMenuEntries(model.bulkActions(tabs: true, tags: true), run: runBulk, clear: { model.selection.removeAll() })
        }
    }

    /// A folder's page takes a faint wash of its colour (`.ui-view-tint`).
    @ViewBuilder private var tint: some View {
        // (Not in the Mac's native look: the page is the card's own fill; the folder's colour is its glyph's.)
        if chrome == nil, model.kind.view == .folder, let f = model.folder {
            FolderColor.resolve(f.color).color.opacity(scheme == .dark ? 0.16 : 0.1).color
        }
    }

    // MARK: toolbar

    private var countText: String {
        let n = model.isFiltering ? model.slots.count : model.total
        return "\(n) \(n == 1 ? "note" : "notes")"
    }

    private var statusText: String {
        let n = model.isFiltering ? model.slots.count : model.total
        // Templates: the built-in gallery and your own apart (QA F08: not "0 templates" over 26 built-in ones).
        let count = model.kind.view == .templates ? NotesListModel.templatesCountText(builtIn: builtIns.count, custom: n) : countText
        return "\(count)\(model.canArrange ? " · drag to arrange" : "")"
    }

    // MARK: a folder's title row (components/views/ListPageHeader.tsx)

    /// One compact row (the owner, 6 November 2026, "A. One compact row"): the folder's glyph, the way up when it's
    /// nested, its name and count, then Sort, the view switch, Share and its "…" menu. No New note of its own: the
    /// top bar's makes the note in the open folder (FrameModel.newNote).
    private var folderHeader: some View {
        let id = model.kind.folderId ?? ""
        let path = model.ancestors.map { a in WebPageStep(id: a.id, label: a.name, color: a.color) { frame.open(.folder(a.id)) } }
        return WebListPageHeader(title: model.title, mark: .some(model.folder?.color), count: model.isLoading ? "" : countText) {
            rowFilter
            WebRowTray {
                if !path.isEmpty {
                    WebPathMenuButton(title: model.title, color: model.folder?.color, path: path) { frame.open(.web("/folders")) }
                    WebRowTrayDivider()
                }
                // Nothing to sort in an empty list (the owner, 28 November 2026).
                if hasNotes {
                    WebRowSort(options: model.sortOptions.map { ($0.0, $0.1) }, value: $model.sort)
                    WebRowTrayDivider()
                }
                WebSegmented(options: [(WebNotesLayout.grid, WebIcon.layoutGrid, "Grid"), (.list, .list, "List")], value: Binding(get: { layout }, set: { layoutRaw = $0.rawValue }), prefix: "toolbar", height: WebListPageHeaderMetrics.trayItemHeight)
                WebRowTrayDivider()
                if frame.session.value?.capabilities.sharing ?? false {
                    WebRowIconButton(icon: .share2, label: "Share") { FrameDialogs.folderShare(frame, folderId: id, name: model.title) }
                }
                if let f = model.menuFolder(id) {
                    WebPageMenuButton(label: "Folder options for \(model.title)") {
                        folderMenuEntries(f, context: model.folderContext, actions: model.actions, dialogs: model.dialogs, navigator: navigator, feedback: feedback, frame: frame)
                    }
                }
            }
        }
    }

    /// The Mac's native look: every list's page title row (as a folder's), its count and controls on one line.
    @ViewBuilder private var toolbar: some View {
        if chrome != nil {
            WebListPageHeader(title: model.title, count: model.isLoading ? "" : statusText) {
                rowFilter
                if hasNotes { WebRowSort(options: model.sortOptions.map { ($0.0, $0.1) }, value: $model.sort) }
                WebSegmented(options: [(WebNotesLayout.grid, WebIcon.layoutGrid, "Grid"), (.list, .list, "List")], value: Binding(get: { layout }, set: { layoutRaw = $0.rawValue }), prefix: "toolbar")
                toolbarActions
            }
        } else {
            webToolbar
        }
    }

    @ViewBuilder private var toolbarActions: some View {
        if model.isTrash && model.total > 0 {
            WebButton("Empty Trash", variant: .secondary) { model.confirmation = .emptyTrash(model.total) }
        }
        if model.kind.view == .templates {
            if model.screenActions.contains(.generateTemplate) {
                Button { model.startGenerating() } label: {
                    HStack(spacing: 6) {
                        WebAiMark(size: 13)
                        Text("Generate with Foli AI")
                    }
                }
                .buttonStyle(.bordered)
                .fixedSize()
            }
            WebButton("New template", icon: .plus, variant: .primary) {
                Task { if let id = await model.actions.createTemplate() { frame.open(.note(id)) } }
            }
        }
    }

    private var webToolbar: some View {
        let bar = notesStyle("toolbar", scheme)
        let status = notesStyle("toolbar.status", scheme)
        return HStack(spacing: bar.gap) {
            Text(model.isLoading ? "" : statusText).webText(status.text).lineLimit(1).foregroundStyle(status.color.color)
                .frame(maxWidth: .infinity, alignment: .leading)
            if showsFilter {
                WebIndexSearch(placeholder: "Filter notes", text: $model.filter, width: 260)
            }
            if hasNotes { WebSortSelect(options: model.sortOptions.map { ($0.0, $0.1) }, value: $model.sort) }
            WebSegmented(options: [(WebNotesLayout.grid, WebIcon.layoutGrid, "Grid"), (.list, .list, "List")], value: Binding(get: { layout }, set: { layoutRaw = $0.rawValue }), prefix: "toolbar")
            if model.isTrash && model.total > 0 {
                WebButton("Empty Trash", variant: .quiet) { model.confirmation = .emptyTrash(model.total) }
            }
            if model.kind.view == .templates {
                if model.screenActions.contains(.generateTemplate) {
                    Button { model.startGenerating() } label: {
                        HStack(spacing: WebStyles.named("button.secondary.md").resolve(scheme).gap) {
                            WebAiMark(size: 14)
                            Text("Generate with Foli AI").webText(WebStyles.named("button.secondary.md").resolve(scheme).text).lineLimit(1).fixedSize()
                        }
                        .webElement(WebStyles.named("button.secondary.md"))
                    }
                    .buttonStyle(.webHover(radius: WebStyles.named("button.secondary.md").resolve(scheme).radius))
                }
                WebButton("New template", icon: .plus, variant: .primary) {
                    Task { if let id = await model.actions.createTemplate() { frame.open(.note(id)) } }
                }
            }
        }
        .frame(height: bar.height)
        .padding(.bottom, bar.margin.bottom)
    }

    /// The list has notes (or is still loading them): Sort is shown only then.
    private var hasNotes: Bool { model.isLoading || model.total > 0 }

    // MARK: subfolders (a folder's page)

    private var subfolders: some View {
        let grid = notesStyle("folderpage.subfolders", scheme)
        // A section of its own, under a small heading as Built-in templates has.
        return VStack(alignment: .leading, spacing: 0) {
            caps("Folders").accessibilityAddTraits(.isHeader)
            LazyVGrid(columns: [GridItem(.adaptive(minimum: MacCards.s(190), maximum: MacCards.s(190)), spacing: MacCards.g(grid.gap), alignment: .top)], alignment: .leading, spacing: MacCards.g(32)) {
                ForEach(model.subfolders, id: \.id) { card in
                    WebFolderCell(card: card, labelScale: 234.0 / 152.0, menu: menu(for: card.id) {
                        guard let f = model.menuFolder(card.id) else { return [] }
                        return folderMenuEntries(f, context: model.folderContext, actions: model.actions, dialogs: model.dialogs, navigator: navigator, feedback: feedback, frame: frame)
                    }, open: { frame.open(.folder(card.id), title: card.name) }, drop: { items in Task { await model.dropNotes(items, into: card.id) } },
                       dropFolder: { item in Task { await model.dropFolder(item, on: card.id, zone: .inside) } }, parentId: model.folder?.id,
                       selected: model.selection.contains(card.id),
                       select: model.selectable ? { range in model.select(card.id, range: range) } : nil,
                       selectionDrag: model.selectionDragItem(forFolder: card.id))
                    .onMiddleClick { frame.openInBackground(.folder(card.id), title: card.name) }
                    .selectionCard(card.id, in: cards)
                    .frame(width: MacCards.s(190))
                }
            }
        }
        .padding(.bottom, grid.margin.bottom)
    }

    // MARK: built-in templates

    private func builtInTemplates(width: CGFloat) -> some View {
        // Tailwind's sm/lg breakpoints are the window's width: the content card plus the sidebar and gutters.
        let viewport = width + 64 + 272
        let cols = slot != nil ? max(1, Int((width + 12) / (260 + 12))) : viewport >= 1024 ? 3 : viewport >= 640 ? 2 : 1
        var card = WebStyles.named("card")
        card = WebStylePair(light: Self.radius(card.light, 10), dark: Self.radius(card.dark, 10))
        return VStack(alignment: .leading, spacing: 0) {
            caps("Built-in templates")
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 12, alignment: .top), count: cols), spacing: 12) {
                ForEach(builtIns, id: \.key) { t in
                    Button {
                        Task { if let id = await model.actions.create(folderId: nil, templateId: t.key, title: t.name) { frame.open(.note(id)) } }
                    } label: {
                        HStack(alignment: .top, spacing: 12) {
                            WebTemplateTile(name: t.icon)
                            VStack(alignment: .leading, spacing: 0) {
                                Text(t.name).webText(WebTextStyle(size: 16, leading: 24.8, weight: 500)).lineLimit(1).foregroundStyle(webVar("color-ink", scheme).color)
                                Text(t.description).webText(.role(.subheadline)).foregroundStyle(webVar("color-ink-muted", scheme).color)
                                    .fixedSize(horizontal: false, vertical: true)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .padding(16)
                        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                        .webBox(card)
                        // (The native look drops the web card's soft lift; without an edge the tiles floated on
                        // the page with nothing to hold them.)
                        .overlay { if chrome != nil { RoundedRectangle(cornerRadius: 10, style: .continuous).strokeBorder(MacLook.Colors.separator, lineWidth: 1) } }
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.webHover(radius: 10))
                    .accessibilityLabel("New page from \(t.name)")
                }
            }
            caps("Your templates").padding(.top, 32)
        }
        .padding(.bottom, 40)
    }

    static func radius(_ s: WebComputedStyle, _ r: CGFloat) -> WebComputedStyle {
        var c = s
        c.radius = r
        return c
    }

    @ViewBuilder private func caps(_ t: String) -> some View {
        if chrome != nil {
            NativeHeading(t).padding(.bottom, 8)
        } else {
            webCaps(t)
        }
    }

    private func webCaps(_ t: String) -> some View {
        Text(t.uppercased())
            .webText(WebTextStyle.role(.footnote, weight: 600).tracking(em: 0.06))
            .lineLimit(1)
            .foregroundStyle(webVar("color-ink-faint", scheme).color)
            .padding(.bottom, 12)
    }

    // MARK: empty

    private var empty: some View {
        let e = model.empty
        let icon: WebIcon = switch model.kind.view {
        case .all: .files
        case .starred: .bookmark
        case .archive: .archive
        case .trash: .trash
        case .templates: .layoutTemplate
        case .unsorted: .inbox
        case .folder: .folderOpen
        case .tag: .hash
        }
        return Group {
            if model.isFiltering {
                WebEmptyState(icon: .search, title: model.filterEmptyTitle, message: nil)
            } else {
                WebEmptyState(icon: icon, title: e.title, message: e.message) {
                    if model.emptyOffersNewNote {
                        WebButton("New document", icon: .plus, variant: .primary) {
                            Task { if let id = await model.actions.create(folderId: model.kind.folderId) { frame.open(.note(id)) } }
                        }
                    }
                }
            }
        }
    }

    // MARK: grid

    private func gridLayout(width: CGFloat) -> some View {
        let gap = MacCards.g(32)
        let compact = layout == .compact
        let viewport = width + 64 + 272
        // (Compact: the web's 2/3/4/5 columns, or 3/4/5/7 where cards are 25% smaller.)
        let compactCols = MacCards.scale < 1 ? (viewport >= 1280 ? 7 : viewport >= 1024 ? 5 : viewport >= 640 ? 4 : 3) : (viewport >= 1280 ? 5 : viewport >= 1024 ? 4 : viewport >= 640 ? 3 : 2)
        let cols: Int = compact ? compactCols : max(1, Int((width + gap) / (MacCards.s(230) + gap)))
        let colW = (width - gap * CGFloat(cols - 1)) / CGFloat(cols)
        // (Each cell is its note's, by id: a window moving or a note arriving no longer gives every cell after it new
        // content in the same place. Performance, 2026-11-28.)
        return LazyVGrid(columns: Array(repeating: GridItem(.fixed(colW), spacing: gap, alignment: .top), count: cols), alignment: .leading, spacing: MacCards.g(40)) {
            ForEach(model.drawnSlots) { slot in
                Group {
                    if let row = slot.row {
                        cell(row, compact: compact)
                    } else {
                        RoundedRectangle(cornerRadius: FoleviTokens.Radius.control, style: .circular).fill(webVar("color-surface", scheme).color)
                            .aspectRatio(compact ? nil : WebNoteCard.aspect, contentMode: .fit)
                            .frame(height: compact ? 112 : nil)
                    }
                }
                .frame(width: colW)
                .selectionCard(slot.id, in: cards)
                .onAppear { model.slotAppeared(slot.index) }
                .onDisappear { model.slotDisappeared(slot.index) }
            }
        }
    }

    private func cell(_ row: NoteRow, compact: Bool) -> some View {
        // (The selection is read in the cell's own view, so picking a note draws that cell again, not the grid.)
        NoteSelectionReader(model: model, row: row) { selected, drag in
        WebNoteCell(
            card: model.card(row),
            drag: drag,
            selected: selected,
            compact: compact,
            unsynced: row.sync != .saved,
            menu: menu(for: row.id) { noteMenuEntries(row, list: model, frame: frame) },
            open: {
                // A plain click opens, with or without a selection (as on the web); ⌘/⇧-click select.
                frame.open(.note(row.id))
            },
            select: model.selectable ? { range in model.select(row.id, range: range) } : nil,
            useTemplate: row.kind == "template" && !model.isTrash ? {
                Task { if let id = await model.actions.create(folderId: nil, templateId: row.id, title: row.title) { frame.open(.note(id)) } }
            } : nil
        )
        }
    }

    // MARK: list

    @ViewBuilder private var listLayout: some View {
        if chrome != nil { nativeListLayout } else { webListLayout }
    }

    /// The Mac's native look: rows straight on the page with rounded highlights and no line between them.
    private var nativeListLayout: some View {
        // (No line between rows, so the page no longer needs to know which row the pointer is on: it kept that to
        // hide the lines beside it, and every row the list had built was made again each time the pointer crossed
        // into another.)
        return LazyVStack(spacing: 0) {
            ForEach(model.drawnSlots.positioned) { positioned in
                let slot = positioned.slot
                VStack(spacing: 0) {
                    if positioned.at > 0 { NativeRowGap() }
                    if let row = slot.row {
                        WebNoteListRow(row: row, model: model, frame: frame, menu: menu(for: row.id) { noteMenuEntries(row, list: model, frame: frame) })
                    } else {
                        Color.clear.frame(height: notesStyle("list.row", scheme).height)
                    }
                }
                .selectionCard(slot.id, in: cards)
                .onAppear { model.slotAppeared(slot.index) }
                .onDisappear { model.slotDisappeared(slot.index) }
            }
        }
    }

    private var webListLayout: some View {
        let list = WebStyles.named("notes.list")
        return LazyVStack(spacing: 0) {
            ForEach(model.drawnSlots.positioned) { positioned in
                let slot = positioned.slot
                VStack(spacing: 0) {
                    if positioned.at > 0 { Rectangle().fill(webVar("color-line", scheme).color).frame(height: 1) }
                    if let row = slot.row {
                        WebNoteListRow(row: row, model: model, frame: frame, menu: menu(for: row.id) { noteMenuEntries(row, list: model, frame: frame) })
                    } else {
                        Color.clear.frame(height: notesStyle("list.row", scheme).height)
                    }
                }
                .selectionCard(slot.id, in: cards)
                .onAppear { model.slotAppeared(slot.index) }
                .onDisappear { model.slotDisappeared(slot.index) }
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: list.resolve(scheme).radius, style: .circular))
        .webBox(list)
    }
}

/// One row of the List layout: drag handle, icon (or the selection check), title, folder badge, tags, time, menu.
struct WebNoteListRow: View {
    let row: NoteRow
    let model: NotesListModel
    let frame: FrameModel
    /// Its right-click menu (the selection's when it's one of several selected).
    let menu: @MainActor () -> [WebMenuEntry]
    /// Tells the list the pointer came or went (the native look hides the separators beside a hovered row).
    var onHover: ((Bool) -> Void)? = nil
    @State private var hovered = false
    @Environment(\.colorScheme) private var scheme
    @Environment(\.nativeChrome) private var chrome

    var body: some View {
        let r = notesStyle("list.row", scheme)
        let icon = notesStyle("list.icon", scheme)
        let title = notesStyle("list.title", scheme)
        let tags = notesStyle("list.tags", scheme)
        let time = notesStyle("list.time", scheme)
        let handle = notesStyle("list.handle", scheme)
        let on = model.selection.contains(row.id)
        HStack(spacing: r.gap) {
            // (The native look has no grip: the whole row drags, as in Finder.)
            if chrome == nil {
                Text("⋮⋮").webText(handle.text).lineLimit(1).foregroundStyle(handle.color.color).opacity(hovered ? 1 : 0)
                    .accessibilityHidden(true)
            }
            if on {
                WebIconView(.check, size: 11, strokeWidth: 3)
                    .foregroundStyle(webVar("color-canvas", scheme).color)
                    .frame(width: 16, height: 16)
                    .background(RoundedRectangle(cornerRadius: FoleviTokens.Radius.tiny, style: .circular).fill(webVar("color-heading", scheme).color))
            } else {
                WebIconView(.fileText, size: 16).foregroundStyle(icon.color.color)
            }
            // Apple Notes-style (the web's list rows, the owner, 28 November 2026): the serif title over the note's
            // first words on the left; the time over its folder and tags on the right.
            VStack(alignment: .leading, spacing: 2) {
                // The note's title is the note's own: Folevi's font under the native look too.
                Text(row.title.isEmpty ? "Untitled" : row.title)
                    // (The iPad's scale sets the first words and the time larger: its title a step above them.)
                    .webText(WebTextStyle(family: .display, size: WebStyles.isPad ? 18 : 15, leading: WebStyles.isPad ? 24 : 20, weight: 600))
                    .lineLimit(1)
                    .foregroundStyle(title.color.color)
                    .noteContent()
                let firstWords = row.excerpt.split(separator: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.first { !$0.isEmpty } ?? ""
                Text(firstWords.isEmpty ? "No additional text" : firstWords)
                    .webText(.role(.footnote))
                    .lineLimit(1)
                    .foregroundStyle(webVar("color-ink-muted", scheme).color)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if row.sync != .saved {
                HStack(spacing: 4) {
                    Circle().fill(webVar("color-heading", scheme).color).frame(width: 6, height: 6)
                    Text("Waiting to sync").webText(.role(.footnote, weight: 500)).lineLimit(1)
                }
                .foregroundStyle(webVar("color-heading", scheme).color)
            }
            VStack(alignment: .trailing, spacing: 2) {
                Text(CardMapping.timeText(row, inTrash: model.isTrash)).webText(.role(.footnote)).lineLimit(1).foregroundStyle(time.color.color)
                // The tags, then the folder at the row's edge: every row's folder lines up under the time, tags or not.
                HStack(spacing: 6) {
                    if !row.tags.isEmpty {
                        Text(row.tags.map { "#\($0.name)" }.joined(separator: " ")).webText(tags.text).lineLimit(1).foregroundStyle(tags.color.color)
                    }
                    if row.kind != "template" { WebFolderBadge(name: row.folder?.name, colorId: row.folder?.color) }
                }
            }
            .fixedSize()
            if row.kind == "template" && !model.isTrash {
                WebButton("Use", icon: .filePlusCorner, variant: .ghost, size: .sm) {
                    Task { if let id = await model.actions.create(folderId: nil, templateId: row.id, title: row.title) { frame.open(.note(id)) } }
                }
            }
            WebMenuButton(width: 200, entries: { noteMenuEntries(row, list: model, frame: frame) }) {
                WebIconView(.ellipsis, size: 16)
                    .foregroundStyle(webVar("color-ink-muted", scheme).color)
                    .frame(width: 32, height: 32)
                    .contentShape(Rectangle())
            }
            .foleviTooltip(moreActionsLabel(row.title))
            .accessibilityLabel(moreActionsLabel(row.title))
        }
        .padding(chrome != nil ? EdgeInsets(top: 0, leading: 12, bottom: 0, trailing: 4) : r.padding.edgeInsets)
        // Two lines a row.
        .frame(height: max(r.height, 56))
        // Selected and hovered rows show on the list's own surface (MAC-19: glass-active and surface were white on
        // white, #1C1C1E on #1C1C1E): the Mac's selected and hover fills. The native look: a rounded highlight.
        .background {
            if chrome != nil {
                NativeRowHighlight(selected: on, hovered: hovered)
            } else {
                (on ? webVar("mac-selected", scheme).color : hovered ? webVar("mac-hover", scheme).color : .clear)
            }
        }
        .contentShape(Rectangle())
        .onTapGesture {
            let flags = NSEvent.modifierFlags
            if model.selectable, let click = ListSelection.click(command: flags.contains(.command), shift: flags.contains(.shift), option: flags.contains(.option)) { model.select(row.id, range: click == .range) } else { frame.open(.note(row.id)) }
        }
        .onHover { on in
            hovered = on
            onHover?(on)
        }
        .draggable(model.dragItem(for: row))
        .webContextMenu(menu)
        // Each row is a group named for its note and when it changed, so notes of the same title (and their menu
        // buttons) can be told apart (F21). Its own action opens the note.
        .accessibilityElement(children: .contain)
        .accessibilityLabel("\(row.title.isEmpty ? "Untitled" : row.title), \(CardMapping.timeText(row, inTrash: model.isTrash))")
        .accessibilityAddTraits(on ? .isSelected : [])
        .accessibilityAction(named: "Open") { frame.open(.note(row.id)) }
    }
}

// MARK: Folders and Tags

struct WebFoldersIndex: View {
    let frame: FrameModel
    let home: HomeModel
    let allFolders: ValueStore<FolderCardsValue>
    @State private var query = ""
    /// Manual, Name or Recent (FolderOrder.swift), kept on this device as the web keeps `folevi:folders-sort`.
    @AppStorage("folevi.web.folders-sort") private var sortRaw = FoldersSort.manual.rawValue
    @AppStorage("folevi.web.folders-layout") private var layoutRaw = "grid"
    /// Where the cards open a gap for a folder held between them (a place in the cards on show), and the card whose
    /// drag is under way here (dimmed: the spot it leaves).
    @State private var gap: Int?
    @State private var gapHold = 0
    @State private var cards = SelectionFrames()
    @State private var dragging: String?
    /// Finder-style multi-select of the folders shown (ListSelection).
    @State private var selection = ListSelection()
    @FocusState private var focused: Bool
    @Environment(\.colorScheme) private var scheme
    @Environment(\.screenNavigator) private var navigator
    @Environment(\.screenFeedback) private var feedback
    /// The Mac's native look (NativeChrome).
    @Environment(\.nativeChrome) private var chrome
    /// The card's glass controls take this page's controls (the Mac's native look).
    @Environment(\.cardSlot) private var slot
    @State private var hoveredRow: String?

    private var sort: FoldersSort { FoldersSort(saved: sortRaw) }
    private var searching: Bool { !query.trimmingCharacters(in: .whitespaces).isEmpty }
    /// Cards can be put in order by dragging (not while searching: a folder still goes inside a card).
    private var canReorder: Bool { home.canEdit && !searching }

    /// Every folder's place in its own order (the tree's, as the sidebar shows them).
    private var manualRank: [String: Int] {
        var out: [String: Int] = [:]
        for (i, f) in (home.tree.value?.folders ?? []).enumerated() { out[f.id] = i }
        return out
    }

    private var list: [FolderCard] {
        let all = allFolders.value?.folders ?? []
        let needle = query.trimmingCharacters(in: .whitespaces).lowercased()
        // As Finder shows a folder: the top level only, each nested folder inside its parent's page. A search looks
        // through every level (each match says where it is). A parent that isn't in the list reads as the top level.
        let ids = Set(all.map(\.id))
        let rows = needle.isEmpty ? all.filter { $0.parentId.map { !ids.contains($0) } ?? true } : all.filter { $0.name.lowercased().contains(needle) }
        let rank = manualRank
        let manual = rows.enumerated().sorted { a, b in
            let x = rank[a.element.id] ?? Int.max, y = rank[b.element.id] ?? Int.max
            return x != y ? x < y : a.offset < b.offset
        }.map(\.element)
        return FolderOrder.sorted(manual, by: sort, name: \.name, updatedAt: \.updatedAt)
    }

    /// The cards to draw: each folder, and the gap where a held one will land (nil).
    private func cells(_ shown: [FolderCard]) -> [FolderCard?] {
        var out: [FolderCard?] = shown
        guard let gap, canReorder else { return out }
        // (Right beside the card being dragged, it would land where it is: no gap.)
        if let dragging, let i = shown.firstIndex(where: { $0.id == dragging }), gap == i || gap == i + 1 { return out }
        out.insert(nil, at: min(max(gap, 0), out.count))
        return out
    }

    private var slide: Animation? { FoleviSpring.reorder }

    /// A folder held at place `at` among the cards (nil: it left): the gap opens there; leaving, it closes a moment
    /// later unless the folder is held over another card or the gap by then.
    private func hold(_ at: Int?) {
        gapHold += 1
        if let at {
            if gap != at { withAnimation(slide) { gap = at } }
            return
        }
        let mine = gapHold
        Task { @MainActor in
            try? await Task.sleep(for: .milliseconds(350))
            if gapHold == mine { withAnimation(slide) { gap = nil }; dragging = nil }
        }
    }

    private func reorder(_ f: FolderCard, in shown: [FolderCard]) -> FolderCardReorder? {
        guard canReorder, let i = shown.firstIndex(where: { $0.id == f.id }) else { return nil }
        return FolderCardReorder(
            began: { dragging = f.id },
            hover: { zone in
                switch zone {
                case .before?: hold(i)
                case .after?: hold(i + 1)
                case .inside?: gapHold += 1
                case nil: hold(nil)
                }
            },
            drop: { item, zone in
                guard let to = FolderOrder.gap(shown.map(\.id), moving: item.id, at: f.id, zone: zone) else { return finishDrag() }
                commit(item, gap: to, shown: shown)
            }
        )
    }

    /// The gap's own drop: `at` is its place among the cards on show, counted with the dragged one.
    private func dropInGap(_ item: FolderDragItem, shown: [FolderCard]) {
        guard let at = gap else { return finishDrag() }
        let from = shown.firstIndex { $0.id == item.id }
        commit(item, gap: from.map { $0 < at ? at - 1 : at } ?? at, shown: shown)
    }

    private func commit(_ item: FolderDragItem, gap to: Int, shown: [FolderCard]) {
        let ids = shown.map(\.id)
        let rank = manualRank
        let manual = ids.enumerated().sorted { a, b in
            let x = rank[a.element] ?? Int.max, y = rank[b.element] ?? Int.max
            return x != y ? x < y : a.offset < b.offset
        }.map(\.element)
        let current = sort
        finishDrag()
        Task { await FolderOrder.drop(item.id, name: item.name, gap: to, shown: ids, manual: manual, links: home.folderLinks, sort: current, setSort: { sortRaw = $0.rawValue }, actions: home.actions) }
    }

    // MARK: multi-select

    /// The selected folders still shown, in order.
    private func picked(_ shown: [FolderCard]) -> [FolderCard] { shown.filter { selection.contains($0.id) } }

    private func actions(_ shown: [FolderCard]) -> [BulkAction] {
        ListSelection.actions(picked(shown).map { _ in SelectedItem.folder }, canEdit: home.canEdit, canCopy: !(home.session.value?.otherSpaces ?? []).isEmpty, tabs: true)
    }

    private func select(_ id: String, range: Bool, shown: [FolderCard]) {
        if range { selection.extend(to: id, in: shown.map(\.id)) } else { selection.toggle(id) }
    }

    private func run(_ a: BulkAction, shown: [FolderCard]) {
        let folders = picked(shown)
        switch a {
        case .openTabs:
            for f in folders { frame.openInBackground(.folder(f.id), title: f.name) }
            frame.toast(folders.count == 1 ? "Opened in a new tab" : "Opened \(folders.count.formatted()) new tabs", tone: .success)
        case .move:
            let ids = folders.map(\.id)
            FrameDialogs.moveItems(frame, notes: [], folders: ids, title: nil, currentFolderId: nil) { target in
                selection.clear()
                Task { await home.moveFolders(ids, to: FoleviScreens.FolderTarget(id: target.id, name: target.name)) }
            }
        case .copy:
            let items = PlaceItems(folders: folders.map { .init(id: $0.id, name: $0.name) }, canMove: home.canEdit)
            FrameDialogs.moveOrCopy(frame, items, spaces: home.session.value?.otherSpaces ?? []) { selection.clear() }
        case .color:
            let ids = Set(folders.map(\.id))
            FrameDialogs.folderColors(frame, (home.tree.value?.folders ?? []).filter { ids.contains($0.id) })
        case .deleteFolders:
            FrameDialogs.deleteFolders(frame, folders.map { (id: $0.id, name: $0.name) }) { selection.clear() }
        default:
            break
        }
    }

    /// The right-click menu of a card or row: the selection's when it's one of several selected, else its own.
    private func menu(_ f: FolderCard, shown: [FolderCard]) -> [WebMenuEntry] {
        guard selection.contains(f.id), selection.count > 1 else { return menu(f) }
        return selectionMenuEntries(actions(shown), run: { run($0, shown: shown) }, clear: { selection.clear() })
    }

    /// Dragging a card of a selection of several carries them all (onto a folder: they go inside it).
    private func selectionDrag(_ f: FolderCard, shown: [FolderCard]) -> NoteDragItem? {
        guard selection.contains(f.id), selection.count > 1 else { return nil }
        return NoteDragItem(notes: [], folders: picked(shown).map { FolderRef(id: $0.id, name: $0.name, parentId: $0.parentId) })
    }

    private func finishDrag() {
        gapHold += 1
        withAnimation(slide) {
            gap = nil
            dragging = nil
        }
    }

    var body: some View {
        let content = notesStyle("index.content", scheme)
        let total = allFolders.value?.folders.count ?? 0
        let shown = list
        let searching = !query.trimmingCharacters(in: .whitespaces).isEmpty
        GeometryReader { geo in
        let pageWidth: CGFloat = slot != nil ? MacLook.contentMaxWidth : 1180
        let inner = min(pageWidth, geo.size.width) - 64
        ZStack(alignment: .bottom) {
        QuietScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 0) {
                // One compact title row (the owner, 6 November 2026): Folders and its count, then the search, Sort, the
                // view switch and New folder (the top bar keeps only New note here).
                if slot != nil {
                    // The filter, Sort, the view switch and New folder are in the card's bar.
                    Color.clear.frame(height: MacLook.contentTop)
                } else {
                WebListPageHeader(title: "Folders", count: allFolders.value == nil ? "Loading…" : searching ? "\(shown.count) of \(total) folders" : "\(shown.count) \(shown.count == 1 ? "folder" : "folders")") {
                    // (Its width follows the window's, up to 300: the web's clamp(10rem, 26vw, 300px).)
                    WebIndexSearch(placeholder: "Filter folders", text: $query, width: min(300, max(160, geo.size.width * 0.26)), height: WebListPageHeaderMetrics.controlHeight)
                    WebRowTray {
                        WebRowSort(options: FoldersSort.options, value: Binding(get: { sort }, set: { sortRaw = $0.rawValue }))
                        WebRowTrayDivider()
                        WebSegmented(options: [("grid", WebIcon.layoutGrid, "Grid"), ("list", .rows3, "List")], value: $layoutRaw, prefix: "index", height: WebListPageHeaderMetrics.trayItemHeight)
                    }
                    newFolderButton
                }
                }
                if allFolders.value != nil && shown.isEmpty {
                    WebEmptyState(icon: .folderOpen, title: query.isEmpty ? "No folders yet" : "No folders match “\(query.trimmingCharacters(in: .whitespaces))”", message: query.isEmpty ? "Create one to group related pages." : nil)
                } else if layoutRaw == "list" {
                    folderList(shown)
                        .transition(.opacity)
                } else {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: MacCards.s(210)), spacing: MacCards.g(32), alignment: .top)], alignment: .leading, spacing: MacCards.g(40)) {
                        ForEach(Array(cells(shown).enumerated()), id: \.element?.id) { _, cell in
                            if let f = cell {
                                VStack(alignment: .leading, spacing: 8) {
                                    WebFolderCell(card: CardMapping.folderCard(f, parentName: f.path), menu: { menu(f, shown: shown) }, open: { frame.open(.folder(f.id), title: f.name) }, drop: { items in
                                                      selection.clear()
                                                      Task { await home.dropNotes(items, on: f) }
                                                  },
                                                  dropFolder: { item in
                                                      finishDrag()
                                                      Task { await home.dropFolder(item, on: f, zone: .inside) }
                                                  }, parentId: f.parentId, reorder: reorder(f, in: shown),
                                                  selected: selection.contains(f.id),
                                                  select: { range in select(f.id, range: range, shown: shown) },
                                                  selectionDrag: selectionDrag(f, shown: shown))
                                    .onMiddleClick { frame.openInBackground(.folder(f.id), title: f.name) }
                                    .selectionCard(f.id, in: cards)
                                    // A search finds folders at every level: a nested one says where it is.
                                    if let path = f.path {
                                        Text("in \(path)").webText(.role(.footnote)).lineLimit(1).foregroundStyle(webVar("color-ink-muted", scheme).color)
                                            .accessibilityHidden(true)
                                    }
                                }
                                .opacity(dragging == f.id && gap != nil ? 0.4 : 1)
                            } else {
                                // Where the held folder will land.
                                RoundedRectangle(cornerRadius: FoleviTokens.Radius.panel, style: .circular)
                                    .strokeBorder(webVar("color-line", scheme).color, style: StrokeStyle(lineWidth: 2, dash: [6, 5]))
                                    .aspectRatio(WebFolderCard.aspect, contentMode: .fit)
                                    .contentShape(Rectangle())
                                    .onDrop(of: [.foleviFolderRef], delegate: FolderGapDrop(onHover: { inside in if inside { gapHold += 1 } else { hold(nil) } }, onFolder: { item in dropInGap(item, shown: shown) }))
                                    .accessibilityHidden(true)
                                    .transition(.opacity)
                            }
                        }
                    }
                    .transition(.opacity)
                }
            }
            .padding(content.padding.edgeInsets)
            .frame(maxWidth: slot != nil ? MacLook.contentMaxWidth : 1180, alignment: .topLeading)
            .frame(maxWidth: .infinity, minHeight: geo.size.height, alignment: .top)
            // A click on empty space clears the selection, a drag there picks the folders it touches.
            .selectionSurface(cards, shown: { list.map(\.id) }, picked: { selection.picked }, pick: { selection.picked = $0 })
        }
        NativeGlassContainer(spacing: 0) {
            if !picked(shown).isEmpty {
                WebSelectionBar(count: picked(shown).count, total: shown.count, actions: actions(shown), label: "Selected folders", run: { run($0, shown: shown) }, selectAll: { selection.selectAll(shown.map(\.id)) }, clear: { selection.clear() })
                    .glassArrival()
            }
        }
        .padding(.bottom, 20)
        }
        }
        .animation(.easeOut(duration: 0.16), value: selection.isEmpty)
        .focusable()
        .focusEffectDisabled()
        .focused($focused)
        .onAppear { focused = true }
        .onKeyPress(.escape) {
            guard !selection.isEmpty else { return .ignored }
            selection.clear()
            return .handled
        }
        .onKeyPress(characters: ["a"], phases: .down) { press in
            guard press.modifiers.contains(.command) else { return .ignored }
            selection.selectAll(list.map(\.id))
            return .handled
        }
        .animation(WebMotion.change(WebMotion.viewSwitch), value: layoutRaw)
        .folderDialogs(home.dialogs, actions: home.actions, tree: home.tree.value?.folders ?? [])
        .accessibilityIdentifier("screen.folders")
        .cardItems(key: "\(sortRaw)|\(layoutRaw)|\(home.canEdit)|\(allFolders.value?.folders.count ?? -1)|\(list.count)|\(query)") { cardItems }
    }

    /// The card's glass controls (CardItems.swift): the count, Sort, the view switch and New folder.
    private var cardItems: CardItems {
        var items = CardItems()
        if let total = allFolders.value?.folders.count {
            items.subtitle = query.trimmingCharacters(in: .whitespaces).isEmpty ? list.count.formatted() : "\(list.count) of \(total)"
        }
        if (allFolders.value?.folders.count ?? 0) > 0 { items.trailing.append(.filter("Filter folders", text: $query)) }
        items.trailing.append(.sort(FoldersSort.options, value: sort) { sortRaw = $0.rawValue })
        items.trailing.append(.segmented("layout", "View as", [CardOption(id: "grid", title: "Grid", symbol: "square.grid.2x2"), CardOption(id: "list", title: "List", symbol: "list.bullet")], selected: layoutRaw) { id in
            layoutRaw = id
        })
        if home.canEdit {
            let home = self.home
            items.trailing.append(.button("newFolder", "New folder", symbol: "folder.badge.plus", help: "New folder") { _ in home.dialogs.open(.newFolder(parent: nil)) })
        }
        return items
    }

    /// New folder at the end of the title row, as tall as the row's other controls (it scrolls with the page; the top
    /// bar has none here, only New note).
    @ViewBuilder private var newFolderButton: some View {
        if home.canEdit, let chrome {
            // The Mac's native look: a bordered push button.
            Button { home.dialogs.open(.newFolder(parent: nil)) } label: {
                Label("New folder", systemImage: "folder.badge.plus")
            }
            .buttonStyle(.bordered)
            .tint(chrome.accent)
            .fixedSize()
        } else if home.canEdit {
            let b = WebStyles.named("notes.index.newFolder")
            let bs = b.resolve(scheme)
            Button { home.dialogs.open(.newFolder(parent: nil)) } label: {
                HStack(spacing: bs.gap) {
                    WebIconView(.folderPlus, size: 14)
                    Text("New folder").webText(bs.text).lineLimit(1)
                }
                .foregroundStyle(bs.color.color)
                .padding(bs.padding.edgeInsets)
                .frame(height: WebListPageHeaderMetrics.controlHeight)
                .webBox(b)
                .contentShape(Rectangle())
            }
            .buttonStyle(.webHover(radius: bs.radius))
            .fixedSize()
        }
    }

    private func menu(_ f: FolderCard) -> [WebMenuEntry] {
        folderMenuEntries(MenuFolder(f), context: FolderMenuContext(session: home.session.value, places: home.places.value, links: home.folderLinks, locks: home.locks.error == nil ? home.locks.value : nil), actions: home.actions, dialogs: home.dialogs, navigator: navigator, feedback: feedback, frame: frame)
    }

    @ViewBuilder private func folderList(_ rows: [FolderCard]) -> some View {
        if chrome != nil { nativeFolderList(rows) } else { webFolderList(rows) }
    }

    /// The Mac's native look: rows on the page with rounded highlights and no line between them.
    private func nativeFolderList(_ rows: [FolderCard]) -> some View {
        return VStack(spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.element.id) { i, f in
                if i > 0 { NativeRowGap() }
                let on = selection.contains(f.id)
                Button {
                    let flags = NSEvent.modifierFlags
                    if let click = ListSelection.click(command: flags.contains(.command), shift: flags.contains(.shift), option: flags.contains(.option)) { select(f.id, range: click == .range, shown: rows) } else { frame.open(.folder(f.id), title: f.name) }
                } label: {
                    HStack(spacing: 10) {
                        FolderGlyph(colorId: f.color, size: 20)
                        HStack(spacing: 8) {
                            Text(f.name).font(NativeLook.body).lineLimit(1).foregroundStyle(NativeLook.label)
                            if let path = f.path { Text("in \(path)").font(NativeLook.small).lineLimit(1).foregroundStyle(NativeLook.secondary) }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        Text(f.noteCount == 1 ? "1 page" : "\(f.noteCount.formatted()) pages").font(NativeLook.body).monospacedDigit().foregroundStyle(NativeLook.secondary).frame(width: 80, alignment: .trailing)
                        Text(AgeText.age(ms: f.updatedAt)).font(NativeLook.body).foregroundStyle(NativeLook.secondary).frame(width: 128, alignment: .trailing)
                    }
                    .padding(.vertical, 7)
                    .padding(.horizontal, 12)
                    .background(NativeRowHighlight(selected: on, hovered: hoveredRow == f.id))
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .onHover { over in if over { hoveredRow = f.id } else if hoveredRow == f.id { hoveredRow = nil } }
                .accessibilityAddTraits(on ? .isSelected : [])
                .webContextMenu { menu(f, shown: rows) }
                .onMiddleClick { frame.openInBackground(.folder(f.id), title: f.name) }
                .selectionCard(f.id, in: cards)
            }
        }
    }

    private func webFolderList(_ rows: [FolderCard]) -> some View {
        VStack(spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.element.id) { i, f in
                if i > 0 { Rectangle().fill(webVar("color-line", scheme).color).frame(height: 1) }
                let on = selection.contains(f.id)
                Button {
                    let flags = NSEvent.modifierFlags
                    if let click = ListSelection.click(command: flags.contains(.command), shift: flags.contains(.shift), option: flags.contains(.option)) { select(f.id, range: click == .range, shown: rows) } else { frame.open(.folder(f.id), title: f.name) }
                } label: {
                    HStack(spacing: 12) {
                        if on {
                            WebIconView(.check, size: 11, strokeWidth: 3)
                                .foregroundStyle(webVar("color-canvas", scheme).color)
                                .frame(width: 16, height: 16)
                                .background(RoundedRectangle(cornerRadius: FoleviTokens.Radius.tiny, style: .circular).fill(webVar("color-heading", scheme).color))
                                .frame(width: 24, height: 24)
                        } else {
                            FolderGlyph(colorId: f.color, size: 24)
                        }
                        HStack(spacing: 8) {
                            Text(f.name).webText(.role(.body, weight: 500)).lineLimit(1).foregroundStyle(webVar("color-ink", scheme).color)
                            if let path = f.path { Text("in \(path)").webText(.role(.footnote)).lineLimit(1).foregroundStyle(webVar("color-ink-muted", scheme).color) }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        Text(f.noteCount == 1 ? "1 page" : "\(f.noteCount.formatted()) pages").webText(.role(.footnote)).monospacedDigit().foregroundStyle(webVar("color-ink-muted", scheme).color).frame(width: 80, alignment: .trailing)
                        Text(AgeText.age(ms: f.updatedAt)).webText(.role(.footnote)).foregroundStyle(webVar("color-ink-faint", scheme).color).frame(width: 128, alignment: .trailing)
                    }
                    .padding(.vertical, 10)
                    .padding(.leading, 16)
                    .padding(.trailing, 56)
                    .contentShape(Rectangle())
                }
                .buttonStyle(WebHoverRowStyle(radius: 0, hover: WebStyles.vars["color-accent-soft"], press: nil, selected: false))
                .background(on ? webVar("glass-active", scheme).color : .clear)
                .accessibilityAddTraits(on ? .isSelected : [])
                .webContextMenu { menu(f, shown: rows) }
                .onMiddleClick { frame.openInBackground(.folder(f.id), title: f.name) }
                .selectionCard(f.id, in: cards)
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: FoleviTokens.Radius.chip, style: .circular))
        .webBox(WebStyles.named("card"))
    }
}

/// The heights a title row's controls share (ListPageHeader.tsx's ROW_CONTROL): 32 pt on the Mac, 36 on the iPad.
enum WebListPageHeaderMetrics {
    @MainActor static var controlHeight: CGFloat { WebStyles.isPad ? 36 : 32 }
    /// A control inside the row's tray: the row's height less the tray's 2 pt edge all round.
    @MainActor static var trayItemHeight: CGFloat { controlHeight - 4 }
    static let trayItemRadius: CGFloat = 6
}

private struct WebRowTrayKey: EnvironmentKey { static let defaultValue = false }
extension EnvironmentValues {
    /// Inside a title row's tray (WebRowTray): Sort, the view switch and the icon buttons drop their own boxes.
    var webRowTray: Bool {
        get { self[WebRowTrayKey.self] }
        set { self[WebRowTrayKey.self] = newValue }
    }
}

extension View {
    /// The style's box, or none (inside a title row's tray, which draws the one box for all its controls).
    @ViewBuilder func webBox(_ style: WebStylePair, unless off: Bool) -> some View {
        if off { self } else { webBox(style) }
    }
}

/// A title row's page controls in one quiet rounded tray (ListPageHeader.tsx's RowTray; the owner, 6 November 2026,
/// "inside a rounded rectangle but nimble and less prominent"): a faint ink tint and hairline, 2 pt around controls
/// that drop their own boxes, thin dividers between the groups. The row's height, so it sits level with the name.
struct WebRowTray<Content: View>: View {
    @ViewBuilder let content: () -> Content
    @Environment(\.colorScheme) private var scheme
    @Environment(\.nativeChrome) private var chrome

    var body: some View {
        if chrome != nil {
            // The Mac's native look: the controls side by side, each the system's own, no tray around them.
            HStack(spacing: 8) { content() }
                .environment(\.webRowTray, true)
                .fixedSize()
        } else {
            web
        }
    }

    private var web: some View {
        let ink = webVar("color-ink", scheme).color
        return HStack(spacing: 2) { content() }
            .padding(2)
            .frame(height: WebListPageHeaderMetrics.controlHeight)
            .background(RoundedRectangle(cornerRadius: WebListPageHeaderMetrics.trayItemRadius + 2, style: .continuous).fill(ink.opacity(0.035)))
            .overlay(RoundedRectangle(cornerRadius: WebListPageHeaderMetrics.trayItemRadius + 2, style: .continuous).strokeBorder(ink.opacity(0.07), lineWidth: 1))
            .environment(\.webRowTray, true)
            .fixedSize()
    }
}

/// The hairline between groups in a title row's tray.
struct WebRowTrayDivider: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.nativeChrome) private var chrome
    var body: some View {
        // (None in the Mac's native look: the row's spacing groups the controls.)
        if chrome == nil {
            Rectangle().fill(webVar("color-line", scheme).color).frame(width: 1, height: 16).padding(.horizontal, 2)
                .accessibilityHidden(true)
        }
    }
}

/// The title row of a folder's page and the Folders page (components/views/ListPageHeader.tsx; the owner, 6 November
/// 2026, "A. One compact row"): one line with the folder's glyph, the way up for a nested folder ("Work ›", each step
/// a link), the page's name in the display serif, its count in muted text, and the page's controls at the right
/// (Sort, the view switch, the page's actions), all one height and level with the name. The cards start right under
/// it, on the same edges. When the window is too narrow for the whole name and the controls on one line, the controls
/// move to a line of their own under it; the name truncates before anything overlaps.
struct WebListPageHeader<Controls: View>: View {
    let title: String
    /// The folder's colour (`.some(nil)`: the default colour); nil for no glyph.
    var mark: String?? = nil
    let count: String
    @ViewBuilder let controls: () -> Controls
    @Environment(\.colorScheme) private var scheme
    @Environment(\.nativeChrome) private var chrome

    /// The Mac's native look, where the toolbar carries the page's title. Not on the iPad: its bar holds the tabs, not
    /// a title, so its pages keep the web's row (the name, the count, and the controls in one style, as the iPad's
    /// snapshot tests picture it). In the native look a folder's page showed only "3 notes", its filter a grey field,
    /// Sort an outlined menu, the view switch a capsule and "…" bare (the owner, 2026-12-03).
    private var native: Bool { chrome != nil && !WebStyles.isPad }

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .center, spacing: 16) {
                name
                Spacer(minLength: 0)
                controlRow
            }
            VStack(alignment: .leading, spacing: 12) {
                name
                controlRow
            }
            // (Narrower still, an iPad's content beside today's sidebar in portrait: the controls scroll sideways.)
            VStack(alignment: .leading, spacing: 12) {
                name
                ScrollView(.horizontal) { controlRow }.scrollIndicators(.never).scrollClipDisabled()
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        // Room above the row (the owner, 6 November 2026: "give more space on the top"): 20 pt on the page's 12.
        .padding(.top, 20)
        .padding(.bottom, 24)
        .accessibilityElement(children: .contain)
        .environment(\.nativeChrome, native ? chrome : nil)
    }

    /// The glyph, the way up, the name and the count.
    private var name: some View {
        HStack(alignment: .center, spacing: 10) {
            if let mark, !native { FolderGlyph(colorId: mark, size: 22) }
            if native {
                // The Mac's native look: the page's title is the toolbar's (HIG toolbars); the count stays here.
                if !count.isEmpty {
                    Text(count).font(NativeLook.body).monospacedDigit().lineLimit(1).fixedSize()
                        .foregroundStyle(NativeLook.secondary)
                }
            } else {
                // Title 1 on the Mac (24), Title 2 in the iPad's iOS scale (22): the size of a folder card's name.
                Text(title).webText(.display(WebStyles.isPad ? .title2 : .title1)).lineLimit(1).truncationMode(.tail)
                    .foregroundStyle(webVar("color-heading", scheme).color)
                    .accessibilityAddTraits(.isHeader)
                    .layoutPriority(1)
                if !count.isEmpty {
                    Text(count).webText(.role(.body)).lineLimit(1).fixedSize()
                        .foregroundStyle(webVar("color-ink-muted", scheme).color)
                }
            }
        }
        .frame(height: max(WebListPageHeaderMetrics.controlHeight, 30))
    }

    @ViewBuilder private var controlRow: some View {
        if WebStyles.isPad && !native {
            // (The iPad: the row's own width, the filter field giving way first, so nothing runs past the edge. Each
            // control but the field keeps its own width.)
            HStack(spacing: 8) { controls() }
                .fixedSize(horizontal: false, vertical: true)
        } else {
            HStack(spacing: 8) { controls() }
                .fixedSize()
        }
    }
}

/// A step of the way up before a nested folder's name ("Work ›").
struct WebPageStep: Identifiable {
    let id: String
    let label: String
    /// The folder's colour, for its glyph in the path menu.
    var color: String? = nil
    let open: () -> Void
}

/// Where a nested folder sits, as Finder's path menu shows it (ListPageHeader.tsx PathMenu; the owner, 6 November
/// 2026): a button at the start of the title row's tray listing this folder, each folder above it, and All folders;
/// choosing one opens it.
struct WebPathMenuButton: View {
    /// This folder (ticked), each folder above it, then All folders.
    @MainActor static func entries(title: String, color: String?, path: [WebPageStep], allFolders: @escaping () -> Void) -> [WebMenuEntry] {
        var out = [WebMenuEntry(.item(title, checked: true, swatch: FolderColor.resolve(color).color.color, id: "here"))]
        for step in path.reversed() {
            out.append(WebMenuEntry(.item(step.label, swatch: FolderColor.resolve(step.color).color.color, id: "up:\(step.id)")) { step.open() })
        }
        out.append(WebMenuEntry(.item("All folders", icon: .layoutGrid, id: "all")) { allFolders() })
        return out
    }

    let title: String
    let color: String?
    /// From the top level down.
    let path: [WebPageStep]
    let allFolders: () -> Void
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let h = WebListPageHeaderMetrics.trayItemHeight
        WebMenuButton(width: 220, entries: {
            Self.entries(title: title, color: color, path: path, allFolders: allFolders)
        }) {
            HStack(spacing: 2) {
                WebIconView(.folderTree, size: 15)
                WebIconView(.chevronDown, size: 12).foregroundStyle(webVar("color-ink-faint", scheme).color)
            }
            .foregroundStyle(webVar("color-ink-muted", scheme).color)
            .padding(.horizontal, 6)
            .frame(height: h)
            .contentShape(Rectangle())
        }
        .foleviTooltip("Enclosing folders")
        .accessibilityLabel("Where \(title) is")
    }
}

/// An icon-only button in a title row (Share): a secondary button's square at the row's height, with the app's own
/// tooltip and an accessible label.
struct WebRowIconButton: View {
    let icon: WebIcon
    let label: String
    let action: () -> Void
    @Environment(\.colorScheme) private var scheme
    @Environment(\.webRowTray) private var inTray

    var body: some View {
        let style = WebStyles.named("button.secondary.sm")
        let h = inTray ? WebListPageHeaderMetrics.trayItemHeight : WebListPageHeaderMetrics.controlHeight
        return Button(action: action) {
            WebIconView(icon, size: 15)
                .foregroundStyle(inTray ? webVar("color-ink-muted", scheme).color : style.resolve(scheme).color.color)
                .frame(width: h, height: h)
                .webBox(style, unless: inTray)
                .listHoverTint(radius: inTray ? WebListPageHeaderMetrics.trayItemRadius : style.resolve(scheme).radius)
                .contentShape(Rectangle())
        }
        .buttonStyle(.webPlain)
        .foleviTooltip(label)
        .accessibilityLabel(label)
    }
}

/// The "…" at the end of a title row: a secondary button's square, opening the page's menu. Its tooltip says "More";
/// its accessible label names the folder.
struct WebPageMenuButton: View {
    let label: String
    let entries: @MainActor () -> [WebMenuEntry]
    @Environment(\.colorScheme) private var scheme
    @Environment(\.webRowTray) private var inTray

    var body: some View {
        let style = WebStyles.named("button.secondary.sm")
        let s = style.resolve(scheme)
        let h = inTray ? WebListPageHeaderMetrics.trayItemHeight : WebListPageHeaderMetrics.controlHeight
        WebMenuButton(width: 220, hover: nil, entries: entries) {
            WebIconView(.ellipsis, size: 15)
                .foregroundStyle(inTray ? webVar("color-ink-muted", scheme).color : s.color.color)
                .frame(width: h, height: h)
                .webBox(style, unless: inTray)
                .listHoverTint(radius: inTray ? WebListPageHeaderMetrics.trayItemRadius : s.radius)
                .contentShape(Rectangle())
        }
        .foleviTooltip("More")
        .accessibilityLabel(label)
    }
}

/// The Folders and Tags pages' search field (a magnifier inside a `.ui-input`, a clear button once typed in).
struct WebIndexSearch: View {
    let placeholder: String
    @Binding var text: String
    /// `flex-1 max-w-sm` next to a spacer that shares the row: half of what the row leaves, at most 384.
    var width: CGFloat = 327
    /// A title row's height in place of the search row's.
    var height: CGFloat? = nil
    @FocusState private var focused: Bool
    @Environment(\.colorScheme) private var scheme
    @Environment(\.nativeChrome) private var chrome

    var body: some View {
        if chrome != nil {
            // The Mac's native look: the system's search field.
            NativeSearchField(placeholder: placeholder, text: $text, width: min(width, 260), filter: true)
                .frame(maxWidth: min(width, 260))
        } else {
            web
        }
    }

    private var web: some View {
        let style = WebStyles.named("notes.index.search")
        let s = style.resolve(scheme)
        return HStack(spacing: 0) {
            TextField(placeholder, text: $text)
                .textFieldStyle(.plain)
                .focused($focused)
                .webText(s.text)
                .lineLimit(1)
                .offset(x: -1.125, y: 1.035)
        }
        .padding(s.padding.edgeInsets)
        .frame(height: height ?? s.height)
        // (On the iPad the row's touch-sized controls leave the field what's over: `min-w-0`, down to its icon.)
        .frame(minWidth: WebStyles.isPad ? 0 : width, maxWidth: width)
        .foregroundStyle(s.color.color)
        // The input's focus ring while typing (MAC-46), and a click anywhere in the box, the magnifier included,
        // puts the cursor in the field.
        .webBox(listFieldStyle(style, focused: focused))
        .contentShape(Rectangle())
        .onTapGesture { focused = true }
        .animation(.easeOut(duration: 0.12), value: focused)
        .overlay(alignment: .leading) {
            WebIconView(.funnel, size: 14).foregroundStyle(webVar("color-ink-faint", scheme).color).padding(.leading, 12).allowsHitTesting(false)
        }
        .overlay(alignment: .trailing) {
            if !text.isEmpty {
                Button { text = "" } label: {
                    WebIconView(.x, size: 13).foregroundStyle(webVar("color-ink-faint", scheme).color).frame(width: 24, height: 24).contentShape(Rectangle())
                }
                .buttonStyle(.webHover(radius: 6))
                .padding(.trailing, 8)
                .accessibilityLabel("Clear filter")
            }
        }
    }
}

struct WebTagsIndex: View {
    let frame: FrameModel
    let tags: ValueStore<TagsIndexValue>
    @State private var query = ""
    /// The sort, kept as the web keeps it (`folevi:tags-sort`): Name, Most used or Newest.
    @AppStorage("folevi.tags-sort") private var sort = "name"
    @Environment(\.colorScheme) private var scheme
    /// The Mac's native look (NativeChrome): the page's title row as Folders has it.
    @Environment(\.nativeChrome) private var chrome
    /// The card's glass controls take Sort (the Mac's native look).
    @Environment(\.cardSlot) private var slot

    /// OrganizeIndex.tsx: "1 page", "12 pages".
    private static func pages(_ n: Int) -> String { n == 1 ? "1 page" : "\(n.formatted()) pages" }

    var body: some View {
        let content = notesStyle("tags.content", scheme)
        let all = (tags.value?.tags ?? []).sorted { a, b in
            switch sort {
            case "count": return a.documentCount != b.documentCount ? a.documentCount > b.documentCount : a.name.localizedCompare(b.name) == .orderedAscending
            case "created": return a.createdAt > b.createdAt
            default: return a.name.localizedCaseInsensitiveCompare(b.name) == .orderedAscending
            }
        }
        let needle = query.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "#", with: "").lowercased()
        let shown = all.filter { needle.isEmpty || $0.name.lowercased().contains(needle) }
        QuietScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 0) {
                if slot != nil {
                    // The filter and Sort are in the card's bar.
                    Color.clear.frame(height: MacLook.contentTop)
                } else if chrome != nil {
                    WebListPageHeader(title: "Tags", count: tags.value == nil ? "Loading…" : !needle.isEmpty ? "\(shown.count) of \(all.count) tags" : "\(all.count) \(all.count == 1 ? "tag" : "tags")") {
                        WebIndexSearch(placeholder: "Filter tags", text: $query, width: 220)
                        WebRowSort(options: [("name", "Name"), ("count", "Most used"), ("created", "Newest")], value: $sort)
                    }
                } else {
                HStack(spacing: 12) {
                    WebIndexSearch(placeholder: "Filter tags", text: $query)
                    Text(tags.value == nil ? "Loading…" : !needle.isEmpty ? "\(shown.count) of \(all.count) tags" : "\(all.count) \(all.count == 1 ? "tag" : "tags")")
                        .webText(notesStyle("tags.status", scheme).text).lineLimit(1).foregroundStyle(notesStyle("tags.status", scheme).color.color)
                    Spacer(minLength: 0)
                    WebSortSelect(options: [("name", "Name"), ("count", "Most used"), ("created", "Newest")], value: $sort)
                }
                }
                if tags.value == nil {
                    ListSkeleton(shape: .chips).padding(.top, 24)
                } else if shown.isEmpty {
                    WebEmptyState(icon: .hash, title: needle.isEmpty ? "No tags yet" : "No tags match “\(needle)”", message: needle.isEmpty ? "Add tags to a page from its Info panel." : nil)
                } else {
                    WebFlow(spacing: 8) {
                        ForEach(shown, id: \.id) { t in
                            Button { frame.open(.tag(t.id)) } label: {
                                HStack(spacing: 8) {
                                    WebIconView(.hash, size: 14).foregroundStyle(WebSidebar.tagColor(t.color))
                                    Text(t.name).webText(.role(.body, weight: 500)).lineLimit(1).foregroundStyle(webVar("color-ink", scheme).color)
                                    // (rounded-chip bg-sunken px-2 py-0.5 text-caption-2 tabular-nums text-muted)
                                    Text(Self.pages(t.documentCount))
                                        .webText(.role(.caption2))
                                        .monospacedDigit()
                                        .lineLimit(1)
                                        .foregroundStyle(webVar("color-ink-muted", scheme).color)
                                        .padding(.horizontal, 8)
                                        .padding(.vertical, 2)
                                        .background(RoundedRectangle(cornerRadius: FoleviTokens.Radius.chip, style: .circular).fill(webVar("color-surface-sunken", scheme).color))
                                }
                                // (Its own width always: placed at its measured width, a rounding short cut the count to "1 p…".)
                                .fixedSize()
                                .padding(.leading, 12)
                                .padding(.trailing, 8)
                                .frame(height: 36)
                                .webBox(WebStyles.named("notes.card.menu"))
                                .listHoverTint(radius: WebStyles.named("notes.card.menu").resolve(scheme).radius)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.webPlain)
                        }
                    }
                    .padding(.top, 24)
                }
            }
            .padding(content.padding.edgeInsets)
            .frame(maxWidth: slot != nil ? MacLook.contentMaxWidth : 1180, alignment: .topLeading)
            .frame(maxWidth: .infinity)
        }
        .accessibilityIdentifier("screen.tags")
        .cardItems(key: "\(sort)|\(tags.value?.tags.count ?? -1)|\(query)") {
            var items = CardItems()
            if let n = tags.value?.tags.count { items.subtitle = n.formatted() }
            if (tags.value?.tags.count ?? 0) > 0 { items.trailing.append(.filter("Filter tags", text: $query)) }
            items.trailing.append(.sort([("name", "Name"), ("count", "Most used"), ("created", "Newest")], value: sort) { sort = $0 })
            return items
        }
    }
}

/// Wraps its children onto lines (`flex flex-wrap gap-2`).
struct WebFlow: Layout {
    var spacing: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let width = proposal.width ?? .infinity
        var x: CGFloat = 0, y: CGFloat = 0, line: CGFloat = 0, widest: CGFloat = 0
        for v in subviews {
            let s = v.sizeThatFits(.unspecified)
            if x > 0, x + s.width > width {
                y += line + spacing
                x = 0
                line = 0
            }
            x += s.width + spacing
            line = max(line, s.height)
            widest = max(widest, x - spacing)
        }
        return CGSize(width: proposal.width ?? widest, height: y + line)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        var x = bounds.minX, y = bounds.minY, line: CGFloat = 0
        for v in subviews {
            let s = v.sizeThatFits(.unspecified)
            if x > bounds.minX, x + s.width > bounds.maxX {
                y += line + spacing
                x = bounds.minX
                line = 0
            }
            v.place(at: CGPoint(x: x, y: y), proposal: ProposedViewSize(s))
            x += s.width + spacing
            line = max(line, s.height)
        }
    }
}
/// The brief on Home (CatchUp.tsx's section): glass, "Your week" with Refresh and Close, then "Reading this week's
/// notes…" and four shimmering lines while it's written, or the brief and the notes it cites.
struct WebCatchUpCard: View {
    let brief: CatchUpBrief?
    let frame: FrameModel
    let home: HomeModel
    @State private var pulse = false
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.nativeChrome) private var chrome

    var body: some View {
        let dark = scheme == .dark
        let muted = webVar("color-ink-muted", scheme).color
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                AiMarkGlyph(size: 15)
                Text("Your week").webText(.display(.title3)).lineLimit(1).foregroundStyle(webVar("color-heading", scheme).color)
                    .frame(maxWidth: .infinity, alignment: .leading)
                if brief != nil {
                    iconButton(.rotateCcw, size: 14, label: "Refresh brief", tip: "Refresh") { frame.runCatchUp() }
                    iconButton(.x, size: 15, label: "Close brief", tip: "Close") { Task { await home.closeCatchUp() } }
                }
            }
            .frame(minHeight: 32)
            .padding(.bottom, 8)
            if let brief {
                AiAnswerText(blocks: MarkdownBlocks.parse(brief.text[...]), cited: Set(brief.sources.indices.map { $0 + 1 }), onCite: { n in
                    if brief.sources.indices.contains(n - 1) { frame.open(.note(brief.sources[n - 1].id)) }
                })
                if !brief.sources.isEmpty {
                    WebFlow(spacing: 6) {
                        ForEach(Array(brief.sources.enumerated()), id: \.element.id) { i, src in
                            Button { frame.open(.note(src.id)) } label: {
                                HStack(spacing: 6) {
                                    Text("\(i + 1)").webText(.role(.subheadline, weight: 600)).foregroundStyle(muted)
                                    WebIconView(.fileText, size: 12).foregroundStyle(muted)
                                    Text(src.title.isEmpty ? "Untitled" : src.title).webText(.role(.subheadline)).lineLimit(1).foregroundStyle(webVar("color-ink", scheme).color)
                                }
                                .padding(.horizontal, 10)
                                .padding(.vertical, 4)
                                .background(RoundedRectangle(cornerRadius: FoleviTokens.Radius.chip, style: .circular).fill(webVar("glass-hover", scheme).color))
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.webHover(radius: FoleviTokens.Radius.chip))
                        }
                    }
                    .padding(.top, 12)
                }
                Button { frame.open(.web("/ai")) } label: {
                    Text("Ask a follow-up →").webText(.role(.subheadline, weight: 500)).foregroundStyle(muted)
                }
                .buttonStyle(.webLink)
                .padding(.top, 12)
            } else {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Reading this week’s notes…").webText(.role(.subheadline)).foregroundStyle(muted)
                    ForEach([0.9, 0.75, 0.82, 0.6], id: \.self) { w in
                        GeometryReader { g in
                            RoundedRectangle(cornerRadius: FoleviTokens.Radius.chip, style: .circular)
                                .fill(LinearGradient(colors: [Color(red: 0x8b / 255, green: 0x7c / 255, blue: 0xf6 / 255).opacity(0.2), Color(red: 0xf5 / 255, green: 0x8a / 255, blue: 0xb8 / 255).opacity(0.16)], startPoint: .leading, endPoint: .trailing))
                                .frame(width: g.size.width * w)
                        }
                        .frame(height: 12)
                        .opacity(pulse ? 0.5 : 1)
                    }
                }
                .padding(.vertical, 4)
                // (Still under Reduce Motion, as the other loading shapes are: ListHover, SyncStatus.)
                .onAppear {
                    guard !reduceMotion else { return }
                    withAnimation(.easeInOut(duration: 1).repeatForever(autoreverses: true)) { pulse = true }
                }
                // Off screen the pulse stops (energy, 2026-11-28).
                .onDisappear {
                    var quiet = Transaction()
                    quiet.disablesAnimations = true
                    withTransaction(quiet) { pulse = false }
                }
                .accessibilityLabel("Reading this week’s notes")
            }
        }
        .padding(20)
        .background {
            let shape = RoundedRectangle(cornerRadius: FoleviTokens.Radius.container, style: .continuous)
            if chrome != nil {
                // The Mac's native look: a flat panel fill, no glass edges or shadow.
                shape.fill(NativeLook.hover.opacity(0.6))
            } else {
            shape.fill(webVar("glass-active", scheme).color)
                // --glass-edge (an inner and an outer hairline) and the resting level (--shadow-resting)
                .overlay(shape.inset(by: 0.5).stroke(Color.white.opacity(dark ? 0.08 : 0.6), lineWidth: 1))
                .overlay(shape.inset(by: -0.5).stroke(Color.black.opacity(dark ? 0.4 : 0.06), lineWidth: 1))
                .nativeShadow(.card)
            }
        }
        .padding(.top, 24)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Catch-up brief")
    }

    private func iconButton(_ icon: WebIcon, size: CGFloat, label: String, tip: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            WebIconView(icon, size: size).frame(width: 32, height: 32).contentShape(Rectangle())
        }
        .buttonStyle(WebHoverRowStyle(radius: FoleviTokens.Radius.chip, hover: WebStyles.vars["glass-hover"], press: WebStyles.vars["mac-press"], selected: false))
        .foregroundStyle(webVar("color-ink-muted", scheme).color)
        .foleviTooltip(tip)
        .accessibilityLabel(label)
    }
}
#endif

/// Card sizes on the Mac: folder and note cards are 25% smaller than the web's old sizes, so more fit in a row (the
/// owner, 20 November 2026; web lib/cardSize.ts and globals.css --folder-card-min and friends). The iPad, which
/// shares these screens, keeps the full size.
enum MacCards {
    static var scale: CGFloat { WebStyles.isPad ? 1 : 0.75 }
    /// A card size, scaled.
    static func s(_ v: CGFloat) -> CGFloat { (v * scale).rounded() }
    /// A gap, scaled down to the 4 pt grid (32 to 24, 40 to 28, 24 to 16).
    static func g(_ v: CGFloat) -> CGFloat { (v * scale / 4).rounded(.down) * 4 }
}

/// Reads whether a note is selected (and what dragging it carries) in a view of its own, so a selection change draws
/// the cells it touches rather than the whole grid.
struct NoteSelectionReader<Content: View>: View {
    let model: NotesListModel
    let row: NoteRow
    @ViewBuilder let content: (_ selected: Bool, _ drag: NoteDragItem) -> Content

    var body: some View {
        content(model.selection.contains(row.id), model.dragItem(for: row))
    }
}
