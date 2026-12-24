// Settings > About (the web's AboutSection.tsx): which Folevi this is, its version and never a build number, and the
// pages people look for about it on the website. The version lives here only; Settings has no version line at its
// foot any more (the owner, 2026-11-01). Under the links: the company that operates Folevi with its address and the
// copyright line (FoleviOperator; the owner, 2026-11-27). Under it, Crash reports: this device's "Send crash reports"
// switch (CrashReportsSwitch, the owner 2026-12-01), here because About is there with or without an account.
#if os(macOS) || os(iOS)
import SwiftUI
import FoleviDesign
import FoleviDiagnostics

struct AboutSettingsView: View {
    let model: MacSettingsModel
    @Environment(\.settingsNative) private var native

    /// The pages About links to (AboutSection.tsx ABOUT_LINKS).
    static let links: [(label: String, path: String)] = [
        ("What's new", "/changelog"),
        ("Privacy policy", "/privacy"),
        ("Terms of service", "/terms"),
        ("AI policy", "/ai-policy"),
        ("Security", "/security"),
        ("Service status", "/status"),
    ]

    var body: some View {
        VStack(alignment: .leading, spacing: MacSettingsLook.cardGap) {
            versionCard
            CrashReportsCard()
        }
    }

    private var versionCard: some View {
        SettingsCard(model.version, anchor: "about") {
            VStack(alignment: .leading, spacing: native ? MacLook.pick(0, 8) : 4) {
                ForEach(Self.links, id: \.path) { link in
                    if native {
                        // The Settings window: a row for each page, in the ink's color, its arrow saying it leaves for
                        // the website.
                        Button {
                            if let url = URL(string: "https://folevi.com\(link.path)") { model.frame.host?.frameOpenExternal(url) }
                        } label: {
                            #if os(macOS)
                            HStack(spacing: MacLook.Space.s) {
                                Text(link.label).font(MacLook.Text.body).foregroundStyle(MacLook.Colors.label)
                                Spacer(minLength: MacLook.Space.s)
                                WebIconView(.externalLink, size: 14).foregroundStyle(MacLook.Colors.secondary)
                            }
                            .padding(.horizontal, MacLook.Space.s)
                            .frame(height: 30)
                            .contentShape(Rectangle())
                            #else
                            Label(link.label, systemImage: "arrow.up.right")
                            #endif
                        }
                        #if os(macOS)
                        .buttonStyle(QuietHoverStyle(shape: AnyShape(RoundedRectangle(cornerRadius: 7, style: .continuous))))
                        // (The hover's edge a little past the words, which start where every other card's do.)
                        .padding(.horizontal, -MacLook.Space.s)
                        #else
                        .buttonStyle(.borderless)
                        #endif
                        .foleviTooltip("folevi.com\(link.path)")
                    } else {
                        SButton(link.label, icon: .externalLink, variant: .ghost, size: .sm) {
                            if let url = URL(string: "https://folevi.com\(link.path)") { model.frame.host?.frameOpenExternal(url) }
                        }
                        .fixedSize()
                    }
                }
                #if os(macOS)
                Rectangle().fill(MacLook.Colors.separator).frame(height: 1).padding(.vertical, MacLook.Space.s)
                #endif
                AboutOperatorView(native: native) { model.frame.host?.frameOpenExternal($0) }
                    .padding(.top, MacLook.pick(0, native ? 8 : 6))
            }
        }
    }
}

/// This device's "Send crash reports" switch: on by default, and Sentry follows it at once (FoleviCrashReporter).
struct CrashReportsCard: View {
    private let toggle = CrashReportsSwitch.shared

    var body: some View {
        SettingsCard("Crash reports") {
            SettingsSwitchRow(label: CrashReportsSwitch.title, hint: CrashReportsSwitch.subtitle, isOn: toggle.isOn) { on in
                toggle.set(on)
                return true
            }
            .accessibilityIdentifier("settings-crash-reports")
        }
    }
}

/// "Operated by Space Cherries LLC" (a link to its website), its postal address and "© 2026 Space Cherries LLC".
struct AboutOperatorView: View {
    let native: Bool
    let open: (URL) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 4) {
                Text("Operated by")
                #if os(macOS)
                SettingsLink(FoleviOperator.name, style: "muted") { open(FoleviOperator.website) }
                    .foleviTooltip("spacecherries.com")
                    .accessibilityIdentifier("about-operator-link")
                #else
                Button(FoleviOperator.name) { open(FoleviOperator.website) }
                    .buttonStyle(.borderless)
                    .foleviTooltip("spacecherries.com")
                    .accessibilityIdentifier("about-operator-link")
                #endif
            }
            Text(FoleviOperator.address).textSelection(.enabled)
            Text(FoleviOperator.copyright)
        }
        #if os(macOS)
        .font(MacLook.Text.small)
        .foregroundStyle(MacLook.Colors.secondary)
        #else
        .foleviFont(.footnote)
        .foregroundStyle(Folevi.color.inkMuted)
        #endif
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("about-operator")
    }
}
#endif
