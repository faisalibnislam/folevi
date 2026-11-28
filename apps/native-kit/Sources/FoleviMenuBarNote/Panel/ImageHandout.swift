// A screenshot thumbnail as something to take out of the note (owner, 2026-11-29): drag it anywhere (Finder, Slack,
// Claude, a browser) and the full-size PNG arrives as a copy, the screenshot staying in the note; click it for Quick
// Look; right-click for Copy, Save to…, Show Larger and Remove.
import AppKit
import QuickLookUI
import SwiftUI

/// Over a thumbnail: the drag source, the click and the right-click menu. AppKit's, so the drag offers a copy only
/// (Finder would otherwise move a file out of Folevi's folder) and starts from the thumbnail itself.
struct ImageHandoutArea: NSViewRepresentable {
    let preview: NSImage?
    let file: () -> URL?
    let open: () -> Void
    let menu: () -> NSMenu

    func makeNSView(context: Context) -> ImageHandoutView {
        let view = ImageHandoutView()
        update(view)
        return view
    }

    func updateNSView(_ view: ImageHandoutView, context: Context) { update(view) }

    private func update(_ view: ImageHandoutView) {
        view.preview = preview
        view.file = file
        view.open = open
        view.makeMenu = menu
    }
}

final class ImageHandoutView: NSView, NSDraggingSource {
    var preview: NSImage?
    var file: () -> URL? = { nil }
    var open: () -> Void = {}
    var makeMenu: () -> NSMenu = { NSMenu() }
    private var downAt: NSPoint?
    private var dragged = false

    /// The thumbnail's own clicks; the panel isn't moved by them.
    override var mouseDownCanMoveWindow: Bool { false }
    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }

    override func mouseDown(with event: NSEvent) {
        downAt = event.locationInWindow
        dragged = false
    }

    override func mouseDragged(with event: NSEvent) {
        guard let downAt, !dragged else { return }
        let p = event.locationInWindow
        guard hypot(p.x - downAt.x, p.y - downAt.y) >= 3, let url = file() else { return }
        dragged = true
        let item = NSDraggingItem(pasteboardWriter: url as NSURL)
        item.setDraggingFrame(bounds, contents: preview ?? NSImage(contentsOf: url))
        beginDraggingSession(with: [item], event: event, source: self)
    }

    override func mouseUp(with event: NSEvent) {
        defer { downAt = nil }
        if downAt != nil, !dragged { open() }
    }

    override func menu(for event: NSEvent) -> NSMenu? { makeMenu() }

    func draggingSession(_ session: NSDraggingSession, sourceOperationMaskFor context: NSDraggingContext) -> NSDragOperation {
        .copy
    }

    func draggingSession(_ session: NSDraggingSession, endedAt screenPoint: NSPoint, operation: NSDragOperation) {
        dragged = false
    }

    override func accessibilityRole() -> NSAccessibility.Role? { .button }
    override func accessibilityLabel() -> String? { String(localized: "Screenshot. Click for Quick Look, drag to take it out of the note.") }
    override func accessibilityPerformPress() -> Bool { open(); return true }
    override func isAccessibilityElement() -> Bool { true }
}

/// Quick Look for the note's screenshots. The panel answers Quick Look's controller questions (MenuBarNotePanel),
/// handing it to this source.
@MainActor
final class MenuNoteQuickLook: NSObject, QLPreviewPanelDataSource, QLPreviewPanelDelegate {
    static let shared = MenuNoteQuickLook()
    /// Read by Quick Look on the main thread only.
    nonisolated(unsafe) private(set) var files: [URL] = []

    var hasItems: Bool { !files.isEmpty }

    func show(_ files: [URL], at index: Int) {
        self.files = files
        guard let ql = QLPreviewPanel.shared() else { return }
        ql.dataSource = self
        ql.delegate = self
        ql.reloadData()
        ql.currentPreviewItemIndex = index
        if ql.isVisible { ql.orderFront(nil) } else { ql.makeKeyAndOrderFront(nil) }
    }

    nonisolated func numberOfPreviewItems(in panel: QLPreviewPanel!) -> Int {
        files.count
    }

    nonisolated func previewPanel(_ panel: QLPreviewPanel!, previewItemAt index: Int) -> (any QLPreviewItem)! {
        files.indices.contains(index) ? files[index] as NSURL : nil
    }
}
