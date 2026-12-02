import type { ReactNode } from "react";
import { MONTHLY_CREDITS, PLAN_CATALOG, PRICES, STORAGE_BYTES, TRIAL_DAYS, formatPrice, sizeLabel } from "@/lib/plans";
import { COMING_SOON_NOTE, IOS_REQUIREMENT, MAC_REQUIREMENT } from "@/components/marketing/site";

/*
 * Comparison pages (/compare/<slug>). Two kinds of fact live here:
 *
 * - Folevi's side comes only from this repository: prices and limits from the plan catalog
 *   (convex/lib/plans.ts) and features from what the apps do today. The Mac, iPhone and iPad apps are free with
 *   every feature and no account, and sync through your own iCloud Drive, Dropbox or Google Drive; the web app needs a
 *   Folevi account. Android, Windows and Linux are coming soon (owner, 2026-11-28).
 * - The other product's side comes only from that company's own public pages. Every competitor fact names
 *   its sources (`sources` on the row, listed on the page with links) and the day it was checked
 *   (`checked`, YYYY-MM-DD). Anything that couldn't be confirmed on an official page is left out. No
 *   third-party reviews, ratings, rankings or user counts.
 *
 * Re-check every competitor fact when you change `checked`, and change `updated` with any edit to a page.
 */

/** The day the competitor facts below were checked against each company's own pages. */
export const COMPARE_CHECKED = "2026-12-02";

export type CompareSource = { id: string; title: string; url: string; checked: string };

type FoleviRowKey =
  | "price"
  | "account"
  | "files"
  | "selfhost"
  | "paid"
  | "ai"
  | "offline"
  | "platforms"
  | "collaboration"
  | "publish"
  | "databases"
  | "encryption"
  | "vault"
  | "export"
  | "import"
  | "history";

export type CompareRow = {
  key: FoleviRowKey;
  /** The other product's value, as a plain sentence or phrase. */
  them: string;
  /** Ids of the sources (in `sources`) that support `them`. */
  sources: string[];
};

export type Competitor = {
  slug: string;
  /** The product's name as its maker writes it. */
  name: string;
  /** Names for the trademark line ("Notion is a trademark of its owner."). */
  trademarks: string[];
  /** <title>, used as-is (it already names Folevi). Under 60 characters. */
  title: string;
  /** Meta description, 140 to 160 characters. */
  description: string;
  h1: string;
  /** One or two sentences under the title: fair to the other product. */
  intro: string;
  /** One line for the /compare cards. */
  summary: string;
  updated: string;
  rows: CompareRow[];
  /** Who should pick Folevi: one line each. */
  pickFolevi: string[];
  /** Who should pick the other product: one line each. */
  pickThem: string[];
  /** How to move notes across, in a sentence or two. */
  switching: ReactNode;
  faq: Array<{ q: string; a: string }>;
  sources: CompareSource[];
};

const src = (id: string, title: string, url: string): CompareSource => ({ id, title, url, checked: COMPARE_CHECKED });
const gb = sizeLabel;
const p = (cents: number) => formatPrice(cents);
const VERSION_DAYS = PLAN_CATALOG.personal_free.entitlements.versionHistoryDays;

/** Folevi's column. Every value comes from the plan catalog or from what the apps do today. */
export const FOLEVI_ROWS: Record<FoleviRowKey, { label: string; value: string }> = {
  price: {
    label: "Free plan",
    value: `The Mac, iPhone and iPad apps are free, with every feature and no limit on notes. Folevi Cloud Free has ${gb(STORAGE_BYTES.free)} and ${MONTHLY_CREDITS.free} AI credits a month.`,
  },
  account: { label: "No account needed", value: "Yes, in the Mac, iPhone and iPad apps. The web app needs a Folevi account." },
  files: {
    label: "Where notes sync",
    value: "The free apps sync through your own iCloud Drive, Dropbox or Google Drive, any folder, or your own Folevi Server (Early Beta), or stay on one device. Folevi Cloud syncs every app, the web included.",
  },
  selfhost: { label: "Self-hosting", value: "Folevi Server, free to run on Linux or a Synology NAS (Early Beta)" },
  paid: {
    label: "Paid plans",
    value: `Folevi Cloud: Core ${p(PRICES.core.month)}, Pro ${p(PRICES.pro.month)} or Pro AI ${p(PRICES.pro_ai.month)} a month, or ${p(PRICES.core.year)}, ${p(PRICES.pro.year)} or ${p(PRICES.pro_ai.year)} a year`,
  },
  ai: {
    label: "AI",
    value: "Foli AI, with monthly credits or free with your own OpenAI, Anthropic or Google key. Apple's on-device model on Mac, iPhone and iPad. You can turn it off.",
  },
  offline: { label: "Offline", value: "Yes, in every app, the web app included" },
  platforms: { label: "Apps", value: `Native apps for Mac (${MAC_REQUIREMENT}), iPhone and iPad (${IOS_REQUIREMENT}), and the web app. Every app can sign in to a Folevi Server you run (Early Beta). ${COMING_SOON_NOTE}` },
  collaboration: { label: "Working together", value: "Workspaces with roles, folder sharing, comments and live presence. Guests are free." },
  publish: { label: "Publish to the web", value: "Four page themes, an optional password and expiry date, and view counts" },
  databases: { label: "Databases", value: "Table, board, gallery and calendar views, with formulas and charts" },
  encryption: {
    label: "End-to-end encryption",
    value: "Opt-in on every Folevi Cloud plan. The free apps can encrypt your synced library with a passphrase.",
  },
  vault: { label: "Password vault", value: "Vault: passwords, files and notes, end-to-end encrypted" },
  export: { label: "Export", value: "A page as Markdown, HTML or PDF, or everything as a ZIP" },
  import: { label: "Import", value: "Notion, Evernote, Apple Notes (Mac app), Obsidian vaults, Markdown, Word, HTML and CSV" },
  history: { label: "Version history", value: `${VERSION_DAYS} days on every plan` },
};

const importHere = "In Folevi, open Settings → Import & export and choose the files, the folder or a ZIP of them.";

export const COMPETITORS: Competitor[] = [
  {
    slug: "notion",
    name: "Notion",
    trademarks: ["Notion"],
    title: "Folevi vs Notion: a Notion alternative with free apps",
    description: "Looking for a Notion alternative? Folevi has docs, tasks and databases in free Mac, iPhone and iPad apps that sync through your own iCloud Drive or Dropbox.",
    h1: "Folevi vs Notion",
    intro: "Notion is a workspace for docs, wikis and databases, with apps on every major platform. Folevi does docs, tasks and databases too, in free native apps that need no account.",
    summary: "Team databases everywhere, or free native apps that sync through your own cloud.",
    updated: COMPARE_CHECKED,
    rows: [
      { key: "price", them: "$0, with uploads up to 5 MB per file and up to 10 guests", sources: ["pricing"] },
      { key: "account", them: "No. You sign in with a Notion account, on mobile too.", sources: ["login", "mobile"] },
      { key: "paid", them: "Plus $10 and Business $20 per member a month, billed yearly. Enterprise is custom.", sources: ["pricing"] },
      { key: "ai", them: "Notion AI as a limited trial on Free and Plus, included on Business. Extra credits on Business and Enterprise, $10 per 1,000 a month.", sources: ["pricing", "credits"] },
      { key: "offline", them: "In the desktop and mobile apps, not in a browser. On Free you choose the pages to download.", sources: ["offline"] },
      { key: "platforms", them: "Web, Mac, Windows, iOS and Android", sources: ["desktop", "mobile", "web"] },
      { key: "collaboration", them: "Presence, comments, guests and permission levels from Full access to Can view", sources: ["sharing"] },
      { key: "publish", them: "Notion Sites. A custom domain is $8 a month billed yearly, or $10 billed monthly.", sources: ["sites", "pricing"] },
      { key: "databases", them: "Table, board, timeline, calendar, list, gallery and chart views", sources: ["views"] },
      { key: "encryption", them: "AES-256 at rest and TLS 1.2 or higher in transit", sources: ["security"] },
      { key: "export", them: "A page as PDF, HTML or Markdown, databases as CSV, or a whole workspace", sources: ["export"] },
      { key: "history", them: "7 days on Free, 30 on Plus and 90 on Business", sources: ["pricing"] },
    ],
    pickFolevi: [
      "You want free Mac, iPhone and iPad apps with no account, synced through your own iCloud Drive, Dropbox or Google Drive.",
      "You want to work offline in the browser as well as in the apps.",
      "You want end-to-end encryption and a password Vault next to your notes.",
      "You want to host your notes yourself on Folevi Server.",
    ],
    pickThem: [
      "Your team works from databases with timeline and chart views.",
      "You need SAML single sign-on, SCIM or an audit log.",
      "You need Windows or Android apps today.",
    ],
    switching: <p>In Notion, export your workspace as Markdown & CSV. {importHere} Pages keep their nesting, links between them still work, and databases come in as tables.</p>,
    faq: [
      { q: "Is Folevi a good Notion alternative?", a: "For docs, wikis, tasks and simple databases, yes. If your team depends on Notion’s timeline and chart views or its enterprise controls, Notion does more there." },
      { q: "Can I use Folevi without an account?", a: "Yes. The Mac, iPhone and iPad apps are free with no account, and your notes sync through your own iCloud Drive, Dropbox or Google Drive. Notion needs an account." },
      { q: "Can I import my Notion workspace?", a: "Yes. Export it from Notion as Markdown & CSV and import the ZIP in Settings → Import & export. Databases come in as tables." },
    ],
    sources: [
      src("pricing", "Notion: Pricing", "https://www.notion.com/pricing"),
      src("login", "Notion Help: Log in and out of Notion", "https://www.notion.com/help/log-in-and-out"),
      src("mobile", "Notion Help: Notion for mobile", "https://www.notion.com/help/notion-for-mobile"),
      src("credits", "Notion Help: What are Notion credits?", "https://www.notion.com/help/what-are-notion-credits"),
      src("offline", "Notion Help: Use Notion pages offline", "https://www.notion.com/help/use-pages-offline"),
      src("desktop", "Notion: Download for desktop", "https://www.notion.com/desktop"),
      src("web", "Notion Help: Notion for web", "https://www.notion.com/help/notion-for-web"),
      src("sharing", "Notion Help: Sharing and permissions", "https://www.notion.com/help/sharing-and-permissions"),
      src("sites", "Notion Help: Public pages and web publishing", "https://www.notion.com/help/public-pages-and-web-publishing"),
      src("views", "Notion Help: Views, filters, sorts and groups", "https://www.notion.com/help/views-filters-and-sorts"),
      src("security", "Notion: Security and compliance", "https://www.notion.com/security"),
      src("export", "Notion Help: Export your content", "https://www.notion.com/help/export-your-content"),
    ],
  },
  {
    slug: "obsidian",
    name: "Obsidian",
    trademarks: ["Obsidian"],
    title: "Folevi vs Obsidian: an Obsidian alternative, ready to go",
    description: "An Obsidian alternative with linked notes, tasks and databases built in. Folevi's free Mac, iPhone and iPad apps sync through iCloud Drive or Dropbox.",
    h1: "Folevi vs Obsidian",
    intro: "Obsidian keeps your notes as Markdown files on your device and is free to use, with plugins to shape it. Folevi is free in its Mac, iPhone and iPad apps too, with tasks, databases and Foli AI built in.",
    summary: "Markdown and plugins, or a workspace that’s ready when you open it.",
    updated: COMPARE_CHECKED,
    rows: [
      { key: "price", them: "Free for any use, including work. An optional commercial license is $50 per user a year.", sources: ["license", "pricing"] },
      { key: "account", them: "Yes. No sign-up required.", sources: ["pricing"] },
      { key: "files", them: "Markdown files in a vault folder. Sync with Obsidian Sync, or iCloud between iOS and macOS, Syncthing or Git.", sources: ["storage", "syncnotes"] },
      { key: "paid", them: "Sync Standard $5 or Plus $10 a month ($4 or $8 billed yearly). Publish $10 a site a month ($8 yearly).", sources: ["sync", "pricing"] },
      { key: "ai", them: "No AI assistant among the core plugins. The Web Clipper’s Interpreter can use a model with your own key.", sources: ["plugins", "interpreter"] },
      { key: "offline", them: "Yes. The vault is a folder on your device.", sources: ["storage"] },
      { key: "platforms", them: "Mac, Windows, Linux, iOS and Android", sources: ["download"] },
      { key: "collaboration", them: "Shared vaults through Sync, up to 20 people, each with a Sync plan", sources: ["collaborate"] },
      { key: "publish", them: "Obsidian Publish, with a custom domain", sources: ["pricing", "domains"] },
      { key: "databases", them: "Bases, a core plugin with views of your notes’ properties", sources: ["plugins"] },
      { key: "encryption", them: "Sync is end-to-end encrypted (AES-256) by default", sources: ["syncsecurity"] },
      { key: "import", them: "The Importer plugin: Notion, Evernote, Apple Notes, Bear, Craft, OneNote and more", sources: ["import"] },
      { key: "history", them: "With Sync: 1 month on Standard, 12 months on Plus", sources: ["sync"] },
    ],
    pickFolevi: [
      "You want tasks, a calendar, databases and Foli AI ready the moment you open the app.",
      "You want free sync through Dropbox or Google Drive on iPhone and iPad, as well as iCloud Drive.",
      "You want a password Vault next to your notes.",
      "You want to run your own sync server with Folevi Server.",
    ],
    pickThem: [
      "You want plain Markdown files that any editor can open.",
      "You want to shape the app with community plugins and themes.",
      "You need Windows, Linux or Android apps today.",
    ],
    switching: <p>Your Obsidian vault is already a folder of Markdown files. {importHere} Images linked by a relative path come in as image blocks.</p>,
    faq: [
      { q: "Is Folevi an Obsidian alternative?", a: "Yes, if you want linked notes, tasks and databases in native apps with nothing to set up. If you want plain Markdown files and community plugins, Obsidian is built for that." },
      { q: "Do I need an account to use Folevi?", a: "No. Like Obsidian, the Mac, iPhone and iPad apps need no sign-up. Your library syncs through iCloud Drive, Dropbox or Google Drive." },
      { q: "Can I import my Obsidian vault?", a: "Yes. Choose the vault folder, or a ZIP of it, in Settings → Import & export." },
    ],
    sources: [
      src("license", "Obsidian: License", "https://obsidian.md/license"),
      src("pricing", "Obsidian: Pricing", "https://obsidian.md/pricing"),
      src("storage", "Obsidian Help: How Obsidian stores data", "https://obsidian.md/help/data-storage"),
      src("syncnotes", "Obsidian Help: Sync your notes across devices", "https://obsidian.md/help/sync-notes"),
      src("sync", "Obsidian: Sync", "https://obsidian.md/sync"),
      src("plugins", "Obsidian Help: Core plugins", "https://obsidian.md/help/plugins"),
      src("interpreter", "Obsidian Help: Web Clipper Interpreter", "https://obsidian.md/help/web-clipper/interpreter"),
      src("download", "Obsidian: Download", "https://obsidian.md/download"),
      src("collaborate", "Obsidian Help: Collaborate on a shared vault", "https://obsidian.md/help/sync/collaborate"),
      src("domains", "Obsidian Help: Custom domains for Publish", "https://obsidian.md/help/publish/domains"),
      src("syncsecurity", "Obsidian Help: Sync security and privacy", "https://obsidian.md/help/sync/security"),
      src("import", "Obsidian Help: Import notes", "https://obsidian.md/help/import"),
    ],
  },
  {
    slug: "apple-notes",
    name: "Apple Notes",
    trademarks: ["Apple", "Apple Notes", "iCloud"],
    title: "Folevi vs Apple Notes: an Apple Notes alternative",
    description: "An Apple Notes alternative for Mac, iPhone and iPad with databases and tasks. Folevi is free, syncs through iCloud Drive and imports your Apple Notes.",
    h1: "Folevi vs Apple Notes",
    intro: "Apple Notes comes with every iPhone, iPad and Mac and syncs through iCloud. Folevi is also free on those devices, and adds databases, tasks with dates and a web app.",
    summary: "Built-in quick notes, or a free workspace that imports them.",
    updated: COMPARE_CHECKED,
    rows: [
      { key: "price", them: "Free on Apple devices. iCloud includes 5 GB of free storage, shared with everything in iCloud.", sources: ["icloudplus"] },
      { key: "account", them: "Yes. On My iPhone notes stay on that device.", sources: ["accounts"] },
      { key: "files", them: "iCloud, across devices signed in to the same Apple Account", sources: ["icloudnotes"] },
      { key: "paid", them: "No Notes plan. iCloud+ storage from $0.99 a month for 50 GB.", sources: ["icloudplus"] },
      { key: "ai", them: "Apple Intelligence Writing Tools, such as summaries, on supported devices", sources: ["writing"] },
      { key: "platforms", them: "iPhone, iPad, Mac, and iCloud.com in a browser", sources: ["icloudnotes"] },
      { key: "collaboration", them: "Share a note or folder to edit together. Everyone needs an Apple Account.", sources: ["share"] },
      { key: "databases", them: "Tables and checklists", sources: ["use"] },
      { key: "encryption", them: "End-to-end encrypted when Advanced Data Protection is on", sources: ["security"] },
      { key: "export", them: "PDF and Markdown", sources: ["importexport"] },
      { key: "import", them: "Markdown, text, RTF, HTML and Evernote .enex", sources: ["importexport"] },
    ],
    pickFolevi: [
      "You want databases, tasks with dates and reminders, and a calendar.",
      "You want to sync through Dropbox or Google Drive as well as iCloud Drive, or host your notes yourself.",
      "You want to publish a page to the web, with a password and an expiry date.",
      "You want Foli AI with your own OpenAI, Anthropic or Google key, or Apple’s on-device model.",
    ],
    pickThem: [
      "You want notes built into every Apple device, with nothing to install.",
      "You only need quick notes, checklists and tables.",
      "You share notes with people who already use Notes on their Apple devices.",
    ],
    switching: <p>In the Folevi Mac app, choose Import from Apple Notes in Settings. Notes come across with their folders, tags, attachments and original dates, and you can import again later without duplicates.</p>,
    faq: [
      { q: "Is Folevi an Apple Notes alternative?", a: "Yes. It’s free on Mac, iPhone and iPad like Apple Notes, and adds databases, tasks with dates, publishing and a web app." },
      { q: "Can Folevi sync through iCloud?", a: "Yes. Keep your Folevi library in iCloud Drive and it syncs across your Mac, iPhone and iPad, with no Folevi account." },
      { q: "How do I move my Apple Notes to Folevi?", a: "In the Folevi Mac app, choose Import from Apple Notes in Settings. Folders, tags, attachments and dates come across." },
    ],
    sources: [
      src("icloudplus", "Apple Support: iCloud+ plans and pricing", "https://support.apple.com/en-us/108047"),
      src("accounts", "iPhone User Guide: Add or remove accounts in Notes", "https://support.apple.com/guide/iphone/add-or-remove-accounts-iph7262fd4fe/ios"),
      src("icloudnotes", "iCloud User Guide: Set up iCloud for Notes", "https://support.apple.com/guide/icloud/set-up-notes-mm8685520792/icloud"),
      src("writing", "Mac User Guide: Use Writing Tools", "https://support.apple.com/guide/mac-help/writing-tools-write-improve-summarize-mchldcd6c260/mac"),
      src("share", "iPhone User Guide: Share notes and collaborate", "https://support.apple.com/guide/iphone/share-and-collaborate-iphe4d04f674/ios"),
      src("use", "Apple Support: Use Notes on your iPhone and iPad", "https://support.apple.com/en-us/118442"),
      src("security", "Apple Support: iCloud data security overview", "https://support.apple.com/en-us/102651"),
      src("importexport", "Notes User Guide: Import, export and print notes on Mac", "https://support.apple.com/guide/notes/import-export-and-print-notes-not201900c07/mac"),
    ],
  },
  {
    slug: "evernote",
    name: "Evernote",
    trademarks: ["Evernote"],
    title: "Folevi vs Evernote: an Evernote alternative",
    description: "An Evernote alternative with no note limit in its free Mac, iPhone and iPad apps, plus databases and end-to-end encryption. Import your .enex files into Folevi.",
    h1: "Folevi vs Evernote",
    intro: "Evernote is a note app with tasks, a calendar and AI, on every major platform. Folevi’s Mac, iPhone and iPad apps are free with no note limit, and sync through your own cloud.",
    summary: "Notes, tasks and AI on every platform, or free apps with no note limit.",
    updated: COMPARE_CHECKED,
    rows: [
      { key: "price", them: "Free plan: 50 notes, 1 notebook, 1 synced device and 1 GB", sources: ["plans"] },
      { key: "files", them: "Evernote’s servers, hosted on Google Cloud in the US", sources: ["security"] },
      { key: "paid", them: "Starter $14.99 a month or $99 a year. Advanced $24.99 a month or $249.99 a year.", sources: ["prices"] },
      { key: "ai", them: "AI Assistant, semantic search and AI meeting notes, each with an on/off switch", sources: ["v11"] },
      { key: "offline", them: "Offline notes and notebooks, on every plan", sources: ["allusers"] },
      { key: "platforms", them: "Mac, Windows, iOS, Android and web", sources: ["download"] },
      { key: "encryption", them: "AES-256 at rest and TLS in transit. In-note encryption on Mac and Windows.", sources: ["security", "plans"] },
      { key: "export", them: "ENEX, HTML and PDF", sources: ["export"] },
      { key: "history", them: "Note history and restore, on every plan", sources: ["allusers"] },
    ],
    pickFolevi: [
      "You want free apps with no limit on notes, synced through your own iCloud Drive, Dropbox or Google Drive.",
      "You want databases with table, board, gallery and calendar views.",
      "You want end-to-end encryption, a password Vault, or to host your notes yourself.",
    ],
    pickThem: [
      "You need Windows or Android apps today.",
      "You want AI meeting notes and semantic search built in.",
      "You rely on Evernote’s links to Gmail, Outlook and Slack.",
    ],
    switching: <p>Export each notebook from Evernote as an .enex file. {importHere} Each notebook becomes a folder, and images and to-dos come with the notes.</p>,
    faq: [
      { q: "Is Folevi an Evernote alternative?", a: "Yes. It has notes, tasks, a calendar and AI, and its Mac, iPhone and iPad apps are free with no limit on notes." },
      { q: "Can I import my Evernote notes?", a: "Yes. Export your notebooks as .enex files and import them in Settings → Import & export. Each notebook becomes a folder." },
      { q: "Does Folevi work without an account?", a: "Yes, in the Mac, iPhone and iPad apps. Your notes sync through your own iCloud Drive, Dropbox or Google Drive." },
    ],
    sources: [
      src("plans", "Evernote: Compare plans", "https://evernote.com/compare-plans"),
      src("prices", "Evernote Help: Introducing Starter and Advanced, FAQ", "https://help.evernote.com/hc/en-us/articles/46317642175763-Discontinuing-Evernote-Personal-Professional-Introducing-Starter-Advanced-FAQ"),
      src("security", "Evernote: Security overview", "https://evernote.com/security"),
      src("v11", "Evernote blog: Introducing Evernote v11", "https://evernote.com/en-us/blog/introducing-v11"),
      src("allusers", "Evernote blog: Fourteen top features now available for all users", "https://evernote.com/blog/14-features-for-all"),
      src("download", "Evernote: Download", "https://evernote.com/download"),
      src("export", "Evernote: How to export your notes", "https://evernote.com/learn/how-to-export-your-notes"),
    ],
  },
  {
    slug: "bear",
    name: "Bear",
    trademarks: ["Bear"],
    title: "Folevi vs Bear: a Bear notes alternative",
    description: "A Bear alternative for Mac, iPhone and iPad with databases, tasks and Foli AI. Folevi's apps are free and sync through iCloud Drive, Dropbox or Google Drive.",
    h1: "Folevi vs Bear",
    intro: "Bear is a Markdown notes app for Mac, iPhone and iPad, with sync through iCloud on Pro. Folevi’s apps for the same devices are free, sync included, and add databases and tasks.",
    summary: "A focused Markdown app, or a free workspace with sync included.",
    updated: COMPARE_CHECKED,
    rows: [
      { key: "price", them: "Free, with notes kept on one device. Sync and Bear Web need Pro.", sources: ["home"] },
      { key: "account", them: "Yes. Bear has no account of its own; sync uses your iCloud.", sources: ["privacy"] },
      { key: "files", them: "iCloud only, through CloudKit, with Pro", sources: ["privacy", "home"] },
      { key: "paid", them: "Pro $3.99 a month or $39.99 a year", sources: ["home"] },
      { key: "ai", them: "No built-in assistant. A command-line tool and MCP server let AI apps you choose work with your notes on a Mac.", sources: ["cli"] },
      { key: "platforms", them: "Mac, iPhone and iPad. Bear Web in a browser, with Pro.", sources: ["platforms", "web"] },
      { key: "databases", them: "Markdown tables", sources: ["tables"] },
      { key: "encryption", them: "Lock single notes with a password on Pro. End-to-end with Apple’s Advanced Data Protection.", sources: ["encrypt", "privacy"] },
      { key: "export", them: "Markdown, text and more for free. HTML, DOCX, PDF and ePub with Pro.", sources: ["export"] },
      { key: "import", them: "Markdown, text, RTF, HTML, Evernote .enex and more", sources: ["import"] },
    ],
    pickFolevi: [
      "You want sync at no cost, through iCloud Drive, Dropbox, Google Drive or your own Folevi Server.",
      "You want databases, tasks with dates and a calendar, and Foli AI built in.",
      "You want to share pages, comment with others and publish to the web.",
    ],
    pickThem: [
      "You want a focused Markdown notes app, and databases and tasks would be more than you need.",
      "You want your notes in Apple’s CloudKit, with no other service involved.",
    ],
    switching: <p>In Bear, export your notes as Markdown. {importHere}</p>,
    faq: [
      { q: "Is Folevi a Bear alternative?", a: "Yes. Both are made for Mac, iPhone and iPad. Folevi’s apps are free with sync included, and add databases, tasks and Foli AI." },
      { q: "Does Folevi sync through iCloud like Bear?", a: "Yes. Keep your library in iCloud Drive, or use Dropbox or Google Drive, at no cost and with no Folevi account." },
      { q: "Can I import my Bear notes?", a: "Yes. Export them from Bear as Markdown and import the files in Settings → Import & export." },
    ],
    sources: [
      src("home", "Bear: Markdown notes app for Mac, iPhone and iPad", "https://bear.app/"),
      src("privacy", "Bear FAQ: Syncing and privacy", "https://bear.app/faq/syncing-privacy/"),
      src("platforms", "Bear FAQ: Bear for web, Android and Windows", "https://bear.app/faq/what-about-bear-for-web-android-windows/"),
      src("web", "Bear blog: Hello, Bear Web", "https://blog.bear.app/2026/11/hello-bear-web/"),
      src("cli", "Bear FAQ: CLI for AI and scripting", "https://bear.app/faq/command-line-interface/"),
      src("tables", "Bear FAQ: How to use tables in Bear", "https://bear.app/faq/how-to-use-tables-in-bear/"),
      src("encrypt", "Bear FAQ: How to encrypt and lock notes", "https://bear.app/faq/how-to-encrypt-lock-notes-with-bear/"),
      src("export", "Bear FAQ: Export notes in different formats", "https://bear.app/faq/export-your-notes/"),
      src("import", "Bear FAQ: Import notes into Bear", "https://bear.app/faq/import-your-notes/"),
    ],
  },
  {
    slug: "craft",
    name: "Craft",
    trademarks: ["Craft"],
    title: "Folevi vs Craft: a Craft docs alternative",
    description: "A Craft alternative with docs, databases and AI in free Mac, iPhone and iPad apps. Folevi syncs through your own cloud and offers end-to-end encryption.",
    h1: "Folevi vs Craft",
    intro: "Craft is a docs app with collections, tasks and AI, on Apple devices, Windows, Android and the web. Folevi’s Mac, iPhone and iPad apps are free with every feature and no block limit.",
    summary: "Polished docs on every platform, or free apps with no limits.",
    updated: COMPARE_CHECKED,
    rows: [
      { key: "price", them: "Starter: 1,500 blocks, 1 GB, 25 MB per upload and about 20 AI sessions in all", sources: ["pricing"] },
      { key: "account", them: "No. Sign up with email, Apple, Google or Microsoft.", sources: ["account"] },
      { key: "files", them: "Craft’s cloud. External Locations can keep documents on your device or in a cloud such as iCloud Drive, without collaboration.", sources: ["storage"] },
      { key: "paid", them: "Plus from $4.8 a month, Family $9 a month for up to 6 people, Team $5 per member a month", sources: ["pricing"] },
      { key: "ai", them: "Built in on every plan. Your own OpenAI or Anthropic key on Mac and iOS, and on-device models.", sources: ["pricing", "byok", "models"] },
      { key: "platforms", them: "Mac, iPhone, iPad, Windows, Android and web", sources: ["platforms"] },
      { key: "collaboration", them: "Link sharing on every plan. Shared spaces on Family and Team.", sources: ["pricing"] },
      { key: "publish", them: "Unlimited published pages. Password, expiry and search indexing on Plus and up.", sources: ["pricing"] },
      { key: "databases", them: "Collections with table, gallery and kanban views", sources: ["views"] },
      { key: "encryption", them: "Encrypted at rest and in transit. Craft says it doesn’t use end-to-end encryption.", sources: ["encryption"] },
      { key: "export", them: "PDF, Markdown, Word and PNG on every plan", sources: ["pricing"] },
      { key: "history", them: "7 days on Starter, 30 on Plus", sources: ["storage"] },
    ],
    pickFolevi: [
      "You want every feature free in the Mac, iPhone and iPad apps, with no block limit.",
      "You want end-to-end encryption and a password Vault.",
      "You want to sync through Dropbox or Google Drive, or host your notes on Folevi Server.",
    ],
    pickThem: [
      "You need Windows or Android apps today.",
      "You want one plan for the family: Family covers up to 6 people.",
    ],
    switching: <p>In Craft, export your documents as Markdown. {importHere}</p>,
    faq: [
      { q: "Is Folevi a Craft alternative?", a: "Yes. Both do docs, databases, tasks and AI. Folevi’s Mac, iPhone and iPad apps are free with every feature." },
      { q: "Does Folevi have end-to-end encryption?", a: "Yes, opt-in on every Folevi Cloud plan, and the free apps can encrypt your synced library with a passphrase." },
      { q: "Can I import my Craft documents?", a: "Yes. Export them from Craft as Markdown and import the files in Settings → Import & export." },
    ],
    sources: [
      src("pricing", "Craft: Pricing", "https://www.craft.do/pricing"),
      src("account", "Craft Support: Account setup", "https://support.craft.do/en/introduction/account-setup"),
      src("storage", "Craft Support: How your data is stored", "https://support.craft.do/en/account-and-subscription/data-and-security/data-storage"),
      src("byok", "Craft Support: Connect to AI providers (BYOK)", "https://support.craft.do/en/ai-assistant/bring-your-own-key"),
      src("models", "Craft Support: Choosing AI models", "https://support.craft.do/en/ai-assistant/models"),
      src("platforms", "Craft Support: Platforms and availability", "https://support.craft.do/en/introduction/platforms"),
      src("views", "Craft Support: Collection views", "https://support.craft.do/en/organize-and-find/collections/views"),
      src("encryption", "Craft Support: Encryption and data protection", "https://support.craft.do/en/account-and-subscription/data-and-security/encryption"),
    ],
  },
  {
    slug: "anytype",
    name: "Anytype",
    trademarks: ["Anytype"],
    title: "Folevi vs Anytype: an Anytype alternative",
    description: "An Anytype alternative with a web app, Foli AI and a password Vault. Folevi's free Mac, iPhone and iPad apps sync through iCloud Drive, Dropbox or Google Drive.",
    h1: "Folevi vs Anytype",
    intro: "Anytype is a local-first, open-source workspace with end-to-end encryption on by default and a self-hosting option. Folevi can be self-hosted too, and adds a web app and Foli AI.",
    summary: "Open source and encrypted by default, or native apps, a web app and AI.",
    updated: COMPARE_CHECKED,
    rows: [
      { key: "price", them: "Free, with 100 MB of remote storage for files", sources: ["pricing"] },
      { key: "account", them: "Yes. You make a key on your device, with no email.", sources: ["privacy"] },
      { key: "files", them: "Encrypted backup on the Anytype Network, your own self-hosted network, or local only", sources: ["syncbackup"] },
      { key: "selfhost", them: "Yes, with any-sync (Docker Compose, Ansible or Puppet)", sources: ["selfhost"] },
      { key: "paid", them: "Plus $4, Pro $8 and Ultra $16 a month, with 1, 10 and 100 GB", sources: ["pricing"] },
      { key: "ai", them: "No built-in assistant in the docs. An MCP server and a local API connect AI apps.", sources: ["integrations"] },
      { key: "offline", them: "Yes, local-first, with sync over your local network", sources: ["syncbackup"] },
      { key: "platforms", them: "Mac, Windows, Linux, iOS and Android. No browser version.", sources: ["install", "faq"] },
      { key: "collaboration", them: "Shared channels with viewer, editor and admin roles", sources: ["collab"] },
      { key: "publish", them: "Publish a single object as a web page (in development)", sources: ["publish"] },
      { key: "databases", them: "Queries and collections with list, grid, calendar, kanban, gallery and graph views", sources: ["views"] },
      { key: "encryption", them: "Encrypted on your device before sync, by default", sources: ["privacy"] },
      { key: "export", them: "Markdown, PDF, HTML and Any-Block", sources: ["export"] },
    ],
    pickFolevi: [
      "You want a web app as well as native apps.",
      "You want to sync through the iCloud Drive, Dropbox or Google Drive you already have.",
      "You want Foli AI built in, with your own key or Apple’s on-device model.",
      "You want a password Vault next to your notes.",
    ],
    pickThem: [
      "You want open-source software.",
      "You want end-to-end encryption on by default.",
      "You need Windows, Linux or Android apps today.",
    ],
    switching: <p>In Anytype’s desktop app, export your objects as Markdown. {importHere}</p>,
    faq: [
      { q: "Is Folevi an Anytype alternative?", a: "Yes. Both are workspaces with databases that you can self-host. Folevi adds a web app, Foli AI and a password Vault." },
      { q: "Can I host Folevi myself?", a: "Yes. Folevi Server is free to run on Linux or a Synology NAS, in Early Beta, and every Folevi app can sign in to it." },
      { q: "Can I move from Anytype to Folevi?", a: "Yes. Export your objects from Anytype as Markdown and import them in Settings → Import & export." },
    ],
    sources: [
      src("pricing", "Anytype: Pricing", "https://anytype.io/pricing/"),
      src("privacy", "Anytype Docs: Privacy and encryption", "https://doc.anytype.io/anytype/data/privacy-and-encryption"),
      src("syncbackup", "Anytype Docs: Sync and backup", "https://doc.anytype.io/anytype/data/sync-and-backup"),
      src("selfhost", "Anytype Docs: Self-host", "https://doc.anytype.io/anytype/data/sync-and-backup/self-host.md"),
      src("integrations", "Anytype Docs: Integrations", "https://doc.anytype.io/anytype/features/integrations.md"),
      src("install", "Anytype Docs: Install", "https://doc.anytype.io/anytype/getting-started/install.md"),
      src("faq", "Anytype Docs: FAQ", "https://doc.anytype.io/anytype/resources/faq.md"),
      src("collab", "Anytype Docs: Collaboration", "https://doc.anytype.io/anytype/collaborate/collaboration.md"),
      src("publish", "Anytype Docs: Publish", "https://doc.anytype.io/anytype/collaborate/publish.md"),
      src("views", "Anytype Docs: Views", "https://doc.anytype.io/anytype/organize/views.md"),
      src("export", "Anytype Docs: Import and export", "https://doc.anytype.io/anytype/data/import-and-export"),
    ],
  },
  {
    slug: "joplin",
    name: "Joplin",
    trademarks: ["Joplin"],
    title: "Folevi vs Joplin: a Joplin alternative",
    description: "A Joplin alternative with databases, workspaces and a password Vault. Folevi's free native Mac, iPhone and iPad apps sync through iCloud Drive or Dropbox.",
    h1: "Folevi vs Joplin",
    intro: "Joplin is a free, open-source note app that syncs through Dropbox, OneDrive, Nextcloud and more. Folevi’s Mac, iPhone and iPad apps are free too, with databases and team workspaces.",
    summary: "Open source with many sync targets, or native apps with databases.",
    updated: COMPARE_CHECKED,
    rows: [
      { key: "price", them: "The app is free and open source. Joplin Cloud has a 14-day trial and no free plan.", sources: ["home", "plans"] },
      { key: "files", them: "Dropbox, OneDrive, Nextcloud, WebDAV, S3, a local folder or Joplin Cloud", sources: ["sync"] },
      { key: "selfhost", them: "Joplin Server Business, paid, from €30 per user a year", sources: ["serverbiz", "plans"] },
      { key: "paid", them: "Joplin Cloud from €2.99 a month or €28.69 a year", sources: ["plans"] },
      { key: "ai", them: "AI chat on desktop, off by default, with Joplin Cloud AI or your own OpenAI-compatible or Anthropic key", sources: ["aichat"] },
      { key: "offline", them: "Yes, offline first", sources: ["help"] },
      { key: "platforms", them: "Mac, Windows, Linux, iOS and Android, and a web app with Joplin Cloud", sources: ["install", "webapp"] },
      { key: "collaboration", them: "Share notebooks through Joplin Cloud, from the desktop app", sources: ["share"] },
      { key: "publish", them: "Publish a note with Joplin Cloud", sources: ["publish"] },
      { key: "encryption", them: "End-to-end encryption, turned on by hand", sources: ["e2ee"] },
      { key: "export", them: "JEX, raw files, HTML and PDF", sources: ["importexport"] },
      { key: "import", them: "Evernote .enex, Markdown, OneNote and HTML", sources: ["importexport"] },
      { key: "history", them: "Kept 90 days by default, shown in the desktop app", sources: ["history"] },
    ],
    pickFolevi: [
      "You want databases with table, board, gallery and calendar views.",
      "You want native Mac, iPhone and iPad apps with every feature free.",
      "You want team workspaces with comments, live presence and free guests.",
      "You want a password Vault next to your notes.",
    ],
    pickThem: [
      "You want open-source software.",
      "You sync through Nextcloud, WebDAV or S3.",
      "You need Windows, Linux or Android apps today.",
    ],
    switching: <p>In Joplin, export your notes as HTML. {importHere}</p>,
    faq: [
      { q: "Is Folevi a Joplin alternative?", a: "Yes. Both work offline and sync through a cloud you choose. Folevi adds databases, team workspaces and a password Vault." },
      { q: "Can Folevi sync through Dropbox like Joplin?", a: "Yes. The Mac, iPhone and iPad apps sync through Dropbox, Google Drive or iCloud Drive, with no Folevi account." },
      { q: "Can I import my Joplin notes?", a: "Yes. Export them from Joplin as HTML and import the files in Settings → Import & export." },
    ],
    sources: [
      src("home", "Joplin: Home", "https://joplinapp.org/"),
      src("help", "Joplin Help: What is Joplin?", "https://joplinapp.org/help/"),
      src("plans", "Joplin: Joplin Cloud plans", "https://joplinapp.org/plans/"),
      src("sync", "Joplin Help: Synchronisation", "https://joplinapp.org/help/apps/sync/"),
      src("serverbiz", "Joplin Help: Joplin Server Business", "https://joplinapp.org/help/apps/joplin_server_business"),
      src("aichat", "Joplin Help: AI chat", "https://joplinapp.org/help/apps/ai_chat"),
      src("install", "Joplin Help: Installation", "https://joplinapp.org/help/install"),
      src("webapp", "Joplin Help: Joplin web app", "https://joplinapp.org/help/apps/web"),
      src("share", "Joplin Help: Sharing a notebook with Joplin Cloud", "https://joplinapp.org/help/apps/share_notebook"),
      src("publish", "Joplin Help: Publishing a note with Joplin Cloud", "https://joplinapp.org/help/apps/publish_note"),
      src("e2ee", "Joplin Help: End-to-end encryption", "https://joplinapp.org/help/apps/sync/e2ee"),
      src("importexport", "Joplin Help: Importing and exporting", "https://joplinapp.org/help/apps/import_export"),
      src("history", "Joplin Help: Note history", "https://joplinapp.org/help/apps/note_history"),
    ],
  },
];

export const comparePath = (slug: string) => `/compare/${slug}`;

export function competitorBySlug(slug: string): Competitor | undefined {
  return COMPETITORS.find((x) => x.slug === slug);
}

/** The first and last day a set of sources was checked (the same day when they were all checked at once). */
export function checkedRange(sources: CompareSource[]): { first: string; last: string } {
  const days = sources.map((s) => s.checked).sort();
  return { first: days[0] ?? COMPARE_CHECKED, last: days[days.length - 1] ?? COMPARE_CHECKED };
}

/** The most recent day any competitor fact was checked. */
export const COMPARE_LAST_CHECKED = checkedRange(COMPETITORS.flatMap((x) => x.sources)).last;

/** "Notion is a trademark of its owner." / "Apple, Apple Notes and iCloud are trademarks of their owners." */
export function trademarkLine(names: string[]): string {
  if (names.length === 1) return `${names[0]} is a trademark of its owner.`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]} are trademarks of their owners.`;
}

/** The trial, for the closing panel. */
export const TRIAL_LINE = `The Mac, iPhone and iPad apps are free. New Folevi Cloud accounts get Pro AI free for ${TRIAL_DAYS} days, with no card.`;
