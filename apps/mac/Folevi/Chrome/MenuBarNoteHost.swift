// The menu bar note in the Mac app (apps/native-kit FoleviMenuBarNote, owner decisions 2026-11-28): the menu bar icon
// and the global shortcut (⌥Space, Settings > General) open Home's quick note in a panel. It's written natively; the
// saving goes through a quiet page of the open place (`/float/menu?panel=1`, made the first time it's needed, never
// shown), which answers "menu-note-destinations", "menu-note-save", "menu-note-task" and "menu-note-unsave"
// (apps/web components/app/MenuBarNote.tsx), so a note is made exactly as Home's Save makes it and syncs like any
// other. The panel's menu ends with today's menu bar items (StatusItem).
import AppKit
import FoleviMenuBarNote
import WebKit

@MainActor
final class MacMenuBarNote: MenuBarNoteHost {
    static let shared = MacMenuBarNote()

    private var started = false
    private var view: FoleviWebView?

    private(set) lazy var note: MenuBarNote = {
        started = true
        let n = MenuBarNote(defaults: Paths.defaults, host: self)
        n.anchor = { StatusItem.shared.buttonScreenFrame }
        n.onShownChange = { shown in
            StatusItem.shared.setHighlighted(shown)
            MacMenuBarNote.shared.shownChanged(shown)
        }
        return n
    }()

    func toggle() {
        // Before the first launch's choice there's nowhere to write: the main window says what to do.
        guard ShellMode.current != "unset" else { return WindowManager.shared.showMain() }
        _ = page()
        note.toggle()
    }

    func show() {
        guard ShellMode.current != "unset" else { return WindowManager.shared.showMain() }
        _ = page()
        note.show()
    }

    /// Another place opened: a page of that place (its session and data are its own).
    func placeChanged() {
        guard started else { return }
        dropPage()
        note.placeChanged()
    }

    /// Nothing waits in the page (a save is answered once it's made), so quitting needs nothing here.
    func flushIfStarted() {}

    // MARK: the quiet page

    #if DEBUG
    /// Scripts (ChromeEval "menuNote"): the quiet page, made if needed.
    var debugPage: FoleviWebView { page() }
    #endif

    // Energy (2026-11-28): the page used to live for the whole session with WebKit's hidden-page throttling and
    // process suppression off. Now it keeps running only while it loads or a command runs in it (the 1.9.83 Save fix:
    // a command still finds the page awake), naps like any hidden page otherwise, and is dropped a minute after the
    // panel closes. The page says when it listens through a message, not a 100 ms poll.

    /// Is the panel showing (onShownChange).
    private var shown = false
    /// The current page has said it listens (`__foleviMenuNoteReady`, apps/web components/app/MenuBarNote.tsx).
    private var pageReady = false
    /// Commands sent to the page and not answered yet.
    private var running = 0
    private var readyWaiters: [UUID: CheckedContinuation<Bool, Never>] = [:]
    private var dropTask: Task<Void, Never>?
    private lazy var readyHandler = MenuNoteReadyHandler()

    /// How long the page outlives the panel closing.
    static let idleDropDelay: Duration = .seconds(60)
    static let readyMessage = "foleviMenuNoteReady"

    /// Posts the page's `__foleviMenuNoteReady` to the app each time it changes, and false as each document starts.
    static let readyScript = """
    (function(){var r=false;function post(v){try{window.webkit.messageHandlers.\(readyMessage).postMessage(v)}catch(e){}}
    post(false);Object.defineProperty(window,'__foleviMenuNoteReady',{configurable:true,get:function(){return r},
    set:function(v){r=v===true;post(r)}});})();
    """

    private func shownChanged(_ isShown: Bool) {
        shown = isShown
        dropTask?.cancel()
        dropTask = nil
        if !isShown { scheduleDrop() }
    }

    private func scheduleDrop() {
        guard !shown, running == 0, view != nil else { return }
        dropTask?.cancel()
        dropTask = Task { @MainActor [weak self] in
            try? await Task.sleep(for: Self.idleDropDelay)
            guard !Task.isCancelled, let self, !self.shown, self.running == 0 else { return }
            self.dropPage()
        }
    }

    /// WebKit's hidden-page defaults while the page listens and nothing runs in it; awake while it loads or works.
    private func settle() {
        guard let view else { return }
        WebViewFactory.keepRunningHidden(view.configuration.preferences, !(pageReady && running == 0))
    }

    /// The place's quiet page, made once per place (and again after it was dropped).
    private func page() -> FoleviWebView {
        let place = WindowManager.shared.currentPlace()
        if let view, view.place == place { return view }
        dropPage()
        let made = WebViewFactory.make(place: place, role: .menuNote, bootstrap: WindowManager.shared.bootstrapOf(place, .float), frame: NSRect(x: 0, y: 0, width: 400, height: 300), window: { nil })
        let ucc = made.configuration.userContentController
        ucc.addUserScript(WKUserScript(source: Self.readyScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        readyHandler.onChange = { [weak self] ready, from in self?.readyChanged(ready, from: from) }
        ucc.add(readyHandler, contentWorld: .page, name: Self.readyMessage)
        made.load(URLRequest(url: Links.appURL("/float/menu?panel=1")))
        view = made
        pageReady = false
        if !shown { scheduleDrop() }
        return made
    }

    private func dropPage() {
        dropTask?.cancel()
        dropTask = nil
        pageReady = false
        for (_, waiter) in readyWaiters { waiter.resume(returning: false) }
        readyWaiters = [:]
        guard let old = view else { return }
        view = nil
        Chrome.forget(old)
        old.configuration.userContentController.removeScriptMessageHandler(forName: Self.readyMessage, contentWorld: .page)
        old.load(URLRequest(url: URL(string: "about:blank")!))
    }

    private func readyChanged(_ ready: Bool, from webView: WKWebView?) {
        guard let view, webView === view else { return }
        pageReady = ready
        if ready {
            let waiters = readyWaiters
            readyWaiters = [:]
            for (_, waiter) in waiters { waiter.resume(returning: true) }
        }
        settle()
    }

    /// The page once it is listening (up to 20 seconds), else an error to show. Loaded isn't enough: the page's
    /// listener (apps/web components/app/MenuBarNote.tsx) starts once the app inside has opened, and a command sent
    /// before then reaches no one, so the panel waited out the whole timeout (1.9.82). The page says so with
    /// `__foleviMenuNoteReady`, which `readyScript` passes on.
    private func ready() async throws -> FoleviWebView {
        let v = page()
        if pageReady { return v }
        let id = UUID()
        let ok = await withCheckedContinuation { (cont: CheckedContinuation<Bool, Never>) in
            readyWaiters[id] = cont
            Task { @MainActor [weak self] in
                try? await Task.sleep(for: .seconds(20))
                self?.readyWaiters.removeValue(forKey: id)?.resume(returning: false)
            }
        }
        guard ok, view === v, pageReady else { throw MenuBarNoteError("Folevi is still starting. Try again in a moment.") }
        return v
    }

    private func ask(_ command: [String: Any], timeout: TimeInterval) async throws -> [String: Any] {
        dropTask?.cancel()
        dropTask = nil
        running += 1
        _ = page()
        settle()
        defer {
            running -= 1
            settle()
            scheduleDrop()
        }
        let v = try await ready()
        guard let answer = await Capabilities.ask(command, to: v, timeout: timeout) else { throw MenuBarNoteError("Folevi didn't answer. Try again.") }
        guard answer["ok"] as? Bool == true else { throw MenuBarNoteError(answer["message"] as? String ?? "Folevi couldn't do that.") }
        return answer
    }

    // MARK: MenuBarNoteHost

    var placeID: String { WindowManager.shared.currentPlace() ?? "default" }

    var shortcutLabel: String? { Self.label(DesktopSettings.current.quickAddShortcut) }

    func destinations() async throws -> [NoteSpace] {
        let answer = try await ask(["type": "menu-note-destinations"], timeout: 20)
        let data = try JSONSerialization.data(withJSONObject: answer["spaces"] ?? [])
        return try JSONDecoder().decode([NoteSpace].self, from: data)
    }

    func save(_ payload: MenuNotePayload) async throws -> String {
        let note: [String: Any] = [
            "space": payload.destination.space,
            "folderId": payload.destination.folderId ?? NSNull(),
            "text": payload.text,
            "images": payload.images.map { ["mime": $0.mime, "name": $0.name, "data": $0.data.base64EncodedString()] },
        ]
        // Uploading screenshots can take a while on a slow connection.
        let answer = try await ask(["type": "menu-note-save", "note": note], timeout: 180)
        guard let id = answer["noteId"] as? String else { throw MenuBarNoteError("Folevi couldn't save the note. Your words are still here.") }
        return id
    }

    func addTask(_ text: String, space: String) async throws {
        _ = try await ask(["type": "menu-note-task", "text": text, "space": space], timeout: 30)
    }

    func undoSave(noteID: String) async throws {
        _ = try await ask(["type": "menu-note-unsave", "noteId": noteID], timeout: 30)
    }

    func openInFolevi(path: String) {
        note.hide()
        WindowManager.shared.showMain(path: path)
        NSApp.activate()
    }

    func appMenuItems() -> [NSMenuItem] { StatusItem.shared.appItems() }

    /// An Electron accelerator as the Mac writes it ("Alt+Space" → "⌥Space"), nil for none.
    nonisolated static func label(_ accelerator: String) -> String? {
        guard !accelerator.isEmpty else { return nil }
        var parts = accelerator.components(separatedBy: "+")
        guard let key = parts.popLast() else { return nil }
        let order: [(Set<String>, String)] = [(["Control", "Ctrl"], "⌃"), (["Alt", "Option"], "⌥"), (["Shift"], "⇧"), (["Command", "Cmd", "CommandOrControl", "CmdOrCtrl", "Super", "Meta"], "⌘")]
        let mods = order.filter { !$0.0.isDisjoint(with: parts) }.map(\.1).joined()
        return mods + key
    }
}

/// The quiet page's `__foleviMenuNoteReady` messages (MacMenuBarNote.readyScript). Its own object, so the page's
/// content controller never holds the host.
@MainActor
final class MenuNoteReadyHandler: NSObject, WKScriptMessageHandler {
    var onChange: ((Bool, WKWebView?) -> Void)?

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        onChange?(message.body as? Bool == true, message.webView)
    }
}
