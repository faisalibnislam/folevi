// The iPad's wide layout in the rebuild frame (docs/IOS_REBUILD_PLAN.md, I7): FoleviMac's frame (IPadFrameView:
// the sidebar, the content card, its glass top bar and tab strip) on the same engine as the phone's, the note
// being the app's one Page View in the card. Under 700 pt wide (Split View, Slide Over, a small Stage Manager
// window) the iPad shows the phone's layout, as the web does (lib/iphone.ts IPAD_COMPACT). iPhone Duo open (the inner
// screen, across or upright: any iPhone window of regular width) shows this layout too, the owner's pick of
// 2026-11-23 (docs/IPHONE_DUO_PLAN.md); closed, and in a Split View half, it's the phone's.
import SwiftUI
import UIKit
import WebKit
import FoleviDesign
import FoleviEngine
import FoleviMac
import FoleviPhone
import FoleviScreens

enum RebuildIPad {
    /// lib/iphone.ts: `(max-width: 699px)` is compact.
    static let minWidth: CGFloat = 700
    /// An iPhone window this wide or wider, of regular width, takes the wide layout: the same 700 pt as everywhere
    /// (the owner, 2026-11-25: iPhone Duo upright, 669 pt, shows the phone layout as today's app does; open across,
    /// 951 pt, the wide one).
    static let phoneMinWidth: CGFloat = 700

    /// Whether a window this wide shows the wide layout: an iPad window from 700 pt, an iPhone window of regular
    /// width (iPhone Duo open). Decided by size, never by the device's model.
    /// Which layout is on screen now (set by the frame's root as it picks one): what routing and the page's owner
    /// follow, rather than the window's traits, which change a moment before the layouts trade places.
    @MainActor static var showingWide = UIDevice.current.userInterfaceIdiom == .pad

    static func isWide(width: CGFloat, regular: Bool) -> Bool {
        if UIDevice.current.userInterfaceIdiom == .pad { return width >= minWidth }
        return regular && width >= phoneMinWidth
    }
}

/// Tells the note page which layout is showing: the iPad's look and its tools (the floating dock) in the wide layout,
/// the phone's (native bars) otherwise. The page reads `wide` on its marker and follows the event (lib/iphone.ts
/// nativeWide). The iPad's page is told too: with today's sidebar beside it, the page itself can be under 700 pt
/// wide in the wide layout (portrait), which its own width would take for the phone's.
@MainActor
enum RebuildPageLayout {
    nonisolated private static let key = "folevi-native-wide"
    nonisolated private static let sideKey = "folevi-native-side-tools"
    /// What the page was last told, and which telling is the latest (an older one's retries stop).
    private static var wide: Bool?
    /// iPhone Duo open across: the note's tools are iOS's toolbar items in the column at the side (IPadToolbar), so
    /// the page drops its floating dock (lib/iphone.ts isNativeSideTools).
    private static var sideTools = false
    private static var telling = 0

    /// Tells the page, again every half second until it has loaded and taken it (it may still be loading at launch).
    static func tell(wide: Bool) {
        self.wide = wide
        telling += 1
        send(telling: telling, tries: 40)
    }

    /// Tells the page whether the note's tools sit in iOS's column at the side.
    static func tell(sideTools: Bool) {
        guard UIDevice.current.userInterfaceIdiom == .phone, sideTools != self.sideTools else { return }
        self.sideTools = sideTools
        if let wide { tell(wide: wide) }
    }

    /// The page loaded again (a reload): it hears the last word again once it's back.
    static func again() {
        guard let wide else { return }
        tell(wide: wide)
    }

    private static func send(telling: Int, tries: Int) {
        guard telling == self.telling, tries > 0, let wide else { return }
        let side = wide && sideTools
        let script = "if(!window.__foleviNativeChrome||document.readyState==='loading'){false}else{try{sessionStorage.setItem('\(key)','\(wide ? 1 : 0)');sessionStorage.setItem('\(sideKey)','\(side ? 1 : 0)')}catch(e){};window.__foleviNativeChrome.wide=\(wide);window.__foleviNativeChrome.sideTools=\(side);window.dispatchEvent(new Event('folevi-native-layout'));true}"
        guard let web = WebHost.current?.webView else { return retry(telling: telling, tries: tries) }
        web.evaluateJavaScript(script) { result, _ in
            if (result as? Bool) != true { retry(telling: telling, tries: tries) }
        }
    }

    private static func retry(telling: Int, tries: Int) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { send(telling: telling, tries: tries - 1) }
    }

    /// Where the fold crosses the page (iPhone Duo partly closed), in its own coordinates, or nil: the page keeps its
    /// floating tools out of it (globals.css, `data-fold`).
    static func fold(_ span: FoldSpan?) {
        guard let web = WebHost.current?.webView else { return }
        let set = span.map { "r.setAttribute('data-fold','');r.style.setProperty('--fold-start','\(Int($0.minX))px');r.style.setProperty('--fold-end','\(Int($0.maxX.rounded(.up)))px')" }
            ?? "r.removeAttribute('data-fold');r.style.removeProperty('--fold-start');r.style.removeProperty('--fold-end')"
        web.evaluateJavaScript("(()=>{const r=document.documentElement;\(set)})()")
    }

    /// Run after the marker at each page load: the last word, again after a reload.
    nonisolated static let markerAddition = "try{var w=sessionStorage.getItem('\(key)'),t=sessionStorage.getItem('\(sideKey)');if(w!==null&&window.__foleviNativeChrome){window.__foleviNativeChrome.wide=w==='1';window.__foleviNativeChrome.sideTools=t==='1'}}catch(e){};"
}

struct RebuildIPadRoot: View {
    let desk: FrameModel
    let phone: PhoneModel
    let pageHost: PageViewHost
    let gate: GateModel
    /// "Sign in to your own server" from the sign-in screen (RebuildOwnServer.swift).
    @State private var ownServer = false

    var body: some View {
        IPadFrameView(model: desk) {
            IPadNotePage(pageHost: pageHost, desk: desk)
                // (iPhone Duo partly closed: the page keeps its dock out of the fold.)
                .readFold { RebuildPageLayout.fold($0) }
                // (iPhone Duo open across: the note's tools are in iOS's column at the side, not the page's dock.)
                .readVerticalBars { RebuildPageLayout.tell(sideTools: $0) }
        }
        // The screens before the app, as on the phone.
        .overlay {
            if let g = phone.gate, g.gate != nil, g.gate != "loading" {
                WebGateScreen(model: gate)
                    .environment(\.gateOwnServer, { ownServer = true })
                    .onAppear { gate.show(g) }
                    .onChange(of: g) { _, next in gate.show(next) }
                    .sheet(isPresented: $ownServer) {
                        RebuildOwnServerSheet { ownServer = false }
                            .presentationDetents([.medium, .large])
                    }
                    .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.2), value: phone.gate?.gate)
    }
}

/// The note in the card: the Page View, adopted while the note shows and parked again when it goes. While the
/// on-screen keyboard is up, the iPhone's formatting bar rides on it (insert, checklist, text style, bold, italic,
/// indent, undo, Foli AI, and the key that puts the keyboard away); a hardware keyboard has the shortcuts instead.
private struct IPadNotePage: UIViewControllerRepresentable {
    let pageHost: PageViewHost
    let desk: FrameModel

    final class Controller: UIViewController, PageViewOwner {
        weak var pageHost: PageViewHost?
        weak var desk: FrameModel?
        /// The page sits in this, which ends where the on-screen keyboard (and its formatting bar) begins: the page
        /// gets shorter while the keyboard is up, so the editor keeps the line being typed in view above it (a page
        /// left full height went on typing under the keys). A floating keyboard, or none, leaves it full height.
        private let holder = UIView()
        private let keyboardBar = KeyboardToolbar()
        private var holderBottom: NSLayoutConstraint?
        /// The docked on-screen keyboard is up (not a hardware keyboard's short shortcuts bar, nor a floating one).
        private var softKeyboard = false
        var pageViewContainer: UIView { holder }

        override func viewDidLoad() {
            super.viewDidLoad()
            view.backgroundColor = .clear
            holder.backgroundColor = .clear
            holder.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(holder)
            keyboardBar.translatesAutoresizingMaskIntoConstraints = false
            keyboardBar.isHidden = true
            keyboardBar.alpha = 0
            keyboardBar.onCommand = { [weak self] in self?.run($0) }
            view.addSubview(keyboardBar)
            view.keyboardLayoutGuide.usesBottomSafeArea = false
            let bottom = holder.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor)
            holderBottom = bottom
            NSLayoutConstraint.activate([
                holder.topAnchor.constraint(equalTo: view.topAnchor),
                holder.leadingAnchor.constraint(equalTo: view.leadingAnchor),
                holder.trailingAnchor.constraint(equalTo: view.trailingAnchor),
                bottom,
                keyboardBar.leadingAnchor.constraint(equalTo: view.leadingAnchor),
                keyboardBar.trailingAnchor.constraint(equalTo: view.trailingAnchor),
                keyboardBar.bottomAnchor.constraint(equalTo: view.keyboardLayoutGuide.topAnchor),
                keyboardBar.heightAnchor.constraint(equalToConstant: KeyboardToolbar.height),
            ])
            let center = NotificationCenter.default
            center.addObserver(self, selector: #selector(keyboardChanged(_:)), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
            center.addObserver(self, selector: #selector(keyboardChanged(_:)), name: UIResponder.keyboardWillHideNotification, object: nil)
            watchEditor()
        }

        override func viewWillAppear(_ animated: Bool) {
            super.viewWillAppear(animated)
            pageHost?.adopt(by: self)
        }

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            // (Coming from the phone's layout, iPhone Duo unfolding or an iPad window widening, its note screen can
            // let go of the page a moment after this took it: it's taken back.)
            for delay in [0.1, 0.4, 1.0] {
                DispatchQueue.main.asyncAfter(deadline: .now() + delay) { [weak self] in self?.keepPage() }
            }
        }

        /// The page view here, while this is on screen.
        func keepPage() {
            guard let pageHost, view.window != nil, pageHost.pageView.superview !== holder else { return }
            pageHost.adopt(by: self)
        }

        override func viewDidDisappear(_ animated: Bool) {
            super.viewDidDisappear(animated)
            if let pageHost, pageHost.isOwned(by: self) { pageHost.park() }
        }

        func pageViewWillLeave(_ pageView: WKWebView) {}

        /// How much of this view the keyboard covers decides it: a hardware keyboard's shortcuts bar covers little.
        @objc private func keyboardChanged(_ note: Notification) {
            var covered: CGFloat = 0
            if note.name != UIResponder.keyboardWillHideNotification,
               let end = (note.userInfo?[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue,
               let window = view.window {
                let frame = view.convert(view.bounds, to: window.coordinateSpace)
                covered = KeyboardBridge.coveredHeight(keyboard: window.convert(end, from: window.screen.coordinateSpace), bounds: frame)
            }
            softKeyboard = covered > 120
            showBar()
        }

        /// The bar shows while the docked on-screen keyboard is up and the editor has it.
        private func showBar() {
            let visible = softKeyboard && (desk?.editorState?.focused ?? false)
            holderBottom?.constant = visible ? -KeyboardToolbar.height : 0
            guard keyboardBar.isHidden == visible else { return }
            if visible { keyboardBar.isHidden = false }
            UIView.animate(withDuration: 0.18) {
                self.keyboardBar.alpha = visible ? 1 : 0
                self.view.layoutIfNeeded()
            } completion: { _ in
                if !visible, self.keyboardBar.alpha == 0 { self.keyboardBar.isHidden = true }
            }
        }

        /// The editor's state lights the bar's buttons and says whether the editor has the keyboard.
        private func watchEditor() {
            guard let desk else { return }
            withObservationTracking {
                keyboardBar.update(desk.editorState, aiOn: desk.session.value?.capabilities.ai ?? false)
            } onChange: { [weak self] in
                Task { @MainActor [weak self] in
                    self?.watchEditor()
                    self?.showBar()
                }
            }
        }

        private func run(_ c: KeyboardToolbar.Command) {
            guard let desk else { return }
            switch c {
            case .insert: desk.editor(.panelOpen(panel: .insert))
            case .checklist: desk.editor(.format(block: .todo))
            case .block(let b): desk.editor(.format(block: b))
            case .formatPanel: desk.editor(.panelOpen(panel: .format))
            case .mark(let m): desk.editor(.format(mark: m))
            case .link: pageHost?.pageView.evaluateJavaScript("document.querySelector('.ProseMirror')?.dispatchEvent(new CustomEvent('folevi:edit-link')); 0")
            case .outdent: desk.editor(.outdent)
            case .indent: desk.editor(.indent)
            case .undo: desk.editor(.undo)
            case .redo: desk.editor(.redo)
            case .ai: desk.editor(.ai(action: .open))
            case .hideKeyboard:
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                desk.editor(.dismissKeyboard)
                pageHost?.pageView.endEditing(true)
            }
        }
    }

    func makeUIViewController(context: Context) -> Controller {
        let c = Controller()
        c.pageHost = pageHost
        c.desk = desk
        return c
    }

    func updateUIViewController(_ c: Controller, context: Context) {
        if let host = c.pageHost, !host.isOwned(by: c), c.view.window != nil { host.adopt(by: c) }
    }
}

/// What the iPad frame asks of the app (FrameHost): the phone's account flows and the system's own sheets.
extension RebuildFrameController: FrameHost {
    /// Settings in their own sheet in the wide layout (the Mac's Settings window's content, IPadSettings), as the Mac
    /// opens its Settings window; in the phone's layout, the phone's own Settings screen.
    func frameOpenSettings(section: String?) {
        if wide { return IPadSettings.present(desk, section: section) }
        desk.open(FrameRoute(path: section.map { "/settings/\($0)" } ?? "/settings"))
    }

    func frameSwitchPlace(_ place: String, space: String?) { switchPlace(place) }

    func frameSignInAnotherAccount() {
        account(.signInAnother, places: PlacesModel(client: model.client, feedback: ScreenFeedback(toast: { [weak self] t in self?.model.toast(t.message) })), close: {})
    }

    func frameSignOut(place: String) { signOutNow() }

    func frameSignOutConfirmed(place: String) { signOutNow() }

    func frameDownloadFile(_ id: String) { desk.downloadDeliveredFile(id) }

    func frameMoveOrCopy() {
        PlaceMove.present(from: self, model: desk)
    }

    func frameMoveOrCopy(folders: [String], notes: [String]) {
        PlaceMove.present(from: self, model: desk, request: MovePlacesRequest(folders: folders, notes: notes))
    }

    func frameOpenHelp() { desk.open(FrameRoute(path: "/help")) }

    func frameOpenExternal(_ url: URL) { openExternal(url) }

    /// The app has one window (docs/IOS.md, iPad, "Windows": the engine, the Page View and the frame's state belong to
    /// the process, not to a scene), so "Open in New Window" from the shared views opens the route in a tab here.
    func frameOpenInNewWindow(_ route: FrameRoute) { desk.open(route) }

    /// The wide layout's tabs are kept a moment after they change (DeskTabs), as the Mac keeps its windows'.
    func frameStateChanged() {
        // (On the next turn: a change while the desk is still being made, FOLEVI_REBUILD_OPEN's routes opening in its
        // lazy getter, read `desk` again from inside that getter and never came back.)
        guard UIDevice.current.userInterfaceIdiom == .pad else { return }
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            DeskTabs.changed(self.desk)
        }
    }

    /// Settings > This device: the app lock (the iPhone's Settings has the same, RebuildSettings).
    var frameDeviceLock: FrameDeviceLock? {
        FrameDeviceLock(
            state: { (LockSettings.enabled, LockSettings.after, LockSettings.method()) },
            set: { on in
                if on {
                    guard LockSettings.method() != "none" else { return }
                    guard await AppLock.confirm(reason: "Turn on the lock for Folevi") else { return }
                }
                LockSettings.enabled = on
            },
            setAfter: { after in if LockSettings.choices.contains(after) { LockSettings.after = after } }
        )
    }
}

/// The wide layout's tabs and screen, back after a relaunch (docs/IOS_REBUILD_PLAN.md I7; the Mac's WindowRestore).
extension RebuildFrameController {
    /// The desk's tabs for the scene's restoration activity (SceneDelegate); nil on an iPhone.
    var deskRestorationData: Data? {
        UIDevice.current.userInterfaceIdiom == .pad ? DeskTabs.data(desk) : nil
    }

    /// Saves the desk's tabs now (the app going to the background), not a moment later.
    func saveDesk() {
        if UIDevice.current.userInterfaceIdiom == .pad { DeskTabs.save(desk) }
    }

    /// Puts the desk's tabs back: the scene's own when iOS kept it, else (the app was closed) the last saved, unless
    /// another window is open already. Not when launched to open routes (FOLEVI_REBUILD_OPEN).
    func restoreDesk(from activity: NSUserActivity?) {
        guard UIDevice.current.userInterfaceIdiom == .pad, (ProcessInfo.processInfo.environment["FOLEVI_REBUILD_OPEN"] ?? "").isEmpty else { return }
        let kept = (activity?.userInfo?[RebuildFrame.deskRestorationKey] as? Data).flatMap(DeskTabs.decode)
        let alone = UIApplication.shared.connectedScenes.count <= 1
        guard let saved = kept ?? (alone ? DeskTabs.saved() : nil) else { return }
        desk.restore(saved)
        // The phone's layout doesn't follow this to the restored screen (it has its own restored stacks).
        RebuildDeskBridge.placed = desk.route
    }
}

/// Folevi's shortcuts with a hardware keyboard on the iPhone (KeyCommands.swift's list, in the ⌘ overlay): done
/// natively on the phone's frame. The iPad has them in its menu bar instead (RebuildMenuBar.swift, with the Mac's keys
/// for the tabs, Settings and the rest), on the desk in its wide layout and on this frame in a narrow window. A note's
/// page still gets its own keys.
extension RebuildFrameController {
    override var keyCommands: [UIKeyCommand]? {
        guard !IPadMenuBar.installed else { return super.keyCommands }
        return (super.keyCommands ?? []) + FoleviShortcut.all.map { $0.keyCommand(action: #selector(pressRebuildShortcut(_:))) }
    }

    var wide: Bool { RebuildIPad.showingWide }

    @objc func pressRebuildShortcut(_ command: UIKeyCommand) {
        guard let shortcut = FoleviShortcut.matching(command) else { return }
        switch shortcut.input {
        case "n": wide ? desk.newNote() : model.newNote()
        case "k":
            if wide {
                CommandPalette.show(desk)
            } else {
                // What's typed before the search field has the focus waits for it, out of the note (F04).
                EarlyKeys.start(in: view.window)
                frame.open(FrameRoute(path: "/search"))
            }
        case "a": model.quickAddShown = true
        case "j": wide ? desk.askAI() : RebuildFrame.ai.ask()  // (the phone: the sheet, as the web's openAsk)
        case "t": openLink(DeepLink.todayURL)
        case "\\": if wide { desk.toggleSidebar() }
        case "[": wide ? desk.goBack() : frame.back()
        case "]": if wide { desk.goForward() }
        default: break
        }
    }
}
