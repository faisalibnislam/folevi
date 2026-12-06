// Sentry in Folevi for Mac and Folevi for iPhone and iPad (the owner, 2026-12-01): crashes, errors, app hangs and
// light performance tracing (10% of transactions). No session replay, screenshots, view hierarchy or profiling, no
// default PII, and every event, breadcrumb and span goes through DiagnosticsScrubber first, so no note content
// leaves the device. It runs only when Settings' "Send crash reports" is on (CrashReportsSwitch), starts and stops
// with it without a relaunch, and never in a Debug build or without a DSN.
import Foundation
import Sentry
import FoleviDiagnostics

@MainActor
public enum FoleviCrashReporter {
    public struct Configuration: Sendable {
        public var dsn: String
        public var releaseName: String
        public var dist: String?
        public var environment: String

        public init(dsn: String, releaseName: String, dist: String?, environment: String) {
            self.dsn = dsn
            self.releaseName = releaseName
            self.dist = dist
            self.environment = environment
        }
    }

    private static var configuration: Configuration?
    private static var running = false

    /// Call once, early in launch. `app`: "mac" or "ios" (the release is `com.folevi.<app>@<version>`).
    /// `environment`: "production", or "testflight" for a TestFlight build.
    public static func start(app: String, environment: String, bundle: Bundle = .main) {
        #if DEBUG
        // Local runs and tests never report.
        return
        #else
        guard configuration == nil, let dsn = DiagnosticsRelease.dsn(bundle.object(forInfoDictionaryKey: DiagnosticsRelease.dsnInfoKey)) else { return }
        let version = bundle.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.0.0"
        let build = bundle.object(forInfoDictionaryKey: "CFBundleVersion") as? String
        configuration = Configuration(dsn: dsn, releaseName: DiagnosticsRelease.releaseName(app: app, version: version), dist: build, environment: environment)
        let toggle = CrashReportsSwitch.shared
        toggle.onChange { on in on ? resume() : stop() }
        if toggle.isOn { resume() }
        #endif
    }

    /// "testflight" when the app's receipt is a sandbox receipt (a TestFlight build), else "production".
    public nonisolated static func environment(receiptURL: URL?) -> String {
        DiagnosticsRelease.environment(receiptFileName: receiptURL?.lastPathComponent)
    }

    private static func resume() {
        guard !running, let configuration else { return }
        running = true
        SentrySDK.start { options in Self.configure(options, configuration) }
    }

    private static func stop() {
        guard running else { return }
        running = false
        SentrySDK.close()
    }

    /// The options, built outside the main actor so Sentry's callbacks (called on its own queues) aren't isolated.
    nonisolated static func configure(_ options: Options, _ c: Configuration) {
        options.dsn = c.dsn
        options.releaseName = c.releaseName
        options.dist = c.dist
        options.environment = c.environment
        options.sendDefaultPii = false
        // Crashes, errors and hangs.
        options.enableCrashHandler = true
        options.enableAppHangTracking = true
        options.enableWatchdogTerminationTracking = true
        // Light performance tracing, without file or Core Data spans (their descriptions name files).
        options.tracesSampleRate = 0.1
        options.enableFileIOTracing = false
        options.enableCoreDataTracing = false
        options.enableDataSwizzling = false
        options.enableFileManagerSwizzling = false
        // No trace headers on the app's own requests (Convex, Folevi Server, signed file URLs).
        options.tracePropagationTargets = []
        // No failed-request events (their URLs and headers), no logs, metrics or profiles.
        options.enableCaptureFailedRequests = false
        options.enableLogs = false
        options.enableMetrics = false
        options.enableMetricKitRawPayload = false
        options.configureProfiling = nil
        #if os(iOS)
        options.attachScreenshot = false
        options.attachViewHierarchy = false
        options.enableUserInteractionTracing = false
        options.sessionReplay.sessionSampleRate = 0
        options.sessionReplay.onErrorSampleRate = 0
        #endif
        options.beforeBreadcrumb = { crumb in
            // Read here too: a breadcrumb made just before the switch went off.
            guard CrashReportsSwitch.isOn() else { return nil }
            return Self.scrub(crumb)
        }
        options.beforeSend = { event in
            guard CrashReportsSwitch.isOn() else { return nil }
            return Self.scrub(event)
        }
        options.beforeSendSpan = { span in Self.scrub(span) }
    }

    // MARK: Scrubbing (DiagnosticsScrubber's rules on Sentry's types)

    nonisolated static func scrub(_ crumb: Breadcrumb) -> Breadcrumb? {
        let parts = DiagnosticsScrubber.Breadcrumb(category: crumb.category, type: crumb.type, message: crumb.message, data: crumb.data)
        guard let kept = DiagnosticsScrubber.breadcrumb(parts) else { return nil }
        crumb.message = kept.message
        // Every key goes, then the kept values come back (setData(value:key:); the data setter is deprecated).
        for key in crumb.data?.keys.map({ $0 }) ?? [] { crumb.setData(value: nil, key: key) }
        for (key, value) in kept.data ?? [:] { crumb.setData(value: value, key: key) }
        return crumb
    }

    nonisolated static func scrub(_ event: Event) -> Event {
        event.user = nil
        event.serverName = nil
        event.extra = nil
        event.modules = nil
        if let message = event.message {
            event.message = SentryMessage(formatted: DiagnosticsScrubber.redact(message.formatted))
        }
        if let transaction = event.transaction { event.transaction = DiagnosticsScrubber.redact(transaction) }
        for exception in event.exceptions ?? [] {
            if let value = exception.value { exception.value = DiagnosticsScrubber.redact(value) }
            if let mechanism = exception.mechanism, let desc = mechanism.desc { mechanism.desc = DiagnosticsScrubber.redact(desc) }
        }
        if let request = event.request {
            if let url = request.url { request.url = DiagnosticsScrubber.sanitizeURL(url) }
            request.queryString = nil
            request.fragment = nil
            request.cookies = nil
            request.headers = nil
        }
        event.breadcrumbs = event.breadcrumbs?.compactMap { scrub($0) }
        event.context = DiagnosticsScrubber.contexts(event.context)
        return event
    }

    nonisolated static func scrub(_ span: any Span) -> any Span {
        if let description = span.spanDescription { span.spanDescription = DiagnosticsScrubber.redact(description) }
        for key in span.data.keys {
            if DiagnosticsScrubber.droppedSpanDataKeys.contains(key) {
                span.removeData(key: key)
            } else if DiagnosticsScrubber.urlSpanDataKeys.contains(key), let url = span.data[key] as? String {
                span.setData(value: DiagnosticsScrubber.sanitizeURL(url), key: key)
            }
        }
        return span
    }
}
