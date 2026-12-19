#if os(macOS)
import Foundation
import Testing
@testable import FoleviDesign

/// Built-in covers are decoded as they load (FOLEVI-MAC-1): drawing one again never reads its file again.
@Suite struct CoverArtDecodeTests {
    private static let covers = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("web/public/covers")

    @Test func aThumbnailKeepsItsSizeAndProportions() throws {
        let cg = try #require(CoverArtProvider.decodedPixels(Self.covers.appendingPathComponent("art-11-thumb.webp")))
        #expect(cg.width == 640)
        #expect(cg.height == 640)
    }

    @Test func aLargerFileIsMadeThumbnailSized() throws {
        let cg = try #require(CoverArtProvider.decodedPixels(Self.covers.appendingPathComponent("art-29.webp")))
        #expect(max(cg.width, cg.height) == 640)
    }

    @Test func aMissingFileIsNoImage() {
        #expect(CoverArtProvider.decoded(Self.covers.appendingPathComponent("no-such-cover.webp")) == nil)
    }
}
#endif
