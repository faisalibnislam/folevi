// What a note looks like on a card: its cover (a built-in theme, the person's own image, a colour or none)
// and the page and text colours that come with it. Built-in theme images load from the app bundle by key
// (plan 3.10: the shell export carries covers/), through a provider the host can replace.
import SwiftUI
import Observation
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

public enum NoteCover: Hashable, Sendable {
    /// No artwork ("Plain").
    case plain
    /// A built-in theme, "art-01" ...
    case theme(String)
    /// An accent colour (or a gradient between two).
    case color(RGBA, RGBA? = nil)
    /// The person's own image (already downloaded; custom covers come through the attachment store).
    case image(ImageBox)
    /// The person's own style image by its file id (the engine's cover kind "image"), drawn once `CoverFiles`
    /// has fetched it.
    case file(String)

    public var theme: NoteTheme? {
        if case .theme(let id) = self { return NoteTheme.named(id) }
        return nil
    }
}

/// An image as a hashable, sendable value for `NoteCover.image`.
public struct ImageBox: Hashable, @unchecked Sendable {
    public let id: String
    public let image: Image
    public init(id: String, image: Image) {
        self.id = id
        self.image = image
    }
    public static func == (a: ImageBox, b: ImageBox) -> Bool { a.id == b.id }
    public func hash(into h: inout Hasher) { h.combine(id) }
}

/// A note's font type (the editor's Style > Font), drawn on cards with each type's standard face.
public enum NoteFontType: String, Sendable, CaseIterable {
    case system, modern, serif, mono, soft

    var family: FoleviFonts.Family {
        switch self {
        case .system: .ui
        case .modern: .modern
        case .serif: .display
        case .mono: .mono
        case .soft: .rounded
        }
    }
}

/// Loads a built-in theme's thumbnail (640 px WebP) by key. Replace with `.environment(\.coverArt, ...)`.
public struct CoverArtProvider: Sendable {
    public let load: @Sendable (String) -> Image?
    public init(load: @escaping @Sendable (String) -> Image?) { self.load = load }

    /// Looks for `<key>-thumb.webp` in the app bundle's shell export (web/covers, covers) and caches it.
    public static let bundle = CoverArtProvider { key in
        if let cached = CoverArtCache.shared.image(key) { return cached }
        // (A key with no thumbnail is looked for once, not in four folders every time a card draws.)
        if CoverArtCache.shared.isMissing(key) { return nil }
        let name = "\(key)-thumb"
        let dirs = ["web/covers", "covers", "public/covers", "Resources/web/covers"]
        for dir in dirs {
            guard let url = Bundle.main.url(forResource: name, withExtension: "webp", subdirectory: dir) else { continue }
            guard let image = decoded(url) else { continue }
            CoverArtCache.shared.set(key, image)
            return image
        }
        CoverArtCache.shared.setMissing(key)
        return nil
    }

    public static let none = CoverArtProvider { _ in nil }

    /// The thumbnail with its pixels ready, so drawing it again never decodes the file again. (An image straight from
    /// the file keeps its pixels in memory the system may take back; the next draw then decodes it on the main thread.
    /// FOLEVI-MAC-1 in Sentry: macOS switching to light at sunrise redraws every card at once.)
    static func decoded(_ url: URL) -> Image? {
        #if canImport(UIKit)
        guard let ui = UIImage(contentsOfFile: url.path) else { return nil }
        return Image(uiImage: ui.preparingForDisplay() ?? ui)
        #else
        guard let cg = decodedPixels(url) else { return NSImage(contentsOf: url).map { Image(nsImage: $0) } }
        return Image(nsImage: NSImage(cgImage: cg, size: NSSize(width: cg.width, height: cg.height)))
        #endif
    }

    #if !canImport(UIKit)
    static func decodedPixels(_ url: URL) -> CGImage? {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, [kCGImageSourceShouldCache: false] as CFDictionary) else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            // (A thumbnail is 640 px; never larger than its file.)
            kCGImageSourceThumbnailMaxPixelSize: 640,
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    }
    #endif
}

final class CoverArtCache: @unchecked Sendable {
    static let shared = CoverArtCache()
    private let lock = NSLock()
    private var images: [String: Image] = [:]
    /// Keys the bundle has no thumbnail for.
    private var missing: Set<String> = []
    func image(_ key: String) -> Image? { lock.withLock { images[key] } }
    func set(_ key: String, _ image: Image) { lock.withLock { images[key] = image } }
    func isMissing(_ key: String) -> Bool { lock.withLock { missing.contains(key) } }
    func setMissing(_ key: String) { lock.withLock { _ = missing.insert(key) } }
    /// Memory warnings and the app lock call this.
    func clear() {
        lock.withLock {
            images.removeAll()
            missing.removeAll()
        }
    }
}

public extension EnvironmentValues {
    @Entry var coverArt: CoverArtProvider = .bundle
}

/// Draws a cover fill: the theme's image (or, without it, a soft gradient in the theme's colours), the image,
/// the colour, or the plain light grey strip.
public struct CoverFill: View {
    @Environment(\.coverArt) private var provider
    @Environment(\.colorScheme) private var scheme
    let cover: NoteCover

    public init(_ cover: NoteCover) { self.cover = cover }

    public var body: some View {
        switch cover {
        case .plain:
            FoleviTokens.Chrome.heading.resolve(scheme).mix(FoleviTokens.Chrome.canvas.resolve(scheme), 0.07).color
        case .theme(let id):
            if let image = provider.load(id) {
                image.resizable().scaledToFill()
            } else if let theme = NoteTheme.named(id) {
                LinearGradient(colors: [theme.accent(scheme).mix(theme.paper(scheme), 0.55).color, theme.accent(scheme).color], startPoint: .topLeading, endPoint: .bottomTrailing)
            } else {
                Folevi.color.surfaceSunken
            }
        case .color(let a, let b):
            if let b {
                LinearGradient(colors: [a.color, b.color], startPoint: .topLeading, endPoint: .bottomTrailing)
            } else {
                a.color
            }
        case .image(let box):
            box.image.resizable().scaledToFill()
        case .file(let id):
            if let image = CoverFiles.shared.image(id) {
                image.resizable().scaledToFill()
            } else {
                FoleviTokens.Chrome.heading.resolve(scheme).mix(FoleviTokens.Chrome.canvas.resolve(scheme), 0.07).color
            }
        }
    }
}

/// The person's own style images (a note card's cover kind "image"): the image and the page and text colours
/// picked from it, as the web's `useCoverImage` gives them. A card asks by file id; the first time it gets nil
/// (and draws plain), the ids asked for in the same moment go out in one request (the engine's `files.urls`), each
/// image is downloaded, and the answer redraws the cards. Kept for the run. The app sets `loader`.
@MainActor
@Observable
public final class CoverFiles {
    public static let shared = CoverFiles()

    /// A file's signed link and the colours picked from it (revision 26), as the engine answers.
    public struct Link: Sendable {
        public var url: URL?
        public var paper: ColorPair?
        public var ink: ColorPair?
        public init(url: URL?, paper: ColorPair?, ink: ColorPair?) {
            self.url = url
            self.paper = paper
            self.ink = ink
        }
    }

    public typealias Loader = @MainActor ([String]) async throws -> [String: Link]

    /// What asks the engine (set by the app).
    @ObservationIgnored public var loader: Loader?
    private var images: [String: Image] = [:]
    private var colors: [String: (paper: ColorPair, ink: ColorPair)] = [:]
    @ObservationIgnored private var asked: Set<String> = []
    @ObservationIgnored private var queue: [String] = []
    @ObservationIgnored private var flushing = false

    public init() {}

    /// The style image, or nil until it has come (asked for now if not yet).
    public func image(_ id: String) -> Image? {
        if let image = images[id] { return image }
        ask(id)
        return nil
    }

    /// The page and text colours picked from the image, or nil (not yet, or never picked).
    public func colors(_ id: String) -> (paper: ColorPair, ink: ColorPair)? {
        if let c = colors[id] { return c }
        ask(id)
        return nil
    }

    private func ask(_ id: String) {
        guard loader != nil, !asked.contains(id) else { return }
        asked.insert(id)
        queue.append(id)
        if !flushing {
            flushing = true
            DispatchQueue.main.async { [weak self] in self?.flush() }
        }
    }

    private func flush() {
        flushing = false
        let ids = queue
        queue = []
        guard let loader, !ids.isEmpty else { return }
        for chunk in stride(from: 0, to: ids.count, by: 100).map({ Array(ids[$0..<min($0 + 100, ids.count)]) }) {
            Task { @MainActor in
                guard let links = try? await loader(chunk) else {
                    // (Asked again the next time a card wants it.)
                    for id in chunk { asked.remove(id) }
                    return
                }
                for (id, link) in links {
                    if let paper = link.paper, let ink = link.ink { colors[id] = (paper, ink) }
                    guard let url = link.url else { continue }
                    Task { @MainActor in
                        guard let (data, _) = try? await URLSession.shared.data(from: url) else { return }
                        // (Decoded away from the main thread, and on iOS made card-sized: a whole photo decoded as
                        // it was first drawn held up scrolling on the iPad.)
                        guard let image = await Task.detached(priority: .utility, operation: { Self.decode(data) }).value else { return }
                        keep(id, image)
                    }
                }
            }
        }
    }

    /// The most style images kept decoded (each is a whole picture; they were kept for the run, however many notes
    /// with a style image of their own were seen).
    public static let cap = 60
    @ObservationIgnored private var order: [String] = []
    /// How many are kept now (tests, and the Debug memory report).
    public var count: Int { images.count }

    func keep(_ id: String, _ image: Image) {
        if images[id] == nil { order.append(id) }
        images[id] = image
        // (The oldest go first; a card that still shows one asks for it again.)
        while order.count > Self.cap {
            let old = order.removeFirst()
            images[old] = nil
            colors[old] = nil
            asked.remove(old)
        }
    }

    /// Lets go of every picture (memory is short); a card that shows one asks again.
    public func relieve() {
        for id in order { asked.remove(id) }
        order.removeAll()
        images.removeAll()
        colors.removeAll()
        CoverArtCache.shared.clear()
    }

    /// The longest side, in pixels, a style image is kept at on iOS (a card is at most a few hundred points wide).
    nonisolated static let longestSide: CGFloat = 1200

    private nonisolated static func decode(_ data: Data) -> Image? {
        #if canImport(UIKit)
        guard let ui = UIImage(data: data) else { return nil }
        let w = ui.size.width * ui.scale, h = ui.size.height * ui.scale
        let longest = max(w, h)
        if longest > longestSide, let small = ui.preparingThumbnail(of: CGSize(width: (w * longestSide / longest).rounded(), height: (h * longestSide / longest).rounded())) {
            return Image(uiImage: small)
        }
        return Image(uiImage: ui.preparingForDisplay() ?? ui)
        #else
        // Decoded here, off the main thread, at most `longestSide` pixels on its longer side (performance,
        // 2026-11-28: the Mac decoded the whole picture the first time a card drew it, on the main thread).
        let options: [CFString: Any] = [kCGImageSourceShouldCache: false]
        guard let source = CGImageSourceCreateWithData(data as CFData, options as CFDictionary) else { return nil }
        let thumb: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: Int(longestSide),
        ]
        guard let cg = CGImageSourceCreateThumbnailAtIndex(source, 0, thumb as CFDictionary) else {
            guard let ns = NSImage(data: data) else { return nil }
            return Image(nsImage: ns)
        }
        return Image(decorative: cg, scale: 1)
        #endif
    }
}
