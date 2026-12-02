import Link from "next/link";
import { SupportForm } from "@/components/support/SupportForm";
import { FaqSection } from "@/components/marketing/parts";
import { pageMetadata, type FaqItem } from "@/components/marketing/seo";
import { OPERATOR, OPERATOR_ADDRESS, SECURITY_EMAIL, SUPPORT_EMAIL, WEB_APP_URL } from "@/components/marketing/site";
import { ButtonLink, Eyebrow, container, cx } from "@/components/marketing/ui";
import { Float, Hand, Mark } from "@/components/marketing/fun";
import { MentionPiece } from "@/components/marketing/pieces";
import { HeaderCard, PageFrame } from "@/components/marketing/cards";

export const metadata = pageMetadata({
  title: "Folevi support: Help Center and contact",
  description:
    "Get help with Folevi: search the Help Center, read quick answers about your account, sync and billing, or send a request and a person on the team replies.",
  path: "/support",
});

// Every answer states what the product does today. The same text feeds the FAQPage structured data, so answers are
// plain sentences. They open on click. Longer how-tos live in the Help Center.
const faqs: FaqItem[] = [
  {
    q: "I didn’t get the confirmation email.",
    a: "Check your spam folder first. The link works once and expires after 24 hours. On the “Check your inbox” screen you can send a new one.",
  },
  {
    q: "How do I reset my password?",
    a: "Choose “Forgot your password?” on the sign-in page. The reset link works once and expires after an hour.",
  },
  {
    q: "I lost the phone with my authenticator app.",
    a: "When you sign in, choose “Use a backup code instead” and enter one of your saved backup codes. Then set up two-step verification again in Settings → Security. With no codes left, write to us from the address on your account.",
  },
  {
    q: "Do I need an account?",
    a: "Not for the Mac, iPhone and iPad apps. They’re free and keep your notes in iCloud Drive, Dropbox, Google Drive, any folder or on the device. The web app, sharing and AI credits need a Folevi account.",
  },
  {
    q: "Does Folevi work offline?",
    a: "Yes. Every change is saved on your device first and syncs when you reconnect.",
  },
  {
    q: "How do I change or cancel my plan?",
    a: "Open Settings → Plan & billing. A canceled plan runs to the end of the period you paid for, then moves to Free. Prices are on the Pricing page.",
  },
  {
    q: "How do I delete my account?",
    a: "Open Settings → Security → Delete account. Deletion waits 7 days, and signing in cancels it. After that, your account and any workspace only you use are deleted for good.",
  },
  {
    q: "Can Folevi support read my notes?",
    a: "No. Our admin tools can’t open your pages, comments or files, so don’t paste private notes into a request unless you want us to see them.",
  },
];

const elsewhere: Array<{ title: string; body: React.ReactNode }> = [
  {
    title: "Email",
    body: (
      <a className="mk-link" href={`mailto:${SUPPORT_EMAIL}`}>
        {SUPPORT_EMAIL}
      </a>
    ),
  },
  {
    title: "Signed in?",
    body: (
      <>
        Ask from Help in the app, linked to your account.{" "}
        <a className="mk-link" href={`${WEB_APP_URL}/help`}>
          Open Help
        </a>
      </>
    ),
  },
  {
    title: "Help Center",
    body: (
      <Link className="mk-link" href="/help-center">
        Guides for every feature
      </Link>
    ),
  },
  {
    title: "Status",
    body: (
      <Link className="mk-link" href="/status">
        Check status
      </Link>
    ),
  },
  {
    title: "Security reports",
    body: (
      <a className="mk-link" href={`mailto:${SECURITY_EMAIL}`}>
        {SECURITY_EMAIL}
      </a>
    ),
  },
  {
    title: "By mail",
    body: (
      <>
        Folevi is operated by{" "}
        <a className="mk-link" href={OPERATOR.url}>
          {OPERATOR.name}
        </a>
        , {OPERATOR_ADDRESS}.
      </>
    ),
  },
];

export default function SupportPage() {
  return (
    <PageFrame>
      <HeaderCard>
        <Float depth={0.08} className="bottom-[18%] right-[24%] max-xl:hidden [--tilt:-3deg]">
          <MentionPiece name="Folevi" />
        </Float>
        <div aria-hidden="true" className="pointer-events-none absolute bottom-12 right-[8%] z-10 hidden lg:block">
          <Hand rotate={-5} arrow="up-left">
            real people, promise
          </Hand>
        </div>
        <Eyebrow>Support</Eyebrow>
        <h1 className="mk-text-h1 mt-5 max-w-[15ch]">
          How can we <Mark kind="circle">help?</Mark>
        </h1>
        <p className="mk-text-lead mt-5 max-w-[52ch]">Most answers are in the Help Center. For anything else, a person on the team replies by email.</p>
        <div className="mt-8">
          <ButtonLink href="/help-center" icon="arrow-right">
            Open the Help Center
          </ButtonLink>
        </div>
      </HeaderCard>
      <div className={cx(container, "grid gap-(--mk-stack-gap) lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]")}>
        <section aria-labelledby="contact-title" className="mk-box relative px-5 py-8 sm:p-8 lg:p-10">
          <h2 id="contact-title" className="mk-text-h3">
            Contact <Mark>support</Mark>
          </h2>
          <p className="mt-2 mk-text-body text-muted">We confirm by email with a request number.</p>
          <div className="mt-6">
            <SupportForm variant="site" />
          </div>
        </section>

        <aside aria-labelledby="elsewhere-title" className="mk-box self-start px-5 py-8 sm:p-8">
          <h2 id="elsewhere-title" className="mk-caps">
            Other ways to get help
          </h2>
          <ul className="mt-4 space-y-5">
            {elsewhere.map((item) => (
              <li key={item.title} className="border-t mk-hair pt-5 first:border-t-0 first:pt-0">
                <h3 className="mk-text-h4">{item.title}</h3>
                <p className="mt-1 mk-text-body text-muted">{item.body}</p>
              </li>
            ))}
          </ul>
        </aside>
      </div>

      <FaqSection title="Common questions" faqs={faqs} path="/support" collapsed />
    </PageFrame>
  );
}
