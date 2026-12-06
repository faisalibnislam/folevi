// Draws the artwork for Folevi's disk image window, in folevi.com's look: the Irises cover (the site's default
// theme, art-03) blurred under a light veil, a frosted tray holding the app and Applications, a doodled arrow in
// the theme's accent, the Folevi logo, and "Drag Folevi to Applications" in Spectral with a strip of washi tape
// behind the name (the site's eyebrow tape). Small text is Instrument Sans.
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

// The window is taller than the design (which ends near y 390) so Finder's tab and status bars, which many people
// have on, never cover it.
let W: CGFloat = 640, H: CGFloat = 480
let appCenter = CGPoint(x: 180, y: 196), appsCenter = CGPoint(x: 460, y: 196)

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
let inkMuted = hex("#6B6B72")

guard let coverImage = NSImage(contentsOf: repoFile("apps/web/public/covers/\(coverId).webp")),
      let coverCG = coverImage.cgImage(forProposedRect: nil, context: nil, hints: nil) else { fail("can't read the \(coverId) cover") }
guard let logo = NSImage(contentsOf: here.appendingPathComponent("folevi-logo.svg")) else { fail("can't read folevi-logo.svg") }

// MARK: the ambient light (SiteShell's .mk-ambient: the cover blurred 56 px, saturated 1.4, under a veil)

func ambient(scale: CGFloat) -> CGImage {
    let px = CGSize(width: W * scale, height: H * scale)
    var img = CIImage(cgImage: coverCG)
    // Aspect-fill the window plus a margin, so the blur has no soft edge.
    let margin = 120 * scale
    let fill = max((px.width + margin * 2) / img.extent.width, (px.height + margin * 2) / img.extent.height)
    img = img.transformed(by: CGAffineTransform(scaleX: fill, y: fill))
    img = img.transformed(by: CGAffineTransform(translationX: -(img.extent.width - px.width) / 2, y: -(img.extent.height - px.height) / 2))
    img = img.clampedToExtent()
        .applyingGaussianBlur(sigma: 56 * scale)
        .applyingFilter("CIColorControls", parameters: [kCIInputSaturationKey: 1.4])
        .cropped(to: CGRect(origin: .zero, size: px))
    return CIContext(options: [.workingColorSpace: CGColorSpace(name: CGColorSpace.sRGB)!]).createCGImage(img, from: img.extent)!
}

// MARK: drawing

func render(scale: CGFloat, to file: String) throws {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(W * scale), pixelsHigh: Int(H * scale), bitsPerSample: 8,
                               samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    rep.size = NSSize(width: W, height: H)
    NSGraphicsContext.saveGraphicsState()
    let ctx = NSGraphicsContext(bitmapImageRep: rep)!
    let cg = ctx.cgContext
    // The cover, drawn before flipping (CG's origin is bottom-left; the blur is symmetric so it doesn't matter).
    cg.draw(ambient(scale: scale), in: CGRect(x: 0, y: 0, width: W, height: H))
    // Finder's coordinates from here: origin top-left.
    cg.translateBy(x: 0, y: H); cg.scaleBy(x: 1, y: -1)
    NSGraphicsContext.current = NSGraphicsContext(cgContext: cg, flipped: true)

    // The veil (rgb(238 238 241 / 0.7) on the site), a touch lighter so Finder's black labels read anywhere.
    NSColor(srgbRed: 244 / 255, green: 244 / 255, blue: 246 / 255, alpha: 0.76).setFill()
    NSRect(x: 0, y: 0, width: W, height: H).fill()

    // The logo, centred at the top.
    let logoH: CGFloat = 28, logoW = logoH * logo.size.width / logo.size.height
    logo.draw(in: NSRect(x: (W - logoW) / 2, y: 34, width: logoW, height: logoH), from: .zero, operation: .sourceOver,
              fraction: 1, respectFlipped: true, hints: [.interpolation: NSImageInterpolation.high.rawValue])

    // A frosted tray for the two icons (the site's glass panels: white wash, hairline, soft shadow).
    let trayRect = NSRect(x: 56, y: 96, width: W - 112, height: 200)
    let tray = NSBezierPath(roundedRect: trayRect, xRadius: 26, yRadius: 26)
    NSGraphicsContext.saveGraphicsState()
    let shadow = NSShadow()
    shadow.shadowColor = NSColor(white: 0, alpha: 0.08); shadow.shadowBlurRadius = 28; shadow.shadowOffset = NSSize(width: 0, height: -10)
    shadow.set()
    NSColor(white: 1, alpha: 0.42).setFill(); tray.fill()
    NSGraphicsContext.restoreGraphicsState()
    NSGradient(colors: [NSColor(white: 1, alpha: 0.5), NSColor(white: 1, alpha: 0.12)])!.draw(in: tray, angle: -90)
    NSColor(white: 1, alpha: 0.95).setStroke(); tray.lineWidth = 1; tray.stroke()
    let inner = NSBezierPath(roundedRect: trayRect.insetBy(dx: 0.5, dy: 0.5), xRadius: 25.5, yRadius: 25.5)
    NSColor(white: 0, alpha: 0.05).setStroke(); inner.lineWidth = 0.5; inner.stroke()

    // A doodled arrow from the app to Applications (the site's .mk-doodle strokes): one loose pen line, an open head.
    let y0 = appCenter.y - 6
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

    // "Drag Folevi to Applications" in Spectral, with washi tape behind the name.
    let font = loadFont("Spectral-Regular.ttf", size: 25)
    let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: ink, .kern: -0.45]
    let pre = NSAttributedString(string: "Drag ", attributes: attrs)
    let name = NSAttributedString(string: "Folevi", attributes: attrs)
    let post = NSAttributedString(string: " to Applications", attributes: attrs)
    // 3 pt more air either side of the name, so the tape clears its neighbours.
    let gap: CGFloat = 3
    let total = pre.size().width + name.size().width + post.size().width + gap * 2
    let ty: CGFloat = 318
    let nameX = (W - total) / 2 + pre.size().width + gap
    // The tape spans the cap height plus a little, the way the eyebrow tape pads its label.
    let baseline = ty + font.ascender
    tape(around: NSRect(x: nameX - 6, y: baseline - font.capHeight - 6, width: name.size().width + 12, height: font.capHeight + 12), cg: cg)
    pre.draw(at: CGPoint(x: (W - total) / 2, y: ty))
    name.draw(at: CGPoint(x: nameX, y: ty))
    post.draw(at: CGPoint(x: nameX + name.size().width + gap, y: ty))

    // The site's address, small and quiet.
    let foot = NSAttributedString(string: "folevi.com", attributes: [
        .font: loadFont("InstrumentSans.ttf", size: 11.5, weight: 500), .foregroundColor: inkMuted, .kern: 0.1,
    ])
    foot.draw(at: CGPoint(x: (W - foot.size().width) / 2, y: 370))

    NSGraphicsContext.restoreGraphicsState()
    try rep.representation(using: .png, properties: [:])!.write(to: outDir.appendingPathComponent(file))
}

/// A strip of washi tape (marketing.css .mk-eyebrow): a 24% wash of the accent with faint fibres, a little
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
    accent.withAlphaComponent(0.24).setFill(); p.fill()
    p.addClip()
    NSColor(white: 1, alpha: 0.12).setFill()
    for x in stride(from: r.minX + 6, to: r.maxX, by: 7) { NSRect(x: x, y: r.minY - 2, width: 1, height: r.height + 4).fill() }
    cg.restoreGState()
}

try render(scale: 1, to: "background.png")
try render(scale: 2, to: "background@2x.png")
