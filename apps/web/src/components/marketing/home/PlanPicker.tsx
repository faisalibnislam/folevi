"use client";

import { AiIcon } from "@/components/ai/AiIcon";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Check } from "lucide-react";
import { PLANS, PLAN_ORDER, TRIAL_DAYS, TRIAL_TIER, WORKSPACE_PLANS, formatPrice, monthlyEquivalent, yearlySavingPercent, type PersonalPlanCard, type WorkspacePlanCard } from "@/lib/plans";
import { SIGN_UP_URL } from "../site";
import { ButtonLink, cx } from "../ui";
import { Sticker } from "../fun";

type Audience = "personal" | "team";
type Interval = "month" | "year";

/**
 * A segmented control (the app's .ui-seg look) that behaves as a radio group: one tab stop, arrow keys move
 * the choice. Never an OS control.
 */
function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ value: T; label: ReactNode }>; onChange: (next: T) => void }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = options.findIndex((o) => o.value === value);
    const n = options.length;
    const next = e.key === "ArrowRight" || e.key === "ArrowDown" ? (i + 1) % n : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (i - 1 + n) % n : e.key === "Home" ? 0 : e.key === "End" ? n - 1 : -1;
    const option = options[next];
    if (!option) return;
    e.preventDefault();
    onChange(option.value);
    refs.current[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className="mk-seg w-fit" onKeyDown={onKeyDown}>
      {options.map((o, i) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)}
            className="mk-seg-item inline-flex h-8 items-center gap-2 px-4 mk-text-small font-medium"
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function FeatureList({ items }: { items: string[] }) {
  return (
    <ul className="mt-5 flex-1 space-y-2.5 border-t mk-hair pt-5">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-2.5 mk-text-body leading-snug text-ink">
          <Check size={16} strokeWidth={2.5} aria-hidden="true" className="mt-0.5 flex-none text-(--mk-violet-strong)" />
          {item}
        </li>
      ))}
    </ul>
  );
}

function PlanCard({ card, audience, interval, headingLevel }: { card: PersonalPlanCard | WorkspacePlanCard; audience: Audience; interval: Interval; headingLevel: "h2" | "h3" }) {
  const Heading = headingLevel;
  const team = audience === "team";
  const free = card.tier === "free";
  // The plan the trial gives is the one highlighted.
  const featured = card.tier === TRIAL_TIER;
  const perMember = team ? "per member " : "";
  let price = formatPrice(0);
  let unit = "";
  let note = team ? "Nobody is billed" : "No card required";
  if (card.tier !== "free") {
    if (interval === "month") {
      price = formatPrice(card.monthlyCents);
      unit = `${perMember}/ month`;
      note = `or ${formatPrice(card.yearlyCents)} ${perMember}a year`;
    } else {
      price = formatPrice(card.yearlyCents);
      unit = `${perMember}/ year`;
      note = `${monthlyEquivalent(card.yearlyCents)} ${perMember}a month, billed yearly`;
    }
  }
  // Pro AI is the plan with the most AI credits (as on Home).
  const sticker = card.tier === "pro_ai" ? "Most AI" : null;
  const cta = free ? "Start free" : featured && !team ? `Try ${TRIAL_DAYS} days free` : `Start with ${card.name}`;
  return (
    <div
      role="group"
      aria-label={`${card.name} plan`}
      className={cx("mk-card relative flex flex-col p-6 sm:p-7", sticker ? "shadow-[var(--shadow-edge),var(--shadow-resting),inset_0_0_0_1.5px_var(--mk-violet)]" : featured && "shadow-[var(--shadow-edge),var(--shadow-resting),inset_0_0_0_1.5px_color-mix(in_oklab,var(--color-heading)_22%,transparent)]")}
    >
      <div className="flex min-h-7 items-center gap-2">
        <Heading className="flex items-center gap-1.5 mk-text-h4">
          {/* The plans with the most AI credits carry Foli AI's flower. */}
          {card.tier === "pro" || card.tier === "pro_ai" ? <AiIcon size={16} /> : null}
          {card.name}
        </Heading>
      </div>
      {/* Stuck on the card's corner; it says something, so it stays readable. */}
      {sticker ? (
        <Sticker shine tone="violet" rotate={card.tier === "pro_ai" ? 6 : -6} className="absolute -top-3 right-4">
          {sticker}
        </Sticker>
      ) : null}
      <p className="mt-5 flex flex-wrap items-baseline gap-x-1.5">
        <span className="mk-text-h2 leading-none!">{price}</span>
        {unit ? <span className="mk-text-small text-muted">{unit}</span> : null}
      </p>
      <p className="mt-2 min-h-[42px] mk-text-small text-muted">{note}</p>
      <p className="mt-3 mk-text-body text-ink">{card.blurb}</p>
      <FeatureList items={card.features} />
      <ButtonLink href={SIGN_UP_URL} className="mt-7 h-auto! min-h-11 w-full gap-1.5 whitespace-normal px-2.5! py-2.5 text-center leading-tight" icon="arrow-right" size="md" variant={featured ? undefined : "secondary"}>
        {cta}
      </ButtonLink>
    </div>
  );
}

/** What yearly saves (yearly is 10 months' price), worked out from PRICES so it follows any price change. */
const PAID_TIERS = PLAN_ORDER.filter((t): t is Exclude<typeof t, "free"> => t !== "free");
const SAVINGS = PAID_TIERS.map((t) => yearlySavingPercent(t));
const savingLabel = Math.min(...SAVINGS) === Math.max(...SAVINGS) ? `Save ${SAVINGS[0]}%` : `Save up to ${Math.max(...SAVINGS)}%`;

/**
 * The four plans (marketing home and /pricing), for you or for a team, paid monthly or yearly. Prices,
 * limits and features all come from lib/plans. Team prices are per member.
 */
export function PlanPicker({ headingLevel = "h3", align = "left" }: { headingLevel?: "h2" | "h3"; align?: "left" | "center" }) {
  const [audience, setAudience] = useState<Audience>("personal");
  const [interval, setBilling] = useState<Interval>("month");
  const team = audience === "team";
  return (
    <div>
      <div className={cx("flex flex-wrap items-center gap-3", align === "center" && "justify-center")}>
        <Segmented
          label="Plans for"
          value={audience}
          onChange={setAudience}
          options={[
            { value: "personal", label: "Personal" },
            { value: "team", label: "Team" },
          ]}
        />
        <Segmented
          label="Billing"
          value={interval}
          onChange={setBilling}
          options={[
            { value: "month", label: "Monthly" },
            {
              value: "year",
              label: (
                <>
                  Yearly{" "}
                  <span className="rounded-tiny bg-(--mk-violet-soft) px-1.5 py-px mk-text-label text-(--color-heading)">
                    {savingLabel}
                  </span>
                </>
              ),
            },
          ]}
        />
      </div>
      <p aria-live="polite" className={cx("mt-4 max-w-[64ch] mk-text-small text-muted", align === "center" && "mx-auto text-center")}>
        {team
          ? "For a workspace. Paid plans are billed per member, and every member gets the plan’s storage and AI credits there. Guests are free."
          : "For you: your Personal, your devices and your AI credits. A personal plan never changes a workspace’s plan."}
      </p>
      <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {PLAN_ORDER.map((tier) => (
          <PlanCard key={tier} card={team ? WORKSPACE_PLANS[tier] : PLANS[tier]} audience={audience} interval={interval} headingLevel={headingLevel} />
        ))}
      </div>
    </div>
  );
}
