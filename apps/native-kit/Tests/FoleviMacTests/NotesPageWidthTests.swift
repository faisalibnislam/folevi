// The notes page follows its space when that gets narrower (the iPad turned upright, its sidebar shown, a smaller
// window): the cards were as wide as the title row, and the wide cards held the title row at its old width, so the page
// ran past its right edge with "Filter notes" and the last column cut off (2026-12-27).
#if os(macOS)
import AppKit
import Foundation
import SwiftUI
import Testing
import FoleviDesign
import FoleviEngine
@testable import FoleviMac
import FoleviScreens

@Suite("The notes page's width", .serialized) @MainActor
struct NotesPageWidthTests {
    init() {
        for k in ["folevi.web.layout.folder", "folevi.web.layout.all", "folevi.sort.folder", "folevi.sort.all"] { UserDefaults.standard.removeObject(forKey: k) }
    }

    /// The page in the iPad's look, drawn at `widths` one after another; the picture at the last one.
    private func picture(_ route: FrameRoute, widths: [CGFloat]) async throws -> CGImage {
        _ = FoleviFonts.register()
        let frame = FrameModel(client: DemoEngine(now: Date(timeIntervalSince1970: 1_900_000_000)).client())
        let models = ScreenModels(frame: frame)
        let root = ScreenRoot(model: frame, models: models, route: route)
            .environment(\.macNativeLook, false)
            .background(Color.white)
            .environment(\.colorScheme, .light)
        let view = NSHostingView(rootView: root)
        view.sizingOptions = []
        let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: widths[0], height: 900), styleMask: [.borderless], backing: .buffered, defer: false)
        window.appearance = NSAppearance(named: .aqua)
        window.contentView = view
        window.setFrameOrigin(CGPoint(x: -20000, y: -20000))
        window.orderFrontRegardless()
        defer { window.orderOut(nil) }
        let list: NotesListModel = if case .folder(let id) = route { models.list(.folder(id)) } else { models.list(NotesListKind(.all)) }
        await eventually("the notes came", timeout: .seconds(8)) { !list.isLoading && !list.loadedRows.isEmpty && list.session.value != nil }
        for width in widths {
            window.setContentSize(CGSize(width: width, height: 900))
            for _ in 0..<8 {
                view.layoutSubtreeIfNeeded()
                try? await Task.sleep(for: .milliseconds(120))
            }
        }
        #expect(view.bounds.width == widths.last)
        let image = try #require(DnaSnapshotTests.image(view, scale: 1), "couldn't draw")
        if let out = ProcessInfo.processInfo.environment["FOLEVI_SCREENS_OUT"] {
            let page = if case .folder = route { "folder" } else { "all" }
            try DnaSnapshotTests.png(image)?.write(to: URL(fileURLWithPath: out).appendingPathComponent("notes-width-\(page)-\(widths.map { "\(Int($0))" }.joined(separator: "-")).png"))
        }
        return image
    }

    /// The share of the picture's points that differ.
    private func difference(_ a: CGImage, _ b: CGImage) throws -> Double {
        try #require(a.width == b.width && a.height == b.height)
        let p = DnaSnapshotTests.pixels(a), q = DnaSnapshotTests.pixels(b)
        var off = 0
        for i in stride(from: 0, to: p.count, by: 4) where (0..<3).contains(where: { abs(Int(p[i + $0]) - Int(q[i + $0])) > 10 }) { off += 1 }
        return Double(off) / Double(p.count / 4)
    }

    /// Made narrower (and wider again), the page is what it would have been had it opened at that width.
    @Test(arguments: [FrameRoute.notes(.all), .folder("fld_trips")])
    func followsItsSpace(route: FrameRoute) async throws {
        let narrow = try await picture(route, widths: [740])
        #expect(try difference(narrow, try await picture(route, widths: [1100, 740])) < 0.002, "narrower")
        let wide = try await picture(route, widths: [1100])
        #expect(try difference(wide, try await picture(route, widths: [740, 1100])) < 0.002, "wider")
    }
}
#endif
