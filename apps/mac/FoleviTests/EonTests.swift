import XCTest
@testable import Folevi
import FoleviDesign
import FoleviEngine
import FoleviMac
import FoleviEngineDemo

final class EonTests: XCTestCase {
    // MARK: - Folevi Dev Identity

    func testIdentityUsesFoleviDevInDebug() {
        XCTAssertEqual(Paths.urlScheme, "folevi-dev")
        let kc = Paths.keychainService("com.folevi.e2ee")
        XCTAssertTrue(kc.hasPrefix("com.folevi.dev."), "Expected folevi-dev keychain service, got \(kc)")
        XCTAssertTrue(kc.hasSuffix(".e2ee"))
        XCTAssertEqual(Spotlight.domain, "com.folevi.notes")
    }

    func testNativeTitleBarCleanTitleDefaultsToFolevi() {
        XCTAssertEqual(TitleBar.cleanTitle(""), "Folevi")
        XCTAssertEqual(TitleBar.cleanTitle("· Folevi"), "Folevi")
        XCTAssertEqual(TitleBar.cleanTitle("Roadmap · Folevi"), "Roadmap")
    }

    // MARK: - Native Right-Side Note Inspector Layout

    func testInspectorDockedOnDesktopWidth() {
        let bounds = CGRect(x: 0, y: 0, width: 1280, height: 820)
        let frames = EonInspectorLayout.layout(bounds: bounds, inspectorShown: true, sidebarHidden: false)
        XCTAssertFalse(frames.isOverlay)
        XCTAssertEqual(frames.frameRoot.width, 1280 - MacLook.inspectorWidth)
        XCTAssertEqual(frames.inspector?.width, MacLook.inspectorWidth)
        XCTAssertEqual(frames.inspector?.minX, 1280 - MacLook.inspectorWidth)
        XCTAssertEqual(frames.inspector?.height, 820 - MacLook.titleBarHeight)
    }

    func testInspectorOverlaysOnNarrowWidthWithSidebarOpen() {
        let bounds = CGRect(x: 0, y: 0, width: 900, height: 640)
        let frames = EonInspectorLayout.layout(bounds: bounds, inspectorShown: true, sidebarHidden: false)
        XCTAssertTrue(frames.isOverlay)
        XCTAssertEqual(frames.frameRoot, bounds)
        XCTAssertNotNil(frames.inspector)
        XCTAssertEqual(frames.inspector?.maxX, bounds.width - MacLook.containerMargin)
        XCTAssertEqual(frames.inspector?.minY, MacLook.containerMargin)
    }

    func testInspectorDocksOnMediumWidthWhenSidebarHidden() {
        let bounds = CGRect(x: 0, y: 0, width: 820, height: 640)
        let frames = EonInspectorLayout.layout(bounds: bounds, inspectorShown: true, sidebarHidden: true)
        // 820 - 12 - 288 = 520 >= 440 (MacLook.inspectorMinContent) -> docked!
        XCTAssertFalse(frames.isOverlay)
        XCTAssertEqual(frames.frameRoot.width, 820 - MacLook.inspectorWidth)
    }

    func testInspectorHiddenUsesFullBounds() {
        let bounds = CGRect(x: 0, y: 0, width: 1280, height: 820)
        let frames = EonInspectorLayout.layout(bounds: bounds, inspectorShown: false, sidebarHidden: false)
        XCTAssertEqual(frames.frameRoot, bounds)
        XCTAssertNil(frames.inspector)
        XCTAssertFalse(frames.isOverlay)
    }

    // MARK: - Inspector Tab Mapping & State

    func testEditorPanelMapsToNativeInspectorTabs() {
        XCTAssertEqual(EonInspectorTab(panel: .style), .style)
        XCTAssertEqual(EonInspectorTab(panel: .format), .format)
        XCTAssertEqual(EonInspectorTab(panel: .insert), .insert)
        XCTAssertEqual(EonInspectorTab(panel: .ai), .ai)
        XCTAssertEqual(EonInspectorTab(panel: .info), .info)
        XCTAssertEqual(EonInspectorTab(panel: .related), .related)
        XCTAssertNil(EonInspectorTab(panel: .comments))
    }

    @MainActor
    func testInspectorStateToggleBehaviour() {
        let state = EonInspectorState()
        XCTAssertFalse(state.isOpen)
        state.open(.format)
        XCTAssertTrue(state.isOpen)
        XCTAssertEqual(state.tab, .format)
        // Toggling a different tab switches tabs while staying open.
        state.toggle(.insert)
        XCTAssertTrue(state.isOpen)
        XCTAssertEqual(state.tab, .insert)
        // Toggling the same active tab closes the inspector.
        state.toggle(.insert)
        XCTAssertFalse(state.isOpen)
    }

    // MARK: - Menu Model & Settings

    func testMenuModelUsesFoleviBrandingAndFloatNote() {
        let menus = MenuModel.menus(debug: true)
        XCTAssertEqual(menus.first?.title, "Folevi")
        let allIds = Set(MenuModel.allItems(debug: true).map(\.id))
        XCTAssertTrue(allIds.contains("window.float-note"))
        XCTAssertTrue(allIds.contains("view.inspector"))
        XCTAssertTrue(allIds.contains("file.menu-bar-note"))
        XCTAssertTrue(allIds.contains("app.settings"))
    }

    func testSettingsWindowSectionsAndSizing() {
        let account = SettingsWindow.sections(mode: "account", ai: true)
        XCTAssertTrue(account.contains { $0.id == "desktop" })
        XCTAssertTrue(account.contains { $0.id == "ai" })
        let noAi = SettingsWindow.sections(mode: "account", ai: false)
        XCTAssertFalse(noAi.contains { $0.id == "ai" })
        let local = SettingsWindow.sections(mode: "local", ai: true)
        XCTAssertTrue(local.contains { $0.id == "library" })
        XCTAssertEqual(SettingsWindow.size(room: NSSize(width: 1440, height: 900)), NSSize(width: 880, height: 640))
    }

    // MARK: - Resizable 238 pt Sidebar & Modal Clamping

    func testDefaultSidebarWidthIs50ptNarrowerThanFoleviMac() {
        XCTAssertEqual(EonFrameLayout.defaultSidebarWidth, 238)
        XCTAssertEqual(EonFrameLayout.defaultSidebarWidth, MacLook.sidebarWidth - 50)
    }

    func testSidebarWidthDragClampingAndWindowBound() {
        XCTAssertEqual(EonFrameLayout.clampSidebarWidth(120, windowWidth: 1280), EonFrameLayout.minSidebarWidth)
        XCTAssertEqual(EonFrameLayout.clampSidebarWidth(520, windowWidth: 1280), EonFrameLayout.maxSidebarWidth)
        XCTAssertEqual(EonFrameLayout.clampSidebarWidth(260, windowWidth: 1280), 260)
        // Narrow 720 pt window leaves at least 440 + 12 = 452 pt for content -> max sidebar is 268 pt.
        XCTAssertEqual(EonFrameLayout.clampSidebarWidth(340, windowWidth: 720), 268)
    }

    func testFrameLayoutTracksCustomSidebarWidth() {
        let bounds = CGRect(x: 0, y: 0, width: 1280, height: 820)
        let f = EonFrameLayout.layout(bounds: bounds, sidebarWidth: 238, sidebarHidden: false, inspectorShown: false)
        XCTAssertEqual(f.sidebar.width, 238)
        XCTAssertEqual(f.card.minX, 238)
        XCTAssertEqual(f.card.width, 1280 - 238 - MacLook.containerMargin)
        XCTAssertEqual(f.strip.width, 1280)
        XCTAssertEqual(f.divider?.midX, 238)

        let wide = EonFrameLayout.layout(bounds: bounds, sidebarWidth: 320, sidebarHidden: false, inspectorShown: true)
        XCTAssertEqual(wide.sidebar.width, 320)
        XCTAssertEqual(wide.card.minX, 320)
        XCTAssertEqual(wide.card.width, 1280 - 320 - MacLook.inspectorWidth)
        XCTAssertFalse(wide.isInspectorOverlay)
        XCTAssertEqual(wide.strip.width, 1280)
    }

    func testModalSheetSizeClamping() {
        let parent = CGSize(width: 900, height: 600)
        let normal = EonModalLayout.clampedSheetSize(fitting: CGSize(width: 420, height: 340), parent: parent)
        XCTAssertEqual(normal, CGSize(width: 420, height: 340))

        let oversized = EonModalLayout.clampedSheetSize(fitting: CGSize(width: 1100, height: 900), parent: parent)
        XCTAssertEqual(oversized.width, 900 - 48)
        XCTAssertEqual(oversized.height, 600 - 88)
    }

    @MainActor
    func testWebFontsReplaceSystemSFPro() {
        EonFonts.install()
        let sys = NSFont.systemFont(ofSize: 13)
        XCTAssertTrue(sys.fontName.contains("InstrumentSans"), "Expected Instrument Sans, got \(sys.fontName)")
        let bold = NSFont.systemFont(ofSize: 13, weight: .semibold)
        XCTAssertTrue(bold.fontName.contains("InstrumentSans"), "Expected Instrument Sans semibold, got \(bold.fontName)")
        let mono = NSFont.monospacedSystemFont(ofSize: 12, weight: .regular)
        XCTAssertTrue(mono.fontName.contains("JetBrainsMono"), "Expected JetBrains Mono, got \(mono.fontName)")
        let title = NSFont.preferredFont(forTextStyle: .title1, options: [:])
        XCTAssertTrue(title.fontName.contains("Spectral"), "Expected Spectral title, got \(title.fontName)")
        XCTAssertTrue(EonFonts.brandChrome.brandText)
    }

    // MARK: - Magnetic Detent, Focus Mode & Floating Command Palette HUD

    func testMagneticSidebarDetentAndCollapseThreshold() {
        XCTAssertEqual(EonFrameLayout.collapseDragThreshold, 120)
        let insideLow = EonFrameLayout.magneticSidebarWidth(raw: 233, windowWidth: 1280)
        XCTAssertEqual(insideLow.width, 238)
        XCTAssertTrue(insideLow.snapped)

        let insideHigh = EonFrameLayout.magneticSidebarWidth(raw: 244, windowWidth: 1280)
        XCTAssertEqual(insideHigh.width, 238)
        XCTAssertTrue(insideHigh.snapped)

        let outside = EonFrameLayout.magneticSidebarWidth(raw: 255, windowWidth: 1280)
        XCTAssertEqual(outside.width, 255)
        XCTAssertFalse(outside.snapped)
    }

    func testFocusModeExpandsCardHeight() {
        let bounds = CGRect(x: 0, y: 0, width: 1280, height: 820)
        let normal = EonFrameLayout.layout(bounds: bounds, sidebarWidth: 238, sidebarHidden: true, inspectorShown: false, focusBarHidden: false)
        let focus = EonFrameLayout.layout(bounds: bounds, sidebarWidth: 238, sidebarHidden: true, inspectorShown: false, focusBarHidden: true)
        XCTAssertEqual(normal.card.height, 820 - MacLook.titleBarHeight - MacLook.containerMargin)
        XCTAssertEqual(focus.card.height, 820 - MacLook.containerMargin * 2)
        XCTAssertGreaterThan(focus.card.height, normal.card.height)
    }

    func testCommandPaletteHUDFraming() {
        let screen = CGRect(x: 0, y: 0, width: 1920, height: 1080)
        let desktopParent = CGRect(x: 200, y: 120, width: 1280, height: 820)
        let split = EonPaletteLayout.panelFrame(parent: desktopParent, visibleScreen: screen)
        XCTAssertEqual(split.width, EonPaletteLayout.splitWidth)
        XCTAssertEqual(split.height, EonPaletteLayout.height)
        XCTAssertEqual(split.midX, desktopParent.midX, accuracy: 1)

        let narrowParent = CGRect(x: 100, y: 120, width: 720, height: 600)
        let compact = EonPaletteLayout.panelFrame(parent: narrowParent, visibleScreen: screen)
        XCTAssertEqual(compact.width, EonPaletteLayout.compactWidth)
        XCTAssertEqual(compact.height, EonPaletteLayout.height)
    }

    // MARK: - Performance & Stress Regression Tests

    @MainActor
    func testFontCacheThroughputAndIdentity() {
        EonFonts.install()
        let first = NSFont.systemFont(ofSize: 13)
        let start = CFAbsoluteTimeGetCurrent()
        for _ in 0..<10_000 {
            let f = NSFont.systemFont(ofSize: 13)
            XCTAssertTrue(f === first, "Expected cached NSFont instance")
        }
        let elapsedMs = (CFAbsoluteTimeGetCurrent() - start) * 1000
        XCTAssertLessThan(elapsedMs, 200, "10k cached NSFont lookups took \(elapsedMs) ms")
    }

    func testBridgeBodiesEnforcesByteBudgetAndRelief() {
        let store = BridgeBodies()
        let chunk = Data(repeating: 0xAB, count: 16 * 1024 * 1024) // 16 MB
        for i in 0..<8 {
            XCTAssertTrue(store.putCall("testcall000\(i)", chunk))
        }
        // 8 x 16 MB = 128 MB inserted: the oldest go, and the total never passes the budget.
        XCTAssertLessThanOrEqual(store.currentBytes, BridgeBodies.maxTotalBytes)
        XCTAssertNil(store.takeCall("testcall0000"))
        XCTAssertNotNil(store.takeCall("testcall0007"))
        store.relieve(all: true)
        XCTAssertEqual(store.currentBytes, 0)
    }

    func testBridgeBodiesKeepsAWaitingBodyWhenALargeOneArrives() {
        // The budget holds a body of the largest size plus others, so one big call doesn't push out the rest.
        XCTAssertGreaterThan(BridgeBodies.maxTotalBytes, BridgeBodies.maxBody)
        let store = BridgeBodies()
        XCTAssertTrue(store.putCall("waitingcall1", Data(repeating: 1, count: 16 * 1024 * 1024)))
        XCTAssertTrue(store.putCall("largecall001", Data(repeating: 2, count: 60 * 1024 * 1024)))
        XCTAssertNotNil(store.takeCall("waitingcall1"))
        XCTAssertNotNil(store.takeCall("largecall001"))
    }

    @MainActor func testMonospacedDigitSystemFontKeepsDigitsEqualWidth() {
        EonFonts.install()
        let font = NSFont.monospacedDigitSystemFont(ofSize: 13, weight: .regular)
        let widths = "0123456789".map { ch in
            (String(ch) as NSString).size(withAttributes: [.font: font]).width
        }
        XCTAssertEqual(widths.max()! - widths.min()!, 0, accuracy: 0.01, "digits \(widths)")
    }

    func testLayoutGeometryStressAcrossExtremeWindowSizes() {
        let start = CFAbsoluteTimeGetCurrent()
        for i in 0..<5_000 {
            let w = CGFloat(320 + (i * 37) % 3520)
            let h = CGFloat(240 + (i * 29) % 1920)
            let sw = CGFloat(100 + (i * 13) % 400)
            let bounds = CGRect(x: 0, y: 0, width: w, height: h)
            let f = EonFrameLayout.layout(
                bounds: bounds,
                sidebarWidth: sw,
                sidebarHidden: i % 3 == 0,
                inspectorShown: i % 2 == 0,
                focusBarHidden: i % 5 == 0
            )
            XCTAssertGreaterThanOrEqual(f.card.width, 0)
            XCTAssertGreaterThanOrEqual(f.card.height, 0)
            XCTAssertFalse(f.card.minX.isNaN)
            let pal = EonPaletteLayout.panelFrame(parent: bounds, visibleScreen: CGRect(x: 0, y: 0, width: 3840, height: 2160))
            XCTAssertGreaterThan(pal.width, 0)
            XCTAssertGreaterThan(pal.height, 0)
        }
        let elapsedMs = (CFAbsoluteTimeGetCurrent() - start) * 1000
        XCTAssertLessThan(elapsedMs, 250, "5k layout stress iterations took \(elapsedMs) ms")
    }

    func testAppleMotionRubberBandAndProjectionPhysics() {
        XCTAssertEqual(EonMotion.rubberBand(overshoot: 0, dimension: 200), 0)
        let small = EonMotion.rubberBand(overshoot: 20, dimension: 200)
        let big = EonMotion.rubberBand(overshoot: 200, dimension: 200)
        XCTAssertGreaterThan(small, 0)
        XCTAssertLessThan(small, 20)
        XCTAssertGreaterThan(big, small)
        XCTAssertLessThan(big, 200)

        let projected = EonMotion.project(initialVelocity: 500)
        XCTAssertGreaterThan(projected, 200)
        XCTAssertEqual(EonMotion.project(initialVelocity: 0), 0)
    }

    func testAccountHeaderResolvesWorkspaceLogoAndPersonalAvatar() {
        let caps = Capabilities(graph: true, sharing: true, changes: true, workspaces: true, ai: true, purchases: true)
        let personalSpace = SpaceInfo(id: "personal", kind: .personal, name: "Personal", role: "owner", canEdit: true, canManage: true, encrypted: false, locked: false, canLock: false)
        let wsAirly = SpaceInfo(id: "ws_airly", kind: .workspace, name: "Airly Studio", role: "owner", canEdit: true, canManage: true, encrypted: false, locked: false, canLock: false)
        let wsNoLogo = SpaceInfo(id: "ws_upmerch", kind: .workspace, name: "UpMerch", role: "owner", canEdit: true, canManage: true, encrypted: false, locked: false, canLock: false)
        let places = PlacesValue(
            current: "acct_1",
            places: [
                PlaceRow(
                    id: "acct_1",
                    kind: .account,
                    name: "Faisal Islam",
                    email: "faisal@example.com",
                    avatarUrl: "https://cdn.example.com/place-avatar.png",
                    syncs: nil,
                    workspaces: [
                        PlaceWorkspaceInfo(id: "ws_airly", name: "Airly Studio", logoUrl: "https://cdn.example.com/airly-logo.png", planName: "Pro AI"),
                        PlaceWorkspaceInfo(id: "ws_upmerch", name: "UpMerch", logoUrl: nil, planName: "Free"),
                    ],
                    unread: 0,
                    reminders: 0,
                    waiting: 0
                ),
                PlaceRow(id: "local", kind: .library, name: "On this Mac", email: nil, avatarUrl: nil, syncs: "Kept on this device only", workspaces: [], unread: 0, reminders: 0, waiting: 0),
            ]
        )

        // 1. Workspace with logo must use workspace logoUrl (NOT personal avatarUrl).
        let wsSession = SessionValue(
            place: "acct_1",
            mode: .account,
            profile: ProfileInfo(id: "u1", name: "Faisal Islam", email: "faisal@example.com", avatarUrl: "https://cdn.example.com/profile.png"),
            spaces: [personalSpace, wsAirly, wsNoLogo],
            space: "ws_airly",
            online: true,
            today: "2026-12-04",
            timeZone: "UTC",
            appearance: .system,
            capabilities: caps
        )
        let wsHeader = EonAccountHeaderModel.resolve(session: wsSession, places: places)
        XCTAssertEqual(wsHeader.title, "Airly Studio")
        XCTAssertEqual(wsHeader.avatarUrl, "https://cdn.example.com/airly-logo.png")
        XCTAssertFalse(wsHeader.isLocal)

        // 2. Workspace without logo must NOT leak the personal avatar onto the workspace header.
        var noLogoSession = wsSession
        noLogoSession.space = "ws_upmerch"
        let noLogoHeader = EonAccountHeaderModel.resolve(session: noLogoSession, places: places)
        XCTAssertEqual(noLogoHeader.title, "UpMerch")
        XCTAssertNil(noLogoHeader.avatarUrl)

        // 3. Personal space uses profile avatarUrl, falling back to current place avatarUrl when empty.
        var personalSession = wsSession
        personalSession.space = "personal"
        let personalHeader = EonAccountHeaderModel.resolve(session: personalSession, places: places)
        XCTAssertEqual(personalHeader.title, "Faisal Islam")
        XCTAssertEqual(personalHeader.avatarUrl, "https://cdn.example.com/profile.png")

        personalSession.profile.avatarUrl = ""
        let fallbackHeader = EonAccountHeaderModel.resolve(session: personalSession, places: places)
        XCTAssertEqual(fallbackHeader.avatarUrl, "https://cdn.example.com/place-avatar.png")

        // 4. Local mode returns On this Mac with nil avatarUrl.
        var localSession = wsSession
        localSession.mode = .local
        let localHeader = EonAccountHeaderModel.resolve(session: localSession, places: places)
        XCTAssertTrue(localHeader.isLocal)
        XCTAssertEqual(localHeader.title, "On this Mac")
        XCTAssertNil(localHeader.avatarUrl)
    }

    @MainActor
    func testAvatarCacheDecodesInlineDataURIAndRelieves() {
        // 1x1 valid PNG data URI.
        let pngDataURI = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
        let img1 = EonAvatarCache.shared.image(for: pngDataURI)
        XCTAssertNotNil(img1)
        let img2 = EonAvatarCache.shared.image(for: pngDataURI)
        XCTAssertTrue(img1 === img2, "Expected cached NSImage instance on repeat lookup")

        let beforeVersion = EonAvatarCache.shared.version
        EonAvatarCache.shared.relieve()
        XCTAssertNotEqual(EonAvatarCache.shared.version, beforeVersion)
    }

    @MainActor
    func testGlassPanelEliminatesWindowServerShadowAndExpandsPaddingSymmetrically() {
        let cardFrame = NSRect(x: 100, y: 200, width: 274, height: 360)
        let outer = EonGlassPanel.panelFrame(forCardFrame: cardFrame)
        let inset = EonGlassPanel.shadowInset
        XCTAssertEqual(outer.minX, cardFrame.minX - inset)
        XCTAssertEqual(outer.minY, cardFrame.minY - inset)
        XCTAssertEqual(outer.width, cardFrame.width + inset * 2)
        XCTAssertEqual(outer.height, cardFrame.height + inset * 2)

        let panel = NSPanel(
            contentRect: outer,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        let inner = NSView(frame: NSRect(origin: .zero, size: cardFrame.size))
        EonGlassPanel.install(content: inner, in: panel, cardSize: cardFrame.size, cornerRadius: 14, appearance: NSAppearance(named: .aqua))
        XCTAssertFalse(panel.hasShadow, "WindowServer rectangular borderless shadow must be disabled")
        XCTAssertFalse(panel.isOpaque)
        XCTAssertEqual(panel.backgroundColor, .clear)
        let card = EonGlassPanel.cardView(of: panel)
        XCTAssertNotNil(card)
        XCTAssertEqual(card?.frame, NSRect(x: inset, y: inset, width: cardFrame.width, height: cardFrame.height))
    }

    func testBundledNoteCoverArtworkLoadsForNoteCards() {
        XCTAssertNotNil(CoverArtProvider.bundle.load("art-01"), "Expected art-01-thumb.webp bundled in Resources/covers")
        XCTAssertNotNil(CoverArtProvider.bundle.load("art-20"), "Expected art-20-thumb.webp bundled in Resources/covers")
        XCTAssertNotNil(CoverArtProvider.bundle.load("art-57"), "Expected art-57-thumb.webp bundled in Resources/covers")
    }

    func testTagColorsMapAllFoleviTokenIDs() {
        XCTAssertEqual(EonTagColors.all.map(\.id), ["accent", "moss", "marigold", "plum", "coral", "muted"])
        XCTAssertEqual(EonTagColors.color(for: "accent"), EonTagColors.all[0].color)
        XCTAssertEqual(EonTagColors.color(for: "moss"), EonTagColors.all[1].color)
        XCTAssertEqual(EonTagColors.color(for: "marigold"), EonTagColors.all[2].color)
        XCTAssertEqual(EonTagColors.color(for: "plum"), EonTagColors.all[3].color)
        XCTAssertEqual(EonTagColors.color(for: "coral"), EonTagColors.all[4].color)
        // Case-insensitive and alias support
        XCTAssertEqual(EonTagColors.color(for: "MOSS"), EonTagColors.all[1].color)
        XCTAssertEqual(EonTagColors.color(for: "blue"), EonTagColors.all[0].color)
        // Fallback for nil/muted/unknown
        XCTAssertEqual(EonTagColors.color(for: nil), EonTagColors.color(for: "muted"))
    }

    func testInspectorTabMappingCoversAllEditorPanels() {
        XCTAssertEqual(EonInspectorTab(panel: .style), .style)
        XCTAssertEqual(EonInspectorTab(panel: .format), .format)
        XCTAssertEqual(EonInspectorTab(panel: .insert), .insert)
        XCTAssertEqual(EonInspectorTab(panel: .ai), .ai)
        XCTAssertEqual(EonInspectorTab(panel: .info), .info)
        XCTAssertEqual(EonInspectorTab(panel: .related), .related)
        XCTAssertNil(EonInspectorTab(panel: .comments))
    }

    @MainActor
    func testCoverImageCacheDecodesAsyncCachesMissesAndRelieves() async {
        EonCoverImageCache.shared.relieve()
        XCTAssertNil(EonCoverImageCache.shared.cachedImage(for: "art-01"))

        let img = await EonCoverImageCache.shared.loadImage(for: "art-01")
        XCTAssertNotNil(img)
        if let img {
            XCTAssertLessThanOrEqual(max(img.size.width, img.size.height), 160)
        }
        XCTAssertTrue(EonCoverImageCache.shared.cachedImage(for: "art-01") === img)

        let missing = await EonCoverImageCache.shared.loadImage(for: "nonexistent-cover-theme-999")
        XCTAssertNil(missing)

        EonCoverImageCache.shared.relieve()
        XCTAssertNil(EonCoverImageCache.shared.cachedImage(for: "art-01"))
    }

    @MainActor
    func testAvatarCacheAsyncLoadCoalescesAndIsolatesRead() async {
        EonAvatarCache.shared.relieve()
        let pngDataURI = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
        XCTAssertNil(EonAvatarCache.shared.cachedImage(for: pngDataURI))

        let beforeVersion = EonAvatarCache.shared.version
        let img1 = await EonAvatarCache.shared.loadImage(for: pngDataURI)
        XCTAssertNotNil(img1)
        XCTAssertEqual(EonAvatarCache.shared.version, beforeVersion, "Async per-leaf load must not trigger global version broadcast storm")
        XCTAssertTrue(EonAvatarCache.shared.cachedImage(for: pngDataURI) === img1)

        let bad = await EonAvatarCache.shared.loadImage(for: "data:image/png;base64,%%%invalid%%%")
        XCTAssertNil(bad)
    }

    func testFolderTreeFlattenerHandles500FoldersInLinearTime() {
        var folders: [FolderNode] = []
        folders.reserveCapacity(500)
        for rootIdx in 0..<100 {
            let rootId = "root-\(rootIdx)"
            folders.append(FolderNode(id: rootId, name: "Root \(rootIdx)", color: nil, parentId: nil, depth: 0, rank: "\(rootIdx)", childCount: 1, noteCount: 1, encrypted: false, sync: .saved))
            var parent = rootId
            for sub in 1...4 {
                let id = "sub-\(rootIdx)-\(sub)"
                folders.append(FolderNode(id: id, name: "Sub \(sub)", color: nil, parentId: parent, depth: sub, rank: "\(sub)", childCount: sub < 4 ? 1 : 0, noteCount: 1, encrypted: false, sync: .saved))
                parent = id
            }
        }

        let closed: Set<String> = ["root-0"]
        let start = CFAbsoluteTimeGetCurrent()
        let full = EonFolderTreeFlattener.flatten(sorted: folders, closedIds: closed, activeFolderId: "sub-0-3", limit: 5, showAll: true)
        let limited = EonFolderTreeFlattener.flatten(sorted: folders, closedIds: [], activeFolderId: "sub-99-2", limit: 5, showAll: false)
        let elapsedMs = (CFAbsoluteTimeGetCurrent() - start) * 1000

        // activeFolderId "sub-0-3" forces root-0 + ancestors open despite closedIds containing "root-0"
        XCTAssertEqual(full.rows.count, 500)
        XCTAssertEqual(full.totalRoots, 100)
        XCTAssertEqual(full.rows.first?.id, "root-0")
        XCTAssertEqual(full.rows.dropFirst().first?.id, "sub-0-1")
        XCTAssertEqual(full.rows.dropFirst().first?.depth, 1)

        // With limit 5 + active root-99 outside first 5, only 6 roots (30 rows) flatten
        XCTAssertEqual(limited.rows.count, 30)
        XCTAssertTrue(limited.rows.contains { $0.id == "root-99" })
        XCTAssertLessThan(elapsedMs, 50, "Flattening 500 folders took \(elapsedMs) ms")
    }

    func testMessageRouterFastMethodValidationMatchesSpec() {
        let bodies = BridgeBodies()
        for valid in ["a", "openNote2", "F1", String(repeating: "x", count: 80)] {
            let res = MessageRouter.accept(
                isMainFrame: true,
                scheme: AppScheme.scheme,
                host: AppScheme.host,
                port: 0,
                body: ["plugin": "FoleviDesktop", "method": valid, "options": [:]],
                bodies: bodies
            )
            if case .failure(let err) = res {
                XCTFail("Expected valid method '\(valid)', got \(err)")
            }
        }

        for invalid in ["", "1abc", "open_note", "open-note", "has space", String(repeating: "x", count: 81)] {
            let res = MessageRouter.accept(
                isMainFrame: true,
                scheme: AppScheme.scheme,
                host: AppScheme.host,
                port: 0,
                body: ["plugin": "FoleviDesktop", "method": invalid, "options": [:]],
                bodies: bodies
            )
            if case .failure(.malformed) = res {
                // expected
            } else {
                XCTFail("Expected .malformed for '\(invalid)', got \(res)")
            }
        }
    }

    func testAppSchemeServesImmutableHeadersWithoutStaticHeapCache() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent("eon-scheme-\(UUID().uuidString)", isDirectory: true)
        defer { try? fm.removeItem(at: root) }

        try fm.createDirectory(at: root.appendingPathComponent("covers", isDirectory: true), withIntermediateDirectories: true)
        try fm.createDirectory(at: root.appendingPathComponent("fonts", isDirectory: true), withIntermediateDirectories: true)
        try Data("webp-bytes".utf8).write(to: root.appendingPathComponent("covers/art-01-thumb.webp"))
        try Data("font-bytes".utf8).write(to: root.appendingPathComponent("fonts/sans.woff2"))
        try Data("<html></html>".utf8).write(to: root.appendingPathComponent("index.html"))

        let scheme = AppScheme(root: root, serviceOrigin: "https://app.folevi.com")

        let coverResp = scheme.respond(AppRequest(url: URL(string: "app://folevi/covers/art-01-thumb.webp")!))
        XCTAssertEqual(coverResp.status, 200)
        XCTAssertEqual(coverResp.body, Data("webp-bytes".utf8))
        XCTAssertEqual(coverResp.header("Cache-Control"), "public, max-age=31536000, immutable")

        let fontResp = scheme.respond(AppRequest(url: URL(string: "app://folevi/fonts/sans.woff2")!))
        XCTAssertEqual(fontResp.status, 200)
        XCTAssertEqual(fontResp.header("Cache-Control"), "public, max-age=31536000, immutable")

        let htmlResp = scheme.respond(AppRequest(url: URL(string: "app://folevi/index.html")!))
        XCTAssertEqual(htmlResp.status, 200)
        XCTAssertEqual(htmlResp.header("Cache-Control"), "no-cache")
    }

    func testAvatarDecodeDownsamplesLargeBitmapsTo96PxMax() throws {
        guard let rep = NSBitmapImageRep(
            bitmapDataPlanes: nil,
            pixelsWide: 512,
            pixelsHigh: 512,
            bitsPerSample: 8,
            samplesPerPixel: 4,
            hasAlpha: true,
            isPlanar: false,
            colorSpaceName: .deviceRGB,
            bytesPerRow: 0,
            bitsPerPixel: 0
        ), let png = rep.representation(using: .png, properties: [:]) else {
            return XCTFail("Failed to synthesize test PNG")
        }

        let decoded = EonAvatarCache.decodeImageData(png)
        XCTAssertNotNil(decoded)
        if let decoded {
            XCTAssertLessThanOrEqual(max(decoded.size.width, decoded.size.height), 96)
        }
    }

    @MainActor
    func testMemoryIdleCoverReliefPolicy() {
        XCTAssertTrue(Memory.shouldRelieveCardCovers(appHidden: true, visibleMainRoutesAreNotesOnly: false))
        XCTAssertTrue(Memory.shouldRelieveCardCovers(appHidden: true, visibleMainRoutesAreNotesOnly: true))
        XCTAssertTrue(Memory.shouldRelieveCardCovers(appHidden: false, visibleMainRoutesAreNotesOnly: true))
        XCTAssertFalse(Memory.shouldRelieveCardCovers(appHidden: false, visibleMainRoutesAreNotesOnly: false))
    }

    @MainActor
    func testQuickAddReleaseAfterDefaultsTo90Seconds() {
        if ProcessInfo.processInfo.environment["FOLEVI_QUICK_ADD_RELEASE"] == nil {
            XCTAssertEqual(QuickAddPanel.releaseAfter, 90)
        }
    }

    @MainActor
    func testTabPreviewIndexBuildsSnapshotsWithoutIPC() {
        let demo = DemoEngine()
        let home = demo.homeValue
        let recent = home.recents[0]
        let folder = FolderNode(id: "trips", name: "Trips", color: "teal", parentId: nil, depth: 0, rank: "a", childCount: 1, noteCount: 4, encrypted: false, sync: .saved)
        let tree = FoldersTreeValue(space: home.space, folders: [folder], tags: home.tags)
        let metaArt = NoteMeta(
            id: "meta-only",
            found: true,
            title: "Meta Title",
            icon: nil,
            kind: "document",
            space: home.space,
            folder: FolderChip(id: "trips", name: "Trips", color: "teal"),
            breadcrumbs: [],
            starred: true,
            access: "full",
            canEdit: true,
            encrypted: false,
            archived: false,
            inTrash: false,
            cover: CardCover(kind: "art", value: "art-03"),
            style: CardStyle(font: "system", width: "medium", background: "default", accent: "blue", card: "default"),
            sync: .saved
        )
        let metaImage = NoteMeta(
            id: "meta-img",
            found: true,
            title: "Photo Note",
            icon: nil,
            kind: "document",
            space: home.space,
            folder: nil,
            breadcrumbs: [],
            starred: false,
            access: "full",
            canEdit: true,
            encrypted: false,
            archived: false,
            inTrash: false,
            cover: CardCover(kind: "image", value: "file_abc"),
            style: CardStyle(font: "system", width: "medium", background: "default", accent: "blue", card: "default"),
            sync: .saved
        )
        var extraColorRow = recent
        extraColorRow.id = "extra-color"
        extraColorRow.title = "Color Row"
        extraColorRow.cover = CardCover(kind: "color", value: "#336699")

        let index = EonTabPreviewIndex(
            home: home,
            folders: tree,
            noteMeta: ["meta-only": metaArt, "meta-img": metaImage],
            extraRows: ["extra-color": extraColorRow]
        )

        if case .home(let notes, let folders) = index.snapshot(for: nil, label: "Home", paneTitles: [:]) {
            XCTAssertFalse(notes.isEmpty)
            XCTAssertFalse(folders.isEmpty)
        } else {
            XCTFail("Expected .home snapshot")
        }

        let noteTab = FrameTab(route: .note(recent.id), title: recent.title)
        if case .notes(let panes) = index.snapshot(for: noteTab, label: recent.title, paneTitles: [:]) {
            XCTAssertEqual(panes.count, 1)
            XCTAssertEqual(panes[0].id, recent.id)
        } else {
            XCTFail("Expected single .notes snapshot")
        }

        var joinedTab = FrameTab(route: .note(recent.id), title: "Joined")
        joinedTab.panes = [recent.id, "meta-only", "meta-img", "extra-color"]
        if case .notes(let panes) = index.snapshot(for: joinedTab, label: "Joined", paneTitles: [:]) {
            XCTAssertEqual(panes.count, 4)
            XCTAssertEqual(panes[1].title, "Meta Title")
            XCTAssertEqual(panes[1].cover, .theme("art-03"))
            XCTAssertTrue(panes[1].starred)
            XCTAssertEqual(panes[2].cover, .file("file_abc"))
            XCTAssertEqual(panes[3].title, "Color Row")
            if case .color = panes[3].cover {
                // expected
            } else {
                XCTFail("Expected .color cover from extraRows, got \(panes[3].cover)")
            }
        } else {
            XCTFail("Expected joined .notes snapshot")
        }

        let folderTab = FrameTab(route: .folder("trips"), title: "Trips")
        if case .folder(let name, let colorId, let count, _, _, _) = index.snapshot(for: folderTab, label: "Trips", paneTitles: [:]) {
            XCTAssertEqual(name, "Trips")
            XCTAssertEqual(colorId, "teal")
            XCTAssertEqual(count, 4)
        } else {
            XCTFail("Expected .folder snapshot")
        }

        let aiTab = FrameTab(route: .web("/ai"), title: "Work with Foli AI")
        if case .screen(_, let title, _, let isAI) = index.snapshot(for: aiTab, label: "Work with Foli AI", paneTitles: [:]) {
            XCTAssertEqual(title, "Work with Foli AI")
            XCTAssertTrue(isAI)
        } else {
            XCTFail("Expected .screen snapshot")
        }
    }

    func testTabOverviewFilteringAndKeyboardNavigation() {
        let entries = [
            EonTabOverviewEntry(id: FrameTab.homeID, tab: nil, label: "Home", isActive: true, isPinned: true, isClosable: false, isJoined: false, icon: .house, isAI: false),
            EonTabOverviewEntry(id: "n1", tab: nil, label: "Kyoto in November", isActive: false, isPinned: false, isClosable: true, isJoined: false, icon: .fileText, isAI: false),
            EonTabOverviewEntry(id: "n2", tab: nil, label: "Launch plan", isActive: false, isPinned: false, isClosable: true, isJoined: false, icon: .fileText, isAI: false),
        ]

        XCTAssertEqual(EonTabOverviewLogic.filterEntries(entries, query: "  kyoto ").map(\.id), ["n1"])
        XCTAssertEqual(EonTabOverviewLogic.filterEntries(entries, query: "").count, 3)

        XCTAssertEqual(EonTabOverviewLogic.nextSelection(current: 0, keyCode: 124, columns: 4, itemCount: 3, hasNewCard: true), 1)
        XCTAssertEqual(EonTabOverviewLogic.nextSelection(current: 0, keyCode: 123, columns: 4, itemCount: 3, hasNewCard: true), 3)
        XCTAssertEqual(EonTabOverviewLogic.nextSelection(current: 0, keyCode: 125, columns: 2, itemCount: 5, hasNewCard: true), 2)
        XCTAssertEqual(EonTabOverviewLogic.nextSelection(current: 3, keyCode: 126, columns: 2, itemCount: 5, hasNewCard: true), 1)
    }

    @MainActor
    func testTabPreviewControllerFastTimingAndInstantSlide() async {
        XCTAssertEqual(EonTabPreviewController.initialDelay, .milliseconds(75))

        let controller = EonTabPreviewController()
        let rect = CGRect(x: 120, y: 8, width: 110, height: 28)
        controller.enter("tab-1", frame: rect, active: false)
        try? await Task.sleep(for: .milliseconds(120))
        XCTAssertEqual(controller.shown?.id, "tab-1")

        // Sliding to another inactive tab updates immediately with 0 ms delay.
        let rect2 = CGRect(x: 232, y: 8, width: 110, height: 28)
        controller.enter("tab-2", frame: rect2, active: false)
        XCTAssertEqual(controller.shown?.id, "tab-2")

        // Entering the active tab hides the shown preview; hide() resets completely.
        controller.enter("tab-active", frame: rect, active: true)
        XCTAssertNil(controller.shown)
        controller.hide()
        XCTAssertNil(controller.shown)
    }

    func testColumnsListKindAndTemplatesExclusion() {
        XCTAssertEqual(EonColumnsListKind(route: .notes(.all)), .all)
        XCTAssertEqual(EonColumnsListKind(route: .notes(.unsorted)), .drafts)
        XCTAssertEqual(EonColumnsListKind(route: .notes(.starred)), .starred)
        XCTAssertEqual(EonColumnsListKind(route: .notes(.archive)), .archive)
        XCTAssertEqual(EonColumnsListKind(route: .notes(.trash)), .trash)
        XCTAssertEqual(EonColumnsListKind(route: .folder("f1")), .folder("f1"))
        XCTAssertEqual(EonColumnsListKind(route: .tag("t1")), .tag("t1"))
        XCTAssertEqual(EonColumnsListKind(route: .shared), .shared)
        XCTAssertEqual(EonColumnsListKind(route: .web("/folders")), .folders)
        XCTAssertNil(EonColumnsListKind(route: .notes(.templates)))
        XCTAssertNil(EonColumnsListKind(route: .home))
        XCTAssertNil(EonColumnsListKind(route: .note("n1")))
    }

    func testColumnsLogicGroupingAndStepping() {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(secondsFromGMT: 0)!
        let now = cal.date(from: DateComponents(year: 2026, month: 12, day: 12, hour: 14))!
        let todayMs = now.timeIntervalSince1970 * 1000
        let yesterdayMs = cal.date(byAdding: .day, value: -1, to: now)!.timeIntervalSince1970 * 1000
        let weekMs = cal.date(byAdding: .day, value: -5, to: now)!.timeIntervalSince1970 * 1000
        let monthMs = cal.date(byAdding: .day, value: -20, to: now)!.timeIntervalSince1970 * 1000
        let olderSameYearMs = cal.date(from: DateComponents(year: 2026, month: 5, day: 10, hour: 12))!.timeIntervalSince1970 * 1000
        let priorYearMs = cal.date(from: DateComponents(year: 2025, month: 5, day: 10, hour: 12))!.timeIntervalSince1970 * 1000

        XCTAssertEqual(EonColumnsLogic.dateGroup(timestampMs: todayMs, now: now, calendar: cal), "Today")
        XCTAssertEqual(EonColumnsLogic.dateGroup(timestampMs: yesterdayMs, now: now, calendar: cal), "Yesterday")
        XCTAssertEqual(EonColumnsLogic.dateGroup(timestampMs: weekMs, now: now, calendar: cal), "Previous 7 days")
        XCTAssertEqual(EonColumnsLogic.dateGroup(timestampMs: monthMs, now: now, calendar: cal), "Previous 30 days")
        XCTAssertEqual(EonColumnsLogic.dateGroup(timestampMs: olderSameYearMs, now: now, calendar: cal), "May")
        XCTAssertEqual(EonColumnsLogic.dateGroup(timestampMs: priorYearMs, now: now, calendar: cal), "May 2025")

        let sample = [
            (id: "b", starred: false, ts: todayMs),
            (id: "c", starred: false, ts: yesterdayMs),
            (id: "a", starred: true, ts: monthMs),
        ]
        let withPinned = EonColumnsLogic.groupNotes(sample, isStarred: \.starred, timestampMs: \.ts, includePinned: true, now: now, calendar: cal)
        XCTAssertEqual(withPinned.map(\.title), ["Pinned", "Today", "Yesterday"])
        let withoutPinned = EonColumnsLogic.groupNotes(sample, isStarred: \.starred, timestampMs: \.ts, includePinned: false, now: now, calendar: cal)
        XCTAssertEqual(withoutPinned.map(\.title), ["Today", "Yesterday", "Previous 30 days"])

        let ordered = ["n1", "n2", "n3"]
        XCTAssertEqual(EonColumnsLogic.pickNote(orderedIds: ordered, currentId: "n2", rememberedId: "n3"), "n2")
        XCTAssertEqual(EonColumnsLogic.pickNote(orderedIds: ordered, currentId: "gone", rememberedId: "n3"), "n3")
        XCTAssertEqual(EonColumnsLogic.pickNote(orderedIds: ordered, currentId: nil, rememberedId: nil), "n1")
        XCTAssertEqual(EonColumnsLogic.noteAfterLeaving(leavingId: "n1", orderedIds: ordered), "n2")
        XCTAssertEqual(EonColumnsLogic.noteAfterLeaving(leavingId: "n3", orderedIds: ordered), "n2")
        XCTAssertEqual(EonColumnsLogic.noteAfterLeaving(leavingId: "n1", orderedIds: ["n1"]), nil)
        XCTAssertEqual(EonColumnsLogic.stepNote(currentId: "n1", orderedIds: ordered, delta: 1), "n2")
        XCTAssertEqual(EonColumnsLogic.stepNote(currentId: "n1", orderedIds: ordered, delta: -1), nil)

        var map: [String: String] = [:]
        for i in 0..<210 {
            map = EonColumnsLogic.rememberNote(listPath: "/folders/\(i)", noteId: "note-\(i)", existing: map)
        }
        XCTAssertEqual(map.count, EonColumnsLogic.maxRememberedLists)
    }

    func testColumnsManualOrderIsOneList() {
        let rows = [(id: "a", starred: false, ts: 3.0), (id: "p", starred: true, ts: 1.0), (id: "b", starred: false, ts: 2.0)]
        let groups = EonColumnsLogic.groupNotes(rows, isStarred: \.starred, timestampMs: \.ts, includePinned: true, byDate: false)
        XCTAssertEqual(groups.map(\.title), ["Pinned", "Notes"])
        XCTAssertEqual(groups[1].items.map(\.id), ["a", "b"])
        let plain = EonColumnsLogic.groupNotes(rows, isStarred: \.starred, timestampMs: \.ts, includePinned: false, byDate: false)
        XCTAssertEqual(plain.map(\.title), [""])
    }

    func testColumnsDropSendsEachMovedNoteAndWhatItFollows() {
        let order = ["a", "b", "c", "d"]
        func steps(_ ids: [String], _ target: String, _ below: Bool) -> [String] {
            EonColumnsLogic.arrangeSteps(moving: ids, target: target, below: below, order: order).map { "\($0.id)>\($0.after ?? "-")" }
        }
        XCTAssertEqual(steps(["d"], "a", false), ["d>-"])
        XCTAssertEqual(steps(["a"], "c", true), ["a>c"])
        XCTAssertEqual(steps(["d", "a"], "c", false), ["a>b", "d>a"], "several keep their order")
        XCTAssertEqual(steps(["b"], "a", true), [], "dropped where it was")
        XCTAssertEqual(steps(["b"], "b", true), [])
        XCTAssertEqual(steps(["elsewhere"], "b", true), [])
    }

    func testColumnsKeys() {
        XCTAssertEqual(EonColumnKey(keyCode: 0, characters: "a", modifiers: .command), .selectAll)
        XCTAssertNil(EonColumnKey(keyCode: 0, characters: "a", modifiers: []))
        XCTAssertNil(EonColumnKey(keyCode: 0, characters: "A", modifiers: [.command, .shift]))
        XCTAssertEqual(EonColumnKey(keyCode: 53, characters: "\u{1b}", modifiers: []), .clear)
        XCTAssertEqual(EonColumnKey(keyCode: 125, characters: nil, modifiers: []), .step(1))
        XCTAssertEqual(EonColumnKey(keyCode: 126, characters: nil, modifiers: []), .step(-1))
        XCTAssertNil(EonColumnKey(keyCode: 126, characters: nil, modifiers: .option))
    }

    @MainActor
    func testColumnsSelectAllAndEveryAction() async throws {
        let defaults = UserDefaults(suiteName: "folevi.columns.select.tests")!
        defaults.removePersistentDomain(forName: "folevi.columns.select.tests")
        let frame = FrameModel(client: DemoEngine().client())
        defer { frame.stop() }
        let column = EonNoteColumnModel(kind: .all, frame: frame, defaults: defaults)
        defer { column.tearDown() }
        for _ in 0..<200 where !column.canSelectAll { try await Task.sleep(for: .milliseconds(20)) }
        XCTAssertTrue(column.canSelectAll)
        XCTAssertFalse(column.allSelected)
        column.selectAll()
        XCTAssertTrue(column.allSelected)
        XCTAssertEqual(column.notesModel?.selection, Set(column.orderedIds))
        XCTAssertTrue(column.bulkActions.contains(.tags))
        XCTAssertTrue(column.bulkActions.contains(.move))
        XCTAssertTrue(column.bulkActions.contains(.trash))
        XCTAssertFalse(column.bulkActions.contains(.openTabs), "Columns has no tab strip")
    }

    @MainActor
    func testColumnsSayWhenATrashedNoteWasDeleted() {
        var item = EonColumnRowItem(id: "n", title: "Plan", icon: nil, excerpt: "", timestampMs: Date().timeIntervalSince1970 * 1000, folderChip: nil, starred: false, encrypted: false, archived: false, inTrash: true, sharedBy: nil, noteRow: nil)
        XCTAssertFalse(EonColumnTime.text(item).hasPrefix("Deleted"))
        item.deletedAtMs = (Date().timeIntervalSince1970 - 7200) * 1000
        XCTAssertTrue(EonColumnTime.text(item).hasPrefix("Deleted "))
    }

    @MainActor
    func testPaletteAsksEveryPlaceWithoutFilters() {
        let frame = FrameModel(client: DemoEngine().client())
        defer { frame.stop() }
        let search = EonPaletteSearch(frame: frame)
        search.folderId = "f1"
        search.creatorId = "u2"
        let here = search.args("plan", meaning: true)
        XCTAssertEqual(here.scope, .place)
        XCTAssertEqual(here.folderId, "f1")
        XCTAssertEqual(here.creatorId, "u2")
        XCTAssertEqual(here.meaning, true)
        XCTAssertTrue(search.hasFilters)
        search.everywhere = true
        let all = search.args("plan", meaning: true)
        XCTAssertEqual(all.scope, .everywhere)
        XCTAssertNil(all.folderId)
        XCTAssertNil(all.creatorId)
        XCTAssertNil(all.meaning)
        XCTAssertFalse(search.hasFilters)
        search.clearFilters()
        XCTAssertNil(search.creatorId)
    }

    func testPaletteSaysWhereTheWordsAre() {
        XCTAssertEqual(EonPaletteFound.fileLabel("pdf", page: 3), "In PDF, page 3")
        XCTAssertEqual(EonPaletteFound.fileLabel("pdf", page: nil), "In PDF")
        XCTAssertEqual(EonPaletteFound.fileLabel("image", page: nil), "In image")
        XCTAssertEqual(EonPaletteFound.fileLabel("handwriting", page: nil), "In handwriting")
        XCTAssertEqual(EonPaletteFound(place: "Studio", file: "In image").line(snippet: "receipt"), "Studio · In image · receipt")
        XCTAssertNil(EonPaletteFound().line(snippet: "receipt"))
    }

    @MainActor
    func testColumnsKeepTheOpenNoteWhenItsRowIsntLoaded() {
        XCTAssertEqual(EonColumnsLogic.noteToShow(openId: "older", orderedIds: ["n1", "n2"], rememberedId: "n2"), "older")
        XCTAssertEqual(EonColumnsLogic.noteToShow(openId: nil, orderedIds: ["n1", "n2"], rememberedId: "n2"), "n2")
        XCTAssertEqual(EonColumnsLogic.noteToShow(openId: nil, orderedIds: ["n1", "n2"], rememberedId: nil), "n1")

        let defaults = UserDefaults(suiteName: "folevi.columns.tests")!
        defaults.removePersistentDomain(forName: "folevi.columns.tests")
        let frame = FrameModel(client: DemoEngine().client())
        defer { frame.stop() }
        let column = EonNoteColumnModel(kind: .all, frame: frame, defaults: defaults)
        defer { column.tearDown() }
        var selected: [String] = []
        var emptied = 0
        column.onSelectNote = { selected.append($0) }
        column.onEmptyColumn = { emptied += 1 }
        XCTAssertEqual(column.ensureValidOpenNote(currentNoteId: "not-in-this-list"), "not-in-this-list")
        column.moveOnIfNoteLeft(currentNoteId: "not-in-this-list")
        XCTAssertEqual(selected, [], "a note outside the column's rows is never swapped for another")
        XCTAssertEqual(emptied, 0)
    }

    func testColumnsLayoutGeometryAndClamp() {
        XCTAssertEqual(EonColumnsLogic.clampColumnWidth(180, availableWidth: 1000), 240)
        XCTAssertEqual(EonColumnsLogic.clampColumnWidth(600, availableWidth: 1000), 480)
        XCTAssertEqual(EonColumnsLogic.clampColumnWidth(400, availableWidth: 640), 280)

        let bounds = CGRect(x: 0, y: 0, width: 1280, height: 820)
        let f = EonFrameLayout.layout(
            bounds: bounds,
            sidebarWidth: 238,
            sidebarHidden: false,
            inspectorShown: false,
            focusBarHidden: false,
            columnsOn: true,
            columnActive: true,
            columnWidth: 300
        )
        XCTAssertEqual(f.noteColumn, CGRect(x: 238, y: 0, width: 300, height: 820 - MacLook.titleBarHeight))
        XCTAssertEqual(f.columnDivider, CGRect(x: 538 - EonFrameLayout.dividerHitWidth / 2, y: 0, width: EonFrameLayout.dividerHitWidth, height: 820 - MacLook.titleBarHeight))
        XCTAssertEqual(f.card.minX, 538)
        XCTAssertEqual(f.card.maxX, 1280 - MacLook.containerMargin)
    }

    func testFloatingNoteFullBleedLayout() {
        let bounds = CGRect(x: 0, y: 0, width: 380, height: 480)
        let f = EonFloatingLayout.layout(bounds: bounds, titleBarHeight: 28)
        XCTAssertEqual(f.webView, bounds)
        XCTAssertEqual(f.overlayBar.minX, 0)
        XCTAssertEqual(f.overlayBar.width, 380)
        XCTAssertEqual(f.overlayBar.maxY, 480)
        XCTAssertEqual(f.overlayBar.height, 36)
        XCTAssertGreaterThan(f.editorTopInset, 28)
    }

    /// A tab scrolled into the strip lands clear of the fades at both ends, not half under one.
    @MainActor
    func testRevealedTabClearsTheFades() {
        typealias Strip = EonTabStripView
        // In the middle, clear of both ends: the strip stays put.
        XCTAssertEqual(Strip.revealOffset(x: 300, width: 90, offset: 200, available: 500, limit: 600), 200)
        // Inside the edge but under the trailing fade.
        XCTAssertEqual(Strip.revealOffset(x: 600, width: 90, offset: 200, available: 500, limit: 600), 216)
        // Under the leading fade, and past it.
        XCTAssertEqual(Strip.revealOffset(x: 210, width: 90, offset: 200, available: 500, limit: 600), 184)
        XCTAssertEqual(Strip.revealOffset(x: 0, width: 90, offset: 200, available: 500, limit: 600), 0)
        // The last tab goes to the very end, the first to the very start.
        XCTAssertEqual(Strip.revealOffset(x: 1010, width: 90, offset: 200, available: 500, limit: 600), 600)
        XCTAssertEqual(Strip.revealOffset(x: 0, width: 90, offset: 0, available: 500, limit: 600), 0)
    }

    /// A tab scrolled out of the strip takes no clicks where it's hidden (it lay over the sidebar's button).
    @MainActor
    func testHiddenTabsTakeNoClicks() {
        let r = EonTabFrameRegistry()
        r.trackFrame = CGRect(x: 100, y: 0, width: 400, height: 34)
        r.stripFrames = ["gone": CGRect(x: -80, y: 3, width: 90, height: 28), "half": CGRect(x: 60, y: 3, width: 90, height: 28), "on": CGRect(x: 200, y: 3, width: 90, height: 28)]
        XCTAssertFalse(r.shows("gone", at: 45))
        XCTAssertFalse(r.shows("half", at: 10))
        XCTAssertTrue(r.shows("half", at: 60))
        XCTAssertTrue(r.shows("on", at: 45))
    }
}
