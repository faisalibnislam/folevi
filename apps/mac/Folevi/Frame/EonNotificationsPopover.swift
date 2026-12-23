// Folevi's native macOS 26 Liquid Glass Notifications popover:
// - Replaces FoleviMac's NSPopover notifications sheet (which rendered white-on-white in Dark Mode and bounced open
//   on second click of the Bell button) with an NSGlassEffectView floating panel anchored cleanly 8 pt below the Bell.
// - 100% Instrument Sans typography, crisp Light & Dark mode contrast, real sender avatars via EonAvatarView,
//   All / Unread capsule toggle, Mark all read, Notification settings, Today / Earlier grouping, invite actions,
//   and click-to-toggle behavior.
import AppKit
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviMac
import FoleviScreens

@MainActor
final class EonNotificationsPopover: NSObject, NSWindowDelegate {
    static let shared = EonNotificationsPopover()

    private(set) var panel: NSPanel?
    private weak var anchorView: NSView?
    private weak var currentFrame: FrameModel?
    private var lastClosedAt: TimeInterval = 0
    private var keyMonitor: Any?
    private var localMouseMonitor: Any?
    private var globalMouseMonitor: Any?
    private var notifModels: [ObjectIdentifier: NotificationsModel] = [:]

    var isShown: Bool { panel?.isVisible == true }

    private override init() { super.init() }

    func forget(frame: FrameModel) {
        let key = ObjectIdentifier(frame)
        if let removed = notifModels.removeValue(forKey: key) {
            removed.store.cancel()
        }
        if currentFrame === frame {
            close()
        }
    }

    private func notificationsModel(for frame: FrameModel) -> NotificationsModel {
        let key = ObjectIdentifier(frame)
        if let existing = notifModels[key] { return existing }
        let feedback = ScreenFeedback(toast: { [weak frame] t in
            frame?.toast(
                t.message,
                tone: t.tone == .error ? .error : t.tone == .success ? .success : .info,
                actionTitle: t.actionTitle,
                action: t.action
            )
        })
        let created = NotificationsModel(client: frame.client, feedback: feedback)
        notifModels[key] = created
        return created
    }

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
        EonAccountMenu.shared.close()
        close()
        self.anchorView = anchor
        self.currentFrame = model

        let notifModel = notificationsModel(for: model)
        let isDark = window.effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        let maxHeight = min(500, max(280, window.frame.height - 96))

        let content = EonNotificationsContent(
            frame: model,
            model: notifModel,
            onClose: { [weak self] in self?.close() }
        )
        .macNativeChrome()
        .environment(\.nativeChrome, EonFonts.brandChrome)
        .font(EonFonts.body)
        .preferredColorScheme(isDark ? .dark : .light)

        let host = NSHostingView(rootView: AnyView(content))
        host.safeAreaRegions = []
        host.sizingOptions = .intrinsicContentSize

        let panelWidth: CGFloat = 380
        let fitting = host.fittingSize
        let measured = fitting.height > 1 ? fitting.height : 420
        let defaultMinHeight: CGFloat = notifModel.isLoading ? 420 : 280
        let panelHeight = min(maxHeight, max(defaultMinHeight, ceil(measured)))
        let panelSize = NSSize(width: panelWidth, height: panelHeight)
        host.sizingOptions = []
        host.frame = NSRect(origin: .zero, size: panelSize)
        host.autoresizingMask = [.width, .height]

        let origin = computeOrigin(panelSize: panelSize, in: window, anchor: anchor)
        let outerFrame = EonGlassPanel.panelFrame(forCardOrigin: origin, cardSize: panelSize)
        let p = EonNotificationsPanel(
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
        p.orderFront(nil)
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
        anchorView = nil
        currentFrame = nil
        if wasShown {
            lastClosedAt = ProcessInfo.processInfo.systemUptime
        }
    }

    func relieve() {
        close()
        for m in notifModels.values {
            m.store.cancel()
        }
        notifModels.removeAll()
    }

    func windowDidResignKey(_ notification: Notification) {
        guard let resigned = notification.object as? NSWindow, resigned === panel else { return }
        close()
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
            anchorRect = NSRect(x: wf.maxX - 44, y: wf.maxY - MacLook.titleBarHeight, width: 32, height: 28)
        }

        // Open cleanly 8 pt below the top-bar Bell button so it never overlaps "+ New note" or the Bell icon.
        let desiredX = anchorRect.maxX - panelSize.width + 6
        let desiredY = anchorRect.minY - 8 - panelSize.height

        let clampedX = min(max(desiredX, insetVisible.minX), max(insetVisible.minX, insetVisible.maxX - panelSize.width))
        let clampedY = min(max(desiredY, insetVisible.minY), max(insetVisible.minY, insetVisible.maxY - panelSize.height))
        return NSPoint(x: clampedX.rounded(), y: clampedY.rounded())
    }

    private func installMonitors() {
        removeMonitors()
        keyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak self] event in
            guard let self, let panel = self.panel, panel.isVisible else { return event }
            if event.keyCode == 53 { // Escape
                self.close()
                return nil
            }
            return event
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

private final class EonNotificationsPanel: NSPanel {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

// MARK: - SwiftUI Notifications Content

@MainActor
private struct EonNotificationsContent: View {
    let frame: FrameModel
    @Bindable var model: NotificationsModel
    let onClose: @MainActor () -> Void
    @Environment(\.colorScheme) private var scheme

    private static func grouped(_ rows: [NotificationRow]) -> [(String, [NotificationRow])] {
        let start = Calendar.current.startOfDay(for: Date()).timeIntervalSince1970 * 1000
        var today: [NotificationRow] = []
        var earlier: [NotificationRow] = []
        for item in rows {
            if item.at >= start {
                today.append(item)
            } else {
                earlier.append(item)
            }
        }
        var out: [(String, [NotificationRow])] = []
        if !today.isEmpty { out.append(("Today", today)) }
        if !earlier.isEmpty { out.append(("Earlier", earlier)) }
        return out
    }

    var body: some View {
        let unread = model.unread
        let rows = model.rows
        VStack(spacing: 0) {
            header(unread: unread)
            filterRow(unread: unread)
            Rectangle()
                .fill(MacLook.Colors.separator.opacity(0.6))
                .frame(height: 0.5)
            bodyContent(rows: rows)
        }
        .frame(width: 380)
        .background {
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .fill(scheme == .dark ? Color(nsColor: .windowBackgroundColor).opacity(0.72) : Color(nsColor: .windowBackgroundColor).opacity(0.80))
        }
        .onChange(of: model.store.value) { _, _ in model.reconcile() }
        .onAppear { model.setVisible(true) }
        .onDisappear { model.setVisible(false) }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("popover.notifications")
    }

    private func header(unread: Int) -> some View {
        HStack(spacing: 6) {
            Text("Notifications")
                .font(EonFonts.headline)
                .foregroundStyle(MacLook.Colors.label)
                .lineLimit(1)
            Spacer(minLength: 4)
            Button {
                Task { await model.markAllRead() }
            } label: {
                HStack(spacing: 4) {
                    WebIconView(.check, size: 13)
                    Text("Mark all read")
                        .font(EonFonts.smallMedium)
                        .lineLimit(1)
                }
                .foregroundStyle(MacLook.Colors.secondary)
                .padding(.horizontal, 8)
                .frame(height: 26)
                .contentShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
            }
            .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: 6, style: .continuous))))
            .disabled(unread == 0)
            .opacity(unread == 0 ? 0.4 : 1)

            Button {
                onClose()
                frame.host?.frameOpenSettings(section: "notifications")
            } label: {
                WebIconView(.settings, size: 14)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .frame(width: 26, height: 26)
                    .contentShape(Circle())
            }
            .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
            .foleviTooltip("Notification Settings")
            .accessibilityLabel("Notification settings")
        }
        .padding(.horizontal, 14)
        .padding(.top, 12)
        .padding(.bottom, 8)
    }

    private func filterRow(unread: Int) -> some View {
        HStack(spacing: 0) {
            CapsuleTrack(NotificationsFilter.allCases, selection: $model.filter) { item, selected in
                let title = item == .all
                    ? "All"
                    : (unread > 0 ? "Unread · \(unread > 99 ? "99+" : "\(unread)")" : "Unread")
                Text(title)
                    .font(selected ? EonFonts.smallMedium : EonFonts.small)
                    .foregroundStyle(selected ? MacLook.Colors.label : MacLook.Colors.secondary)
                    .lineLimit(1)
                    .frame(maxWidth: .infinity)
            }
            .frame(width: 190)
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 14)
        .padding(.bottom, 10)
    }

    @ViewBuilder
    private func bodyContent(rows: [NotificationRow]) -> some View {
        ScrollView(.vertical) {
            if model.isLoading {
                VStack(spacing: 12) {
                    ForEach([72, 56, 82], id: \.self) { w in
                        HStack(spacing: 12) {
                            RoundedRectangle(cornerRadius: 7, style: .continuous)
                                .fill(MacLook.Colors.hover)
                                .frame(width: 28, height: 28)
                            RoundedRectangle(cornerRadius: 4, style: .continuous)
                                .fill(MacLook.Colors.hover)
                                .frame(width: CGFloat(w) * 2.6, height: 12)
                            Spacer(minLength: 0)
                        }
                    }
                }
                .padding(16)
            } else if rows.isEmpty {
                let empty = model.filter == .unread
                VStack(spacing: 6) {
                    WebIconView(.bellOff, size: 16, strokeWidth: 1.8)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .frame(width: 34, height: 34)
                        .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(MacLook.Colors.hover))
                        .padding(.bottom, 4)
                    Text(empty ? "No unread notifications" : "You're all caught up")
                        .font(EonFonts.headline)
                        .foregroundStyle(MacLook.Colors.label)
                    Text("Comments, replies, @mentions and pages shared with you show up here.")
                        .font(EonFonts.small)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .multilineTextAlignment(.center)
                }
                .frame(maxWidth: .infinity)
                .padding(.horizontal, 24)
                .padding(.vertical, 44)
            } else {
                let sections = Self.grouped(rows)
                LazyVStack(alignment: .leading, spacing: 0) {
                    ForEach(sections, id: \.0) { group in
                        Text(group.0.uppercased())
                            .font(EonFonts.sans(size: 10.5, weight: 600))
                            .foregroundStyle(MacLook.Colors.tertiary)
                            .tracking(0.5)
                            .padding(.horizontal, 14)
                            .padding(.top, 12)
                            .padding(.bottom, 4)

                        ForEach(group.1, id: \.id) { item in
                            EonNotificationRowView(
                                row: item,
                                hasInvite: model.inviteKind(item) != nil || item.folderInviteId != nil,
                                onTap: {
                                    Task {
                                        if let intent = await model.tap(item) { open(intent) }
                                    }
                                },
                                onToggleRead: {
                                    Task { await model.toggleRead(item) }
                                },
                                onRemove: {
                                    Task { await model.remove(item) }
                                },
                                onDownload: model.download(item).map { intent in { open(intent) } },
                                onAccept: { accept(item) },
                                onDecline: { decline(item) }
                            )
                            .padding(.horizontal, 8)
                        }
                    }
                }
                .padding(.bottom, 10)
            }
        }
        .scrollIndicators(.never)
        .eonSoftTopScrollEdge()
    }

    private func accept(_ n: NotificationRow) {
        if let fid = n.folderInviteId {
            frame.perform {
                let r = try await frame.client.command(.folderInviteAccept(inviteId: fid))
                frame.toast("The folder was added to Shared with Me.", tone: .success)
                onClose()
                frame.open(.web("/shared/\(r.folderId)"))
            }
            return
        }
        Task {
            if let intent = await model.accept(n) { open(intent) }
        }
    }

    private func decline(_ n: NotificationRow) {
        if let fid = n.folderInviteId {
            frame.perform {
                _ = try await frame.client.command(.inviteDecline(kind: .folder, inviteId: fid))
                frame.toast("Invitation declined.")
            }
            return
        }
        Task { await model.decline(n) }
    }

    private func open(_ intent: ScreenIntent) {
        onClose()
        switch intent {
        case .openTasks(let view):
            frame.open(.tasks(view))
        case .openCalendar(let date):
            frame.open(.calendar(date))
        case .openNote(let id, let blockId):
            frame.openNote(id, blockId: blockId)
        case .openRoute(let path):
            frame.open(path: path)
        case .openSettings(let section):
            frame.host?.frameOpenSettings(section: section)
        case .switchPlace(let id, let workspaceId):
            frame.host?.frameSwitchPlace(id, space: workspaceId)
        case .downloadFile(let id):
            frame.host?.frameDownloadFile(id)
        case .newWorkspace:
            EonDialogs.newWorkspace(frame)
        case .signInAnotherAccount:
            frame.host?.frameSignInAnotherAccount()
        case .moveOrCopy:
            frame.host?.frameMoveOrCopy()
        case .signOut(let place):
            if let target = place ?? frame.places.value?.current {
                frame.host?.frameSignOut(place: target)
            }
        case .help:
            frame.host?.frameOpenHelp()
        default:
            break
        }
    }
}

@MainActor
private struct EonNotificationRowView: View {
    let row: NotificationRow
    let hasInvite: Bool
    let onTap: () -> Void
    let onToggleRead: () -> Void
    let onRemove: () -> Void
    /// The file it delivers (an export prepared for you), or nil.
    let onDownload: (() -> Void)?
    let onAccept: () -> Void
    let onDecline: () -> Void

    @State private var hovered = false

    private static let relativeFormatter: RelativeDateTimeFormatter = {
        let f = RelativeDateTimeFormatter()
        f.unitsStyle = .short
        return f
    }()

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Button(action: onTap) {
                HStack(alignment: .top, spacing: 10) {
                    avatarView
                        .padding(.top, 2)

                    VStack(alignment: .leading, spacing: 3) {
                        sentence
                            .font(EonFonts.body)
                            .foregroundStyle(row.read ? MacLook.Colors.secondary : MacLook.Colors.label)
                            .fixedSize(horizontal: false, vertical: true)

                        if !row.body.isEmpty {
                            Text(row.body)
                                .font(EonFonts.small)
                                .foregroundStyle(MacLook.Colors.secondary)
                                .lineLimit(2)
                                .padding(.leading, 8)
                                .overlay(alignment: .leading) {
                                    RoundedRectangle(cornerRadius: 1)
                                        .fill(MacLook.Colors.separator)
                                        .frame(width: 2)
                                }
                        }

                        Text(Self.relativeFormatter.localizedString(
                            for: Date(timeIntervalSince1970: row.at / 1000),
                            relativeTo: Date()
                        ))
                        .font(EonFonts.sans(size: 11, weight: 400))
                        .foregroundStyle(MacLook.Colors.tertiary)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)

                    if hovered {
                        Menu {
                            Button(row.read ? "Mark as Unread" : "Mark as Read", action: onToggleRead)
                            Divider()
                            Button("Remove", role: .destructive, action: onRemove)
                        } label: {
                            Image(systemName: "ellipsis")
                                .font(.system(size: 11, weight: .semibold))
                                .foregroundStyle(MacLook.Colors.secondary)
                        }
                        .menuStyle(.borderlessButton)
                        .menuIndicator(.hidden)
                        .frame(width: 22, height: 22)
                    } else if !row.read {
                        Circle()
                            .fill(MacLook.Colors.red)
                            .frame(width: 7, height: 7)
                            .padding(.top, 6)
                    }
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 8)
                .background(
                    RoundedRectangle(cornerRadius: 9, style: .continuous)
                        .fill(hovered ? MacLook.Colors.hover : .clear)
                )
                .contentShape(RoundedRectangle(cornerRadius: 9, style: .continuous))
            }
            .buttonStyle(.plain)

            if let onDownload {
                Button(action: onDownload) {
                    Text("Download")
                        .font(EonFonts.smallMedium)
                        .foregroundStyle(MacLook.Colors.label)
                        .padding(.horizontal, 10)
                        .frame(height: 26)
                        .background(Capsule().fill(MacLook.Colors.hover))
                }
                .buttonStyle(.plain)
                .padding(.leading, 46)
                .padding(.bottom, 6)
            }

            if hasInvite {
                HStack(spacing: 6) {
                    Button(action: onAccept) {
                        Text(row.folderInviteId != nil ? "Accept and open" : "Accept")
                            .font(EonFonts.smallMedium)
                            .foregroundStyle(MacLook.Colors.onAccent)
                            .padding(.horizontal, 10)
                            .frame(height: 26)
                            .background(Capsule().fill(MacLook.Colors.accent))
                    }
                    .buttonStyle(.plain)

                    Button(action: onDecline) {
                        Text("Decline")
                            .font(EonFonts.smallMedium)
                            .foregroundStyle(MacLook.Colors.label)
                            .padding(.horizontal, 10)
                            .frame(height: 26)
                            .background(Capsule().fill(MacLook.Colors.hover))
                    }
                    .buttonStyle(.plain)
                }
                .padding(.leading, 46)
                .padding(.bottom, 6)
            }
        }
        .onHover { hovered = $0 }
        .contextMenu {
            Button(row.read ? "Mark as Unread" : "Mark as Read", action: onToggleRead)
            Divider()
            Button("Remove", role: .destructive, action: onRemove)
        }
    }

    @ViewBuilder
    private var avatarView: some View {
        ZStack(alignment: .bottomTrailing) {
            if let name = row.actorName, !name.isEmpty {
                EonAvatarView(name: name, url: row.actorAvatarUrl, size: 28)
                WebIconView(kindIcon(row.kind), size: 9, strokeWidth: 2.3)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .frame(width: 15, height: 15)
                    .background(
                        RoundedRectangle(cornerRadius: 5, style: .continuous)
                            .fill(MacLook.Colors.container)
                    )
                    .overlay(
                        RoundedRectangle(cornerRadius: 5, style: .continuous)
                            .strokeBorder(MacLook.Colors.separator.opacity(0.5), lineWidth: 0.5)
                    )
                    .offset(x: 3, y: 2)
            } else {
                WebIconView(.bell, size: 13)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .frame(width: 28, height: 28)
                    .background(RoundedRectangle(cornerRadius: 7, style: .continuous).fill(MacLook.Colors.hover))
            }
        }
    }

    private var sentence: Text {
        let who = Text(row.actorName ?? "Someone").fontWeight(.semibold)
        if let title = row.noteTitle, row.actorName != nil {
            let doc = Text(title).fontWeight(.medium)
            switch row.kind {
            case "comment":
                return who + Text(row.count > 1 ? " left \(row.count) comments on " : " commented on ") + doc
            case "reply":
                return who + Text(row.count > 1 ? " replied \(row.count) times in " : " replied in ") + doc
            case "mention":
                return who + Text(" mentioned you in ") + doc
            case "share":
                return who + Text(" shared ") + doc + Text(" with you")
            default:
                break
            }
        }
        return Text(row.title)
    }

    private func kindIcon(_ kind: String) -> WebIcon {
        switch kind {
        case "comment", "reply": .messageSquare
        case "mention": .atSign
        case "share": .share2
        case "invite": .userPlus
        case "share_change": .keyRound
        default: .fileText
        }
    }
}
