# Marketing eyebrow tape: torn top and bottom edges

- Date: 2026-12-02 05:07 UTC
- Area: web
- Branch: claude/eyebrow-torn-edges

The owner said the section labels (`.mk-eyebrow`, the violet washi-tape strips such as "One workspace") looked cut
off: the tape is tilted but its top edge was a ruler-straight cut, so it read as sliced. The ends were already torn.
Now the top and bottom edges wobble by up to 2px (`--nick`) through extra points in the same `clip-path` polygon, in
`apps/web/src/components/marketing/marketing.css`. Text and padding are unchanged, so no layout moves.

Checked: the same polygon was injected into folevi.com in the browser pane and the label looked right at 4x zoom.
Left: nothing. The native apps have no eyebrow tape.
