"use client";

import dynamic from "next/dynamic";
import { useRef } from "react";
import { useNear } from "./useNear";

const SCREENS = {
  SiteHome: dynamic(() => import("./Screens").then((m) => m.SiteHome), { ssr: false }),
  AppHome: dynamic(() => import("./Screens").then((m) => m.AppHome), { ssr: false }),
  AppBoard: dynamic(() => import("./Screens").then((m) => m.AppBoard), { ssr: false }),
  ShareImage: dynamic(() => import("./Screens").then((m) => m.ShareImage), { ssr: false }),
};
const SHAPE: Record<keyof typeof SCREENS, string> = { SiteHome: "1440 / 900", AppHome: "1440 / 900", AppBoard: "1440 / 900", ShareImage: "1200 / 630" };

/** One of the coded screens (Screens.tsx), fetched and drawn as it comes near. Its space is kept from the start. */
export function LazyScreen({ screen, label, dark }: { screen: keyof typeof SCREENS; label: string; dark?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const near = useNear(ref);
  const Drawn = SCREENS[screen];
  return (
    <div ref={ref} role="img" aria-label={label} className="rounded-panel bg-(--mk-well)" style={{ aspectRatio: SHAPE[screen] }}>
      {near ? <Drawn dark={dark} /> : null}
    </div>
  );
}
