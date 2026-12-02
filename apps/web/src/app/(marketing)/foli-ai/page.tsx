import Link from "next/link";
import type { ReactNode } from "react";
import { Brain, Languages, Lightbulb, Mail, Network, Search } from "lucide-react";
import { AiIcon } from "@/components/ai/AiIcon";
import { AI_LANGUAGES } from "@/components/ai/languages";
import { Card, HeaderCard, PageFrame } from "@/components/marketing/cards";
import { AskDemo } from "@/components/marketing/demos/AskDemo";
import { CatchUpDemo } from "@/components/marketing/demos/CatchUpDemo";
import { EditDemo } from "@/components/marketing/demos/EditDemo";
import { FlowchartDemo } from "@/components/marketing/demos/FlowchartDemo";
import { TitleDemo } from "@/components/marketing/demos/TitleDemo";
import { WriteDemo } from "@/components/marketing/demos/WriteDemo";
import { Checks } from "@/components/marketing/Checks";
import { Feature, SmallFeature } from "@/components/marketing/featureRows";
import { ChangesPicture, MeetingPicture, ResearchPicture, StudyPicture, ThinkPicture } from "@/components/marketing/foli/pictures";
import { SignUpPanel } from "@/components/marketing/parts";
import { Play } from "@/components/marketing/Play";
import { pageMetadata } from "@/components/marketing/seo";
import { SIGN_UP_URL } from "@/components/marketing/site";
import { ButtonLink, Eyebrow, Kbd, SectionHeading } from "@/components/marketing/ui";
import { Float, Hand, Mark, Sticker } from "@/components/marketing/fun";
import { AiPiece, CursorPiece } from "@/components/marketing/pieces";
import { CREDIT_PACKS, MONTHLY_CREDITS, PACK_VALID_MONTHS, TIER_NAMES, TRIAL_CREDITS, TRIAL_DAYS, formatPrice } from "@/lib/plans";

export const metadata = pageMetadata({
  title: "Foli AI: the AI assistant in your Folevi workspace",
  description:
    "Foli AI answers from your pages with sources, edits when you approve, writes, translates and draws flowcharts. Use it free with your own AI key on your devices, Apple Intelligence on the Mac, or Folevi Cloud's free credits.",
  path: "/foli-ai",
});

/** One more thing Foli AI does, as a small tile with an icon (and the plans it's on, when not every plan). */
function Extra({ icon, title, plans }: { icon: ReactNode; title: string; plans?: string }) {
  return (
    <li className="mk-card flex items-center gap-3.5 p-4">
      <span aria-hidden="true" className="grid size-9 flex-none place-items-center rounded-control bg-(--glass-hover) text-(--color-heading)">
        {icon}
      </span>
      <div className="min-w-0">
        <h3 className="mk-h3 text-[16px]">{title}</h3>
        {plans ? <p className="mt-0.5 text-[13px] text-muted">{plans}</p> : null}
      </div>
    </li>
  );
}

const PLACES: ReactNode[] = [
  <><b>Floating bar</b> in a note</>,
  <><Kbd>⌘J</Kbd> anywhere else</>,
  <><Kbd>/</Kbd> on an empty line</>,
  <><b>Select text</b> to edit it</>,
  <><b>Foli AI page</b> for every chat</>,
];

export default function FoliPage() {
  return (
    <PageFrame art="art-49">
      <HeaderCard
        crumbs={[
          { name: "Home", path: "/" },
          { name: "Foli AI", path: "/foli-ai" },
        ]}
      >
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-end lg:gap-16">
          <div>
            <AiIcon size={36} />
            <Eyebrow className="mt-6">Foli AI</Eyebrow>
            <h1 className="mk-display mt-5 max-w-[14ch] text-[44px] leading-[0.98] sm:text-[60px] lg:text-[54px] xl:text-[66px] 2xl:text-[80px]">
              The assistant that <Mark kind="squiggle">knows</Mark> your notes.
            </h1>
            <p className="mk-lede mt-6 max-w-[52ch]">Answers from your notes, and edits you approve first.</p>
            <div className="mt-8 flex flex-wrap gap-2.5">
              <ButtonLink href={SIGN_UP_URL} icon="arrow-right">
                Start writing
              </ButtonLink>
              <ButtonLink href="/help-center/ai-assistant" variant="secondary">
                Read the Foli AI guide
              </ButtonLink>
            </div>
          </div>
          <div className="mk-card relative p-6 sm:p-7">
            <span aria-hidden="true" className="pointer-events-none absolute -top-4 right-4">
              <Sticker tone="violet" rotate={7}>
                Try ⌘J
              </Sticker>
            </span>
            <p className="mk-caps">Where to find it</p>
            <ul className="mt-3">
              {PLACES.map((place, i) => (
                <li key={i} className="border-t py-2.5 text-[15px] text-ink mk-hair first:border-t-0 [&_b]:font-semibold [&_b]:text-(--color-heading)">
                  {place}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <Float depth={0.14} delay={500} className="right-[38%] top-24 hidden xl:block">
          <CursorPiece name="Foli AI" />
        </Float>
      </HeaderCard>

      <Card aria-labelledby="ask-title" className="relative">
        <Float depth={0.12} className="right-[9%] top-20 hidden xl:block [--tilt:3deg]">
          <AiPiece text="Found it in 3 notes. Want the short version?" />
        </Float>
        <SectionHeading
          id="ask-title"
          eyebrow="Ask and change"
          title={
            <>
              Ask a question, or ask for a <Mark>change</Mark>.
            </>
          }
          lede="Both happen in the same chat."
        />
        <div className="mt-12 space-y-10 sm:space-y-12">
          <Feature
            eyebrow="Ask"
            title="Answers from your notes, with sources."
            art="art-49"
            picture={<AskDemo />}
            points={[
              <>Click a source to open the note</>,
              <>Attach PDFs, images and spreadsheets</>,
              <>Turn on <b>Web</b> for web sources</>,
            ]}
          />

          <Feature
            reverse
            tint
            eyebrow="Make changes"
            title="Ask for a fix, and Foli AI makes it in the note."
            art="art-27"
            picture={
              <Play>
                <ChangesPicture />
              </Play>
            }
            points={[
              <>Fix, tidy or reorganize a page</>,
              <>Approve each change first</>,
              <>One <b>Undo</b> puts it all back</>,
            ]}
          />
        </div>
      </Card>

      <Card tint aria-labelledby="write-title" className="relative">
        <div aria-hidden="true" className="pointer-events-none absolute right-[12%] top-[176px] hidden xl:block">
          <Hand rotate={5} arrow="down-left">
            no copy and paste
          </Hand>
        </div>
        <SectionHeading id="write-title" eyebrow="Write and edit" title="Write with it, right in the page." lede="It uses the note you’re in as context." />
        <div className="mt-12 space-y-10 sm:space-y-12">
          <Feature
            eyebrow="Edit selected text"
            title="Select text and say what to change."
            art="art-16"
            picture={<EditDemo />}
            points={[
              <>Rewrite, shorten or change the tone</>,
              <>Translate into {AI_LANGUAGES.length} languages</>,
              <>Preview before it replaces anything</>,
            ]}
          />

          <Feature
            reverse
            tint
            eyebrow="Write"
            title="From a blank page to next steps."
            art="art-03"
            picture={<WriteDemo />}
            points={[
              <><b>Continue</b>, <b>Summarize</b> or <b>Outline</b></>,
              <><b>Action items</b> become to-dos</>,
              <>Or describe what you want</>,
            ]}
          />

          <Feature
            stacked
            eyebrow="Flowcharts"
            title="Describe a process and get a flowchart."
            art="art-42"
            picture={<FlowchartDemo />}
            points={[
              <>Write the steps, or one sentence</>,
              <>Change it in words</>,
              <>Every shape stays editable</>,
            ]}
          />
        </div>
      </Card>

      <Card aria-labelledby="think-title" className="relative">
        <SectionHeading
          id="think-title"
          eyebrow="Think, study and meet"
          title={
            <>
              Decide, learn and <Mark kind="circle">follow up</Mark>.
            </>
          }
          lede="On the note you’re in, or just a selection."
        />
        <div className="mt-12 space-y-10 sm:space-y-12">
          <Feature
            eyebrow="Think it through"
            title="Nine ways to work through a decision."
            art="art-12"
            picture={
              <Play>
                <ThinkPicture />
              </Play>
            }
            points={[
              <>Pros and cons, SWOT and a decision matrix</>,
              <>Mind map, SCAMPER and six thinking hats</>,
              <>Weighted totals worked out exactly</>,
            ]}
          />

          <Feature
            reverse
            tint
            eyebrow="Study"
            title="Flashcards and quizzes from any note."
            art="art-40"
            picture={
              <Play>
                <StudyPicture />
              </Play>
            }
            points={[
              <>Written into the note as toggles</>,
              <>Flip cards: <b>Know it</b> or <b>Again</b></>,
              <>Quizzes with explanations and a score</>,
            ]}
          />

          <Feature
            eyebrow="Meetings and voice notes"
            title="From a recording to who does what."
            art="art-38"
            picture={
              <Play>
                <MeetingPicture />
              </Play>
            }
            points={[
              <><b>Transcribe</b> recordings when you choose</>,
              <>Decisions, then to-dos</>,
              <>Owners and due dates filled in</>,
            ]}
          />
        </div>
      </Card>

      <Card tint aria-labelledby="research-title">
        <h2 id="research-title" className="sr-only">
          Research
        </h2>
        <Feature
          reverse
          eyebrow="Research"
          title="A report from the web and your notes."
          art="art-30"
          picture={
            <Play>
              <ResearchPicture />
            </Play>
          }
          points={[
            <>Numbered sources from both</>,
            <>Runs in the background while you write</>,
            <><b>Save as note</b> keeps it</>,
          ]}
        />
      </Card>

      <Card aria-labelledby="more-title">
        <SectionHeading
          id="more-title"
          eyebrow="Around your notes"
          title={
            <>
              And a few <Mark kind="squiggle">smaller</Mark> things.
            </>
          }
        />
        <div className="mt-10 grid gap-6 lg:grid-cols-2">
          <SmallFeature art="art-30" picture={<CatchUpDemo />} title="Catch me up" body="A short brief of your week, from Home." />
          <SmallFeature art="art-01" picture={<TitleDemo />} title="Titles" body="A title from what the note says." />
        </div>
        <ul className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Extra icon={<Languages size={17} />} title="Translate a whole note" />
          <Extra icon={<Lightbulb size={17} />} title="Suggestions under a note" />
          <Extra icon={<Brain size={17} />} title="Memory you control" />
          <Extra icon={<Mail size={17} />} title="Daily or weekly digests" />
          <Extra icon={<Network size={17} />} title="Foli DNA, a map of your notes" plans="Pro, Pro AI and paid teams" />
          <Extra icon={<Search size={17} />} title="Search by meaning" plans="Pro, Pro AI and paid teams" />
        </ul>
      </Card>

      <Card tint aria-labelledby="private-title">
        <div className="grid gap-8 lg:grid-cols-2 lg:items-center lg:gap-16">
          <SectionHeading
            id="private-title"
            eyebrow="Private and in your control"
            title={
              <>
                Your notes stay <Mark kind="circle">yours</Mark>.
              </>
            }
            lede="Foli AI reads only the notes you can open."
          />
          <div className="relative">
            <div aria-hidden="true" className="pointer-events-none absolute -top-14 right-2 hidden xl:block">
              <Hand rotate={-5} arrow="down-left">
                pinky promise
              </Hand>
            </div>
            <Checks
              className="lg:text-[16px]"
              items={[
                <>Not used to train AI models</>,
                <>Every change needs your approval</>,
                <>Switch it off in Settings</>,
              ]}
            />
          </div>
        </div>
      </Card>

      <Card aria-labelledby="apps-ai-title">
        <div className="grid gap-8 lg:grid-cols-2 lg:items-center lg:gap-16">
          <SectionHeading
            id="apps-ai-title"
            eyebrow="Free AI in the apps"
            title={
              <>
                Foli AI that never goes <Mark>through us</Mark>.
              </>
            }
            lede="In a library on your devices, Foli AI works with your own OpenAI, Anthropic or Google key, or with Apple Intelligence on your Mac. It costs nothing on our side and needs no account."
          />
          <div>
            <Checks
              className="lg:text-[16px]"
              items={[
                <>Your own OpenAI, Anthropic or Google key, called straight from your device</>,
                <>Or Apple Intelligence, on your Mac</>,
                <>Your notes go straight from your device to the model, never through Folevi</>,
                <>No Folevi account or AI credits needed</>,
                <>On Folevi Cloud, {TIER_NAMES.free} has {MONTHLY_CREDITS.free} AI credits a month</>,
              ]}
            />
            <p className="mt-6 flex flex-wrap gap-x-8 gap-y-1 text-[15px]">
              <Link href="/features/notes-on-your-devices" className="mk-link inline-flex min-h-11 items-center">
                Notes on your devices
              </Link>
              <Link href="/mac" className="mk-link inline-flex min-h-11 items-center">
                Folevi for Mac
              </Link>
            </p>
          </div>
        </div>
      </Card>

      <Card aria-labelledby="plans-title">
        <SectionHeading id="plans-title" eyebrow="Plans and credits" title="On Folevi Cloud, pay for the AI you use." lede="Every plan can use Foli AI. One credit is one cent of what the AI costs." />
        <dl className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            [TIER_NAMES.free, `${MONTHLY_CREDITS.free} credits a month`],
            [TIER_NAMES.core, "Credit packs only"],
            [TIER_NAMES.pro, `${MONTHLY_CREDITS.pro} credits a month`],
            [TIER_NAMES.pro_ai, `${MONTHLY_CREDITS.pro_ai} credits a month`],
          ].map(([plan, credits]) => (
            <div key={plan} className="mk-card relative p-5">
              <dt className="mk-caps">{plan}</dt>
              <dd className="mk-h3 mt-2 text-[19px]">{credits}</dd>
              {plan === TIER_NAMES.pro_ai ? (
                <span aria-hidden="true" className="pointer-events-none absolute -top-3.5 right-3">
                  <Sticker tone="ink" rotate={6} className="text-[12px]">
                    Most credits
                  </Sticker>
                </span>
              ) : null}
            </div>
          ))}
        </dl>
        <Checks
          className="mt-8"
          items={[
            <>
              New accounts get a {TRIAL_DAYS}-day Pro AI trial with {TRIAL_CREDITS} credits
            </>,
            <>
              Packs on every plan: {CREDIT_PACKS.credits_500.credits.toLocaleString("en-US")} credits for {formatPrice(CREDIT_PACKS.credits_500.priceCents)} or {CREDIT_PACKS.credits_1000.credits.toLocaleString("en-US")} for {formatPrice(CREDIT_PACKS.credits_1000.priceCents)}, valid {PACK_VALID_MONTHS} months
            </>,
            <>Turn Foli AI off on any plan in Settings → Foli AI, and nothing is sent to an AI model</>,
            <>Paid team members each get the plan’s credits</>,
          ]}
        />
        <p className="mt-6 flex flex-wrap gap-x-8 gap-y-1 text-[15px]">
          <Link href="/pricing" className="mk-link inline-flex min-h-11 items-center">
            See pricing
          </Link>
          <Link href="/blog/what-an-ai-credit-is" className="mk-link inline-flex min-h-11 items-center">
            What an AI credit is
          </Link>
          <Link href="/features/ai-notes" className="mk-link inline-flex min-h-11 items-center">
            Foli AI on the features page
          </Link>
        </p>
      </Card>

      <SignUpPanel title="Ask your notes something." body={`Every new account gets ${TRIAL_CREDITS} AI credits to try it, free for ${TRIAL_DAYS} days.`} />
    </PageFrame>
  );
}
