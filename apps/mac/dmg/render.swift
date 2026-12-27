// Draws the artwork for Folevi's disk image window: the Irises cover (the site's default theme, art-03) sharp and
// full-bleed, with a paper note held on it by a strip of washi tape. The note says "Drag Folevi to Applications" in
// Spectral and holds the app, a doodled arrow in the theme's accent, and Applications. Finder draws its labels in
// black over a picture, so both icons stay on the paper.
//
//   swift render.swift <out-dir>
//
// Writes background.png and background@2x.png to out-dir. Layout constants must match settings.py.
import AppKit
import CoreImage

guard CommandLine.arguments.count >= 2 else {
    FileHandle.standardError.write("usage: render.swift <out-dir>\n".data(using: .utf8)!); exit(2)
}
let outDir = URL(fileURLWithPath: CommandLine.arguments[1])

// The note ends well above the window's bottom edge, so Finder's tab and status bars, which many people have on,
// only ever cover painting.
let W: CGFloat = 640, H: CGFloat = 480
let appCenter = CGPoint(x: 194, y: 236), appsCenter = CGPoint(x: 446, y: 236)
let note = NSRect(x: 62, y: 62, width: 516, height: 296)

// MARK: brand files, from the repo

let here = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
let repo = here.appendingPathComponent("../../..").standardizedFileURL
func repoFile(_ path: String) -> URL { repo.appendingPathComponent(path) }
func fail(_ message: String) -> Never { FileHandle.standardError.write("render.swift: \(message)\n".data(using: .utf8)!); exit(1) }

func loadFont(_ file: String, size: CGFloat, weight: CGFloat? = nil) -> NSFont {
    let url = repoFile("apps/native-kit/Sources/FoleviDesign/Resources/Fonts/\(file)")
    guard let descs = CTFontManagerCreateFontDescriptorsFromURL(url as CFURL) as? [CTFontDescriptor], var desc = descs.first else {
        fail("missing font \(url.path)")
    }
    if let weight { desc = CTFontDescriptorCreateCopyWithAttributes(desc, [kCTFontVariationAttribute: [0x7767_6874: weight]] as CFDictionary) }
    return CTFontCreateWithFontDescriptor(desc, size, nil) as NSFont
}

func hex(_ s: String) -> NSColor {
    let v = UInt32(s.trimmingCharacters(in: CharacterSet(charactersIn: "#")), radix: 16) ?? 0
    return NSColor(srgbRed: CGFloat((v >> 16) & 0xFF) / 255, green: CGFloat((v >> 8) & 0xFF) / 255, blue: CGFloat(v & 0xFF) / 255, alpha: 1)
}

// The site's default theme (heroStyles.ts: HERO_STYLES[0]) and its accent from covers.json.
let coverId = "art-03"
guard let coversData = try? Data(contentsOf: repoFile("packages/design-tokens/covers/covers.json")),
      let covers = try? JSONSerialization.jsonObject(with: coversData) as? [[String: Any]],
      let cover = covers.first(where: { $0["id"] as? String == coverId }), let accentHex = cover["accent"] as? String else {
    fail("no \(coverId) in covers.json")
}
// marketing.css: strokes are the accent 88% toward black, the tape a 24% wash of it.
let accent = hex(accentHex)
let stroke = accent.blended(withFraction: 0.12, of: .black)!
let ink = hex("#1F1F22")

guard let coverImage = NSImage(contentsOf: repoFile("apps/web/public/covers/\(coverId).webp")),
      let coverCG = coverImage.cgImage(forProposedRect: nil, context: nil, hints: nil) else { fail("can't read the \(coverId) cover") }

// MARK: the painting

/// The part of the cover behind the window: its upper two thirds, where the flowers are, filling the width.
func painting(scale: CGFloat) -> CGImage {
    let px = CGSize(width: W * scale, height: H * scale)
    let source = CIImage(cgImage: coverCG)
    let fit = px.width / source.extent.width
    let img = source.applyingFilter("CILanczosScaleTransform", parameters: [kCIInputScaleKey: fit, kCIInputAspectRatioKey: 1])
    let top = img.extent.height * 0.04
    let crop = CGRect(x: 0, y: img.extent.height - top - px.height, width: px.width, height: px.height)
    return CIContext(options: [.workingColorSpace: CGColorSpace(name: CGColorSpace.sRGB)!]).createCGImage(img, from: crop)!
}

/// One sheet of paper with a soft shadow, turned by `degrees` about its middle.
func sheet(_ r: NSRect, degrees: CGFloat, color: NSColor, shadowAlpha: CGFloat, cg: CGContext) {
    cg.saveGState()
    cg.translateBy(x: r.midX, y: r.midY); cg.rotate(by: degrees * .pi / 180); cg.translateBy(x: -r.midX, y: -r.midY)
    let path = NSBezierPath(roundedRect: r, xRadius: 10, yRadius: 10)
    // A wide shadow for the lift, then a tight one where the paper meets the canvas.
    for (blur, drop, alpha) in [(30, 14, shadowAlpha), (5, 2, shadowAlpha * 0.7)] as [(CGFloat, CGFloat, CGFloat)] {
        NSGraphicsContext.saveGraphicsState()
        let shadow = NSShadow()
        shadow.shadowColor = hex("#0B1A2E").withAlphaComponent(alpha)
        shadow.shadowBlurRadius = blur * cg.ctm.a.magnitude; shadow.shadowOffset = NSSize(width: 0, height: -drop * cg.ctm.a.magnitude)
        shadow.set(); color.setFill(); path.fill()
        NSGraphicsContext.restoreGraphicsState()
    }
    cg.restoreGState()
}

// MARK: drawing

func render(scale: CGFloat, to file: String) throws {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(W * scale), pixelsHigh: Int(H * scale), bitsPerSample: 8,
                               samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    rep.size = NSSize(width: W, height: H)
    NSGraphicsContext.saveGraphicsState()
    let ctx = NSGraphicsContext(bitmapImageRep: rep)!
    let cg = ctx.cgContext
    // The painting, drawn before flipping (CG's origin is bottom-left).
    cg.draw(painting(scale: scale), in: CGRect(x: 0, y: 0, width: W, height: H))
    // Finder's coordinates from here: origin top-left.
    cg.translateBy(x: 0, y: H); cg.scaleBy(x: 1, y: -1)
    NSGraphicsContext.current = NSGraphicsContext(cgContext: cg, flipped: true)

    // A second sheet peeking out from under the note, then the note.
    sheet(note, degrees: 1.8, color: hex("#EFEDE6"), shadowAlpha: 0.30, cg: cg)
    sheet(note, degrees: 0, color: hex("#FDFCF9"), shadowAlpha: 0.34, cg: cg)

    // The tape holding it: opaque enough to read on both the painting and the paper.
    tape(around: NSRect(x: W / 2 - 54, y: note.minY - 13, width: 108, height: 26), cg: cg)

    // A doodled arrow from the app to Applications (the site's .mk-doodle strokes): one loose pen line, an open head.
    let y0 = appCenter.y + 4
    let arrow = NSBezierPath()
    arrow.move(to: CGPoint(x: appCenter.x + 80, y: y0 + 4))
    arrow.curve(to: CGPoint(x: appsCenter.x - 82, y: y0 - 2),
                controlPoint1: CGPoint(x: appCenter.x + 118, y: y0 - 34),
                controlPoint2: CGPoint(x: appsCenter.x - 128, y: y0 - 30))
    arrow.lineWidth = 2.4; arrow.lineCapStyle = .round; arrow.lineJoinStyle = .round
    stroke.setStroke(); arrow.stroke()
    // An open head along the curve's direction at its end, one barb a little longer, as a pen would draw it.
    let tip = CGPoint(x: appsCenter.x - 82, y: y0 - 2), c2 = CGPoint(x: appsCenter.x - 128, y: y0 - 30)
    let angle = atan2(tip.y - c2.y, tip.x - c2.x)
    func barb(_ turn: CGFloat, _ length: CGFloat) -> CGPoint { CGPoint(x: tip.x + length * cos(angle + turn), y: tip.y + length * sin(angle + turn)) }
    let head = NSBezierPath()
    head.move(to: barb(.pi * 0.78, 13)); head.line(to: tip); head.line(to: barb(-.pi * 0.8, 11.5))
    head.lineWidth = 2.4; head.lineCapStyle = .round; head.lineJoinStyle = .round
    head.stroke()

    // The note's title.
    let title = NSAttributedString(string: "Drag Folevi to Applications", attributes: [
        .font: loadFont("Spectral-Regular.ttf", size: 27), .foregroundColor: ink, .kern: -0.5,
    ])
    title.draw(at: CGPoint(x: (W - title.size().width) / 2, y: 100))

    NSGraphicsContext.restoreGraphicsState()
    try rep.representation(using: .png, properties: [:])!.write(to: outDir.appendingPathComponent(file))
}

/// A strip of washi tape (the site's eyebrow tape, marketing.css .mk-eyebrow): a pale tint of the accent with faint fibres, a little
/// crooked, both ends torn in a small zigzag and the long edges wobbling a pixel or two.
func tape(around r: NSRect, cg: CGContext) {
    cg.saveGState()
    cg.translateBy(x: r.midX, y: r.midY); cg.rotate(by: -1.6 * .pi / 180); cg.translateBy(x: -r.midX, y: -r.midY)
    let tear: CGFloat = 3, nick: CGFloat = 1.2
    let top: [(CGFloat, CGFloat)] = [(0.11, nick), (0.19, nick * 0.3), (0.30, nick * 0.9), (0.42, 0), (0.55, nick), (0.66, nick * 0.4), (0.78, nick), (0.89, 0)]
    let bottom: [(CGFloat, CGFloat)] = [(0.90, 0), (0.81, nick), (0.70, nick * 0.3), (0.58, nick * 0.9), (0.46, 0), (0.34, nick), (0.23, nick * 0.2), (0.12, nick * 0.8)]
    let p = NSBezierPath()
    p.move(to: CGPoint(x: r.minX + tear, y: r.minY))
    for (fx, dy) in top { p.line(to: CGPoint(x: r.minX + r.width * fx, y: r.minY + dy)) }
    p.line(to: CGPoint(x: r.maxX - tear, y: r.minY + nick * 0.6))
    for (i, fy) in [0.16, 0.33, 0.5, 0.67, 0.84].enumerated() { p.line(to: CGPoint(x: i % 2 == 0 ? r.maxX : r.maxX - tear, y: r.minY + r.height * fy)) }
    p.line(to: CGPoint(x: r.maxX - tear, y: r.maxY - nick * 0.5))
    for (fx, dy) in bottom { p.line(to: CGPoint(x: r.minX + r.width * fx, y: r.maxY - dy)) }
    p.line(to: CGPoint(x: r.minX + tear, y: r.maxY))
    for (i, fy) in [0.84, 0.67, 0.5, 0.33, 0.16].enumerated() { p.line(to: CGPoint(x: i % 2 == 0 ? r.minX : r.minX + tear, y: r.minY + r.height * fy)) }
    p.close()
    accent.blended(withFraction: 0.62, of: .white)!.withAlphaComponent(0.86).setFill(); p.fill()
    p.addClip()
    NSColor(white: 1, alpha: 0.16).setFill()
    for x in stride(from: r.minX + 6, to: r.maxX, by: 7) { NSRect(x: x, y: r.minY - 2, width: 1, height: r.height + 4).fill() }
    cg.restoreGState()
}

try render(scale: 1, to: "background.png")
try render(scale: 2, to: "background@2x.png")
