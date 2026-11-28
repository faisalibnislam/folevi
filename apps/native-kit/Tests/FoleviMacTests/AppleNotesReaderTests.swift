// Import from Apple Notes (Model/AppleNotesReader.swift): what runs without Notes. The permission answers, how
// Apple Event errors read to the person, images Notes keeps as HEIC or TIFF made JPEG, and the note the Settings
// section hands the engine. How each saved attachment is made ready (its type from its bytes, pictures as JPEG
// and scaled down, big files kept for fetching, no size limit), and the progress bar's numbers. Nothing here
// talks to Notes or reads anyone's notes.
#if os(macOS)
import AppKit
import Foundation
import ImageIO
import Testing
import UniformTypeIdentifiers
import FoleviEngine
@testable import FoleviMac

@Suite struct AppleNotesReaderTests {
    @Test func permissionAnswers() {
        #expect(AppleNotesReader.access(for: 0) == .granted)
        #expect(AppleNotesReader.access(for: -1743) == .denied)
        #expect(AppleNotesReader.access(for: -1744) == .notDetermined)
        #expect(AppleNotesReader.access(for: -600) == .unavailable)
        #expect(AppleNotesReader.Access.notDetermined.rawValue == "not-determined")
    }

    @Test func appleEventErrors() {
        #expect(AppleNotesReader.failure(NSError(domain: NSOSStatusErrorDomain, code: -1743)).code == "denied")
        #expect(AppleNotesReader.failure(NSError(domain: NSOSStatusErrorDomain, code: -609)).code == "unavailable")
        #expect(AppleNotesReader.failure(NSError(domain: NSOSStatusErrorDomain, code: -1728)).code == "failed")
    }

    /// A 2×2 TIFF, as Notes may keep a scanned or pasted image.
    private func tiff() -> Data {
        let image = NSImage(size: NSSize(width: 2, height: 2))
        image.lockFocus()
        NSColor.red.setFill()
        NSRect(x: 0, y: 0, width: 2, height: 2).fill()
        image.unlockFocus()
        return image.tiffRepresentation!
    }

    @Test func imagesTheWebCantShowBecomeJPEG() throws {
        let png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
        let html = #"<div>a</div><div><img src="data:image/tiff;base64,\#(tiff().base64EncodedString())"></div><div><img src="data:image/png;base64,\#(png)"></div>"#
        let out = AppleNotesReader.webImages(html)
        #expect(!out.contains("image/tiff"))
        #expect(out.contains("data:image/jpeg;base64,"))
        #expect(out.contains("data:image/png;base64,\(png)"))
        #expect(out.hasPrefix("<div>a</div>"))
        let range = try #require(out.range(of: #"(?<=data:image/jpeg;base64,)[A-Za-z0-9+/=]+"#, options: .regularExpression))
        let b64 = String(out[range])
        #expect(NSImage(data: try #require(Data(base64Encoded: b64))) != nil)
    }

    @Test func unreadableImagesStayAsTheyAre() {
        let html = #"<img src="data:image/heic;base64,AAAA">"#
        #expect(AppleNotesReader.webImages(html) == html)
        #expect(AppleNotesReader.webImages("<div>no images</div>") == "<div>no images</div>")
    }

    @Test func theNoteTheEngineGets() {
        let ref = AppleNotesReader.NoteRef(id: "x-coredata://A/ICNote/p1", title: "Plan", folder: ["iCloud", "Work"], created: 1_700_000_000_000, modified: nil)
        let body = AppleNotesReader.Body(id: ref.id, html: "<div>Plan</div>", attachments: [
            .init(name: "a.pdf", cid: "cid:1", mime: "application/pdf", data: "AAAA"),
            .init(name: "Site", url: "https://example.com"),
            .init(name: "big.mov", error: "it’s over 512 MB"),
        ])
        #expect(DataSettings.json(ref, body) == .object([
            "id": .string(ref.id), "title": .string("Plan"), "html": .string("<div>Plan</div>"),
            "folder": .array([.string("iCloud"), .string("Work")]),
            "attachments": .array([
                .object(["name": .string("a.pdf"), "cid": .string("cid:1"), "mime": .string("application/pdf"), "data": .string("AAAA")]),
                .object(["name": .string("Site"), "url": .string("https://example.com")]),
                .object(["name": .string("big.mov"), "error": .string("it’s over 512 MB")]),
            ]),
            "created": .number(1_700_000_000_000),
        ]))
    }

    @Test func attachmentFileNames() {
        #expect(AppleNotesReader.safeFileName("Report: Q1/Q2.pdf") == "Report- Q1-Q2.pdf")
        #expect(AppleNotesReader.safeFileName("  ") == "Attachment")
        #expect(AppleNotesReader.safeFileName(".hidden") == "Attachment.hidden")
    }

    @Test func aPackageComesAsAZip() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("folevi-test-\(UUID().uuidString).pages", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }
        try Data("hello".utf8).write(to: dir.appendingPathComponent("index.xml"))
        let zip = try AppleNotesReader.zip(dir)
        #expect(zip.prefix(2) == Data("PK".utf8))
    }

    // MARK: attachments made ready

    /// A picture `width` by `height` in `type`, as ImageIO writes it (a photo Notes keeps as HEIC, a scan as TIFF).
    private func picture(_ type: UTType, width: Int = 4, height: Int = 3) throws -> Data {
        let ctx = try #require(CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue))
        ctx.setFillColor(CGColor(red: 0.2, green: 0.5, blue: 0.9, alpha: 1))
        ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
        let image = try #require(ctx.makeImage())
        let out = NSMutableData()
        let dest = try #require(CGImageDestinationCreateWithData(out, type.identifier as CFString, 1, nil))
        CGImageDestinationAddImage(dest, image, nil)
        #expect(CGImageDestinationFinalize(dest))
        return out as Data
    }

    private func tempFile(_ name: String, _ data: Data) throws -> URL {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("folevi-test-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent(name)
        try data.write(to: url)
        return url
    }

    private func size(_ jpeg: Data) -> (Int, Int) {
        let source = CGImageSourceCreateWithData(jpeg as CFData, nil)!
        let p = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as! [CFString: Any]
        return ((p[kCGImagePropertyPixelWidth] as! NSNumber).intValue, (p[kCGImagePropertyPixelHeight] as! NSNumber).intValue)
    }

    @Test func aFilesTypeComesFromItsBytes() throws {
        #expect(AppleNotesReader.sniffType(try picture(.png)) == .png)
        #expect(AppleNotesReader.sniffType(try picture(.jpeg)) == .jpeg)
        #expect(AppleNotesReader.sniffType(try picture(.tiff)) == .tiff)
        #expect(AppleNotesReader.sniffType(Data("%PDF-1.7".utf8)) == .pdf)
        #expect(AppleNotesReader.sniffType(Data([0, 0, 0, 0x20]) + Data("ftypM4A ".utf8)) == .mpeg4Audio)
        #expect(AppleNotesReader.sniffType(Data([0, 0, 0, 0x18]) + Data("ftypheic".utf8)) == .heic)
        #expect(AppleNotesReader.sniffType(Data([0, 0, 0, 0x14]) + Data("ftypqt  ".utf8)) == .quickTimeMovie)
        #expect(AppleNotesReader.sniffType(Data("hello".utf8)) == nil)
    }

    @Test func aPictureSavedWithoutAnExtensionIsStillAPicture() throws {
        let file = try tempFile("Drawing", try picture(.png))
        let ready = try AppleNotesReader.prepare(file: file, name: "Drawing", staging: nil)
        #expect(ready.mime == "image/png")
        #expect(ready.name == "Drawing")
        #expect(ready.data == (try Data(contentsOf: file)))
    }

    @Test func picturesBrowsersCantShowComeAsJPEG() throws {
        for type in [UTType.tiff, .bmp, .heic] {
            guard let data = try? picture(type) else { continue }
            let file = try tempFile("IMG_0001.\(type.preferredFilenameExtension ?? "img")", data)
            let ready = try AppleNotesReader.prepare(file: file, name: "IMG_0001.\(type.preferredFilenameExtension ?? "img")", staging: nil)
            #expect(ready.mime == "image/jpeg", "\(type)")
            #expect(ready.name == "IMG_0001.jpg")
            #expect(AppleNotesReader.sniffType(try #require(ready.data)) == .jpeg)
        }
    }

    @Test func aPictureTooBigToShowIsScaledDownToFit() throws {
        let png = try picture(.png, width: 400, height: 200)
        let shown = try #require(AppleNotesReader.webImage(png, maxPixels: 20_000, maxBytes: 10_000_000))
        #expect(shown.mime == "image/jpeg")
        let (w, h) = size(shown.data)
        #expect(w * h <= 20_000)
        #expect(w > h)
        // Within the limits, a web picture is left exactly as it is.
        #expect(AppleNotesReader.webImage(png)?.data == png)
        #expect(AppleNotesReader.webImage(Data("not a picture".utf8)) == nil)
    }

    @Test func otherFilesComeWithTheirTypeAndNoSizeLimit() throws {
        let pdf = try tempFile("Scanned Document.pdf", Data("%PDF-1.7 scan".utf8))
        let ready = try AppleNotesReader.prepare(file: pdf, name: "Scanned Document.pdf", staging: nil)
        #expect(ready.mime == "application/pdf")
        #expect(ready.size == 13)
        let audio = try tempFile("Recording.m4a", Data([0, 0, 0, 0x20]) + Data("ftypM4A ".utf8) + Data(count: 64))
        #expect(try AppleNotesReader.prepare(file: audio, name: "Recording.m4a", staging: nil).mime.hasPrefix("audio/"))
    }

    @Test func aBigFileWaitsToBeFetchedInsteadOfGoingAsBase64() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent("folevi-test-staging-\(UUID().uuidString)", isDirectory: true)
        let staging = AppleNotesStaging(root: root)
        defer { staging.discardAll() }
        let bytes = Data((0..<4096).map { UInt8($0 % 251) })
        let file = try tempFile("Video.mov", bytes)
        let ready = try AppleNotesReader.prepare(file: file, name: "Video.mov", staging: staging, stageOver: 1024)
        #expect(ready.data == nil)
        let src = try #require(ready.src)
        #expect(src.hasPrefix("app://folevi/_import/"))
        #expect(ready.size == 4096)
        let path = String(src.dropFirst("app://folevi".count))
        let kept = try #require(staging.file(forPath: path))
        #expect(try Data(contentsOf: kept) == bytes)
        #expect(!FileManager.default.fileExists(atPath: file.path))
        #expect(staging.file(forPath: "/_import/../../etc") == nil)
        #expect(staging.file(forPath: "/_files/abc") == nil)
        staging.discardAll()
        #expect(staging.file(forPath: path) == nil)
        #expect(!FileManager.default.fileExists(atPath: kept.path))
    }

    @Test func theEngineGetsEachAttachmentsIdAndAddress() {
        let ref = AppleNotesReader.NoteRef(id: "n1", title: "T", folder: ["F"], created: nil, modified: 1000)
        let body = AppleNotesReader.Body(id: "n1", html: "", attachments: [.init(name: "big.mov", id: "x-coredata://A/ICAttachment/p7", mime: "video/quicktime", src: "app://folevi/_import/abc", size: 900_000_000)])
        guard case .object(let o) = DataSettings.json(ref, body), case .array(let list)? = o["attachments"], case .object(let a)? = list.first else { Issue.record("no attachment"); return }
        #expect(a["id"] == .string("x-coredata://A/ICAttachment/p7"))
        #expect(a["src"] == .string("app://folevi/_import/abc"))
        #expect(a["size"] == .number(900_000_000))
        #expect(a["data"] == nil)
        #expect(DataSettings.json(ref) == .object(["id": .string("n1"), "title": .string("T"), "folder": .array([.string("F")]), "modified": .number(1000)]))
    }
}

@Suite struct ImportProgressTests {
    @Test func theCountLine() {
        #expect(ImportProgress(done: 119, total: 340).countText(one: "note", many: "notes") == "Importing 120 of 340 notes")
        #expect(ImportProgress(done: 0, total: 1).countText(one: "note", many: "notes") == "Importing 1 of 1 note")
        #expect(ImportProgress(done: 1199, total: 2400).countText(one: "page", many: "pages") == "Importing 1,200 of 2,400 pages")
        #expect(ImportProgress(done: 17, total: 34).fraction == 0.5)
        #expect(ImportProgress(done: 0, total: 0).fraction == 0)
    }

    @Test func theEstimateWaitsForEnoughThenFollowsThePace() {
        var clock = ImportClock(done: 0, at: 0)
        clock.step(1, at: 1)
        #expect(clock.remaining(total: 100, at: 1) == nil)
        clock.step(3, at: 3)
        #expect(clock.remaining(total: 100, at: 3) == nil)
        clock.step(6, at: 6)
        #expect(clock.remaining(total: 100, at: 6) == 94)
        #expect(ImportProgress.timeLeftText(clock.remaining(total: 100, at: 6)) == "About 2 minutes left")
        clock.step(100, at: 50)
        #expect(clock.remaining(total: 100, at: 50) == 0)
    }

    @Test func skippedNotesDontCountTowardThePace() {
        var clock = ImportClock(done: 200, at: 0)
        var t: Double = 0
        for i in 1...40 {
            t += i <= 20 ? 10 : 1
            clock.step(200 + i, at: t)
        }
        #expect(clock.remaining(total: 300, at: t) == 60)
        #expect(ImportClock(done: 200, at: 0).remaining(total: 300, at: 100) == nil)
    }

    @Test func theEstimatesWords() {
        #expect(ImportProgress.timeLeftText(nil) == nil)
        #expect(ImportProgress.timeLeftText(10) == "Less than a minute left")
        #expect(ImportProgress.timeLeftText(60) == "About 1 minute left")
        #expect(ImportProgress.timeLeftText(150) == "About 3 minutes left")
        #expect(ImportProgress.timeLeftText(70 * 60) == "About 1 hour left")
        #expect(ImportProgress.timeLeftText(3 * 3600) == "About 3 hours left")
    }

    @Test func theSummary() {
        var tally = ImportTally(unchanged: 300)
        for o in ["created", "created", "updated", "merged", "unchanged"] { tally.add(outcome: o, ok: true) }
        tally.add(outcome: nil, ok: false)
        #expect(tally == ImportTally(created: 2, updated: 2, unchanged: 301, failed: 1))
        #expect(tally.summary(total: 340, cancelled: false, locked: 3) == "Apple Notes: 2 new, 2 updated, 301 unchanged, 1 failed; 3 locked notes skipped (remove their locks in Notes to import them)")
        #expect(ImportTally(created: 5).summary(total: 45, cancelled: true, locked: 0) == "Stopped after 5 notes of 45: 5 new, 0 updated, 0 unchanged")
    }

    @Test func theLinesUnderTheBar() {
        let p = ImportProgress(done: 9, total: 40, folder: "Travel")
        var clock = ImportClock(done: 0, at: 0)
        clock.step(9, at: 9)
        #expect(ImportProgressView.lines(progress: p, clock: clock, one: "note", many: "notes", status: "", stopping: false, now: 10) == ["Importing 10 of 40 notes", "In Travel", "Less than a minute left"])
        #expect(ImportProgressView.lines(progress: nil, clock: nil, one: "note", many: "notes", status: "Finding your notes in Apple Notes…", stopping: false, now: 0) == ["Finding your notes in Apple Notes…"])
        #expect(ImportProgressView.lines(progress: p, clock: clock, one: "note", many: "notes", status: "", stopping: true, now: 10) == ["Stopping after this one…"])
    }
}
#endif
