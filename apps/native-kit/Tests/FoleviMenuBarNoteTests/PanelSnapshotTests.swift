// The menu bar note's panel drawn offscreen (a borderless window far off the screen, never key, never in front of the
// owner's work), light and dark: Home's quick note with words in the box and a folder picked, "Saves to", Add as a
// task, Screenshot and Save, and Pin, Window and "…" at the top. Compared to 1x references in __Snapshots__ (written when missing or with
// FOLEVI_RECORD_SNAPSHOTS=1), written at 2x to FOLEVI_SCREENS_OUT when set. Liquid Glass is drawn by the window
// server, so the pictures use Reduce Transparency's solid look (the panel's own fallback), not the glass itself.
import AppKit
import FoleviDesign
import SwiftUI
import Testing
@testable import FoleviMenuBarNote

@Suite("Menu bar note panel pictures", .serialized) @MainActor
struct PanelSnapshotTests {
    static let dir = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("__Snapshots__")

    @Test func panelLightAndDark() async throws {
        _ = FoleviFonts.register()
        // Reduce Transparency's look (solid shapes for the glass): the window server draws real glass, so a bitmap
        // of the view can't show it, while the solid fallback is drawn by the view itself.
        UserDefaults.standard.set(true, forKey: "FoleviMenuBarNoteForceReduceTransparency")
        defer { UserDefaults.standard.removeObject(forKey: "FoleviMenuBarNoteForceReduceTransparency") }
        let cases: [(name: String, size: CGSize, scheme: ColorScheme)] = [
            ("light", MenuBarNoteSettings.PanelSize.medium.size, .light),
            ("dark", MenuBarNoteSettings.PanelSize.medium.size, .dark),
            // The smallest the panel resizes to: everything still fits (the owner, 2026-11-28).
            ("smallest", MenuBarNoteSettings.minimumPanelSize, .light),
        ]
        for (caseName, size, scheme) in cases {
            let (model, _, _) = makeNote()
            model.settings.panelSize = size
            model.images = [MenuNoteImage(mime: "image/png", name: "Shot.png", data: Self.swatch())]
            model.text = "Trip ideas\nLisbon in May. Book the train."
            model.choose(NoteDestination(space: "ws_1", spaceName: "Studio", folderId: "fld_s", folderName: "Projects"))
            let root = PanelRootView().environment(model).environment(\.colorScheme, scheme).frame(width: size.width, height: size.height)
            let view = NSHostingView(rootView: root)
            view.frame = CGRect(origin: .zero, size: size)
            let window = NSWindow(contentRect: view.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            window.appearance = NSAppearance(named: scheme == .dark ? .darkAqua : .aqua)
            window.contentView = view
            window.setFrameOrigin(CGPoint(x: -20000, y: -20000))
            window.orderFrontRegardless()
            defer { window.orderOut(nil) }
            for _ in 0..<6 {
                view.layoutSubtreeIfNeeded()
                try? await Task.sleep(for: .milliseconds(120))
            }
            let label = "menu-bar-note-panel-\(caseName)"
            let image = try #require(Self.image(view, scale: 1), "\(label): couldn't draw")
            Self.check(image, view: view, named: label)
        }
    }

    /// "Saves to": the picker browsing a space with Recent first, light and dark, and searching across spaces.
    @Test func destinationPicker() async throws {
        _ = FoleviFonts.register()
        let folders = [NoteFolder(id: "c", name: "Clients", depth: 0), NoteFolder(id: "acme", name: "Acme Corp", depth: 1), NoteFolder(id: "glo", name: "Globex", depth: 1)]
            + ["Brainstorming", "Design reviews", "Hiring", "Launch plan", "Marketing", "Meeting notes", "Research", "Roadmap", "Travel"].enumerated().map { NoteFolder(id: "f\($0.offset)", name: $0.element, depth: 0) }
        let host = FakeHost()
        host.spaces = [
            NoteSpace(id: "personal", name: "Personal", kind: "personal", canEdit: true, markName: "Sam", folders: [NoteFolder(id: "p1", name: "Projects", depth: 0), NoteFolder(id: "p2", name: "Archive", depth: 0)]),
            NoteSpace(id: "ws_1", name: "Airly Studio", kind: "workspace", canEdit: true, markName: "Airly Studio", folders: folders),
            NoteSpace(id: "ws_2", name: "Macloving", kind: "workspace", canEdit: true, markName: "Macloving", folders: [NoteFolder(id: "m1", name: "Client calls", depth: 0)]),
        ]
        let cases: [(name: String, scheme: ColorScheme, query: String)] = [("light", .light, ""), ("dark", .dark, ""), ("search", .light, "cl")]
        for (caseName, scheme, query) in cases {
            let (model, _, _) = makeNote(host: host)
            model.refreshDestinations()
            for _ in 0..<50 where model.spaces == nil { try? await Task.sleep(for: .milliseconds(20)) }
            model.choose(NoteDestination(space: "personal", spaceName: "Personal", folderId: "p1", folderName: "Projects"))
            model.choose(NoteDestination(space: "ws_1", spaceName: "Airly Studio", folderId: "acme", folderName: "Acme Corp"))
            let root = DestinationPicker(query: query) {}.environment(model).environment(\.colorScheme, scheme)
                .background(scheme == .dark ? Color(white: 0.16) : Color.white)
            let view = NSHostingView(rootView: root)
            view.frame = CGRect(origin: .zero, size: view.fittingSize)
            let window = NSWindow(contentRect: view.frame, styleMask: [.borderless], backing: .buffered, defer: false)
            window.appearance = NSAppearance(named: scheme == .dark ? .darkAqua : .aqua)
            window.contentView = view
            window.setFrameOrigin(CGPoint(x: -20000, y: -20000))
            window.orderFrontRegardless()
            defer { window.orderOut(nil) }
            for _ in 0..<6 {
                view.layoutSubtreeIfNeeded()
                view.frame.size = view.fittingSize
                try? await Task.sleep(for: .milliseconds(120))
            }
            let label = "menu-bar-note-saves-to-\(caseName)"
            let image = try #require(Self.image(view, scale: 1), "\(label): couldn't draw")
            Self.check(image, view: view, named: label)
        }
    }

    /// A small picture standing in for a screenshot.
    static func swatch() -> Data {
        let image = NSImage(size: NSSize(width: 120, height: 80), flipped: false) { r in
            // A fixed colour: systemTeal follows the Mac's own light or dark setting, so the pictures changed with it.
            NSColor(srgbRed: 0, green: 0.78, blue: 0.8, alpha: 1).setFill()
            r.fill()
            return true
        }
        guard let tiff = image.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff) else { return Data() }
        return rep.representation(using: .png, properties: [:]) ?? Data()
    }

    static func image(_ view: NSView, scale: CGFloat) -> CGImage? {
        guard let rep = view.bitmapImageRepForCachingDisplay(in: view.bounds) else { return nil }
        view.cacheDisplay(in: view.bounds, to: rep)
        guard let cg = rep.cgImage else { return nil }
        let w = Int(view.bounds.width * scale), h = Int(view.bounds.height * scale)
        guard let ctx = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return nil }
        ctx.interpolationQuality = .high
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
        return ctx.makeImage()
    }

    static func pixels(_ image: CGImage) -> [UInt8] {
        let w = image.width, h = image.height
        var out = [UInt8](repeating: 0, count: w * h * 4)
        out.withUnsafeMutableBytes { buf in
            let ctx = CGContext(data: buf.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
            ctx?.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        }
        return out
    }

    static func png(_ image: CGImage) -> Data? { NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:]) }

    static func check(_ image: CGImage, view: NSView, named name: String, sourceLocation: SourceLocation = #_sourceLocation) {
        let env = ProcessInfo.processInfo.environment
        if let out = env["FOLEVI_SCREENS_OUT"], let big = Self.image(view, scale: 2), let data = png(big) {
            let d = URL(fileURLWithPath: out)
            try? FileManager.default.createDirectory(at: d, withIntermediateDirectories: true)
            try? data.write(to: d.appendingPathComponent("\(name).png"))
        }
        let file = dir.appendingPathComponent("\(name).png")
        guard env["FOLEVI_RECORD_SNAPSHOTS"] != "1", let src = CGImageSourceCreateWithURL(file as CFURL, nil), let ref = CGImageSourceCreateImageAtIndex(src, 0, nil) else {
            try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            try? png(image)?.write(to: file)
            return
        }
        guard ref.width == image.width, ref.height == image.height else {
            Issue.record("\(name): size \(image.width)x\(image.height), reference \(ref.width)x\(ref.height)", sourceLocation: sourceLocation)
            return
        }
        let a = pixels(image), b = pixels(ref)
        var off = 0
        for i in stride(from: 0, to: a.count, by: 4) where (0..<3).contains(where: { abs(Int(a[i + $0]) - Int(b[i + $0])) > 10 }) { off += 1 }
        let ratio = Double(off) / Double(a.count / 4)
        if ratio > 0.01 {
            Issue.record("\(name): \(String(format: "%.2f", ratio * 100))% of pixels differ", sourceLocation: sourceLocation)
            try? png(image)?.write(to: file.deletingPathExtension().appendingPathExtension("failed.png"))
        }
    }
}
