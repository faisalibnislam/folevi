// A note in the iOS rebuild's frame (docs/IOS_REBUILD_PLAN.md, I1): the Page View (today's app's one web view,
// the engine and the note editor) full screen under the web's note bars drawn natively (FoleviDesign's
// PhoneNoteTopBar, PhoneNoteToolBars and PhoneKeyboardBar). The page draws the note's content only; the bars'
// room goes to it as `insets`, so the content and the caret stay clear of them. The page's tool panels (Format,
// Insert, Style, Comments, Foli AI) are still the page's own sheets.
import SwiftUI
import UIKit
import WebKit
import FoleviDesign
import FoleviEngine
import FoleviPhone
import FoleviScreens

struct RebuildNoteScreen: View {
    let noteId: String
    let model: PhoneModel
    let pageHost: PageViewHost
    let frame: PhoneFrameModel
    let menus: PhoneMenus
    @State private var scrolled: CGFloat = 0
    @State private var titleFoot: CGFloat = 72
    @State private var askingLink = false
    @State private var linkText = ""
    /// The address typed wasn't one: said in the question, asked again with what was typed.
    @State private var linkRefused = false
    /// Writing when a sheet or a question came over the note: the caret and the keyboard come back after it.
    @State private var resumeWriting = false
    /// What to ask once the Format sheet has gone (two things can't be presented at once).
    @State private var linkAfterSheet = false
    /// How much of the note the Format sheet covers: the line being formatted stays above it.
    @State private var formatHeight: CGFloat = 0
    @State private var safe = EdgeInsets()
    /// Format, Insert, Style or Comments, drawn natively in a sheet (Foli AI is still the page's own).
    @State private var nativeTool: PhoneNoteTool?
    /// The note's flashcards (`reviews { noteId }`), for the menu's "Review 3 cards in this note".
    @State private var reviews: ValueStore<ReviewsValue>?
    /// iPhone Duo's side bars (PhoneSideBars): the note's buttons are iOS's toolbar items, in that column.
    @Environment(\.phoneSideBars) private var sideColumn
    /// The note's buttons are iOS's toolbar items (iPhone Duo; PhoneSideBars).
    @Environment(\.phoneSystemNoteBars) private var sideBars
    /// The frame draws this note's bottom bars (PhoneNoteBarsSlot), not the page.
    @Environment(\.phoneNoteBarsInFrame) private var barsInFrame
    /// The window is regular width: the note sits beside its list, with no Back of its own.

    var body: some View {
        let meta = model.noteMeta[noteId]
        // Until the page knows the note, its tools stay as for an editable note rather than flicker.
        let canEdit = meta.map { $0.found ? $0.canEdit : true } ?? true
        let editing = model.editing && model.shownNote == noteId
        let panel = model.editorPanel
        // Focus Mode, or a block open full screen on the page (a mind map, a chart): the page alone, no bars.
        let immersive = model.editorState?.focus == true
        ZStack(alignment: .bottom) {
            // Under the status bar and the home indicator; not under what sits at its sides (iPhone Duo's sidebar
            // and side bars), so the text never runs under them.
            NotePage(noteId: noteId, model: model, pageHost: pageHost, scrolled: $scrolled, titleFoot: $titleFoot)
                .ignoresSafeArea(edges: .vertical)
            if !immersive, !sideBars {
            PhoneNoteTopBar(
                title: meta?.title ?? "",
                place: place(meta),
                writing: editing,
                canShare: meta.map { $0.found && $0.access != "read" } ?? true,
                shared: false,
                scrolled: scrolled,
                titleFoot: titleFoot,
                page: NotePageTones.shared.pages[noteId],
                back: back,
                openPlace: openPlace,
                share: { model.router?.share(noteId: noteId) },
                more: { showMenu(from: $0, meta: meta) },
                done: done
            )
            .frame(maxHeight: .infinity, alignment: .top)
            .transition(.opacity)
            }
            if immersive {
            } else if editing || model.keyboardLeaving, panel == nil, canEdit {
                PhoneKeyboardBar(state: PhoneKeyboardBarState(block: model.editorState?.block, link: model.editorState?.link ?? false, undo: model.editorState?.undo ?? false, redo: model.editorState?.redo ?? false, marks: Set((model.editorState?.marks ?? []).map(\.rawValue)), selecting: model.editorState?.selecting ?? false, inText: model.editorState?.inText ?? true), aiOn: model.aiOn, run: run)
                    .notePageAppearance(NotePageTones.shared.pages[noteId])
                    .transition(.opacity)
            } else if !model.keyboardVisible, !model.keyboardLeaving, panel == nil, !sideBars, !barsInFrame {
                PhoneNoteToolBars(open: nativeTool ?? panel.flatMap { PhoneNoteTool(rawValue: $0.rawValue) }, canEdit: canEdit, aiOn: model.aiOn) { toggle($0) }
                    .notePageAppearance(NotePageTones.shared.pages[noteId])
                    .padding(.bottom, max(10, safe.bottom - 10))
                    .ignoresSafeArea(.container, edges: .bottom)
                    .transition(.opacity.animation(.easeOut(duration: 0.16).delay(0.05)))
            }
        }
        .animation(.easeOut(duration: 0.12), value: editing)
        // The bars the frame draws for this note (PhoneNoteBarsSlot): what they show, and a tool's tap.
        .onChange(of: frameBars(meta: meta, canEdit: canEdit, editing: editing, panel: panel, immersive: immersive), initial: true) { _, bars in
            if let bars { PhoneNoteBarsSlot.shared.set(bars) { toggle($0) } }
        }
        .onAppear {
            if let bars = frameBars(meta: meta, canEdit: canEdit, editing: editing, panel: panel, immersive: immersive) {
                PhoneNoteBarsSlot.shared.set(bars) { toggle($0) }
            }
        }
        .onDisappear { PhoneNoteBarsSlot.shared.clear(noteId) }
        .toolbar {
            if sideBars, !immersive {
                sideBarItems(meta: meta, canEdit: canEdit, editing: editing, panel: panel)
            }
        }
        // Writing is the task here: the tab bar minimizes before the note's tools go into the overflow menu.
        .modifier(PrefersToolbarItems())
        .background(FoleviTokens.Chrome.canvas.color)
        .onGeometryChange(for: EdgeInsets.self) { $0.safeAreaInsets } action: { safe = $0 }
        .onChange(of: insets) { _, i in sendInsets(i) }
        // (For taking the keyboard back after iPhone Duo folds or unfolds mid-sentence: NotePageSlot.)
        .onChange(of: immersive, initial: true) { _, on in NotePageRegistry.controller(for: noteId).drawing = on }
        .onChange(of: editing, initial: true) { _, e in
            NotePageRegistry.controller(for: noteId).writing = e
        }
        // The page loaded again (iOS ended its process while the app was away) has forgotten the bars' room: said
        // again once the note is back, or the title sat under the top bar until the keyboard was next raised.
        .onChange(of: model.isReady(noteId)) { _, ready in if ready { sendInsets(insets) } }
        .onAppear {
            pageHost.adopt(by: NotePageRegistry.controller(for: noteId))
            model.show(noteId)
            if reviews == nil { reviews = model.client.watch(.reviews(noteId: noteId)) }
            KeyboardBridge.shared.setInteractiveDismiss(true)
            sendInsets(insets)
            // FOLEVI_REBUILD_SHEET=format or insert: that tool's sheet once the note is up (headless checks).
            if let t = ProcessInfo.processInfo.environment["FOLEVI_REBUILD_SHEET"].flatMap(PhoneNoteTool.init(rawValue:)) {
                DispatchQueue.main.asyncAfter(deadline: .now() + 2) { nativeTool = t }
            }
            // FOLEVI_REBUILD_EDIT=style: a theme and a page colour through the engine, as the Style sheet sends them.
            if ProcessInfo.processInfo.environment["FOLEVI_REBUILD_EDIT"] == "style" {
                Task {
                    try? await Task.sleep(for: .seconds(3))
                    var paper = NoteStyleSetArgs(id: noteId)
                    paper.sheet = .set("paper")
                    _ = try? await model.client.command(.noteThemeSet(id: noteId, theme: "art-01"))
                    try? await Task.sleep(for: .seconds(1))
                    _ = try? await model.client.command(Commands.NoteStyleSet(paper))
                }
            }
            // FOLEVI_REBUILD_EDIT=1: an insert and a format.set through the engine, as the sheets send them.
            if ProcessInfo.processInfo.environment["FOLEVI_REBUILD_EDIT"] == "1" {
                Task {
                    try? await Task.sleep(for: .seconds(3))
                    var center = FormatSetArgs()
                    center.align = .center
                    center.textStyle = .subtitle
                    _ = try? await model.client.editor(.focus)
                    _ = try? await model.client.editor(.insert(kind: "quick-table-2x3"))
                    _ = try? await model.client.editor(.insert(kind: "text"))
                    _ = try? await model.client.editor(EditorCommands.FormatSet(center))
                }
            }
        }
        // Half the screen: the text being formatted stays in sight over it (as tall as its content, it hid the note).
        .phoneSheet(isPresented: Binding(get: { nativeTool == .format }, set: { if !$0 { nativeTool = nil } }), size: .medium, onDismiss: formatClosed) {
            PhoneSheetPanel(title: "Format", close: { nativeTool = nil }) {
                PhoneFormatSheetContent(state: formatState) { runFormat($0) }
            }
            // (Dragged up it covers the note, and the note stays where it is.)
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { if formatHeight == 0 || $0 < formatHeight { formatHeight = $0 } }
        }
        .phoneSheet(isPresented: Binding(get: { nativeTool == .insert }, set: { if !$0 { nativeTool = nil } }), size: .fit, onDismiss: backToWriting) {
            PhoneSheetPanel(title: "Insert", close: { nativeTool = nil }) {
                PhoneInsertSheetContent(scanner: DocumentScanner.cameraAvailable, stockPhotos: model.session.value?.mode != .local) { kind in
                    UIImpactFeedbackGenerator(style: .light).impactOccurred()
                    // (What was added takes the caret itself, or asks for a file: not brought back under it.)
                    resumeWriting = false
                    model.editor(.insert(kind: kind))
                    // The sheet steps aside to show what was added, as the web's does.
                    nativeTool = nil
                }
            }
        }
        .phoneSheet(isPresented: Binding(get: { nativeTool == .style }, set: { if !$0 { nativeTool = nil } }), size: .medium) {
            NoteStyleSheet(noteId: noteId, model: model) { nativeTool = nil }
        }
        .phoneSheet(isPresented: Binding(get: { nativeTool == .comments }, set: { if !$0 { nativeTool = nil } }), size: .medium) {
            PhoneSheetPanel(title: "Comments", close: { nativeTool = nil }) {
                PhoneCommentsSheetContent(state: commentsState) { runComments($0) }
            }
        }
        .alert(model.editorState?.link == true ? "Edit link" : "Add link", isPresented: $askingLink) {
            TextField("Paste or type a link", text: $linkText)
                .textInputAutocapitalization(.never)
                .keyboardType(.URL)
            Button("Cancel", role: .cancel) { backToWriting() }
            // (Left empty, Update changes nothing. Taking the link away is its own button.)
            if model.editorState?.link == true {
                Button("Remove link", role: .destructive) {
                    model.editor(.link(href: nil))
                    backToWriting()
                }
            }
            Button(model.editorState?.link == true ? "Update" : "Link") { setLink(linkText.trimmingCharacters(in: .whitespacesAndNewlines)) }
        } message: {
            if linkRefused { Text("That doesn’t look like a web address.") }
        }
    }

    /// The bars' room over the page (points): the top bar; at the bottom the keyboard and the bar on it while
    /// writing, else the floating tool bars. With the bars hidden (Focus Mode, a block open full screen) only the
    /// status bar and the home indicator: a full canvas's tools sit right under the status bar, not a bar lower.
    private var insets: [Double] {
        let immersive = model.editorState?.focus == true
        // (The bar's buttons end 48 under the status bar; the note starts 16 below them, not right against them.
        // With iOS's bars at the side nothing sits over the note but the status bar and the home indicator.)
        let top = immersive ? safe.top : sideBars ? safe.top + 16 : safe.top + 64
        let bottom: CGFloat = nativeTool == .format && formatHeight > 0 ? formatHeight + safe.bottom + 8 : model.keyboardVisible ? model.keyboardOverlap + 48 + 8 : immersive ? safe.bottom : sideBars ? safe.bottom + 16 : max(10, safe.bottom - 10) + 60 + 8
        return [Double(top.rounded()), Double(bottom.rounded())]
    }

    private func sendInsets(_ i: [Double]) {
        guard model.shownNote == noteId, i.count == 2 else { return }
        model.editor(.insets(top: i[0], bottom: i[1]))
    }

    private func place(_ meta: NoteMeta?) -> PhoneNotePlace? {
        guard let meta else { return nil }
        if let parent = meta.breadcrumbs.last { return .parent(title: parent.title) }
        if let folder = meta.folder { return .folder(name: folder.name, colorId: folder.color) }
        return meta.space == nil && meta.found ? .shared : .drafts
    }

    private func back() {
        // Back while writing: the keyboard goes first (what was typed is saved as always).
        if model.keyboardVisible { done() }
        frame.back()
    }

    private func done() {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        model.editor(.dismissKeyboard)
        pageHost.pageView.endEditing(true)
    }

    private func openPlace() {
        let meta = model.noteMeta[noteId]
        if let parent = meta?.breadcrumbs.last {
            frame.open(.note(parent.id))
        } else if let folder = meta?.folder {
            frame.open(.folder(folder.id))
        } else {
            frame.open(.notes(.unsorted))
        }
    }

    /// The caret and the keyboard back in the note after a sheet or a question that came up while writing. (The page
    /// view lost first responder to it: the editor's focus alone brings no keyboard.)
    private func backToWriting() {
        guard resumeWriting, model.shownNote == noteId else { return }
        resumeWriting = false
        pageHost.pageView.becomeFirstResponder()
        model.editor(.focus)
    }

    private func formatClosed() {
        formatHeight = 0
        // (The room the sheet took moved the note: the bar on top follows where it is now.)
        PageScroll.shared.ask(pageHost.pageView)
        if linkAfterSheet {
            linkAfterSheet = false
            askLink()
        } else {
            backToWriting()
        }
    }

    /// Asks for the link's address, starting from the one it has.
    private func askLink(typed: String? = nil) {
        linkRefused = typed != nil
        linkText = typed ?? model.editorState?.linkHref ?? ""
        askingLink = true
    }

    /// Once the question on screen has closed: one asked for before that is dropped by iOS.
    private func questionGone() async {
        for _ in 0..<60 where RebuildFrameController.current?.presentedViewController != nil {
            try? await Task.sleep(for: .milliseconds(30))
        }
    }

    private func setLink(_ href: String) {
        guard !href.isEmpty else { return backToWriting() }
        Task {
            do {
                _ = try await model.client.editor(.link(href: href))
                backToWriting()
            } catch let f as EngineFailure where f.bridgeCode == .invalidArgs {
                await questionGone()
                askLink(typed: href)
            } catch {
                model.toast("Couldn’t add the link. Try again.", tone: .error)
                backToWriting()
            }
        }
    }

    private func toggle(_ tool: PhoneNoteTool) {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
        if tool != .ai {
            nativeTool = nativeTool == tool ? nil : tool
            return
        }
        guard let panel = EditorPanel(rawValue: tool.rawValue) else { return }
        if model.editorPanel == panel { model.editor(.panelClose) } else { model.editor(.panelOpen(panel: panel)) }
    }

    private func run(_ key: PhoneKeyboardKey) {
        UISelectionFeedbackGenerator().selectionChanged()
        switch key {
        case .insert:
            resumeWriting = true
            nativeTool = .insert
        case .format:
            resumeWriting = true
            nativeTool = .format
        case .ai: model.editor(.panelOpen(panel: .ai))
        case .todo: model.editor(.format(block: .todo))
        case .indent: model.editor(.indent)
        case .outdent: model.editor(.outdent)
        case .link:
            resumeWriting = true
            askLink()
        case .mention: model.editor(.insert(kind: "mention"))
        case .image: model.editor(.insert(kind: "image"))
        case .unlink: model.editor(.link(href: nil))
        case .bold: model.editor(.format(mark: .bold))
        case .italic: model.editor(.format(mark: .italic))
        case .underline: model.editor(.format(mark: .underline))
        case .strike: model.editor(.format(mark: .strike))
        case .highlight: model.editor(.format(mark: .highlight))
        case .code: model.editor(.format(mark: .code))
        case .undo: model.editor(.undo)
        case .redo: model.editor(.redo)
        case .hide: done()
        }
    }

    /// The note's comment threads for the Comments sheet (`note.tools`, revision 22's thread comments).
    private var commentsState: PhoneCommentsState {
        var st = PhoneCommentsState()
        guard let c = model.noteTools[noteId]?.comments else {
            st.loaded = false
            st.available = model.session.value?.mode != .local
            return st
        }
        st.available = c.available
        st.loaded = c.loaded
        st.canComment = c.canComment
        st.threads = c.threads.map { t in
            PhoneCommentsState.Thread(
                id: t.id, blockId: t.blockId, anchor: t.anchor, author: t.author, avatarUrl: t.avatarUrl, text: t.text, deleted: t.deleted, replies: t.replies,
                resolved: t.status == .resolved, resolvedBy: t.resolvedBy, unread: t.unread, lastActivityAt: Date(timeIntervalSince1970: Double(t.lastActivityAt) / 1000), waiting: t.waiting,
                comments: t.comments.map { PhoneCommentsState.Comment(id: $0.id, author: $0.author, avatarUrl: $0.avatarUrl, text: $0.text, deleted: $0.deleted, createdAt: Date(timeIntervalSince1970: Double($0.createdAt) / 1000)) },
                canResolve: t.canResolve, canDelete: t.canDelete
            )
        }
        return st
    }

    private func runComments(_ action: PhoneCommentsAction) {
        switch action {
        case .create(let text): model.perform { _ = try await model.client.command(.commentCreate(noteId: noteId, text: text)) }
        case .reply(let id, let text): model.perform { _ = try await model.client.command(.commentReply(threadId: id, text: text)) }
        case .open(let id):
            // A thread on a line opens in the note, under its line.
            nativeTool = nil
            model.editor(.threadOpen(threadId: id))
        case .resolve(let id, let on): model.perform { _ = try await model.client.command(.commentResolve(threadId: id, resolved: on)) }
        case .read(let id, let on): model.perform { _ = try await model.client.command(.commentRead(threadId: id, read: on)) }
        case .delete(let id): model.perform { _ = try await model.client.command(.commentDeleteThread(threadId: id)) }
        case .copyLink(let id):
            UIPasteboard.general.string = "https://app.folevi.com/d/\(noteId)#comment-\(id)"
            model.toast("Link copied")
        }
    }

    /// The line at the caret for the Format sheet (`editor.state` with its `format`, revision 21).
    private var formatState: PhoneFormatState {
        var f = PhoneFormatState()
        guard let s = model.editorState else { return f }
        f.canEdit = s.canEdit
        f.block = s.block
        f.marks = Set(s.marks.map(\.rawValue))
        f.link = s.link
        if let fmt = s.format {
            f.textStyle = fmt.textStyle?.rawValue
            f.textColor = fmt.textColor
            f.highlight = fmt.highlight
            f.align = fmt.align.rawValue
            f.group = fmt.group.rawValue
            f.decoration = fmt.decoration
            f.calloutTone = fmt.calloutTone?.rawValue
            f.codeLanguage = fmt.codeLanguage
            f.blockTools = fmt.blockTools
        }
        return f
    }

    private func runFormat(_ action: PhoneFormatAction) {
        UISelectionFeedbackGenerator().selectionChanged()
        var a = FormatSetArgs()
        switch action {
        case .mark(let m):
            if let mark = EditorMark(rawValue: m) { model.editor(.format(mark: mark)) }
            return
        case .block(let b):
            if let block = EditorBlock(rawValue: b) { model.editor(.format(block: block)) }
            return
        case .indent: return model.editor(.indent)
        case .outdent: return model.editor(.outdent)
        case .link:
            linkAfterSheet = true
            nativeTool = nil
            return
        case .removeLink: return model.editor(.link(href: nil))
        case .textStyle(let t): a.textStyle = TextStyleName(rawValue: t)
        case .group(let g): a.group = FormatSetArgs.Group(rawValue: g)
        case .align(let al): a.align = BlockAlign(rawValue: al)
        case .textColor(let c): a.textColor = c.map { .set($0) } ?? .clear
        case .highlight(let h): a.highlight = h.map { .set($0) } ?? .clear
        case .decoration(let d): a.decoration = d.map { .set($0) } ?? .clear
        case .clear: a.clear = true
        case .calloutTone(let t): a.calloutTone = CalloutTone(rawValue: t)
        case .codeLanguage(let l): a.codeLanguage = l
        }
        model.editor(EditorCommands.FormatSet(a))
    }

    /// "…": the note's actions, as the web's note page lists them (NoteMenuPlan: DocumentView's useDocumentActions
    /// in noteMenu.tsx's groups, Restore and Delete permanently for a note in Trash), in Folevi's menu. A group of
    /// two or more opens as its own menu in the same place, under its name.
    private func showMenu(from anchor: CGRect, meta: NoteMeta?) {
        let state = model.editorState?.noteId == noteId ? model.editorState?.menu : nil
        let reviewCards: Int? = reviews?.value.flatMap { $0.found && $0.total > 0 ? $0.due + $0.new : nil }
        let input = NoteMenuPlan.Input(meta: meta, menu: state, reviewCards: reviewCards, graph: model.session.value?.capabilities.graph == true)
        var entries: [PhoneMenuEntry] = []
        for (i, section) in NoteMenuPlan.sections(input).enumerated() {
            if i > 0 { entries.append(PhoneMenuEntry(.separator(i))) }
            for row in section {
                switch row {
                case .item(let item):
                    entries.append(entry(item))
                case .submenu(let group, let items) where PhoneNotesListScreen.nativeSearch:
                    // The native look: iOS's own nested menu.
                    entries.append(PhoneMenuEntry(.item(group.rawValue, icon: Self.icon(group), id: "group:\(group.rawValue)"), children: items.map(entry)))
                case .submenu(let group, let items):
                    entries.append(PhoneMenuEntry(.item(group.rawValue, icon: Self.icon(group), id: "group:\(group.rawValue)")) { [menus] in
                        // (After this menu has gone: the group's own grows out of the same place.)
                        DispatchQueue.main.async {
                            menus.show([PhoneMenuEntry(.heading(group.rawValue))] + items.map(entry), from: anchor, side: .bottom, align: .end)
                        }
                    })
                }
            }
        }
        menus.show(entries, from: anchor, side: .bottom, align: .end)
    }

    /// What the frame's bars for this note show (nil where the page draws its own, or iOS's bars are used): hidden
    /// while the keyboard's bar, a panel or Focus Mode takes their place.
    private func frameBars(meta: NoteMeta?, canEdit: Bool, editing: Bool, panel: EditorPanel?, immersive: Bool) -> PhoneNoteBarsSlot.Bars? {
        guard barsInFrame, !sideBars else { return nil }
        let shown = !immersive && !(editing && panel == nil && canEdit) && !model.keyboardVisible && panel == nil
        return PhoneNoteBarsSlot.Bars(noteId: noteId, open: nativeTool ?? panel.flatMap { PhoneNoteTool(rawValue: $0.rawValue) }, canEdit: canEdit, aiOn: model.aiOn, page: NotePageTones.shared.pages[noteId], shown: shown)
    }

    /// The note's buttons as iOS's toolbar items, where iOS puts bars in a column at the side (iPhone Duo; the
    /// owner, 2026-11-19, and Apple's order for that column): Back, Done while writing (pinned), the note's place
    /// and Share; then the tools, kept in sight longest; the note's menu in iOS's own overflow menu. Each has a
    /// title and an icon, so it takes its place in the column and shows both in the overflow menu.
    @ToolbarContentBuilder
    private func sideBarItems(meta: NoteMeta?, canEdit: Bool, editing: Bool, panel: EditorPanel?) -> some ToolbarContent {
        if #available(iOS 27.1, *) {
            if editing {
                ToolbarItem(placement: .topBarPinnedTrailing) {
                    Button(action: done) { Label { Text("Done") } icon: { WebIcon.check.image(size: 20, strokeWidth: 2.4) } }
                }
            }
            ToolbarItemGroup(placement: .primaryAction) {
                if let place = place(meta) {
                    Button(action: openPlace) { Label { Text(Self.label(place)) } icon: { Self.icon(place).image(size: 20) } }
                }
                if meta.map({ $0.found && $0.access != "read" }) ?? true {
                    Button { model.router?.share(noteId: noteId) } label: { Label { Text("Share") } icon: { WebIcon.share.image(size: 20, strokeWidth: 1.9) } }
                }
            }
            ToolbarItemGroup(placement: sideColumn ? .bottomBar : .primaryAction) {
                Button { toggle(.comments) } label: { Label { Text("Comments") } icon: { WebIcon.messageCircle.image(size: 21) } }
                if canEdit {
                    Button { toggle(.style) } label: { Label { Text("Style") } icon: { WebIcon.paintbrush.image(size: 20, strokeWidth: 1.85) } }
                    Button { toggle(.format) } label: { Label { Text("Format") } icon: { WebIcon.type.image(size: 21) } }
                }
                if model.aiOn {
                    Button { toggle(.ai) } label: { Label { Text("Foli AI") } icon: { AiMarkImage.image(size: 22) } }
                }
                if canEdit {
                    Button { toggle(.insert) } label: { Label { Text("Insert") } icon: { WebIcon.plus.image(size: 21, strokeWidth: 2.4) } }
                }
            }
            .visibilityPriority(.high)
            ToolbarOverflowMenu { menuItems(meta: meta) }
        }
    }

    /// The note's menu (NoteMenuPlan, the same rows as its "…" elsewhere) as iOS menu items, for the overflow menu.
    @ViewBuilder
    private func menuItems(meta: NoteMeta?) -> some View {
        let state = model.editorState?.noteId == noteId ? model.editorState?.menu : nil
        let reviewCards: Int? = reviews?.value.flatMap { $0.found && $0.total > 0 ? $0.due + $0.new : nil }
        let input = NoteMenuPlan.Input(meta: meta, menu: state, reviewCards: reviewCards, graph: model.session.value?.capabilities.graph == true)
        let sections = NoteMenuPlan.sections(input)
        ForEach(sections.indices, id: \.self) { i in
            Section {
                ForEach(sections[i].indices, id: \.self) { j in
                    switch sections[i][j] {
                    case .item(let item): menuButton(item)
                    case .submenu(let group, let items):
                        Menu {
                            ForEach(items.indices, id: \.self) { k in menuButton(items[k]) }
                        } label: {
                            Label { Text(group.rawValue) } icon: { Self.icon(group).image() }
                        }
                    }
                }
            }
        }
    }

    private func menuButton(_ item: NoteMenuItem) -> some View {
        Button(role: item.danger ? .destructive : nil) { run(item) } label: {
            Label { Text(item.title) } icon: { Self.icon(item).image() }
        }
        .disabled(item.disabled)
    }

    /// The place's name, as its chip says it.
    private static func label(_ place: PhoneNotePlace) -> String {
        switch place {
        case .parent(let t): t.isEmpty ? "Untitled" : t
        case .folder(let n, _): n
        case .drafts: "Drafts"
        case .shared: "Shared with Me"
        }
    }

    private static func icon(_ place: PhoneNotePlace) -> WebIcon {
        switch place {
        case .parent: .fileText
        case .folder: .folder
        case .drafts: .inbox
        case .shared: .users
        }
    }

    private func entry(_ item: NoteMenuItem) -> PhoneMenuEntry {
        var row = WebMenuItem.item(item.title, icon: Self.icon(item), danger: item.danger, description: item.description, id: "note:\(item.title)")
        row.disabled = item.disabled
        return PhoneMenuEntry(row) { run(item) }
    }

    private func run(_ item: NoteMenuItem) {
        func page(_ action: NoteMenuAction) { model.editor(.noteMenu(action: action)) }
        switch item {
        case .bookmark(let on): model.star(noteId, !on)
        case .info: model.editor(.panelOpen(panel: .info))
        case .related: model.editor(.panelOpen(panel: .related))
        case .find: page(.find)
        case .review: frame.open(FrameRoute(path: "/review?note=\(noteId)"))
        case .readImages: page(.readImages)
        case .dna: frame.open(FrameRoute(path: "/graph?note=\(noteId)"))
        case .history: page(.history)
        case .showEditors: page(.showEditors)
        case .move: page(.move)
        case .copyTo: page(.copyTo)
        case .duplicate: page(.duplicate)
        case .moveToVault: page(.moveToVault)
        case .export: page(.export)
        case .present: page(.present)
        case .print: printNote()
        case .saveAsTemplate: page(.saveAsTemplate)
        case .archive(let on, _): model.archive(noteId, !on)
        case .trash: model.trash(noteId)
        case .restore: model.restore(noteId)
        // The page asks first, the title typed to confirm (PermanentDeleteDialog), as the web's menu does.
        case .deleteForever: page(.delete)
        }
    }

    /// Print…: the note as the page prints it (its print styles), in iOS's print sheet.
    private func printNote() {
        let printer = UIPrintInteractionController.shared
        let info = UIPrintInfo.printInfo()
        info.outputType = .general
        info.jobName = (model.noteMeta[noteId]?.title).flatMap { $0.isEmpty ? nil : $0 } ?? "Untitled"
        printer.printInfo = info
        printer.printFormatter = pageHost.pageView.viewPrintFormatter()
        printer.present(animated: true)
    }

    /// The web menu's icons (lucide; NoteMenuIcons).
    static func icon(_ item: NoteMenuItem) -> WebIcon { item.webIcon }

    static func icon(_ group: NoteMenuGroup) -> WebIcon { group.webIcon }
}

/// One controller per note on screen, holding the page view while it's that note's (a note further down the stack
/// keeps a still of itself until it's back on top).
///
/// Memory (2026-11-28): controllers were kept for every note opened in the session, each with the still of its page
/// (a full-screen bitmap). Now the most recent `limit` are kept; older ones go once nothing shows them (no slot holds
/// them and the page view isn't theirs), and a note that left the screen lets its still go.
@MainActor
enum NotePageRegistry {
    private static var controllers: [String: NotePageController] = [:]
    /// Least recently asked for first.
    private static var recent: [String] = []
    static let limit = 8

    static func controller(for id: String) -> NotePageController {
        touch(id)
        if let c = controllers[id] { return c }
        let c = NotePageController(noteId: id)
        controllers[id] = c
        trim()
        return c
    }

    static func forget(_ id: String) {
        controllers[id] = nil
        recent.removeAll { $0 == id }
    }

    /// How many controllers are kept (tests, the debug overlay).
    static var count: Int { controllers.count }

    private static func touch(_ id: String) {
        if let i = recent.firstIndex(of: id) { recent.remove(at: i) }
        recent.append(id)
    }

    /// Past the limit, the oldest controllers nothing shows go; the ones off screen drop their stills.
    static func trim() {
        for id in recent.dropLast(2) {
            guard let c = controllers[id], !c.inUse else { continue }
            c.dropStill()
        }
        var over = controllers.count - limit
        guard over > 0 else { return }
        for id in recent where over > 0 {
            guard let c = controllers[id], !c.inUse else { continue }
            forget(id)
            over -= 1
        }
    }
}

/// Keeps a sideways drag in the note while it has a use for one: moving a selection's handle, scrolling a table, a
/// stroke in a full-screen drawing. The swipes that leave the note (iOS 26's from anywhere, and the zoom's own) wait
/// for this one to fail; it takes the drag, does nothing with it, and lets everything in the page go on. A swipe from
/// the screen's edge still leaves a note being written in.
final class SidewaysHold: UIPanGestureRecognizer, UIGestureRecognizerDelegate {
    /// Asked as a drag to the right begins: whether the note keeps it (`atEdge`: it began at the screen's edge).
    var holds: (_ atEdge: Bool) -> Bool = { _ in false }
    private var startedAt: CGFloat = 0

    init() {
        super.init(target: nil, action: nil)
        cancelsTouchesInView = false
        delaysTouchesEnded = false
        maximumNumberOfTouches = 1
        delegate = self
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        if let t = touches.first { startedAt = t.location(in: nil).x }
        super.touchesBegan(touches, with: event)
    }

    func gestureRecognizerShouldBegin(_ g: UIGestureRecognizer) -> Bool {
        let v = velocity(in: view)
        return v.x > abs(v.y) && holds(startedAt < 24)
    }

    func gestureRecognizer(_ g: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
        !isAbove(other)
    }

    func gestureRecognizer(_ g: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
        other is UIPanGestureRecognizer && isAbove(other)
    }

    /// On a view around the note (the navigation stack's), not in it.
    private func isAbove(_ other: UIGestureRecognizer) -> Bool {
        guard let mine = view, let theirs = other.view else { return false }
        return theirs !== mine && mine.isDescendant(of: theirs)
    }
}

/// Where the page view goes for one note: under a cover (the note's title on the canvas) until the page says the
/// note is drawn, so a zoom never shows a blank page or the previous note.
final class NotePageController: UIViewController, PageViewOwner {
    let noteId: String
    /// How far the note has scrolled and where its title ends (points, in the note's scroller).
    var onScroll: ((CGFloat, CGFloat) -> Void)?
    /// Puts the caret back in the note (NotePageSlot, after a move while writing).
    var onResume: (() -> Void)?
    /// The keyboard is up for this note (its screen says so), and when it last went away.
    var writing = false {
        didSet { if oldValue, !writing { stoppedWriting = Date() } }
    }
    private var stoppedWriting: Date?
    /// A canvas fills the screen.
    var drawing = false
    private let holdBack = SidewaysHold()
    /// Writing now, or until a moment ago: the keyboard goes as the window changes size, just before the move.
    var wasWriting: Bool {
        writing || stoppedWriting.map { Date().timeIntervalSince($0) < 0.8 } == true
    }
    private var holder: PageViewHolder!
    private let cover = UIView()
    /// While the note is on its way (shown after a moment, so a quick open never flashes it): the engine still
    /// starting after a cold launch, or a slow page.
    private let spinner = UIActivityIndicatorView(style: .medium)
    private var still: UIView?
    /// The note isn't drawn a while after the engine came up: asks for it again (RebuildNote's NotePage).
    var onStalled: (() -> Void)?
    /// Whether the wait for the page is running (from the engine being ready); reset with each cover.
    private var waiting = false
    private var generation = 0

    init(noteId: String) {
        self.noteId = noteId
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    var pageViewContainer: UIView { holder.view }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = Chrome.canvas
        holder = PageViewHolder.install(in: self)
        cover.backgroundColor = Chrome.canvas
        cover.frame = view.bounds
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        cover.isUserInteractionEnabled = false
        spinner.color = Chrome.inkMuted
        spinner.hidesWhenStopped = true
        spinner.translatesAutoresizingMaskIntoConstraints = false
        spinner.accessibilityLabel = "Opening the note"
        cover.addSubview(spinner)
        NSLayoutConstraint.activate([
            spinner.centerXAnchor.constraint(equalTo: cover.centerXAnchor),
            spinner.centerYAnchor.constraint(equalTo: cover.centerYAnchor, constant: -40),
        ])
        view.addSubview(cover)
        holdBack.holds = { [weak self] atEdge in
            guard let self else { return false }
            return self.drawing || (self.writing && !atEdge)
        }
        view.addGestureRecognizer(holdBack)
    }

    /// The engine is up (or not yet): once it is, the page has a second and a half to draw the note; then it's asked
    /// for once more, and two and a half seconds later the page shows as it is (a note it can't load says so).
    func engineReady(_ ready: Bool) {
        guard ready, !waiting, !cover.isHidden else { return }
        waiting = true
        let g = generation
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
            guard let self, self.generation == g, !self.cover.isHidden else { return }
            self.onStalled?()
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { [weak self] in
                guard let self, self.generation == g else { return }
                self.setReady(true)
            }
        }
    }

    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        holder?.match(view.safeAreaInsets)
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        settleSideways()
    }

    /// The page back to its left edge when the note fits across: WebKit pans the page sideways to keep the caret in
    /// sight while the window changes size under the keyboard (iPhone Duo unfolding mid-sentence), and stays there.
    func settleSideways() {
        guard let v = pageView else { return }
        let s = v.scrollView
        if s.contentOffset.x != 0, s.contentSize.width <= s.bounds.width + 1 {
            s.setContentOffset(CGPoint(x: 0, y: s.contentOffset.y), animated: false)
        }
        v.evaluateJavaScript("(() => { const s = document.getElementById('doc-scroll'); if (s && s.scrollWidth <= s.clientWidth + 1) s.scrollLeft = 0; if (document.scrollingElement) document.scrollingElement.scrollLeft = 0; })(); 0", in: nil, in: .page)
    }

    private weak var pageView: WKWebView?

    func adopted(_ pageView: WKWebView) {
        self.pageView = pageView
        guard PageScroll.shared.owner !== self else { return }
        PageScroll.shared.install(on: pageView)
        PageScroll.shared.owner = self
        // iOS 26 softens a scroll view's edges under bars; the note's bars are the web's, over a plain page. (Its soft
        // top edge does draw over the note, but tinted for the phone's appearance, not the page's: a grey haze over a
        // light note in dark mode. The bar draws its own edge in the page's colour, PhoneNoteTopEdge.)
        if #available(iOS 26.0, *) {
            pageView.scrollView.topEdgeEffect.isHidden = true
            pageView.scrollView.bottomEdgeEffect.isHidden = true
        }
        PageScroll.shared.ask(pageView)
    }

    func setReady(_ ready: Bool) {
        if ready { wasReady = true }
        guard ready, !cover.isHidden || still != nil else { return }
        let s = still
        still = nil
        generation += 1
        waiting = false
        spinner.stopAnimating()
        UIView.animate(withDuration: 0.16, delay: 0, options: [.curveEaseOut, .allowUserInteraction]) {
            self.cover.alpha = 0
            s?.alpha = 0
        } completion: { _ in
            self.cover.isHidden = true
            s?.removeFromSuperview()
        }
    }

    /// iOS ended the page's process while the app was away and it's loading again: the cover, not a blank page.
    func pageLost() {
        if cover.isHidden, wasReady { showCover() }
        wasReady = false
    }

    private var wasReady = false

    func showCover() {
        cover.isHidden = false
        cover.alpha = 1
        cover.backgroundColor = still == nil ? Chrome.canvas : .clear
        view.bringSubviewToFront(cover)
        generation += 1
        waiting = false
        // The spinner only when the wait is noticeable (and never over the last view of the note).
        let g = generation
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in
            guard let self, self.generation == g, !self.cover.isHidden, self.still == nil else { return }
            self.spinner.startAnimating()
        }
    }

    /// Shown somewhere (a slot holds it), or holding the page view: never let go.
    var inUse: Bool {
        guard isViewLoaded else { return parent != nil }
        return parent != nil || view.window != nil || (pageView?.isDescendant(of: view) ?? false)
    }

    /// The still of the page goes (the note isn't on screen any more; it shows its cover if it comes back).
    func dropStill() {
        guard let s = still else { return }
        still = nil
        s.removeFromSuperview()
    }

    func pageViewWillLeave(_ pageView: WKWebView) {
        if PageScroll.shared.owner === self { PageScroll.shared.owner = nil }
        guard still == nil, let s = pageView.snapshotView(afterScreenUpdates: false) else { return }
        s.frame = holder.view.bounds
        s.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        holder.view.addSubview(s)
        still = s
    }
}

/// iOS 27.1: in a column of bars at the side, the tab bar minimizes before the note's tools overflow.
private struct PrefersToolbarItems: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 27.1, *) {
            content.toolbarVerticalCompressionBehavior(.prefersToolbarItems)
        } else {
            content
        }
    }
}

/// Where a note's controller sits in SwiftUI. The same note can be on screen in two places for a moment (iPhone Duo
/// folding: the note column going, the note pushed in the one column coming), and one controller can't have two
/// parents: each place gets a slot, and the slot that appears last takes the controller. A slot going away leaves
/// it where it is.
final class NotePageSlot: UIViewController {
    let page: NotePageController

    init(page: NotePageController) {
        self.page = page
        super.init(nibName: nil, bundle: nil)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    override func loadView() {
        view = UIView()
        view.backgroundColor = .clear
    }

    override func viewIsAppearing(_ animated: Bool) {
        super.viewIsAppearing(animated)
        take()
    }

    /// The controller in this slot (from wherever it was). Moved while the person was writing (the keyboard goes
    /// as the phone folds or unfolds, or as the page leaves its place), the note takes the keyboard back.
    func take() {
        guard page.parent !== self else { return }
        let moving = page.parent != nil
        let resume = moving && page.wasWriting
        if moving {
            page.willMove(toParent: nil)
            page.view.removeFromSuperview()
            page.removeFromParent()
        }
        addChild(page)
        page.view.frame = view.bounds
        page.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(page.view)
        page.didMove(toParent: self)
        if resume {
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [page] in page.onResume?() }
        }
        if moving {
            for delay in [0.2, 0.6, 1.2] {
                DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [page] in page.settleSideways() }
            }
        }
    }
}

/// The note's page in SwiftUI: its controller, adopting the page view, reporting how far it has scrolled and
/// lifting its cover once the page has drawn the note.
private struct NotePage: UIViewControllerRepresentable {
    let noteId: String
    let model: PhoneModel
    let pageHost: PageViewHost
    @Binding var scrolled: CGFloat
    @Binding var titleFoot: CGFloat

    func makeUIViewController(context: Context) -> NotePageSlot {
        let c = NotePageRegistry.controller(for: noteId)
        c.onResume = { [model, noteId, pageHost] in
            guard model.shownNote == noteId, !model.keyboardVisible else { return }
            // (The page view lost first responder in the move: the editor's focus alone brings no keyboard.)
            pageHost.pageView.becomeFirstResponder()
            model.editor(.focus)
        }
        c.onScroll = { y, foot in
            // The bars only change until the note's title has gone under them (its small title fully in, the
            // backing on after 4 pt): further down the offset stays put, so a scroll doesn't redraw them each frame.
            let y = min(y, max(foot, 4) + 1)
            if abs(scrolled - y) > 0.5 { scrolled = y }
            if abs(titleFoot - foot) > 0.5 { titleFoot = foot }
        }
        _ = c.view
        if !model.isReady(noteId) { c.showCover() }
        c.onStalled = { [model, noteId] in
            // (R5.7: a note asked for while the page was still opening its store can end on the route's error page.
            // Asked again once, before the page is shown as it is.)
            guard model.shownNote == noteId, !model.isReady(noteId) else { return }
            model.show(noteId)
        }
        c.engineReady(model.client.state == .ready)
        return NotePageSlot(page: c)
    }

    func updateUIViewController(_ slot: NotePageSlot, context: Context) {
        let c = slot.page
        if pageHost.isOwned(by: c) { c.adopted(pageHost.pageView) }
        let ready = model.isReady(noteId) && model.shownNote == noteId
        if !ready, model.shownNote == noteId { c.pageLost() }
        c.setReady(ready)
        // (Opened before the engine was up, right after a cold launch: the cover and its spinner stay until the engine
        // is ready, then the page has its second and a half, not before.)
        c.engineReady(model.client.state == .ready)
    }
}

/// The page under each note's top bar (PhoneNotePage: its colour where it meets the bar, and whether it reads dark),
/// as PageScroll measures it. The bar's frosted edge and glass, and the status bar (RebuildFrameController), follow it.
@MainActor @Observable
final class NotePageTones {
    static let shared = NotePageTones()
    private(set) var pages: [String: PhoneNotePage] = [:]

    func set(_ page: PhoneNotePage, for noteId: String) {
        guard pages[noteId] != page else { return }
        pages[noteId] = page
    }

    /// The status bar's text over a note: dark on a light page, light on a dark one; nil until the page has said.
    func statusBar(for noteId: String) -> UIStatusBarStyle? {
        pages[noteId].map { $0.dark ? .lightContent : .darkContent }
    }
}

/// The note's scroll, from the page: the note scrolls in its own element (#doc-scroll), not the web view's scroll
/// view, so a script in the page reports how far it has scrolled and where the note's title ends, once a frame
/// while it moves, to the note on screen. It also says what the page paints where it meets the top bar (the bar's
/// foot, 2 pt into the note, in its side margins clear of the text): the colours there composited. Pictures (a
/// theme's cover) are content passing under the bar, not the page: the colour behind them counts.
@MainActor
final class PageScroll: NSObject, WKScriptMessageHandler {
    static let shared = PageScroll()
    static let name = "foleviPageScroll"
    weak var owner: NotePageController?
    private var installed = Set<ObjectIdentifier>()

    private static let script = """
    (() => {
      if (window.__foleviPageScroll) return;
      let frame = 0;
      // Well past the title the bars have nothing to change (RebuildNote's NotePage stops there too): no reading
      // the page's layout and no message each frame, until the scroll comes back near it.
      let foot = 72;
      let past = false;
      // The page's colour under the bar: any CSS colour to sRGB bytes through a 1 px canvas.
      const cv = document.createElement("canvas");
      cv.width = cv.height = 1;
      const cx = cv.getContext("2d", { willReadFrequently: true });
      const bytes = (c) => {
        if (!c || c === "transparent" || c === "rgba(0, 0, 0, 0)") return null;
        cx.clearRect(0, 0, 1, 1);
        cx.fillStyle = "rgba(0, 0, 0, 0)";
        cx.fillStyle = c;
        cx.fillRect(0, 0, 1, 1);
        const d = cx.getImageData(0, 0, 1, 1).data;
        return d[3] ? [d[0], d[1], d[2], d[3] / 255] : null;
      };
      // The page's colour at (x, y): the backgrounds there, front to back until opaque (pictures left out).
      const paintAt = (x, y) => {
        let rgb = [0, 0, 0], a = 0;
        for (const el of document.elementsFromPoint(x, y)) {
          const cs = getComputedStyle(el);
          const c = bytes(cs.backgroundColor);
          if (!c) continue;
          const w = (1 - a) * c[3];
          rgb = rgb.map((v, i) => v + w * c[i]);
          a += w;
          if (a > 0.995) return rgb;
        }
        const base = bytes(getComputedStyle(document.documentElement).backgroundColor) ?? [255, 255, 255, 1];
        return rgb.map((v, i) => v + (1 - a) * base[i]);
      };
      let lastTone = "", toneAt = 0, toneTimer = 0;
      const tone = (forced) => {
        const now = performance.now();
        if (forced !== true && now - toneAt < 150) {
          if (!toneTimer) toneTimer = setTimeout(() => { toneTimer = 0; tone(true); }, 160);
          return;
        }
        toneAt = now;
        const s = document.getElementById("doc-scroll");
        if (!s) return;
        const r = s.getBoundingClientRect();
        const y = r.top + (parseFloat(getComputedStyle(s).paddingTop) || 0) + 2;
        const sides = [paintAt(r.left + 6, y), paintAt(r.right - 6, y)];
        const value = sides[0].map((v, i) => Math.round((v + sides[1][i]) / 2));
        const note = (location.pathname.match(/^\\/d\\/([^/?#]+)/) ?? [])[1] ?? null;
        const key = JSON.stringify([value, note]);
        if (forced !== true && key === lastTone) return;
        lastTone = key;
        window.webkit.messageHandlers.\(PageScroll.name).postMessage({ tone: value, note });
      };
      const send = (forced) => {
        frame = 0;
        const s = document.getElementById("doc-scroll");
        if (!s) return;
        if (forced !== true && past && s.scrollTop > foot + 64) return;
        const t = s.querySelector("h1");
        // (Measured from the bar's foot: the page runs under the bar with the bar's room as its padding.)
        const top = s.getBoundingClientRect().top + (parseFloat(getComputedStyle(s).paddingTop) || 0);
        foot = t ? t.getBoundingClientRect().bottom - top + s.scrollTop : 72;
        past = s.scrollTop > foot + 64;
        window.webkit.messageHandlers.\(PageScroll.name).postMessage({ y: s.scrollTop, foot });
        tone(forced);
      };
      window.__foleviPageScroll = () => send(true);
      document.addEventListener("scroll", () => { if (!frame) frame = requestAnimationFrame(send); }, { capture: true, passive: true });
      // The page's look changing in place (a page colour or theme picked, the app's appearance): measured again.
      const restyled = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; tone(); }); };
      new MutationObserver(restyled).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style", "data-theme"] });
      const watchBody = () => new MutationObserver(restyled).observe(document.body, { attributes: true, subtree: true, attributeFilter: ["style", "data-palette", "data-background", "data-backdrop"] });
      if (document.body) watchBody(); else document.addEventListener("DOMContentLoaded", watchBody);
    })();
    """

    func install(on v: WKWebView) {
        guard installed.insert(ObjectIdentifier(v)).inserted else { return }
        let ucc = v.configuration.userContentController
        ucc.add(self, contentWorld: .page, name: Self.name)
        ucc.addUserScript(WKUserScript(source: Self.script, injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: .page))
        v.evaluateJavaScript(Self.script, in: nil, in: .page)
    }

    /// Asks the page where the note is now (a note just shown starts at its top), and what it paints under the bar.
    func ask(_ v: WKWebView) {
        for delay in [0.0, 0.3, 0.8, 1.6] {
            DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
                v.evaluateJavaScript("window.__foleviPageScroll && window.__foleviPageScroll(); 0", in: nil, in: .page)
            }
        }
    }

    nonisolated func userContentController(_ ucc: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any] else { return }
        if let tone = body["tone"] as? [NSNumber] {
            let rgb = tone.map(\.doubleValue)
            let note = body["note"] as? String
            MainActor.assumeIsolated { measured(rgb, note: note) }
            return
        }
        let y = (body["y"] as? NSNumber)?.doubleValue ?? 0
        let foot = (body["foot"] as? NSNumber)?.doubleValue ?? 72
        MainActor.assumeIsolated { owner?.onScroll?(CGFloat(y), CGFloat(foot)) }
    }

    /// The page's colour under the bar, for the note on screen (a reading from another note's page, while the page
    /// changes notes, is left out).
    private func measured(_ rgb: [Double], note: String?) {
        guard let owner, note == nil || note == owner.noteId, rgb.count >= 3 else { return }
        NotePageTones.shared.set(PhoneNotePage(color: RGBA(rgb[0], rgb[1], rgb[2])), for: owner.noteId)
    }
}

/// The Style sheet: the note's `note.style` while it's open, its choices sent back as `note.style.set` and
/// `note.theme.set`; All themes in a sheet of its own.
private struct NoteStyleSheet: View {
    let noteId: String
    let model: PhoneModel
    let close: () -> Void
    @State private var store: ValueStore<NoteStyleValue>?
    @State private var gallery = false

    var body: some View {
        let state = Self.state(store?.value)
        PhoneSheetPanel(title: "Style", close: close) {
            PhoneStyleSheetContent(state: state) { run($0) }
        }
        .onAppear { if store == nil { store = model.client.watch(.noteStyle(id: noteId)) } }
        .phoneSheet(isPresented: $gallery, size: .large) {
            PhoneSheetPanel(title: "All themes", close: { gallery = false }) {
                PhoneThemeGallery(state: state) { id in
                    gallery = false
                    run(.theme(id))
                }
            }
        }
    }

    static func state(_ v: NoteStyleValue?) -> PhoneStyleState {
        var s = PhoneStyleState()
        guard let v else { return s }
        s.canEdit = v.canEdit
        s.current = v.current
        s.styleName = v.styleName
        s.themeId = v.themeId
        s.ownImage = v.ownImage
        s.themes = v.themes.map { PhoneStyleState.Theme(id: $0.id, name: $0.name, thumb: $0.thumb, locked: $0.locked) }
        s.hasBackdrop = v.hasBackdrop
        s.blur = v.blur
        s.sheet = v.sheet
        s.text = v.text
        s.sheetColor = v.sheetColor
        s.textColor = v.textColor
        s.autoPaper = v.autoPaper
        s.autoInk = v.autoInk
        s.font = v.font
        s.separator = v.separator
        s.width = v.width
        s.sheets = v.sheets.map { PhoneStyleState.Choice(id: $0.id, name: $0.name, color: $0.color) }
        s.texts = v.texts.map { PhoneStyleState.Choice(id: $0.id, name: $0.name, color: $0.color) }
        s.fonts = v.fonts.map { PhoneStyleState.Choice(id: $0.id, name: $0.name) }
        s.separators = v.separators.map { PhoneStyleState.Choice(id: $0.id, name: $0.name) }
        return s
    }

    private func run(_ action: PhoneStyleAction) {
        UISelectionFeedbackGenerator().selectionChanged()
        var a = NoteStyleSetArgs(id: noteId)
        switch action {
        case .allThemes:
            gallery = true
            return
        case .theme(let id):
            model.perform { _ = try await model.client.command(.noteThemeSet(id: noteId, theme: id)) }
            return
        case .blur(let on): a.blur = on
        case .sheet(let id): a.sheet = id.map { .set($0) } ?? .clear
        case .text(let id): a.text = id.map { .set($0) } ?? .clear
        case .font(let f): a.font = f
        case .separator(let sep): a.separator = sep
        case .width(let w): a.width = w
        }
        model.perform { _ = try await model.client.command(Commands.NoteStyleSet(a)) }
    }
}
