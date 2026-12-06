"use client";

import Link from "next/link";
import { Search } from "lucide-react";
import { useId, useMemo, useState } from "react";
import "./help.css";
import { HelpArticleIcon } from "./icons";

export type HelpSearchItem = { href: string; title: string; description: string; section: string; keywords: string };

const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, "");

/** Filters the articles in the browser, by title, description, section and keywords. Every word must match. */
export function HelpSearch({ items }: { items: HelpSearchItem[] }) {
  const [query, setQuery] = useState("");
  const id = useId();
  const index = useMemo(() => items.map((it) => ({ it, title: normalize(it.title), text: normalize(`${it.title} ${it.description} ${it.section} ${it.keywords}`) })), [items]);
  const words = normalize(query).split(/\s+/).filter(Boolean);
  const results = words.length
    ? index
        .filter((e) => words.every((w) => e.text.includes(w)))
        // Title matches first.
        .sort((a, b) => Number(words.every((w) => b.title.includes(w))) - Number(words.every((w) => a.title.includes(w))))
        .map((e) => e.it)
    : [];

  return (
    <div role="search" className="w-full max-w-[640px]">
      <label htmlFor={id} className="sr-only">
        Search the Help Center
      </label>
      <div className="relative">
        <Search size={18} strokeWidth={1.25} aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted" />
        <input
          id={id}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search, for example “Dropbox” or “passkey”"
          autoComplete="off"
          aria-controls={`${id}-results`}
          className="help-search-input mk-text-body"
        />
      </div>
      <div id={`${id}-results`}>
        <p role="status" className="sr-only">
          {words.length ? `${results.length} ${results.length === 1 ? "article" : "articles"} found` : ""}
        </p>
        {words.length ? (
          results.length ? (
            <ul className="mk-card mt-3 divide-y divide-(--mk-hair) overflow-hidden">
              {results.slice(0, 10).map((r) => (
                <li key={r.href}>
                  <Link href={r.href} className="block px-5 py-3.5 transition-colors duration-150 hover:bg-(--color-surface-sunken) focus-visible:bg-(--color-surface-sunken)">
                    <span className="block mk-text-label text-muted">{r.section}</span>
                    <span className="mt-0.5 flex items-center gap-2 mk-text-h4">
                      <HelpArticleIcon slug={r.href.split("/").pop() ?? ""} size={16} className="text-muted" />
                      {r.title}
                    </span>
                    <span className="mt-0.5 block mk-text-small text-muted">{r.description}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mk-card mt-3 px-5 py-4 mk-text-small text-muted">
              Nothing matches “{query.trim()}”. Try another word, or{" "}
              <Link href="/support" className="mk-link">
                ask support
              </Link>
              .
            </p>
          )
        ) : null}
      </div>
    </div>
  );
}
