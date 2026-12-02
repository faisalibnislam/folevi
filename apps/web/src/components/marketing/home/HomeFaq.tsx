import { MONTHLY_CREDITS, PRICES, formatPrice } from "@/lib/plans";
import { FaqSection } from "../parts";
import type { FaqItem } from "../seo";

/** The home page's questions: short answers, the same text as the FAQPage data. */
export const HOME_FAQS: FaqItem[] = [
  {
    q: "Is Folevi really free?",
    a: `Yes. The Mac, iPhone and iPad apps are free with every feature, no account and no limit on notes. You pay only for Folevi Cloud, from ${formatPrice(PRICES.core.month)} a month, and it has a free plan too.`,
  },
  {
    q: "How do my notes sync without an account?",
    a: "Through iCloud Drive, Dropbox or Google Drive, or any folder you pick. Each note is its own file there, and Folevi’s servers never see it. You can also keep a library on one device only.",
  },
  {
    q: "What does Folevi Cloud add?",
    a: `The web app, sharing, editing together, public pages and team workspaces. The Free plan costs nothing; paid plans add storage and Foli AI credits.`,
  },
  {
    q: "Can I use Foli AI without an account?",
    a: `Yes. Use your own OpenAI, Anthropic or Google key, or Apple’s on-device model on Mac, iPhone and iPad. On Folevi Cloud, the Free plan has ${MONTHLY_CREDITS.free} AI credits a month.`,
  },
  {
    q: "Can I host Folevi myself?",
    a: "Yes, for free. Folevi Server (Early Beta) runs on a Linux server or a Synology NAS, and every Folevi app can sign in to it.",
  },
  {
    q: "Is there an app for Windows, Linux or Android?",
    a: "Not yet, they’re coming soon. Until then, the web app works in any browser.",
  },
];

export function HomeFaq() {
  return <FaqSection id="home-faq" title="Questions" faqs={HOME_FAQS} path="/" collapsed />;
}
