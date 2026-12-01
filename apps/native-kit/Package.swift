// swift-tools-version: 6.2
// FoleviKit: the Swift shared by Folevi for iPhone, iPad and Mac (docs/NATIVE_APP_PLAN.md section 6.1).
// apps/ios (App.xcodeproj, a local package reference) and apps/mac (project.yml) both use it.
//
//   FoleviEngine   the bridge to the web engine in the Page View: protocol envelope, generated models
//                  (Generated/, scripts/engine-codegen.mjs), EngineClient, observable list and value stores
//   FoleviDesign   tokens (Generated/Tokens.swift from `pnpm tokens`), the bundled fonts, and the components
//
// Later packages add their targets here (FoleviBridgeHost N1, FoleviServices N0b, FoleviScreens N7+,
// FoleviPhone N5, FoleviMac N8); the owner of this file (N0) merges them.
import PackageDescription

let strict: [SwiftSetting] = [
    .enableUpcomingFeature("ExistentialAny"),
]

let package = Package(
    name: "FoleviKit",
    defaultLocalization: "en",
    platforms: [.iOS(.v26), .macOS(.v26)],
    products: [
        .library(name: "FoleviEngine", targets: ["FoleviEngine"]),
        .library(name: "FoleviDesign", targets: ["FoleviDesign"]),
        .library(name: "FoleviScreens", targets: ["FoleviScreens"]),
        .library(name: "FoleviMac", targets: ["FoleviMac"]),
        .library(name: "FoleviPhone", targets: ["FoleviPhone"]),
        .library(name: "FoleviEngineDemo", targets: ["FoleviEngineDemo"]),
        .library(name: "FoleviMenuBarNote", targets: ["FoleviMenuBarNote"]),
        .library(name: "FoleviDiagnostics", targets: ["FoleviDiagnostics"]),
        .library(name: "FoleviCrashReporter", targets: ["FoleviCrashReporter"]),
    ],
    // Sentry for crash, error, hang and light performance reports (FoleviCrashReporter only), at an exact version.
    dependencies: [
        .package(url: "https://github.com/getsentry/sentry-cocoa", exact: "9.36.0"),
    ],
    targets: [
        .target(
            name: "FoleviEngine",
            swiftSettings: strict
        ),
        .target(
            name: "FoleviDesign",
            resources: [.copy("Resources/Fonts")],
            swiftSettings: strict
        ),
        .target(
            name: "FoleviScreens",
            dependencies: ["FoleviEngine", "FoleviDesign"],
            swiftSettings: strict
        ),
        // N8: the Mac app's native frame (split view, sidebar, tab strip, top bar, frame model). Its SwiftUI views
        // are the iPad's wide layout too (I7: IPadFrameView, Platform.swift's UIKit stand-ins); the AppKit
        // controllers (FrameViews, SidebarViewController, TabStripView, Menus) stay Mac only.
        .target(
            name: "FoleviMac",
            dependencies: ["FoleviEngine", "FoleviDesign", "FoleviScreens", "FoleviEngineDemo", "FoleviDiagnostics"],
            exclude: ["Demo"],
            swiftSettings: strict
        ),
        // The scripted demo engine (sample notes, folders, tags, tasks; no account, no web export) for tests,
        // previews and screenshots. Its files stay in FoleviMac/Demo; FoleviMac re-exports it. Folevi Core
        // (apps/mac) uses it for its demo mode and tests.
        .target(
            name: "FoleviEngineDemo",
            dependencies: ["FoleviEngine"],
            path: "Sources/FoleviMac/Demo",
            swiftSettings: strict
        ),
        // The iPhone and iPad frame (docs/IOS_REBUILD_PLAN.md, I0 and I1): the web's phone layout drawn natively.
        // Used by the iOS app only: its UIKit pieces compile to nothing on macOS (#if os(iOS)).
        .target(
            name: "FoleviPhone",
            dependencies: ["FoleviEngine", "FoleviDesign", "FoleviScreens", "FoleviDiagnostics"],
            swiftSettings: strict
        ),
        // The Mac menu bar note (a panel after the owner's app Notlet: glass chrome, pin, window mode, screenshots,
        // around Folevi's own editor on a real note): AppKit and SwiftUI, Mac only; the Mac app hands it the note's
        // page, its place and its menus (MenuBarNoteHost).
        .target(
            name: "FoleviMenuBarNote",
            dependencies: ["FoleviDesign"],
            swiftSettings: strict
        ),
        // Crash reports, the part with no Sentry in it: the per-device switch ("Send crash reports", UserDefaults
        // `folevi.crashReports`), the scrubber that keeps note text out of every report, and the release and
        // environment names. Settings (FoleviMac, FoleviPhone) show the switch from here.
        .target(
            name: "FoleviDiagnostics",
            swiftSettings: strict
        ),
        // Starts and stops Sentry by the switch, with the scrubber as beforeSend and beforeBreadcrumb. Only the
        // apps (apps/mac, apps/ios) link it, so the shared screens and their tests never carry Sentry.
        .target(
            name: "FoleviCrashReporter",
            dependencies: ["FoleviDiagnostics", .product(name: "Sentry", package: "sentry-cocoa")],
            swiftSettings: strict
        ),
        .testTarget(
            name: "FoleviDiagnosticsTests",
            dependencies: ["FoleviDiagnostics"],
            swiftSettings: strict
        ),
        .testTarget(
            name: "FoleviMenuBarNoteTests",
            dependencies: ["FoleviMenuBarNote"],
            exclude: ["__Snapshots__"],
            swiftSettings: strict
        ),
        .testTarget(
            name: "FoleviMacTests",
            dependencies: ["FoleviMac", "FoleviEngine"],
            exclude: ["__Snapshots__"],
            swiftSettings: strict
        ),
        .testTarget(
            name: "FoleviPhoneTests",
            dependencies: ["FoleviPhone", "FoleviScreens", "FoleviDesign"],
            swiftSettings: strict
        ),
        .testTarget(
            name: "FoleviEngineTests",
            dependencies: ["FoleviEngine"],
            swiftSettings: strict
        ),
        .testTarget(
            name: "FoleviDesignTests",
            dependencies: ["FoleviDesign"],
            exclude: ["__Snapshots__"],
            swiftSettings: strict
        ),
        .testTarget(
            name: "FoleviScreensTests",
            dependencies: ["FoleviScreens", "FoleviEngine", "FoleviDesign", "FoleviPhone", "FoleviMac"],
            exclude: ["__Snapshots__"],
            swiftSettings: strict
        ),
    ],
    swiftLanguageModes: [.v6]
)
