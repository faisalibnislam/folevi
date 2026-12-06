// Folevi native web typography: drops SF Pro across the entire native macOS app and uses Folevi's bundled web fonts:
// - Instrument Sans (variable weight + OpenType features cv11, ss01, ss03) for all UI text, tabs, sidebar, menus,
//   buttons, sheets, popovers, and Settings.
// - Spectral for display headings, note titles, and folder titles.
// - JetBrains Mono for monospace / code.
// - Also restores --font-sans inside WKWebView pages (overriding globals.css's [data-mac-native] -apple-system rule).
import AppKit
import CoreText
import ObjectiveC.runtime
import os
import SwiftUI
import WebKit
import FoleviDesign
import FoleviMac

public enum EonFonts {
    /// Instrument Sans UI text (matches web --font-sans with cv11, ss01, ss03 features and system glyph fallback).
    public static func sans(size: CGFloat, weight: CGFloat = 400, italic: Bool = false) -> Font {
        WebFont.swiftUIFont(.sans, size: size, weight: weight, italic: italic)
    }

    /// Spectral display text (matches web --font-display).
    public static func display(size: CGFloat, weight: CGFloat = 600, italic: Bool = false) -> Font {
        WebFont.swiftUIFont(.display, size: size, weight: weight, italic: italic)
    }

    /// JetBrains Mono code text (matches web --font-mono).
    public static func mono(size: CGFloat, weight: CGFloat = 400) -> Font {
        WebFont.swiftUIFont(.mono, size: size, weight: weight)
    }

    // Standard UI typography scale in Instrument Sans + Spectral.
    public static let small = sans(size: 11, weight: 400)
    public static let smallMedium = sans(size: 11, weight: 500)
    public static let smallStrong = sans(size: 11, weight: 600)
    public static let body = sans(size: 13, weight: 400)
    public static let bodyMedium = sans(size: 13, weight: 500)
    public static let headline = sans(size: 13, weight: 600)
    public static let title3 = display(size: 15, weight: 600)
    public static let title = display(size: 22, weight: 600)

    /// NativeChrome configured with brandText = true so FoleviDesign components keep Instrument Sans / Spectral.
    public static let brandChrome = NativeChrome(
        title: MacLook.Text.Size.title,
        title3: MacLook.Text.Size.title3,
        body: MacLook.Text.Size.body,
        small: MacLook.Text.Size.small,
        accent: MacLook.Colors.accent,
        onAccent: MacLook.Colors.onAccent,
        hover: MacLook.Colors.hover,
        dynamicType: false,
        brandText: true
    )

    /// Restores Folevi's web fonts inside WKWebView note pages when data-mac-native is set
    /// (globals.css overrides --font-sans to -apple-system under :root[data-mac-native]).
    @MainActor
    public static func webFontRestoreScript() -> WKUserScript {
        let js = """
        (function(){
          function inject(){
            if(document.getElementById('folevi-native-web-fonts')) return;
            var s=document.createElement('style');
            s.id='folevi-native-web-fonts';
            s.textContent=':root[data-mac-native]{--font-sans:var(--font-instrument-sans),"Instrument Sans",ui-sans-serif,sans-serif !important;}:root[data-mac-native] :is(aside[aria-label="Page tools"],#document-inspector) .ui-display{font-family:var(--font-display),"Spectral",Georgia,serif !important;}';
            (document.head||document.documentElement).appendChild(s);
          }
          if(document.documentElement) inject();
          document.addEventListener('DOMContentLoaded', inject, {once:true});
        })();
        """
        return WKUserScript(source: js, injectionTime: .atDocumentEnd, forMainFrameOnly: false)
    }

    /// Maps AppKit NSFont.Weight into CSS numeric weights for Instrument Sans / JetBrains Mono.
    public static func cssWeight(for weight: NSFont.Weight) -> CGFloat {
        switch weight {
        case .ultraLight: return 200
        case .thin: return 250
        case .light: return 300
        case .regular: return 400
        case .medium: return 500
        case .semibold: return 600
        case .bold: return 700
        case .heavy, .black: return 700
        default:
            let raw = weight.rawValue
            if raw >= 0.4 { return 700 }
            if raw >= 0.28 { return 600 }
            if raw >= 0.15 { return 500 }
            if raw <= -0.3 { return 300 }
            return 400
        }
    }

    // Ultra-fast integer-keyed NSFont cache (zero String/struct allocation on hot AppKit/SwiftUI layout paths).
    private static let fontCache = OSAllocatedUnfairLock<[UInt64: NSFont]>(initialState: [:])

    private static func cachedFont(familyTag: UInt64, size: CGFloat, weight: CGFloat, make: (CGFloat, CGFloat) -> CTFont) -> NSFont {
        let resolved = size > 0 ? size : 13
        // Quantize size to 0.5 pt increments and weight to integer CSS units for compact integer cache key.
        let sizeKey = UInt64((resolved * 2).rounded().clamped(to: 2...1024))
        let weightKey = UInt64(weight.rounded().clamped(to: 100...900))
        let key = (familyTag << 32) | (weightKey << 16) | sizeKey
        if let hit = fontCache.withLock({ $0[key] }) {
            return hit
        }
        let font = make(CGFloat(sizeKey) * 0.5, CGFloat(weightKey)) as NSFont
        fontCache.withLock { cache in
            if cache.count > 256 { cache.removeAll(keepingCapacity: true) }
            cache[key] = font
        }
        return font
    }

    /// Returns Instrument Sans as NSFont at the given size and CSS weight.
    public static func nsSans(size: CGFloat, weight: CGFloat = 400) -> NSFont {
        cachedFont(familyTag: 1, size: size, weight: weight) { WebFont.ctFont(.sans, size: $0, weight: $1) }
    }

    /// Returns Spectral as NSFont at the given size and CSS weight.
    public static func nsDisplay(size: CGFloat, weight: CGFloat = 600) -> NSFont {
        cachedFont(familyTag: 2, size: size, weight: weight) { WebFont.ctFont(.display, size: $0, weight: $1) }
    }

    /// Returns JetBrains Mono as NSFont at the given size and CSS weight.
    public static func nsMono(size: CGFloat, weight: CGFloat = 400) -> NSFont {
        cachedFont(familyTag: 3, size: size, weight: weight) { WebFont.ctFont(.mono, size: $0, weight: $1) }
    }

    /// Instrument Sans with equal-width (tabular) digits, for what asks for monospacedDigitSystemFont: counts,
    /// timers and columns of numbers keep their width as the digits change.
    public static func nsSansTabular(size: CGFloat, weight: CGFloat = 400) -> NSFont {
        cachedFont(familyTag: 4, size: size, weight: weight) { size, weight in
            let base = WebFont.ctFont(.sans, size: size, weight: weight) as NSFont
            let tabular = base.fontDescriptor.addingAttributes([
                .featureSettings: [[
                    NSFontDescriptor.FeatureKey.typeIdentifier: kNumberSpacingType,
                    NSFontDescriptor.FeatureKey.selectorIdentifier: kMonospacedNumbersSelector,
                ]],
            ])
            return (NSFont(descriptor: tabular, size: size) ?? base) as CTFont
        }
    }

    private nonisolated(unsafe) static var installed = false

    /// Registers Folevi's bundled web fonts and redirects AppKit's system font factories to Instrument Sans
    /// (and JetBrains Mono for monospaced system fonts) so menus, controls, dialogs, popovers, and Settings
    /// use Folevi's web typography instead of SF Pro.
    @MainActor
    public static func install() {
        _ = FoleviFonts.register()
        guard !installed else { return }
        installed = true
        NSFont.eonInstallWebFontOverrides()
    }
}

private extension NSFont {
    static func eonInstallWebFontOverrides() {
        let pairs: [(Selector, Selector)] = [
            (#selector(NSFont.systemFont(ofSize:)), #selector(NSFont.eon_systemFont(ofSize:))),
            (#selector(NSFont.boldSystemFont(ofSize:)), #selector(NSFont.eon_boldSystemFont(ofSize:))),
            (#selector(NSFont.systemFont(ofSize:weight:)), #selector(NSFont.eon_systemFont(ofSize:weight:))),
            (#selector(NSFont.monospacedSystemFont(ofSize:weight:)), #selector(NSFont.eon_monospacedSystemFont(ofSize:weight:))),
            (#selector(NSFont.monospacedDigitSystemFont(ofSize:weight:)), #selector(NSFont.eon_monospacedDigitSystemFont(ofSize:weight:))),
            (#selector(NSFont.menuFont(ofSize:)), #selector(NSFont.eon_menuFont(ofSize:))),
            (#selector(NSFont.menuBarFont(ofSize:)), #selector(NSFont.eon_menuBarFont(ofSize:))),
            (#selector(NSFont.controlContentFont(ofSize:)), #selector(NSFont.eon_controlContentFont(ofSize:))),
            (#selector(NSFont.labelFont(ofSize:)), #selector(NSFont.eon_labelFont(ofSize:))),
            (#selector(NSFont.messageFont(ofSize:)), #selector(NSFont.eon_messageFont(ofSize:))),
            (#selector(NSFont.toolTipsFont(ofSize:)), #selector(NSFont.eon_toolTipsFont(ofSize:))),
            (#selector(NSFont.preferredFont(forTextStyle:options:)), #selector(NSFont.eon_preferredFont(forTextStyle:options:))),
        ]
        for (original, replacement) in pairs {
            guard let m1 = class_getClassMethod(NSFont.self, original),
                  let m2 = class_getClassMethod(NSFont.self, replacement) else { continue }
            method_exchangeImplementations(m1, m2)
        }
    }

    @objc class func eon_systemFont(ofSize fontSize: CGFloat) -> NSFont {
        EonFonts.nsSans(size: fontSize > 0 ? fontSize : 13, weight: 400)
    }

    @objc class func eon_boldSystemFont(ofSize fontSize: CGFloat) -> NSFont {
        EonFonts.nsSans(size: fontSize > 0 ? fontSize : 13, weight: 600)
    }

    @objc class func eon_systemFont(ofSize fontSize: CGFloat, weight: NSFont.Weight) -> NSFont {
        EonFonts.nsSans(size: fontSize > 0 ? fontSize : 13, weight: EonFonts.cssWeight(for: weight))
    }

    @objc class func eon_monospacedSystemFont(ofSize fontSize: CGFloat, weight: NSFont.Weight) -> NSFont {
        EonFonts.nsMono(size: fontSize > 0 ? fontSize : 13, weight: EonFonts.cssWeight(for: weight))
    }

    @objc class func eon_monospacedDigitSystemFont(ofSize fontSize: CGFloat, weight: NSFont.Weight) -> NSFont {
        EonFonts.nsSansTabular(size: fontSize > 0 ? fontSize : 13, weight: EonFonts.cssWeight(for: weight))
    }

    @objc class func eon_menuFont(ofSize fontSize: CGFloat) -> NSFont {
        EonFonts.nsSans(size: fontSize > 0 ? fontSize : 13, weight: 400)
    }

    @objc class func eon_menuBarFont(ofSize fontSize: CGFloat) -> NSFont {
        EonFonts.nsSans(size: fontSize > 0 ? fontSize : 13, weight: 400)
    }

    @objc class func eon_controlContentFont(ofSize fontSize: CGFloat) -> NSFont {
        EonFonts.nsSans(size: fontSize > 0 ? fontSize : 13, weight: 400)
    }

    @objc class func eon_labelFont(ofSize fontSize: CGFloat) -> NSFont {
        EonFonts.nsSans(size: fontSize > 0 ? fontSize : 11, weight: 400)
    }

    @objc class func eon_messageFont(ofSize fontSize: CGFloat) -> NSFont {
        EonFonts.nsSans(size: fontSize > 0 ? fontSize : 13, weight: 400)
    }

    @objc class func eon_toolTipsFont(ofSize fontSize: CGFloat) -> NSFont {
        EonFonts.nsSans(size: fontSize > 0 ? fontSize : 11, weight: 400)
    }

    @objc class func eon_preferredFont(forTextStyle style: NSFont.TextStyle, options: [NSFont.TextStyleOptionKey: Any] = [:]) -> NSFont {
        switch style {
        case .largeTitle: return EonFonts.nsDisplay(size: 26, weight: 600)
        case .title1: return EonFonts.nsDisplay(size: 22, weight: 600)
        case .title2: return EonFonts.nsDisplay(size: 17, weight: 600)
        case .title3: return EonFonts.nsSans(size: 15, weight: 600)
        case .headline: return EonFonts.nsSans(size: 13, weight: 600)
        case .body: return EonFonts.nsSans(size: 13, weight: 400)
        case .callout: return EonFonts.nsSans(size: 12, weight: 400)
        case .subheadline: return EonFonts.nsSans(size: 11, weight: 400)
        case .footnote: return EonFonts.nsSans(size: 10, weight: 400)
        case .caption1: return EonFonts.nsSans(size: 10, weight: 400)
        case .caption2: return EonFonts.nsSans(size: 10, weight: 400)
        default: return EonFonts.nsSans(size: 13, weight: 400)
        }
    }
}

private extension CGFloat {
    func clamped(to range: ClosedRange<CGFloat>) -> CGFloat {
        Swift.min(range.upperBound, Swift.max(range.lowerBound, self))
    }
}
