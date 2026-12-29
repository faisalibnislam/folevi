import Link from "next/link";
import { CREDIT_PACKS, MONTHLY_CREDITS, PACK_VALID_MONTHS, PLAN_CATALOG, PRICES, STORAGE_BYTES, TRIAL_CREDITS, TRIAL_DAYS } from "@/lib/plans";
import { IOS_REQUIREMENT, IOS_TESTFLIGHT_NOTE, MAC_DOWNLOAD_URL, MAC_REQUIREMENT } from "../site";
import { Kbd } from "../ui";
import { BLOG_AUTHOR, Table, gb, n, p, type BlogPost } from "../blog/shared";
import { AI_POSTS } from "../blog/ai";
import { APP_POSTS } from "../blog/apps";
import { PRIVACY_POSTS } from "../blog/privacy";
import { SYNC_POSTS } from "../blog/sync";
import { WORK_POSTS } from "../blog/work";
import { AiCreditsPicture, FeaturePiece, FoliAiCard, ImportPicture, Shot, WhereNotesLive, thumb } from "../blog/pictures";
import { LockPicture } from "../features/NewPictures";
import { MeetingPicture, TodosPicture } from "../foli/pictures";
import { TitleDemo } from "../demos/TitleDemo";
import { PhoneWidgetsMock, TaskList } from "../help/figures";

export { BLOG_AUTHOR, type BlogPost } from "../blog/shared";

/*
 * The blog (/blog/<slug>). The first six posts are below; the newer ones live in components/marketing/blog/, one
 * file per topic, and are joined here. Every claim describes what Folevi does today; the code or doc it comes from
 * is named in a comment where it isn't obvious. Prices and limits come from the plan catalog. `published` and
 * `updated` are YYYY-MM-DD: the sitemap, the RSS feed and the post's structured data use them, so change `updated`
 * with the text. Bodies use the same prose styles as the Help Center (.mk-prose).
 */

const VERSION_DAYS = PLAN_CATALOG.personal_free.entitlements.versionHistoryDays;

const FIRST_POSTS: BlogPost[] = [
  {
    slug: "folevi-on-iphone-and-ipad",
    title: "Folevi for iPhone and iPad: free, with no account",
    description: "Folevi for iPhone and iPad is in TestFlight. Like the Mac app, it’s free forever with no account: your notes are files in a folder you pick.",
    excerpt: "Folevi for iPhone and iPad is in TestFlight, free and with no account. Your notes are files in a folder you pick.",
    published: "2026-11-06",
    updated: "2026-12-29",
    author: BLOG_AUTHOR,
    tags: ["Apps", "Privacy"],
    related: ["how-offline-first-notes-work", "moving-your-notes-into-folevi"],
    thumbnail: thumb("art-13", 560, () => <PhoneWidgetsMock />),
    // The apps' "Keep notes on my devices" mode: packages/local-store, components/app/LibrarySetup.tsx,
    // native-kit WebGates.swift (the places) and the Foli AI setup screens. Requirements: site.ts.
    body: () => (
      <>
        <p>
          <strong>Correction, 29 December 2026.</strong> This post first said the iPhone and iPad app was on the App Store. It’s in TestFlight and isn’t on the App Store yet.
        </p>
        <p>
          Folevi is a workspace for notes, docs, tasks and databases, and it has an app for iPhone and iPad, now in TestFlight. It joins the Mac app, and both work the same way: open the app, choose <strong>Keep notes on my devices</strong>, and start writing. There’s no account to make, and it’s free forever.
        </p>
        <p>
          We built it this way because a notes app shouldn’t need our permission. Your notes are yours, so they should live somewhere you choose, and keep working if we ever disappear.
        </p>

        <h2 id="new">What’s new</h2>
        <p>
          The iPhone and iPad app is a native app, built for each screen. On the iPad, Foli DNA, the map of your linked notes, is drawn right on the screen, and the iPhone has its own view of it. Both have the Folevi basics: checklists with due dates, note themes, links between notes and search.
        </p>
        <Shot art="art-01" motion="rise">
          <LockPicture />
        </Shot>
        <p>
          You can lock the app with Face ID or Touch ID, so the notes stay private even when someone borrows your phone.
        </p>

        <h2 id="where">Where your notes live</h2>
        <p>The first time you open the app, it asks where your library should live:</p>
        <ul>
          <li><strong>iCloud Drive</strong>, so the same notes are on your iPhone, iPad and Mac.</li>
          <li><strong>Dropbox</strong> or <strong>Google Drive</strong>, where Folevi uses only its own folder.</li>
          <li><strong>Any folder</strong> the Files app offers, such as one in OneDrive.</li>
          <li><strong>This device only</strong>, if you’d rather nothing left it. You can turn on sync later.</li>
        </ul>
        <Shot art="art-13" motion="pick" label="Where should your notes live? Keep notes on my devices is chosen, then Sync with iCloud among the five places a library can live.">
          <WhereNotesLive />
        </Shot>
        <p>
          A library is a folder of files: one file for each note, and a small index beside them. Your own cloud keeps the copies in step, and Folevi merges changes from two devices. Folevi’s servers never see these notes. If you stop using Folevi one day, the folder is still there.
        </p>

        <h2 id="free">What’s free</h2>
        <p>
          Everything you need to write and organize notes on your own devices: the editor, folders, tasks, note themes, search and Foli DNA. There’s no limit on notes and no limit on devices, because there’s no account to count them against.
        </p>
        <p>
          Foli AI can help too. On devices with Apple Intelligence it can run on Apple’s on-device model, or it can use your own OpenAI, Anthropic or Google key. Either way, your notes go straight from your device to the model, never through Folevi, and no credits are used.
        </p>

        <h2 id="cloud">What Folevi Cloud adds</h2>
        <p>
          Some things need a place on the internet. A Folevi account adds the web app, sharing and public pages, comments with other people, team workspaces, email-in, the web clipper, the MCP server and REST API, and AI credits. Making an account is free, and paid plans start at {p(PRICES.core.month)} a month. The details are on the <Link href="/pricing">pricing page</Link>.
        </p>
        <p>
          You don’t have to decide now. Start with notes on your devices, then sign in later and upload your library if you want the web app or sharing. If you change your mind, export everything from your account back into a folder.
        </p>

        <h2 id="get">How to get it</h2>
        <Table
          label="Where to get Folevi"
          head={["App", "Where"]}
          rows={[
            ["iPhone and iPad", <>{IOS_TESTFLIGHT_NOTE} {IOS_REQUIREMENT}.</>],
            ["Mac", <><a href={MAC_DOWNLOAD_URL}>Download for Mac</a>, open it and drag Folevi to Applications. It updates itself. {MAC_REQUIREMENT}.</>],
            ["Web", <>Needs a Folevi account. <Link href="/pricing">See the plans</Link>.</>],
          ]}
        />
        <p>
          If your notes are in another app today, <Link href="/blog/moving-your-notes-into-folevi">moving your notes into Folevi</Link> explains the import. And if something doesn’t work the way you expect, write to us. We read every message.
        </p>
      </>
    ),
  },
  {
    slug: "how-offline-first-notes-work",
    title: "How offline-first notes work in Folevi",
    description: "Folevi saves every edit on your device before it syncs. Where edits wait, what each sync status means, and what happens when two devices edit one block.",
    excerpt: "Every change is written to your device first and sent afterward. Where edits wait, what the sync status means, and how conflicts are handled.",
    published: "2026-09-30",
    updated: "2026-12-02",
    author: BLOG_AUTHOR,
    tags: ["Sync", "Offline"],
    related: ["moving-your-notes-into-folevi", "meeting-notes-that-turn-into-tasks"],
    thumbnail: thumb("art-13", 640, () => <FeaturePiece visual="offline" art="art-13" />),
    // docs/SYNC_PROTOCOL.md, apps/web/src/components/app/SyncStatus.tsx, components/doc/DocumentView.tsx (conflicts).
    body: () => (
      <>
        <p>
          Many note apps save to a server and keep a copy on your device. Folevi works the other way around. Every change is written to your device first, and the server hears about it afterward. This post explains what that means day to day: where your edits wait, what the status on each page tells you, and what happens when two devices change the same thing.
        </p>

        <h2 id="device-first">Where an edit goes first</h2>
        <p>
          When you type in a Folevi page, the change goes into a queue on your device before anything is sent. On the web the queue lives in your browser’s storage, and Folevi for Mac keeps it the same way. The editor never waits for the network, so typing on a slow train connection feels the same as typing at your desk.
        </p>
        <p>
          The queue is durable. If you reload the tab, close the browser or restart the computer, the waiting edits are still there, and Folevi sends them the next time it can.
        </p>
        <p>
          Each queued change has its own ID. If a change is sent twice, say because the connection dropped just as the server replied, the server recognizes the ID and doesn’t apply it again. That is why Folevi can retry as often as it needs to without duplicating a paragraph.
        </p>

        <h2 id="statuses">What the sync status means</h2>
        <p>Every page shows a small sync status. There are six of them:</p>
        <Table
          label="Sync statuses"
          head={["Status", "What it means"]}
          rows={[
            ["Saved", "The server has confirmed every change on this page."],
            ["Saving", "You’re online and recent edits are on their way."],
            ["Offline", "There’s no connection. Edits are stored on this device, with a count of how many are waiting."],
            ["Syncing", "You’ve reconnected. Folevi is fetching changes from your other devices and sending yours."],
            ["Conflict", "The same block was changed in two places. Both versions are kept until you choose."],
            ["Not saved", "The server turned a change down, or you need to sign in again. Open the status for the details and a retry button."],
          ]}
        />
        <Shot art="art-13" motion="list">
          <FeaturePiece visual="offline" art="art-13" />
        </Shot>
        <p>
          The rule we care most about is the first one: Folevi shows Saved only after the server has confirmed every change on the page, including the sentence you are still typing. Any other status means some of your work is only on this device for now, and the status tells you why. Open it to see which pages still have changes waiting.
        </p>

        <h2 id="offline">Writing with no connection</h2>
        <p>
          Offline, the status says Offline and counts the edits waiting on this device. You can keep writing, create pages, tick off to-dos and move blocks around. All of it goes into the queue.
        </p>
        <p>
          You can also open Folevi in the browser with no connection at all. After one visit online, Folevi opens offline and shows your notes as this device last saw them. If you’d like Folevi in its own window, install it as a web app from your browser.
        </p>
        <p>Files have their own queue. If an upload is interrupted, it waits and retries on its own, and a stuck upload never holds up your text.</p>

        <h2 id="reconnect">Coming back online</h2>
        <p>When the connection returns, the status changes to Syncing and Folevi works through these steps:</p>
        <ol>
          <li>It refreshes your sign-in.</li>
          <li>It fetches the changes made on your other devices since this one last synced.</li>
          <li>It sends your waiting edits in the order you made them, up to 100 at a time.</li>
          <li>It shows Saved once the server has confirmed all of them.</li>
        </ol>
        <p>If your sign-in has expired, Folevi asks you to sign in again. Your waiting edits stay on the device while you do.</p>

        <h2 id="conflicts">When two devices change the same block</h2>
        <p>
          Folevi syncs block by block. A block is one item on the page: a paragraph, a heading, a to-do, a table. Edits to different blocks merge on their own. Change the first paragraph on your laptop and the last one on your desktop, and both changes land.
        </p>
        <p>
          A conflict happens when the same block changed in two places before either device synced. Folevi keeps both versions and shows them side by side, the version from elsewhere next to yours, with three choices: <strong>Keep mine</strong>, <strong>Keep theirs</strong> and <strong>Keep both</strong>. Keep both adds your version as a new block right after the other one, so you can merge them by hand. Until you choose, nothing is thrown away.
        </p>
        <p>If the other device deleted the block while you were editing it, the conflict says so, and you choose between your version and the deletion.</p>
        <p>
          The same applies to two people in a workspace. If you both type in the same paragraph at the same moment, you’ll see a conflict instead of merged text, because Folevi doesn’t merge edits character by character yet. We chose a conflict you can see over text that interleaves or disappears without telling you.
        </p>

        <h2 id="versions">Version history as a second net</h2>
        <p>
          Separately from sync, Folevi takes snapshots of each page: about two minutes after you stop editing, when you close the tab, and just before you restore an older version. Snapshots are kept for {VERSION_DAYS} days on every plan, and you can restore any of them.
        </p>

        <h2 id="more">Read more</h2>
        <p>
          The <Link href="/help-center/sync-and-offline">Sync and offline</Link> article in the Help Center has the short version, and <Link href="/features/offline-notes">offline notes</Link> covers the feature. If you’re moving from another app, <Link href="/blog/moving-your-notes-into-folevi">moving your notes into Folevi</Link> explains the import.
        </p>
      </>
    ),
  },
  {
    slug: "why-folevi-has-a-plan-with-no-ai",
    title: "Why Folevi had a plan with no AI",
    description: "Until 27 November 2026, Core never sent notes to an AI model. Now every plan can use Foli AI, and turning it off is a setting on every plan.",
    excerpt: "Until 27 November 2026, the Core plan never sent notes to an AI model. Now turning Foli AI off is a setting on every plan.",
    published: "2026-09-30",
    updated: "2026-12-02",
    author: BLOG_AUTHOR,
    tags: ["Plans", "AI", "Privacy"],
    related: ["what-an-ai-credit-is", "how-offline-first-notes-work"],
    thumbnail: thumb("art-49", 560, () => <FoliAiCard />),
    // A post about Core before the 2026-11-27 prices (docs/PRICING_PLAN.md). Its numbers are the old ones on
    // purpose, written out instead of read from the plan catalog, which now holds the new prices. The note at the
    // top says what changed (convex/lib/credits.ts aiBlockedIn, profiles.aiEnabled, workspaces.aiDisabled).
    body: () => (
      <>
        <p>
          <strong>Update, 27 November 2026.</strong> Since 27 November 2026, every Folevi plan can use Foli AI, Core included: Core has no monthly AI credits, and it works with credit packs. Turning Foli AI off is now a setting on every plan. Turn it off in Settings → Foli AI for your Personal, or, as an owner or admin, in a workspace’s Privacy settings for the whole workspace. While it’s off, the server refuses every AI request there, as it did on Core. The rest of this post describes Core as it was before that date.
        </p>
        <p>
          Folevi has four plans. Three of them include Foli AI. The fourth, Core, doesn’t, on purpose. Core cost $1.99 a month or $19 a year, had 10 GB of storage and no device limit, and never sends anything to an AI model.
        </p>

        <h2 id="includes">What Core includes</h2>
        <p>
          Core had everything in Folevi except Foli AI: the block editor, nested and linked pages, tasks with Today and the calendar, offline editing and sync, flowcharts and whiteboards, note themes, templates, sharing with guests and public links, {VERSION_DAYS} days of version history, and export. Compared with Free, it added room (10 GB instead of {gb(STORAGE_BYTES.free)}) and removed the two-device limit.
        </p>

        <h2 id="enforced">What “no AI” means in practice</h2>
        <p>
          On Core, the server refuses every AI request from a Core Personal or a Core workspace, whoever sends it: the owner, a member or a guest. The app also hides every AI entry point there, so you won’t see Ask Foli AI, the <Kbd>⌘J</Kbd> writing menu or Catch me up. The server check is the one that counts, because it holds even if an older copy of the app, or a script, tried to call the AI.
        </p>
        <Shot art="art-49" motion="settings" label="The Foli AI card in Settings, with its switch turned off.">
          <FoliAiCard />
        </Shot>
        <p>Core also covers the edges:</p>
        <ul>
          <li>Pages in a Core space are never sent to AI from anywhere else, so someone on another plan who can open them still can’t have the AI read them.</li>
          <li>A person on Core has no personal AI credits, so they have no AI in free workspaces or on pages shared with them as a guest either.</li>
        </ul>

        <h2 id="who">Who Core is for</h2>
        <ul>
          <li>People who want a notes app, don’t use AI, and would rather not pay for it. Core was less than half the price of Pro ($4.99 a month).</li>
          <li>Teams with a rule that client or company notes may not go to an AI provider. On a Core workspace, the plan enforces that rule for every member and guest.</li>
          <li>People who write things they’d prefer no model reads: a journal, health notes, early drafts.</li>
        </ul>
        <p>
          A Core workspace cost $1.99 per member a month. Guests are free, and they can’t use AI in it either.
        </p>

        <h2 id="sometimes">If you want AI some of the time</h2>
        <p>
          Free had Foli AI during its {TRIAL_DAYS}-day trial, Pro had 180 AI credits a month and Pro AI 550. On any of them you can turn Foli AI off in Settings, and while it’s off none of your notes are sent. The difference with Core is who decides. In Settings, each person decides for themselves; on Core, the plan decides for everyone in that space.
        </p>

        <h2 id="moving">Moving to Core</h2>
        <p>
          Moving from Pro to Core kept your storage the same, 10 GB, and turned AI off in that space straight away. Moving down from Pro AI took you from 50 GB to 10 GB. If you’re using more than that, nothing is deleted: everything stays readable, and new uploads wait until there’s room. In a workspace, the owner, and admins the owner allows, change the plan for everyone in it.
        </p>
        <p>
          The jobs the AI does on other plans can be done by hand on Core. Draw a flowchart with shapes and connectors and press Tidy up to lay it out, or paste a Mermaid diagram. Write your own summary at the top of a long page. Pick out the action items from a meeting and turn them into to-dos, which are tasks with dates like any other.
        </p>

        <h2 id="where">Where your notes go when AI is on</h2>
        <p>
          When Foli AI is on, your request and the notes it needs go to Google, OpenAI or Anthropic, depending on the feature, or to your own key’s provider if you added one. Folevi doesn’t train models on your notes. Folevi records how many requests and credits you used each day. It doesn’t keep your prompts, your notes or the answers in those records. More on the <Link href="/privacy#ai">Privacy</Link> page.
        </p>

        <h2 id="why">Why we built it</h2>
        <p>
          AI costs us money every time it runs, so plans with AI cost more. Some people don’t want it, and a plan without it lets them pay $1.99 instead of $4.99. It also gives teams a short answer to a question their security review will ask: does this tool send our notes to an AI model? On Core, the answer is no.
        </p>
        <p>
          You can change plans in Settings → Plan & billing. If you do want AI, <Link href="/blog/what-an-ai-credit-is">what an AI credit is</Link> explains how Folevi counts it, and <Link href="/pricing">Pricing</Link> has every plan side by side.
        </p>
      </>
    ),
  },
  {
    slug: "what-an-ai-credit-is",
    title: "What an AI credit is, and why we count them",
    description: "One Folevi AI credit is one cent of what the AI costs to run. How a request becomes credits, what common actions cost, and how packs and fair use work.",
    excerpt: "One credit is one cent of what the AI costs to run. How a request becomes credits, what common actions cost, and how packs work.",
    published: "2026-09-30",
    updated: "2026-12-02",
    author: BLOG_AUTHOR,
    tags: ["AI", "Plans"],
    related: ["why-folevi-has-a-plan-with-no-ai", "meeting-notes-that-turn-into-tasks"],
    thumbnail: thumb("art-49", 560, () => <AiCreditsPicture />),
    // docs/BILLING.md (AI credits), convex/lib/credits.ts, convex/lib/plans.ts.
    body: () => (
      <>
        <p>
          Folevi measures AI use in credits. One credit is one cent ($0.01) of what the AI model costs Folevi to run. The rest of this post is about how that adds up in practice.
        </p>

        <h2 id="how">How a request becomes credits</h2>
        <p>
          Foli AI runs on AI models from Google, OpenAI and Anthropic, and each provider charges by the token. A token is a short piece of a word, and the provider charges for the tokens sent to the model and the tokens it writes back. After each request, Folevi reads the token counts the provider reports, prices them at that provider’s rates and rounds up to whole cents. A request that costs a third of a cent uses 1 credit. One that costs 2.1 cents uses 3.
        </p>
        <Shot art="art-49" motion="rise">
          <TitleDemo />
        </Shot>
        <p>
          Every request uses at least 1 credit. Short jobs, such as suggesting a title, fixing spelling or rewriting up to about 1,500 characters, go to a smaller, cheaper model, so they usually cost 1.
        </p>

        <h2 id="costs">What things cost</h2>
        <Table
          label="Typical AI costs in credits"
          head={["Action", "Credits, roughly"]}
          rows={[
            ["Rewrite or shorten a paragraph", "1"],
            ["Fix spelling and grammar", "1"],
            ["A question to Foli AI", "2 to 4"],
            ["Catch me up (a brief of your week)", "2"],
            ["Draw or update a flowchart", "3 to 5"],
          ]}
        />
        <p>Longer inputs cost more, because the model reads more. A question that draws on several long notes costs more than a question about one short note.</p>

        <h2 id="plans">How many credits each plan has</h2>
        <ul>
          <li>
            Free: {MONTHLY_CREDITS.free} credits a month.
          </li>
          <li>Core: none included, for {p(PRICES.core.month)} a month. Foli AI works with a credit pack.</li>
          <li>
            Pro: {MONTHLY_CREDITS.pro} credits a month, for {p(PRICES.pro.month)} a month.
          </li>
          <li>
            Pro AI: {MONTHLY_CREDITS.pro_ai} credits a month, for {p(PRICES.pro_ai.month)} a month.
          </li>
          <li>
            The {TRIAL_DAYS}-day trial for new accounts: {TRIAL_CREDITS} credits for the whole trial.
          </li>
        </ul>
        <Shot art="art-49" motion="rise" label="Settings, Plan and billing: the AI credits tile with the credits left this month and when they reset.">
          <AiCreditsPicture />
        </Shot>
        <p>
          Paid plans reset each month of the billing period, including yearly plans, and Free resets on the first of each calendar month (UTC). Monthly credits don’t carry over. In terms of work, {MONTHLY_CREDITS.pro} credits is about {MONTHLY_CREDITS.pro} paragraph rewrites, or about {Math.round(MONTHLY_CREDITS.pro / 3)} questions to Foli AI at 3 credits each. Settings → Plan & billing shows how many credits you have left and the day they reset.
        </p>
        <p>
          In a paid workspace, each member has the plan’s credits there. In a free workspace, and on pages shared with you as a guest, you use your own personal credits.
        </p>

        <h2 id="packs">Credit packs</h2>
        <p>
          On every plan you can buy a pack: {n(CREDIT_PACKS.credits_500.credits)} credits for {p(CREDIT_PACKS.credits_500.priceCents)} or {n(CREDIT_PACKS.credits_1000.credits)} for {p(CREDIT_PACKS.credits_1000.priceCents)}. Packs last {PACK_VALID_MONTHS} months from the day you buy them and are used after your monthly credits, the pack that expires soonest first. A pack belongs to the person who bought it, in the place they bought it for: their Personal, or their seat in one workspace. Packs aren’t shared across a team.
        </p>

        <h2 id="fair-use">What fair use means on Pro AI</h2>
        <p>
          The fair-use line on Pro AI is {MONTHLY_CREDITS.pro_ai} credits a month, about {Math.round(MONTHLY_CREDITS.pro_ai / 30)} a day. Every plan also has an hourly cap on the number of requests, which is there to stop scripts and abuse. For a person writing, the monthly credits are the limit you would meet first, and a pack tops them up.
        </p>

        <h2 id="run-out">What happens when you run out</h2>
        <p>
          Before each request, Folevi sets aside a cautious estimate of what it could cost. If you don’t have enough credits left, the request is turned down before anything is sent, and a refused request costs nothing. The message tells you when your credits reset and offers a credit pack or an upgrade.
        </p>
        <p>
          When a request finishes, Folevi charges what it really cost and releases the rest of the estimate. If the real cost turns out to be more than you had left, your balance goes to zero and the difference is never charged later. If a reply fails after the model has already answered, it is still charged, because the provider charged us for it.
        </p>

        <h2 id="why">Why we count at all</h2>
        <p>
          Counting in real cost means no plan can cost more in AI than it earns, so the prices on the <Link href="/pricing">pricing page</Link> can stay where they are. It also means you can see what you use, in a unit that means something.
        </p>
        <p>
          Foli AI on your own OpenAI, Anthropic or Google key uses no credits, on every plan (<Link href="/blog/bring-your-own-ai-key-to-your-notes">how that works</Link>). Neither does Apple’s on-device model in the Mac, iPhone and iPad apps. If you’d rather not use AI at all, turn Foli AI off in Settings → Foli AI on any plan. For what the AI can do, see <Link href="/features/ai-notes">AI notes</Link> and the <Link href="/help-center/ai-assistant">Foli AI article</Link> in the Help Center.
        </p>
      </>
    ),
  },
  {
    slug: "meeting-notes-that-turn-into-tasks",
    title: "Meeting notes that turn into tasks",
    description: "Use Folevi’s Meeting Notes template so the follow-ups you write become tasks with dates, owners and reminders, and show up in Today when they’re due.",
    excerpt: "Write follow-ups as to-dos in the Meeting Notes template, give them dates, and they show up in Today when they’re due.",
    published: "2026-09-30",
    updated: "2026-12-02",
    author: BLOG_AUTHOR,
    tags: ["Tasks", "Templates"],
    related: ["what-an-ai-credit-is", "how-offline-first-notes-work"],
    thumbnail: thumb("art-30", 520, () => <MeetingPicture />),
    // convex/lib/templates.ts (meeting-notes), components/editor/EditorMenus.tsx (TaskDetails, ⌘⇧D),
    // components/views/HelpView.tsx (shortcuts), content/docs.tsx (task views).
    body: () => (
      <>
        <p>
          The useful part of a meeting is what happens after it. In Folevi, the follow-ups you write in your meeting notes are tasks. Give them a date and they appear in Today when they’re due. The steps below use the Meeting Notes template.
        </p>

        <h2 id="template">Start from the template</h2>
        <p>Open Templates in the sidebar and choose Meeting Notes under Built-in templates. Folevi creates a new page with four parts:</p>
        <ul>
          <li>A note at the top with When and Who.</li>
          <li>Agenda, a numbered list.</li>
          <li>Decisions, a bulleted list.</li>
          <li>Follow-ups, a to-do list.</li>
        </ul>
        <p>
          You can see the page before you sign up in the <Link href="/template-gallery/meeting-notes">Meeting Notes template</Link> in the gallery. Its Use this template button takes you to sign-up, and the template opens once your account is ready.
        </p>

        <h2 id="before">Before the meeting</h2>
        <p>
          Fill in When and Who, and write the agenda as a numbered list. If there’s a document people should read first, link it with <Kbd>[[</Kbd> so it’s one click away. The linked page lists this meeting under Linked from, so a project page ends up showing every meeting that linked to it.
        </p>

        <h2 id="during">During the meeting</h2>
        <p>
          Write each decision as a short bullet under Decisions. Write anything someone has to do as a to-do under Follow-ups, starting with a verb: “Send the revised quote to Dana”. To start a new to-do anywhere, type <Kbd>[]</Kbd> or press <Kbd>⌘⇧9</Kbd>. Keep each to-do to one action. A single action is easier to date, assign and tick off.
        </p>

        <h2 id="dates">Give each follow-up a date</h2>
        <p>
          Put the cursor on a to-do and press <Kbd>⌘⇧D</Kbd> (<Kbd>Ctrl</Kbd>+<Kbd>Shift</Kbd>+<Kbd>D</Kbd> in a browser on Windows or Linux) to open its task details. There you can set:
        </p>
        <ul>
          <li>a due date, and a time if it has one,</li>
          <li>a priority: low, medium or high,</li>
          <li>an assignee, if the page is in a workspace,</li>
          <li>a reminder, which adds a notification at that time.</li>
        </ul>
        <p>
          Once a to-do has a date, a small chip at the end of the line shows it. Click the chip to change the details. A follow-up without a date still counts: it waits in the Inbox view of Tasks until you give it one.
        </p>

        <h2 id="today">Where the tasks show up</h2>
        <p>Every to-do in every page is a task, so the follow-ups appear in Tasks without being copied anywhere:</p>
        <ul>
          <li>
            <strong>Today</strong> lists what’s due today and anything overdue. Open it with <Kbd>⌘⌥T</Kbd>.
          </li>
          <li>
            <strong>Upcoming</strong> lists tasks with a later date.
          </li>
          <li>
            <strong>Inbox</strong> holds tasks with no date yet.
          </li>
          <li>
            <strong>My Tasks</strong>, in a workspace, lists what’s assigned to you.
          </li>
          <li>The calendar shows dated tasks by day.</li>
        </ul>
        <Shot art="art-41" motion="rise" label="Today, with a task due today, one overdue and one done.">
          <TaskList tasks={[{ text: "Send the venue shortlist", due: "Today" }, { text: "Book the photographer", due: "Yesterday" }, { text: "Draft the invite list", done: true }]} />
        </Shot>
        <p>
          A task in Today and the to-do in the meeting notes are the same thing, so ticking it off in one place ticks it off in the other. When you open last week’s notes, you can see which follow-ups got done.
        </p>

        <h2 id="offline">If the Wi-Fi drops</h2>
        <p>
          Keep typing. Folevi saves the notes on your device first and syncs them when you reconnect. The status on the page says Offline in the meantime and counts the edits waiting. <Link href="/blog/how-offline-first-notes-work">How offline-first notes work</Link> explains what happens underneath.
        </p>

        <h2 id="share">Share the notes afterward</h2>
        <p>
          In a workspace, members can already open the page unless it’s restricted. For people outside it, open the page’s Share menu and invite them by email to view, comment or edit. They join that one page as guests, and guests are free on every plan. A comment that @mentions someone notifies them, so a question about a follow-up can sit right next to it.
        </p>

        <h2 id="ai">Let the AI find the action items</h2>
        <p>
          If you took notes as paragraphs, Foli AI can pull out the follow-ups. Open the AI on the note and choose <strong>Find action items</strong>. It lists the follow-ups and decisions it finds as to-dos, which you can date like any other. This uses AI credits, or your own AI key. <Link href="/blog/what-an-ai-credit-is">What an AI credit is</Link> explains the cost.
        </p>
        <Shot art="art-30" motion="rise">
          <TodosPicture />
        </Shot>

        <h2 id="own">Make it your own</h2>
        <p>
          If your team always adds the same sections, say a Risks heading or a line for the next meeting date, add them to one meeting page and choose Save as template from its ••• menu. It appears under Your templates, and new meetings start from it.
        </p>
        <p>
          Two other built-in templates follow the same pattern. The <Link href="/template-gallery/one-on-one">1:1 template</Link> has a check-in, both people’s topics, feedback and action items. The <Link href="/template-gallery/standup">Daily Standup template</Link> has yesterday, today as to-dos, and blockers. More on tasks in <Link href="/features/tasks">tasks</Link> and <Link href="/help-center/tasks-and-calendar">Tasks and calendar</Link>.
        </p>
      </>
    ),
  },
  {
    slug: "moving-your-notes-into-folevi",
    title: "Moving your notes into Folevi",
    description: "Folevi imports Markdown, Notion, Evernote, Word, HTML and CSV files, plus Apple Notes on the Mac. What comes across, how Markdown maps to blocks, how to export.",
    excerpt: "What Folevi imports, how Markdown turns into blocks, what to check afterward, and how to take everything out again.",
    published: "2026-09-30",
    updated: "2026-12-02",
    author: BLOG_AUTHOR,
    tags: ["Import", "Export"],
    related: ["switch-from-notion-evernote-apple-notes-obsidian", "how-offline-first-notes-work"],
    thumbnail: thumb("art-09", 780, () => <FeaturePiece visual="export" art="art-09" />),
    // packages/editor-schema/src/markdown.ts (markdownToBlocks), components/doc/importBundle.ts,
    // components/views/settings/DataSection.tsx (the formats and Apple Notes), convex/imports.ts.
    body: () => (
      <>
        <p>
          Folevi imports Markdown and plain text, a Notion export, Evernote .enex files, Word documents, HTML and CSV, and on the Mac your Apple Notes library. This post covers what comes across, how Markdown turns into blocks, and how to take everything out again.
        </p>

        <h2 id="import">What Folevi imports</h2>
        <p>In Settings → Import & export, choose files or a whole folder:</p>
        <ul>
          <li>Markdown and text files (.md, .markdown, .txt), a folder of them or a ZIP. An Obsidian vault works this way.</li>
          <li>A Notion export (Markdown & CSV, as a ZIP). Pages keep their nesting, and databases come in as tables.</li>
          <li>Evernote .enex files. Each notebook becomes a folder.</li>
          <li>Word documents (.docx), web pages (.html) and spreadsheets (.csv, as tables).</li>
          <li>Apple Notes, in the Mac app: choose Import from Apple Notes.</li>
        </ul>
        <Shot art="art-09" motion="list" label="Settings, Import and export: Choose files, Import a folder and Import from Apple Notes, with 3 imported pages listed as they arrive.">
          <ImportPicture />
        </Shot>
        <p>
          Each file becomes a page in the space you’re in: your Personal or a workspace. If a Markdown file starts with front matter that has a title, Folevi uses it; otherwise the page takes the file name. A folder or ZIP keeps its subfolders. <Link href="/blog/switch-from-notion-evernote-apple-notes-obsidian">Switching from Notion, Evernote, Apple Notes or Obsidian</Link> has the steps for each app.
        </p>

        <h2 id="blocks">How Markdown turns into blocks</h2>
        <Table
          label="Markdown to Folevi blocks"
          head={["Markdown", "Becomes"]}
          rows={[
            [<code key="h"># Heading</code>, "Heading 1, 2 or 3 (deeper headings become Heading 3)"],
            [<code key="l">- item</code>, "A bulleted or numbered list, with its nesting"],
            [<code key="t">- [ ] task</code>, "A to-do, ticked or not. It’s a task like any other."],
            [<code key="q">&gt; quote</code>, "A quote"],
            [<code key="c">&gt; [!NOTE]</code>, "A callout (note, tip, info, warning and the rest)"],
            [<code key="k">```js</code>, "A code block with its language"],
            [<code key="tb">| table |</code>, "A table with a header row"],
            [<code key="d">---</code>, "A divider"],
            [<code key="m">$$ … $$</code>, "A TeX formula"],
            [<code key="i">![](photo.png)</code>, "An image block, uploaded with the page"],
          ]}
        />
        <p>
          A to-do written as <code>- [ ] Call the printer (due 2026-10-02)</code> comes in with its due date, which is the same way Folevi writes due dates when it exports. Images the Markdown points to by a relative path are uploaded if they’re in the folder or ZIP and are PNG, JPEG, GIF or WebP. Images on the web are shown from their web address.
        </p>

        <h2 id="report">What doesn’t come across</h2>
        <p>Folevi keeps anything it can’t turn into a block as plain text and tells you. After the import, it lists each file with what happened, for example:</p>
        <ul>
          <li>raw HTML, which is imported as text,</li>
          <li>footnotes, which become ordinary paragraphs,</li>
          <li>nested quotes, which are flattened into one,</li>
          <li>an image it couldn’t find, which is kept as a link.</li>
        </ul>
        <p>
          Wiki links written as <code>[[Page name]]</code> also come in as plain text. Once your pages are in, type <Kbd>[[</Kbd> to link them again.
        </p>

        <h2 id="check">Check the result</h2>
        <p>
          When the import finishes, Settings lists every file with a link to its new page and anything it couldn’t bring across. A file that came in cleanly says “Imported without changes”. Open a few pages next to the originals and look at tables, nested lists and images first, since those are where formats differ most.
        </p>
        <p>Select several pages at once and choose Move to folder to file them, then tag the ones you use most.</p>

        <h2 id="from">Exporting from the app you use now</h2>
        <p>
          Our comparison pages cover the differences, with links to each app’s own help pages: <Link href="/compare/notion">Notion</Link>, <Link href="/compare/obsidian">Obsidian</Link> and the rest in <Link href="/compare">Folevi compared</Link>. Obsidian notes are already Markdown files, and Evernote’s .enex files import as they are.
        </p>

        <h2 id="export">Taking everything out again</h2>
        <p>Export works on every plan, including Free:</p>
        <ul>
          <li>Any page, from its ••• menu, as Markdown, HTML or PDF. PDF goes through your browser’s print dialog (Save as PDF).</li>
          <li>Everything in your Personal, from Settings → Import & export, as one ZIP. Owners and admins can export a whole workspace the same way.</li>
        </ul>
        <p>
          The ZIP holds every page as a Markdown file, in folders that match your sidebar. Attachments are in an <code>assets</code> folder, and a <code>manifest.json</code> file describes the folders, pages and files. Flowcharts are written as Mermaid diagrams, so they stay readable in other tools.
        </p>
        <p>
          The export uses the same Markdown the import reads. To-dos keep their due dates, and callouts are written in the <code>&gt; [!NOTE]</code> form, so a page you export from Folevi and import again comes back with its tasks and callouts in place.
        </p>
        <p>
          If you move to a smaller plan, your notes stay, and you can still export all of them. <Link href="/help-center/import-and-export">Import and export</Link> in the Help Center has the reference, and <Link href="/features/import-and-export">import and export</Link> the overview.
        </p>
      </>
    ),
  },
];

/** Newest first; posts from the same day keep the order above. */
const POSTS: BlogPost[] = [...APP_POSTS, ...PRIVACY_POSTS, ...AI_POSTS, ...SYNC_POSTS, ...WORK_POSTS, ...FIRST_POSTS];

export const BLOG_POSTS: BlogPost[] = [...POSTS].sort((a, b) => (a.published < b.published ? 1 : a.published > b.published ? -1 : 0));

export const blogPath = (slug: string) => `/blog/${slug}`;

export function postBySlug(slug: string): BlogPost | undefined {
  return BLOG_POSTS.find((post) => post.slug === slug);
}

/** The newest `updated` date across posts, for the sitemap's /blog entry. */
export const BLOG_UPDATED = BLOG_POSTS.reduce((latest, post) => (post.updated > latest ? post.updated : latest), "0000-00-00");
