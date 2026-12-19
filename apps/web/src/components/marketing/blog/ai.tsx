import Link from "next/link";
import { MONTHLY_CREDITS, TIER_NAMES } from "@/lib/plans";
import { BLOG_AUTHOR, Table, type BlogPost } from "./shared";
import { OnDeviceModelCard, OwnKeyCard, Shot, thumb } from "./pictures";
import { StudyPicture } from "../foli/pictures";
import { AskDemo } from "../demos/AskDemo";

/*
 * Foli AI posts. Facts: lib/ai/ownKey.ts and ownKeySync.ts (where a key lives, how it's used on Folevi Cloud),
 * lib/local/ai/catalog.ts and features.ts (on-device model: about 4,000 tokens, what it can and can't do),
 * apps/ios/.../ShellAI.swift (FoundationModels, Keychain), CHANGELOG.md 1.9.80, content/docs.tsx (ai-assistant:
 * flashcards, Reviews, FSRS, new cards a day), components/study/review.ts (ratings and keys).
 */

export const AI_POSTS: BlogPost[] = [
  {
    slug: "bring-your-own-ai-key-to-your-notes",
    keyword: "bring your own api key notes app",
    title: "Bring your own AI key to your notes",
    description: "Use Foli AI in Folevi with your own OpenAI, Anthropic or Google Gemini API key on any plan, with no AI credits used. Where the key is kept and where it goes.",
    excerpt: "Add an OpenAI, Anthropic or Google Gemini key in Settings → Foli AI and Folevi uses it instead of credits, on every plan and in the free apps.",
    published: "2026-11-28",
    updated: "2026-11-28",
    author: BLOG_AUTHOR,
    tags: ["AI", "Plans"],
    related: ["on-device-ai-notes", "what-an-ai-credit-is"],
    thumbnail: thumb("art-49", 560, () => <OwnKeyCard />),
    body: () => (
      <>
        <p>
          Foli AI can run on your own API key from OpenAI, Anthropic or Google Gemini. Add it in Settings → Foli AI, pick a model, and Folevi uses your key with no AI credits, on every plan and in the free Mac, iPhone and iPad apps.
        </p>
        <p>You pay the provider for what you use, at their prices, and Folevi charges nothing for it.</p>

        <h2 id="why">Why use your own key</h2>
        <ul>
          <li>You already pay for an API account and want Foli AI to use it.</li>
          <li>You’d like a particular model from the provider’s list.</li>
          <li>You’re on {TIER_NAMES.core}, which has no monthly credits, or you use more than your plan’s credits ({TIER_NAMES.pro} has {MONTHLY_CREDITS.pro} a month).</li>
          <li>You use the apps with no account, where a key or Apple’s on-device model is how Foli AI runs.</li>
        </ul>

        <h2 id="kept">Where the key is kept</h2>
        <Table
          label="Where your AI key is stored"
          head={["Where", "How it’s kept"]}
          rows={[
            ["Mac, iPhone and iPad", "In the Keychain."],
            ["A browser", "In the browser’s storage, encrypted with a key the browser made and won’t export. On a public or shared computer it’s never written to disk."],
            ["Your other devices", "With end-to-end encryption set up, the key is sealed and synced so your devices share it. Without it, each device keeps its own."],
          ]}
        />
        <p>Once saved, the key isn’t shown again. You can replace or remove it in the same settings.</p>

        <h2 id="goes">Where the key goes</h2>
        <p>
          <strong>In the apps with no account</strong>, the request goes straight from your device to the provider. Folevi’s servers aren’t involved at all.
        </p>
        <p>
          <strong>With a Folevi account</strong>, the key travels with each AI request over an encrypted connection, and Folevi’s server uses it for that request only.
        </p>

        <h2 id="setup">Setting it up</h2>
        <ol>
          <li>Create an API key in your provider’s console.</li>
          <li>In Folevi, open Settings → Foli AI and choose the provider.</li>
          <li>Paste the key, pick a model and save.</li>
        </ol>
        <Shot art="art-49" motion="settings" label="Settings, Foli AI: Use my own key is on, the provider is Anthropic, with a field for the key, Test key and Save.">
          <OwnKeyCard />
        </Shot>
        <p>
          To stop, remove the key, and Foli AI goes back to your plan’s credits. You can also turn Foli AI off entirely, for yourself or, as an owner or admin, for a workspace. <Link href="/blog/what-an-ai-credit-is">What an AI credit is</Link> explains credits, and the <Link href="/help-center/ai-assistant">Foli AI article</Link> in the Help Center lists what it can do.
        </p>
      </>
    ),
  },
  {
    slug: "on-device-ai-notes",
    keyword: "on-device ai notes app",
    title: "On-device AI for your notes on Mac, iPhone and iPad",
    description: "Foli AI can run on Apple’s on-device model in Folevi for Mac, iPhone and iPad, so your notes stay on the device. What it can do and where it stops.",
    excerpt: "On Apple Intelligence devices, Foli AI can use Apple’s model on the device itself. It needs no key and no credits, and the note never leaves the device.",
    published: "2026-11-24",
    updated: "2026-11-24",
    author: BLOG_AUTHOR,
    tags: ["AI", "Privacy", "Apps"],
    related: ["bring-your-own-ai-key-to-your-notes", "free-notes-app-for-mac"],
    thumbnail: thumb("art-49", 520, () => <AskDemo />),
    body: () => (
      <>
        <p>
          In the Folevi apps for Mac, iPhone and iPad, Foli AI can run on Apple’s on-device model. Your note is read and answered on the device, with no API key, no credits and nothing sent to Folevi or anyone else.
        </p>

        <h2 id="needs">What you need</h2>
        <ul>
          <li>A Mac, iPhone or iPad that supports Apple Intelligence, with it turned on.</li>
          <li>macOS 26, or iOS or iPadOS 26, or later.</li>
          <li>The Folevi app with a library kept on your devices (no account needed).</li>
        </ul>
        <Shot art="art-49" motion="settings" label="Settings, Foli AI: Apple Intelligence is on, and Folevi picks the model.">
          <OnDeviceModelCard />
        </Shot>
        <p>Choose Apple’s model in Settings → Foli AI.</p>

        <h2 id="can">What it does well</h2>
        <ul>
          <li>Writing help on a selection: rewrite, shorten, fix spelling and grammar.</li>
          <li>Questions about your notes, and follow-ups in a chat.</li>
          <li>Catch me up, a short brief of what’s recent and what’s due.</li>
          <li>Finding the to-dos in a note.</li>
          <li>Translating, a piece at a time.</li>
          <li>The smaller block tools, such as a mind map from a few lines.</li>
        </ul>
        <Shot art="art-49" motion="rise">
          <AskDemo />
        </Shot>

        <h2 id="limits">Where it stops</h2>
        <p>
          Apple’s model is small. It has room for about 4,000 tokens, question and answer together, so a long note is cut to what fits. Large structured answers, such as a flowchart or a wireframe, need more room than it has, and Folevi hides those tools while it’s active, so you won’t see an option that can’t work.
        </p>
        <p>
          If you want the bigger tools, add your own OpenAI, Anthropic or Google key; Folevi then uses it straight from your device (<Link href="/blog/bring-your-own-ai-key-to-your-notes">how keys work</Link>). Some features only Folevi’s servers can run, such as deep research and search by meaning, and those need a Folevi account.
        </p>

        <h2 id="private">Why on-device matters for notes</h2>
        <p>
          Notes hold the things people keep private: health notes, money, early drafts, other people’s names. With Apple’s model, Foli AI can help with them while the text stays on the device you’re holding. Combine it with a library on this device only, or one encrypted with a passphrase, and nothing readable leaves at all.
        </p>
        <p>
          The apps are free on the <Link href="/downloads">downloads page</Link>. For everything Foli AI does with an account, see <Link href="/features/ai-notes">AI notes</Link>.
        </p>
      </>
    ),
  },
  {
    slug: "flashcards-from-your-notes",
    keyword: "make flashcards from notes",
    title: "Make flashcards from your notes, with spaced review",
    description: "Turn any Folevi note into flashcards or a quiz with Foli AI, or make cards from toggles yourself, then review them with spaced repetition (FSRS) every day.",
    excerpt: "A flashcard in Folevi is a toggle in your note. Foli AI can write them for you, and Reviews brings each card back when you’re about to forget it.",
    published: "2026-11-12",
    updated: "2026-11-12",
    author: BLOG_AUTHOR,
    tags: ["Study", "AI"],
    related: ["databases-for-personal-planning", "bring-your-own-ai-key-to-your-notes"],
    thumbnail: thumb("art-49", 520, () => <StudyPicture />),
    body: () => (
      <>
        <p>
          Folevi turns your notes into flashcards and schedules them with spaced repetition. Ask Foli AI to make cards from a note, or make your own from any toggle, and the Reviews page brings them back when they’re due.
        </p>

        <h2 id="cards">A flashcard is a toggle</h2>
        <p>
          The question is the toggle’s line, and the answer is what’s folded inside it. The cards live in the note itself, so they stay next to the material they came from and change when you edit them.
        </p>
        <p>To make one by hand, open a toggle’s block menu and choose Use as flashcard.</p>

        <h2 id="ai">Let Foli AI write them</h2>
        <p>
          Open the note’s AI panel and choose Study, or pick it from the <code>/</code> menu. Foli AI writes flashcards, or a quiz, from the note. Check the cards it makes and fix any that are vague, since a clear question makes for a better review. Making cards uses AI credits, or your own AI key.
        </p>

        <h2 id="review">Reviewing</h2>
        <p>
          Reviews collects the cards that are due from every note you can open. Press Space to see the answer, then rate how well you knew it.
        </p>
        <Shot art="art-49" motion="rise">
          <StudyPicture />
        </Shot>
        <Table
          label="Review ratings"
          head={["Key", "Rating"]}
          rows={[
            ["1", "Again: you didn’t know it. It comes back soon."],
            ["2", "Hard: you got it, with effort."],
            ["3", "Good: you knew it."],
            ["4", "Easy: you knew it at once. It waits longest."],
          ]}
        />
        <p>Each button shows when the card will come back. Reviewing uses no credits.</p>

        <h2 id="fsrs">How the schedule works</h2>
        <p>
          Folevi schedules cards with FSRS, a spaced repetition algorithm that estimates when you’re likely to forget each card and shows it just before then. Cards you find easy space out quickly, and hard ones come back sooner.
        </p>
        <p>
          Up to 20 new cards join your reviews each day. Change that with New cards a day at the top of Reviews: none, 10, 30, 50 or 100. A note’s own review, from its menu, always offers all of its new cards.
        </p>

        <h2 id="daily">Making it a habit</h2>
        <p>
          Home shows Today’s reviews, and Reviews appears in the sidebar once you have cards. In a shared note, each person has their own schedule. Cards in Trash, or in notes you can no longer open, drop out.
        </p>
        <p>
          The Help Center’s <Link href="/help-center/ai-assistant">Foli AI article</Link> has the reference, and <Link href="/pricing">pricing</Link> lists the credits on each plan.
        </p>
      </>
    ),
  },
];
