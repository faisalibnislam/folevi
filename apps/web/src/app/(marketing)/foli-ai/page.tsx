import Link from "next/link";
import { AiIcon } from "@/components/ai/AiIcon";
import { AI_LANGUAGES } from "@/components/ai/languages";
import { Card, HeaderCard, PageFrame } from "@/components/marketing/cards";
import { Checks } from "@/components/marketing/Checks";
import { AskDemo } from "@/components/marketing/demos/AskDemo";
import { CatchUpDemo } from "@/components/marketing/demos/CatchUpDemo";
import { EditDemo } from "@/components/marketing/demos/EditDemo";
import { FlowchartDemo } from "@/components/marketing/demos/FlowchartDemo";
import { TitleDemo } from "@/components/marketing/demos/TitleDemo";
import { WriteDemo } from "@/components/marketing/demos/WriteDemo";
import { ControlPicture } from "@/components/marketing/foli/ControlPicture";
import {
  ChangesPicture,
  MeetingPicture,
  MemoryPicture,
  ResearchPicture,
  RoutinePicture,
  StudyPicture,
  TodosPicture,
  TranslatePicture,
} from "@/components/marketing/foli/pictures";
import { Tile } from "@/components/marketing/foli/Tile";
import { FaqSection, SignUpPanel } from "@/components/marketing/parts";
import { Play } from "@/components/marketing/Play";
import { pageMetadata, type FaqItem } from "@/components/marketing/seo";
import { SIGN_UP_URL } from "@/components/marketing/site";
import { ButtonLink, Eyebrow, SectionHeading } from "@/components/marketing/ui";
import {
  CREDIT_PACKS,
  MONTHLY_CREDITS,
  PACK_VALID_MONTHS,
  PLAN_ORDER,
  PRICES,
  TIER_NAMES,
  TRIAL_CREDITS,
  TRIAL_DAYS,
  formatPrice,
} from "@/lib/plans";

const PATH = "/foli-ai";
const GUIDE = "/help-center/ai-assistant";

export const metadata = pageMetadata({
  title: "Foli AI: an AI notes assistant with sources",
  description:
    "Foli AI answers from your notes with sources and edits only what you approve. Research, to-dos, flashcards and more, on your own key or Apple Intelligence.",
  path: PATH,
});

const packs = `${CREDIT_PACKS.credits_500.credits.toLocaleString("en-US")} credits for ${formatPrice(CREDIT_PACKS.credits_500.priceCents)}, or ${CREDIT_PACKS.credits_1000.credits.toLocaleString("en-US")} for ${formatPrice(CREDIT_PACKS.credits_1000.priceCents)}`;

const FAQS: FaqItem[] = [
  {
    q: "Does Foli AI train on my notes?",
    a: "No. Folevi doesn’t use your notes to train AI models, and Google doesn’t use requests to its paid AI service for training either.",
  },
  {
    q: "Which notes can Foli AI read?",
    a: "Only notes you can open yourself. Answers list the notes they came from, and changes to a note wait until you approve them.",
  },
  {
    q: "Can I use Foli AI without credits?",
    a: "Yes. Add your own OpenAI, Anthropic or Google key in Settings, Foli AI, and requests on that key use no credits. Routines, deep research and transcription still use credits. In a library on your Mac, iPhone or iPad, Apple Intelligence can run it on the device.",
  },
  {
    q: "How do I turn Foli AI off?",
    a: "Turn it off in Settings, Foli AI, and the server refuses every AI request from you. Workspace owners and admins can turn it off for the whole workspace.",
  },
  {
    q: "How many AI credits come with each plan?",
    a: `${TIER_NAMES.free} has ${MONTHLY_CREDITS.free} a month, ${TIER_NAMES.pro} ${MONTHLY_CREDITS.pro} and ${TIER_NAMES.pro_ai} ${MONTHLY_CREDITS.pro_ai}. ${TIER_NAMES.core} has none, so it uses credit packs or your own key. Packs are ${packs}, valid ${PACK_VALID_MONTHS} months.`,
  },
];

export default function FoliPage() {
  return (
    <PageFrame>
      <HeaderCard
        crumbs={[
          { name: "Home", path: "/" },
          { name: "Foli AI", path: PATH },
        ]}
      >
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center lg:gap-14">
          <div>
            <AiIcon size={36} />
            <Eyebrow className="mt-6">Foli AI</Eyebrow>
            <h1 className="mk-text-h1 mt-4 max-w-[14ch]">The AI that knows your notes.</h1>
            <p className="mk-text-lead mt-5 max-w-[44ch]">Answers come with their sources. Edits wait for your OK.</p>
            <div className="mt-8 flex flex-wrap gap-2.5">
              <ButtonLink href={SIGN_UP_URL} icon="arrow-right">
                Try Foli AI
              </ButtonLink>
              <ButtonLink href={GUIDE} variant="secondary">
                Foli AI guide
              </ButtonLink>
            </div>
          </div>
          <div className="mk-stage px-4 py-9 sm:px-6 sm:py-10">
            <AskDemo compact />
          </div>
        </div>
      </HeaderCard>

      <Card aria-labelledby="note-title">
        <SectionHeading id="note-title" eyebrow="In a note" title="Ask for it in the page." lede="Select text, press ⌘J or type / to start." />
        <ul className="mt-10 grid gap-x-8 gap-y-12 md:grid-cols-2">
          <Tile art="art-16" title="Edit a selection" line="Rewrite, shorten, fix or change the tone." picture={<EditDemo compact />} />
          <Tile
            art="art-27"
            title="Fix a whole note"
            line="It proposes the changes. You approve them, and one Undo reverses the lot."
            picture={
              <Play>
                <ChangesPicture />
              </Play>
            }
          />
          <Tile
            wide
            art="art-42"
            title="Draw it from a sentence"
            line="Flowcharts, mind maps, charts, tables, stickies and wireframes. Every shape stays editable."
            picture={<FlowchartDemo />}
          />
          <Tile art="art-03" title="Write the next part" line="Continue, summarize, outline, or say what you need." picture={<WriteDemo />} />
          <Tile
            art="art-38"
            title="Find to-dos"
            line="Action items become to-dos, with the person and the date."
            picture={
              <Play>
                <TodosPicture />
              </Play>
            }
          />
          <Tile
            art="art-01"
            title="Translate"
            line={`A whole note, or a selection, into ${AI_LANGUAGES.length} languages.`}
            picture={
              <Play>
                <TranslatePicture />
              </Play>
            }
          />
          <Tile art="art-49" title="Name it" line="A title from what the note says." picture={<TitleDemo />} />
        </ul>
      </Card>

      <Card tint aria-labelledby="across-title">
        <SectionHeading id="across-title" eyebrow="Across your notes" title="Let it do the legwork." />
        <ul className="mt-10 grid gap-x-8 gap-y-12 md:grid-cols-2">
          <Tile
            art="art-30"
            title="Deep research"
            line="A report from the web and your notes, with numbered sources."
            picture={
              <Play>
                <ResearchPicture />
              </Play>
            }
          />
          <Tile art="art-12" title="Catch me up" line="A short brief of your week, on Home." picture={<CatchUpDemo />} />
          <Tile
            art="art-38"
            title="Transcribe a meeting"
            line="From a recording to decisions and who does what."
            picture={
              <Play>
                <MeetingPicture />
              </Play>
            }
          />
          <Tile
            art="art-40"
            title="Flashcards and quizzes"
            line="Made from any note, then brought back for review when they’re due."
            picture={
              <Play>
                <StudyPicture />
              </Play>
            }
          />
          <Tile
            art="art-03"
            title="Routines"
            badge={`${TIER_NAMES.pro} and ${TIER_NAMES.pro_ai}`}
            line="A Morning brief each day and Open loops each week, written as notes."
            picture={
              <Play>
                <RoutinePicture />
              </Play>
            }
          />
          <Tile
            art="art-27"
            title="Memory"
            line="How you like it to write. It keeps only what you save."
            picture={
              <Play>
                <MemoryPicture />
              </Play>
            }
          />
        </ul>
      </Card>

      <Card aria-labelledby="control-title">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-center lg:gap-16">
          <div>
            <SectionHeading id="control-title" eyebrow="Privacy and control" title="You decide what it sees." />
            <Checks
              className="mt-8"
              items={[
                <>It reads only notes you can open</>,
                <>Folevi never trains AI on your notes</>,
                <>Off for you, or for a whole workspace</>,
                <>Your own OpenAI, Anthropic or Google key</>,
                <>Apple Intelligence in the free Mac, iPhone and iPad apps</>,
              ]}
            />
            <p className="mt-6 mk-text-small">
              <Link href="/privacy#ai" className="mk-link inline-flex min-h-11 items-center">
                How Foli AI handles your notes
              </Link>
            </p>
          </div>
          <div className="mk-stage px-4 py-9 sm:px-6 sm:py-10">
            <ControlPicture />
          </div>
        </div>
      </Card>

      <Card tint aria-labelledby="plans-title">
        <SectionHeading id="plans-title" eyebrow="Credits and plans" title="On Folevi Cloud, credits pay for it." lede="Your own key and Apple Intelligence use none." />
        <dl className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PLAN_ORDER.map((tier) => (
            <div key={tier} className="mk-card flex flex-col p-5">
              <dt className="mk-text-label text-muted">{TIER_NAMES[tier]}</dt>
              <dd className="mt-3 flex items-baseline gap-1.5">
                <span className="mk-text-h2 tabular-nums">{MONTHLY_CREDITS[tier]}</span>
                <span className="mk-text-small text-muted">credits a month</span>
              </dd>
              <dd className="mt-auto pt-3 mk-text-caption text-muted">{tier === "free" ? `${formatPrice(0)}, always` : `${formatPrice(PRICES[tier].month)} a month`}</dd>
            </div>
          ))}
        </dl>
        <Checks
          size="sm"
          className="mt-8"
          items={[
            <>
              New accounts: a {TRIAL_DAYS}-day {TIER_NAMES.pro_ai} trial with {TRIAL_CREDITS} credits
            </>,
            <>
              Packs on any plan: {packs}, valid {PACK_VALID_MONTHS} months
            </>,
          ]}
        />
        <p className="mt-6 flex flex-wrap gap-x-8 gap-y-1 mk-text-small">
          <Link href="/pricing" className="mk-link inline-flex min-h-11 items-center">
            See pricing
          </Link>
          <Link href="/blog/what-an-ai-credit-is" className="mk-link inline-flex min-h-11 items-center">
            What an AI credit is
          </Link>
          <Link href={GUIDE} className="mk-link inline-flex min-h-11 items-center">
            Foli AI in the Help Center
          </Link>
        </p>
      </Card>

      <FaqSection title="Questions" faqs={FAQS} path={PATH} collapsed />

      <SignUpPanel title="Ask your notes something." body={`New accounts get ${TRIAL_CREDITS} AI credits to try it, free for ${TRIAL_DAYS} days.`} />
    </PageFrame>
  );
}
