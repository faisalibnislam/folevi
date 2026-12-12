// The web routes the Mac frame draws natively beyond the shared screens: Help (/help), Graph (/graph), Reviews
// (/review) and a folder shared with this person (/shared/<id>). Anything else keeps the placeholder that
// names it.
#if os(macOS) || os(iOS)
import SwiftUI
import FoleviDesign
import FoleviEngine
import FoleviScreens

/// The models of these screens, kept while the window lives (as ScreenModels keeps the others).
@MainActor
final class MoreModels {
    let frame: FrameModel
    let feedback: ScreenFeedback
    private var graph: GraphModel?
    /// Reviews everywhere (key ""), or one note's (its id): a session each.
    private var reviews: [String: ReviewModel] = [:]
    private var sharedFolders: [String: SharedFolderModel] = [:]
    private var shared: SharedWithMeModel?
    private var changes: ChangesWebModel?

    func sharedModel() -> SharedWithMeModel {
        if let shared { return shared }
        let m = SharedWithMeModel(client: frame.client)
        shared = m
        return m
    }

    func changesModel() -> ChangesWebModel {
        if let changes { return changes }
        let m = ChangesWebModel(client: frame.client, feedback: feedback)
        changes = m
        return m
    }

    init(frame: FrameModel, feedback: ScreenFeedback) {
        self.frame = frame
        self.feedback = feedback
    }

    func graphModel() -> GraphModel {
        if let graph { return graph }
        let m = GraphModel(client: frame.client, feedback: feedback)
        graph = m
        return m
    }

    func reviewModel(noteId: String? = nil) -> ReviewModel {
        if let m = reviews[noteId ?? ""] { return m }
        let m = ReviewModel(client: frame.client, feedback: feedback, noteId: noteId)
        reviews[noteId ?? ""] = m
        return m
    }

    func sharedFolder(_ id: String) -> SharedFolderModel {
        if let m = sharedFolders[id] { return m }
        let m = SharedFolderModel(client: frame.client, folderId: id, feedback: feedback)
        sharedFolders[id] = m
        return m
    }

    func inviteModel(kind: InviteTokenArgs.Kind, token: String) -> InviteModel {
        let m = InviteModel(client: frame.client, kind: kind, token: token, feedback: feedback)
        let frame = self.frame
        m.onAccepted = { res in
            if let noteId = res.noteId {
                frame.open(.note(noteId), .replace)
            } else if let folderId = res.folderId {
                frame.open(.folder(folderId), .replace)
            } else if let space = res.space {
                frame.switchSpace(space)
                frame.open(.home, .replace)
            } else {
                frame.open(.home, .replace)
            }
        }
        return m
    }
}

public struct MoreScreen: View {
    /// The routes drawn here, over the content card's own fill as the web's are.
    public static func clear(_ route: FrameRoute) -> Bool {
        switch route {
        case .web(let p):
            return ["/help", "/graph", "/review", "/shared/", "/invite/", "/share-invite/", "/folder-invite/"].contains { p.hasPrefix($0) }
        case .shared, .changes: return true
        default: return false
        }
    }

    let model: FrameModel
    let more: MoreModels
    let path: String

    public var body: some View {
        // The path's own parts, without its query (Foli DNA's `/graph?note=…`).
        let head = (path.split(separator: "?").first.map(String.init) ?? path).split(separator: "/").map(String.init)
        switch head.first {
        case "help": HelpScreen(model: model)
        case "graph": GraphScreen(model: more.graphModel(), frame: model, path: path)
        case "review": ReviewScreen(model: more.reviewModel(noteId: ReviewModel.noteId(in: path)), frame: model)
        case "shared" where head.count > 1: SharedFolderScreen(model: more.sharedFolder(head[1].removingPercentEncoding ?? head[1]), frame: model)
        case "invite" where head.count > 1:
            InviteScreen(model: more.inviteModel(kind: .workspace, token: head[1].removingPercentEncoding ?? head[1])) {
                model.open(.home, .replace)
            }
        case "share-invite" where head.count > 1:
            InviteScreen(model: more.inviteModel(kind: .page, token: head[1].removingPercentEncoding ?? head[1])) {
                model.open(.home, .replace)
            }
        case "folder-invite" where head.count > 1:
            InviteScreen(model: more.inviteModel(kind: .folder, token: head[1].removingPercentEncoding ?? head[1])) {
                model.open(.home, .replace)
            }
        // Folevi's empty state, in plain words with a way back, never the raw path (MAC-65).
        default:
            WebEmptyState(icon: .circleQuestionMark, title: "This page isn't here", message: "It may have moved, or it isn't in the Mac app yet.") {
                WebButton("Go to Home", icon: .house, iconSize: 14, variant: .secondary, size: .sm) { model.open(.home, .replace) }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
    }
}
#endif
