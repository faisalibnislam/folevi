// Folevi's native frame controller: bridges each main window's Page View (WKWebView in native chrome mode)
// to FoleviEngine, FoleviMac's FrameRootViewController, and Folevi's native right-side EonNoteInspector.
import AppKit
import UserNotifications
import WebKit
import FoleviEngine
import FoleviDesign
import FoleviMac
import FoleviScreens

@MainActor
enum NativeFrame {
    private static let env = ProcessInfo.processInfo.environment

    /// Main windows always run Folevi's native frame unless FOLEVI_WEB_FRAME=1 is explicitly passed.
    static var enabled: Bool {
        if env["FOLEVI_WEB_FRAME"] == "1" { return false }
        if Paths.defaults.bool(forKey: "folevi.webFrame") { return false }
        return !Paths.testing || env["FOLEVI_FRAME_TEST"] == "1"
    }

    /// Debug builds only: run against the scripted demo engine without a web export.
    static var demo: Bool {
        #if DEBUG
        return env["FOLEVI_FRAME_DEMO"] == "1"
        #else
        return false
        #endif
    }

    private static var installed = false
    private static var searchShortcutMonitor: Any?

    static func install() {
        guard !installed else { return }
        installed = true
        EonFonts.install()
        // Draw note and folder cards live: nested ImageRenderer + drawingGroup() in CardPictures causes
        // peeking note previews inside folder cards to flash black/inverted on macOS 26 when not hovered.
        if env["FOLEVI_CARD_PICTURES"] != "1" {
            CardPictures.enabled = false
        }
        WebSidebarController.defaults = Paths.defaults
        FrameRootViewController.nativeGates = env["FOLEVI_WEB_GATES"] != "1"
        EonModalFixer.install()
        installSearchShortcut()
        // A menu closes when the person switches to another app (⌘Tab leaves no click to close it with, and these
        // stand over every app's windows).
        NotificationCenter.default.addObserver(forName: NSApplication.didResignActiveNotification, object: nil, queue: .main) { _ in
            MainActor.assumeIsolated { closeMenus() }
        }
        #if DEBUG
        installEval()
        #endif
    }

    /// The frame's small menus and popovers, all closed.
    static func closeMenus() {
        EonAccountMenu.shared.close()
        EonSyncPopover.shared.close()
        EonNotificationsPopover.shared.close()
        EonSidebarMenuPopover.shared.close()
    }

    /// Open Quickly (⌘K) while the editor has keyboard focus runs immediately so typed keys go to search.
    private static func installSearchShortcut() {
        guard searchShortcutMonitor == nil else { return }
        searchShortcutMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { e in
            guard e.modifierFlags.contains(.command),
                  let window = e.window,
                  let main = WindowManager.shared.mains.first(where: { $0.window === window }),
                  let frame = main.frame,
                  let item = MainMenu.shared.itemsById["file.open-quickly"], item.isEnabled,
                  EarlyKeys.matches(characters: e.charactersIgnoringModifiers, modifiers: e.modifierFlags, key: item.keyEquivalent, mask: item.keyEquivalentModifierMask),
                  let responder = window.firstResponder as? NSView,
                  responder === main.view || responder.isDescendant(of: main.view)
            else { return e }
            EonCommandPalette.shared.show(model: frame.model, parent: window)
            return nil
        }
    }

    static func controller(for view: FoleviWebView?) -> FrameController? {
        guard let view else { return nil }
        return WindowManager.shared.mains.first { $0.view === view }?.frame
    }

    static func showsNote(_ view: FoleviWebView) -> Bool {
        guard let frame = controller(for: view) else { return true }
        return frame.model.route.isNote
    }

    static func pageEvent(_ view: FoleviWebView, _ event: PageLifecycle) {
        controller(for: view)?.transport?.pageEvent(event)
    }

    static func handle(_ command: [String: Any], to view: FoleviWebView) -> Bool {
        guard let frame = controller(for: view) else { return false }
        return frame.handle(command)
    }

    #if DEBUG
    private static func installEval() {
        MacEval.commands["inspector"] = { req, done in
            guard let frame = WindowManager.shared.frontMain?.frame else { return done(["error": "no frame"]) }
            switch req["do"] as? String ?? "status" {
            case "open":
                let name = req["tab"] as? String ?? "style"
                let tab = EonInspectorTab(rawValue: name) ?? .style
                frame.container.openInspector(tab)
            case "close":
                frame.container.closeInspector()
            case "toggle":
                let tab = (req["tab"] as? String).flatMap(EonInspectorTab.init(rawValue:))
                frame.container.toggleInspector(tab)
            default:
                break
            }
            done([
                "open": frame.container.isInspectorShown,
                "tab": frame.container.inspectorState.tab.rawValue,
                "overlay": frame.container.inspectorState.isOverlay,
            ])
        }
        MacEval.commands["eonNav"] = { req, done in
            guard let frame = WindowManager.shared.frontMain?.frame else { return done(["error": "no frame"]) }
            if let path = req["path"] as? String {
                frame.model.open(FrameRoute(path: path))
            }
            if let sw = req["sidebarWidth"] as? Double {
                frame.container.setSidebarWidth(CGFloat(sw), animated: false)
            }
            if req["resetSidebarWidth"] as? Bool == true {
                frame.container.resetSidebarWidth(animated: false)
            }
            if let theme = req["appearance"] as? String, let win = frame.window {
                let look: NSAppearance? = theme == "dark" ? NSAppearance(named: .darkAqua) : (theme == "light" ? NSAppearance(named: .aqua) : nil)
                NSApp.appearance = look
                win.appearance = look
                EonModalFixer.syncAttachedSheets(of: win)
            }
            if let fm = req["focusMode"] as? Bool, fm != frame.model.focusMode {
                frame.model.editor(.focusToggle)
            }
            if let cols = req["columns"] as? Bool {
                frame.container.chrome.setColumns(cols)
            }
            if let ov = req["overview"] as? Bool {
                frame.model.overviewShown = ov
            }
            if let modal = req["modal"] as? String {
                switch modal {
                case "palette":
                    if let win = frame.window {
                        EonCommandPalette.shared.show(model: frame.model, parent: win, query: req["query"] as? String ?? "")
                    }
                case "account":
                    if let win = frame.window {
                        EonAccountMenu.shared.show(model: frame.model, in: win, anchor: nil)
                    }
                case "newFolder":
                    EonDialogs.newFolder(frame.model, in: frame.window)
                case "moveFolder":
                    if let first = frame.model.folders.value?.folders.first {
                        EonDialogs.moveFolder(frame.model, first, in: frame.window)
                    }
                case "folderColor":
                    if let first = frame.model.folders.value?.folders.first {
                        EonDialogs.folderColor(frame.model, first, in: frame.window)
                    }
                case "moveNotesSheet":
                    FrameDialogs.moveNotes(frame.model, ids: ["demo-note"], title: "Kyoto in November", currentFolderId: .some(nil))
                case "notifications":
                    if let win = frame.window {
                        EonNotificationsPopover.shared.toggle(model: frame.model, in: win, anchor: nil)
                    }
                case "sync":
                    if let win = frame.window {
                        EonSyncPopover.shared.toggle(model: frame.model, in: win, anchor: nil)
                    }
                case "sidebarMenu":
                    if let win = frame.window {
                        EonSidebarMenuPopover.shared.toggle(model: frame.model, chrome: frame.container.chrome, in: win, anchor: nil)
                    }
                case "dismiss":
                    EonDialogs.close(restoreFocus: false)
                    EonAccountMenu.shared.close()
                    EonSyncPopover.shared.close()
                    EonSidebarMenuPopover.shared.close()
                    EonNotificationsPopover.shared.close()
                    EonCommandPalette.shared.close(restoreFocus: false)
                    FrameSheets.dismissAll()
                default:
                    break
                }
            }
            if req["settings"] as? Bool == true {
                SettingsWindow.shared.show(section: req["section"] as? String)
            }
            if req["closeSettings"] as? Bool == true {
                SettingsWindow.shared.window?.close()
            }
            if let noteId = req["floatNote"] as? String {
                FloatingNotes.float(noteId, place: frame.place)
            }
            let primaryScreenHeight = NSScreen.screens.first?.frame.height ?? NSScreen.main?.frame.height ?? 900
            func cgRectDict(_ r: NSRect?) -> [String: Int]? {
                guard let r else { return nil }
                return [
                    "x": Int(r.minX.rounded()),
                    "y": Int((primaryScreenHeight - r.maxY).rounded()),
                    "w": Int(r.width.rounded()),
                    "h": Int(r.height.rounded()),
                ]
            }
            let activeCardRect =
                EonGlassPanel.cardScreenFrame(of: EonDialogs.panel)
                ?? EonGlassPanel.cardScreenFrame(of: EonAccountMenu.shared.panel)
                ?? EonGlassPanel.cardScreenFrame(of: EonSyncPopover.shared.panel)
                ?? EonGlassPanel.cardScreenFrame(of: EonNotificationsPopover.shared.panel)
                ?? EonGlassPanel.cardScreenFrame(of: EonCommandPalette.shared.panel)
            var navOut: [String: Any] = [
                "route": frame.model.route.path,
                "isNote": frame.model.route.isNote,
                "focusMode": frame.model.focusMode,
                "overviewShown": frame.model.overviewShown,
                "inspectorOpen": frame.container.isInspectorShown,
                "sidebarWidth": Double(frame.container.chrome.effectiveSidebarWidth),
                "sheetShowing": FrameSheets.isShowing(frame.model),
                "paletteShowing": EonCommandPalette.shared.isShown,
                "syncPopoverShowing": EonSyncPopover.shared.isShown,
                "sidebarMenuPopoverShowing": EonSidebarMenuPopover.shared.isShown,
                "notificationsPopoverShowing": EonNotificationsPopover.shared.isShown,
                "columnsOn": frame.container.chrome.columnsOn,
                "columnActive": frame.container.chrome.isColumnActive,
                "accountMenuShowing": EonAccountMenu.shared.isShown,
                "paletteWindowNumber": EonCommandPalette.shared.panel?.windowNumber ?? 0,
                "attachedSheetFrame": frame.window?.attachedSheet.map { NSStringFromRect($0.frame) } ?? "",
                "windowNumber": frame.window?.windowNumber ?? 0,
                "floatWindowNumber": FloatingNotes.open.last?.window?.windowNumber ?? 0,
                "sheetWindowNumber": frame.window?.attachedSheet?.windowNumber ?? 0,
            ]
            if let winRect = cgRectDict(frame.window?.frame) { navOut["windowCGRect"] = winRect }
            if let cardRect = cgRectDict(activeCardRect) { navOut["cardCGRect"] = cardRect }
            done(navOut)
        }
        // Posts a notification the screens listen to in tests ("folevi.calendar.layout", "folevi.planner.show", ...).
        MacEval.commands["post"] = { req, done in
            guard let name = req["name"] as? String else { return done(["error": "missing name"]) }
            NotificationCenter.default.post(name: .init(name), object: req["value"] as? String)
            done(["value": true])
        }
        MacEval.commands["eonShot"] = { req, done in
            guard let path = req["out"] as? String else { return done(["error": "missing out"]) }
            let target = req["target"] as? String ?? "main"
            @MainActor func snapView(_ v: NSView) -> Bool {
                v.layoutSubtreeIfNeeded()
                let b = v.bounds
                guard b.width > 1, b.height > 1, let rep = v.bitmapImageRepForCachingDisplay(in: b) else { return false }
                v.cacheDisplay(in: b, to: rep)
                guard let png = rep.representation(using: .png, properties: [:]) else { return false }
                return (try? png.write(to: URL(fileURLWithPath: path))) != nil
            }
            switch target {
            case "palette":
                guard let cv = EonGlassPanel.cardView(of: EonCommandPalette.shared.panel) else {
                    return done(["error": "no palette"])
                }
                let ok = snapView(cv)
                done(["ok": ok, "size": "\(Int(cv.bounds.width))x\(Int(cv.bounds.height))"])
            case "account":
                guard let cv = EonGlassPanel.cardView(of: EonAccountMenu.shared.panel) else {
                    return done(["error": "no account menu"])
                }
                let ok = snapView(cv)
                done(["ok": ok, "size": "\(Int(cv.bounds.width))x\(Int(cv.bounds.height))"])
            case "sheet":
                guard let sheet = WindowManager.shared.frontMain?.window?.attachedSheet, let cv = sheet.contentView else {
                    return done(["error": "no attached sheet"])
                }
                let ok = snapView(cv)
                done(["ok": ok, "size": "\(Int(cv.bounds.width))x\(Int(cv.bounds.height))", "safeTop": Double(cv.safeAreaInsets.top)])
            case "popover":
                if let cv = EonGlassPanel.cardView(of: EonNotificationsPopover.shared.panel), EonNotificationsPopover.shared.isShown {
                    let ok = snapView(cv)
                    return done(["ok": ok, "size": "\(Int(cv.bounds.width))x\(Int(cv.bounds.height))"])
                }
                if let cv = EonGlassPanel.cardView(of: EonSyncPopover.shared.panel), EonSyncPopover.shared.isShown {
                    let ok = snapView(cv)
                    return done(["ok": ok, "size": "\(Int(cv.bounds.width))x\(Int(cv.bounds.height))"])
                }
                if let cv = EonGlassPanel.cardView(of: EonSidebarMenuPopover.shared.panel), EonSidebarMenuPopover.shared.isShown {
                    let ok = snapView(cv)
                    return done(["ok": ok, "size": "\(Int(cv.bounds.width))x\(Int(cv.bounds.height))"])
                }
                let popWin = NSApp.windows.first { w in
                    w.isVisible && NSStringFromClass(type(of: w)).contains("Popover")
                }
                guard let cv = popWin?.contentView else { return done(["error": "no popover"]) }
                let ok = snapView(cv)
                done(["ok": ok, "size": "\(Int(cv.bounds.width))x\(Int(cv.bounds.height))"])
            case "settings":
                guard let cv = SettingsWindow.shared.window?.contentView else { return done(["error": "no settings"]) }
                let ok = snapView(cv)
                done(["ok": ok, "size": "\(Int(cv.bounds.width))x\(Int(cv.bounds.height))"])
            default:
                guard let main = WindowManager.shared.frontMain, let cv = main.window?.contentView else {
                    return done(["error": "no main window"])
                }
                MacEval.windowShot(content: cv, page: main.view, path: path, done: done)
            }
        }
    }
    #endif
}

/// Mac engine transport: WebViewTransport plus the `/_bridge/<id>` route for payloads over 256 KB.
@MainActor
final class MacEngineTransport: EngineTransport {
    let inner: WebViewTransport
    var onBatch: (@MainActor @Sendable (Data) -> Void)?
    var onLifecycle: (@MainActor @Sendable (PageLifecycle) -> Void)?

    init(view: WKWebView) {
        inner = WebViewTransport(webView: view, allowed: [.mac])
        inner.onBatch = { [weak self] data in self?.receive(data) }
        inner.onLifecycle = { [weak self] e in self?.onLifecycle?(e) }
    }

    func call(_ message: String) async throws -> Data { try await inner.call(message) }

    func pageEvent(_ event: PageLifecycle) {
        switch event {
        case .reloading: inner.pageWillReload()
        case .terminated: inner.contentProcessDidTerminate()
        }
    }

    func detach() { inner.detach() }

    private static let pointerDecoder = JSONDecoder()

    private func receive(_ data: Data) {
        // BigBatchPointer is strictly a tiny {"bodyId":"..."} envelope (< 256 bytes); skip decoding full engine batches.
        if data.count < 256, data.first == UInt8(ascii: "{"),
           let pointer = try? Self.pointerDecoder.decode(BigBatchPointer.self, from: data) {
            if let body = BridgeBodies.shared.takeCall(pointer.bodyId) { onBatch?(body) }
            return
        }
        onBatch?(data)
    }
}

/// One main window's native frame: EngineClient, FrameModel, EonWindowRootViewController, and host actions.
@MainActor
final class FrameController: FrameHost {
    let model: FrameModel
    let container: EonWindowRootViewController
    var root: FrameRootViewController { container.frameRoot }
    let transport: MacEngineTransport?
    private(set) var demoEngine: DemoEngine?
    weak var window: NSWindow?
    private(set) weak var page: FoleviWebView?
    let place: String?

    init(window: NSWindow, view: FoleviWebView, place: String?, start: String?, tabs: TabsModel.Saved?, demo forced: DemoEngine? = nil) {
        self.window = window
        self.page = view
        self.place = place
        let client: EngineClient
        if forced != nil || NativeFrame.demo {
            let demo = forced ?? DemoEngine()
            demoEngine = demo
            client = demo.client()
            transport = nil
        } else {
            let t = MacEngineTransport(view: view)
            transport = t
            client = EngineClient(
                transport: t,
                place: place ?? "",
                app: AppInfo(platform: .macos, version: Paths.version, build: Paths.build, protocol: EngineContract.protocolVersion, schemaHash: EngineContract.schemaHash)
            )
        }
        model = FrameModel(client: client)
        if demoEngine == nil {
            model.touchId = TouchIdHook(
                status: { let k = E2eeKeys.shared.settings(); return (k.touchId, k.available) },
                turnOn: { try await E2eeKeys.shared.setFaceId(true).touchId },
                turnOff: { try await E2eeKeys.shared.setFaceId(false).touchId }
            )
        } else {
            model.touchId = TouchIdHook(status: { (false, true) }, turnOn: { true })
        }
        let targetPlace = place
        container = EonWindowRootViewController(model: model, pageView: view) { noteId in
            FloatingNotes.float(noteId, place: targetPlace)
        }
        model.host = self
        model.floatingNotes = FloatingNotes.ids(place: place)
        if let tabs { model.restore(tabs) }
        if let start, start != "/", start != "/native" { model.open(FrameRoute(path: start)) }

        appearanceWatch = Observer { [weak self] in
            guard let self else { return }
            let pinned = Self.appearance(self.model.session.value?.appearance)
            if self.window?.appearance?.name != pinned?.name {
                self.window?.appearance = pinned
                CardPictures.shared.relieve()
                if let pending = FrameController.pendingSpaceAfterPlaceSwitch,
                   pending.place == self.place,
                   let s = self.model.session.value,
                   s.spaces.contains(where: { $0.id == pending.space }) {
                    FrameController.pendingSpaceAfterPlaceSwitch = nil
                    if s.space != pending.space {
                        self.model.switchSpace(pending.space)
                    }
                }
                if let win = self.window { EonModalFixer.syncAttachedSheets(of: win) }
            }
            if NSApp.appearance?.name != pinned?.name {
                NSApp.appearance = pinned
            }
        }
        titleWatch = Observer { [weak self] in
            guard let self, let window = self.window else { return }
            let active = self.model.tabs.active.title
            var title = active.isEmpty ? "Folevi" : active
            if Chrome.places.count > 1, let label = Chrome.placeLabel(self.place) { title += " (\(label))" }
            if window.title != title { window.title = title }
        }
    }

    private var appearanceWatch: Observer?
    private var titleWatch: Observer?

    static func appearance(_ setting: SessionValue.Appearance?) -> NSAppearance? {
        switch setting {
        case .light?: NSAppearance(named: .aqua)
        case .dark?: NSAppearance(named: .darkAqua)
        default: nil
        }
    }

    /// The marker script for a Page View (protocol.ts NativeChromeMarker), injected at document start.
    static func markerScript(place: String?) -> WKUserScript {
        let source = WebViewTransport.markerScript(NativeChromeMarker(platform: .macos, protocol: EngineContract.protocolVersion, place: place))
        return WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true)
    }

    func stop() {
        appearanceWatch?.cancel()
        appearanceWatch = nil
        titleWatch?.cancel()
        titleWatch = nil
        container.stop()
        EonNotificationsPopover.shared.forget(frame: model)
        model.stop()
        transport?.detach()
    }

    // MARK: - App Commands

    func handle(_ command: [String: Any]) -> Bool {
        switch command["type"] as? String {
        case "navigate":
            guard let path = command["path"] as? String else { return true }
            if path.hasPrefix("/settings") {
                let parts = path.split(separator: "/")
                let section = parts.count >= 2 ? String(parts[1].split(separator: "?").first ?? "") : nil
                SettingsWindow.shared.show(section: section?.isEmpty == false ? section : nil)
            } else if path == "/inbox" || path.hasPrefix("/inbox?") || path.hasPrefix("/inbox/") {
                let m = self.model
                m.perform {
                    let res = try await m.client.command(.inboxOpen())
                    m.open(.note(res.id))
                }
            } else {
                model.open(FrameRoute(path: path))
            }
            return true
        case "new-note":
            model.newNote()
            return true
        case "menu":
            guard let id = command["id"] as? String else { return true }
            return FrameCommands.run(id, frame: self)
        case "notification":
            let action = command["action"] as? String ?? "open"
            if action == "open" || action == UNNotificationDefaultActionIdentifier {
                if let path = command["path"] as? String { model.open(FrameRoute(path: path)) }
            } else if let id = command["id"] as? String {
                let text = (command["text"] as? String).flatMap { $0.isEmpty ? nil : $0 }
                model.notificationAction(id: id, action: action, text: text, thread: command["thread"] as? String)
            }
            return true
        case "new-note-with-text":
            let ask = command["id"] as? String
            let text = command["text"] as? String ?? ""
            Task { @MainActor in
                do {
                    let id = try await model.newNote(text: text)
                    if let ask { Capabilities.answer(ask, ["ok": true, "id": id]) }
                } catch {
                    if let ask { Capabilities.answer(ask, ["ok": false, "message": (error as? EngineFailure)?.message ?? "Folevi couldn't make the note."]) }
                }
            }
            return true
        case "add-task":
            let ask = command["id"] as? String
            let text = command["text"] as? String ?? ""
            Task { @MainActor in
                do {
                    let r = try await model.addTask(text: text, dueDate: command["dueDate"] as? String)
                    if let ask { Capabilities.answer(ask, ["ok": true, "message": "Added to \(r.where)."]) }
                } catch {
                    if let ask { Capabilities.answer(ask, ["ok": false, "message": (error as? EngineFailure)?.message ?? "Folevi couldn't add the task."]) }
                }
            }
            return true
        default:
            return false
        }
    }

    // MARK: - FrameHost

    private static var pendingSpaceAfterPlaceSwitch: (place: String, space: String)?

    func frameOpenSettings(section: String?) { SettingsWindow.shared.show(section: section) }

    func frameSwitchPlace(_ place: String, space: String?) {
        guard ShellPlaces.has(place) else { return }
        if place == self.place, let space, !space.isEmpty {
            model.switchSpace(space)
            return
        }
        if let space, !space.isEmpty {
            Self.pendingSpaceAfterPlaceSwitch = (place: place, space: space)
        } else {
            Self.pendingSpaceAfterPlaceSwitch = nil
        }
        Places.shared.switchTo(place, path: "/documents", later: true)
    }

    func frameSignInAnotherAccount() {
        Task { @MainActor in
            guard let u = await ShellAuth.shared.signInAccount(window: window, provider: nil), let a = Places.shared.addAccount(u) else { return }
            Places.shared.switchTo(a.id, later: true)
        }
    }

    func frameSignOut(place: String) {
        guard let window else { return }
        let alert = NSAlert()
        let name = model.accountName.isEmpty ? "this account" : model.accountName
        alert.messageText = "Sign out of \(name)?"
        let pending = model.sync.value?.pending ?? 0
        alert.informativeText = pending > 0
            ? "\(pending) \(pending == 1 ? "change hasn't" : "changes haven't") reached Folevi yet. If you sign out now, \(pending == 1 ? "it" : "they") will be lost on this Mac."
            : "Your other accounts stay signed in on this Mac."
        alert.addButton(withTitle: pending > 0 ? "Sign Out Anyway" : "Sign Out")
        alert.addButton(withTitle: "Cancel")
        if pending > 0 { alert.alertStyle = .critical }
        alert.beginSheetModal(for: window) { response in
            guard response == .alertFirstButtonReturn else { return }
            Task { @MainActor in await Places.shared.signOut(place, next: nil) }
        }
    }

    func frameSignOutConfirmed(place: String) {
        Task { @MainActor in await Places.shared.signOut(place, next: nil) }
    }

    func frameDownloadFile(_ id: String) {
        model.perform { [model] in
            let res = try await model.client.query(.filesUrls(ids: [id]))
            guard let entry = res.urls[id], let raw = entry.url, let url = URL(string: raw) else {
                model.toast("Could not get download link for this file.", tone: .error)
                return
            }
            NSWorkspace.shared.open(url)
        }
    }

    func frameMoveOrCopy() {
        PlaceMove.present(from: root, model: model)
    }

    func frameMoveOrCopy(folders: [String], notes: [String]) {
        PlaceMove.present(from: root, model: model, request: MovePlacesRequest(folders: folders, notes: notes))
    }

    func frameOpenHelp() {
        model.open(.web("/help"))
        window?.makeKeyAndOrderFront(nil)
    }

    func frameOpenExternal(_ url: URL) {
        guard let scheme = url.scheme?.lowercased(), ["http", "https", "mailto"].contains(scheme) else { return }
        switch Links.target(url) {
        case .app(let path): model.open(FrameRoute(path: path))
        case .browser: Navigation.shared.openExternally(url)
        case .ignore: break
        }
    }

    func frameOpenInNewWindow(_ route: FrameRoute) {
        WindowManager.shared.openMain(path: route.path)
        NSApp.activate()
    }

    func frameStateChanged() { WindowRestore.changed() }

    var frameCanFloatNotes: Bool { true }

    func frameFloatNote(_ id: String) { FloatingNotes.float(id, place: place) }

    var sidebar: WebSidebarController { root.split.sidebar }
}

/// Menu bar commands routed natively in Folevi.
@MainActor
enum FrameCommands {
    static func run(_ id: String, frame: FrameController) -> Bool {
        guard id.hasPrefix("format.") && id != "format.style" else { return perform(id, frame: frame) }
        let key = pressedAsKey
        guard let page = keyboardPage(frame) else { return key ? true : perform(id, frame: frame) }
        pageKeyboard(page) { place in
            if place == .body || (!key && place == .none) { _ = perform(id, frame: frame) }
        }
        return true
    }

    static var pressedAsKey: Bool {
        guard let event = NSApp.currentEvent, event.type == .keyDown else { return false }
        return !event.modifierFlags.intersection([.command, .option, .control]).isEmpty
    }

    static func keyboardPage(_ frame: FrameController) -> FoleviWebView? {
        guard let page = frame.page, let view = frame.window?.firstResponder as? NSView, view === page || view.isDescendant(of: page) else { return nil }
        return page
    }

    enum PageKeyboard: String {
        case body, field, none
    }

    static func pageKeyboard(_ page: WKWebView, then: @escaping @MainActor (PageKeyboard) -> Void) {
        let script = """
        const a = document.activeElement;
        if (!a || a === document.body || a === document.documentElement) return "none";
        return a.classList.contains("fb-editor") && !a.closest("[data-node-view-wrapper]") ? "body" : "field";
        """
        page.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
            var place = PageKeyboard.none
            if case .success(let value) = result, let name = value as? String, let known = PageKeyboard(rawValue: name) { place = known }
            then(place)
        }
    }

    private static func sendToPage(_ id: String, frame: FrameController) {
        frame.page?.events.emit("FoleviDesktop", "command", ["type": "menu", "id": id])
    }

    private static func perform(_ id: String, frame: FrameController) -> Bool {
        let m = frame.model
        let noteOpen = m.route.isNote
        func block(_ b: EditorBlock) { m.editor(.format(block: b)) }
        switch id {
        case "file.new-note": m.newNote()
        case "file.new-from-template": m.open(.notes(.templates))
        case "file.new-folder": EonDialogs.newFolder(m, in: frame.window)
        case "file.quick-add-task": m.showQuickAdd(in: frame.window)
        case "file.new-tab":
            m.open(.home)
            if let win = frame.window { EonCommandPalette.shared.show(model: m, parent: win) }
        case "file.open-quickly", "edit.search-all", "go.search":
            if let win = frame.window { EonCommandPalette.shared.show(model: m, parent: win) }
        case "file.close-tab":
            if m.tabs.activeID == FrameTab.homeID { frame.window?.performClose(nil) } else { m.closeTab() }
        case "file.reopen-closed-tab": m.reopenClosedTab()
        case "file.tab-overview": m.overviewShown.toggle()
        case "file.export": if noteOpen { m.noteMenu(.export) }
        case "file.import": SettingsWindow.shared.show(section: SettingsWindow.importSection(session: m.session.value))
        case "note.star": if let id = m.route.noteId { m.star([id], !(m.noteMeta[id]?.starred ?? false)) }
        case "note.archive": if let id = m.route.noteId { m.archive([id], !(m.noteMeta[id]?.archived ?? false)) }
        case "note.move":
            if let noteId = m.route.noteId {
                let meta = m.noteMeta[noteId]
                EonDialogs.moveNotes(m, ids: [noteId], title: m.activeNote?.title ?? meta?.title, currentFolderId: .some(meta?.folder?.id), in: frame.window)
            }
        case "note.duplicate": if noteOpen { m.noteMenu(.duplicate) }
        case "note.history": if noteOpen { m.noteMenu(.history) }
        case "note.trash": if let id = m.route.noteId { trash(id, frame: frame) }
        case "note.copy-link":
            if let id = m.route.noteId {
                NSPasteboard.general.clearContents()
                NSPasteboard.general.setString(FoleviLinks.note(id), forType: .string)
                m.toast("Link copied")
            }
        case "format.bold": m.editor(.format(mark: .bold))
        case "format.italic": m.editor(.format(mark: .italic))
        case "format.underline": m.editor(.format(mark: .underline))
        case "format.strikethrough": m.editor(.format(mark: .strike))
        case "format.code": m.editor(.format(mark: .code))
        case "format.highlight": m.editor(.format(mark: .highlight))
        case "format.link": if noteOpen { sendToPage(id, frame: frame) }
        case "format.heading-1": block(.heading1)
        case "format.heading-2": block(.heading2)
        case "format.heading-3": block(.heading3)
        case "format.body": block(.paragraph)
        case "format.bulleted-list": block(.bulleted)
        case "format.numbered-list": block(.numbered)
        case "format.checklist": block(.todo)
        case "format.indent": m.editor(.indent)
        case "format.outdent": m.editor(.outdent)
        case "format.style":
            if noteOpen { frame.container.toggleInspector(.style) }
        case "format.move-up": m.editor(.blockMove(dir: .up))
        case "format.move-down": m.editor(.blockMove(dir: .down))
        case "format.duplicate": m.editor(.blockDuplicate)
        case "view.focus": m.editor(.focusToggle)
        case "note.lock": m.editor(.noteLock)
        case "view.appearance-light": m.setAppearance(.light)
        case "view.appearance-dark": m.setAppearance(.dark)
        case "view.appearance-system": m.setAppearance(.system)
        case "view.cards", "view.list":
            guard frame.root.split.content.listShowsCards != nil else { return true }
            frame.root.split.content.setListCards(id == "view.cards")
        case "view.columns":
            _ = EonColumnsPreferences.toggle()
        case "edit.find", "edit.find-selection":
            if noteOpen {
                m.sidebarCollapsed = false
                m.noteToolsShown = true
                NotificationCenter.default.post(name: .eonFocusNoteFind, object: m)
            } else if let win = frame.window, !CardFilterFocus.ask(in: win) {
                EonCommandPalette.shared.show(model: m, parent: win)
            }
        case "edit.find-next", "edit.find-previous":
            guard noteOpen else { return true }
            if m.stepSidebarFind?(id == "edit.find-next" ? 1 : -1) != true { sendToPage(id, frame: frame) }
        case "view.sidebar": frame.root.split.toggleSidebar(nil)
        case "view.inspector":
            if noteOpen { frame.container.toggleInspector() }
        case "window.float-note":
            if let noteId = m.route.noteId { FloatingNotes.float(noteId, place: frame.place) }
        case "go.back": m.goBack()
        case "go.forward": m.goForward()
        case "go.home": m.open(.home)
        case "go.today": m.open(.tasks(.today))
        case "go.inbox": m.open(.tasks(.inbox))
        case "go.calendar": m.open(.calendar(nil))
        case "go.dna": m.open(.web("/graph"))
        case "go.ask-ai":
            if noteOpen {
                frame.container.toggleInspector(.ai)
            } else {
                m.askAI()
            }
        case "go.next-tab": m.nextTab(1)
        case "go.previous-tab": m.nextTab(-1)
        case "help.help": frame.frameOpenHelp()
        case "help.shortcuts": m.openHelpShortcuts()
        case "help.whats-new": if let url = URL(string: "https://folevi.com/changelog") { frame.frameOpenExternal(url) }
        case "help.feedback": if let url = URL(string: "mailto:support@folevi.com?subject=Folevi%20for%20Mac") { frame.frameOpenExternal(url) }
        default:
            if id.hasPrefix("go.tab-"), let n = Int(id.dropFirst("go.tab-".count)) {
                m.selectTab(number: n)
                return true
            }
            return false
        }
        return true
    }

    private static func trash(_ id: String, frame: FrameController) {
        let m = frame.model
        guard NSApp.currentEvent?.type == .keyDown else { return m.trash([id]) }
        if frame.window?.firstResponder is NSText { return }
        guard let page = keyboardPage(frame) else { return m.trash([id]) }
        pageKeyboard(page) { place in
            if place == .none, m.route.noteId == id { m.trash([id]) }
        }
    }

    static func isEnabled(_ id: String, frame: FrameController) -> Bool? {
        let noteOpen = frame.model.route.isNote
        if id == "note.lock" { return noteOpen && frame.model.canLockNote }
        if id == "window.float-note" { return noteOpen }
        if pressedAsKey {
            if id.hasPrefix("format.") && id != "format.style", keyboardPage(frame) == nil { return false }
            if id == "note.trash", frame.window?.firstResponder is NSText { return false }
        }
        if ["edit.find-next", "edit.find-previous", "edit.find-selection"].contains(id) { return noteOpen }
        if id.hasPrefix("format.") || id.hasPrefix("note.") || id == "file.export" || id == "view.inspector" || id == "view.focus" { return noteOpen }
        if id == "view.cards" || id == "view.list" { return frame.root.split.content.listShowsCards != nil }
        switch id {
        case "go.back": return frame.model.history.canGoBack
        case "go.forward": return frame.model.history.canGoForward
        case "file.reopen-closed-tab": return !frame.model.tabs.closed.isEmpty
        case "go.ask-ai": return frame.model.session.value?.capabilities.ai != false
        case "go.dna": return frame.model.session.value?.capabilities.graph != false
        default: return nil
        }
    }
}
