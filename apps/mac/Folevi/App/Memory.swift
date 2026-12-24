// How much memory the app keeps (docs/MAC_WEBKIT_PLAN.md "Memory"): every page is a WebKit content process of its
// own, so the pages the app keeps open are most of its footprint. This file holds what keeps that down across the
// app, and the Debug commands scripts measure it with.
//
// Memory pressure: when macOS warns that memory is short (a DispatchSource on the memory pressure events, warning
// and critical), pages nobody needs now go (Quick Add's when closed, background places' runners that are done),
// every page lets go of what it can get again (lib/memoryPressure.ts: kept query answers, decrypted files no note
// shows, encrypted spaces' copies not used lately), and WebKit's in-memory resource caches and back-forward pages
// go. WebKit's own processes get the same warnings from macOS and drop their caches by themselves (decoded images,
// fonts, compiled code, a garbage collection); this adds what only the app knows.
import AppKit
import FoleviDesign
import FoleviMac
import WebKit

@MainActor
enum Memory {
    private static var source: DispatchSourceMemoryPressure?
    nonisolated(unsafe) private static var lifecycleObservers: [NSObjectProtocol] = []
    private static var idleTask: Task<Void, Never>?
    /// What the last relief did (Debug: `cmd memory`).
    private(set) static var lastRelief: [String: Any] = [:]

    static func install() {
        #if DEBUG
        installEval()
        WebViewFactory.extraScripts.append("memory-probe")
        #endif
        guard !Paths.testing else { return }
        if source == nil {
            let s = DispatchSource.makeMemoryPressureSource(eventMask: [.warning, .critical], queue: .main)
            s.setEventHandler { [weak s] in
                guard let event = s?.data else { return }
                MainActor.assumeIsolated { Memory.relieve(critical: event.contains(.critical), why: "macOS") }
            }
            s.activate()
            source = s
        }
        if lifecycleObservers.isEmpty {
            let nc = NotificationCenter.default
            lifecycleObservers.append(nc.addObserver(forName: NSApplication.didHideNotification, object: nil, queue: .main) { _ in
                MainActor.assumeIsolated { scheduleIdleRelief(after: .seconds(5), why: "hidden", appHidden: true) }
            })
            lifecycleObservers.append(nc.addObserver(forName: NSApplication.didResignActiveNotification, object: nil, queue: .main) { _ in
                MainActor.assumeIsolated { scheduleIdleRelief(after: .seconds(45), why: "background", appHidden: false) }
            })
            for activeName in [NSApplication.didBecomeActiveNotification, NSApplication.didUnhideNotification] {
                lifecycleObservers.append(nc.addObserver(forName: activeName, object: nil, queue: .main) { _ in
                    MainActor.assumeIsolated {
                        idleTask?.cancel()
                        idleTask = nil
                    }
                })
            }
        }
    }

    static func shouldRelieveCardCovers(appHidden: Bool, visibleMainRoutesAreNotesOnly: Bool) -> Bool {
        appHidden || visibleMainRoutesAreNotesOnly
    }

    private static func scheduleIdleRelief(after delay: Duration, why: String, appHidden: Bool) {
        idleTask?.cancel()
        idleTask = Task { @MainActor in
            try? await Task.sleep(for: delay)
            guard !Task.isCancelled else { return }
            idleTask = nil
            relieveIdle(why: why, appHidden: appHidden)
        }
    }

    private static func relieveWebViews(level: String) -> Int {
        var pages = 0
        for view in WindowManager.shared.allViews where view.loaded {
            pages += 1
            view.evaluateJavaScript("window.__foleviMemoryPressure ? window.__foleviMemoryPressure(\"\(level)\") : 0", completionHandler: nil)
            // Pages kept for back and forward (a full navigation's old page).
            let clear = Selector(("_clearBackForwardCache"))
            if view.responds(to: clear) { view.perform(clear) }
        }
        Paths.dataStore.removeData(ofTypes: [WKWebsiteDataTypeMemoryCache], modifiedSince: .distantPast) {}
        return pages
    }

    /// Proactive idle/background relief: trims caches and hidden runners without disturbing active visible views.
    static func relieveIdle(why: String, appHidden: Bool) {
        QuickAddPanel.shared.releaseNow()
        let runners = BackgroundSync.shared.relieve()
        let pages = relieveWebViews(level: "warning")
        WebViewFactory.relieveTemplate()
        BridgeBodies.shared.relieve(all: false)
        URLCache.shared.removeAllCachedResponses()
        WebLineLayout.shared.relieve()
        CardPictures.shared.relieve()
        if !WindowManager.shared.mains.contains(where: { $0.frame?.container.isInspectorShown == true }) {
            EonCoverImageCache.shared.relieve()
        }
        let visibleMains = WindowManager.shared.mains.filter {
            $0.window?.isVisible == true && $0.window?.isMiniaturized == false
        }
        let visibleMainRoutesAreNotesOnly = visibleMains.isEmpty || visibleMains.allSatisfy {
            $0.frame?.model.route.isNote == true
        }
        if shouldRelieveCardCovers(appHidden: appHidden, visibleMainRoutesAreNotesOnly: visibleMainRoutesAreNotesOnly) {
            CoverFiles.shared.relieve()
        }
        if appHidden || visibleMains.isEmpty {
            TabPictureStore.relieveAll()
            EonAvatarCache.shared.relieve()
        }
        lastRelief = ["level": "idle", "why": why, "at": Date().timeIntervalSince1970, "pages": pages, "runnersReleased": runners]
    }

    /// Memory is short: everything the app can let go of goes (see the top of this file).
    static func relieve(critical: Bool, why: String) {
        idleTask?.cancel()
        idleTask = nil
        let level = critical ? "critical" : "warning"
        QuickAddPanel.shared.releaseNow()
        let runners = BackgroundSync.shared.relieve()
        let pages = relieveWebViews(level: level)
        // The native side's own caches (card covers decoded, card line breaks, cards' pictures): what shows asks
        // again.
        CoverFiles.shared.relieve()
        WebLineLayout.shared.relieve()
        CardPictures.shared.relieve()
        // Release bridge template, static asset cache, expired bridge payloads, URLCache, avatar & cover caches, and floating UI.
        WebViewFactory.relieveTemplate()
        BridgeBodies.shared.relieve(all: critical)
        URLCache.shared.removeAllCachedResponses()
        EonCoverImageCache.shared.relieve()
        EonAvatarCache.shared.relieve()
        EonAccountMenu.shared.close()
        EonSyncPopover.shared.close()
        EonNotificationsPopover.shared.relieve()
        EonCommandPalette.shared.close(restoreFocus: false)
        EonDialogs.close(restoreFocus: false)
        // The tabs' pages and pictures (Tab Overview, the strip's hover), every window's (memory, 2026-11-28).
        TabPictureStore.relieveAll()
        for main in WindowManager.shared.mains {
            main.frame?.container.chrome.tabRowsCache.relieve()
        }
        lastRelief = ["level": level, "why": why, "at": Date().timeIntervalSince1970, "pages": pages, "runnersReleased": runners]
    }
}

#if DEBUG
extension Memory {
    /// The page's process, or its GPU or networking process (WebKit's private identifiers, Debug only).
    static func pid(_ view: WKWebView, _ key: String = "_webProcessIdentifier") -> Int {
        view.responds(to: Selector((key))) ? ((view.value(forKey: key) as? Int) ?? 0) : 0
    }

    /// WebKit's helper processes this app is responsible for (content, GPU, networking), by pid and name; empty when
    /// the app was started from a script (the script's app is then responsible for them, and for other apps it
    /// started too).
    static func helpers() -> [(pid: Int32, name: String)] {
        typealias Responsible = @convention(c) (pid_t) -> pid_t
        guard let sym = dlsym(dlopen(nil, RTLD_NOW), "responsibility_get_pid_responsible_for_pid") else { return [] }
        let responsible = unsafeBitCast(sym, to: Responsible.self)
        let me = getpid()
        guard responsible(me) == me else { return [] }
        var count = proc_listallpids(nil, 0)
        var pids = [pid_t](repeating: 0, count: Int(count) + 64)
        count = proc_listallpids(&pids, Int32(pids.count * MemoryLayout<pid_t>.size))
        var out: [(Int32, String)] = []
        for pid in pids.prefix(Int(max(0, count))) where pid > 0 && pid != me {
            var buf = [CChar](repeating: 0, count: 4096)
            guard proc_pidpath(pid, &buf, UInt32(buf.count)) > 0 else { continue }
            let path = String(cString: buf)
            guard path.contains("com.apple.WebKit."), responsible(pid) == me else { continue }
            out.append((pid, (path as NSString).lastPathComponent))
        }
        return out
    }

    /// `mac.mjs cmd quickAddType {"text"}`: opens Quick Add and types `text` into the panel at once, as someone who
    /// starts typing the moment it shows; answers with what its field holds once the page is ready.
    static func typeIntoQuickAdd(_ text: String, _ done: @escaping ([String: Any]) -> Void) {
        let q = QuickAddPanel.shared
        q.show()
        let wasReady = q.ready
        guard let panel = q.panel else { return done(["error": "no panel"]) }
        for ch in text {
            for type in [NSEvent.EventType.keyDown, .keyUp] {
                if let e = NSEvent.keyEvent(with: type, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: panel.windowNumber, context: nil, characters: String(ch), charactersIgnoringModifiers: String(ch), isARepeat: false, keyCode: 0) {
                    panel.sendEvent(e)
                }
            }
        }
        func check(_ tries: Int) {
            guard q.ready, let view = q.view else {
                return tries > 0 ? DispatchQueue.main.asyncAfter(deadline: .now() + 0.05) { MainActor.assumeIsolated { check(tries - 1) } } : done(["error": "not ready"])
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
                view.callAsyncJavaScript("return document.getElementById('qa-title').value", arguments: [:], in: nil, in: .page) { r in
                    if case .success(let v) = r { done(["value": ["field": v as? String ?? "", "wasReady": wasReady]]) } else { done(["error": "no field"]) }
                }
            }
        }
        check(200)
    }

    /// `mac.mjs cmd memory`: every web view (its role, place, address, window and process) and every WebKit process
    /// of the app, so a script can put a footprint on each.
    static func installEval() {
        MacEval.commands["quickAddType"] = { req, done in typeIntoQuickAdd(req["text"] as? String ?? "", done) }
        // Real key events into a main window, as typed (WebKit's own typing path, not execCommand): `cmd typeKeys
        // {"text", "window"}`; "\n" is Return, "\u{1b}" Escape.
        MacEval.commands["typeKeys"] = { req, done in
            let mains = WindowManager.shared.mains
            let i = req["window"] as? Int ?? 0
            // `windowNumber`: any of the app's windows by its number (Settings, a sheet).
            let numbered = (req["windowNumber"] as? Int).flatMap { NSApp.window(withWindowNumber: $0) }
            guard let window = numbered ?? (mains.indices.contains(i) ? mains[i].window : nil) else { return done(["error": "no window"]) }
            let text = req["text"] as? String ?? ""
            var delay = 0.0
            for ch in text {
                let (chars, code): (String, UInt16) = ch == "\n" ? ("\r", 36) : ch == "\u{1b}" ? ("\u{1b}", 53) : (String(ch), 0)
                for type in [NSEvent.EventType.keyDown, .keyUp] {
                    DispatchQueue.main.asyncAfter(deadline: .now() + delay) {
                        if let e = NSEvent.keyEvent(with: type, location: .zero, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, characters: chars, charactersIgnoringModifiers: chars, isARepeat: false, keyCode: code) {
                            window.sendEvent(e)
                        }
                    }
                }
                delay += 0.03
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + delay + 0.3) { done(["value": text.count]) }
        }
        // A full garbage collection in every page's process (WebKit's testing call; Debug only): tells what a page
        // still holds from what it merely hasn't collected yet.
        MacEval.commands["gc"] = { _, done in
            guard let pool = WindowManager.shared.allViews.first?.configuration.processPool else { return done(["error": "no page"]) }
            let gc = Selector(("_garbageCollectJavaScriptObjectsForTesting"))
            guard pool.responds(to: gc) else { return done(["error": "not on this macOS"]) }
            pool.perform(gc)
            done(["value": true])
        }
        // As if macOS had warned: `cmd memoryPressure {"level":"warning"|"critical"}`.
        MacEval.commands["memoryPressure"] = { req, done in
            relieve(critical: req["level"] as? String == "critical", why: "script")
            done(["value": lastRelief])
        }
        MacEval.commands["memory"] = { _, done in
            let views: [[String: Any]] = WindowManager.shared.allViews.map { v in
                [
                    "role": v.role.rawValue, "place": v.place ?? NSNull(), "url": v.url?.absoluteString ?? "", "pid": pid(v),
                    "inWindow": v.window != nil, "visible": v.window?.isVisible ?? false,
                    "panel": v.role == .quickAdd ? "quick-add" : "",
                ] as [String: Any]
            }
            var helpers = helpers().map { ["pid": Int($0.pid), "name": $0.name] as [String: Any] }
            if helpers.isEmpty, let any = WindowManager.shared.allViews.first {
                for (key, name) in [("_gpuProcessIdentifier", "com.apple.WebKit.GPU"), ("_networkProcessIdentifier", "com.apple.WebKit.Networking")] where pid(any, key) > 0 {
                    helpers.append(["pid": pid(any, key), "name": name])
                }
            }
            done(["value": [
                "app": Int(getpid()), "views": views, "helpers": helpers,
                "quickAddShownAt": QuickAddPanel.shared.shownAt.map { $0.timeIntervalSince1970 * 1000 } ?? NSNull(),
                "lastRelief": lastRelief,
            ] as [String: Any]])
        }
    }
}
#endif
