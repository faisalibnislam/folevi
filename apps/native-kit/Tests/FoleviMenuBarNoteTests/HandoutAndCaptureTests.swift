// Screenshots out of the menu bar note (drag, Copy, Save to…, Quick Look: the full-size PNG named the Folevi way)
// and the one screenshot mode's aiming (hover a window, click it; drag an area; Return for the screen), headless.
import AppKit
import Foundation
import Testing
@testable import FoleviMenuBarNote

@MainActor
@Suite("Menu bar note screenshots out and aiming")
struct HandoutAndCaptureTests {
    private func png(width: Int = 40, height: Int = 30) -> Data {
        let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: width, pixelsHigh: height, bitsPerSample: 8, samplesPerPixel: 4,
                                   hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        return rep.representation(using: .png, properties: [:])!
    }

    @Test func fileNameIsFoleviStyle() {
        var parts = DateComponents()
        (parts.year, parts.month, parts.day, parts.hour, parts.minute, parts.second) = (2026, 11, 29, 14, 3, 12)
        let date = Calendar.current.date(from: parts)!
        #expect(ImageExport.fileName(captured: date) == "Folevi Screenshot 2026-11-29 at 14.03.12.png")
    }

    @Test func writeAndDiscard() throws {
        let file = try #require(ImageExport.write(png(), name: "Folevi Screenshot test.png"))
        #expect(file.lastPathComponent == "Folevi Screenshot test.png")
        #expect(FileManager.default.fileExists(atPath: file.path))
        ImageExport.discard(file)
        #expect(!FileManager.default.fileExists(atPath: file.deletingLastPathComponent().path))
    }

    @Test func exportFileIsFullSizePNGAndComesBack() throws {
        let (model, _, _) = makeNote()
        var image = MenuNoteImage(mime: "image/png", name: "Screenshot", data: png(width: 64, height: 48))
        image.captured = Date(timeIntervalSince1970: 1_800_000_000)
        model.images = [image]
        let file = try #require(model.exportFile(image.id))
        #expect(file.pathExtension == "png")
        #expect(file.lastPathComponent.hasPrefix("Folevi Screenshot "))
        #expect(NSImageRep(contentsOf: file)?.pixelsWide == 64)
        // Gone from disk (Finder took it, or a cleanup): made again.
        ImageExport.discard(file)
        let again = try #require(model.exportFile(image.id))
        #expect(FileManager.default.fileExists(atPath: again.path))
        // Removing the screenshot removes its file.
        model.removeImage(image.id)
        #expect(!FileManager.default.fileExists(atPath: again.path))
        #expect(model.exportFile(image.id) == nil)
    }

    @Test func jpegIsHandedOutAsPNG() throws {
        let (model, _, _) = makeNote()
        let rep = NSBitmapImageRep(data: png())!
        let jpeg = rep.representation(using: .jpeg, properties: [:])!
        let image = MenuNoteImage(mime: "image/jpeg", name: "Photo", data: jpeg)
        model.images = [image]
        let file = try #require(model.exportFile(image.id))
        let data = try Data(contentsOf: file)
        #expect(data.starts(with: [0x89, 0x50, 0x4E, 0x47]))
        model.removeImage(image.id)
    }

    @Test func thumbnailMenu() {
        let (model, _, _) = makeNote()
        let titles = model.imageMenu(UUID()).items.map(\.title)
        #expect(titles == ["Copy", "Save to…", "Show Larger", "", "Remove"])
    }

    @Test func oneScreenshotCommandInTheMenu() {
        let (model, _, _) = makeNote()
        let titles = model.panelMenu().items.map(\.title)
        #expect(titles.contains("Take Screenshot…"))
        #expect(!titles.contains("Screenshot"))
        let item = model.panelMenu().items.first { $0.title == "Take Screenshot…" }
        #expect(item?.keyEquivalent == "5" && item?.keyEquivalentModifierMask == [.command, .shift])
    }

    // MARK: aiming

    private let front = WindowTarget(id: 1, rect: CGRect(x: 100, y: 100, width: 400, height: 300))
    private let back = WindowTarget(id: 2, rect: CGRect(x: 50, y: 50, width: 800, height: 600))

    @Test func hoverFindsTheFrontMostWindow() {
        let list = [front, back]
        #expect(ScreenshotOverlayView.window(at: CGPoint(x: 200, y: 200), in: list)?.id == 1)
        #expect(ScreenshotOverlayView.window(at: CGPoint(x: 60, y: 60), in: list)?.id == 2)
        #expect(ScreenshotOverlayView.window(at: CGPoint(x: 10, y: 10), in: list) == nil)
    }

    @Test func overlayRectFlipsToTheScreen() throws {
        let screen = try #require(NSScreen.screens.first)
        let h = screen.frame.height
        let r = ScreenshotService.overlayRect(CGRect(x: 10, y: 20, width: 100, height: 50), screen: screen, primaryHeight: h)
        #expect(r == CGRect(x: 10 - screen.frame.minX, y: h - 70 - screen.frame.minY, width: 100, height: 50))
    }

    @Test func tinyAndOffscreenWindowsAreLeftOut() {
        let tiny = WindowTarget(id: 3, rect: CGRect(x: 0, y: 0, width: 20, height: 20))
        let away = WindowTarget(id: 4, rect: CGRect(x: 5000, y: 0, width: 300, height: 300))
        let kept = ScreenshotService.windowTargets(filtering: [front, tiny, away, back], screenSize: CGSize(width: 1440, height: 900))
        #expect(kept.map(\.id) == [1, 2])
    }

    @Test func clickTakesTheWindowDragTakesAnAreaReturnTheScreen() throws {
        let rep = NSBitmapImageRep(data: png(width: 200, height: 100))!
        let image = try #require(rep.cgImage)
        let view = ScreenshotOverlayView(frame: NSRect(x: 0, y: 0, width: 200, height: 100), image: image,
                                         windows: [WindowTarget(id: 7, rect: CGRect(x: 20, y: 20, width: 100, height: 60))])
        let window = NSWindow(contentRect: view.frame, styleMask: .borderless, backing: .buffered, defer: true)
        window.contentView = view
        var picks: [ScreenshotPick] = []
        view.onDone = { picks.append($0) }
        func mouse(_ type: NSEvent.EventType, _ x: CGFloat, _ y: CGFloat) -> NSEvent {
            NSEvent.mouseEvent(with: type, location: NSPoint(x: x, y: y), modifierFlags: [], timestamp: 0, windowNumber: window.windowNumber,
                               context: nil, eventNumber: 0, clickCount: 1, pressure: 1)!
        }
        view.hover(at: NSPoint(x: 50, y: 50))
        #expect(view.hovered?.id == 7)
        view.mouseDown(with: mouse(.leftMouseDown, 50, 50))
        view.mouseUp(with: mouse(.leftMouseUp, 51, 50))
        #expect(picks.last == .window(7))
        view.mouseDown(with: mouse(.leftMouseDown, 150, 10))
        view.mouseDragged(with: mouse(.leftMouseDragged, 190, 40))
        view.mouseUp(with: mouse(.leftMouseUp, 190, 40))
        guard case .image(let area) = picks.last else { Issue.record("no area"); return }
        #expect(area.width == 40 * image.width / 200)
        // A click on no window takes nothing.
        let before = picks.count
        view.mouseDown(with: mouse(.leftMouseDown, 180, 90))
        view.mouseUp(with: mouse(.leftMouseUp, 180, 90))
        #expect(picks.count == before)
        let ret = try #require(NSEvent.keyEvent(with: .keyDown, location: .zero, modifierFlags: [], timestamp: 0, windowNumber: 0, context: nil,
                                                characters: "\r", charactersIgnoringModifiers: "\r", isARepeat: false, keyCode: 36))
        view.keyDown(with: ret)
        guard case .image(let whole) = picks.last else { Issue.record("no screen"); return }
        #expect(whole.width == image.width)
    }
}

// The overlay drawn as macOS draws its own (owner, 2026-11-29): nothing dimmed, the hovered window tinted blue.
@MainActor
@Suite("Screenshot overlay look")
struct OverlayLookTests {
    private func grey() -> CGImage {
        let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: 400, pixelsHigh: 300, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
                                   isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
        NSColor(deviceWhite: 0.5, alpha: 1).setFill()
        NSRect(x: 0, y: 0, width: 400, height: 300).fill()
        NSGraphicsContext.restoreGraphicsState()
        return rep.cgImage!
    }

    private func render(_ view: NSView) -> NSBitmapImageRep {
        let rep = view.bitmapImageRepForCachingDisplay(in: view.bounds)!
        view.cacheDisplay(in: view.bounds, to: rep)
        if let dir = ProcessInfo.processInfo.environment["FOLEVI_OVERLAY_SHOTS"] {
            try? rep.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: dir).appendingPathComponent("overlay-\(UUID().uuidString.prefix(4)).png"))
        }
        return rep
    }

    @Test func hoveredWindowIsTintedAndNothingElseDims() throws {
        let view = ScreenshotOverlayView(frame: NSRect(x: 0, y: 0, width: 400, height: 300), image: grey(),
                                         windows: [WindowTarget(id: 1, rect: CGRect(x: 100, y: 80, width: 200, height: 140))])
        view.hover(at: NSPoint(x: 200, y: 150))
        let rep = render(view)
        let scale = CGFloat(rep.pixelsWide) / 400
        let outside = try #require(rep.colorAt(x: Int(20 * scale), y: Int(20 * scale))?.usingColorSpace(.deviceRGB))
        let inside = try #require(rep.colorAt(x: Int(200 * scale), y: Int(150 * scale))?.usingColorSpace(.deviceRGB))
        #expect(abs(outside.redComponent - 0.5) < 0.03 && abs(outside.blueComponent - 0.5) < 0.03, "outside untouched: \(outside)")
        #expect(inside.blueComponent > inside.redComponent + 0.1, "inside tinted blue: \(inside)")
    }
}
