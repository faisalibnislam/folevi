import Link from "next/link";
import { BLOG_AUTHOR, Table, type BlogPost } from "./shared";
import { ImportPicture, Shot, thumb } from "./pictures";
import { DatabasePicture, PublishPicture } from "../features/NewPictures";
import { BoardMock, ShareMock } from "../help/figures";

/*
 * Posts about everyday work in Folevi. Facts: content/features.tsx (databases: property types, views, limits,
 * formulas, charts, export), components/doc/ShareDialog.tsx and convex/schema.ts publicLinks (expiry, password of 5
 * or more characters, "Let search engines find it", the look, Foli DNA, view counts, encrypted links),
 * components/views/settings/DataSection.tsx and content/docs.tsx import-and-export (formats), CHANGELOG.md 1.9.87.
 */

export const WORK_POSTS: BlogPost[] = [
  {
    slug: "switch-from-notion-evernote-apple-notes-obsidian",
    keyword: "notion alternative import",
    title: "Switch from Notion, Evernote, Apple Notes or Obsidian",
    description: "How to move your notes into Folevi from Notion, Evernote, Apple Notes or Obsidian: what to export, what comes across, and what to check after the import.",
    excerpt: "Folevi imports a Notion export, Evernote .enex files, an Obsidian vault and, on the Mac, your whole Apple Notes library. Here’s each one, step by step.",
    published: "2026-11-29",
    updated: "2026-11-29",
    author: BLOG_AUTHOR,
    tags: ["Import"],
    related: ["moving-your-notes-into-folevi", "free-notes-app-for-mac"],
    thumbnail: thumb("art-09", 560, () => <ImportPicture />),
    body: () => (
      <>
        <p>
          Folevi imports notes from Notion, Evernote, Apple Notes and Obsidian. Export from the old app, then open Settings → Import & export in Folevi and choose the files; for Apple Notes, the Mac app reads your library directly.
        </p>
        <p>Imported notes turn into Folevi blocks: headings, lists, checklists, tables and the rest.</p>

        <h2 id="notion">From Notion</h2>
        <ol>
          <li>In Notion, use Export, choose Markdown & CSV, and download the ZIP.</li>
          <li>In Folevi, import the ZIP as it is.</li>
        </ol>
        <Shot art="art-09" motion="list" label="Settings, Import and export: Choose files, Import a folder and Import from Apple Notes, with 3 imported pages listed as they arrive.">
          <ImportPicture />
        </Shot>
        <p>
          Pages keep their nesting, links between them become Folevi page links, and Notion databases come in as tables. If you rely on a database’s views, rebuild them as a <Link href="/features/databases">Folevi database</Link>. The <Link href="/compare/notion">Folevi and Notion comparison</Link> covers the other differences.
        </p>

        <h2 id="evernote">From Evernote</h2>
        <ol>
          <li>In Evernote, export a notebook as an .enex file. Repeat for each notebook.</li>
          <li>Import the .enex files into Folevi.</li>
        </ol>
        <p>Each notebook becomes a folder, and images and to-dos come with the notes. To-dos become Folevi tasks you can date.</p>

        <h2 id="apple-notes">From Apple Notes</h2>
        <p>
          On the Mac, open Settings → Import & export and choose Import from Apple Notes. macOS asks once for permission to read Notes. Every note comes in with its folders, empty ones too, its tags, pictures, attachments and original dates, and Folevi shows how far along it is.
        </p>
        <p>
          You can import again later. Notes that haven’t changed are skipped, notes you changed in Apple Notes are updated, and a page you edited in Folevi keeps your text. Notes locked with a password stay in Notes until you remove the lock there.
        </p>

        <h2 id="obsidian">From Obsidian</h2>
        <p>
          An Obsidian vault is already a folder of Markdown files. Import the folder, or a ZIP of it, and the subfolders come along. Images the notes point to by a relative path come in as image blocks. Links written as <code>[[Page name]]</code> arrive as plain text; type <code>[[</code> in Folevi to link pages again. See the <Link href="/compare/obsidian">Folevi and Obsidian comparison</Link>.
        </p>

        <h2 id="check">After the import</h2>
        <ul>
          <li>Folevi lists every file with a link to its new page, and anything it couldn’t bring across.</li>
          <li>Open a few pages next to the originals. Tables, nested lists and images are where formats differ most.</li>
          <li>File the new pages into folders, then tag or pin the ones you use most.</li>
        </ul>
        <p>
          Exports work the other way too: any page as Markdown, HTML or PDF, or everything as a ZIP. <Link href="/blog/moving-your-notes-into-folevi">Moving your notes into Folevi</Link> goes into Markdown in detail, the Help Center has <Link href="/help-center/import-and-export">import and export</Link>, and every comparison is in <Link href="/compare">Folevi compared</Link>.
        </p>
      </>
    ),
  },
  {
    slug: "publish-notes-as-a-website",
    keyword: "publish notes as a website",
    title: "Publish a note as a web page",
    description: "Turn any Folevi note into a public web page with one switch. Pick a look, add a password or expiry date, allow search engines and see how often it’s opened.",
    excerpt: "One switch in the Share menu makes a note a public page. Choose how it looks, who can open it, how long it lasts and whether Google can find it.",
    published: "2026-11-16",
    updated: "2026-11-16",
    author: BLOG_AUTHOR,
    tags: ["Sharing"],
    related: ["end-to-end-encrypted-notes", "databases-for-personal-planning"],
    thumbnail: thumb("art-09", 560, () => <PublishPicture />),
    body: () => (
      <>
        <p>
          Any Folevi note can become a public web page. Open the note’s Share menu, turn on <strong>Public link</strong>, and copy the address: anyone with it can read the page, no account needed.
        </p>
        <p>Publishing needs a Folevi account and works on every plan, Free included.</p>

        <h2 id="look">Choosing the look</h2>
        <p>Under Link settings, pick how the page looks:</p>
        <Table
          label="Public page looks"
          head={["Look", "What it looks like"]}
          rows={[
            ["Note", "The note’s own style, with its theme."],
            ["Article", "Serif and narrow, for longer reading."],
            ["Docs", "Wide, with the contents beside it. Good for guides."],
            ["Minimal", "Plain paper, with no cover."],
          ]}
        />
        <Shot art="art-09" motion="rise">
          <PublishPicture />
        </Shot>
        <p>You can also show the note’s Foli DNA, a small map of the notes it links to.</p>

        <h2 id="control">Who can open it, and for how long</h2>
        <ul>
          <li><strong>Password</strong>: at least five characters. Readers type it before the page opens.</li>
          <li><strong>Expires</strong>: a date and time after which the link stops working.</li>
          <li><strong>Revoke</strong>: turns the link off at once.</li>
        </ul>
        <Shot art="art-09" motion="rise" label="The Share dialog: a public link with an expiry, a password and the Article look.">
          <ShareMock />
        </Shot>

        <h2 id="search">Letting search engines find it</h2>
        <p>
          Public pages are hidden from search engines unless you turn on <strong>Let search engines find it</strong>. A page with a password can’t be indexed. Turn it on for a page you want people to find, such as a guide, a reading list or a project page.
        </p>

        <h2 id="what">What readers see</h2>
        <p>
          Readers see the page itself. Comments and the pages nested under it stay private. Link previews in chat apps show the title, the first lines and the note’s card. The Share menu shows how many times each link was opened.
        </p>

        <h2 id="encrypted">Encrypted notes</h2>
        <p>
          If the note is end-to-end encrypted, its public link is encrypted too, and the key is part of the link. Copy the whole address when it’s made, because Folevi can’t show it again. More in <Link href="/blog/end-to-end-encrypted-notes">end-to-end encrypted notes</Link>.
        </p>
        <p>
          The Help Center article on <Link href="/help-center/sharing-and-permissions">sharing and permissions</Link> covers inviting people by email, and <Link href="/features/sharing">sharing</Link> has the overview.
        </p>
      </>
    ),
  },
  {
    slug: "databases-for-personal-planning",
    keyword: "personal planning database",
    title: "Databases for personal planning, from books to trips",
    description: "Use Folevi databases to plan your own life: a reading list, a trip, a budget or a job search, as a table, board, gallery or calendar, with formulas and charts.",
    excerpt: "A Folevi database is a set of pages with properties. Here’s how to use one for a reading list, a trip and a monthly budget.",
    published: "2026-11-14",
    updated: "2026-11-14",
    author: BLOG_AUTHOR,
    tags: ["Databases", "Planning"],
    related: ["flashcards-from-your-notes", "split-view-for-notes"],
    thumbnail: thumb("art-22", 800, () => <DatabasePicture />),
    body: () => (
      <>
        <p>
          A database in Folevi is a collection of pages, each with properties such as a status, a date or a price. Type <code>/database</code> in any note to add one, then show the same rows as a table, a board, a gallery or a calendar.
        </p>
        <p>Each row is a full page, so a book or a trip can hold its own notes, links and checklists.</p>

        <h2 id="properties">Properties you can use</h2>
        <p>
          Text, number, checkbox, date, select, multi-select, URL, person, relation and formula. A relation links a row to other pages, and a formula works something out from the other properties, such as <code>Price * Qty</code>. A collection holds up to 40 properties and 2,000 rows.
        </p>
        <Shot art="art-22" motion="rise">
          <DatabasePicture />
        </Shot>

        <h2 id="reading">A reading list</h2>
        <ul>
          <li>Properties: Author (text), Status (select: To read, Reading, Done), Finished (date), Rating (number).</li>
          <li>A <strong>board</strong> view grouped by Status. Drag a book to Done when you finish it.</li>
          <li>A <strong>gallery</strong> view for the books you’ve read, with each row’s theme as its cover.</li>
        </ul>
        <p>Open a book’s row to write your notes on it, and link quotes to other notes with <code>[[</code>.</p>

        <h2 id="trip">A trip</h2>
        <ul>
          <li>One row per booking or plan: flights, nights, tickets, dinners.</li>
          <li>Properties: Day (date), Type (select), Cost (number), Booked (checkbox).</li>
          <li>A <strong>calendar</strong> view shows the trip by day. Drag a row to another day to move it.</li>
          <li>The table’s summary row adds up Cost.</li>
        </ul>

        <h2 id="budget">A monthly budget</h2>
        <p>
          Give each expense an Amount, a Category and a Date, and add a chart block that uses the database as its source, grouped by Category and summed. The chart follows the database as you add rows. Filter a view to this month to see where the money went.
        </p>

        <h2 id="views">Views keep their own settings</h2>
        <p>
          Each view has its own filters, sorting and visible properties, so one database can have a full table for editing and a short board for this week. A collection can have up to 20 views.
        </p>
        <Shot art="art-22" motion="rise" label="A database shown as a board, with its other views beside it.">
          <BoardMock />
        </Shot>

        <h2 id="out">Taking the data out</h2>
        <p>
          Export any view as CSV or Markdown, with its filters and sorting. Databases are on every plan, including Free. The <Link href="/features/databases">databases feature page</Link> has more, and <Link href="/help-center/blocks-and-slash-commands">blocks and slash commands</Link> lists every block.
        </p>
      </>
    ),
  },
];
