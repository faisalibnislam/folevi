// Native Settings window for Folevi (⌘,): real macOS traffic lights, translucent category sidebar with
// working search + Ask Foli AI, compact header title, and grouped native controls powered by FoleviMac's
// MacSettingsShell and MacSettingsNativePane (General, Writing, Appearance, Account, Notifications, Foli AI,
// Security, Privacy, Devices, Offline & Sync, Library, Import & Export with Apple Notes progress, and About).
import AppKit
import SwiftUI
import WebKit
import FoleviEngine
import FoleviMac
import FoleviDesign

final class SettingsNSWindow: NSWindow {
    override func cancelOperation(_ sender: Any?) {
        performClose(sender)
    }
}

@MainActor
final class SettingsWindow: NSObject, NSWindowDelegate {
    static let shared = SettingsWindow()

    struct Section: Equatable {
        var id: String
        var title: String
        var icon: WebIcon
    }

    /// Fallback web sections when no native frame is open.
    nonisolated static func sections(mode: String, ai: Bool) -> [Section] {
        let general = Section(id: "desktop", title: "General", icon: .settings)
        let appearance = Section(id: "appearance", title: "Appearance", icon: .palette)
        let foli = Section(id: "ai", title: "Foli AI", icon: .messageCircle)
        let data = Section(id: "data", title: "Import & Export", icon: .arrowDownUp)
        var out: [Section]
        if mode == "account" {
            out = [
                general,
                Section(id: "account", title: "Account", icon: .userRound),
                appearance,
                Section(id: "notifications", title: "Notifications", icon: .bell),
                foli,
                Section(id: "security", title: "Security", icon: .shieldCheck),
                Section(id: "privacy", title: "Privacy", icon: .lockKeyhole),
                Section(id: "devices", title: "Devices", icon: .monitorSmartphone),
                Section(id: "sync", title: "Offline & Sync", icon: .refreshCw),
                data,
            ]
        } else {
            out = [general, appearance, Section(id: "library", title: "Library", icon: .libraryBig), foli, data]
        }
        if !ai { out.removeAll { $0.id == "ai" } }
        return out
    }

    nonisolated static func size(room: NSSize) -> NSSize {
        NSSize(width: min(880, room.width - 40), height: min(640, room.height - 40))
    }

    private(set) var window: SettingsNSWindow?
    private(set) var view: FoleviWebView?
    private let state = MacSettingsState()
    private var host: ClickThroughHostingView<AnyView>?
    private var macModel: MacSettingsModel?
    private var nativeObservers: [Observer] = []
    private var sections: [Section] = []
    private var urlObservation: NSKeyValueObservation?
    private var showingNative = false
    private static let sectionKey = "folevi.settings.section"

    var current: String {
        get { Paths.defaults.string(forKey: Self.sectionKey) ?? "desktop" }
        set { Paths.defaults.set(newValue, forKey: Self.sectionKey) }
    }

    override init() {
        super.init()
        state.onSelect = { [weak self] id in self?.selected(id) }
        state.onAction = { [weak self] id in self?.action(id) }
    }

    /// Opens Settings (or brings it forward), at `section` when given.
    func show(section: String? = nil) {
        let window = self.window ?? make()
        if let section { current = section }
        if let frame = nativeFrame() {
            showNative(frame)
        } else {
            showPage()
        }
        window.title = state.title
        window.makeKeyAndOrderFront(nil)
        NSApp.activate()
    }

    private func make() -> SettingsNSWindow {
        let room = (NSScreen.main ?? NSScreen.screens.first)?.visibleFrame.size ?? NSSize(width: 1440, height: 900)
        let sz = Self.size(room: room)
        let w = SettingsNSWindow(
            contentRect: NSRect(origin: .zero, size: sz),
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        w.isReleasedWhenClosed = false
        w.tabbingMode = .disallowed
        w.delegate = self
        let h = ClickThroughHostingView(rootView: AnyView(EmptyView()))
        h.sizingOptions = [.minSize]
        w.contentView = h
        MacSettingsWindowStyle.apply(w)
        if !w.setFrameUsingName("FoleviSettings") {
            w.setContentSize(sz)
            w.center()
        }
        w.setFrameAutosaveName("FoleviSettings")
        host = h
        window = w
        return w
    }

    private func showNative(_ frame: FrameModel) {
        let sameFrame = macModel?.frame === frame && showingNative
        if macModel?.frame !== frame { macModel = MacSettingsModel(frame: frame) }
        guard let model = macModel else { return }
        dropPage()
        let nextGroups = MacSettingsCategories.groups(model)
        let nextLocal = MacSettingsCategories.isLocal(model)
        if state.groups != nextGroups { state.groups = nextGroups }
        if state.local != nextLocal { state.local = nextLocal }
        let shown = MacSettingsCategories.resolve(current, model: model)
        state.select(shown)
        if sameFrame {
            window?.title = state.title
            return
        }
        showingNative = true
        for o in nativeObservers { o.cancel() }
        nativeObservers = []
        state.onSelect = { [weak self] id in
            guard let self else { return }
            self.current = id
            self.window?.title = self.state.title
        }
        let syncAppearance: @MainActor () -> Void = { [weak self, weak frame] in
            guard let self, let frame else { return }
            // (Nil for System, so the window follows the app's own appearance as it changes. A copy of the app's was taken
            // before the app had let go of Light or Dark: choosing System left this window in the old theme.)
            let target = FrameController.appearance(frame.session.value?.appearance)
            if self.window?.appearance?.name != target?.name {
                self.window?.appearance = target
            }
        }
        syncAppearance()
        nativeObservers.append(Observer { [weak self, weak model] in
            guard let self, let model else { return }
            syncAppearance()
            let nextGroups = MacSettingsCategories.groups(model)
            let nextLocal = MacSettingsCategories.isLocal(model)
            if self.state.groups != nextGroups { self.state.groups = nextGroups }
            if self.state.local != nextLocal { self.state.local = nextLocal }
        })
        host?.rootView = AnyView(
            MacSettingsShell(state: state) {
                MacSettingsNativePane(model: model, state: state)
            }
            .macNativeChrome()
            .environment(\.nativeChrome, EonFonts.brandChrome)
            .font(EonFonts.body)
            .macClickThrough()
        )
    }

    private func showPage() {
        showingNative = false
        for o in nativeObservers { o.cancel() }
        nativeObservers = []
        let place = WindowManager.shared.currentPlace()
        let mode = WindowManager.shared.modeOf(place)
        sections = Self.sections(mode: mode, ai: true)
        rebuildList()
        let target = Self.toolbarID(current)
        if sections.contains(where: { $0.id == target }) {
            state.selection = target
        } else if let first = sections.first?.id {
            state.selection = first
            current = first
        }
        state.onSelect = { [weak self] id in self?.selected(id) }
        if let existing = view, existing.place == place {
            navigatePage(to: current)
            return
        }
        dropPage()
        let next = WebViewFactory.make(place: place, role: .main, bootstrap: WindowManager.shared.bootstrapOf(place, .main), frame: .zero, window: { [weak self] in self?.window })
        view = next
        urlObservation = next.observe(\.url, options: [.new]) { view, _ in
            MainActor.assumeIsolated { SettingsWindow.shared.urlChanged(view.url) }
        }
        host?.rootView = AnyView(
            MacSettingsShell(state: state) {
                SettingsWebPane(view: next)
            }
            .macNativeChrome()
            .macClickThrough()
        )
        next.load(URLRequest(url: Links.appURL(Self.path(current))))
    }

    private func dropPage() {
        guard let view else { return }
        Chrome.forget(view)
        view.load(URLRequest(url: URL(string: "about:blank")!))
        view.removeFromSuperview()
        self.view = nil
        urlObservation = nil
    }

    nonisolated static func path(_ section: String) -> String { "/settings/\(section)?window=1" }

    nonisolated static func toolbarID(_ section: String) -> String { section == "workspace-data" ? "data" : section }

    nonisolated static func importSection(session: SessionValue?) -> String {
        guard let s = session, s.spaces.first(where: { $0.id == s.space })?.kind == .workspace else { return "data" }
        return "workspace-data"
    }

    private func navigatePage(to section: String) {
        guard let view else { return }
        if view.url.map(WindowRestore.restorablePath) == Self.path(section) { return }
        WindowManager.shared.navigate(view, to: Self.path(section))
    }

    private func urlChanged(_ url: URL?) {
        guard let url, Links.isAppUrl(url) else { return }
        let parts = url.path.split(separator: "/")
        guard parts.first == "settings", parts.count >= 2 else { return }
        let id = String(parts[1])
        current = id
        state.selection = id
        window?.title = state.title
    }

    func pageStateChanged() {
        guard let view, let ai = Chrome.states[ObjectIdentifier(view)]?.ai else { return }
        let next = Self.sections(mode: WindowManager.shared.modeOf(view.place), ai: ai)
        guard next != sections else { return }
        sections = next
        rebuildList()
    }

    private func rebuildList() {
        state.groups = [MacSettingsGroup(label: nil, items: sections.map { MacSettingsCategory(id: $0.id, title: $0.title, symbol: MacSettingsCategories.symbol($0.id)) })]
        state.local = WindowManager.shared.modeOf(WindowManager.shared.currentPlace()) != "account"
    }

    private func selected(_ id: String) {
        current = id
        window?.title = state.title
        navigatePage(to: id)
    }

    private func action(_ id: String) {
        let host = macModel?.frame.host ?? nativeFrame()?.host
        switch id {
        case MacSettingsCategories.help:
            if let host { host.frameOpenHelp() } else { WindowManager.shared.showMain(path: "/help") }
        case MacSettingsCategories.contact:
            if state.local { NSWorkspace.shared.open(URL(string: "mailto:support@folevi.com")!) } else if let frame = macModel?.frame ?? nativeFrame() { SupportContact.show(frame) } else { WindowManager.shared.showMain(path: "/help") }
        case MacSettingsCategories.admin:
            NSWorkspace.shared.open(URL(string: "https://folevi.com/admin")!)
        default:
            break
        }
    }

    private func nativeFrame() -> FrameModel? {
        guard NativeFrame.enabled else { return nil }
        let place = WindowManager.shared.currentPlace()
        return WindowManager.shared.mains.first { $0.place == place && $0.frame != nil }?.frame?.model
    }

    func windowWillClose(_ notification: Notification) {
        for o in nativeObservers { o.cancel() }
        nativeObservers = []
        showingNative = false
        dropPage()
        host?.rootView = AnyView(EmptyView())
        window?.delegate = nil
        window?.contentView = nil
        host = nil
        window = nil
        macModel = nil
        state.query = ""
    }
}

private struct SettingsWebPane: NSViewRepresentable {
    let view: NSView

    func makeNSView(context: Context) -> NSView {
        let box = NSView()
        embed(in: box)
        return box
    }

    func updateNSView(_ box: NSView, context: Context) {
        if view.superview !== box { embed(in: box) }
    }

    private func embed(in box: NSView) {
        view.removeFromSuperview()
        view.frame = box.bounds
        view.autoresizingMask = [.width, .height]
        box.addSubview(view)
    }
}
