// Settings > Import's progress while an import runs (Views/Settings/SettingsDataSection.swift): a bar,
// "Importing 120 of 340 notes", the folder it's in, a time estimate once there's enough to go on, and Stop (what's
// imported stays). The web's section shows the same (apps/web/src/components/views/settings/ImportProgress.tsx):
// a 6 pt bar on the sunken surface filled in the heading colour, the lines in the footnote style ("progress").
#if os(macOS) || os(iOS)
import SwiftUI
import FoleviDesign

struct ImportProgressView: View {
    let progress: ImportProgress?
    let clock: ImportClock?
    let one: String
    let many: String
    /// What it's doing before there's a count ("Finding your notes in Apple Notes…").
    var status: String = ""
    var stopping = false
    var onStop: (() -> Void)?
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        // The estimate moves on between pages too.
        TimelineView(.periodic(from: .now, by: 1)) { context in
            VStack(alignment: .leading, spacing: 8) {
                bar
                HStack(alignment: .top, spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        ForEach(Self.lines(progress: progress, clock: clock, one: one, many: many, status: status, stopping: stopping, now: context.date.timeIntervalSince1970), id: \.self) { SText($0, "progress", lines: 1) }
                    }
                    .accessibilityElement(children: .combine)
                    Spacer(minLength: 0)
                    if let onStop { SButton("Stop", action: onStop).disabled(stopping) }
                }
            }
        }
        .padding(.top, 12)
    }

    private var bar: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                RoundedRectangle(cornerRadius: 3, style: .continuous).fill(SettingsColor.v("color-surface-sunken", scheme))
                RoundedRectangle(cornerRadius: 3, style: .continuous)
                    .fill(SettingsColor.v("color-heading", scheme))
                    .frame(width: geo.size.width * (progress?.fraction ?? 0))
                    .animation(.easeOut(duration: 0.3), value: progress?.fraction ?? 0)
            }
        }
        .frame(height: 6)
        .accessibilityElement()
        .accessibilityLabel("Importing \(many)")
        .accessibilityValue(progress.map { "\($0.done) of \($0.total)" } ?? "")
        .accessibilityAddTraits(.updatesFrequently)
    }

    /// The lines under the bar: the count (or what it's doing), the folder, the time left.
    static func lines(progress: ImportProgress?, clock: ImportClock?, one: String, many: String, status: String, stopping: Bool, now: Double) -> [String] {
        if stopping { return ["Stopping after this one…"] }
        guard let p = progress, p.total > 0 else { return status.isEmpty ? [] : [status] }
        var out = [p.countText(one: one, many: many)]
        if let f = p.folder, !f.isEmpty { out.append("In \(f)") }
        if let left = ImportProgress.timeLeftText(clock?.remaining(total: p.total, at: now)) { out.append(left) }
        return out
    }
}
#endif
