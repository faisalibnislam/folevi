// Fixes native sheet and popover presentation for Folevi on macOS 26 without modifying read-only FoleviMac:
// - Clears the 28-38 pt titlebar safe-area inset on fullSizeContentView sheets (which pushed headers down and
//   clipped footer buttons off the bottom of dialogs like New Folder, Customize Sidebar, Move, and Command Palette).
// - Switches sheet hosting views from locked [.minSize, .maxSize] to [.intrinsicContentSize] with parent-clamped
//   contentMaxSize so dynamic sheets (⌘K results, Move folder tree, Share, Task edit) grow and shrink smoothly.
// - Keeps sheet and popover NSAppearance synchronized with the parent window's Light / Dark / System setting.
// - Eagerly attaches FrameSheets and AppContextMenu to each main window so dialogs always present on the right window.
import AppKit
import SwiftUI
import FoleviMac

/// Pure sizing math for clamped modal sheets (covered by FoleviTests).
public enum EonModalLayout {
    public static func clampedSheetSize(fitting: CGSize, parent: CGSize) -> CGSize {
        let maxW = max(320, parent.width - 48)
        let maxH = max(220, parent.height - 88)
        let w = min(maxW, max(280, ceil(fitting.width)))
        let h = min(maxH, max(120, ceil(fitting.height)))
        return CGSize(width: w, height: h)
    }

    public static func maxSheetSize(parent: CGSize) -> CGSize {
        CGSize(width: max(320, parent.width - 48), height: max(220, parent.height - 88))
    }
}

@MainActor
enum EonModalFixer {
    private static var installed = false

    static func install() {
        guard !installed else { return }
        installed = true
        let nc = NotificationCenter.default
        nc.addObserver(forName: NSWindow.willBeginSheetNotification, object: nil, queue: .main) { note in
            MainActor.assumeIsolated {
                guard let parent = note.object as? NSWindow else { return }
                let sheet = (note.userInfo?["NSWindowSheet"] as? NSWindow)
                    ?? parent.attachedSheet
                    ?? NSApp.windows.first(where: { $0.sheetParent === parent })
                var needsAsync = sheet == nil
                if let sheet {
                    needsAsync = !configure(sheet: sheet, parent: parent)
                }
                if needsAsync {
                    DispatchQueue.main.async { [weak parent, weak sheet] in
                        guard let parent else { return }
                        guard let resolved = sheet ?? parent.attachedSheet else { return }
                        _ = configure(sheet: resolved, parent: parent)
                    }
                }
            }
        }
        nc.addObserver(forName: NSPopover.willShowNotification, object: nil, queue: .main) { note in
            MainActor.assumeIsolated {
                guard let popover = note.object as? NSPopover else { return }
                configure(popover: popover)
            }
        }
    }

    static func attachFrame(_ model: FrameModel, window: NSWindow) {
        FrameSheets.attach(model, window: window)
    }

    static func syncAttachedSheets(of parent: NSWindow) {
        if parent.sheets.isEmpty {
            if let sheet = parent.attachedSheet {
                _ = configure(sheet: sheet, parent: parent)
            }
        } else {
            for sheet in parent.sheets {
                _ = configure(sheet: sheet, parent: parent)
            }
        }
    }

    @discardableResult
    private static func configure(sheet: NSWindow, parent: NSWindow) -> Bool {
        let targetAppearance = parent.appearance ?? parent.effectiveAppearance
        if sheet.appearance?.name != targetAppearance.name {
            sheet.appearance = targetAppearance
        }
        sheet.titleVisibility = .hidden
        sheet.titlebarAppearsTransparent = true
        sheet.standardWindowButton(.closeButton)?.isHidden = true
        sheet.standardWindowButton(.miniaturizeButton)?.isHidden = true
        sheet.standardWindowButton(.zoomButton)?.isHidden = true

        guard let host = sheet.contentView as? NSHostingView<AnyView> else { return true }
        // Clear the phantom 28 pt fullSizeContentView titlebar safe area WITHOUT mutating host.rootView
        // or stripping .minSize/.maxSize from sizingOptions (mutating rootView or removing .minSize inside
        // willBeginSheetNotification collapsed ScrollView-backed sheets like FolderPicker and sliced off
        // their headers and footers). EonFonts.install() already supplies Instrument Sans globally.
        if host.safeAreaRegions != [] {
            host.safeAreaRegions = []
        }
        if host.sizingOptions != [.minSize, .maxSize] {
            host.sizingOptions = [.minSize, .maxSize]
        }
        host.needsLayout = true
        host.layoutSubtreeIfNeeded()

        let fit = host.fittingSize
        let maxSize = EonModalLayout.maxSheetSize(parent: parent.frame.size)
        let clamped = EonModalLayout.clampedSheetSize(fitting: fit, parent: parent.frame.size)
        sheet.contentMaxSize = maxSize
        sheet.contentMinSize = NSSize(width: min(clamped.width, maxSize.width), height: min(140, clamped.height))
        let current = sheet.contentRect(forFrameRect: sheet.frame).size
        let resolved = fit.width > 10 && fit.height > 10
        if resolved, (abs(current.width - clamped.width) > 1 || abs(current.height - clamped.height) > 1) {
            sheet.setContentSize(clamped)
        }
        return resolved
    }

    private static func configure(popover: NSPopover) {
        let anchorWindow = popover.contentViewController?.view.window?.parent
            ?? WindowManager.shared.frontMain?.window
            ?? NSApp.keyWindow
            ?? NSApp.mainWindow
        if let targetAppearance = anchorWindow?.appearance ?? anchorWindow?.effectiveAppearance,
           popover.appearance?.name != targetAppearance.name {
            popover.appearance = targetAppearance
        }
        if let host = popover.contentViewController?.view as? NSHostingView<AnyView> {
            if host.safeAreaRegions != [] {
                host.safeAreaRegions = []
            }
            host.layoutSubtreeIfNeeded()
            let fit = host.fittingSize
            if fit.width > 10, fit.height > 10, (popover.contentSize.width < 10 || popover.contentSize.height < 10) {
                popover.contentSize = fit
            }
        }
    }
}
