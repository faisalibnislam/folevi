"use client";

import { useEffect, useState } from "react";
import { Avatar, PEOPLE, type PersonId } from "../people";
import { useRunning } from "./Loop";

/** The home page's title being edited: each person deletes the ending and types theirs (home/HeroTitle.tsx). */
const TURNS: [string, PersonId][] = [["notes", "maya"], ["docs", "sam"], ["projects", "ines"], ["team wikis", "maya"]];

export function TypingWord() {
  const running = useRunning();
  const [turn, setTurn] = useState(0);
  const [text, setText] = useState(TURNS[0]![0]);
  const [clearing, setClearing] = useState(false);
  const [target, who] = TURNS[turn]!;
  useEffect(() => {
    if (!running) return;
    const full = !clearing && text === target;
    const timer = setTimeout(
      () => {
        if (full) setClearing(true);
        else if (clearing && text) setText(text.slice(0, -1));
        else if (clearing) {
          setClearing(false);
          setTurn((turn + 1) % TURNS.length);
        } else setText(target.slice(0, text.length + 1));
      },
      full ? 2200 : clearing ? 40 : 80,
    );
    return () => clearTimeout(timer);
  }, [running, text, clearing, target, turn]);
  const { color, name } = PEOPLE[who];
  return (
    <span className="relative">
      <span style={{ backgroundImage: `linear-gradient(${color}CC, ${color}CC)`, backgroundSize: "100% 0.4em", backgroundPosition: "0 92%", backgroundRepeat: "no-repeat" }}>{text}</span>
      <span className="relative mx-1 inline-block h-[0.95em] w-[3px] rounded-tiny align-[-0.18em]" style={{ background: color }}>
        <span className="absolute -top-6 left-0 flex items-center gap-1.5 rounded-chip py-0.5 pl-0.5 pr-2.5 font-sans text-[15px] font-semibold leading-6 tracking-normal text-white" style={{ background: color }}>
          <Avatar who={who} size={24} /> {name}
        </span>
      </span>
      .
    </span>
  );
}
