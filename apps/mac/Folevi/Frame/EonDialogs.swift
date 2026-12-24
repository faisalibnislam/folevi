// Redesigned native macOS 26 Liquid Glass modal dialogs for Folevi:
// - Hosted via EonGlassPanel (zero rectangular corner fill, zero shadow clipping, 18 pt continuous corners)
//   centered over the active window with a gentle dimming scrim and crisp Instrument Sans typography.
// - Covers New Folder (with inline color selection), Rename Folder, Change Folder Color, Move Folder,
//   Move Notes to Folder (live searchable tree + keyboard navigation + inline New Folder), and New Workspace.
// - Escape, Cmd+., or clicking outside dismisses cleanly and restores keyboard focus to the parent window.
import AppKit
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviMac
import FoleviScreens

// MARK: - Modal Presenter

private final class EonDialogPanel: NSPanel {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { false }
    override func cancelOperation(_ sender: Any?) {
        MainActor.assumeIsolated { EonDialogs.close() }
    }
}

private final class EonScrimView: NSView {
    var onClick: (@MainActor () -> Void)?
    override var isOpaque: Bool { false }
    override func mouseDown(with event: NSEvent) {
        onClick?()
    }
}

@MainActor
public enum EonDialogs {
    private(set) static var panel: NSPanel?
    private static var scrimView: EonScrimView?
    private static weak var parentWindow: NSWindow?
    private static weak var previousResponder: NSResponder?
    private static var keyMonitor: Any?
    private static var mouseMonitor: Any?

    public static var isShown: Bool { panel?.isVisible == true }

    public static func close(restoreFocus: Bool = true) {
        if let m = keyMonitor { NSEvent.removeMonitor(m); keyMonitor = nil }
        if let m = mouseMonitor { NSEvent.removeMonitor(m); mouseMonitor = nil }

        let oldScrim = scrimView
        scrimView = nil
        let oldPanel = panel
        panel = nil
        let parent = parentWindow
        let prev = previousResponder
        parentWindow = nil
        previousResponder = nil

        if let p = oldPanel {
            parent?.removeChildWindow(p)
            p.orderOut(nil)
            p.contentView = nil
            p.close()
        }
        oldScrim?.removeFromSuperview()

        if restoreFocus, let parent {
            parent.makeKeyAndOrderFront(nil)
            if let v = prev as? NSView, v.window === parent, !v.isHiddenOrHasHiddenAncestor {
                parent.makeFirstResponder(v)
            }
        }
    }

    /// Presents a Liquid Glass modal dialog centered over `parent`.
    static func present<Content: View>(
        in parent: NSWindow? = nil,
        width: CGFloat = 420,
        maxHeight: CGFloat = 520,
        @ViewBuilder content: (_ close: @escaping @MainActor () -> Void) -> Content
    ) {
        let targetParent = parent ?? WindowManager.shared.frontMain?.window ?? NSApp.keyWindow ?? NSApp.mainWindow
        guard let targetParent else { return }

        EonAccountMenu.shared.close()
        EonSyncPopover.shared.close()
        EonNotificationsPopover.shared.close()
        EonCommandPalette.shared.close(restoreFocus: false)
        close(restoreFocus: false)

        parentWindow = targetParent
        previousResponder = targetParent.firstResponder

        let dismiss: @MainActor () -> Void = { EonDialogs.close(restoreFocus: true) }
        let isDark = targetParent.effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua

        let wrapped = content(dismiss)
            .frame(width: width)
            .background {
                RoundedRectangle(cornerRadius: 18, style: .continuous)
                    .fill(isDark
                        ? Color(nsColor: .windowBackgroundColor).opacity(0.84)
                        : Color(nsColor: .windowBackgroundColor).opacity(0.90))
            }
            .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
            .macNativeChrome()
            .environment(\.nativeChrome, EonFonts.brandChrome)
            .font(EonFonts.body)
            .preferredColorScheme(isDark ? .dark : .light)

        let host = ClickThroughHostingView(rootView: AnyView(wrapped.macClickThrough()))
        host.safeAreaRegions = []
        host.sizingOptions = .intrinsicContentSize
        host.layoutSubtreeIfNeeded()

        let parentMaxH = max(240, targetParent.frame.height - 96)
        let allowedH = min(maxHeight, parentMaxH)
        let fitH = host.fittingSize.height
        let cardHeight = min(allowedH, max(160, ceil(fitH > 1 ? fitH : 260)))
        let cardSize = NSSize(width: width, height: cardHeight)
        host.sizingOptions = []
        host.frame = NSRect(origin: .zero, size: cardSize)

        let pf = targetParent.frame
        let cardX = (pf.midX - cardSize.width / 2).rounded()
        let cardY = (pf.midY - cardSize.height / 2 + 18).rounded()
        var cardFrame = NSRect(x: cardX, y: cardY, width: cardSize.width, height: cardSize.height)
        if let screen = (targetParent.screen ?? NSScreen.main)?.visibleFrame.insetBy(dx: 16, dy: 16) {
            cardFrame.origin.x = min(max(cardFrame.origin.x, screen.minX), max(screen.minX, screen.maxX - cardFrame.width))
            cardFrame.origin.y = min(max(cardFrame.origin.y, screen.minY), max(screen.minY, screen.maxY - cardFrame.height))
        }
        let outerFrame = EonGlassPanel.panelFrame(forCardFrame: cardFrame)

        let p = EonDialogPanel(
            contentRect: outerFrame,
            styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered,
            defer: false
        )
        // (A child of the window it belongs to, at that window's level: as a floating panel a dialog stayed over every
        // other app's windows after a switch away from Folevi.)
        p.isFloatingPanel = false
        p.hidesOnDeactivate = false
        p.level = .normal
        p.collectionBehavior = [.moveToActiveSpace, .transient, .ignoresCycle]
        p.isReleasedWhenClosed = false

        EonGlassPanel.install(
            content: host,
            in: p,
            cardSize: cardSize,
            cornerRadius: 18,
            appearance: targetParent.effectiveAppearance
        )

        // Subtle dimming scrim over the parent window so the centered modal reads with crisp hierarchy.
        if let parentContent = targetParent.contentView {
            let scrim = EonScrimView(frame: parentContent.bounds)
            scrim.autoresizingMask = [.width, .height]
            scrim.wantsLayer = true
            scrim.layer?.backgroundColor = NSColor.black.withAlphaComponent(isDark ? 0.34 : 0.14).cgColor
            scrim.alphaValue = EonMotion.reduceMotion ? 1 : 0
            scrim.onClick = { EonDialogs.close(restoreFocus: true) }
            parentContent.addSubview(scrim, positioned: .above, relativeTo: nil)
            scrimView = scrim
        }

        panel = p
        targetParent.addChildWindow(p, ordered: .above)

        keyMonitor = NSEvent.addLocalMonitorForEvents(matching: .keyDown) { [weak p] e in
            guard let p, p.isVisible, e.window === p else { return e }
            let cmd = e.modifierFlags.contains(.command)
            if e.keyCode == 53 || (cmd && e.charactersIgnoringModifiers == ".") {
                EonDialogs.close(restoreFocus: true)
                return nil
            }
            return e
        }
        mouseMonitor = NSEvent.addLocalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak p] e in
            guard let p, p.isVisible else { return e }
            if !EonGlassPanel.isEventInsideCard(e, panel: p) {
                EonDialogs.close(restoreFocus: true)
                return e.window === p ? nil : e
            }
            return e
        }

        if EonMotion.reduceMotion {
            p.alphaValue = 1
            p.setFrame(outerFrame, display: true)
            p.makeKeyAndOrderFront(nil)
        } else {
            p.alphaValue = 0
            p.setFrame(outerFrame.offsetBy(dx: 0, dy: -6), display: false)
            p.makeKeyAndOrderFront(nil)
            NSAnimationContext.runAnimationGroup { ctx in
                ctx.duration = 0.16
                ctx.timingFunction = CAMediaTimingFunction(name: .easeOut)
                p.animator().alphaValue = 1
                p.animator().setFrame(outerFrame, display: true)
                scrimView?.animator().alphaValue = 1
            }
        }
    }

    // MARK: - Core Folevi Dialogs

    public static func newFolder(_ model: FrameModel, parent: FolderNode? = nil, open: Bool = false, in window: NSWindow? = nil) {
        let title = parent.map { "New folder in “\($0.name)”" } ?? "New folder"
        let subtitle = parent != nil
            ? "Create a nested folder inside “\(parent!.name)”."
            : "Organize related notes and subfolders in one place."
        present(in: window, width: 424) { close in
            EonNewFolderDialogView(
                title: title,
                subtitle: subtitle,
                onCancel: close,
                onCreate: { name, colorId in
                    close()
                    model.perform {
                        let made = try await model.client.command(.folderCreate(name: name, parentId: parent?.id, color: colorId))
                        if open {
                            model.open(.folder(made.id))
                        }
                        model.toast("Created “\(name)”", tone: .success)
                    }
                }
            )
        }
    }

    public static func renameFolder(_ model: FrameModel, _ folder: FolderNode, in window: NSWindow? = nil) {
        present(in: window, width: 400) { close in
            EonTextPromptDialogView(
                title: "Rename folder",
                subtitle: "Choose a new name for “\(folder.name)”.",
                fieldLabel: "Folder name",
                placeholder: "Folder name",
                initialValue: folder.name,
                confirmTitle: "Save",
                onCancel: close,
                onSubmit: { name in
                    close()
                    model.perform {
                        _ = try await model.client.command(.folderRename(id: folder.id, name: name))
                        model.toast("Renamed to “\(name)”", tone: .success)
                    }
                }
            )
        }
    }

    public static func newWorkspace(_ model: FrameModel, in window: NSWindow? = nil) {
        present(in: window, width: 420) { close in
            EonTextPromptDialogView(
                title: "New workspace",
                subtitle: "Create a shared space with its own folders, notes, and team members.",
                fieldLabel: "Workspace name",
                placeholder: "e.g. Product, Design, Airly Studio",
                initialValue: "",
                confirmTitle: "Create workspace",
                onCancel: close,
                onSubmit: { name in
                    close()
                    model.perform {
                        _ = try await model.client.command(.workspaceCreate(name: name))
                        model.toast("Created \(name)", tone: .success)
                    }
                }
            )
        }
    }

    public static func folderColor(_ model: FrameModel, _ folder: FolderNode, in window: NSWindow? = nil) {
        present(in: window, width: 400) { close in
            EonFolderColorDialogView(
                folderName: folder.name,
                initialColorId: FolderColor.resolve(folder.color).id,
                onCancel: close,
                onPick: { colorId in
                    close()
                    model.perform {
                        _ = try await model.client.command(.folderSetColor(id: folder.id, color: colorId))
                    }
                }
            )
        }
    }

    public static func moveFolder(_ model: FrameModel, _ folder: FolderNode, in window: NSWindow? = nil) {
        present(in: window, width: 440, maxHeight: 490) { close in
            EonFolderPickerDialogView(
                title: "Move “\(folder.name)”",
                subtitle: "Choose a destination folder or move it to the top level.",
                folders: model.folders.value?.folders ?? [],
                currentFolderId: .some(folder.parentId),
                movingFolderId: folder.id,
                topLevelLabel: "Top level",
                onCancel: close,
                onPick: { targetId, targetName in
                    close()
                    model.perform {
                        _ = try await model.client.command(.folderMove(id: folder.id, parentId: targetId))
                        model.toast(targetId == nil ? "Moved to the top level" : "Moved to “\(targetName)”", tone: .success)
                    }
                },
                onCreateAndPick: nil
            )
        }
    }

    public static func moveNotes(_ model: FrameModel, ids: [String], title: String?, currentFolderId: String??, in window: NSWindow? = nil) {
        let what = ids.count == 1
            ? "“\((title ?? "").trimmingCharacters(in: .whitespaces).isEmpty ? "Untitled" : title!)”"
            : "\(ids.count) notes"
        present(in: window, width: 440, maxHeight: 490) { close in
            EonFolderPickerDialogView(
                title: "Move to folder",
                subtitle: "Choose where \(what) should live.",
                folders: model.folders.value?.folders ?? [],
                currentFolderId: currentFolderId,
                movingFolderId: nil,
                topLevelLabel: "No folder (Drafts)",
                onCancel: close,
                onPick: { targetId, targetName in
                    close()
                    model.perform {
                        _ = try await model.client.command(.noteMove(ids: ids, folderId: targetId))
                        model.toast("Moved to \(targetId == nil ? "Drafts" : "“\(targetName)”")", tone: .success)
                    }
                },
                onCreateAndPick: { name in
                    close()
                    model.perform {
                        let made = try await model.client.command(.folderCreate(name: name))
                        _ = try await model.client.command(.noteMove(ids: ids, folderId: made.id))
                        model.toast("Moved to “\(name)”", tone: .success)
                    }
                }
            )
        }
    }

    public static func confirmDeleteFolder(_ model: FrameModel, _ folder: FolderNode, in window: NSWindow? = nil) {
        present(in: window, width: 400) { close in
            EonConfirmDialogView(
                title: "Delete “\(folder.name)”?",
                message: "Notes in this folder move to Drafts, and subfolders move up one level. Nothing inside is lost.",
                confirmTitle: "Delete folder",
                destructive: true,
                onCancel: close,
                onConfirm: {
                    close()
                    model.perform {
                        _ = try await model.client.command(.folderDelete(id: folder.id))
                        model.toast("Folder deleted", tone: .success)
                    }
                }
            )
        }
    }

    public static func editTag(_ model: FrameModel, _ tag: TagRow, in window: NSWindow? = nil) {
        present(in: window, width: 400) { close in
            EonEditTagDialogView(
                tag: tag,
                onCancel: close,
                onSave: { name, color in
                    close()
                    model.perform {
                        _ = try await model.client.command(.tagUpdate(id: tag.id, name: name, color: color))
                        model.toast("Updated #\(name)", tone: .success)
                    }
                }
            )
        }
    }

    public static func confirmDeleteTag(_ model: FrameModel, _ tag: TagRow, in window: NSWindow? = nil) {
        present(in: window, width: 390) { close in
            EonConfirmDialogView(
                title: "Delete #\(tag.name)?",
                message: "This removes the tag from all notes that use it. Your notes stay intact.",
                confirmTitle: "Delete tag",
                destructive: true,
                onCancel: close,
                onConfirm: {
                    close()
                    model.perform {
                        _ = try await model.client.command(.tagDelete(id: tag.id))
                        model.toast("Deleted #\(tag.name)", tone: .success)
                    }
                }
            )
        }
    }

    public static func customizeSidebar(_ model: FrameModel, in window: NSWindow? = nil) {
        present(in: window, width: 440, maxHeight: 540) { close in
            EonCustomizeSidebarDialogView(model: model, onClose: close)
        }
    }
}

// MARK: - Shared Modal Building Blocks

private struct EonDialogHeader: View {
    let title: String
    let subtitle: String?
    let onClose: () -> Void

    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            VStack(alignment: .leading, spacing: 3) {
                Text(title)
                    .font(EonFonts.sans(size: 15, weight: 600))
                    .foregroundStyle(MacLook.Colors.label)
                    .lineLimit(1)
                    .truncationMode(.middle)
                if let subtitle, !subtitle.isEmpty {
                    Text(subtitle)
                        .font(EonFonts.sans(size: 12.5, weight: 400))
                        .foregroundStyle(MacLook.Colors.secondary)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            Button(action: onClose) {
                MacSymbol("xmark", size: 11, weight: .semibold)
                    .foregroundStyle(MacLook.Colors.secondary)
                    .frame(width: 26, height: 26)
                    .contentShape(Circle())
            }
            .buttonStyle(QuietHoverStyle(shape: AnyShape(Circle())))
            .foleviTooltip("Close (Esc)")
            .accessibilityLabel("Close")
        }
        .padding(.horizontal, 20)
        .padding(.top, 18)
        .padding(.bottom, 14)
    }
}

private struct EonDialogField: View {
    let placeholder: String
    @Binding var text: String
    var leadingIcon: String? = nil
    var focused: FocusState<Bool>.Binding
    let onSubmit: () -> Void
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        HStack(spacing: 8) {
            if let leadingIcon {
                MacSymbol(leadingIcon, size: 13, weight: .medium)
                    .foregroundStyle(MacLook.Colors.secondary)
            }
            TextField(placeholder, text: $text)
                .textFieldStyle(.plain)
                .font(EonFonts.sans(size: 13.5, weight: 400))
                .foregroundStyle(MacLook.Colors.label)
                .focused(focused)
                .onSubmit(onSubmit)
            if !text.isEmpty {
                Button { text = "" } label: {
                    MacSymbol("xmark.circle.fill", size: 13)
                        .foregroundStyle(MacLook.Colors.tertiary)
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 11)
        .frame(height: 36)
        .background(
            RoundedRectangle(cornerRadius: 9, style: .continuous)
                .fill(scheme == .dark ? Color.white.opacity(0.06) : Color.white.opacity(0.85))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 9, style: .continuous)
                .strokeBorder(
                    focused.wrappedValue ? MacLook.Colors.accent.opacity(0.65) : MacLook.Colors.separator.opacity(0.7),
                    lineWidth: focused.wrappedValue ? 1.25 : 0.75
                )
        )
    }
}

private struct EonDialogFooter: View {
    let cancelTitle: String
    let confirmTitle: String?
    let confirmEnabled: Bool
    let onCancel: () -> Void
    let onConfirm: (() -> Void)?

    var body: some View {
        VStack(spacing: 0) {
            Rectangle()
                .fill(MacLook.Colors.separator.opacity(0.5))
                .frame(height: 0.5)
            HStack(spacing: 8) {
                Spacer(minLength: 0)
                Button(action: onCancel) {
                    Text(cancelTitle)
                        .font(EonFonts.bodyMedium)
                        .foregroundStyle(MacLook.Colors.label)
                        .padding(.horizontal, 14)
                        .frame(height: 30)
                        .background(Capsule().fill(MacLook.Colors.hover.opacity(0.9)))
                        .overlay(Capsule().strokeBorder(MacLook.Colors.separator.opacity(0.45), lineWidth: 0.5))
                }
                .buttonStyle(.plain)
                .keyboardShortcut(.cancelAction)

                if let confirmTitle, let onConfirm {
                    Button(action: onConfirm) {
                        Text(confirmTitle)
                            .font(EonFonts.headline)
                            .foregroundStyle(confirmEnabled ? MacLook.Colors.onAccent : MacLook.Colors.secondary)
                            .padding(.horizontal, 16)
                            .frame(height: 30)
                            .background(Capsule().fill(confirmEnabled ? MacLook.Colors.accent : MacLook.Colors.hover))
                    }
                    .buttonStyle(.plain)
                    .disabled(!confirmEnabled)
                    .keyboardShortcut(.defaultAction)
                }
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
        }
    }
}

// MARK: - New Folder Dialog (Name + Folder Color)

private struct EonNewFolderDialogView: View {
    let title: String
    let subtitle: String
    let onCancel: () -> Void
    let onCreate: (String, String) -> Void

    @State private var name = ""
    @State private var colorId = FolderColor.defaultId
    @FocusState private var focused: Bool

    private var trimmed: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }
    private static let featuredColorIds = ["red", "orange", "amber", "green", "teal", "sky", "blue", "indigo", "purple", "slate"]
    private var featuredColors: [FolderColor] {
        Self.featuredColorIds.map { FolderColor.resolve($0) }
    }
    private let swatchColumns = Array(repeating: GridItem(.flexible(), spacing: 6), count: 10)

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            EonDialogHeader(title: title, subtitle: subtitle, onClose: onCancel)

            VStack(alignment: .leading, spacing: 14) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Name")
                        .font(EonFonts.smallStrong)
                        .foregroundStyle(MacLook.Colors.secondary)
                    EonDialogField(placeholder: "Folder name", text: $name, focused: $focused) {
                        submit()
                    }
                }

                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 6) {
                        Text("Color")
                            .font(EonFonts.smallStrong)
                            .foregroundStyle(MacLook.Colors.secondary)
                        Spacer()
                        HStack(spacing: 5) {
                            FolderGlyph(colorId: colorId, size: 13)
                            Text(FolderColor.resolve(colorId).name)
                                .font(EonFonts.small)
                                .foregroundStyle(MacLook.Colors.secondary)
                        }
                    }

                    LazyVGrid(columns: swatchColumns, spacing: 6) {
                        ForEach(featuredColors) { swatch in
                            let selected = swatch.id == colorId
                            Button {
                                colorId = swatch.id
                            } label: {
                                ZStack {
                                    Circle()
                                        .fill(swatch.color.color)
                                        .frame(width: 24, height: 24)
                                    if selected {
                                        MacSymbol("checkmark", size: 10, weight: .bold)
                                            .foregroundStyle(.white)
                                    }
                                }
                                .padding(2.5)
                                .overlay(
                                    Circle()
                                        .strokeBorder(selected ? MacLook.Colors.accent : .clear, lineWidth: 1.5)
                                )
                            }
                            .buttonStyle(.plain)
                            .foleviTooltip(swatch.name)
                            .accessibilityLabel(swatch.name)
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 18)

            EonDialogFooter(
                cancelTitle: "Cancel",
                confirmTitle: "Create folder",
                confirmEnabled: !trimmed.isEmpty,
                onCancel: onCancel,
                onConfirm: submit
            )
        }
        .task {
            try? await Task.sleep(for: .milliseconds(30))
            focused = true
        }
    }

    private func submit() {
        guard !trimmed.isEmpty else { return }
        onCreate(trimmed, colorId)
    }
}

// MARK: - Text Prompt Dialog (Rename Folder / New Workspace)

private struct EonTextPromptDialogView: View {
    let title: String
    let subtitle: String?
    let fieldLabel: String
    let placeholder: String
    let confirmTitle: String
    let onCancel: () -> Void
    let onSubmit: (String) -> Void

    @State private var value: String
    @FocusState private var focused: Bool

    init(
        title: String,
        subtitle: String?,
        fieldLabel: String,
        placeholder: String,
        initialValue: String,
        confirmTitle: String,
        onCancel: @escaping () -> Void,
        onSubmit: @escaping (String) -> Void
    ) {
        self.title = title
        self.subtitle = subtitle
        self.fieldLabel = fieldLabel
        self.placeholder = placeholder
        self.confirmTitle = confirmTitle
        self.onCancel = onCancel
        self.onSubmit = onSubmit
        self._value = State(initialValue: initialValue)
    }

    private var trimmed: String { value.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            EonDialogHeader(title: title, subtitle: subtitle, onClose: onCancel)

            VStack(alignment: .leading, spacing: 6) {
                Text(fieldLabel)
                    .font(EonFonts.smallStrong)
                    .foregroundStyle(MacLook.Colors.secondary)
                EonDialogField(placeholder: placeholder, text: $value, focused: $focused) {
                    if !trimmed.isEmpty { onSubmit(trimmed) }
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 18)

            EonDialogFooter(
                cancelTitle: "Cancel",
                confirmTitle: confirmTitle,
                confirmEnabled: !trimmed.isEmpty,
                onCancel: onCancel,
                onConfirm: { if !trimmed.isEmpty { onSubmit(trimmed) } }
            )
        }
        .task {
            try? await Task.sleep(for: .milliseconds(30))
            focused = true
        }
    }
}

// MARK: - Folder Color Dialog (Full 25-Color Palette)

private struct EonFolderColorDialogView: View {
    let folderName: String
    @State var selectedColorId: String
    let onCancel: () -> Void
    let onPick: (String) -> Void

    init(folderName: String, initialColorId: String, onCancel: @escaping () -> Void, onPick: @escaping (String) -> Void) {
        self.folderName = folderName
        self._selectedColorId = State(initialValue: initialColorId)
        self.onCancel = onCancel
        self.onPick = onPick
    }

    private let columns = Array(repeating: GridItem(.flexible(), spacing: 10), count: 5)

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            EonDialogHeader(
                title: "Folder color",
                subtitle: "Choose a cover color for “\(folderName)”.",
                onClose: onCancel
            )

            VStack(alignment: .leading, spacing: 14) {
                HStack(spacing: 10) {
                    FolderGlyph(colorId: selectedColorId, size: 18)
                    Text(folderName)
                        .font(EonFonts.headline)
                        .foregroundStyle(MacLook.Colors.label)
                        .lineLimit(1)
                    Spacer()
                    Text(FolderColor.resolve(selectedColorId).name)
                        .font(EonFonts.smallMedium)
                        .foregroundStyle(MacLook.Colors.secondary)
                }
                .padding(.horizontal, 12)
                .padding(.vertical, 9)
                .background(RoundedRectangle(cornerRadius: 10, style: .continuous).fill(MacLook.Colors.hover.opacity(0.65)))

                LazyVGrid(columns: columns, spacing: 10) {
                    ForEach(FoleviTokens.folderColors) { swatch in
                        let active = swatch.id == selectedColorId
                        Button {
                            selectedColorId = swatch.id
                        } label: {
                            VStack(spacing: 4) {
                                ZStack {
                                    Circle()
                                        .fill(swatch.color.color)
                                        .frame(width: 28, height: 28)
                                    if active {
                                        MacSymbol("checkmark", size: 11, weight: .bold)
                                            .foregroundStyle(.white)
                                    }
                                }
                                .padding(3)
                                .overlay(
                                    Circle()
                                        .strokeBorder(active ? MacLook.Colors.accent : .clear, lineWidth: 1.5)
                                )
                                Text(swatch.name)
                                    .font(EonFonts.sans(size: 10.5, weight: active ? 600 : 400))
                                    .foregroundStyle(active ? MacLook.Colors.label : MacLook.Colors.secondary)
                                    .lineLimit(1)
                            }
                            .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 18)

            EonDialogFooter(
                cancelTitle: "Cancel",
                confirmTitle: "Apply color",
                confirmEnabled: true,
                onCancel: onCancel,
                onConfirm: { onPick(selectedColorId) }
            )
        }
    }
}

// MARK: - Searchable Folder Picker Dialog (Move Folder / Move Notes)

private struct EonFolderPickerDialogView: View {
    struct Row: Identifiable {
        let id: String
        let folderId: String?
        let name: String
        let color: String?
        let path: String?
        let depth: Int
        let disabled: Bool
        let isCurrent: Bool
        let isCreateNew: Bool
    }

    let title: String
    let subtitle: String
    let currentFolderId: String??
    let movingFolderId: String?
    let topLevelLabel: String
    let onCancel: () -> Void
    let onPick: (String?, String) -> Void
    let onCreateAndPick: ((String) -> Void)?

    private let precomputedRows: [Row]
    private let existingNamesLower: Set<String>

    @State private var query = ""
    @State private var activeIndex = 0
    @FocusState private var focused: Bool

    init(
        title: String,
        subtitle: String,
        folders: [FolderNode],
        currentFolderId: String??,
        movingFolderId: String?,
        topLevelLabel: String,
        onCancel: @escaping () -> Void,
        onPick: @escaping (String?, String) -> Void,
        onCreateAndPick: ((String) -> Void)?
    ) {
        self.title = title
        self.subtitle = subtitle
        self.currentFolderId = currentFolderId
        self.movingFolderId = movingFolderId
        self.topLevelLabel = topLevelLabel
        self.onCancel = onCancel
        self.onPick = onPick
        self.onCreateAndPick = onCreateAndPick
        self.existingNamesLower = Set(folders.map { $0.name.lowercased() })

        let byId = Dictionary(folders.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        let byParent = Dictionary(grouping: folders, by: \.parentId)

        var pathMemo: [String: String?] = [:]
        func ancestorPath(of f: FolderNode) -> String? {
            if let cached = pathMemo[f.id] { return cached }
            var names: [String] = []
            var seen = Set<String>([f.id])
            var p = f.parentId
            while let id = p, let parent = byId[id], seen.insert(id).inserted {
                names.append(parent.name)
                p = parent.parentId
            }
            let result: String? = names.isEmpty ? nil : names.reversed().joined(separator: " / ")
            pathMemo[f.id] = result
            return result
        }

        func isDescendant(_ f: FolderNode, of movingId: String) -> Bool {
            var seen = Set<String>()
            var p: String? = f.id
            while let id = p, seen.insert(id).inserted {
                if id == movingId { return true }
                p = byId[id]?.parentId
            }
            return false
        }

        var heightMemo: [String: Int] = [:]
        func subtreeHeight(_ id: String) -> Int {
            if let cached = heightMemo[id] { return cached }
            heightMemo[id] = 0
            let children = byParent[id] ?? []
            let h = children.isEmpty ? 0 : 1 + (children.map { subtreeHeight($0.id) }.max() ?? 0)
            heightMemo[id] = h
            return h
        }
        let movingSubtreeDepth = movingFolderId.map { subtreeHeight($0) } ?? 0

        let topIsCurrent = currentFolderId.map { $0 == nil } ?? false
        var all: [Row] = [
            Row(
                id: "__top__",
                folderId: nil,
                name: topLevelLabel,
                color: nil,
                path: nil,
                depth: 0,
                disabled: topIsCurrent,
                isCurrent: topIsCurrent,
                isCreateNew: false
            )
        ]

        var visited = Set<String>()
        func walk(_ parent: String?, _ depth: Int) {
            for f in byParent[parent] ?? [] {
                guard visited.insert(f.id).inserted else { continue }
                let cur = currentFolderId.map { $0 == f.id } ?? false
                let descBlocked = movingFolderId.map { isDescendant(f, of: $0) } ?? false
                let depthBlocked = movingFolderId != nil && (depth + 1 + movingSubtreeDepth >= FolderRules.maxDepth)
                let blocked = descBlocked || depthBlocked
                all.append(Row(
                    id: f.id,
                    folderId: f.id,
                    name: f.name,
                    color: f.color,
                    path: ancestorPath(of: f),
                    depth: depth,
                    disabled: cur || blocked,
                    isCurrent: cur,
                    isCreateNew: false
                ))
                walk(f.id, depth + 1)
            }
        }
        walk(nil, 0)
        self.precomputedRows = all
    }

    private var rows: [Row] {
        let needle = query.trimmingCharacters(in: .whitespacesAndNewlines)
        let lower = needle.lowercased()
        var shown = lower.isEmpty
            ? precomputedRows
            : precomputedRows.filter { $0.name.lowercased().contains(lower) || ($0.path?.lowercased().contains(lower) ?? false) }

        if onCreateAndPick != nil, !needle.isEmpty, !existingNamesLower.contains(lower) {
            shown.append(Row(
                id: "__new__",
                folderId: nil,
                name: "Create folder “\(needle)”",
                color: nil,
                path: nil,
                depth: 0,
                disabled: false,
                isCurrent: false,
                isCreateNew: true
            ))
        }
        return shown
    }

    var body: some View {
        let list = rows
        VStack(alignment: .leading, spacing: 0) {
            EonDialogHeader(title: title, subtitle: subtitle, onClose: onCancel)

            EonDialogField(placeholder: "Search folders…", text: $query, leadingIcon: "magnifyingglass", focused: $focused) {
                if list.indices.contains(activeIndex) {
                    select(list[activeIndex])
                }
            }
            .onKeyPress(.downArrow) {
                move(1, in: list)
                return .handled
            }
            .onKeyPress(.upArrow) {
                move(-1, in: list)
                return .handled
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 10)

            Rectangle()
                .fill(MacLook.Colors.separator.opacity(0.45))
                .frame(height: 0.5)

            ScrollViewReader { proxy in
                ScrollView(.vertical) {
                    LazyVStack(alignment: .leading, spacing: 2) {
                        if list.isEmpty {
                            Text("No folders match “\(query)”")
                                .font(EonFonts.body)
                                .foregroundStyle(MacLook.Colors.secondary)
                                .padding(.horizontal, 12)
                                .padding(.vertical, 20)
                        } else {
                            ForEach(Array(list.enumerated()), id: \.element.id) { idx, row in
                                rowButton(row, highlighted: idx == activeIndex)
                                    .id(row.id)
                                    .onHover { inside in
                                        if inside && !row.disabled { activeIndex = idx }
                                    }
                            }
                        }
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                }
                .frame(height: min(296, max(120, CGFloat(max(list.count, 1)) * 36 + 16)))
                .scrollIndicators(.automatic)
                .eonSoftTopScrollEdge()
                .onChange(of: activeIndex) { _, next in
                    if list.indices.contains(next) {
                        proxy.scrollTo(list[next].id, anchor: .center)
                    }
                }
            }

            Rectangle()
                .fill(MacLook.Colors.separator.opacity(0.45))
                .frame(height: 0.5)

            HStack(spacing: 12) {
                HStack(spacing: 5) {
                    Text("↑↓")
                        .font(EonFonts.sans(size: 10.5, weight: 600))
                        .padding(.horizontal, 5)
                        .padding(.vertical, 2)
                        .background(RoundedRectangle(cornerRadius: 4, style: .continuous).fill(MacLook.Colors.hover))
                    Text("Navigate")
                    Text("↵")
                        .font(EonFonts.sans(size: 10.5, weight: 600))
                        .padding(.horizontal, 5)
                        .padding(.vertical, 2)
                        .background(RoundedRectangle(cornerRadius: 4, style: .continuous).fill(MacLook.Colors.hover))
                    Text("Move")
                }
                .font(EonFonts.small)
                .foregroundStyle(MacLook.Colors.secondary)

                Spacer(minLength: 0)

                Button(action: onCancel) {
                    Text("Cancel")
                        .font(EonFonts.bodyMedium)
                        .foregroundStyle(MacLook.Colors.label)
                        .padding(.horizontal, 14)
                        .frame(height: 28)
                        .background(Capsule().fill(MacLook.Colors.hover.opacity(0.9)))
                        .overlay(Capsule().strokeBorder(MacLook.Colors.separator.opacity(0.45), lineWidth: 0.5))
                }
                .buttonStyle(.plain)
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 10)
        }
        .onChange(of: query) { _, _ in
            activeIndex = rows.firstIndex(where: { !$0.disabled }) ?? 0
        }
        .task {
            activeIndex = rows.firstIndex(where: { !$0.disabled }) ?? 0
            try? await Task.sleep(for: .milliseconds(30))
            focused = true
        }
    }

    private func rowButton(_ row: Row, highlighted: Bool) -> some View {
        let indent = query.trimmingCharacters(in: .whitespaces).isEmpty ? CGFloat(row.depth) * 16 : 0
        return Button {
            select(row)
        } label: {
            HStack(spacing: 9) {
                if row.isCreateNew {
                    MacSymbol("folder.badge.plus", size: 14, weight: .medium)
                        .foregroundStyle(MacLook.Colors.accent)
                        .frame(width: 18)
                } else if row.folderId == nil {
                    WebIconView(.inbox, size: 14)
                        .foregroundStyle(MacLook.Colors.secondary)
                        .frame(width: 18)
                } else {
                    FolderGlyph(colorId: row.color, size: 15)
                        .frame(width: 18)
                }

                VStack(alignment: .leading, spacing: 1) {
                    Text(row.name)
                        .font(highlighted ? EonFonts.bodyMedium : EonFonts.body)
                        .foregroundStyle(row.disabled ? MacLook.Colors.tertiary : MacLook.Colors.label)
                        .lineLimit(1)
                        .truncationMode(.tail)
                    if let path = row.path, !query.trimmingCharacters(in: .whitespaces).isEmpty {
                        Text(path)
                            .font(EonFonts.small)
                            .foregroundStyle(MacLook.Colors.secondary)
                            .lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                if row.isCurrent {
                    Text("Current")
                        .font(EonFonts.sans(size: 10.5, weight: 500))
                        .foregroundStyle(MacLook.Colors.secondary)
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background(Capsule().fill(MacLook.Colors.hover))
                } else if highlighted && !row.disabled {
                    MacSymbol("return", size: 10, weight: .semibold)
                        .foregroundStyle(MacLook.Colors.secondary)
                }
            }
            .padding(.leading, 10 + indent)
            .padding(.trailing, 10)
            .frame(height: 34)
            .background(
                RoundedRectangle(cornerRadius: 8, style: .continuous)
                    .fill(highlighted && !row.disabled ? MacLook.Colors.selection : .clear)
            )
            .contentShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(row.disabled)
    }

    private func move(_ delta: Int, in list: [Row]) {
        guard !list.isEmpty else { return }
        var idx = activeIndex
        for _ in 0..<list.count {
            idx = (idx + delta + list.count) % list.count
            if !list[idx].disabled {
                activeIndex = idx
                return
            }
        }
    }

    private func select(_ row: Row) {
        guard !row.disabled else { return }
        if row.isCreateNew {
            let clean = query.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !clean.isEmpty else { return }
            onCreateAndPick?(clean)
            return
        }
        onPick(row.folderId, row.name)
    }
}

// MARK: - Tag Color Palette (Matches Folevi Web & FoleviMac)

public enum EonTagColors {
    public struct Choice: Identifiable, Sendable {
        public let id: String
        public let name: String
        public let color: Color
    }

    public static let all: [Choice] = [
        Choice(id: "accent", name: "Blue", color: Color(red: 0.25, green: 0.45, blue: 0.78)),
        Choice(id: "moss", name: "Moss", color: Color(red: 0.28, green: 0.56, blue: 0.36)),
        Choice(id: "marigold", name: "Marigold", color: Color(red: 0.78, green: 0.55, blue: 0.16)),
        Choice(id: "plum", name: "Plum", color: Color(red: 0.56, green: 0.34, blue: 0.66)),
        Choice(id: "coral", name: "Coral", color: Color(red: 0.80, green: 0.36, blue: 0.30)),
        Choice(id: "muted", name: "Gray", color: MacLook.Colors.secondary),
    ]

    public static func color(for raw: String?) -> Color {
        guard let raw else { return MacLook.Colors.secondary }
        switch raw.lowercased() {
        case "accent", "blue", "sky", "indigo": return all[0].color
        case "moss", "green", "emerald", "teal": return all[1].color
        case "marigold", "amber", "yellow", "orange": return all[2].color
        case "plum", "purple", "violet", "pink": return all[3].color
        case "coral", "red", "rose": return all[4].color
        default: return MacLook.Colors.secondary
        }
    }
}

// MARK: - Confirmation Dialog (Destructive / Safe Actions)

private struct EonConfirmDialogView: View {
    let title: String
    let message: String
    let confirmTitle: String
    let destructive: Bool
    let onCancel: () -> Void
    let onConfirm: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            EonDialogHeader(title: title, subtitle: message, onClose: onCancel)

            VStack(spacing: 0) {
                Rectangle()
                    .fill(MacLook.Colors.separator.opacity(0.5))
                    .frame(height: 0.5)
                HStack(spacing: 8) {
                    Spacer(minLength: 0)
                    Button(action: onCancel) {
                        Text("Cancel")
                            .font(EonFonts.bodyMedium)
                            .foregroundStyle(MacLook.Colors.label)
                            .padding(.horizontal, 14)
                            .frame(height: 30)
                            .background(Capsule().fill(MacLook.Colors.hover.opacity(0.9)))
                            .overlay(Capsule().strokeBorder(MacLook.Colors.separator.opacity(0.45), lineWidth: 0.5))
                    }
                    .buttonStyle(.plain)
                    .keyboardShortcut(.cancelAction)

                    Button(action: onConfirm) {
                        Text(confirmTitle)
                            .font(EonFonts.headline)
                            .foregroundStyle(.white)
                            .padding(.horizontal, 16)
                            .frame(height: 30)
                            .background(Capsule().fill(destructive ? MacLook.Colors.red : MacLook.Colors.accent))
                    }
                    .buttonStyle(.plain)
                }
                .padding(.horizontal, 20)
                .padding(.vertical, 12)
            }
        }
    }
}

// MARK: - Edit Tag Dialog

private struct EonEditTagDialogView: View {
    let tag: TagRow
    let onCancel: () -> Void
    let onSave: (String, String) -> Void

    @State private var name: String
    @State private var colorId: String
    @FocusState private var focused: Bool

    init(tag: TagRow, onCancel: @escaping () -> Void, onSave: @escaping (String, String) -> Void) {
        self.tag = tag
        self.onCancel = onCancel
        self.onSave = onSave
        self._name = State(initialValue: tag.name)
        self._colorId = State(initialValue: tag.color.isEmpty ? "accent" : tag.color)
    }

    private var trimmed: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            EonDialogHeader(title: "Edit tag", subtitle: "Update the tag name and color across your notes.", onClose: onCancel)

            VStack(alignment: .leading, spacing: 14) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("Name")
                        .font(EonFonts.smallStrong)
                        .foregroundStyle(MacLook.Colors.secondary)
                    EonDialogField(placeholder: "Tag name", text: $name, leadingIcon: "number", focused: $focused) {
                        if !trimmed.isEmpty { onSave(trimmed, colorId) }
                    }
                }

                VStack(alignment: .leading, spacing: 8) {
                    Text("Color")
                        .font(EonFonts.smallStrong)
                        .foregroundStyle(MacLook.Colors.secondary)
                    HStack(spacing: 12) {
                        ForEach(EonTagColors.all) { choice in
                            let selected = choice.id == colorId
                            Button {
                                colorId = choice.id
                            } label: {
                                ZStack {
                                    Circle()
                                        .fill(choice.color)
                                        .frame(width: 24, height: 24)
                                    if selected {
                                        MacSymbol("checkmark", size: 10, weight: .bold)
                                            .foregroundStyle(.white)
                                    }
                                }
                                .padding(2.5)
                                .overlay(
                                    Circle()
                                        .strokeBorder(selected ? MacLook.Colors.accent : .clear, lineWidth: 1.5)
                                )
                            }
                            .buttonStyle(.plain)
                            .foleviTooltip(choice.name)
                            .accessibilityLabel(choice.name)
                        }
                        Spacer(minLength: 0)
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 18)

            EonDialogFooter(
                cancelTitle: "Cancel",
                confirmTitle: "Save",
                confirmEnabled: !trimmed.isEmpty,
                onCancel: onCancel,
                onConfirm: { if !trimmed.isEmpty { onSave(trimmed, colorId) } }
            )
        }
        .task {
            try? await Task.sleep(for: .milliseconds(30))
            focused = true
        }
    }
}

// MARK: - Customize Sidebar Dialog

private struct EonCustomizeSidebarDialogView: View {
    @Bindable var model: FrameModel
    let onClose: () -> Void

    private var shownIds: [SidebarItemID] {
        let caps = model.session.value?.capabilities
        return model.sidebarLayout.slots.map(\.id).filter { id in
            switch id {
            case .ai: return caps?.ai ?? false
            case .dna: return caps?.graph ?? false
            case .shared: return caps?.sharing ?? false
            case .changes: return caps?.changes ?? false
            default: return true
            }
        }
    }

    var body: some View {
        let shown = Set(shownIds)
        let slots = model.sidebarLayout.slots.filter { shown.contains($0.id) }
        VStack(alignment: .leading, spacing: 0) {
            EonDialogHeader(
                title: "Customize sidebar",
                subtitle: "Choose which items appear directly on the sidebar or stay tucked under More.",
                onClose: onClose
            )

            Rectangle()
                .fill(MacLook.Colors.separator.opacity(0.45))
                .frame(height: 0.5)

            ScrollView(.vertical) {
                VStack(alignment: .leading, spacing: 2) {
                    ForEach(Array(slots.enumerated()), id: \.element.id) { idx, slot in
                        HStack(spacing: 10) {
                            MacSymbol(slot.id.symbol, size: 14)
                                .foregroundStyle(MacLook.Colors.secondary)
                                .frame(width: 18)
                            Text(slot.id.title)
                                .font(EonFonts.body)
                                .foregroundStyle(MacLook.Colors.label)
                                .lineLimit(1)
                            Spacer(minLength: 4)

                            if slot.id.locked {
                                Text("Always shown")
                                    .font(EonFonts.small)
                                    .foregroundStyle(MacLook.Colors.tertiary)
                            } else {
                                Button {
                                    model.sidebarLayout.save(SidebarLayout.move(model.sidebarLayout.slots, slot.id, more: !slot.more))
                                } label: {
                                    Text(slot.more ? "Under More" : "Sidebar")
                                        .font(EonFonts.smallMedium)
                                        .foregroundStyle(slot.more ? MacLook.Colors.secondary : MacLook.Colors.label)
                                        .padding(.horizontal, 8)
                                        .frame(height: 22)
                                        .background(Capsule().fill(slot.more ? MacLook.Colors.hover.opacity(0.6) : MacLook.Colors.selection))
                                }
                                .buttonStyle(.plain)
                            }

                            HStack(spacing: 2) {
                                Button {
                                    model.sidebarLayout.save(SidebarLayout.step(model.sidebarLayout.slots, slot.id, by: -1, shown: shownIds))
                                } label: {
                                    MacSymbol("chevron.up", size: 10, weight: .semibold)
                                        .foregroundStyle(idx == 0 ? MacLook.Colors.tertiary.opacity(0.4) : MacLook.Colors.secondary)
                                        .frame(width: 22, height: 22)
                                }
                                .buttonStyle(.plain)
                                .disabled(idx == 0)

                                Button {
                                    model.sidebarLayout.save(SidebarLayout.step(model.sidebarLayout.slots, slot.id, by: 1, shown: shownIds))
                                } label: {
                                    MacSymbol("chevron.down", size: 10, weight: .semibold)
                                        .foregroundStyle(idx == slots.count - 1 ? MacLook.Colors.tertiary.opacity(0.4) : MacLook.Colors.secondary)
                                        .frame(width: 22, height: 22)
                                }
                                .buttonStyle(.plain)
                                .disabled(idx == slots.count - 1)
                            }
                        }
                        .padding(.horizontal, 10)
                        .frame(height: 34)
                        .background(RoundedRectangle(cornerRadius: 8, style: .continuous).fill(MacLook.Colors.panel.opacity(0.5)))
                    }
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 10)
            }
            .frame(height: min(340, CGFloat(max(slots.count, 1)) * 36 + 20))
            .scrollIndicators(.automatic)
            .eonSoftTopScrollEdge()

            Rectangle()
                .fill(MacLook.Colors.separator.opacity(0.45))
                .frame(height: 0.5)

            HStack(spacing: 8) {
                Button {
                    model.sidebarLayout.save(nil)
                } label: {
                    Text("Reset to default")
                        .font(EonFonts.smallMedium)
                        .foregroundStyle(MacLook.Colors.secondary)
                }
                .buttonStyle(.plain)

                Spacer(minLength: 0)

                Button(action: onClose) {
                    Text("Done")
                        .font(EonFonts.headline)
                        .foregroundStyle(MacLook.Colors.onAccent)
                        .padding(.horizontal, 16)
                        .frame(height: 30)
                        .background(Capsule().fill(MacLook.Colors.accent))
                }
                .buttonStyle(.plain)
                .keyboardShortcut(.defaultAction)
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
        }
    }
}
