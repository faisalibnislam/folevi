// A list of notes on the iPhone, as the web draws it (apps/web/src/components/iphone/NoteList.tsx): All notes,
// Drafts, Starred, Archive, Trash, Templates, a folder (its folders first) and a tag. The search field filters
// the list; the notes are two columns of cards or rows (the "…" menu picks, and the sort). Everything comes from
// FoleviScreens' NotesListModel (`notes.list`, windowed).
#if os(iOS)
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif
import FoleviDesign
import FoleviEngine
import FoleviScreens

public struct PhoneNotesListActions {
    public var open: (String) -> Void
    public var openNote: (String) -> Void
    public var back: () -> Void
    /// The bar's "…": its menu (view, sort and the list's own actions), from where it was tapped.
    public var menu: (CGRect) -> Void
    /// A note's long-press menu, from the card or row it's on.
    public var rowMenu: (NoteRow, CGRect) -> Void
    /// Select mode starts or ends (its bar takes the tab bar's place).
    public var selecting: (Bool) -> Void
    /// A new note (in the folder on show), from the empty screen's New note.
    public var newNote: () -> Void = {}
    /// A new folder inside the folder on show (the bar's New folder, next to its "…"); nil where there's none.
    public var newFolder: (() -> Void)?
    /// Closes a note's long-press menu.
    public var closeMenu: () -> Void = {}
    /// A card's long-press menu with Rearrange (the Home Screen's Edit Home Screen): the closure it's given starts
    /// rearranging. Nil: `rowMenu`.
    public var arrangeMenu: ((NoteRow, CGRect, @escaping () -> Void) -> Void)?

    public init(open: @escaping (String) -> Void, openNote: @escaping (String) -> Void, back: @escaping () -> Void, menu: @escaping (CGRect) -> Void, rowMenu: @escaping (NoteRow, CGRect) -> Void, selecting: @escaping (Bool) -> Void) {
        self.open = open
        self.openNote = openNote
        self.back = back
        self.menu = menu
        self.rowMenu = rowMenu
        self.selecting = selecting
    }
}

public struct PhoneNotesListScreen: View {
    @Bindable var model: NotesListModel
    let actions: PhoneNotesListActions
    let scrollToTop: Int
    @State private var swipes = PhoneSwipeState()
    /// Arranging the cards in manual order, as the Home Screen does: they wiggle, one held is dragged about and the
    /// others make room, until Done.
    @State private var arranging = false
    @State private var drag: CardDrag?
    /// The order on show while arranging (the cards' ids), until the list has the new one.
    @State private var order: [String]?
    /// Each card's frame in the grid, laid out (not where a drag has it).
    @State private var frames = PhoneCardFrames()
    /// Bumped as the frames change while arranging, the only time the view reads them to draw.
    @State private var framesMoved = 0
    @Environment(\.colorScheme) private var scheme

    private struct CardDrag: Equatable {
        var id: String
        /// Where the finger took hold of the card, from its corner.
        var grab: CGSize
        var location: CGPoint
    }

    private static let grid = "phone.notes.grid"
    /// The native look's search: iOS's own field (iOS 26 and later).
    public static var nativeSearch: Bool { if #available(iOS 26, *) { true } else { false } }

    public init(model: NotesListModel, actions: PhoneNotesListActions, scrollToTop: Int = 0) {
        self.model = model
        self.actions = actions
        self.scrollToTop = scrollToTop
    }

    private func ps(_ id: String) -> WebComputedStyle { WebStyles.named(id).resolve(scheme) }

    public var body: some View {
        let picked = model.selection.count
        let all = picked > 0 && picked >= model.loadedRows.count
        // Select mode: Select All where Back was, how many are picked in the bar's middle, Done.
        PhoneScreen(options, root: model.selecting, scrollToTop: scrollToTop, back: actions.back) {
            WebGlassTextButton(all ? "Deselect All" : "Select All") {
                if all { model.selection = [] } else { model.selection = Set(model.loadedRows.map(\.id)) }
            }
        } trailing: {
            if arranging {
                WebGlassTextButton("Done", strong: true) { finishArranging() }
            } else if model.selecting {
                WebGlassTextButton("Done", strong: true) { setSelecting(false) }
            } else {
                HStack(spacing: 8) {
                    if model.selectable && model.total > 0 {
                        WebGlassTextButton("Select") { setSelecting(true) }
                    }
                    if let newFolder = actions.newFolder {
                        WebGlassPill {
                            WebPillButton("New folder in this folder", action: newFolder) {
                                WebIconView(.folderPlus, size: 22, strokeWidth: 2)
                            }
                        }
                    }
                    PhoneBarMenuButton("\(model.title) options") { actions.menu($0) }
                }
            }
        } header: {
            if !Self.nativeSearch, model.total > 0 || model.isFiltering {
                PhoneSearchField("Filter notes", text: $model.filter, icon: .funnel)
            }
        } content: {
            // (Sections of their own, so in iOS's own List each is one of its sections.)
            if !model.subfolders.isEmpty {
                PhoneListSection {
                    ForEach(model.subfolders) { f in
                        PhoneListRow(f.name, detail: f.count > 0 ? String(f.count) : nil, action: { actions.open("/folders/\(f.id)") }) {
                            FolderGlyph(colorId: f.colorId, size: 22)
                        }
                    }
                }
                .padding(.top, 8)
            }
            // Templates: Folevi's own templates first, then "Your templates" (the web's DocumentBrowser on a phone;
            // the owner, 28 November 2026: "Template page is empty").
            if !builtIns.isEmpty {
                PhoneListSection("Built-in templates") {
                    ForEach(builtIns, id: \.key) { t in
                        PhoneTemplateRow(template: t) { useBuiltIn(t) }
                    }
                }
                .padding(.top, 8)
                if !model.slots.isEmpty || model.isLoading {
                    PhoneSectionHeading("Your templates").padding(.top, 16)
                }
            }
            notes
        }
        .overlay(alignment: .bottom) {
            if model.selecting {
                PhoneSelectBar(actions: model.bulkActions, count: picked) { action in
                    Task {
                        await model.runBulk(action)
                        if action != .move && action != .copy { setSelecting(false) }
                    }
                }
                .transition(WebMotion.reduced ? .opacity : .move(edge: .bottom))
            }
        }
        .animation(FoleviSpring.bar, value: model.selecting)
        // (The finger moves the card, not the list, while one is held.)
        .scrollDisabled(drag != nil)
        .onChange(of: model.slotIdentity) { _, _ in if drag == nil, !(arranging && model.sort != .manual) { order = nil } }
        .onChange(of: canArrange) { _, can in if !can { stopArranging() } }
        .notesListSheets(model)
        // Select mode's Add tag: the space's tags to pick from (useSelectionActions' "Add tag" dialog).
        .phoneSheet(isPresented: Binding(get: { model.tagging != nil }, set: { if !$0 { model.tagging = nil } }), size: .fit) {
            PhoneAddTagSheet(tags: model.tagChoices, count: model.tagging?.count ?? 0, close: { model.tagging = nil }) { tag in
                let notes = model.tagging ?? []
                Task { await model.addTag(tag, to: notes) }
            }
        }
        // Pull to refresh: iOS's own control on the screen's scroll view.
        .refreshable { await model.refresh() }
        .onAppear { model.setVisible(true) }
        .onDisappear {
            model.setVisible(false)
            if model.selecting { setSelecting(false) }
            stopArranging()
        }
    }

    /// The built-in templates on show (Templates only), narrowed by the filter as the notes are.
    private var builtIns: [BuiltInTemplate] {
        guard model.kind.view == .templates, let all = model.builtIns?.value?.templates else { return [] }
        let words = model.filter.lowercased().split(whereSeparator: \.isWhitespace)
        guard !words.isEmpty else { return all }
        return all.filter { t in
            let text = "\(t.name) \(t.description)".lowercased()
            return words.allSatisfy { text.contains($0) }
        }
    }

    /// A new note from a built-in template, opened (the web's createDocument({ title, templateId })).
    private func useBuiltIn(_ t: BuiltInTemplate) {
        Task { if let id = await model.actions.create(folderId: nil, templateId: t.key, title: t.name) { actions.openNote(id) } }
    }

    /// The bar's title, Select mode's status, and a folder's colour washed over its screen.
    private var options: PhoneScreenOptions {
        let picked = model.selection.count
        var o = PhoneScreenOptions(title: model.title, status: model.selecting ? (picked > 0 ? "\(picked) selected" : "Select notes") : nil)
        if model.kind.view == .folder { o.tint = FolderColor.resolve(model.folder?.color).color }
        // iOS's own search field under the large title (the native look).
        // The list layout is iOS's own List (the owner, 2026-11-24); cards stay a grid.
        o.list = model.layout != .cards
        if Self.nativeSearch, model.total > 0 || model.isFiltering {
            o.search = $model.filter
            o.searchPrompt = "Filter notes"
            o.searchIcon = .funnel
        }
        return o
    }

    /// Cards can be rearranged: in any sort (Done makes it manual order), the whole list on show (no search), not
    /// picking notes.
    private var canArrange: Bool { model.canRearrange && model.layout == .cards && !model.isFiltering && !model.selecting }

    /// Done: in manual order each drop has saved already; from another sort the cards' order now becomes the
    /// manual order and the list switches to it (kept on show until it has).
    private func finishArranging() {
        let wasManual = model.sort == .manual
        let ids = order ?? model.slots.map(\.id)
        stopArranging()
        guard !wasManual else { return }
        order = ids
        Task {
            await model.adoptOrder(ids)
            try? await Task.sleep(for: .seconds(1))
            if drag == nil, !arranging { order = nil }
        }
    }

    private func stopArranging() {
        arranging = false
        drag = nil
    }

    /// The cards in the order on show: the list's, or the one a drag is making.
    private var shownSlots: NoteSlots {
        let slots = model.slots
        guard let order else { return slots }
        let byId = Dictionary(slots.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let shown = order.compactMap { byId[$0] }
        return shown.count == slots.count ? NoteSlots(shown) : slots
    }

    /// A card's long-press menu, with Arrange notes when the cards can be arranged.
    private func cardMenu(_ row: NoteRow, _ frame: CGRect) {
        if canArrange, let arrangeMenu = actions.arrangeMenu {
            arrangeMenu(row, frame) { withAnimation(FoleviSpring.reorder) { arranging = true } }
        } else {
            actions.rowMenu(row, frame)
        }
    }

    /// While arranging, a card held still for 0.2 s follows the finger; let go, it takes its place. A UIKit hold
    /// (CardHold, as the Folders list uses): a touch that starts moving sooner stays the scroll's (IPHONE-06: a
    /// SwiftUI long press sequenced before a drag grabbed a card from a scroll that rested 0.15 s).
    private func arrangeMoved(_ row: NoteRow, start: CGPoint, now: CGPoint) {
        if drag == nil {
            guard let f = frames[row.id] else { return }
            actions.closeMenu()
            #if canImport(UIKit)
            UIImpactFeedbackGenerator(style: .medium).impactOccurred()
            #endif
            order = order ?? model.slots.map(\.id)
            withAnimation(FoleviSpring.reorder) {
                arranging = true
                drag = CardDrag(id: row.id, grab: CGSize(width: start.x - f.minX, height: start.y - f.minY), location: now)
            }
            return
        }
        drag?.location = now
        makeRoom()
    }

    /// The card under the held one's middle gives up its place.
    private func makeRoom() {
        guard let drag, var next = order, let f = frames[drag.id], let from = next.firstIndex(of: drag.id) else { return }
        let mid = CGPoint(x: drag.location.x - drag.grab.width + f.width / 2, y: drag.location.y - drag.grab.height + f.height / 2)
        guard let target = next.first(where: { $0 != drag.id && !$0.hasPrefix("#") && frames[$0]?.contains(mid) == true }),
              let to = next.firstIndex(of: target) else { return }
        next.remove(at: from)
        next.insert(drag.id, at: to)
        #if canImport(UIKit)
        UISelectionFeedbackGenerator().selectionChanged()
        #endif
        withAnimation(FoleviSpring.reorder) { order = next }
    }

    /// Let go: the card settles in its place, and the list keeps the order.
    private func drop() {
        guard let held = drag else { return }
        withAnimation(FoleviSpring.reorder) { drag = nil }
        // (In another sort the order is kept on show and saved at Done, as the manual order.)
        guard model.sort == .manual else { return }
        let ids = model.slots.map(\.id)
        guard let from = ids.firstIndex(of: held.id), let to = order?.firstIndex(of: held.id), from != to else {
            order = nil
            return
        }
        Task {
            await model.reorder(from: [from], to: to > from ? to + 1 : to)
            // (Normally the list's new order has replaced this one already.)
            try? await Task.sleep(for: .seconds(1))
            if drag == nil { order = nil }
        }
    }

    /// Where a held card is drawn: under the finger, from its laid-out place.
    private func liftOffset(_ id: String) -> CGSize {
        _ = framesMoved
        guard let drag, drag.id == id, let f = frames[id] else { return .zero }
        return CGSize(width: drag.location.x - drag.grab.width - f.minX, height: drag.location.y - drag.grab.height - f.minY)
    }

    private func setSelecting(_ on: Bool) {
        model.selecting = on
        if !on { model.selection = [] }
        actions.selecting(on)
    }

    /// In Select mode a tap picks the note; otherwise it opens.
    private func tap(_ row: NoteRow) {
        if arranging { return }
        if model.selecting {
            if model.selection.contains(row.id) { model.selection.remove(row.id) } else { model.selection.insert(row.id) }
        } else {
            actions.openNote(row.id)
        }
    }

    /// NoteList.tsx swipeFor: Trash restores; elsewhere Star on the left, Trash and Archive on the right.
    private func swipes(_ row: NoteRow) -> (leading: [PhoneSwipeAction], trailing: [PhoneSwipeAction]) {
        let run = { (a: NotesListModel.RowAction) -> () -> Void in { Task { await model.run(a, on: row) } } }
        if model.isTrash {
            return ([PhoneSwipeAction("Restore", icon: .undo2, tone: RGBA(0x3f, 0x7d, 0x58), action: run(.restore))], [])
        }
        let star = model.isStarred(row)
            ? PhoneSwipeAction("Remove bookmark", icon: .bookmarkOff, tone: RGBA(0xb0, 0x7a, 0x12), action: run(.unstar))
            : PhoneSwipeAction("Bookmark", icon: .bookmark, tone: RGBA(0xc5, 0x8a, 0x12), action: run(.star))
        let archived = model.kind.view == .archive
        return ([star], [
            PhoneSwipeAction("Trash", icon: .trash, tone: RGBA(0xd6, 0x45, 0x3d), danger: true, action: run(.trash)),
            archived
                ? PhoneSwipeAction("Unarchive", icon: .archiveRestore, tone: RGBA(0x6b, 0x6b, 0x73), action: run(.unarchive))
                : PhoneSwipeAction("Archive", icon: .archive, tone: RGBA(0x6b, 0x6b, 0x73), action: run(.archive)),
        ])
    }

    @ViewBuilder private var notes: some View {
        let grid = ps("phone.grid")
        if model.isLoading {
            LazyVGrid(columns: columns(grid), spacing: 20) {
                ForEach(0..<4, id: \.self) { _ in
                    RoundedRectangle(cornerRadius: FoleviTokens.Radius.container, style: .continuous)
                        .fill(FoleviTokens.Chrome.surfaceSunken.resolve(scheme).color)
                        .aspectRatio(WebNoteCard.aspect, contentMode: .fit)
                }
            }
            .padding(grid.padding.edgeInsets)
            .listRowBackground(Color.clear)
            .accessibilityLabel("Loading")
        } else if model.slots.isEmpty {
            Group {
            if model.isFiltering {
                PhoneScreenEmpty(icon: nil, title: model.filterEmptyTitle, message: "Try other words, or search everywhere from Home.")
            } else {
                PhoneScreenEmpty(icon: Self.emptyIcon(model.kind.view), title: model.empty.title, message: model.empty.message) {
                    if model.emptyOffersNewNote {
                        HStack(spacing: 8) {
                            if let newFolder = actions.newFolder {
                                WebButton("New folder", icon: .folderPlus, variant: .secondary, action: newFolder)
                            }
                            WebButton("New note", icon: .plus, variant: .primary, action: actions.newNote)
                        }
                    }
                }
            }
            }
            // (In iOS's own List: on the screen's grey, not on a card.)
            .listRowBackground(Color.clear)
        } else if model.layout == .cards {
            let arrangeable = canArrange
            LazyVGrid(columns: columns(grid), spacing: 20) {
                ForEach(shownSlots.positioned) { positioned in
                    let at = positioned.at
                    let slot = positioned.slot
                    let held = slot.row.map { drag?.id == $0.id } ?? false
                    let key = PhoneCardCellKey(slot: slot, at: at, held: held, lift: slot.row.map { liftOffset($0.id) } ?? .zero,
                                               starred: slot.row.map(model.isStarred) ?? false, selecting: model.selecting,
                                               selected: slot.row.map { model.selection.contains($0.id) } ?? false,
                                               arranging: arranging, arrangeable: arrangeable, dark: scheme == .dark)
                    // (A card whose own data didn't change isn't drawn again when the next window of rows loads.)
                    PhoneSkipCell(key) {
                    Group {
                        if let row = slot.row {
                            PhonePressable(scale: 0.97, onTap: { tap(row) }, onLongPress: model.selecting || arranging ? nil : { cardMenu(row, $0) }) {
                                WebNoteCard(model.card(row))
                                    .overlay(alignment: .topTrailing) {
                                        if model.selecting { PhoneSelectMark(on: model.selection.contains(row.id)).padding(8) }
                                    }
                            }
                            .phoneZoomSource(row.id)
                            .modifier(PhoneWiggle(on: arranging && !held, clockwise: at.isMultiple(of: 2)))
                            .scaleEffect(held && !WebMotion.reduced ? 1.06 : 1)
                            .nativeShadow(held ? .lifted : nil)
                            .offset(liftOffset(row.id))
                            .zIndex(held ? 1 : 0)
                            .onGeometryChange(for: CGRect.self) { $0.frame(in: .named(Self.grid)) } action: {
                                frames[row.id] = $0
                                // (Kept quietly otherwise: each card laid out while scrolling would draw the whole screen again.)
                                if arranging { framesMoved &+= 1 }
                            }
                            // (Only while arranging: a drag on the cards at other times keeps iOS's swipe from the screen's edge from
                            // going Back.)
                            .gesture(CardHold(enabled: arrangeable && arranging, duration: 0.2, space: Self.grid, onMove: { start, now in arrangeMoved(row, start: start, now: now) }, onEnd: drop))
                            .accessibilityAddTraits(model.selection.contains(row.id) ? .isSelected : [])
                            .accessibilityActions {
                                if arrangeable {
                                    Button("Move up") { Task { await model.run(.moveUp, on: row) } }
                                    Button("Move down") { Task { await model.run(.moveDown, on: row) } }
                                }
                            }
                        } else {
                            RoundedRectangle(cornerRadius: FoleviTokens.Radius.container, style: .continuous)
                                .fill(FoleviTokens.Chrome.surfaceSunken.resolve(scheme).color)
                                .aspectRatio(WebNoteCard.aspect, contentMode: .fit)
                        }
                    }
                    .onAppear { model.slotAppeared(slot.index) }
                    .onDisappear { model.slotDisappeared(slot.index) }
                    }
                    .equatable()
                }
            }
            .coordinateSpace(name: Self.grid)
            .padding(grid.padding.edgeInsets)
            .environment(\.webPhoneCards, true)
        } else {
            PhoneListSection {
                ForEach(model.slots) { slot in
                    let key = PhoneRowCellKey(slot: slot, starred: slot.row.map(model.isStarred) ?? false,
                                              subtitle: slot.row.map(model.subtitle) ?? "", selecting: model.selecting,
                                              selected: slot.row.map { model.selection.contains($0.id) } ?? false)
                    PhoneSkipCell(key) {
                    Group {
                        if let row = slot.row {
                            let rowView = PhonePressable(scale: 1, highlight: true, onTap: { tap(row) }, onLongPress: model.selecting ? nil : { actions.rowMenu(row, $0) }) {
                                PhoneNoteRow(row: row, starred: model.isStarred(row), subtitle: model.subtitle(row), selecting: model.selecting, selected: model.selection.contains(row.id))
                            }
                            if model.selecting {
                                rowView
                            } else {
                                let s = swipes(row)
                                PhoneSwipeRow(id: row.id, leading: s.leading, trailing: s.trailing, state: swipes) { rowView }
                            }
                        } else {
                            Color.clear.frame(height: ps("phone.list.row").height)
                        }
                    }
                    .onAppear { model.slotAppeared(slot.index) }
                    .onDisappear { model.slotDisappeared(slot.index) }
                    }
                    .equatable()
                }
            }
        }
    }

    private func columns(_ grid: WebComputedStyle) -> [GridItem] {
        // (gap-x-3.5: 14 between the two columns; gap-y-5: 20 between rows.)
        [GridItem(.flexible(), spacing: grid.gap), GridItem(.flexible(), spacing: grid.gap)]
    }

    /// The web's EMPTY table's icons (DocumentBrowser.tsx).
    static func emptyIcon(_ view: NotesListView) -> WebIcon {
        switch view {
        case .all: .files
        case .starred: .bookmark
        case .archive: .archive
        case .trash: .trash
        case .templates: .layoutTemplate
        case .unsorted: .inbox
        case .folder: .folderOpen
        case .tag: .hash
        }
    }
}

/// A note as a row (the list layout): its page glyph, the title (a star after it when starred), and when it
/// changed with its folder or "Draft" under it; 64 tall at least, the hairline from the text.
/// A built-in template: its pastel tile, the name over what it's for; a tap makes a note from it (the web's phone
/// row in DocumentBrowser: TemplateTile, the name at Body, the description at Subheadline in the muted ink).
struct PhoneTemplateRow: View {
    let template: BuiltInTemplate
    let action: () -> Void
    @Environment(\.colorScheme) private var scheme
    @Environment(\.phoneRowGrouped) private var grouped

    var body: some View {
        Button(action: action) {
            HStack(spacing: 12) {
                WebTemplateTile(name: template.icon)
                VStack(alignment: .leading, spacing: 1) {
                    Text(template.name).webText(.role(.body)).lineLimit(1)
                        .foregroundStyle(WebStyles.vars["color-ink"]?.resolve(scheme).color ?? .primary)
                    Text(template.description).webText(.role(.subheadline)).lineLimit(2)
                        .foregroundStyle(WebStyles.vars["color-ink-muted"]?.resolve(scheme).color ?? .secondary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.vertical, 10)
            .padding(.leading, grouped ? PhoneRowGroupMetrics.leading : 20)
            .padding(.trailing, grouped ? PhoneRowGroupMetrics.trailing : 16)
            .contentShape(Rectangle())
        }
        .buttonStyle(PhonePressableStyle(scale: 1, highlight: true))
        .accessibilityLabel("New note from \(template.name)")
        .accessibilityHint(template.description)
    }
}

struct PhoneNoteRow: View {
    let row: NoteRow
    let starred: Bool
    let subtitle: String
    var selecting = false
    var selected = false
    @Environment(\.colorScheme) private var scheme
    @Environment(\.phoneRowGrouped) private var grouped

    private func ps(_ id: String) -> WebComputedStyle { WebStyles.named(id).resolve(scheme) }

    var body: some View {
        let r = ps("phone.list.row")
        let body = ps("phone.list.body")
        let title = ps("phone.list.title")
        let sub = ps("phone.list.sub")
        HStack(spacing: r.gap) {
            if selecting {
                PhoneSelectCircle(on: selected)
            } else {
                PhoneNoteGlyph(folderColorId: row.folder?.color, template: row.kind == "template")
            }
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text(row.title.isEmpty ? "Untitled" : row.title).webText(title.text).lineLimit(1)
                        .foregroundStyle(title.color.color)
                    if starred {
                        WebIconView(.bookmark, size: 13).foregroundStyle(sub.color.color)
                            .accessibilityLabel("Bookmarked")
                    }
                }
                Text(subtitle).webText(sub.text).lineLimit(1).foregroundStyle(sub.color.color)
            }
            .padding(.vertical, body.padding.top)
            .frame(maxWidth: .infinity, minHeight: body.height, alignment: .leading)
            .overlay(alignment: .bottom) { PhoneRowHairlineView() }
        }
        .padding(.leading, grouped ? PhoneRowGroupMetrics.leading : r.padding.left)
        .padding(.trailing, grouped ? PhoneRowGroupMetrics.trailing : r.padding.right)
        .contentShape(Rectangle())
    }
}

/// A tap and a long press on the same thing (a card, a row): pressed it shrinks (cards) or takes the press fill
/// (rows); held, `onLongPress` gets its frame on screen for the menu to come out of.
struct PhonePressable<Content: View>: View {
    var scale: CGFloat = 0.97
    var highlight = false
    let onTap: () -> Void
    let onLongPress: ((CGRect) -> Void)?
    @ViewBuilder let content: () -> Content
    @State private var pressed = false
    /// Counts touches down and up, so a press shown late belongs to the touch still down.
    @State private var pressGeneration = 0
    /// Where it is on screen, for a long press's menu; kept out of the view's state, which would draw it again each
    /// frame of a scroll for something only a press reads.
    @State private var place = PhonePressPlace()
    @Environment(\.colorScheme) private var scheme
    @Environment(\.phoneMenus) private var menus

    var body: some View {
        if let menus, let onLongPress {
            // The native look: a tap opens, a long press lifts the card into iOS's own context menu.
            Button(action: onTap) { content() }
                .buttonStyle(PhonePressableStyle(scale: scale, highlight: highlight))
                .hoverEffect(highlight ? .highlight : .lift)
                .phoneContextMenu(menus) { onLongPress(.zero) }
        } else {
            drawnBody
        }
    }

    private var drawnBody: some View {
        content()
            .background {
                if highlight && pressed { WebStyles.vars["liquid-press"]?.resolve(scheme).color ?? Color.black.opacity(0.06) }
            }
            .scaleEffect(pressed && !WebMotion.reduced ? scale : 1)
            .animation(.easeOut(duration: pressed ? 0 : 0.15), value: pressed)
            // (An iPad's pointer: a row lights up under it, a card lifts. IPAD-21.)
            .hoverEffect(highlight ? .highlight : .lift)
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { place.frame = $0 }
            .onTapGesture(perform: onTap)
            .onLongPressGesture(minimumDuration: 0.45) {
                guard let onLongPress else { return }
                #if canImport(UIKit)
                UIImpactFeedbackGenerator(style: .medium).impactOccurred()
                #endif
                // (A moment later: a menu opened in the same update as the press ending can be lost.)
                let at = place.frame
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { onLongPress(at) }
            } onPressingChanged: { down in
                // (As UIKit's scroll views delay a touch: the press shows only once the finger has stayed 80 ms, so
                // a touch that turns into a scroll never dips the card or flashes the row. IPHONE-03.)
                pressGeneration += 1
                guard down else { pressed = false; return }
                let generation = pressGeneration
                DispatchQueue.main.asyncAfter(deadline: .now() + PhonePress.delay) {
                    if generation == pressGeneration { pressed = true }
                }
            }
            .accessibilityAddTraits(.isButton)
            .accessibilityAction(named: "More actions") { onLongPress?(place.frame) }
    }
}

/// A card's or row's press in the native look: the card shrinks a little, a row takes the press fill.
struct PhonePressableStyle: ButtonStyle {
    let scale: CGFloat
    let highlight: Bool
    @Environment(\.colorScheme) private var scheme

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .background {
                if highlight && configuration.isPressed { WebStyles.vars["liquid-press"]?.resolve(scheme).color ?? Color.black.opacity(0.06) }
            }
            .pressDip(configuration.isPressed, scale: scale)
            .contentShape(Rectangle())
    }
}

/// A cell drawn only when its key changes: the list's body runs again when any window of rows loads, and every
/// card on screen ran its body with it (inline closures can't be compared). Everything the cell shows is in the key.
struct PhoneSkipCell<Key: Equatable, Content: View>: View, Equatable {
    let key: Key
    let content: () -> Content

    init(_ key: Key, @ViewBuilder content: @escaping () -> Content) {
        self.key = key
        self.content = content
    }

    var body: some View { content() }

    nonisolated static func == (a: Self, b: Self) -> Bool { a.key == b.key }
}

/// What a card in the grid shows.
struct PhoneCardCellKey: Equatable {
    let slot: NoteSlot
    let at: Int
    let held: Bool
    let lift: CGSize
    let starred: Bool
    let selecting: Bool
    let selected: Bool
    let arranging: Bool
    let arrangeable: Bool
    let dark: Bool
}

/// What a row in the list shows.
struct PhoneRowCellKey: Equatable {
    let slot: NoteSlot
    let starred: Bool
    let subtitle: String
    let selecting: Bool
    let selected: Bool
}

/// A pressable's place on screen (a box, so writing it doesn't redraw).
final class PhonePressPlace {
    var frame: CGRect = .zero
}

/// Each card's frame in the grid (a box, so writing it doesn't redraw).
final class PhoneCardFrames {
    private var frames: [String: CGRect] = [:]
    subscript(id: String) -> CGRect? {
        get { frames[id] }
        set { frames[id] = newValue }
    }
}

/// The Home Screen's wiggle while cards are being arranged: a slight tilt to and fro, every other card the other
/// way. Reduce Motion: still.
struct PhoneWiggle: ViewModifier {
    let on: Bool
    let clockwise: Bool

    func body(content: Content) -> some View {
        // (Drawn from the clock, not a repeating animation, so it stops level the moment it's off.)
        let still = !on || WebMotion.reduced
        TimelineView(.animation(paused: still)) { t in
            let swing = sin(t.date.timeIntervalSinceReferenceDate * .pi / 0.14) * 0.8 * (clockwise ? 1 : -1)
            content.rotationEffect(.degrees(still ? 0 : swing))
        }
    }
}

/// SelectMark: the check on a card in Select mode, a 28 pt disc in its corner.
struct PhoneSelectMark: View {
    let on: Bool
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        ZStack {
            Circle().fill(on ? FoleviTokens.Chrome.heading.resolve(scheme).color : Color.white.opacity(0.85))
            if on {
                WebIconView(.check, size: 16, strokeWidth: 3).foregroundStyle(FoleviTokens.Chrome.canvas.resolve(scheme).color)
            } else {
                Circle().strokeBorder(Color.black.opacity(0.25), lineWidth: 1.5)
            }
        }
        .frame(width: 28, height: 28)
        .nativeShadow(.raised)
        .animation(.easeOut(duration: 0.15), value: on)
    }
}

/// SelectCircle: a row's ring in Select mode (iOS's own: empty, or filled with a tick).
struct PhoneSelectCircle: View {
    let on: Bool
    @Environment(\.colorScheme) private var scheme
    var body: some View {
        ZStack {
            if on {
                Circle().fill(FoleviTokens.Chrome.heading.resolve(scheme).color)
                WebIconView(.check, size: 14, strokeWidth: 3).foregroundStyle(FoleviTokens.Chrome.canvas.resolve(scheme).color)
            } else {
                Circle().strokeBorder(FoleviTokens.Chrome.lineStrong.resolve(scheme).color, lineWidth: 1.5)
            }
        }
        .frame(width: 22, height: 22)
        .frame(width: 28, height: 28)
        .animation(.easeOut(duration: 0.15), value: on)
    }
}

/// Add tag (useSelectionActions' dialog): "Pick a tag for 2 notes.", then the space's tags as rows, each with its
/// coloured #; with no tags yet, where tags are added.
struct PhoneAddTagSheet: View {
    let tags: [TagRow]
    let count: Int
    let close: () -> Void
    let pick: (TagRow) -> Void
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        PhoneSheetPanel(title: "Add tag", description: "Pick a tag for \(count == 1 ? "1 note" : "\(count.formatted()) notes").", close: close) {
            if tags.isEmpty {
                Text("No tags yet. Add tags to a note from its Info panel.")
                    .webText(.role(.subheadline))
                    .foregroundStyle(FoleviTokens.Chrome.inkMuted.resolve(scheme).color)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 20)
                    .padding(.vertical, 16)
            } else {
                PhoneRowGroup("Tags") {
                    ForEach(tags, id: \.id) { tag in
                        PhoneListRow(tag.name, chevron: false, action: { pick(tag) }) {
                            PhoneRowGlyph(.hash).foregroundStyle(PhoneHomeContent.tagColor(tag.color, scheme).color)
                        }
                        .phoneRowSeparator(tag.id != tags.last?.id)
                    }
                }
                .padding(.vertical, 8)
            }
        }
    }
}

/// SelectBar: Select mode's bar in the tab bar's place and shape, what to do with the picked notes.
struct PhoneSelectBar: View {
    let actions: [BulkAction]
    let count: Int
    let run: (BulkAction) -> Void
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        GeometryReader { geo in
            let bottom = geo.safeAreaInsets.bottom
            HStack(spacing: 0) {
                ForEach(actions) { a in
                    Button { run(a) } label: {
                        VStack(spacing: 2) {
                            WebIconView(Self.icon(a), size: 22)
                            Text(a.title).webText(.role(.caption2, weight: 500)).lineLimit(1)
                        }
                        .foregroundStyle((a.destructive ? FoleviTokens.Chrome.destructive : FoleviTokens.Chrome.heading).resolve(scheme).color)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .contentShape(Capsule())
                    }
                    .buttonStyle(GlassPressStyle())
                    .disabled(count == 0)
                    .opacity(count == 0 ? 0.35 : 1)
                }
            }
            .padding(4)
            .frame(height: 64)
            .liquidGlass()
            .padding(.horizontal, 16)
            .padding(.bottom, max(10, bottom - 10))
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
            .ignoresSafeArea(edges: .bottom)
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Selected notes")
    }

    static func icon(_ a: BulkAction) -> WebIcon {
        switch a {
        case .move: .folderInput
        case .copy: .copyPlus
        case .star: .bookmark
        case .unstar: .bookmarkOff
        case .tags: .hash
        case .archive: .archive
        case .unarchive: .archiveRestore
        case .trash, .deleteForever, .deleteFolders: .trash
        case .openTabs: .appWindow
        case .color: .palette
        case .restore: .undo2
        }
    }
}
#endif
