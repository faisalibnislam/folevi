"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { Choices } from "./choices";
import { CopyValue } from "./copy";
import { colorValue } from "./data";

const FORMATS = ["HEX", "RGB", "Token"] as const;
const Format = createContext<number>(0);

/** One switch for every color on the page: HEX, RGB or the design token's name. */
export function ColorValues({ children }: { children: ReactNode }) {
  const [format, setFormat] = useState(0);
  return (
    <Format.Provider value={format}>
      <Choices label="Show colors as" value={format} onPick={setFormat} items={[...FORMATS]} className="relative z-10 -mb-3 sm:-mb-[84px] sm:ml-auto" />
      {children}
    </Format.Provider>
  );
}

/** A color's value in the chosen format, ready to copy. */
export function Value({ color, token, name }: { color: string; token: string; name: string }) {
  const format = useContext(Format);
  const v = colorValue(color);
  // A see-through color has no plain HEX: its opacity goes in the last two digits.
  const hex = v.opacity < 100 ? `${v.hex}${Math.round((v.opacity / 100) * 255).toString(16).padStart(2, "0").toUpperCase()}` : v.hex;
  return <CopyValue value={format === 0 ? hex : format === 1 ? v.rgb : token} label={`${name}, ${FORMATS[format]}`} />;
}
