// Pieces the web's views share, as Folevi for Mac draws them (from "more.*" styles): the empty state
// (components/ui/EmptyState.tsx, size "page"), the facts row under the glass bar (ViewChrome's header: a
// view's subtitle and actions), and the bare Select trigger those rows carry.
#if os(macOS) || os(iOS)
#if os(macOS)
import AppKit
#else
import UIKit
#endif
import SwiftUI
import FoleviDesign
import FoleviEngine

/// `<EmptyState>` at page size: an icon in a soft tile, a Spectral title, a muted line and a fainter hint.
struct MoreEmptyState: View {
    let icon: WebIcon?
    let title: String
    var message: String? = nil
    var hint: String? = nil
    /// The one thing to do about it, a button under the words (the Mac).
    var action: (title: String, run: () -> Void)? = nil
    @Environment(\.colorScheme) private var scheme
    @Environment(\.nativeChrome) private var chrome
    /// The width the empty state is offered: on a phone it's narrower than the web's box.
    @State private var available: CGFloat = .infinity

    var body: some View {
        let box = moreStyle("more.empty", scheme)
        let tile = moreStyle("more.empty.tile", scheme)
        let t = moreStyle("more.empty.title", scheme)
        let b = moreStyle("more.empty.body", scheme)
        let h = moreStyle("more.review.empty.hint", scheme)
        // The lines are broken for the web's box, or for the screen where it's narrower (the owner, 28 November 2026:
        // on a phone the fixed lines made Reviews 48 pt wider than the screen, and its facts row ran off the side).
        let inner = min(box.width, available) - box.padding.left - box.padding.right
        VStack(spacing: 0) {
            if let icon {
                WebIconView(icon, size: 19, strokeWidth: 1.9)
                    .foregroundStyle(tile.color.color)
                    .frame(width: tile.width, height: tile.height)
                    .background(RoundedRectangle(cornerRadius: tile.radius, style: .circular).fill(tile.background.color))
                    .padding(.bottom, tile.margin.bottom)
            }
            // (Under the Mac's native look the heading is a section title, not a page title.)
            WebPrettyText(title, style: chrome != nil ? .role(.title3, weight: 600) : t.text, alignment: .center, wrap: .balance, width: inner).foregroundStyle(t.color.color)
            if let message {
                WebPrettyText(message, style: b.text, alignment: .center, width: inner).foregroundStyle(b.color.color).padding(.top, b.margin.top)
            }
            if let hint {
                WebPrettyText(hint, style: h.text, alignment: .center, width: inner).foregroundStyle(h.color.color).padding(.top, h.margin.top)
            }
            if let action { WebButton(action.title, action: action.run).padding(.top, 20) }
        }
        .padding(box.padding.edgeInsets)
        .frame(maxWidth: box.width)
        .frame(maxWidth: .infinity)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { available = $0 }
    }
}

/// A page whose list hasn't arrived: a quiet block where it goes, or, once the engine says why it can't come, that. (On
/// the Mac the block was the page's own white, so a page that never loaded was a title over nothing.)
struct PageWaiting: View {
    let error: EngineError?
    let radius: CGFloat
    let height: CGFloat
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        #if os(macOS)
        if let error {
            MoreEmptyState(icon: .cloudOff, title: "This page didn’t load", message: error.message)
        } else {
            RoundedRectangle(cornerRadius: radius, style: .continuous).fill(moreVar("glass-hover", scheme)).frame(height: height)
                .accessibilityLabel("Loading")
        }
        #else
        RoundedRectangle(cornerRadius: radius, style: .circular).fill(moreVar("color-surface", scheme)).frame(height: height).padding(.top, 24)
        #endif
    }
}

/// ViewChrome's facts row: the view's subtitle on the left (muted), its actions on the right.
struct WebFactsRow<Actions: View>: View {
    /// The page's title, shown in the Mac's native look (the web's view names it in its glass bar).
    var title: String? = nil
    let subtitle: String?
    /// The actions as the card's glass controls (CardItems.swift) on the Mac's native look, and what they show.
    var card: [CardGroup] = []
    var cardKey = ""
    @ViewBuilder let actions: () -> Actions
    @Environment(\.colorScheme) private var scheme
    @Environment(\.nativeChrome) private var chrome
    @Environment(\.cardSlot) private var slot
    /// Under the iPhone's own bar: the phone's 16 pt margin, as its large title has.
    @Environment(\.screenUnderPhoneBar) private var underPhoneBar

    var body: some View {
        if slot != nil, title != nil {
            // The Mac's native look: the facts after the title and the actions in the card's glass controls.
            Color.clear.frame(height: 8)
                .cardItems(key: "\(subtitle ?? "")|\(cardKey)") { CardItems(subtitle: subtitle, trailing: card) }
        } else {
            row
        }
    }

    private var row: some View {
        let row = moreStyle("more.review.header", scheme)
        let sub = moreStyle("more.review.subtitle", scheme)
        return HStack(spacing: row.gap) {
            if chrome != nil, title != nil {
                // The Mac's native look: the page's title is the toolbar's (HIG toolbars); its facts stay.
                Text(verbatim: subtitle ?? "").font(NativeLook.body).lineLimit(1).foregroundStyle(NativeLook.secondary)
            } else {
                Text(verbatim: subtitle ?? "").webText(sub.text).lineLimit(1).foregroundStyle(sub.color.color)
            }
            Spacer(minLength: 0)
            HStack(spacing: 6) { actions() }
        }
        .padding(.horizontal, underPhoneBar ? 16 : row.padding.left + row.margin.left)
        .frame(height: chrome != nil && title != nil ? 52 : row.height)
        .padding(.top, chrome != nil && title != nil ? 8 : 0)
    }
}

/// A bare `<Select className="h-8 text-subheadline">` trigger: the chosen label and a chevron, opening a
/// Folevi-drawn menu of the options (the chosen one checked).
struct WebBareSelect: View {
    let label: String
    let options: [(id: String, title: String)]
    let selected: String
    let onSelect: @MainActor (String) -> Void
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        let s = moreStyle("more.review.select", scheme)
        let l = moreStyle("more.review.select.label", scheme)
        let c = moreStyle("more.review.select.chevron", scheme)
        WebMenuButton(select: true, entries: {
            options.map { o in WebMenuEntry(.item(o.title, checked: o.id == selected, id: o.id)) { onSelect(o.id) } }
        }) {
            HStack(spacing: s.gap) {
                Text(verbatim: label).webText(l.text).lineLimit(1).foregroundStyle(l.color.color)
                WebIconView(.chevronDown, size: 14).foregroundStyle(c.color.color).opacity(c.opacity)
            }
            .frame(height: s.height)
            .contentShape(Rectangle())
        }
    }
}
#endif
