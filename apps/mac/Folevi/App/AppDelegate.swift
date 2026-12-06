// Folevi for Mac (docs/MAC_WEBKIT_PLAN.md): launch, folevi:// links, the Dock icon's reopen, and the first main
// window on the built-in interface. One app bundle is one instance (LaunchServices brings it forward); a Debug
// build is com.folevi.mac.dev with its own folder, Keychain names and folevi-dev:// links (Paths).
import AppKit
import FoleviCrashReporter
import FoleviDesign
import WebKit

@main
@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    static func main() {
        // Thin scroll bars over the content, hidden at rest, whatever the system setting (FoleviDesign MacScrollers).
        if !systemScrollers { MacScrollers.useOverlay() }
        #if DEBUG
        // The "before" pictures as System Settings > Show scroll bars: Always gives them (screens.mjs --scrollers).
        if systemScrollers {
            let args = UserDefaults.standard.volatileDomain(forName: UserDefaults.argumentDomain).merging(["AppleShowScrollBars": "Always"]) { $1 }
            UserDefaults.standard.removeVolatileDomain(forName: UserDefaults.argumentDomain)
            UserDefaults.standard.setVolatileDomain(args, forName: UserDefaults.argumentDomain)
        }
        #endif
        // Red underlines while typing in a note. WebKit checks spelling as you type only when its own setting
        // says so (`WebContinuousSpellCheckingEnabled` in the app's defaults), and with nothing saved it reads
        // off, so notes showed no underlines until someone found Edit > Spelling and Grammar > Check Spelling
        // While Typing. On unless that item turned it off: a registered default, so the choice made there is the
        // one that's saved and kept. Before any web view is made (WebKit reads it once). Correcting spelling
        // automatically is left as it was: the Mac's own Keyboard setting until the menu says otherwise.
        UserDefaults.standard.register(defaults: ["WebContinuousSpellCheckingEnabled": true])
        EonFonts.install()
        let app = NSApplication.shared
        // The test host never comes to the front (no Dock icon, no menu bar, no focus taken from whoever is
        // working on this Mac while `xcodebuild test` runs).
        if Paths.testing { app.setActivationPolicy(.prohibited) }
        let delegate = AppDelegate()
        app.delegate = delegate
        app.run()
    }

    /// The wide, always-shown scroll bars instead, as "Show scroll bars: Always" gives (screens.mjs --scrollers'
    /// "before" pictures; Debug only).
    static var systemScrollers: Bool {
        #if DEBUG
        ProcessInfo.processInfo.environment["FOLEVI_SYSTEM_SCROLLERS"] == "1"
        #else
        false
        #endif
    }

    /// The menu bar (WM2's MainMenu.swift sets this before launch finishes; until then a starter menu).
    static var buildMenu: () -> NSMenu = StarterMenu.build

    /// Runs once launch finished, before the first window (other packages' setup: WM1's places, WM2's status item,
    /// WM3's migration, which may hold the first window back by returning false).
    static var beforeFirstWindow: [() async -> Bool] = []

    /// WM3: the first launch after the Electron app moves what it kept (Migration/MigrationWindow.swift), before
    /// anything else reads the support folder; false holds the windows back (an update comes first, or quitting).
    static var migrate: () async -> Bool = { await MigrationFlow.runAtLaunch() }

    private var launched = false
    private var pendingLinks: [URL] = []
    /// What came before launch finished (a Spotlight result that opened the app), done once the first windows are up.
    private var afterLaunch: [() -> Void] = []

    /// Runs `work` now when launch is done, else once the first windows are up (a Spotlight result or a Shortcut
    /// that opened the app must not open a window before the places, the migration and the lock have run).
    static func whenLaunched(_ work: @escaping () -> Void) {
        guard let delegate = NSApp.delegate as? AppDelegate, !delegate.launched else { return work() }
        delegate.afterLaunch.append(work)
    }

    func applicationWillFinishLaunching(_ notification: Notification) {
        // Crash, error and hang reports (Sentry), first so a crash during launch is caught: only in a Release build with
        // a DSN, and only while Settings > About > Send crash reports is on (FoleviCrashReporter).
        if !Paths.testing { FoleviCrashReporter.start(app: "mac", environment: "production") }
        URLCache.shared = URLCache(memoryCapacity: 2 * 1024 * 1024, diskCapacity: 20 * 1024 * 1024)
        // Native text drawn as the web draws it (no font smoothing), before any window shows text
        // (docs/MAC_REBUILD_PLAN.md section 3; the screenshot diffs check it).
        WebFont.useWebTextRendering()
        FoleviFonts.register()
        // folevi:// links, the one that opened the app included (it can come before launch finishes).
        NSAppleEventManager.shared().setEventHandler(self, andSelector: #selector(handleURL(_:reply:)), forEventClass: AEEventClass(kInternetEventClass), andEventID: AEEventID(kAEGetURL))
        // Decision M4: Folevi keeps its own tab strip, so the system's window tabs are off.
        NSWindow.allowsAutomaticWindowTabbing = false
        // Native macOS chrome and frame (AppKit + SwiftUI + Liquid Glass), keeping only the Tiptap note editor in WebKit.
        if !Paths.testing { Chrome.install() }
        NativeFrame.install()
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        guard !Paths.testing else { return }
        NSApp.setActivationPolicy(.regular)
        Offline.installIfAsked()
        NSApp.mainMenu = Self.buildMenu()
        #if DEBUG
        MacEval.install()
        #endif
        // WM1: the library, the places and their runners, the lock (Places.swift).
        Places.install()
        // WM5: recording, text recognition, drag and drop, print, Share, Services, Spotlight, Shortcuts.
        Capabilities.install()
        FloatWindows.install()
        // Memory: pages made on demand and released, and memory pressure (App/Memory.swift).
        Memory.install()
        Task { @MainActor in
            // FOLEVI_OFFLINE's rules (a lookup in WebKit's store) while the migration checks the support folder.
            async let offlineRules: Void = WebViewFactory.prepareRules()
            WebViewFactory.scheme.modeOf = { view in WindowManager.shared.modeOf((view as? FoleviWebView)?.place) }
            // A Folevi Server place's pages reach that server only (or the server its sign-in screen is for).
            WebViewFactory.scheme.serverOf = { view in ShellPlaces.server(of: (view as? FoleviWebView)?.place) }
            // The sign-in screen (a main window with no place, in account mode) looks up any server's folevi.json.
            WebViewFactory.scheme.signInOf = { view in
                guard let v = view as? FoleviWebView, v.place == nil else { return false }
                return WindowManager.shared.modeOf(nil) == "account"
            }
            guard await Self.migrate() else { return }
            await offlineRules
            for step in Self.beforeFirstWindow { guard await step() else { return } }
            self.launched = true
            let first = self.pendingLinks
            self.pendingLinks = []
            // A link that opened the app opens its page directly; otherwise the start page.
            if let link = first.first, case .open(let path)? = Links.parseDeepLink(link.absoluteString) {
                WindowManager.shared.openMain(path: path)
                first.dropFirst().forEach(self.open)
            } else {
                if let openFirst = WindowManager.shared.openFirst { openFirst() } else { WindowManager.shared.openMain() }
                first.forEach(self.open)
            }
            let waiting = self.afterLaunch
            self.afterLaunch = []
            waiting.forEach { $0() }
            NSApp.activate()
            // WM3: updates (Sparkle), release builds only.
            Updater.shared.start()
        }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { WindowManager.shared.showMain() }
        return true
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    // MARK: Quitting

    private var savedForQuit = false

    /// Quitting (⌘Q, an update's restart, logging out) ends the pages without the events a browser sends a
    /// closing page, and those events are what save the last words typed: the note's own pending save, a
    /// canvas's, the title's, the "On this Mac" library's files. So each page is told it is closing, as a
    /// browser would tell it, and the app waits for that (two seconds at most) before it goes.
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        // The menu bar note's page saves what was typed last, like every other page.
        MacMenuBarNote.shared.flushIfStarted()
        let views = WindowManager.shared.allViews.filter { $0.loaded }
        guard !savedForQuit, !views.isEmpty else { return .terminateNow }
        savedForQuit = true
        var waiting = views.count
        var replied = false
        let reply = {
            guard !replied else { return }
            replied = true
            NSApp.reply(toApplicationShouldTerminate: true)
        }
        // The closing event saves at once where it can (the engine's journal is written before it returns);
        // the short wait after it is for what is written a moment later (the device's database, files).
        for view in views {
            view.callAsyncJavaScript(PageClosing.script, arguments: [:], in: nil, in: .page) { _ in
                waiting -= 1
                if waiting == 0 { reply() }
            }
        }
        // While the app waits to quit the run loop is in its modal mode: the timer has to be in it too.
        let limit = Timer(timeInterval: 2, repeats: false) { _ in MainActor.assumeIsolated { reply() } }
        RunLoop.main.add(limit, forMode: .common)
        RunLoop.main.add(limit, forMode: .modalPanel)
        return .terminateLater
    }

    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }

    // MARK: folevi:// links

    @objc private func handleURL(_ event: NSAppleEventDescriptor, reply: NSAppleEventDescriptor) {
        guard let raw = event.paramDescriptor(forKeyword: AEKeyword(keyDirectObject))?.stringValue, let url = URL(string: raw) else { return }
        if launched { open(url) } else { pendingLinks.append(url) }
    }

    /// What a link asks for: sign-in callbacks first (Links.handlers), then folevi://d/<id>, /new, /quick-add.
    func open(_ url: URL) {
        for handler in Links.handlers where handler(url) { return }
        switch Links.parseDeepLink(url.absoluteString) {
        case .open(let path)?: WindowManager.shared.showMain(path: path)
        case .newNote?:
            WindowManager.shared.showMain()
            if let view = WindowManager.shared.frontMain?.view { Events.command(["type": "new-note"], to: view) }
        case .quickAdd?:
            if let quickAdd = WindowManager.shared.quickAdd { quickAdd() } else { WindowManager.shared.showMain() }
        case nil:
            break
        }
    }

    /// Folevi > About Folevi: AppKit's About panel with the version alone ("Version 1.0.00"), never the build number
    /// it adds by default ("(4)"); the build stays the hidden number Sparkle compares.
    @objc func showAboutPanel(_ sender: Any?) {
        NSApp.activate()
        NSApp.orderFrontStandardAboutPanel(options: Self.aboutPanelOptions)
    }

    /// The copyright line comes from the Info.plist (NSHumanReadableCopyright, "© 2026 Space Cherries LLC"); the
    /// credits add "Operated by Space Cherries LLC" with a link to its website (the owner, 2026-11-27).
    nonisolated static var aboutPanelOptions: [NSApplication.AboutPanelOptionKey: Any] {
        [.applicationVersion: Paths.version, .version: "", .credits: aboutCredits]
    }

    nonisolated static var aboutCredits: NSAttributedString {
        let paragraph = NSMutableParagraphStyle()
        paragraph.alignment = .center
        let base: [NSAttributedString.Key: Any] = [
            .font: NSFont.systemFont(ofSize: NSFont.smallSystemFontSize),
            .foregroundColor: NSColor.secondaryLabelColor,
            .paragraphStyle: paragraph,
        ]
        let credits = NSMutableAttributedString(string: "Operated by ", attributes: base)
        var link = base
        link[.link] = FoleviOperator.website
        credits.append(NSAttributedString(string: FoleviOperator.name, attributes: link))
        return credits
    }
}

/// The menu bar until WM2's (MainMenu.swift): the app menu and Edit (copy and paste need it), Window.
enum StarterMenu {
    @MainActor
    static func build() -> NSMenu {
        let main = NSMenu()
        let name = ProcessInfo.processInfo.processName
        let app = NSMenu(title: name)
        app.addItem(withTitle: "About \(name)", action: #selector(AppDelegate.showAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Hide \(name)", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let others = app.addItem(withTitle: "Hide Others", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        others.keyEquivalentModifierMask = [.command, .option]
        app.addItem(withTitle: "Show All", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Quit \(name)", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        main.addItem(withTitle: name, action: nil, keyEquivalent: "").submenu = app

        let edit = NSMenu(title: "Edit")
        edit.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        let redo = edit.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "z")
        redo.keyEquivalentModifierMask = [.command, .shift]
        edit.addItem(.separator())
        edit.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        main.addItem(withTitle: "Edit", action: nil, keyEquivalent: "").submenu = edit

        let window = NSMenu(title: "Window")
        window.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        window.addItem(withTitle: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        window.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        main.addItem(withTitle: "Window", action: nil, keyEquivalent: "").submenu = window
        NSApp.windowsMenu = window
        return main
    }
}
