import XCTest
@testable import Folevi
import FoleviEngine
import FoleviMac
import FoleviEngineDemo

/// The inspector, Columns, the search palette and the tab overview: what decides what they show.
final class PanelsTests: XCTestCase {
    // MARK: Room for the inspector

    func testTheSidebarStepsAsideForTheInspectorAndComesBack() {
        typealias Room = EonInspectorRoom
        XCTAssertTrue(Room.isCrowded(width: 860, columnActive: false))
        XCTAssertFalse(Room.isCrowded(width: 1000, columnActive: false))
        XCTAssertTrue(Room.isCrowded(width: 1100, columnActive: true))

        XCTAssertEqual(Room.step(inspectorShown: true, sidebarCollapsed: false, steppedAside: false, crowded: true), .hideSidebar)
        XCTAssertEqual(Room.step(inspectorShown: true, sidebarCollapsed: true, steppedAside: true, crowded: true), .none)
        XCTAssertEqual(Room.step(inspectorShown: false, sidebarCollapsed: true, steppedAside: true, crowded: true), .showSidebar, "closed: it comes back")
        XCTAssertEqual(Room.step(inspectorShown: true, sidebarCollapsed: true, steppedAside: true, crowded: false), .showSidebar, "the window grew: it comes back")
        XCTAssertEqual(Room.step(inspectorShown: true, sidebarCollapsed: false, steppedAside: true, crowded: true), .closeInspector, "asked for meanwhile: the inspector goes")
        XCTAssertEqual(Room.step(inspectorShown: true, sidebarCollapsed: true, steppedAside: false, crowded: true), .none, "hidden by the person: it stays hidden")
        XCTAssertEqual(Room.step(inspectorShown: false, sidebarCollapsed: true, steppedAside: false, crowded: true), .none)
        XCTAssertEqual(Room.step(inspectorShown: true, sidebarCollapsed: false, steppedAside: false, crowded: false), .none)
    }

    func testNothingCoversTheNoteAtAnyWidth() {
        for width in stride(from: MacLook.minWindowSize.width, through: 1700, by: 20) {
            for column in [false, true] {
                let hidden = EonInspectorRoom.isCrowded(width: width, columnActive: column)
                let f = EonFrameLayout.layout(
                    bounds: CGRect(x: 0, y: 0, width: width, height: 700), sidebarWidth: 300, sidebarHidden: hidden,
                    inspectorShown: true, columnsOn: column, columnActive: column, columnWidth: 420
                )
                let note = "\(width) pt, column \(column)"
                XCTAssertFalse(f.isInspectorOverlay, note)
                XCTAssertLessThanOrEqual(f.card.maxX, f.inspector!.minX, note)
                XCTAssertEqual(f.inspector!.maxX, width, note)
                XCTAssertGreaterThanOrEqual(f.card.width, column ? EonFrameLayout.columnsMinContent : MacLook.inspectorMinContent, note)
                XCTAssertGreaterThanOrEqual(f.inspector!.width, EonFrameLayout.columnsMinInspector, note)
                if let list = f.noteColumn {
                    XCTAssertGreaterThanOrEqual(list.width, EonColumnsLogic.columnMinWidth, note)
                    XCTAssertEqual(list.maxX, f.card.minX, note)
                }
            }
        }
    }

    func testCentringAToastNeverResizesTheWindow() {
        // Columns in a narrow window grew it to 1116 pt.
        XCTAssertLessThan(FoleviMac.ContentViewController.toastCentrePriority, .windowSizeStayPut)
    }

    // MARK: Inspector

    func testAllTheSwatchesOfAStyleRowFitThePanel() {
        let row = Array(repeating: CGSize(width: PanelLook.swatch, height: PanelLook.swatch), count: 8)
        let width = MacLook.inspectorWidth - MacLook.Space.m * 2
        let placed = FlowRow.place(row, in: width, spacing: 8, lineSpacing: 6)
        XCTAssertEqual(placed.height, PanelLook.swatch, "Auto and the seven colors are one line")
        XCTAssertLessThanOrEqual(placed.frames.last!.maxX, width)
        let more = FlowRow.place(row + row, in: width, spacing: 8, lineSpacing: 6)
        XCTAssertEqual(more.height, PanelLook.swatch * 2 + 6, "more go on a second line, none past the edge")
        XCTAssertTrue(more.frames.allSatisfy { $0.maxX <= width })
        XCTAssertEqual(FlowRow.place([CGSize(width: 900, height: 24)], in: width, spacing: 6, lineSpacing: 6).frames[0].width, width, "a very long tag is cut to the panel")
    }

    func testTheNotesOwnThemeIsAlwaysInThePanel() {
        let themes = (0..<20).map { NoteStyleTheme(id: "t\($0)", name: "Theme \($0)", locked: false) }
        XCTAssertEqual(EonStyleLogic.featured(themes, current: "plain").map(\.id), (0..<8).map { "t\($0)" })
        XCTAssertEqual(EonStyleLogic.featured(themes, current: "t3").count, 8)
        XCTAssertEqual(EonStyleLogic.featured(themes, current: "t15").map(\.id), (0..<7).map { "t\($0)" } + ["t15"])
        XCTAssertEqual(EonStyleLogic.featured([], current: "t1"), [])
    }

    func testInsertSearchFindsWordsByTheirStart() {
        XCTAssertTrue(EonInsertSearch.matches("tab", "Tabs tabbed sections"))
        XCTAssertTrue(EonInsertSearch.matches("tab", EonInsertSearch.table))
        XCTAssertFalse(EonInsertSearch.matches("tab", "Gallery collection database cards"))
        XCTAssertTrue(EonInsertSearch.matches("post", "stickies post-it board"))
        XCTAssertTrue(EonInsertSearch.matches("mind map", "Mind map ideas"))
        XCTAssertTrue(EonInsertSearch.matches("  ", "anything"))
    }

    func testTagSuggestions() {
        let names = ["travel", "work", "network", "Workshop", "home", "a", "b"]
        XCTAssertEqual(EonTagLogic.suggestions("wor", from: names), ["work", "Workshop", "network"])
        XCTAssertEqual(EonTagLogic.suggestions("#TRA", from: names), ["travel"])
        XCTAssertEqual(EonTagLogic.suggestions("", from: names).count, 5)
        XCTAssertEqual(EonTagLogic.suggestions("zzz", from: names), [])
    }

    // MARK: Columns

    private func meta(folder: String? = nil, starred: Bool = false, archived: Bool = false, trash: Bool = false, mine: Bool = true, kind: String = "document") -> NoteMeta {
        NoteMeta(
            id: "n", found: true, title: "Plan", kind: kind, space: mine ? "personal" : nil,
            folder: folder.map { FolderChip(id: $0, name: $0) }, breadcrumbs: [], starred: starred, access: "full", canEdit: true,
            encrypted: false, archived: archived, inTrash: trash, cover: CardCover(kind: "none"),
            style: CardStyle(font: "system", width: "medium", background: "default", accent: "blue", card: "default"), sync: .saved
        )
    }

    func testANoteOpensInItsOwnListsColumn() {
        typealias Logic = EonColumnsLogic
        XCTAssertEqual(Logic.listForNote(meta(folder: "f1")), .folder("f1"))
        XCTAssertEqual(Logic.listForNote(meta()), .drafts, "docs/NOTE_COLUMNS.md: its folder's column, else Drafts")
        XCTAssertEqual(Logic.listForNote(meta(folder: "f1", trash: true)), .trash)
        XCTAssertEqual(Logic.listForNote(meta(folder: "f1", archived: true)), .archive)
        XCTAssertEqual(Logic.listForNote(meta(mine: false)), .shared)

        // Found in Search with a folder's column open.
        XCTAssertEqual(Logic.columnToShow(meta(folder: "f2"), in: .folder("f1"), shown: false, complete: true), .folder("f2"))
        XCTAssertNil(Logic.columnToShow(meta(folder: "f1"), in: .folder("f1"), shown: false, complete: false), "an older note its column hasn't loaded")
        XCTAssertNil(Logic.columnToShow(meta(folder: "f1"), in: .all, shown: false, complete: false), "All notes has every note")
        XCTAssertEqual(Logic.columnToShow(meta(folder: "f1"), in: nil, shown: true, complete: true), .folder("f1"), "the column was a guess")
        XCTAssertNil(Logic.columnToShow(meta(), in: .tag("t"), shown: false, complete: false), "a tag's rows may still be on their way")
        XCTAssertEqual(Logic.columnToShow(meta(), in: .tag("t"), shown: false, complete: true), .drafts)
        XCTAssertNil(Logic.columnToShow(meta(), in: .starred, shown: true, complete: true), "its row is there")
        XCTAssertNil(Logic.columnToShow(meta(kind: "template"), in: .all, shown: false, complete: true))
    }

    func testANoteMovedAwayIsntOneOfTheList() {
        typealias Logic = EonColumnsLogic
        XCTAssertEqual(Logic.belongs(meta(folder: "f2"), in: .folder("f1")), false)
        XCTAssertEqual(Logic.belongs(meta(), in: .starred), false)
        XCTAssertEqual(Logic.belongs(meta(starred: true), in: .starred), true)
        XCTAssertEqual(Logic.belongs(meta(trash: true), in: .all), false)
        XCTAssertEqual(Logic.belongs(meta(folder: "f1"), in: .drafts), false)
        XCTAssertNil(Logic.belongs(meta(), in: .tag("t")))
    }

    // MARK: Palette

    @MainActor
    func testReturnWaitsForTheSearchToAnswer() async throws {
        let frame = FrameModel(client: DemoEngine().client())
        defer { frame.stop() }
        let state = EonPaletteState(frame: frame)
        defer { state.cancel() }
        XCTAssertTrue(state.settled)
        state.search.text = "kyoto"
        XCTAssertFalse(state.settled, "the list is still about what was typed before")
        var opened: [String] = []
        state.openWhenSettled { opened.append($0.id) }
        XCTAssertEqual(opened, [])
        for _ in 0..<200 where opened.isEmpty { try await Task.sleep(for: .milliseconds(20)) }
        XCTAssertEqual(opened.count, 1, "once, when the answer is here")
        XCTAssertEqual(opened.first, state.items.first?.id)
        XCTAssertTrue(state.settled)
    }

    @MainActor
    func testAFilterAloneListsItsNotes() {
        let frame = FrameModel(client: DemoEngine().client())
        defer { frame.stop() }
        let search = EonPaletteSearch(frame: frame)
        defer { search.cancel() }
        XCTAssertNil(search.browsed)
        search.folderId = "f1"
        XCTAssertNotNil(search.browsed, "a folder with nothing typed: its notes")
        search.text = "plan"
        XCTAssertNil(search.browsed, "typed: the search has it")
        search.text = ""
        search.everywhere = true
        XCTAssertNil(search.browsed, "filters belong to one place")
        search.everywhere = false
        search.clearFilters()
        XCTAssertNil(search.browsed)
    }

    @MainActor
    func testOnlyTheKeyboardScrollsTheList() {
        let frame = FrameModel(client: DemoEngine().client())
        defer { frame.stop() }
        let state = EonPaletteState(frame: frame)
        defer { state.cancel() }
        let before = state.selection.moves
        state.selection.index = 1
        XCTAssertEqual(state.selection.moves, before, "the pointer chose a row: the list stays still")
        state.move(1)
        XCTAssertEqual(state.selection.moves, before + 1)
    }

    func testTypedWordsAreMarkedInResults() {
        let text = "Kyoto: temples in KYOTO"
        XCTAssertEqual(EonPaletteMatch.ranges(text, "kyoto").map { String(text[$0]) }, ["Kyoto", "KYOTO"])
        XCTAssertEqual(EonPaletteMatch.ranges("Café plan", "cafe").count, 1)
        XCTAssertEqual(EonPaletteMatch.ranges(text, "  "), [])
        XCTAssertEqual(EonPaletteMatch.ranges("", "a"), [])
        XCTAssertEqual(String(EonPaletteMatch.marked(text, "kyoto", strong: EonFonts.headline).characters), text)
    }

    // MARK: Tab overview

    @MainActor
    func testNoTabPreviewWhileTheStripSlides() async {
        let preview = EonTabPreviewController()
        let frame = CGRect(x: 0, y: 0, width: 100, height: 28)
        preview.enter("a", frame: frame, active: false)
        for _ in 0..<100 where preview.shown == nil { try? await Task.sleep(for: .milliseconds(10)) }
        XCTAssertEqual(preview.shown?.id, "a")
        preview.quiet(for: .milliseconds(60))
        XCTAssertNil(preview.shown, "the one that was out goes")
        preview.enter("b", frame: frame, active: false)
        try? await Task.sleep(for: .milliseconds(200))
        XCTAssertNil(preview.shown, "a tab slid under a still pointer")
        preview.enter("b", frame: frame, active: false)
        for _ in 0..<100 where preview.shown == nil { try? await Task.sleep(for: .milliseconds(10)) }
        XCTAssertEqual(preview.shown?.id, "b")
    }

    func testTheOverviewLeavesTheSearchFieldItsKeys() {
        typealias Logic = EonTabOverviewLogic
        for key: UInt16 in 123...126 { XCTAssertTrue(Logic.isStep(keyCode: key, modifiers: [], searching: false)) }
        XCTAssertFalse(Logic.isStep(keyCode: 123, modifiers: [], searching: true), "← moves in the typed words")
        XCTAssertTrue(Logic.isStep(keyCode: 125, modifiers: [], searching: true))
        XCTAssertFalse(Logic.isStep(keyCode: 124, modifiers: .command, searching: false))
        XCTAssertFalse(Logic.isStep(keyCode: 0, modifiers: [], searching: false))
    }
}
