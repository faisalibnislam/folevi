// Unified macOS 26 Liquid Glass floating panel host for Folevi:
// - Eliminates the rectangular corner-fill / square-shadow artifact caused by WindowServer's
//   borderless NSWindow shadow (`hasShadow = true`) on panels hosting NSGlassEffectView.
// - Hosts NSGlassEffectView inside a transparent PassThroughShadowCanvas with `panel.hasShadow = false`,
//   strict continuous rounded clipping on the hosted SwiftUI/WebView content, and an exterior-only
//   rounded shadow layer (cut out inside the glass rect so translucent glass is never muddied).
// - Shared by EonAccountMenu, EonSyncPopover, EonNotificationsPopover, EonCommandPalette, and QuickAddPanel.
import AppKit
import QuartzCore

@MainActor
enum EonGlassPanel {
    /// Transparent canvas padding around the visible glass card so the soft rounded shadow decays completely
    /// to 0/255 alpha before the outer panel boundary with zero clipping and zero rectangular window corners.
    static let shadowInset: CGFloat = 48

    /// Computes the outer NSPanel frame needed so the visible glass card sits at `cardFrame`.
    static func panelFrame(forCardFrame cardFrame: NSRect) -> NSRect {
        cardFrame.insetBy(dx: -shadowInset, dy: -shadowInset)
    }

    /// Computes the outer NSPanel frame needed so the visible glass card sits at `cardOrigin` with `cardSize`.
    static func panelFrame(forCardOrigin cardOrigin: NSPoint, cardSize: NSSize) -> NSRect {
        panelFrame(forCardFrame: NSRect(origin: cardOrigin, size: cardSize))
    }

    /// Returns the visible rounded glass card view inside a panel configured by `install(...)`.
    static func cardView(of panel: NSPanel?) -> NSView? {
        (panel?.contentView as? EonPassThroughGlassCanvas)?.cardView ?? panel?.contentView
    }

    /// Returns true if a mouse event occurred inside the visible rounded glass card (excluding the transparent shadow margin).
    static func isEventInsideCard(_ event: NSEvent, panel: NSPanel?) -> Bool {
        guard let panel, event.window === panel, let card = cardView(of: panel) else { return false }
        let pt = card.convert(event.locationInWindow, from: nil)
        return card.bounds.contains(pt)
    }

    /// Returns the visible glass card's frame in AppKit screen coordinates (bottom-left origin).
    static func cardScreenFrame(of panel: NSPanel?) -> NSRect? {
        guard let panel, panel.isVisible, let card = cardView(of: panel) else { return nil }
        let inWindow = card.convert(card.bounds, to: nil)
        return panel.convertToScreen(inWindow)
    }

    /// Installs `content` inside a zero-artifact macOS 26 Liquid Glass container on `panel`.
    static func install(
        content: NSView,
        in panel: NSPanel,
        cardSize: NSSize,
        cornerRadius: CGFloat,
        appearance: NSAppearance?
    ) {
        panel.isOpaque = false
        panel.backgroundColor = .clear
        // Critical on macOS 26: disable WindowServer's rectangular borderless-panel shadow so no
        // faint square corner fill or rectangular halo ever appears around NSGlassEffectView.
        panel.hasShadow = false
        panel.appearance = appearance

        let outerSize = NSSize(
            width: cardSize.width + shadowInset * 2,
            height: cardSize.height + shadowInset * 2
        )
        let canvas = EonPassThroughGlassCanvas(frame: NSRect(origin: .zero, size: outerSize))
        canvas.autoresizingMask = [.width, .height]

        let cardFrame = NSRect(x: shadowInset, y: shadowInset, width: cardSize.width, height: cardSize.height)
        let cardHost = EonGlassCardContainer(frame: cardFrame, cornerRadius: cornerRadius, inset: shadowInset)
        cardHost.autoresizingMask = [.width, .height]

        content.wantsLayer = true
        content.layer?.backgroundColor = NSColor.clear.cgColor
        content.layer?.cornerRadius = cornerRadius
        content.layer?.cornerCurve = .continuous
        content.layer?.masksToBounds = true
        content.autoresizingMask = [.width, .height]

        if #available(macOS 26.0, *) {
            let glass = NSGlassEffectView(frame: cardHost.bounds)
            glass.cornerRadius = cornerRadius
            glass.autoresizingMask = [.width, .height]
            content.frame = glass.bounds
            glass.contentView = content
            cardHost.addSubview(glass)
            cardHost.glassEffectView = glass
        } else {
            let effect = NSVisualEffectView(frame: cardHost.bounds)
            effect.material = .popover
            effect.blendingMode = .behindWindow
            effect.state = .active
            effect.wantsLayer = true
            effect.layer?.cornerRadius = cornerRadius
            effect.layer?.cornerCurve = .continuous
            effect.layer?.masksToBounds = true
            effect.autoresizingMask = [.width, .height]
            content.frame = effect.bounds
            effect.addSubview(content)
            cardHost.addSubview(effect)
        }

        canvas.cardView = cardHost
        canvas.addSubview(cardHost)
        panel.contentView = canvas
    }

    /// Replaces the hosted content inside an already-configured glass panel (used by QuickAddPanel).
    static func replaceContent(_ content: NSView, in panel: NSPanel, cornerRadius: CGFloat) {
        guard let cardHost = cardView(of: panel) as? EonGlassCardContainer else { return }
        content.wantsLayer = true
        content.layer?.backgroundColor = NSColor.clear.cgColor
        content.layer?.cornerRadius = cornerRadius
        content.layer?.cornerCurve = .continuous
        content.layer?.masksToBounds = true
        content.autoresizingMask = [.width, .height]

        if #available(macOS 26.0, *), let glass = cardHost.glassEffectView as? NSGlassEffectView {
            content.frame = glass.bounds
            glass.contentView = content
        } else if let effect = cardHost.subviews.first {
            for old in effect.subviews { old.removeFromSuperview() }
            content.frame = effect.bounds
            effect.addSubview(content)
        }
    }
}

/// Transparent full-panel canvas that passes through pointer events outside the visible glass card.
@MainActor
final class EonPassThroughGlassCanvas: NSView {
    weak var cardView: NSView?

    override var isOpaque: Bool { false }

    override init(frame frameRect: NSRect) {
        super.init(frame: frameRect)
        wantsLayer = true
        layer?.backgroundColor = NSColor.clear.cgColor
        layer?.masksToBounds = false
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not from a nib") }

    override func hitTest(_ point: NSPoint) -> NSView? {
        guard let cardView, cardView.frame.contains(point) else { return nil }
        return super.hitTest(point)
    }
}

/// Hosts the rounded glass card plus an exterior-only continuous rounded shadow (cut out inside the card
/// via an even-odd mask so the translucent glass interior is never darkened or muddied).
@MainActor
final class EonGlassCardContainer: NSView {
    let cornerRadius: CGFloat
    let shadowInset: CGFloat
    weak var glassEffectView: NSView?

    private let exteriorShadowLayer = CALayer()
    private let exteriorShadowMask = CAShapeLayer()
    private let hairlineBorderLayer = CAShapeLayer()
    private var lastRenderKey: (size: CGSize, dark: Bool, fallback: Bool)?

    override var isOpaque: Bool { false }

    init(frame frameRect: NSRect, cornerRadius: CGFloat, inset: CGFloat) {
        self.cornerRadius = cornerRadius
        self.shadowInset = inset
        super.init(frame: frameRect)
        wantsLayer = true
        layer?.backgroundColor = NSColor.clear.cgColor
        layer?.masksToBounds = false

        exteriorShadowLayer.backgroundColor = NSColor.clear.cgColor
        exteriorShadowLayer.masksToBounds = false
        exteriorShadowLayer.zPosition = -10
        exteriorShadowLayer.shouldRasterize = false
        exteriorShadowMask.fillRule = .evenOdd
        exteriorShadowLayer.mask = exteriorShadowMask
        layer?.addSublayer(exteriorShadowLayer)

        hairlineBorderLayer.fillColor = NSColor.clear.cgColor
        hairlineBorderLayer.lineWidth = 0.5
        hairlineBorderLayer.isHidden = true
        layer?.addSublayer(hairlineBorderLayer)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) { fatalError("not from a nib") }

    override func layout() {
        super.layout()
        updateShadowAndBorder()
    }

    override func viewDidChangeEffectiveAppearance() {
        super.viewDidChangeEffectiveAppearance()
        updateShadowAndBorder()
    }

    private func updateShadowAndBorder() {
        let b = bounds
        guard b.width > 1, b.height > 1 else { return }

        let isDark = effectiveAppearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
        let needsFallbackBorder = (glassEffectView == nil)
        let key = (size: b.size, dark: isDark, fallback: needsFallbackBorder)
        if let prev = lastRenderKey, prev.size == key.size, prev.dark == key.dark, prev.fallback == key.fallback {
            return
        }
        lastRenderKey = key

        let cardPath = CGPath(roundedRect: b, cornerWidth: cornerRadius, cornerHeight: cornerRadius, transform: nil)

        CATransaction.begin()
        CATransaction.setDisableActions(true)

        // Exterior-only soft elevation shadow: mask cuts out the card interior via even-odd rule so
        // translucent glass stays 100% pure while the perimeter gets a crisp, rounded Apple shadow.
        exteriorShadowLayer.frame = b
        exteriorShadowLayer.shadowPath = cardPath
        exteriorShadowLayer.shadowColor = NSColor.black.cgColor
        exteriorShadowLayer.shadowOpacity = isDark ? 0.42 : 0.14
        exteriorShadowLayer.shadowRadius = isDark ? 16 : 13
        exteriorShadowLayer.shadowOffset = CGSize(width: 0, height: -5)

        let maskPath = CGMutablePath()
        maskPath.addRect(b.insetBy(dx: -shadowInset, dy: -shadowInset))
        maskPath.addPath(cardPath)
        exteriorShadowMask.frame = b
        exteriorShadowMask.path = maskPath

        // On macOS 26+, NSGlassEffectView renders its own continuous specular glass rim; only draw
        // a fallback hairline stroke when using NSVisualEffectView on older macOS releases.
        hairlineBorderLayer.isHidden = !needsFallbackBorder
        if needsFallbackBorder {
            hairlineBorderLayer.frame = b
            let strokeRect = b.insetBy(dx: 0.25, dy: 0.25)
            hairlineBorderLayer.path = CGPath(
                roundedRect: strokeRect,
                cornerWidth: max(0, cornerRadius - 0.25),
                cornerHeight: max(0, cornerRadius - 0.25),
                transform: nil
            )
            hairlineBorderLayer.strokeColor = (isDark ? NSColor.white.withAlphaComponent(0.14) : NSColor.black.withAlphaComponent(0.10)).cgColor
            hairlineBorderLayer.zPosition = 999
        }

        CATransaction.commit()
    }
}
