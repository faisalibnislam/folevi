import AppKit
import AudioToolbox
import ScreenCaptureKit

/// Screenshots the way macOS's own work (owner, 2026-11-28): Folevi asks once for Screen Recording (the system's
/// prompt; afterwards System Settings > Privacy & Security), then every capture is immediate. One mode, nothing to
/// pick first (owner, 2026-11-29): the display under the pointer is frozen with ScreenCaptureKit (Folevi's own
/// windows left out) and shown on an overlay where hovering an app window highlights it and a click takes that whole
/// window with its shadow (even the parts other windows cover), a drag takes an area, Return takes the whole display
/// and Esc cancels.
@MainActor
final class ScreenshotService {
    enum Outcome {
        case image(CGImage)
        case cancelled
        /// Screen Recording isn't allowed (yet): the system asked, or the person must allow it in System Settings.
        case needsPermission
    }

    private var overlay: ScreenshotOverlayWindow?
    private var isCapturing = false

    /// Whether Folevi may record the screen. Asks the system the first time (its prompt); false until it's allowed.
    static func ensureAccess() -> Bool {
        if CGPreflightScreenCaptureAccess() { return true }
        return CGRequestScreenCaptureAccess()
    }

    /// System Settings at Screen Recording.
    static func openPrivacySettings() {
        if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture") { NSWorkspace.shared.open(url) }
    }

    func take() async -> Outcome {
        guard Self.ensureAccess() else { return .needsPermission }
        guard !isCapturing else { return .cancelled }
        isCapturing = true
        defer { isCapturing = false }
        let mouse = NSEvent.mouseLocation
        guard let screen = NSScreen.screens.first(where: { NSMouseInRect(mouse, $0.frame, false) }) ?? NSScreen.main,
              let number = screen.deviceDescription[NSDeviceDescriptionKey("NSScreenNumber")] as? NSNumber,
              let content = try? await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true),
              let display = content.displays.first(where: { $0.displayID == number.uint32Value }) else { return .needsPermission }
        let me = ProcessInfo.processInfo.processIdentifier
        let mine = content.applications.filter { $0.processID == me }
        let filter = SCContentFilter(display: display, excludingApplications: mine, exceptingWindows: [])
        let config = SCStreamConfiguration()
        let scale = CGFloat(filter.pointPixelScale)
        config.width = max(1, Int(filter.contentRect.width * scale))
        config.height = max(1, Int(filter.contentRect.height * scale))
        config.showsCursor = false
        guard let frame = try? await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config) else { return .cancelled }
        let targets = Self.windowTargets(on: screen, content: content, excluding: me)
        switch await pick(in: frame, on: screen, windows: targets) {
        case .cancel: return .cancelled
        case .image(let image): return .image(image)
        case .window(let id):
            guard let window = content.windows.first(where: { $0.windowID == id }) else { return .cancelled }
            return await Self.captureWindow(window).map(Outcome.image) ?? .cancelled
        }
    }

    /// App windows on `screen`, front to back, in the overlay's coordinates (the screen's, bottom-left origin).
    /// The window server lists windows front to back; ScreenCaptureKit's list isn't ordered.
    static func windowTargets(on screen: NSScreen, content: SCShareableContent, excluding pid: pid_t) -> [WindowTarget] {
        let capturable = Set(content.windows.filter { $0.owningApplication?.processID != pid && $0.windowLayer == 0 }.map(\.windowID))
        guard let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] else { return [] }
        let primaryHeight = NSScreen.screens.first?.frame.height ?? screen.frame.height
        var out: [WindowTarget] = []
        for info in list {
            guard let number = info[kCGWindowNumber as String] as? NSNumber, capturable.contains(CGWindowID(number.uint32Value)),
                  (info[kCGWindowLayer as String] as? Int ?? 1) == 0,
                  (info[kCGWindowAlpha as String] as? Double ?? 1) > 0.01,
                  let boundsDict = info[kCGWindowBounds as String] as? NSDictionary,
                  let cg = CGRect(dictionaryRepresentation: boundsDict) else { continue }
            out.append(WindowTarget(id: CGWindowID(number.uint32Value), rect: overlayRect(cg, screen: screen, primaryHeight: primaryHeight)))
        }
        return windowTargets(filtering: out, screenSize: screen.frame.size)
    }

    /// Windows that are on this screen and big enough to aim at (tiny helper windows are left out).
    static func windowTargets(filtering targets: [WindowTarget], screenSize: CGSize) -> [WindowTarget] {
        let bounds = CGRect(origin: .zero, size: screenSize)
        return targets.filter { $0.rect.width >= 40 && $0.rect.height >= 40 && $0.rect.intersects(bounds) }
    }

    /// A window's bounds (global, top-left origin) on the overlay of `screen` (bottom-left origin).
    static func overlayRect(_ cg: CGRect, screen: NSScreen, primaryHeight: CGFloat) -> CGRect {
        CGRect(x: cg.minX - screen.frame.minX, y: primaryHeight - cg.maxY - screen.frame.minY, width: cg.width, height: cg.height)
    }

    /// The whole window, covered parts too, with its shadow and see-through corners, like ⇧⌘5's window capture.
    static func captureWindow(_ window: SCWindow) async -> CGImage? {
        let filter = SCContentFilter(desktopIndependentWindow: window)
        let config = SCStreamConfiguration()
        let scale = CGFloat(filter.pointPixelScale)
        config.width = max(1, Int(filter.contentRect.width * scale))
        config.height = max(1, Int(filter.contentRect.height * scale))
        config.showsCursor = false
        config.ignoreShadowsSingleWindow = false
        config.shouldBeOpaque = false
        config.captureResolution = .best
        return try? await SCScreenshotManager.captureImage(contentFilter: filter, configuration: config)
    }

    private func pick(in image: CGImage, on screen: NSScreen, windows: [WindowTarget]) async -> ScreenshotPick {
        await withCheckedContinuation { cont in
            let window = ScreenshotOverlayWindow(screen: screen, image: image, windows: windows) { [weak self] pick in
                self?.overlay?.orderOut(nil)
                self?.overlay = nil
                cont.resume(returning: pick)
            }
            overlay = window
            NSApp.activate()
            window.makeKeyAndOrderFront(nil)
        }
    }

    /// The system screenshot sound. `AudioServicesPlaySystemSound` honors System Settings ▸
    /// Sound ▸ "Play user interface sound effects".
    nonisolated static func playShutter() {
        let url = URL(fileURLWithPath: "/System/Library/Components/CoreAudio.component/Contents/SharedSupport/SystemSounds/system/Screen Capture.aif")
        var id: SystemSoundID = 0
        guard AudioServicesCreateSystemSoundID(url as CFURL, &id) == noErr else { return }
        // The completion runs on an AudioToolbox queue, so it must not be main-actor isolated.
        AudioServicesPlaySystemSoundWithCompletion(id, disposeSound(id))
    }

    private nonisolated static func disposeSound(_ id: SystemSoundID) -> @Sendable () -> Void {
        { AudioServicesDisposeSystemSoundID(id) }
    }
}

/// An app window the overlay can highlight: its id and where it is on the overlay.
struct WindowTarget: Equatable, Sendable {
    let id: CGWindowID
    let rect: CGRect
}

/// What the overlay ends with.
enum ScreenshotPick: Equatable {
    case cancel
    /// An area, or the whole display (Return), cut from the frozen frame.
    case image(CGImage)
    /// A window clicked: captured on its own afterwards.
    case window(CGWindowID)
}

/// Full-screen overlay on a frozen frame: dimmed backdrop, the window under the pointer lit, crosshair and live size
/// while dragging, Return for the whole display, Esc to cancel.
final class ScreenshotOverlayWindow: NSWindow {
    private let completion: (ScreenshotPick) -> Void
    private var done = false

    init(screen: NSScreen, image: CGImage, windows: [WindowTarget], completion: @escaping (ScreenshotPick) -> Void) {
        self.completion = completion
        super.init(contentRect: screen.frame, styleMask: [.borderless], backing: .buffered, defer: false)
        level = .screenSaver
        isOpaque = true
        backgroundColor = .black
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        ignoresMouseEvents = false
        acceptsMouseMovedEvents = true
        isReleasedWhenClosed = false
        let view = ScreenshotOverlayView(frame: NSRect(origin: .zero, size: screen.frame.size), image: image, windows: windows)
        view.onDone = { [weak self] in self?.finish($0) }
        contentView = view
        setFrame(screen.frame, display: true)
        makeFirstResponder(view)
        view.hover(at: NSPoint(x: NSEvent.mouseLocation.x - screen.frame.minX, y: NSEvent.mouseLocation.y - screen.frame.minY))
    }

    override var canBecomeKey: Bool { true }

    private func finish(_ pick: ScreenshotPick) {
        guard !done else { return }
        done = true
        completion(pick)
    }
}

final class ScreenshotOverlayView: NSView {
    let image: CGImage
    let windows: [WindowTarget]
    var onDone: ((ScreenshotPick) -> Void)?
    private var start: NSPoint?
    private var current: NSPoint?
    /// The window under the pointer (front-most), lit while nothing is being dragged.
    private(set) var hovered: WindowTarget?
    /// A drag shorter than this (points) is a click.
    static let dragThreshold: CGFloat = 4

    init(frame: NSRect, image: CGImage, windows: [WindowTarget]) {
        self.image = image
        self.windows = windows
        super.init(frame: frame)
        setAccessibilityLabel(String(localized: "Click a window to capture it, drag to select an area, press Return for the whole screen or Escape to cancel."))
        setAccessibilityRole(.group)
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

    override var acceptsFirstResponder: Bool { true }
    override func resetCursorRects() { addCursorRect(bounds, cursor: .crosshair) }

    override func updateTrackingAreas() {
        super.updateTrackingAreas()
        trackingAreas.forEach(removeTrackingArea)
        addTrackingArea(NSTrackingArea(rect: bounds, options: [.mouseMoved, .activeAlways, .inVisibleRect], owner: self))
    }

    /// The front-most window at `point`.
    static func window(at point: NSPoint, in windows: [WindowTarget]) -> WindowTarget? {
        windows.first { $0.rect.contains(point) }
    }

    func hover(at point: NSPoint) {
        let next = Self.window(at: point, in: windows)
        guard next != hovered else { return }
        hovered = next
        needsDisplay = true
    }

    private var isDragging: Bool {
        guard let start, let current else { return false }
        return abs(current.x - start.x) >= Self.dragThreshold || abs(current.y - start.y) >= Self.dragThreshold
    }

    private var selection: NSRect? {
        guard let start, let current, isDragging else { return nil }
        return NSRect(x: min(start.x, current.x), y: min(start.y, current.y),
                      width: abs(current.x - start.x), height: abs(current.y - start.y)).integral
    }

    override func draw(_ dirtyRect: NSRect) {
        guard let ctx = NSGraphicsContext.current?.cgContext else { return }
        ctx.draw(image, in: bounds)
        NSColor.black.withAlphaComponent(0.42).setFill()
        let dim = NSBezierPath(rect: bounds)
        let lit = selection ?? (start == nil ? hovered?.rect : nil)
        if let lit, lit.width > 0, lit.height > 0 {
            dim.append(NSBezierPath(roundedRect: lit, xRadius: 2, yRadius: 2).reversed)
        }
        dim.fill()
        if let sel = selection, sel.width > 1 {
            NSColor.white.withAlphaComponent(0.9).setStroke()
            let border = NSBezierPath(roundedRect: sel.insetBy(dx: -0.5, dy: -0.5), xRadius: 2, yRadius: 2)
            border.lineWidth = 1
            border.stroke()
            let scale = CGFloat(image.width) / bounds.width
            drawPill("\(Int(sel.width * scale)) × \(Int(sel.height * scale))", near: sel, font: .monospacedDigitSystemFont(ofSize: 12, weight: .semibold))
        } else if let window = lit {
            // The window that a click takes: a light blue wash and border, as macOS's own window capture.
            NSColor.systemBlue.withAlphaComponent(0.18).setFill()
            NSBezierPath(rect: window).fill()
            NSColor.systemBlue.withAlphaComponent(0.9).setStroke()
            let border = NSBezierPath(rect: window.insetBy(dx: 1, dy: 1))
            border.lineWidth = 2
            border.stroke()
        }
        if selection == nil {
            let hint = String(localized: "Click a window · Drag for an area · Return for the whole screen · Esc to cancel") as NSString
            let attrs: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: 13, weight: .medium), .foregroundColor: NSColor.white]
            let size = hint.size(withAttributes: attrs)
            let pill = NSRect(x: bounds.midX - size.width / 2 - 14, y: bounds.maxY - 90, width: size.width + 28, height: size.height + 14)
            NSColor.black.withAlphaComponent(0.55).setFill()
            NSBezierPath(roundedRect: pill, xRadius: pill.height / 2, yRadius: pill.height / 2).fill()
            hint.draw(at: NSPoint(x: pill.minX + 14, y: pill.minY + 7), withAttributes: attrs)
        }
    }

    private func drawPill(_ text: String, near sel: NSRect, font: NSFont) {
        let label = text as NSString
        let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: NSColor.white]
        let size = label.size(withAttributes: attrs)
        var origin = NSPoint(x: sel.maxX - size.width - 12, y: sel.minY - size.height - 14)
        if origin.y < 8 { origin.y = sel.minY + 8 }
        let pill = NSRect(x: origin.x - 8, y: origin.y - 4, width: size.width + 16, height: size.height + 8)
        NSColor.black.withAlphaComponent(0.6).setFill()
        NSBezierPath(roundedRect: pill, xRadius: pill.height / 2, yRadius: pill.height / 2).fill()
        label.draw(at: origin, withAttributes: attrs)
    }

    override func mouseMoved(with event: NSEvent) {
        guard start == nil else { return }
        hover(at: convert(event.locationInWindow, from: nil))
    }

    override func mouseDown(with event: NSEvent) {
        start = convert(event.locationInWindow, from: nil)
        current = start
    }

    override func mouseDragged(with event: NSEvent) {
        current = convert(event.locationInWindow, from: nil)
        needsDisplay = true
    }

    override func mouseUp(with event: NSEvent) {
        current = convert(event.locationInWindow, from: nil)
        let point = current ?? .zero
        if !isDragging {
            start = nil; current = nil
            // A click: the window under it, if any.
            if let window = Self.window(at: point, in: windows) { return onDone?(.window(window.id)) ?? () }
            needsDisplay = true
            return
        }
        guard let sel = selection, sel.width >= Self.dragThreshold, sel.height >= Self.dragThreshold else {
            start = nil; current = nil; needsDisplay = true
            return
        }
        let scale = CGFloat(image.width) / bounds.width
        // CGImage origin is top-left; view origin is bottom-left.
        let crop = CGRect(x: sel.minX * scale, y: (bounds.height - sel.maxY) * scale, width: sel.width * scale, height: sel.height * scale)
        guard let cut = image.cropping(to: crop.integral) else { return onDone?(.cancel) ?? () }
        onDone?(.image(cut))
    }

    override func keyDown(with event: NSEvent) {
        switch event.keyCode {
        case 53: onDone?(.cancel)          // Esc
        case 36, 76: onDone?(.image(image)) // Return / Enter
        default: super.keyDown(with: event)
        }
    }
}
