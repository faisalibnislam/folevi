import { PlanPicker } from "@/components/marketing/home/PlanPicker";
import {
  CREDIT_PACKS,
  CREDIT_PACK_ORDER,
  MONTHLY_CREDITS,
  PACK_VALID_MONTHS,
  PLAN_ORDER,
  PRICES,
  STORAGE_BYTES,
  TIER_NAMES,
  TRIAL_CREDITS,
  TRIAL_DAYS,
  TRIAL_TIER,
  formatPrice,
  sizeLabel,
} from "@/lib/plans";
import { pageMetadata, type FaqItem } from "@/components/marketing/seo";
import { APP_STORE_URL, IOS_REQUIREMENT, MAC_DOWNLOAD_URL, MAC_REQUIREMENT } from "@/components/marketing/site";
import { LibraryPlaces } from "@/components/marketing/mac/LibraryPlaces";
import { SyncPlacesRow } from "@/components/marketing/SyncMarks";
import { Card, HeaderCard, PageFrame } from "@/components/marketing/cards";
import { Checks } from "@/components/marketing/Checks";
import { FaqSection } from "@/components/marketing/parts";
import { Play } from "@/components/marketing/Play";
import { Float, Hand, Mark, Sticker } from "@/components/marketing/fun";
import { CursorPiece, TaskPiece } from "@/components/marketing/pieces";
import { ButtonLink, Eyebrow, cx } from "@/components/marketing/ui";

const trialName = TIER_NAMES[TRIAL_TIER];
const gb = sizeLabel;
const credits = (n: number) => n.toLocaleString("en-US");

export const metadata = pageMetadata({
  title: `Pricing: free apps, Folevi Cloud from ${formatPrice(PRICES.core.month)} a month`,
  description: `The Folevi apps for Mac, iPhone and iPad are free and sync through your own iCloud Drive, Dropbox or Google Drive. Folevi Cloud starts at ${formatPrice(PRICES.core.month)} a month.`,
  path: "/pricing",
});

/** Rough costs of common AI actions, in credits (1 credit is one cent of AI cost). */
const CREDIT_EXAMPLES: Array<{ action: string; cost: string }> = [
  { action: "Rewrite a paragraph", cost: "about 1" },
  { action: "Ask Foli AI about your notes", cost: "about 2" },
  { action: "Make a flowchart", cost: "3 to 5" },
];

// Plain answers: the same text feeds the FAQPage structured data. They open on click.
const faqs: FaqItem[] = [
  {
    q: "Are the apps free?",
    a: `Yes, with every feature and no account. The Mac, iPhone and iPad apps keep your notes in iCloud Drive, Dropbox, Google Drive, any folder or on the device, and Folevi’s servers never see them. Mac needs ${MAC_REQUIREMENT}; iPhone and iPad need ${IOS_REQUIREMENT}.`,
  },
  {
    q: "What about the web app?",
    a: "It’s free too, with a Folevi Cloud account on the Free plan, or with your own Folevi Server.",
  },
  {
    q: "Can I host Folevi myself?",
    a: "Yes, for free. Folevi Server (Early Beta) runs on your own Linux machine or Synology NAS, and every Folevi app can sync with it.",
  },
  {
    q: "Can I use Foli AI without paying?",
    a: `Yes. Use your own OpenAI, Anthropic or Google key, or Apple’s on-device model on Mac, iPhone and iPad. On Folevi Cloud, ${TIER_NAMES.free} has ${MONTHLY_CREDITS.free} AI credits a month.`,
  },
  {
    q: "How does the free trial work?",
    a: `New accounts get ${trialName} free for ${TRIAL_DAYS} days with ${TRIAL_CREDITS} AI credits and no card. After that you move to ${TIER_NAMES.free} unless you pick a plan. Nothing is charged automatically.`,
  },
  {
    q: "When do AI credits reset?",
    a: `Every month, and unused ones don’t carry over. Credit packs last ${PACK_VALID_MONTHS} months and are used after your monthly credits run out.`,
  },
  {
    q: "How are team plans billed?",
    a: "Per member. Each member gets the plan’s storage and AI credits in that workspace. Guests are free.",
  },
  {
    q: "Can I cancel?",
    a: "Yes, any time in Settings → Plan & billing. Your plan runs to the end of the period you paid for, then moves to Free. Your notes stay yours and you can export everything.",
  },
  {
    q: "How are taxes handled?",
    a: "Prices are in US dollars. Polar, our merchant of record, adds any sales tax or VAT at checkout and sends receipts.",
  },
];

export default function PricingPage() {
  const maxCredits = Math.max(...PLAN_ORDER.map((tier) => MONTHLY_CREDITS[tier]));
  return (
    <PageFrame>
      <HeaderCard>
        <Float depth={0.04} className="right-[2%] top-3 max-xl:hidden [--tilt:4deg]">
          <TaskPiece text="Pick a plan" due="Later" />
        </Float>
        <Float depth={0.08} delay={900} className="bottom-[10%] right-[33%] max-xl:hidden">
          <CursorPiece name="You" tone="ink" />
        </Float>
        <Eyebrow>Pricing</Eyebrow>
        <h1 className="mk-text-h1 mt-5 max-w-[15ch]">
          The apps are <Mark kind="circle">free.</Mark>
        </h1>
        <p className="mk-text-lead mt-5 max-w-[52ch]">
          Folevi for Mac, iPhone and iPad costs nothing and syncs through your own cloud. No account.
        </p>
        <SyncPlacesRow className="mt-6" />
        <div className="mt-8 flex flex-wrap gap-2.5">
          <ButtonLink href={MAC_DOWNLOAD_URL} lead="mac">
            Download for Mac
          </ButtonLink>
          <ButtonLink href={APP_STORE_URL} lead="app-store">
            App Store
          </ButtonLink>
        </div>
      </HeaderCard>

      <Card aria-labelledby="apps-title" className="relative">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-center lg:gap-16">
          <div className="relative">
            <p className="absolute -top-3 right-0 sm:right-4" aria-hidden="true">
              <Sticker tone="violet" rotate={6}>
                No account
              </Sticker>
            </p>
            <Eyebrow>The Folevi apps</Eyebrow>
            <h2 id="apps-title" className="mt-4 flex items-baseline gap-3">
              <span className="mk-text-h2">$0</span> <span className="mk-text-small font-semibold text-(--color-heading)">forever</span>
            </h2>
            <p className="mk-text-lead mt-3 max-w-[48ch]">Every feature, on your devices.</p>
            <Checks
              className="mt-6"
              items={[
                <>Mac, iPhone and iPad</>,
                <>Notes in iCloud Drive, Dropbox, Google Drive or any folder</>,
                <>Foli AI with your own key or Apple’s on-device model</>,
                <>Free Folevi Server (Early Beta) if you’d rather self-host</>,
              ]}
            />
            <p className="mt-6 mk-text-small text-muted">
              The web app needs an account, and the Free plan costs nothing. Sharing, workspaces and the web clipper need one too.
            </p>
          </div>
          <LibraryPlaces className="mx-auto w-full max-w-[420px]" />
        </div>
      </Card>

      <Card aria-labelledby="cloud-title">
        <h2 id="cloud-title" className="mk-text-h2">
          Folevi <Mark>Cloud</Mark>
        </h2>
        <p className="mk-text-lead mt-3 mb-8 max-w-[60ch]">
          Our sync, storage and AI credits. Try {trialName} free for {TRIAL_DAYS} days, no card.
        </p>
        <PlanPicker headingLevel="h3" />
        <p className="mt-5 mk-text-caption text-muted">Prices in US dollars. Any sales tax or VAT is added at checkout.</p>
      </Card>

      <Card tint aria-labelledby="credits-title">
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
          <h2 id="credits-title" className="mk-text-h2">
            AI <Mark>credits</Mark>
          </h2>
          <div aria-hidden="true" className="relative pb-1 pr-10 max-lg:hidden">
            <Hand rotate={4} arrow="down-right">
              top up when you run low
            </Hand>
          </div>
        </div>
        <p className="mk-text-lead mt-3 max-w-[60ch]">One credit is one cent of what our AI costs.</p>
        <div className="mt-8 grid gap-4 lg:grid-cols-2">
          <div className="mk-card p-6 sm:p-7">
            <h3 className="mk-text-h4">What a credit buys</h3>
            <dl className="mt-4 border-y mk-hair mk-text-small">
              {CREDIT_EXAMPLES.map((e, i) => (
                <div key={e.action} className={cx("flex items-baseline justify-between gap-4 py-2.5", i > 0 && "border-t mk-hair")}>
                  <dt className="text-ink">{e.action}</dt>
                  <dd className="flex-none text-muted">{e.cost}</dd>
                </div>
              ))}
            </dl>
            <h4 className="mt-6 mk-text-h4">Credits each month</h4>
            <Play className="mt-3">
              <ul className="space-y-2.5 mk-text-small text-ink">
                {PLAN_ORDER.map((tier) => {
                  const n = MONTHLY_CREDITS[tier];
                  return (
                    <li key={tier} data-step className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] items-center gap-3">
                      <span>{TIER_NAMES[tier]}</span>
                      <span aria-hidden="true" className="h-2 rounded-tiny bg-(--color-surface-sunken)">
                        <span className="block h-full rounded-tiny bg-(--color-heading)" style={{ width: `${(n / maxCredits) * 100}%` }} />
                      </span>
                      <span className="text-muted">{n === 0 ? "Packs only" : tier === "pro_ai" ? `${credits(n)}, fair use` : credits(n)}</span>
                    </li>
                  );
                })}
              </ul>
            </Play>
          </div>
          <div className="mk-card flex flex-col p-6 sm:p-7">
            <h3 className="mk-text-h4">Credit packs</h3>
            <p className="mt-2 mk-text-body text-ink">One-time top-ups on any plan, valid for {PACK_VALID_MONTHS} months.</p>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {CREDIT_PACK_ORDER.map((id) => {
                const pack = CREDIT_PACKS[id];
                return (
                  <li key={id} className="rounded-control bg-(--color-surface-sunken) p-4">
                    <p className="mk-text-small font-semibold text-(--color-heading)">{credits(pack.credits)} credits</p>
                    <p className="mk-text-h2 mt-2">{formatPrice(pack.priceCents)}</p>
                  </li>
                );
              })}
            </ul>
            <p className="mt-4 mk-text-caption text-muted">
              Storage: {TIER_NAMES.free} {gb(STORAGE_BYTES.free)}, {TIER_NAMES.core} {gb(STORAGE_BYTES.core)}, {TIER_NAMES.pro} {gb(STORAGE_BYTES.pro)}, {TIER_NAMES.pro_ai} {gb(STORAGE_BYTES.pro_ai)}.
            </p>
          </div>
        </div>
      </Card>

      <FaqSection faqs={faqs} path="/pricing" collapsed />
    </PageFrame>
  );
}
