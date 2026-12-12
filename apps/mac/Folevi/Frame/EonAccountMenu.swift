// Folevi's avatar cache and native Liquid Glass account/places switcher menu:
// - EonAvatarCache proactively fetches and caches user avatars and workspace logos (https, http, and data:image/ URLs)
//   in an NSCache with off-main-thread decoding and reactive @Observable redraws so avatars render immediately on open.
// - EonAccountHeaderModel resolves the active sidebar header mark (workspace logo when in a workspace, personal avatar
//   in Personal, laptop icon in local mode) without ever mixing personal avatars onto workspace headers.
// - EonAccountMenu replaces FoleviMac's un-cached NSMenu popup with a macOS 26 NSGlassEffectView popover panel anchored
//   cleanly below the sidebar account button (clamped inside visibleFrame so it never clips under the macOS menu bar).
import AppKit
import ImageIO
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviMac
import FoleviScreens

// MARK: - Active Header Resolution

public struct EonAccountHeaderInfo: Equatable, Sendable {
    public let title: String
    public let avatarName: String
    public let avatarUrl: String?
    public let isLocal: Bool

    public init(title: String, avatarName: String, avatarUrl: String?, isLocal: Bool) {
        self.title = title
        self.avatarName = avatarName
        self.avatarUrl = avatarUrl
        self.isLocal = isLocal
    }
}

public enum EonAccountHeaderModel {
    private static func cleanUrl(_ raw: String?) -> String? {
        guard let trimmed = raw?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else {
            return nil
        }
        return trimmed
    }

    /// Resolves the sidebar header title and avatar/logo URL from the active session and places list.
    public static func resolve(session: SessionValue?, places: PlacesValue?) -> EonAccountHeaderInfo {
        let currentPlaceId = places?.current ?? session?.place
        let currentPlace = places?.places.first { $0.id == currentPlaceId }
        let isLocal = session?.mode == .local || currentPlace?.kind == .library

        if isLocal {
            return EonAccountHeaderInfo(
                title: "On this Mac",
                avatarName: "On this Mac",
                avatarUrl: nil,
                isLocal: true
            )
        }

        if let session, let activeSpace = session.spaces.first(where: { $0.id == session.space }),
           activeSpace.kind == .workspace {
            let wsLogo = currentPlace?.workspaces.first(where: { $0.id == activeSpace.id })?.logoUrl
            let name = activeSpace.name.isEmpty ? "Workspace" : activeSpace.name
            return EonAccountHeaderInfo(
                title: name,
                avatarName: name,
                avatarUrl: cleanUrl(wsLogo),
                isLocal: false
            )
        }

        let profileName = session?.profile.name.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let placeName = currentPlace?.name.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let profileEmail = session?.profile.email.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let title = !profileName.isEmpty
            ? profileName
            : (!placeName.isEmpty ? placeName : (!profileEmail.isEmpty ? profileEmail : "Personal"))
        let url = cleanUrl(session?.profile.avatarUrl) ?? cleanUrl(currentPlace?.avatarUrl)

        return EonAccountHeaderInfo(
            title: title,
            avatarName: title,
            avatarUrl: url,
            isLocal: false
        )
    }
}

// MARK: - Shared Avatar & Workspace Logo Cache

@MainActor
@Observable
public final class EonAvatarCache {
    public static let shared = EonAvatarCache()

    /// Incremented whenever an image is decoded into the cache so SwiftUI views redraw immediately.
    public private(set) var version: Int = 0

    @ObservationIgnored private let cache: NSCache<NSString, NSImage> = {
        let c = NSCache<NSString, NSImage>()
        c.countLimit = 32
        c.totalCostLimit = 3 * 1024 * 1024
        return c
    }()
    @ObservationIgnored private var inFlight: Set<String> = []
    @ObservationIgnored private var inFlightTasks: [String: Task<NSImage?, Never>] = [:]
    @ObservationIgnored private var failedAt: [String: Date] = [:]
    private static let retryCooldown: TimeInterval = 30

    private init() {}

    /// Pure in-memory lookup with zero `@Observable` read so individual `EonAvatarView` instances
    /// only redraw their own leaf view when `.task(id: url)` resolves.
    public func cachedImage(for rawUrl: String?) -> NSImage? {
        guard let trimmed = rawUrl?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else {
            return nil
        }
        return cache.object(forKey: trimmed as NSString)
    }

    /// Asynchronously decodes (`data:image/` or `http(s)`) off `@MainActor`, coalescing concurrent
    /// requests for the same URL and negatively caching failures for `retryCooldown` seconds.
    public func loadImage(for rawUrl: String?) async -> NSImage? {
        guard let trimmed = rawUrl?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else {
            return nil
        }
        if let hit = cache.object(forKey: trimmed as NSString) {
            return hit
        }
        if let lastFailure = failedAt[trimmed], Date().timeIntervalSince(lastFailure) < Self.retryCooldown {
            return nil
        }
        if let existing = inFlightTasks[trimmed] {
            return await existing.value
        }

        let task: Task<NSImage?, Never>
        if trimmed.hasPrefix("data:image/") {
            task = Task<NSImage?, Never> {
                let decoded = await Task.detached(priority: .utility) {
                    Self.decodeDataURI(trimmed)
                }.value
                self.finishLoad(decoded, forKey: trimmed, bumpVersion: false)
                return decoded
            }
        } else if let url = URL(string: trimmed),
                  let scheme = url.scheme?.lowercased(),
                  scheme == "https" || scheme == "http" {
            task = Task<NSImage?, Never> {
                let decoded = await Task.detached(priority: .utility) {
                    await Self.fetchAndDecode(url: url)
                }.value
                self.finishLoad(decoded, forKey: trimmed, bumpVersion: false)
                return decoded
            }
        } else {
            return nil
        }

        inFlightTasks[trimmed] = task
        return await task.value
    }

    private func finishLoad(_ decoded: NSImage?, forKey key: String, bumpVersion: Bool) {
        inFlightTasks.removeValue(forKey: key)
        if let decoded {
            failedAt.removeValue(forKey: key)
            store(decoded, forKey: key)
            if bumpVersion { version &+= 1 }
        } else {
            failedAt[key] = Date()
        }
    }

    /// Returns a cached image immediately if available, or triggers an asynchronous background fetch.
    public func image(for rawUrl: String?) -> NSImage? {
        _ = version
        guard let trimmed = rawUrl?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty else {
            return nil
        }
        let key = trimmed as NSString
        if let hit = cache.object(forKey: key) {
            return hit
        }

        if trimmed.hasPrefix("data:image/") {
            if let decoded = Self.decodeDataURI(trimmed) {
                store(decoded, forKey: trimmed)
                return decoded
            }
            return nil
        }

        guard let url = URL(string: trimmed),
              let scheme = url.scheme?.lowercased(),
              scheme == "https" || scheme == "http" else {
            return nil
        }

        if inFlight.contains(trimmed) {
            return nil
        }
        if let lastFailure = failedAt[trimmed], Date().timeIntervalSince(lastFailure) < Self.retryCooldown {
            return nil
        }

        inFlight.insert(trimmed)
        Task.detached(priority: .utility) {
            let decoded = await Self.fetchAndDecode(url: url)
            await MainActor.run {
                let cache = EonAvatarCache.shared
                cache.inFlight.remove(trimmed)
                if let decoded {
                    cache.failedAt.removeValue(forKey: trimmed)
                    cache.store(decoded, forKey: trimmed)
                    cache.version &+= 1
                } else {
                    cache.failedAt[trimmed] = Date()
                }
            }
        }
        return nil
    }

    /// Proactively downloads all account avatars and workspace logos referenced by the current session and places.
    public func prefetch(model: FrameModel) {
        prefetch(session: model.session.value, places: model.places.value)
    }

    public func prefetch(session: SessionValue?, places: PlacesValue?) {
        var urls: [String] = []
        if let u = session?.profile.avatarUrl, !u.isEmpty {
            urls.append(u)
        }
        if let places {
            for place in places.places {
                if let u = place.avatarUrl, !u.isEmpty {
                    urls.append(u)
                }
                for ws in place.workspaces {
                    if let u = ws.logoUrl, !u.isEmpty {
                        urls.append(u)
                    }
                }
            }
        }
        for u in urls where cachedImage(for: u) == nil && inFlightTasks[u] == nil {
            Task { _ = await loadImage(for: u) }
        }
    }

    public func relieve() {
        for task in inFlightTasks.values {
            task.cancel()
        }
        inFlightTasks.removeAll()
        inFlight.removeAll()
        cache.removeAllObjects()
        failedAt.removeAll()
        version &+= 1
    }

    private func store(_ image: NSImage, forKey key: String) {
        let px = max(1, Int(image.size.width * image.size.height * 4))
        cache.setObject(image, forKey: key as NSString, cost: px)
    }

    nonisolated static func decodeDataURI(_ uri: String) -> NSImage? {
        guard let comma = uri.firstIndex(of: ",") else { return nil }
        let header = uri[..<comma].lowercased()
        let payload = String(uri[uri.index(after: comma)...])
        let data: Data?
        if header.contains(";base64") {
            data = Data(base64Encoded: payload, options: .ignoreUnknownCharacters)
        } else {
            data = payload.removingPercentEncoding?.data(using: .utf8)
        }
        guard let data else { return nil }
        return decodeImageData(data)
    }

    nonisolated private static func fetchAndDecode(url: URL) async -> NSImage? {
        var request = URLRequest(url: url, cachePolicy: .returnCacheDataElseLoad, timeoutInterval: 15)
        request.setValue("image/webp,image/png,image/jpeg,image/*,*/*;q=0.8", forHTTPHeaderField: "Accept")
        guard let (data, response) = try? await URLSession.shared.data(for: request) else {
            return nil
        }
        if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
            return nil
        }
        return decodeImageData(data)
    }

    nonisolated static func decodeImageData(_ data: Data) -> NSImage? {
        guard !data.isEmpty else { return nil }
        let sourceOptions: [CFString: Any] = [kCGImageSourceShouldCache: false]
        if let source = CGImageSourceCreateWithData(data as CFData, sourceOptions as CFDictionary) {
            let options: [CFString: Any] = [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceShouldCacheImmediately: true,
                kCGImageSourceThumbnailMaxPixelSize: 96,
            ]
            if let cg = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) {
                return NSImage(cgImage: cg, size: NSSize(width: cg.width, height: cg.height))
            }
        }
        guard let img = NSImage(data: data), img.size.width > 0, img.size.height > 0 else {
            return nil
        }
        return img
    }
}

// MARK: - SwiftUI Avatar View

@MainActor
struct EonAvatarView: View {
    let name: String
    let url: String?
    let size: CGFloat

    @State private var loadedUrl: String?
    @State private var loadedImage: NSImage?

    private var cornerRadius: CGFloat {
        max(5, (size * 0.26).rounded())
    }

    private var initial: String {
        String(name.trimmingCharacters(in: .whitespacesAndNewlines).first ?? "F").uppercased()
    }

    var body: some View {
        let cached = EonAvatarCache.shared.cachedImage(for: url) ?? (loadedUrl == url ? loadedImage : nil)
        let shape = RoundedRectangle(cornerRadius: cornerRadius, style: .continuous)
        Group {
            if let img = cached {
                Image(nsImage: img)
                    .resizable()
                    .interpolation(.high)
                    .scaledToFill()
                    .frame(width: size, height: size)
                    .clipShape(shape)
                    .overlay(shape.strokeBorder(MacLook.Colors.separator.opacity(0.35), lineWidth: 0.5))
            } else {
                Text(initial)
                    .font(EonFonts.sans(size: max(9, (size * 0.46).rounded()), weight: 600))
                    .foregroundStyle(MacLook.Colors.onAccent)
                    .frame(width: size, height: size)
                    .background(shape.fill(MacLook.Colors.accent))
            }
        }
        .frame(width: size, height: size)
        .task(id: url) {
            guard let url, !url.isEmpty else {
                loadedUrl = nil
                loadedImage = nil
                return
            }
            if let hit = EonAvatarCache.shared.cachedImage(for: url) {
                loadedUrl = url
                loadedImage = hit
                return
            }
            let decoded = await EonAvatarCache.shared.loadImage(for: url)
            guard !Task.isCancelled else { return }
            loadedUrl = url
            loadedImage = decoded
        }
    }
}

// MARK: - Account Menu Row Model

struct EonAccountRow: Identifiable {
    enum Kind { case heading, place, sub, item, separator }
    enum Mark {
        case none
        case icon(WebIcon)
        case avatar(name: String, url: String?, size: CGFloat)
        case library
        case plus
    }

    let id: String
    let kind: Kind
    var title: String = ""
    var detail: String?
    var mark: Mark = .none
    var checked: Bool = false
    var shortcut: String?
    var badge: Int = 0
    var dot: Bool = false
    var disabled: Bool = false
    var action: @MainActor () -> Void = {}

    var selectable: Bool { (kind == .place || kind == .sub || kind == .item) && !disabled }
}

@MainActor
enum EonAccountRows {
    static func build(model: FrameModel) -> [EonAccountRow] {
        let session = model.session.value
        let places = model.places.value
        let current = places?.current ?? session?.place
        let rows = places?.places ?? []
        let host = model.host

        var out: [EonAccountRow] = [
            EonAccountRow(id: "h:places", kind: .heading, title: "Places")
        ]

        let here = rows.first { $0.id == current }
        let local = session?.mode == .local || here?.kind == .library
        var accounts = rows.filter { $0.kind == .account }

        if !local, let s = session, !accounts.contains(where: { $0.id == current }) {
            accounts.insert(
                PlaceRow(
                    id: current ?? "here",
                    kind: .account,
                    name: s.profile.name,
                    email: s.profile.email,
                    avatarUrl: s.profile.avatarUrl,
                    syncs: nil,
                    workspaces: [],
                    unread: 0,
                    reminders: 0,
                    waiting: 0
                ),
                at: 0
            )
        }

        for p in accounts {
            let isHere = !local && p.id == (current ?? "here")
            let name = p.name.isEmpty ? (p.email ?? "Folevi account") : p.name
            if isHere, let s = session {
                let personal = s.spaces.first { $0.kind == .personal }?.id ?? "personal"
                let displayName = s.profile.name.isEmpty
                    ? (s.profile.email.isEmpty ? "Personal" : s.profile.email)
                    : s.profile.name
                let avatarUrl = (s.profile.avatarUrl?.isEmpty == false ? s.profile.avatarUrl : nil) ?? p.avatarUrl
                out.append(
                    EonAccountRow(
                        id: "place:\(p.id)",
                        kind: .place,
                        title: displayName,
                        detail: s.profile.email.isEmpty ? nil : s.profile.email,
                        mark: .avatar(name: displayName, url: avatarUrl, size: 28),
                        checked: s.space == personal
                    ) { model.switchSpace(personal) }
                )
                for w in s.spaces where w.kind == .workspace {
                    let wsInfo = p.workspaces.first { $0.id == w.id }
                    let detail = w.role == "guest" ? "Guest" : wsInfo?.planName
                    out.append(
                        EonAccountRow(
                            id: "ws:\(w.id)",
                            kind: .sub,
                            title: w.name,
                            detail: detail,
                            mark: .avatar(name: w.name, url: wsInfo?.logoUrl, size: 20),
                            checked: s.space == w.id
                        ) { model.switchSpace(w.id) }
                    )
                }
                out.append(
                    EonAccountRow(
                        id: "ws:new",
                        kind: .sub,
                        title: "New workspace\u{2026}",
                        mark: .plus
                    ) { EonDialogs.newWorkspace(model) }
                )
                continue
            }

            out.append(
                EonAccountRow(
                    id: "place:\(p.id)",
                    kind: .place,
                    title: name,
                    detail: p.name.isEmpty ? nil : p.email,
                    mark: .avatar(name: name, url: p.avatarUrl, size: 28),
                    badge: p.unread,
                    dot: p.reminders > 0
                ) { host?.frameSwitchPlace(p.id, space: nil) }
            )
            for w in p.workspaces {
                out.append(
                    EonAccountRow(
                        id: "ws:\(p.id):\(w.id)",
                        kind: .sub,
                        title: w.name,
                        detail: w.planName,
                        mark: .avatar(name: w.name, url: w.logoUrl, size: 20)
                    ) { host?.frameSwitchPlace(p.id, space: w.id) }
                )
            }
        }

        if let lib = rows.first(where: { $0.kind == .library }) {
            out.append(
                EonAccountRow(
                    id: "place:library",
                    kind: .place,
                    title: "On this Mac",
                    detail: lib.syncs ?? "Kept on this device only",
                    mark: .library,
                    checked: local,
                    dot: !local && (lib.reminders > 0 || lib.waiting > 0)
                ) {
                    if !local { host?.frameSwitchPlace(lib.id, space: nil) }
                }
            )
        } else if local {
            out.append(
                EonAccountRow(
                    id: "place:library",
                    kind: .place,
                    title: "On this Mac",
                    detail: "Kept on this device only",
                    mark: .library,
                    checked: true
                )
            )
        }

        out.append(EonAccountRow(id: "sep:1", kind: .separator))
        out.append(
            EonAccountRow(
                id: "settings",
                kind: .item,
                title: "Settings",
                mark: .icon(.settings),
                shortcut: "\u{2318},"
            ) { host?.frameOpenSettings(section: nil) }
        )
        out.append(
            EonAccountRow(
                id: "signin",
                kind: .item,
                title: "Sign in to another account\u{2026}",
                mark: .icon(.logIn)
            ) { host?.frameSignInAnotherAccount() }
        )
        if rows.contains(where: { $0.id != current }) {
            out.append(
                EonAccountRow(
                    id: "move",
                    kind: .item,
                    title: "Move or copy notes\u{2026}",
                    mark: .icon(.arrowRightLeft)
                ) { host?.frameMoveOrCopy() }
            )
        }
        out.append(
            EonAccountRow(
                id: "help",
                kind: .item,
                title: "Help",
                mark: .icon(.circleQuestionMark)
            ) { host?.frameOpenHelp() }
        )
        if !local, let place = current {
            out.append(EonAccountRow(id: "sep:2", kind: .separator))
            let name = model.accountName.isEmpty
                ? "this account"
                : (session?.profile.name.isEmpty == false ? session!.profile.name : model.accountName)
            out.append(
                EonAccountRow(
                    id: "signout",
                    kind: .item,
                    title: "Sign out of \(name)",
                    mark: .icon(.logOut)
                ) { host?.frameSignOut(place: place) }
            )
        }

        return out
    }
}

// MARK: - Liquid Glass Floating Account Menu

@MainActor
@Observable
final class EonAccountMenuState {
    var highlighted: String?
    let rows: [EonAccountRow]

    init(rows: [EonAccountRow]) {
        self.rows = rows
    }

    var selectable: [EonAccountRow] { rows.filter(\.selectable) }

    func move(_ delta: Int) {
        let items = selectable
        guard !items.isEmpty else { return }
        if let current = highlighted, let idx = items.firstIndex(where: { $0.id == current }) {
            highlighted = items[(idx + delta + items.count) % items.count].id
        } else {
            highlighted = delta >= 0 ? items.first?.id : items.last?.id
        }
    }

    func activeRow() -> EonAccountRow? {
        guard let id = highlighted else { return nil }
        return selectable.first { $0.id == id }
    }
}

@MainActor
final class EonAccountMenu: NSObject, NSWindowDelegate {
    static let shared = EonAccountMenu()

    private(set) var panel: NSPanel?
    private var state: EonAccountMenuState?
    private weak var parentWindow: NSWindow?
    private weak var anchorView: NSView?
    private var lastClosedAt: TimeInterval = 0
    private var keyMonitor: Any?
    private var localMouseMonitor: Any?
    private var globalMouseMonitor: Any?

    var isShown: Bool { panel?.isVisible == true }

    private override init() { super.init() }

    func toggle(model: FrameModel, in window: NSWindow, anchor: NSView?) {
        if isShown {
            close()
            return
        }
        if ProcessInfo.processInfo.systemUptime - lastClosedAt < 0.25 {
            return
        }
        show(model: model, in: window, anchor: anchor)
    }

    func show(model: FrameModel, in window: NSWindow, anchor: NSView?) {
        EonSyncPopover.shared.close()
        EonNotificationsPopover.shared.close()
        close()
        EonAvatarCache.shared.prefetch(model: model)

        let rows = EonAccountRows.build(model: model)
        let menuState = EonAccountMenuState(rows: rows)
        self.state = menuState
        self.parentWindow = window
        self.anchorView = anchor

        let content = EonAccountMenuContent(state: menuState) { [weak self] row in
            self?.pick(row)
        }
        let host = NSHostingView(rootView: AnyView(
            content
                .macNativeChrome()
                .environment(\.nativeChrome, EonFonts.brandChrome)
                .font(EonFonts.body)
        ))
        host.safeAreaRegions = []
        host.sizingOptions = .intrinsicContentSize

        let panelWidth: CGFloat = 274
        let fitting = host.fittingSize
        let measuredHeight = fitting.height > 1 ? fitting.height : CGFloat(rows.count * 34 + 16)
        let panelHeight = min(max(120, ceil(measuredHeight)), 560)
        let panelSize = NSSize(width: panelWidth, height: panelHeight)
        host.sizingOptions = []
        host.frame = NSRect(origin: .zero, size: panelSize)
        host.autoresizingMask = [.width, .height]

        let origin = computeOrigin(panelSize: panelSize, in: window, anchor: anchor)
        let outerFrame = EonGlassPanel.panelFrame(forCardOrigin: origin, cardSize: panelSize)
        let p = EonAccountMenuPanel(
            contentRect: outerFrame,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        p.isFloatingPanel = true
        p.level = .popUpMenu
        p.isMovableByWindowBackground = false
        p.hidesOnDeactivate = false
        p.collectionBehavior = [.transient, .ignoresCycle, .fullScreenAuxiliary]
        p.delegate = self

        EonGlassPanel.install(
            content: host,
            in: p,
            cardSize: panelSize,
            cornerRadius: 14,
            appearance: window.effectiveAppearance
        )
        p.setFrame(outerFrame, display: true)

        self.panel = p
        installMonitors()

        if !EonMotion.reduceMotion {
            p.alphaValue = 0
        }
        p.makeKeyAndOrderFront(nil)
        if !EonMotion.reduceMotion {
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.14
                ctx.timingFunction = CAMediaTimingFunction(name: .easeOut)
                p.animator().alphaValue = 1
            }
        }
    }

    func close() {
        let wasShown = panel?.isVisible == true
        removeMonitors()
        if let p = panel {
            p.delegate = nil
            p.contentView = nil
            p.orderOut(nil)
            p.close()
        }
        panel = nil
        state = nil
        anchorView = nil
        if wasShown {
            lastClosedAt = ProcessInfo.processInfo.systemUptime
        }
    }

    func windowDidResignKey(_ notification: Notification) {
        guard let resigned = notification.object as? NSWindow, resigned === panel else { return }
        close()
    }

    private func pick(_ row: EonAccountRow) {
        guard row.selectable else { return }
        let action = row.action
        close()
        action()
    }

    private func computeOrigin(panelSize: NSSize, in window: NSWindow, anchor: NSView?) -> NSPoint {
        let visible = (window.screen ?? NSScreen.main)?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let insetVisible = visible.insetBy(dx: 8, dy: 8)

        let anchorRect: NSRect
        if let anchor, anchor.window === window {
            let inWindow = anchor.convert(anchor.bounds, to: nil)
            anchorRect = window.convertToScreen(inWindow)
        } else {
            let wf = window.frame
            anchorRect = NSRect(x: wf.minX + 12, y: wf.maxY - 82, width: 214, height: 30)
        }

        // Open cleanly below the sidebar account header so it never touches the top macOS menu bar.
        let desiredX = anchorRect.minX
        let desiredY = anchorRect.minY - 6 - panelSize.height

        let clampedX = min(max(desiredX, insetVisible.minX), max(insetVisible.minX, insetVisible.maxX - panelSize.width))
        let clampedY = min(max(desiredY, insetVisible.minY), max(insetVisible.minY, insetVisible.maxY - panelSize.height))
        return NSPoint(x: clampedX.rounded(), y: clampedY.rounded())
    }

    private func installMonitors() {
        removeMonitors()
        keyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            guard let self, let panel = self.panel, panel.isVisible else { return event }
            switch event.keyCode {
            case 53: // Escape
                self.close()
                return nil
            case 125: // Down arrow
                self.state?.move(1)
                return nil
            case 126: // Up arrow
                self.state?.move(-1)
                return nil
            case 36, 76: // Return / Enter
                if let row = self.state?.activeRow() {
                    self.pick(row)
                }
                return nil
            default:
                if event.modifierFlags.intersection(.deviceIndependentFlagsMask) == .command,
                   event.charactersIgnoringModifiers == ",",
                   let settings = self.state?.rows.first(where: { $0.id == "settings" }) {
                    self.pick(settings)
                    return nil
                }
                return event
            }
        }

        localMouseMonitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] event in
            guard let self, let panel = self.panel, panel.isVisible else { return event }
            if !EonGlassPanel.isEventInsideCard(event, panel: panel) {
                let clickedAnchor: Bool = {
                    guard let anchor = self.anchorView, event.window === anchor.window else { return false }
                    let pt = anchor.convert(event.locationInWindow, from: nil)
                    return anchor.bounds.contains(pt)
                }()
                self.close()
                return clickedAnchor ? nil : event
            }
            return event
        }

        globalMouseMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in
            Task { @MainActor in
                self?.close()
            }
        }
    }

    private func removeMonitors() {
        if let m = keyMonitor { NSEvent.removeMonitor(m); keyMonitor = nil }
        if let m = localMouseMonitor { NSEvent.removeMonitor(m); localMouseMonitor = nil }
        if let m = globalMouseMonitor { NSEvent.removeMonitor(m); globalMouseMonitor = nil }
    }
}

private final class EonAccountMenuPanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
}

// MARK: - Menu Content View

@MainActor
private struct EonAccountMenuContent: View {
    @Bindable var state: EonAccountMenuState
    let onPick: @MainActor (EonAccountRow) -> Void

    var body: some View {
        ScrollView(.vertical) {
            VStack(alignment: .leading, spacing: 2) {
                ForEach(state.rows) { row in
                    rowView(row)
                }
            }
            .padding(8)
        }
        .scrollIndicators(.never)
        .frame(maxHeight: 560)
        .fixedSize(horizontal: false, vertical: true)
        .frame(width: 274, alignment: .topLeading)
        .onContinuousHover { phase in
            if case .ended = phase {
                state.highlighted = nil
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("account-menu")
    }

    @ViewBuilder
    private func rowView(_ row: EonAccountRow) -> some View {
        switch row.kind {
        case .heading:
            Text(row.title)
                .font(EonFonts.sans(size: 11, weight: 600))
                .foregroundStyle(MacLook.Colors.secondary)
                .padding(.horizontal, 8)
                .padding(.top, 2)
                .padding(.bottom, 4)
        case .separator:
            Rectangle()
                .fill(MacLook.Colors.separator.opacity(0.65))
                .frame(height: 0.5)
                .padding(.horizontal, 6)
                .padding(.vertical, 5)
        case .place, .sub, .item:
            EonAccountRowButton(row: row, state: state, onPick: onPick)
        }
    }
}

@MainActor
private struct EonAccountRowButton: View {
    let row: EonAccountRow
    let state: EonAccountMenuState
    let onPick: @MainActor (EonAccountRow) -> Void

    var body: some View {
        let highlighted = state.highlighted == row.id
        let isSub = row.kind == .sub
        let isPlace = row.kind == .place

        Button {
            onPick(row)
        } label: {
            HStack(spacing: isPlace ? 10 : 8) {
                if isSub {
                    Color.clear.frame(width: 10, height: 1)
                }

                markView(row.mark)

                VStack(alignment: .leading, spacing: 1) {
                    Text(row.title)
                        .font(isPlace ? EonFonts.sans(size: 13, weight: 500) : EonFonts.body)
                        .foregroundStyle(MacLook.Colors.label)
                        .lineLimit(1)
                        .truncationMode(.tail)

                    if isPlace, let detail = row.detail, !detail.isEmpty {
                        Text(detail)
                            .font(EonFonts.small)
                            .foregroundStyle(MacLook.Colors.secondary)
                            .lineLimit(1)
                            .truncationMode(.middle)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                if isSub, let plan = row.detail, !plan.isEmpty {
                    Text(plan)
                        .font(EonFonts.sans(size: 10.5, weight: 500))
                        .foregroundStyle(MacLook.Colors.secondary)
                        .padding(.horizontal, 6)
                        .padding(.vertical, 2)
                        .background(
                            Capsule().fill(MacLook.Colors.hover.opacity(0.9))
                        )
                }

                if row.badge > 0 {
                    Text(row.badge > 99 ? "99+" : "\(row.badge)")
                        .font(EonFonts.sans(size: 11, weight: 600))
                        .monospacedDigit()
                        .foregroundStyle(MacLook.Colors.secondary)
                } else if row.dot {
                    Circle()
                        .fill(MacLook.Colors.accent)
                        .frame(width: 6, height: 6)
                }

                if let shortcut = row.shortcut {
                    Text(shortcut)
                        .font(EonFonts.sans(size: 11.5, weight: 500))
                        .foregroundStyle(MacLook.Colors.secondary)
                }

                if row.kind != .item {
                    MacSymbol("checkmark", size: 11, weight: .semibold)
                        .foregroundStyle(MacLook.Colors.label)
                        .frame(width: 14, height: 14)
                        .opacity(row.checked ? 1 : 0)
                }
            }
            .padding(.horizontal, 8)
            .padding(.vertical, isPlace ? 6 : 5)
            .frame(maxWidth: .infinity, minHeight: isPlace ? 40 : 28, alignment: .leading)
            .background(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .fill(highlighted ? MacLook.Colors.hover : .clear)
            )
            .contentShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(row.disabled)
        .opacity(row.disabled ? 0.45 : 1)
        .onHover { inside in
            if inside {
                if state.highlighted != row.id { state.highlighted = row.id }
            } else if state.highlighted == row.id {
                state.highlighted = nil
            }
        }
        .accessibilityLabel(row.detail.map { "\(row.title), \($0)" } ?? row.title)
        .accessibilityAddTraits(row.checked ? .isSelected : [])
        .accessibilityIdentifier("account.\(row.id)")
    }

    @ViewBuilder
    private func markView(_ mark: EonAccountRow.Mark) -> some View {
        switch mark {
        case .none:
            EmptyView()
        case .icon(let icon):
            WebIconView(icon, size: 15)
                .foregroundStyle(MacLook.Colors.secondary)
                .frame(width: 20, height: 20)
        case .plus:
            MacSymbol("plus", size: 12, weight: .medium)
                .foregroundStyle(MacLook.Colors.secondary)
                .frame(width: 20, height: 20)
        case .library:
            WebIconView(.laptop, size: 14)
                .foregroundStyle(MacLook.Colors.label)
                .frame(width: 28, height: 28)
                .background(RoundedRectangle(cornerRadius: 7, style: .continuous).fill(MacLook.Colors.hover))
        case .avatar(let name, let url, let size):
            EonAvatarView(name: name, url: url, size: size)
        }
    }
}
