// The menu bar note's screenshots stay PNG up to 8 MB (owner, 2026-11-29): the uploader makes them lossless WebP
// (apps/web lib/images/compressionPolicy.ts), so they're compressed once and keep every pixel.
import CoreGraphics
import Foundation
import Testing
@testable import FoleviMenuBarNote

@Suite("Menu bar note image encoding")
struct ImageEncoderTests {
    /// Random pixels: a PNG of them is about 4 bytes a pixel.
    private func noise(_ side: Int) -> CGImage {
        var bytes = [UInt8](repeating: 255, count: side * side * 4)
        var seed: UInt32 = 7
        for i in stride(from: 0, to: bytes.count, by: 4) {
            for c in 0..<3 {
                seed = seed &* 1_664_525 &+ 1_013_904_223
                bytes[i + c] = UInt8(truncatingIfNeeded: seed >> 24)
            }
        }
        let provider = CGDataProvider(data: Data(bytes) as CFData)!
        return CGImage(width: side, height: side, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: side * 4, space: CGColorSpaceCreateDeviceRGB(),
                       bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)!
    }

    @Test func aScreenshotOverTwoMegabytesStaysPNG() throws {
        let encoded = try #require(ImageEncoder.encode(noise(1000)))
        #expect(encoded.data.count > 2 * 1024 * 1024)
        #expect(encoded.type == .png)
    }

    @Test func onlyAPNGOverEightMegabytesBecomesJPEG() throws {
        let encoded = try #require(ImageEncoder.encode(noise(1700)))
        #expect(encoded.type == .jpeg)
        #expect(encoded.data.count <= ImageEncoder.maxBytes)
    }
}
