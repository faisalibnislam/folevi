// "Saves to": a small picker under the button instead of a menu as tall as the screen (the owner, 28 November 2026:
// "with filter and everything, much smaller ... user might have 100 of folders"). A search field that has the keyboard
// at once, the spaces as tabs, then a short scrolling list: Recent and the space's Drafts and folders, or, once
// something is typed, the folders of every space that match with where each one is. ↑ ↓ move, Return picks, Esc closes.
import FoleviDesign
import SwiftUI

struct DestinationPicker: View {
    @Environment(MenuBarNoteModel.self) private var model
    @Environment(\.colorScheme) private var scheme
    var close: () -> Void

    @State private var query: String
    init(query: String = "", close: @escaping () -> Void) {
        _query = State(initialValue: query)
        self.close = close
    }
    @State private var space: String?
    @State private var highlighted: String?
    @FocusState private var searchFocused: Bool

    static let width: CGFloat = 288
    static let listHeight: CGFloat = 248
    static let rowHeight: CGFloat = 28

    var body: some View {
        let spaces = model.spaces ?? []
        let rows = DestinationSearch.rows(spaces: spaces, space: space ?? model.destination.space, query: query, recents: model.recentDestinations)
        VStack(spacing: 0) {
            searchField(rows)
            line
            if query.isEmpty, spaces.count > 1 {
                spaceTabs(spaces)
                line
            }
            if model.spaces == nil {
                status(model.spacesError.map { "Couldn't list the folders: \($0)" } ?? "Loading folders…")
            } else if rows.isEmpty {
                status(query.isEmpty ? "No folders here yet." : "No folders match “\(query)”.")
            } else {
                list(rows)
            }
        }
        .frame(width: Self.width)
        .onAppear {
            space = model.destination.space
            searchFocused = true
            model.refreshDestinations()
        }
        .onChange(of: query) { highlighted = nil }
        .onChange(of: space) { highlighted = nil }
    }

    private var line: some View {
        Rectangle().fill(webColor("color-line", scheme, Color.primary.opacity(0.1))).frame(height: 1)
    }

    private func searchField(_ rows: [DestinationRow]) -> some View {
        HStack(spacing: 8) {
            QNIcon(.search, size: 14).foregroundStyle(webColor("color-ink-faint", scheme, .secondary))
            TextField("Search folders", text: $query)
                .textFieldStyle(.plain)
                .font(QNStyle.label)
                .focused($searchFocused)
                .onKeyPress(.downArrow) { move(1, rows); return .handled }
                .onKeyPress(.upArrow) { move(-1, rows); return .handled }
                .onKeyPress(.return) {
                    let pick = rows.first { $0.id == highlighted && $0.enabled } ?? (query.isEmpty ? nil : rows.first { $0.enabled })
                    if let pick { choose(pick) }
                    return .handled
                }
                .onKeyPress(.escape) { close(); return .handled }
                .accessibilityLabel("Search folders")
            if !query.isEmpty {
                Button { query = "" } label: { QNIcon(.x, size: 12) }
                    .buttonStyle(.plain)
                    .foregroundStyle(webColor("color-ink-faint", scheme, .secondary))
                    .accessibilityLabel("Clear the search")
            }
        }
        .padding(.horizontal, 12)
        .frame(height: 36)
    }

    /// The spaces side by side (scrolling sideways when there are many): Personal and each workspace.
    private func spaceTabs(_ spaces: [NoteSpace]) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 4) {
                ForEach(spaces) { s in
                    let on = s.id == (space ?? model.destination.space)
                    Button { space = s.id } label: {
                        HStack(spacing: 6) {
                            SpaceMark(space: s, name: s.markName ?? s.name, size: 14)
                            Text(s.name).font(QNStyle.meta).lineLimit(1)
                        }
                        .padding(.horizontal, 8)
                        .frame(height: 24)
                        .foregroundStyle(webColor(on ? "color-heading" : "color-ink-muted", scheme, .primary))
                        .background(Capsule().fill(on ? webColor("glass-hover", scheme, Color.primary.opacity(0.08)) : .clear))
                        .contentShape(Capsule())
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(s.canEdit ? s.name : "\(s.name), view only")
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .padding(.horizontal, 8)
        }
        .frame(height: 34)
    }

    private func list(_ rows: [DestinationRow]) -> some View {
        let current = model.destination
        let height = min(Self.listHeight, listContentHeight(rows))
        return ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(rows.enumerated()), id: \.element.id) { index, row in
                        if query.isEmpty, let section = row.section, index == 0 || rows[index - 1].section != section {
                            Text(section)
                                .font(QNStyle.meta)
                                .foregroundStyle(webColor("color-ink-faint", scheme, .secondary))
                                .lineLimit(1)
                                .padding(.horizontal, 12)
                                .padding(.top, index == 0 ? 6 : 10)
                                .padding(.bottom, 2)
                                .accessibilityAddTraits(.isHeader)
                        }
                        rowView(row, current: current).id(row.id)
                    }
                }
                .padding(.vertical, 4)
            }
            .frame(height: height)
            .onChange(of: highlighted) { _, id in if let id { proxy.scrollTo(id) } }
        }
    }

    private func listContentHeight(_ rows: [DestinationRow]) -> CGFloat {
        var headers = 0
        if query.isEmpty {
            for (i, r) in rows.enumerated() where r.section != nil && (i == 0 || rows[i - 1].section != r.section) { headers += 1 }
        }
        return CGFloat(rows.count) * Self.rowHeight + CGFloat(headers) * 26 + 8
    }

    private func rowView(_ row: DestinationRow, current: NoteDestination) -> some View {
        let picked = row.destination.space == current.space && row.destination.folderId == current.folderId
        let indent = query.isEmpty && row.section != "Recent" ? CGFloat(min(row.depth, 6)) * 14 : 0
        return DestinationRowView(row: row, picked: picked, highlighted: highlighted == row.id, indent: indent) { choose(row) }
            .onHover { if $0 { highlighted = row.id } }
    }

    private func status(_ text: String) -> some View {
        Text(text)
            .font(QNStyle.label)
            .foregroundStyle(webColor("color-ink-faint", scheme, .secondary))
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 20)
            .padding(.horizontal, 12)
    }

    private func move(_ by: Int, _ rows: [DestinationRow]) {
        let usable = rows.filter(\.enabled)
        guard !usable.isEmpty else { return }
        let at = usable.firstIndex { $0.id == highlighted }
        let next = at.map { max(0, min(usable.count - 1, $0 + by)) } ?? (by > 0 ? 0 : usable.count - 1)
        highlighted = usable[next].id
    }

    private func choose(_ row: DestinationRow) {
        guard row.enabled else { return }
        model.choose(row.destination)
        close()
    }
}

/// One place in the picker: Drafts' tray or a folder, the name, where it is when searching, a check on the one picked.
struct DestinationRowView: View {
    let row: DestinationRow
    let picked: Bool
    let highlighted: Bool
    let indent: CGFloat
    let action: () -> Void
    @Environment(\.colorScheme) private var scheme

    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                QNIcon(row.kind == .drafts ? .inbox : .folder, size: 14)
                    .foregroundStyle(webColor("color-ink-muted", scheme, .secondary))
                Text(row.title)
                    .font(QNStyle.label)
                    .foregroundStyle(webColor("color-ink", scheme, .primary))
                    .lineLimit(1)
                    .layoutPriority(1)
                if let path = row.path {
                    Text(path)
                        .font(QNStyle.meta)
                        .foregroundStyle(webColor("color-ink-faint", scheme, .secondary))
                        .lineLimit(1)
                        .truncationMode(.head)
                }
                Spacer(minLength: 4)
                if picked { QNIcon(.check, size: 13).foregroundStyle(webColor("color-accent", scheme, .accentColor)) }
            }
            .padding(.leading, 12 + indent)
            .padding(.trailing, 12)
            .frame(height: DestinationPicker.rowHeight)
            .background(RoundedRectangle(cornerRadius: 6, style: .continuous).fill(highlighted && row.enabled ? webColor("glass-hover", scheme, Color.primary.opacity(0.07)) : .clear).padding(.horizontal, 4))
            .contentShape(Rectangle())
            .opacity(row.enabled ? 1 : 0.45)
        }
        .buttonStyle(.plain)
        .disabled(!row.enabled)
        .accessibilityLabel([row.title, row.path].compactMap { $0 }.joined(separator: ", "))
        .accessibilityAddTraits(picked ? .isSelected : [])
    }
}
