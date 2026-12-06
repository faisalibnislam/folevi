// What a crash or error report may carry (the owner, 2026-12-01): structure only, never note content. No note text,
// titles, file names, search queries or Foli AI prompts. Pure functions on plain values, so they are tested without
// Sentry (FoleviDiagnosticsTests); FoleviCrashReporter applies them in Sentry's beforeSend, beforeBreadcrumb and
// beforeSendSpan.
//
// The rules:
// - Breadcrumbs: only an allowlist of structural categories is kept (lifecycle, navigation, taps, connectivity,
//   HTTP). Console, log, debug and every other category are dropped, since their messages can hold user text. The
//   kept ones keep only numbers, booleans and identifier-like strings (class names, states).
// - HTTP: method, status and a URL with no query, fragment or credentials, and path segments that aren't plain ids
//   replaced by "*". Request bodies, headers and cookies are never kept.
// - Free text (exception values, messages, span descriptions): quoted text, paths, file names, e-mail addresses and
//   URL queries are replaced.
// - Contexts: only the SDK's structural ones (app, os, device without its name, culture, trace, gpu).
import Foundation

public enum DiagnosticsScrubber {
    /// What replaces quoted text (a title in an error message, a note's text in a Swift error's payload).
    public static let redacted = "[redacted]"
    public static let path = "[path]"
    public static let file = "[file]"
    public static let email = "[email]"
    /// The longest free text kept (after redaction).
    public static let maxText = 1000

    // MARK: Free text

    /// Replaces everything in `text` that could be a person's content: quoted text, URLs (kept as their sanitized
    /// form), file paths, file names and e-mail addresses.
    public static func redact(_ text: String) -> String {
        let ns = text as NSString
        var out = ""
        var last = 0
        for match in textPattern.matches(in: text, range: NSRange(location: 0, length: ns.length)) {
            out += ns.substring(with: NSRange(location: last, length: match.range.location - last))
            let piece = ns.substring(with: match.range)
            if match.range(withName: "url").location != NSNotFound {
                out += sanitizeURL(piece)
            } else if match.range(withName: "quoted").location != NSNotFound {
                out += redacted
            } else if match.range(withName: "email").location != NSNotFound {
                out += email
            } else if match.range(withName: "path").location != NSNotFound {
                out += path
            } else {
                out += file
            }
            last = match.range.location + match.range.length
        }
        out += ns.substring(from: last)
        if out.count > maxText { out = String(out.prefix(maxText)) + "..." }
        return out
    }

    /// A URL with only its scheme, host, port and the path segments that are plain ids; "*" stands for the rest.
    /// file: URLs become "[path]".
    public static func sanitizeURL(_ raw: String) -> String {
        guard let parts = URLComponents(string: raw), let scheme = parts.scheme?.lowercased() else { return path }
        if scheme == "file" { return path }
        if scheme == "data" || scheme == "blob" { return "\(scheme):*" }
        var out = "\(scheme)://\(parts.host ?? "")"
        if let port = parts.port { out += ":\(port)" }
        let segments = parts.percentEncodedPath.split(separator: "/", omittingEmptySubsequences: false).dropFirst()
        if !segments.isEmpty {
            out += "/" + segments.map { isPlainSegment(String($0)) ? String($0) : "*" }.joined(separator: "/")
        }
        return out
    }

    /// A string that reads as code, not words: a class name, a state, an id. No spaces, quotes, slashes or file
    /// names.
    public static func isIdentifier(_ s: String) -> Bool {
        guard !s.isEmpty, s.count <= 100 else { return false }
        guard s.unicodeScalars.allSatisfy({ identifierScalars.contains($0) }) else { return false }
        let ns = s as NSString
        return filePattern.firstMatch(in: s, range: NSRange(location: 0, length: ns.length)) == nil
    }

    // MARK: Breadcrumbs

    /// A breadcrumb's parts, as Sentry keeps them.
    public struct Breadcrumb {
        public var category: String
        public var type: String?
        public var message: String?
        public var data: [String: Any]?

        public init(category: String, type: String? = nil, message: String? = nil, data: [String: Any]? = nil) {
            self.category = category
            self.type = type
            self.message = message
            self.data = data
        }
    }

    /// The categories kept (the SDK's automatic structural breadcrumbs); every other one is dropped.
    public static let structuralCategories: Set<String> = [
        "navigation", "ui.lifecycle", "app.lifecycle", "ui.click", "touch", "device.event", "device.orientation",
        "device.connectivity", "network.event", "sentry.event", "sentry.transaction", "app.hang",
    ]
    /// The HTTP data kept: numbers and the method; the URL is sanitized.
    static let httpNumbers: Set<String> = ["status_code", "request_body_size", "response_body_size"]

    /// The breadcrumb as it may be sent, or nil to drop it.
    public static func breadcrumb(_ crumb: Breadcrumb) -> Breadcrumb? {
        if crumb.category == "http" {
            var data: [String: Any] = [:]
            for (key, value) in crumb.data ?? [:] {
                switch key {
                case "method": if let s = value as? String, isIdentifier(s) { data[key] = s }
                case "url": if let s = value as? String { data[key] = sanitizeURL(s) }
                default: if httpNumbers.contains(key), let n = number(value) { data[key] = n }
                }
            }
            return Breadcrumb(category: crumb.category, type: crumb.type, message: nil, data: data.isEmpty ? nil : data)
        }
        guard structuralCategories.contains(crumb.category) else { return nil }
        let message = crumb.message.flatMap { isIdentifier($0) ? $0 : nil }
        var data: [String: Any] = [:]
        for (key, value) in crumb.data ?? [:] {
            if let n = number(value) { data[key] = n } else if let s = value as? String, isIdentifier(s) { data[key] = s }
        }
        return Breadcrumb(category: crumb.category, type: crumb.type, message: message, data: data.isEmpty ? nil : data)
    }

    // MARK: Contexts and spans

    /// The event contexts kept (the SDK's own, about the device and the app); custom ones are dropped.
    public static let keptContexts: Set<String> = ["app", "os", "device", "culture", "trace", "gpu"]
    /// Keys dropped from the kept contexts (the device's name is often a person's name).
    public static let droppedContextKeys: [String: Set<String>] = ["device": ["name"]]

    public static func contexts(_ contexts: [String: [String: Any]]?) -> [String: [String: Any]]? {
        guard let contexts else { return nil }
        var out: [String: [String: Any]] = [:]
        for (name, values) in contexts where keptContexts.contains(name) {
            let dropped = droppedContextKeys[name] ?? []
            out[name] = values.filter { !dropped.contains($0.key) }
        }
        return out.isEmpty ? nil : out
    }

    /// Span data keys removed (a URL's query and fragment); "url" and "http.url" are sanitized.
    public static let droppedSpanDataKeys: Set<String> = ["http.query", "http.fragment", "http.request.body", "http.response.body"]
    public static let urlSpanDataKeys: Set<String> = ["url", "http.url"]

    // MARK: Patterns

    private static func number(_ value: Any) -> Any? {
        if value is Bool { return value }
        if let n = value as? NSNumber { return n }
        if value is Int || value is Double { return value }
        return nil
    }

    static func isPlainSegment(_ s: String) -> Bool {
        !s.isEmpty && s.count <= 64 && s.unicodeScalars.allSatisfy { segmentScalars.contains($0) }
    }

    private static let segmentScalars = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-")
    private static let identifierScalars = CharacterSet(charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-.:<>,")

    private static let fileExtensions = "md|markdown|txt|rtf|pdf|png|jpe?g|heic|heif|gif|webp|svg|tiff?|mov|mp4|m4a|mp3|wav|aac|zip|json|html?|csv|tsv|docx?|xlsx?|pptx?|pages|numbers|key|enex|folevi|opml|epub"

    // The URL alternative comes first so a URL is sanitized rather than read as a path.
    private static let textPattern = try! NSRegularExpression(pattern: """
        (?<url>\\b[A-Za-z][A-Za-z0-9+.\\-]*://[^\\s"'“”‘’<>]+)\
        |(?<quoted>“[^”]*”|"[^"]*"|‘[^’]*’|«[^»]*»|(?<![A-Za-z])'[^'\\n]*'(?![A-Za-z]))\
        |(?<email>[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,})\
        |(?<path>~?/[^\\s"'“”‘’]*|[^\\s"'“”‘’/]+/[^\\s"'“”‘’]*)\
        |(?<file>[^\\s"'“”‘’/]+\\.(?:\(fileExtensions))\\b)
        """, options: [.caseInsensitive])

    private static let filePattern = try! NSRegularExpression(pattern: "\\.(?:\(fileExtensions))$", options: [.caseInsensitive])
}
