import { ArrowUp, Brain, CalendarDays, Check, FileText, Globe, Languages, MessageSquare, Mic, Undo2 } from "lucide-react";
import { AiIcon } from "@/components/ai/AiIcon";
import { cx } from "../ui";

// Pictures for the Foli AI page, drawn with the app's own labels: the chat proposing changes to a note (the
// agent's result card), a "Think it through" result, the review queue, a recording's meeting summary, a research
// report, Find to-dos, whole-note translation, a routine's note and memory. Each is one image for assistive tech, described in its label. Parts marked data-step appear
// one after another when the picture is wrapped in Play.

/** The Foli AI panel's frame: a popover-like card with its title row. */
function Panel({ label, title, children, className }: { label: string; title: string; children: React.ReactNode; className?: string }) {
  return (
    <div role="img" aria-label={label} className={cx("mk-app-pop mx-auto w-full max-w-[460px] overflow-hidden rounded-panel mk-ui-13", className)}>
      <div aria-hidden="true">
        <div className="flex items-center gap-2 border-b border-(--color-line) px-4 py-3">
          <AiIcon size={15} />
          <p className="flex-1 mk-ui-13 font-semibold text-(--color-heading)">{title}</p>
        </div>
        {children}
      </div>
    </div>
  );
}

const userBubble = "ml-auto max-w-[85%] rounded-control bg-(--color-heading) px-3 py-2 mk-ui-13 text-(--color-canvas)";

/** Ask in a note: "Tidy up the headings" → the agent's proposed changes, with Approve and Undo. */
export function ChangesPicture() {
  const rows = [
    { before: "Section #4: Approach", after: "Section 4: Approach" },
    { before: "Section #5: Problems we've hel...", after: "Section 7: Problems we've helped solve" },
    { before: "Section #7: Inight/Blog", after: "Section 9: Insights / Blog" },
  ];
  return (
    <Panel
      title="Foli AI"
      label="The Foli AI panel in a note. Someone asked Foli AI to fix the messed-up section numbers. It proposes three changes to the note's own headings, shown as before and after: Section #4 becomes Section 4, a duplicate section 5 becomes Section 7, and Inight/Blog becomes Section 9: Insights / Blog. Approve and Discard buttons sit under the changes."
    >
      <div className="space-y-3 p-2">
        <p data-step className={userBubble}>The section numbers are all messed up. Please fix.</p>
        <div data-step className="rounded-control bg-(--glass-hover) p-3">
          <p className="mk-ui-13 leading-relaxed text-ink">I renumbered the sections and fixed two headings. These changes need your approval.</p>
          <div className="mt-3 rounded-small bg-(--color-surface) p-2.5 shadow-(--shadow-control)">
            <p className="mk-caps">Proposed changes</p>
            <p className="mt-1.5 flex items-center gap-1.5 mk-ui-12 font-medium text-(--color-heading)">
              <FileText size={13} className="text-muted" /> Edit “Website ideas” (3 changes)
            </p>
            <ul className="mt-2 space-y-1.5 mk-ui-12">
              {rows.map((r) => (
                <li key={r.after} data-step className="rounded-tiny bg-(--color-surface-sunken) px-2 py-1.5">
                  <span className="block text-muted line-through decoration-[color-mix(in_oklab,var(--color-danger)_70%,transparent)]">{r.before}</span>
                  <span className="block font-medium text-(--color-heading)">{r.after}</span>
                </li>
              ))}
            </ul>
            <div data-step className="mt-2.5 flex gap-1.5">
              <span className="mk-btn mk-btn-primary h-8 gap-1 px-3 mk-ui-12">
                <Check size={13} /> Approve
              </span>
              <span className="mk-btn mk-btn-secondary h-8 px-3 mk-ui-12">Discard</span>
              <span className="ml-auto flex items-center gap-1 mk-ui-12 text-muted">
                <Undo2 size={12} /> One Undo
              </span>
            </div>
          </div>
        </div>
      </div>
    </Panel>
  );
}

/** A decision matrix from "Think it through": options scored against what matters, totals worked out. */
export function ThinkPicture() {
  const rows: [string, number, number, number, string][] = [
    ["Self-hosted", 3, 2, 4, "2.9"],
    ["Managed", 4, 4, 3, "3.7"],
    ["Hybrid", 3, 3, 3, "3.0"],
  ];
  return (
    <Panel
      title="Decision matrix"
      label="A decision matrix Foli AI made from a note: three options (self-hosted, managed and hybrid) scored from 1 to 5 against cost, speed and control, with weighted totals. Managed scores highest at 3.7. Below it, the other frameworks: pros and cons, SWOT, risks, pre-mortem, mind map, how might we, SCAMPER and six thinking hats."
    >
      <div className="p-4">
        <table className="w-full text-left mk-ui-12">
          <thead className="text-muted">
            <tr>
              <th className="py-1 font-medium">Option</th>
              <th className="py-1 text-center font-medium">Cost ×2</th>
              <th className="py-1 text-center font-medium">Speed</th>
              <th className="py-1 text-center font-medium">Control</th>
              <th className="py-1 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody className="text-ink">
            {rows.map(([name, a, b, c, total]) => (
              <tr key={name} data-step className="border-t border-(--color-line)">
                <td className="py-1.5 font-medium text-(--color-heading)">{name}</td>
                <td className="py-1.5 text-center tabular-nums">{a}</td>
                <td className="py-1.5 text-center tabular-nums">{b}</td>
                <td className="py-1.5 text-center tabular-nums">{c}</td>
                <td className={cx("py-1.5 text-right tabular-nums", total === "3.7" && "font-semibold text-(--color-heading)")}>{total}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div data-step className="mt-4 flex flex-wrap gap-1.5">
          {["Pros and cons", "SWOT", "Risks", "Pre-mortem", "Mind map", "How might we", "SCAMPER", "Six hats"].map((f) => (
            <span key={f} className="rounded-chip bg-(--glass-hover) px-2 py-0.5 mk-ui-12 text-ink">
              {f}
            </span>
          ))}
        </div>
      </div>
    </Panel>
  );
}

/** The review queue: a flashcard Foli AI made, due again today, flipped, with the four ratings and when each brings it back (FSRS). */
export function StudyPicture() {
  const ratings: [string, string][] = [
    ["Again", "10m"],
    ["Hard", "2d"],
    ["Good", "4d"],
    ["Easy", "9d"],
  ];
  return (
    <Panel
      title="Review"
      label="The review queue: 8 cards due today from 3 notes. A flashcard from a biology note asks 'What do mitochondria do?' and shows its answer, 'They turn food into energy the cell can use (ATP).' Four buttons rate it: Again (back in 10 minutes), Hard (2 days), Good (4 days) and Easy (9 days)."
    >
      <div className="p-4">
        <div className="flex items-center justify-between mk-ui-12 text-muted">
          <span>8 due today · from 3 notes</span>
          <span className="tabular-nums">3 / 8</span>
        </div>
        <div className="mt-2 h-1 overflow-hidden rounded-tiny bg-(--color-surface-sunken)">
          <div className="h-full w-[37%] rounded-tiny bg-(--color-heading)" />
        </div>
        <div data-step className="mt-4 rounded-control bg-(--color-surface) p-4 shadow-(--shadow-control)">
          <p className="mk-ui-13 font-semibold text-(--color-heading)">What do mitochondria do?</p>
          <p data-step className="mt-3 border-t border-(--color-line) pt-3 mk-ui-13 text-ink">They turn food into energy the cell can use (ATP).</p>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {ratings.map(([label, next]) => (
            <span key={label} data-step className={cx("mk-btn h-auto flex-col gap-0 py-1.5", label === "Good" ? "mk-btn-primary" : "mk-btn-secondary")}>
              <span className="mk-ui-12 font-medium">{label}</span>
              <span className="mk-ui-11 opacity-70">{next}</span>
            </span>
          ))}
        </div>
      </div>
    </Panel>
  );
}

/** A recording, transcribed, and its meeting summary with owners and dates. */
export function MeetingPicture() {
  return (
    <Panel
      title="Meeting summary"
      label="A recording in a note, transcribed by Foli AI, and the meeting summary made from it: decisions, then action items as to-dos with owners and due dates, like '@Maya: send the venue shortlist (due October 14)'."
    >
      <div className="space-y-3 p-4">
        <div data-step className="flex items-center gap-2.5 rounded-control bg-(--color-surface-sunken) px-3 py-2">
          <span className="grid size-7 place-items-center rounded-chip bg-(--color-heading) text-(--color-canvas)">
            <Mic size={14} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate mk-ui-12 font-medium text-(--color-heading)">Planning call.webm</p>
            <p className="mk-ui-11 text-muted">18:42 · Transcribed</p>
          </div>
        </div>
        <div data-step>
          <p className="mk-caps">Decisions</p>
          <p className="mt-1 mk-ui-13 text-ink">Hold the launch event in Lisbon, the first week of November.</p>
        </div>
        <div>
          <p className="mk-caps">Action items</p>
          <ul className="mt-1.5 space-y-1.5 mk-ui-13 text-ink">
            {[
              ["Maya", "send the venue shortlist", "14 Oct"],
              ["Ines", "draft the invite list", "16 Oct"],
              ["Sam", "book the photographer", "20 Oct"],
            ].map(([who, what, when]) => (
              <li key={who} data-step className="flex items-start gap-2">
                <span className="mt-[3px] size-[13px] flex-none rounded-tiny shadow-[inset_0_0_0_1.5px_var(--color-line-strong)]" />
                <span className="min-w-0 flex-1">
                  <span className="rounded-tiny bg-(--color-accent-soft) px-1 font-medium text-(--color-heading)">@{who}</span> {what}
                </span>
                <span className="flex-none mk-ui-11 text-muted">{when}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Panel>
  );
}

/** A research report: steps, then the report with numbered web sources and Save as note. */
export function ResearchPicture() {
  return (
    <Panel
      title="Research"
      label="A Foli AI research report on heat pumps versus gas boilers. Steps show it searched the web and read six pages and two of the person's notes. The report has numbered sources from the web and the notes, and a Save as note button."
    >
      <div className="space-y-3 p-4">
        <p data-step className={userBubble}>How do heat pumps compare with gas boilers?</p>
        <ul className="space-y-1 mk-ui-12 text-muted">
          <li data-step className="flex items-center gap-1.5">
            <Check size={12} /> Searched the web (3 searches)
          </li>
          <li data-step className="flex items-center gap-1.5">
            <Check size={12} /> Read 6 pages and 2 of your notes
          </li>
        </ul>
        <div data-step className="rounded-control bg-(--glass-hover) p-3 mk-ui-13 leading-relaxed text-ink">
          <p className="font-semibold text-(--color-heading)">Running costs</p>
          <p className="mt-1">
            A heat pump uses about a third of the energy for the same heat <sup className="text-muted">[1]</sup>, so it costs less to run where electricity doesn’t cost much more than gas <sup className="text-muted">[2]</sup>.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-1.5 mk-ui-11">
            <span className="inline-flex items-center gap-1 rounded-chip bg-(--color-surface) px-1.5 py-0.5 shadow-(--shadow-control)">
              <Globe size={11} /> 1 energysavingtrust.org.uk
            </span>
            <span className="inline-flex items-center gap-1 rounded-chip bg-(--color-surface) px-1.5 py-0.5 shadow-(--shadow-control)">
              <FileText size={11} /> 2 House costs 2026
            </span>
          </div>
        </div>
        <div data-step className="flex items-center gap-2">
          <span className="mk-btn mk-btn-secondary h-8 px-3 mk-ui-12">Save as note</span>
          <span className="ml-auto grid size-8 place-items-center rounded-control bg-(--color-heading) text-(--color-canvas) opacity-40">
            <ArrowUp size={14} />
          </span>
        </div>
      </div>
    </Panel>
  );
}

/** Find to-dos: the action items in a note, proposed as to-dos with the owner and date as written, for the person to check. */
export function TodosPicture() {
  const rows: [string, string, string][] = [
    ["Maya", "Send the venue shortlist", "Fri"],
    ["Sam", "Book the photographer", "Oct 20"],
    ["Ines", "Draft the invite list", "Mon"],
  ];
  return (
    <Panel
      title="Find to-dos"
      label="Find to-dos on a planning note. Foli AI proposes three to-dos, each checked, with an owner and a date: Maya sends the venue shortlist by Friday, Sam books the photographer by October 20, Ines drafts the invite list by Monday. Buttons: Cancel and Add 3 to-dos."
    >
      <div className="space-y-3 p-4">
        <p data-step className="rounded-control bg-(--color-surface-sunken) px-3 py-2 mk-ui-12 text-muted">
          …Maya will send the venue shortlist by Friday, and Sam can book the photographer before the 20th. Ines takes the invite list…
        </p>
        <ul className="space-y-1.5">
          {rows.map(([who, what, when]) => (
            <li key={who} data-step className="flex items-center gap-2 rounded-control bg-(--color-surface) px-2.5 py-2 shadow-(--shadow-control)">
              <span className="grid size-[15px] flex-none place-items-center rounded-tiny bg-(--color-heading) text-(--color-canvas)">
                <Check size={11} strokeWidth={2.5} />
              </span>
              <span className="min-w-0 flex-1 truncate mk-ui-13 text-ink">{what}</span>
              <span className="flex-none rounded-tiny bg-(--color-accent-soft) px-1 mk-ui-12 font-medium text-(--color-heading)">@{who}</span>
              <span className="flex w-14 flex-none items-center justify-end gap-1 mk-ui-11 text-muted">
                <CalendarDays size={11} /> {when}
              </span>
            </li>
          ))}
        </ul>
        <div data-step className="flex justify-end gap-1.5">
          <span className="mk-btn mk-btn-secondary h-8 px-3 mk-ui-12">Cancel</span>
          <span className="mk-btn mk-btn-primary h-8 px-3 mk-ui-12">Add 3 to-dos</span>
        </div>
      </div>
    </Panel>
  );
}

/** Translate a whole note: the language, where it goes, and the start of the translation. */
export function TranslatePicture() {
  return (
    <Panel
      title="Translate"
      label="Translating the note Thursday notes into Spanish, as a new note beside it called Thursday notes (Spanish). The preview shows the first lines in Spanish: El día de intercambio es el primer sábado de abril."
    >
      <div className="space-y-3 p-4">
        <div data-step className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-chip bg-(--glass-hover) px-2.5 py-1 mk-ui-12 font-medium text-ink">
            <Languages size={12} /> Spanish
          </span>
          <span className="ml-auto inline-flex rounded-chip bg-(--color-surface-sunken) p-0.5 mk-ui-12">
            <span className="rounded-chip bg-(--color-surface) px-2 py-0.5 font-medium text-(--color-heading) shadow-(--shadow-control)">New note</span>
            <span className="px-2 py-0.5 text-muted">Replace text</span>
          </span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <div data-step className="rounded-control bg-(--color-surface-sunken) p-3">
            <p className="mk-ui-12 font-semibold text-(--color-heading)">Thursday notes</p>
            <p className="mt-1 mk-ui-12 text-muted">Swap day is the first Saturday in April. Print the seed labels by Friday.</p>
          </div>
          <div data-step className="rounded-control bg-(--color-surface) p-3 shadow-(--shadow-control)">
            <p className="mk-ui-12 font-semibold text-(--color-heading)">Thursday notes (Spanish)</p>
            <p className="mt-1 mk-ui-12 text-ink">El día de intercambio es el primer sábado de abril. Imprime las etiquetas de semillas antes del viernes.</p>
          </div>
        </div>
      </div>
    </Panel>
  );
}

/** A routine's note: the Morning brief, written at 8:00 from today's to-dos and what others changed. */
export function RoutinePicture() {
  return (
    <Panel
      title="Morning brief"
      label="A Morning brief note Foli AI wrote at 8:00: two to-dos due today and one overdue, Ines changed Seed library and left two comments. Below, the weekly Open loops routine is set for Mondays at 9:00."
    >
      <div className="space-y-3 p-4">
        <p data-step className="mk-ui-11 text-muted">Tuesday · written at 8:00</p>
        <ul className="space-y-1.5 mk-ui-13 text-ink">
          <li data-step className="flex gap-2">
            <span aria-hidden="true">•</span>
            <span>
              <b className="font-semibold text-(--color-heading)">2 due today</b>, and Print seed labels is a day late.
            </span>
          </li>
          <li data-step className="flex gap-2">
            <span aria-hidden="true">•</span>
            <span>
              Ines changed <span className="underline decoration-(--color-line-strong) underline-offset-2">Seed library</span> and left 2 comments.
            </span>
          </li>
        </ul>
        <div data-step className="flex items-center gap-2 rounded-control bg-(--color-surface-sunken) px-3 py-2 mk-ui-12">
          <CalendarDays size={13} className="text-muted" />
          <span className="flex-1 text-ink">Open loops</span>
          <span className="text-muted">Mondays, 9:00</span>
        </div>
      </div>
    </Panel>
  );
}

/** Memory: what Foli AI keeps about how you like it to write, and a preference offered in a chat, saved only on a click. */
export function MemoryPicture() {
  return (
    <Panel
      title="Memory"
      label="Foli AI's memory in Settings: three entries the person saved, Keep answers short, Use metric units, and Call it swap day, not seed swap. Below, a chat answer offers a new preference, Write in a friendly tone, with a Save button."
    >
      <div className="space-y-3 p-4">
        <ul className="space-y-1.5">
          {["Keep answers short", "Use metric units", "Call it swap day, not seed swap"].map((m) => (
            <li key={m} data-step className="flex items-center gap-2 rounded-control bg-(--color-surface) px-2.5 py-2 mk-ui-13 text-ink shadow-(--shadow-control)">
              <Brain size={13} className="flex-none text-muted" />
              {m}
            </li>
          ))}
        </ul>
        <div data-step className="flex items-center gap-2 rounded-control bg-(--glass-hover) px-2.5 py-2 mk-ui-12">
          <MessageSquare size={13} className="flex-none text-muted" />
          <span className="min-w-0 flex-1 text-ink">Remember: write in a friendly tone?</span>
          <span className="mk-btn mk-btn-primary h-7 px-2.5 mk-ui-12">Save</span>
        </div>
      </div>
    </Panel>
  );
}
