import { expect, test } from "@playwright/test";
import { APP } from "./helpers";

// The public pricing page: the free apps first, then Folevi Cloud's four plans for Personal or Team, monthly or
// yearly, then AI credits, credit packs and the questions. Prices come from the plan catalog (convex/lib/plans.ts).
const SITE = APP.replace("://app.", "://");

test("the pricing page switches between Personal and Team, monthly and yearly", async ({ page }) => {
  await page.goto(`${SITE}/pricing`);
  await expect(page.getByRole("heading", { level: 1, name: "The apps are free." })).toBeVisible();

  const plans = page.getByRole("region", { name: "Folevi Cloud" });
  const card = (name: string) => plans.getByRole("group", { name: `${name} plan` });
  for (const name of ["Free", "Core", "Pro", "Pro AI"]) await expect(plans.getByRole("heading", { level: 3, name, exact: true })).toBeVisible();

  const audience = plans.getByRole("radiogroup", { name: "Plans for" });
  const billing = plans.getByRole("radiogroup", { name: "Billing" });
  await expect(audience.getByRole("radio", { name: "Personal" })).toHaveAttribute("aria-checked", "true");
  // Monthly first (owner, 2026-12-02); the Yearly tab says what it saves.
  await expect(billing.getByRole("radio", { name: /^Monthly/ })).toHaveAttribute("aria-checked", "true");
  await expect(billing.getByRole("radio", { name: /^Yearly/ })).toContainText("Save 17%");

  await expect(card("Free").getByText("$0", { exact: true })).toBeVisible();
  await expect(card("Core").getByText("$2", { exact: true })).toBeVisible();
  await expect(card("Pro").getByText("$4", { exact: true })).toBeVisible();
  await expect(card("Pro AI").getByText("$10", { exact: true })).toBeVisible();
  await expect(card("Core").getByText("/ month", { exact: true })).toBeVisible();
  await expect(card("Core").getByText("or $20 a year")).toBeVisible();

  await expect(card("Free").getByText("30 AI credits a month")).toBeVisible();
  await expect(card("Core").getByText("No AI credits included: buy credits when you want Foli AI")).toBeVisible();
  await expect(card("Pro AI").getByText("450 AI credits a month, the most of any plan")).toBeVisible();
  await expect(card("Pro AI").getByRole("link", { name: /^Try 7 days free/ })).toBeVisible();

  await billing.getByRole("radio", { name: /^Yearly/ }).click();
  await expect(billing.getByRole("radio", { name: /^Yearly/ })).toHaveAttribute("aria-checked", "true");
  await expect(card("Core").getByText("$20", { exact: true })).toBeVisible();
  await expect(card("Pro").getByText("$40", { exact: true })).toBeVisible();
  await expect(card("Pro AI").getByText("$100", { exact: true })).toBeVisible();
  await expect(card("Core").getByText("/ year", { exact: true })).toBeVisible();
  await expect(card("Core").getByText("$1.66 a month, billed yearly")).toBeVisible();
  await expect(card("Core").getByText("$2", { exact: true })).toHaveCount(0);

  // Arrow keys move between the segments, like the app's segmented controls.
  await audience.getByRole("radio", { name: "Personal" }).focus();
  await page.keyboard.press("ArrowRight");
  await expect(audience.getByRole("radio", { name: "Team" })).toHaveAttribute("aria-checked", "true");
  await expect(audience.getByRole("radio", { name: "Team" })).toBeFocused();
  await expect(card("Pro").getByText("$40", { exact: true })).toBeVisible();
  await expect(card("Pro").getByText("per member / year", { exact: true })).toBeVisible();
  await expect(card("Pro").getByText("10 GB per member")).toBeVisible();
  await expect(card("Pro AI").getByText("450 AI credits per member a month, the most of any plan")).toBeVisible();
  await expect(card("Free").getByText("Nobody is billed")).toBeVisible();

  await billing.getByRole("radio", { name: /^Monthly/ }).click();
  await expect(card("Pro").getByText("$4", { exact: true })).toBeVisible();
  await expect(card("Pro").getByText("per member / month", { exact: true })).toBeVisible();

  await audience.getByRole("radio", { name: "Personal" }).click();
  await expect(card("Pro").getByText("/ month", { exact: true })).toBeVisible();
  await expect(plans.getByText(/per member/)).toHaveCount(0);
});

test("the pricing page explains AI credits and credit packs, answers questions, and has no em dash", async ({ page }) => {
  await page.goto(`${SITE}/pricing`);
  const credits = page.getByRole("region", { name: "AI credits" });
  await expect(credits.getByRole("heading", { level: 3, name: "What a credit buys" })).toBeVisible();
  await expect(credits.getByText("about 1", { exact: true })).toBeVisible();
  await expect(credits.getByText("about 2", { exact: true })).toBeVisible();
  await expect(credits.getByText("3 to 5", { exact: true })).toBeVisible();
  await expect(credits.getByRole("heading", { level: 3, name: "Credit packs" })).toBeVisible();
  await expect(credits.getByText("$8", { exact: true })).toBeVisible();
  await expect(credits.getByText("$15", { exact: true })).toBeVisible();

  const faq = page.getByRole("region", { name: "Questions" });
  for (const q of [
    "Are the apps free?",
    "What about the web app?",
    "Can I host Folevi myself?",
    "Can I use Foli AI without paying?",
    "How does the free trial work?",
    "When do AI credits reset?",
    "How are team plans billed?",
    "Can I cancel?",
    "How are taxes handled?",
  ])
    await expect(faq.getByText(q, { exact: true })).toBeVisible();
  // Answers open on click.
  await expect(faq.getByText(/merchant of record/)).toBeHidden();
  await faq.getByText("How are taxes handled?", { exact: true }).click();
  await expect(faq.getByText(/merchant of record/)).toBeVisible();
  await faq.getByText("How does the free trial work?", { exact: true }).click();
  await expect(faq.getByText(/7 days with 100 AI credits and no card/)).toBeVisible();

  // The writing rules: no em dash anywhere on the page, and nothing about the old plans or Stripe.
  const text = await page.locator("body").innerText();
  expect(text).not.toContain(String.fromCharCode(0x2014));
  expect(text).not.toMatch(/Basic|Business|Stripe/);
});
