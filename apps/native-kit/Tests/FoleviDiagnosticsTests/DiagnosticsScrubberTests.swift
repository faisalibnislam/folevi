// Crash reports carry structure, never note content (DiagnosticsScrubber): breadcrumbs, URLs, free text and contexts.
import Foundation
import Testing
@testable import FoleviDiagnostics

struct DiagnosticsScrubberTests {
    typealias Crumb = DiagnosticsScrubber.Breadcrumb

    // MARK: Breadcrumbs

    @Test(arguments: ["console", "log", "debug", "default", "query", "ui.input", "foli.ai", ""])
    func dropsCategoriesThatCanHoldText(_ category: String) {
        let crumb = Crumb(category: category, message: "My secret note about groceries", data: ["text": "buy milk"])
        #expect(DiagnosticsScrubber.breadcrumb(crumb) == nil)
    }

    @Test func keepsStructuralBreadcrumbsWithoutText() throws {
        let crumb = Crumb(category: "ui.lifecycle", type: "navigation", message: "viewDidAppear", data: [
            "screen": "Folevi.NoteViewController",
            "title": "Groceries for the week",
            "file": "Secret.md",
            "count": 3,
            "foreground": true,
        ])
        let kept = try #require(DiagnosticsScrubber.breadcrumb(crumb))
        #expect(kept.category == "ui.lifecycle")
        #expect(kept.type == "navigation")
        #expect(kept.message == "viewDidAppear")
        #expect(kept.data?["screen"] as? String == "Folevi.NoteViewController")
        #expect(kept.data?["count"] as? Int == 3)
        #expect(kept.data?["foreground"] as? Bool == true)
        #expect(kept.data?["title"] == nil)
        #expect(kept.data?["file"] == nil)
    }

    @Test func dropsAMessageWithWordsFromAStructuralBreadcrumb() throws {
        let kept = try #require(DiagnosticsScrubber.breadcrumb(Crumb(category: "navigation", message: "Opened Meeting notes")))
        #expect(kept.message == nil)
        #expect(kept.data == nil)
    }

    @Test func httpKeepsMethodStatusAndASanitizedURL() throws {
        let crumb = Crumb(category: "http", type: "http", message: "GET with body", data: [
            "method": "POST",
            "status_code": 200,
            "url": "https://user:pw@api.folevi.com/api/notes/k57abc123/Secret%20plan.md?q=secret+search#frag",
            "request_body": "{\"text\":\"note text\"}",
            "reason": "OK",
            "response_body_size": 512,
        ])
        let kept = try #require(DiagnosticsScrubber.breadcrumb(crumb))
        #expect(kept.message == nil)
        #expect(kept.data?["method"] as? String == "POST")
        #expect(kept.data?["status_code"] as? Int == 200)
        #expect(kept.data?["response_body_size"] as? Int == 512)
        #expect(kept.data?["url"] as? String == "https://api.folevi.com/api/notes/k57abc123/*")
        #expect(kept.data?["request_body"] == nil)
        #expect(kept.data?["reason"] == nil)
    }

    // MARK: URLs

    @Test func sanitizeURL() {
        #expect(DiagnosticsScrubber.sanitizeURL("https://folevi.com/search?q=private") == "https://folevi.com/search")
        #expect(DiagnosticsScrubber.sanitizeURL("https://x.convex.cloud:443/api/query") == "https://x.convex.cloud:443/api/query")
        #expect(DiagnosticsScrubber.sanitizeURL("file:///Users/me/Documents/Folevi%20Library/Diary.md") == DiagnosticsScrubber.path)
        #expect(DiagnosticsScrubber.sanitizeURL("capacitor://localhost/n/My%20Note") == "capacitor://localhost/n/*")
        #expect(DiagnosticsScrubber.sanitizeURL("data:text/plain,hello") == "data:*")
        #expect(DiagnosticsScrubber.sanitizeURL("not a url") == DiagnosticsScrubber.path)
    }

    // MARK: Free text

    @Test func redactsQuotedTextPathsFilesAndEmails() {
        let r = DiagnosticsScrubber.redact
        #expect(r("The file “Diary 2026.md” couldn’t be opened.") == "The file [redacted] couldn’t be opened.")
        #expect(r("EngineError.bridge(\"Buy milk and eggs\")") == "EngineError.bridge([redacted])")
        #expect(r("No such file at /Users/me/Documents/Notes/plan.txt") == "No such file at [path]")
        #expect(r("Could not read Secret.md now") == "Could not read [file] now")
        #expect(r("Sent to someone@example.com today") == "Sent to [email] today")
        #expect(r("GET https://api.folevi.com/api/search?q=private+thing failed") == "GET https://api.folevi.com/api/search failed")
        #expect(r("Fatal error: Index out of range") == "Fatal error: Index out of range")
        #expect(r("couldn't do it, didn't work") == "couldn't do it, didn't work")
    }

    @Test func capsLongText() {
        let long = String(repeating: "a ", count: 2000)
        #expect(DiagnosticsScrubber.redact(long).count <= DiagnosticsScrubber.maxText + 3)
    }

    @Test func identifiers() {
        #expect(DiagnosticsScrubber.isIdentifier("Folevi.NoteViewController"))
        #expect(DiagnosticsScrubber.isIdentifier("foreground"))
        #expect(!DiagnosticsScrubber.isIdentifier("Groceries list"))
        #expect(!DiagnosticsScrubber.isIdentifier("Diary.md"))
        #expect(!DiagnosticsScrubber.isIdentifier("/Users/me"))
        #expect(!DiagnosticsScrubber.isIdentifier(""))
    }

    // MARK: Contexts

    @Test func keepsOnlyStructuralContexts() throws {
        let contexts: [String: [String: Any]] = [
            "device": ["name": "Faisal's MacBook", "model": "Mac15,3"],
            "os": ["name": "macOS", "version": "27.2"],
            "app": ["app_version": "1.9.90"],
            "user info": ["NSFilePath": "/Users/me/Diary.md"],
            "note": ["title": "Secret"],
        ]
        let kept = try #require(DiagnosticsScrubber.contexts(contexts))
        #expect(Set(kept.keys) == ["device", "os", "app"])
        #expect(kept["device"]?["name"] == nil)
        #expect(kept["device"]?["model"] as? String == "Mac15,3")
        #expect(kept["os"]?["name"] as? String == "macOS")
        #expect(DiagnosticsScrubber.contexts(["custom": ["a": 1]]) == nil)
    }
}

struct DiagnosticsReleaseTests {
    @Test func dsn() {
        #expect(DiagnosticsRelease.dsn("https://abc@o1.ingest.us.sentry.io/2") == "https://abc@o1.ingest.us.sentry.io/2")
        #expect(DiagnosticsRelease.dsn("") == nil)
        #expect(DiagnosticsRelease.dsn("   ") == nil)
        #expect(DiagnosticsRelease.dsn("$(FOLEVI_SENTRY_DSN)") == nil)
        #expect(DiagnosticsRelease.dsn(nil) == nil)
        #expect(DiagnosticsRelease.dsn(42) == nil)
        #expect(DiagnosticsRelease.dsn("http://abc@example.com/1") == nil)
    }

    @Test func releaseAndEnvironment() {
        #expect(DiagnosticsRelease.releaseName(app: "mac", version: "1.9.90") == "com.folevi.mac@1.9.90")
        #expect(DiagnosticsRelease.releaseName(app: "ios", version: "1.9.90") == "com.folevi.ios@1.9.90")
        #expect(DiagnosticsRelease.environment(receiptFileName: "sandboxReceipt") == "testflight")
        #expect(DiagnosticsRelease.environment(receiptFileName: "receipt") == "production")
        #expect(DiagnosticsRelease.environment(receiptFileName: nil) == "production")
    }
}

@MainActor
struct CrashReportsSwitchTests {
    private func scratch() -> UserDefaults {
        let name = "folevi.tests.crashReports.\(UUID().uuidString)"
        let d = UserDefaults(suiteName: name)!
        d.removePersistentDomain(forName: name)
        return d
    }

    @Test func onByDefault() {
        let d = scratch()
        #expect(CrashReportsSwitch(defaults: d).isOn)
        #expect(CrashReportsSwitch.isOn(in: d))
    }

    @Test func turningOffIsStoredAndHeard() {
        let d = scratch()
        let toggle = CrashReportsSwitch(defaults: d)
        var heard: [Bool] = []
        toggle.onChange { heard.append($0) }
        toggle.set(false)
        toggle.set(false)
        #expect(!toggle.isOn)
        #expect(d.object(forKey: CrashReportsSwitch.defaultsKey) as? Bool == false)
        #expect(!CrashReportsSwitch.isOn(in: d))
        #expect(CrashReportsSwitch(defaults: d).isOn == false)
        toggle.set(true)
        #expect(heard == [false, true])
    }
}
