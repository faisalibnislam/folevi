import { SPEC, LIMITS, CODE_LANGUAGES, BLOCK_TYPES, SCHEMA_VERSION, DocumentAccentValues } from "./generated/schema";
import type { DocumentCover, DocumentStyle } from "./generated/schema";
import { DEFAULT_COVER, DEFAULT_DOCUMENT_STYLE, type WireBlock } from "./types";
import { isValidId } from "./ids";
import { isValidRank } from "./rank";
import { plainText } from "./richtext";
import { whiteboardDataIssue } from "./whiteboard";
import { flowchartDataIssue, parseFlowchart, serializeFlowchart } from "./flowchart";
import { mindmapDataIssue, parseMindmap, serializeMindmap } from "./mindmap";
import { parseStickies, serializeStickies, stickiesDataIssue } from "./stickies";
import { chartDataIssue, parseChart, serializeChart } from "./chart";
import { parseWireframe, serializeWireframe, wireframeDataIssue } from "./wireframe";
import { embedFor } from "./embeds";
import { isColumnWidth } from "./columns";

/**
 * The longest rank a block may carry. Ranks are made well under LIMITS.maxRankLength (rank.ts, tree.ts) and
 * re-spaced past half of it, but earlier builds placed a big paste's blocks one after the other, a
 * rank character longer every six or so: past the old limit (twice maxRankLength) after about 1,280 blocks,
 * so the rest of the paste was refused. Accepting eight times maxRankLength lets those builds save a paste
 * as long as a note can be (maxBlocksPerDocument) until they update; the server re-spaces long ranks after.
 */
export const MAX_ACCEPTED_RANK = LIMITS.maxRankLength * 8;

/**
 * The most a block may weigh: the UTF-8 bytes of its JSON. The backend stores a block as one document of at
 * most 1 MiB (1,048,576 bytes); a block over that used to fail its whole batch with an error that had no code,
 * so the batch was sent again for ever and every later change waited behind it. Under this limit with room for
 * the row's own fields, a block that is too large is refused on its own, with a code. Nothing stored today
 * can be over it.
 */
export const MAX_BLOCK_BYTES = 900_000;

/**
 * A table's size limits (its shape, 200 rows by 20 columns, is LIMITS.maxTableRows and maxTableColumns).
 *
 * Two levels. What the editor lets a table grow to (`cellLength`, `dataBytes`): a cell as long as a text block
 * may be, and rows whose JSON is 400,000 bytes, like a flowchart. Typing or pasting past them is refused there,
 * with a message. And what may be stored at all (`maxCellLength`, `maxDataBytes`), which is far above the first
 * so that no table made before there were limits is refused: the longest a single piece of text could already
 * be, and most of what a block may weigh.
 */
export const TABLE_LIMITS = {
  cellLength: LIMITS.maxTextLength,
  dataBytes: 400_000,
  maxCellLength: LIMITS.maxCodeLength,
  maxDataBytes: 800_000,
} as const;

/** How many bytes a string is as UTF-8 (what the backend counts), without making the bytes. */
export function utf8Length(text: string): number {
  let bytes = text.length;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) continue;
    if (code < 0x800) bytes += 1;
    else if (code >= 0xd800 && code <= 0xdbff && (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      // Two halves of one character: four bytes for the pair.
      bytes += 2;
      i++;
    } else bytes += 2;
  }
  return bytes;
}

/** The UTF-8 bytes of a value's JSON. */
export function jsonBytes(value: unknown): number {
  const json = JSON.stringify(value);
  return json === undefined ? 0 : utf8Length(json);
}

/** Whether a value's JSON is over `limit` bytes. (Three bytes a character at most: short JSON is never counted.) */
function overBytes(json: string, limit: number): boolean {
  return json.length * 3 > limit && utf8Length(json) > limit;
}

/** A table's rows as bytes of JSON: what TABLE_LIMITS.dataBytes and maxDataBytes are measured in. */
export function tableDataBytes(rows: unknown): number {
  return jsonBytes(rows);
}

export interface ValidationIssue {
  path: string;
  code: string;
  message: string;
}

type FieldSpec = string;
const knownTypes = new Set<string>(BLOCK_TYPES);

function parseType(t: string): { base: string; arrays: number; optional: boolean } {
  let optional = false;
  if (t.endsWith("?")) {
    optional = true;
    t = t.slice(0, -1);
  }
  let arrays = 0;
  while (t.endsWith("[]")) {
    arrays++;
    t = t.slice(0, -2);
  }
  return { base: t, arrays, optional };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function checkValue(
  value: unknown,
  base: string,
  arrays: number,
  path: string,
  issues: ValidationIssue[],
  maxString: number = LIMITS.maxCodeLength,
): void {
  if (arrays > 0) {
    if (!Array.isArray(value)) {
      issues.push({ path, code: "type", message: "expected array" });
      return;
    }
    value.forEach((v, i) => checkValue(v, base, arrays - 1, `${path}[${i}]`, issues, maxString));
    return;
  }
  switch (base) {
    case "string":
      if (typeof value !== "string")
        issues.push({ path, code: "type", message: "expected string" });
      else if (value.length > maxString)
        issues.push({ path, code: "too_long", message: "string too long" });
      return;
    case "int":
      if (typeof value !== "number" || !Number.isInteger(value))
        issues.push({ path, code: "type", message: "expected integer" });
      return;
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value))
        issues.push({ path, code: "type", message: "expected number" });
      return;
    case "bool":
      if (typeof value !== "boolean")
        issues.push({ path, code: "type", message: "expected boolean" });
      return;
  }
  const enums = SPEC.enums as Record<string, { values: readonly (string | number)[] }>;
  if (enums[base]) {
    if (!enums[base].values.includes(value as string | number)) {
      issues.push({
        path,
        code: "enum",
        message: `expected one of ${enums[base].values.join(", ")}`,
      });
    }
    return;
  }
  const unions = SPEC.unions as Record<
    string,
    { discriminator: string; variants: Record<string, Record<string, string>> }
  >;
  if (unions[base]) {
    const u = unions[base];
    if (!isPlainObject(value)) {
      issues.push({ path, code: "type", message: "expected object" });
      return;
    }
    const tag = value[u.discriminator];
    const variant = typeof tag === "string" ? u.variants[tag] : undefined;
    if (!variant) {
      issues.push({ path, code: "variant", message: `unknown ${base} ${String(tag)}` });
      return;
    }
    checkFields(value, variant, path, issues, [u.discriminator]);
    return;
  }
  const structs = SPEC.structs as Record<string, Record<string, string>>;
  if (structs[base]) {
    if (!isPlainObject(value)) {
      issues.push({ path, code: "type", message: "expected object" });
      return;
    }
    checkFields(value, structs[base], path, issues);
    return;
  }
  issues.push({ path, code: "schema", message: `unknown type ${base}` });
}

function checkFields(
  obj: Record<string, unknown>,
  fields: Record<string, FieldSpec>,
  path: string,
  issues: ValidationIssue[],
  allowExtra: string[] = [],
  stringLimits: Record<string, number> = {},
): void {
  for (const [key, t] of Object.entries(fields)) {
    const { base, arrays, optional } = parseType(t);
    const v = obj[key];
    if (v === undefined || v === null) {
      if (!optional) issues.push({ path: `${path}.${key}`, code: "required", message: "required" });
      continue;
    }
    checkValue(v, base, arrays, `${path}.${key}`, issues, stringLimits[key]);
  }
  for (const key of Object.keys(obj)) {
    if (!(key in fields) && !allowExtra.includes(key)) {
      issues.push({ path: `${path}.${key}`, code: "unexpected", message: "unexpected field" });
    }
  }
}

export function validateInline(nodes: unknown, path = "text"): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  checkValue(nodes, "InlineNode", 1, path, issues);
  return issues;
}

/**
 * Validates a wire block. Known types are fully checked; unknown types (from newer clients) only get
 * structural checks so they can be stored and round-tripped without loss.
 */
export function validateWireBlock(block: unknown): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!isPlainObject(block)) return [{ path: "", code: "type", message: "expected object" }];
  const b = block as Partial<WireBlock> & Record<string, unknown>;
  if (!isValidId(b.id)) issues.push({ path: "id", code: "id", message: "invalid id" });
  if (typeof b.type !== "string" || !/^[a-zA-Z][a-zA-Z0-9_.-]{0,40}$/.test(b.type)) {
    issues.push({ path: "type", code: "type", message: "invalid block type" });
  }
  if (b.parentId !== null && !isValidId(b.parentId))
    issues.push({ path: "parentId", code: "id", message: "invalid parent id" });
  if (b.parentId !== null && b.parentId === b.id)
    issues.push({ path: "parentId", code: "cycle", message: "block cannot be its own parent" });
  if (
    typeof b.rank !== "string" ||
    !isValidRank(b.rank) ||
    b.rank.length > MAX_ACCEPTED_RANK
  ) {
    issues.push({ path: "rank", code: "rank", message: "invalid rank" });
  }
  if (
    typeof b.schemaVersion !== "number" ||
    !Number.isInteger(b.schemaVersion) ||
    b.schemaVersion < 1
  ) {
    issues.push({ path: "schemaVersion", code: "type", message: "invalid schema version" });
  }
  if (!isPlainObject(b.props))
    issues.push({ path: "props", code: "type", message: "props must be an object" });
  if (!Array.isArray(b.text)) {
    issues.push({ path: "text", code: "type", message: "text must be an array" });
  }
  if (issues.length) return issues;

  // One too large to store is refused whatever its type (a newer app's block included).
  const json = JSON.stringify(b) ?? "";
  const tooLarge: ValidationIssue[] = overBytes(json, MAX_BLOCK_BYTES) ? [{ path: "", code: "too_long", message: "block too large" }] : [];
  if (!knownTypes.has(b.type as string)) {
    if ((b.schemaVersion as number) <= SCHEMA_VERSION) {
      issues.push({ path: "type", code: "unknown_type", message: `unknown block type ${b.type}` });
    }
    return [...issues, ...tooLarge];
  }
  const def = (SPEC.blocks as Record<string, { text: boolean; props: Record<string, string> }>)[
    b.type as string
  ]!;
  issues.push(...validateInline(b.text));
  if (!def.text && (b.text as unknown[]).length > 0) {
    issues.push({
      path: "text",
      code: "unexpected",
      message: `${b.type} blocks do not carry text`,
    });
  }
  if (issues.length === 0 && plainText(b.text as never).length > LIMITS.maxTextLength) {
    issues.push({ path: "text", code: "too_long", message: "text too long" });
  }
  // Drawings, flowcharts and the other visual blocks may be larger than other strings (LIMITS.max*DataLength).
  const visual = DATA_BLOCKS[b.type as string];
  const stringLimits: Record<string, number> = visual ? { data: visual.maxData } : {};
  checkFields(b.props as Record<string, unknown>, def.props, "props", issues, [], stringLimits);
  if (issues.length) return issues;
  // (After the block's own checks: a drawing over its limit says so before this does.)
  const done = () => (issues.length ? issues : tooLarge);

  const p = b.props as Record<string, unknown>;
  switch (b.type) {
    case "code":
      if (!(CODE_LANGUAGES as readonly string[]).includes(p.language as string)) {
        issues.push({ path: "props.language", code: "enum", message: "unsupported language" });
      }
      break;
    case "todo":
      if (p.dueDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(p.dueDate as string)) {
        issues.push({ path: "props.dueDate", code: "format", message: "expected YYYY-MM-DD" });
      }
      if (p.dueTime !== undefined && !/^([01]\d|2[0-3]):[0-5]\d$/.test(p.dueTime as string)) {
        issues.push({ path: "props.dueTime", code: "format", message: "expected HH:mm" });
      }
      if (p.dueTime !== undefined && p.dueDate === undefined) {
        issues.push({ path: "props.dueTime", code: "format", message: "dueTime requires dueDate" });
      }
      break;
    case "table": {
      const rows = p.rows as unknown[][];
      if (rows.length > LIMITS.maxTableRows)
        issues.push({ path: "props.rows", code: "too_long", message: "too many rows" });
      const width = rows[0]?.length ?? 0;
      if (width > LIMITS.maxTableColumns)
        issues.push({ path: "props.rows", code: "too_long", message: "too many columns" });
      if (rows.some((r) => r.length !== width))
        issues.push({ path: "props.rows", code: "shape", message: "rows must have equal length" });
      issues.push(...tableSettingsIssues(p, rows.length, width));
      // (Only a table of some size can be over its limits: a small one isn't measured.)
      if (!issues.length && json.length * 3 > Math.min(TABLE_LIMITS.maxCellLength, TABLE_LIMITS.maxDataBytes)) issues.push(...tableSizeIssues(rows as unknown[][][]));
      break;
    }
    case "image":
      if (p.fileId === undefined && p.url === undefined) {
        issues.push({ path: "props", code: "required", message: "image needs fileId or url" });
      }
      if (p.width !== undefined && ((p.width as number) < 0.2 || (p.width as number) > 1)) {
        issues.push({
          path: "props.width",
          code: "range",
          message: "width must be between 0.2 and 1",
        });
      }
      break;
    case "audio": {
      if (!(p.fileId as string))
        issues.push({ path: "props.fileId", code: "required", message: "audio needs a file" });
      if (!/^audio\//.test(p.mimeType as string))
        issues.push({ path: "props.mimeType", code: "format", message: "expected an audio type" });
      const seconds = p.duration as number;
      if (!Number.isFinite(seconds) || seconds < 0 || seconds > 24 * 3600) {
        issues.push({
          path: "props.duration",
          code: "range",
          message: "duration must be 0 to 24 hours",
        });
      }
      break;
    }
    case "bookmark":
      if (!/^https?:\/\//i.test(p.url as string))
        issues.push({ path: "props.url", code: "format", message: "http(s) url required" });
      // The page's preview image and icon (from its metadata) are web addresses too.
      for (const key of ["image", "icon"] as const) {
        const value = p[key];
        if (value !== undefined && (typeof value !== "string" || value.length > 2048 || !/^https?:\/\//i.test(value)))
          issues.push({ path: `props.${key}`, code: "format", message: "http(s) url required" });
      }
      break;
    case "embed":
      // Only an address Folevi knows how to frame, from the provider it names.
      if ((p.url as string).length > 2048 || embedFor(p.url as string)?.provider !== p.provider)
        issues.push({ path: "props.url", code: "format", message: "not an embeddable address" });
      break;
    case "formula":
      if ((p.latex as string).length > LIMITS.maxFormulaLength)
        issues.push({ path: "props.latex", code: "too_long", message: "formula too long" });
      break;
    case "whiteboard":
    case "flowchart":
    case "mindmap":
    case "stickies":
    case "chart":
    case "wireframe": {
      const v = DATA_BLOCKS[b.type]!;
      const issue = v.issue(p.data as string);
      if (issue)
        issues.push({
          path: "props.data",
          code: issue === v.tooLarge ? "too_long" : "shape",
          message: issue,
        });
      const h = p.height as number;
      if (h < v.minHeight || h > v.maxHeight) {
        issues.push({
          path: "props.height",
          code: "range",
          message: `height must be between ${v.minHeight} and ${v.maxHeight}`,
        });
      }
      break;
    }
    case "page":
      if (!isValidId(p.documentId))
        issues.push({ path: "props.documentId", code: "id", message: "invalid document id" });
      break;
    case "column":
      // A column's share of its row (columns.ts); without one it takes an equal share.
      if (p.width !== undefined && !isColumnWidth(p.width))
        issues.push({ path: "props.width", code: "range", message: `width must be between ${LIMITS.minColumnWidth} and 1` });
      break;
    case "synced":
      if (!isValidId(p.sourceId))
        issues.push({ path: "props.sourceId", code: "id", message: "invalid synced source id" });
      break;
  }
  for (const [i, node] of (
    b.text as { type: string; marks?: { type: string; href?: string }[] }[]
  ).entries()) {
    for (const m of node.marks ?? []) {
      if (m.type === "link" && !/^(https?:|mailto:|folevi:|\/|#)/i.test(m.href ?? "")) {
        issues.push({ path: `text[${i}].marks`, code: "href", message: "unsafe link" });
      }
    }
  }
  return done();
}

/** A table past what may be stored (TABLE_LIMITS): a cell's text too long, or all its rows too large. */
function tableSizeIssues(rows: unknown[][][]): ValidationIssue[] {
  for (let r = 0; r < rows.length; r++) {
    for (let c = 0; c < rows[r]!.length; c++) {
      if (plainText(rows[r]![c] as never).length > TABLE_LIMITS.maxCellLength) return [{ path: `props.rows[${r}][${c}]`, code: "too_long", message: "cell text too long" }];
    }
  }
  if (overBytes(JSON.stringify(rows), TABLE_LIMITS.maxDataBytes)) return [{ path: "props.rows", code: "too_long", message: "table too large" }];
  return [];
}

/** Most filters a table's view may have. */
const MAX_TABLE_FILTERS = 20;

/**
 * A table's optional settings (src/tableFormulas.ts) against its shape: a format per column at most, a
 * three-letter currency, 0 to 6 decimals, a column width in whole pixels within its limits, a sort and
 * filters on columns it has, and a totals row only under at least one other row.
 */
function tableSettingsIssues(p: Record<string, unknown>, height: number, width: number): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const columns = p.columns as { currency?: string; decimals?: number; width?: number }[] | undefined;
  if (columns) {
    if (columns.length > width) issues.push({ path: "props.columns", code: "shape", message: "more column settings than columns" });
    columns.forEach((c, i) => {
      if (c.currency !== undefined && !/^[A-Z]{3}$/.test(c.currency)) issues.push({ path: `props.columns[${i}].currency`, code: "format", message: "expected a currency code" });
      if (c.decimals !== undefined && (c.decimals < 0 || c.decimals > 6)) issues.push({ path: `props.columns[${i}].decimals`, code: "range", message: "decimals must be 0 to 6" });
      if (c.width !== undefined && c.width !== null && (c.width < LIMITS.minTableColumnWidth || c.width > LIMITS.maxTableColumnWidth))
        issues.push({ path: `props.columns[${i}].width`, code: "range", message: `width must be ${LIMITS.minTableColumnWidth} to ${LIMITS.maxTableColumnWidth}` });
    });
  }
  const view = p.view as { sort?: { column: number }; filters?: { column: number; value?: string }[] } | undefined;
  if (view?.sort && (view.sort.column < 0 || view.sort.column >= width)) issues.push({ path: "props.view.sort.column", code: "range", message: "sort column out of range" });
  if (view?.filters) {
    if (view.filters.length > MAX_TABLE_FILTERS) issues.push({ path: "props.view.filters", code: "too_long", message: "too many filters" });
    view.filters.forEach((f, i) => {
      if (f.column < 0 || f.column >= width) issues.push({ path: `props.view.filters[${i}].column`, code: "range", message: "filter column out of range" });
      if (f.value !== undefined && f.value.length > 500) issues.push({ path: `props.view.filters[${i}].value`, code: "too_long", message: "filter value too long" });
    });
  }
  if (p.totalsRow === true && height < 2) issues.push({ path: "props.totalsRow", code: "shape", message: "a totals row needs a row above it" });
  return issues;
}

/**
 * Blocks whose content is a JSON string in `props.data` with a `height`: each type's size limit, its strict
 * data check (and the message it gives for data over the limit), its height range and, for repairWireBlock,
 * a forgiving rewrite that keeps whatever of the content is usable.
 */
const DATA_BLOCKS: Record<string, { maxData: number; issue: (data: string) => string | null; tooLarge: string; minHeight: number; maxHeight: number; rewrite?: (data: string) => string }> = {
  whiteboard: { maxData: LIMITS.maxWhiteboardDataLength, issue: whiteboardDataIssue, tooLarge: "drawing too large", minHeight: LIMITS.minWhiteboardHeight, maxHeight: LIMITS.maxWhiteboardHeight },
  flowchart: { maxData: LIMITS.maxFlowchartDataLength, issue: flowchartDataIssue, tooLarge: "flowchart too large", minHeight: LIMITS.minFlowchartHeight, maxHeight: LIMITS.maxFlowchartHeight, rewrite: (d) => serializeFlowchart(parseFlowchart(d)) },
  mindmap: { maxData: LIMITS.maxMindmapDataLength, issue: mindmapDataIssue, tooLarge: "mind map too large", minHeight: LIMITS.minMindmapHeight, maxHeight: LIMITS.maxMindmapHeight, rewrite: (d) => serializeMindmap(parseMindmap(d)) },
  stickies: { maxData: LIMITS.maxStickiesDataLength, issue: stickiesDataIssue, tooLarge: "sticky notes too large", minHeight: LIMITS.minStickiesHeight, maxHeight: LIMITS.maxStickiesHeight, rewrite: (d) => serializeStickies(parseStickies(d)) },
  chart: { maxData: LIMITS.maxChartDataLength, issue: chartDataIssue, tooLarge: "chart too large", minHeight: LIMITS.minChartHeight, maxHeight: LIMITS.maxChartHeight, rewrite: (d) => serializeChart(parseChart(d)) },
  wireframe: { maxData: LIMITS.maxWireframeDataLength, issue: wireframeDataIssue, tooLarge: "wireframe too large", minHeight: LIMITS.minWireframeHeight, maxHeight: LIMITS.maxWireframeHeight, rewrite: (d) => serializeWireframe(parseWireframe(d)) },
};

/** Values for required props when the editor's are missing or wrong (repairWireBlock). */
const REQUIRED_DEFAULTS: Record<string, Record<string, unknown>> = {
  heading: { level: 2 },
  todo: { checked: false },
  toggle: { collapsed: false },
  callout: { tone: "note" },
  code: { language: "plaintext", code: "" },
  table: { headerRow: true },
  image: { alt: "", caption: "" },
  formula: { latex: "" },
};

const SAFE_HREF = /^(https?:|mailto:|folevi:|\/|#)/i;

/** A link the server would refuse, made safe: a bare web address gets https://; anything else, null (unlinked). */
export function safeHref(href: unknown): string | null {
  if (typeof href !== "string") return null;
  const h = href.trim();
  if (SAFE_HREF.test(h)) return h;
  if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+([/?#:][^\s]*)?$/i.test(h)) return `https://${h}`;
  return null;
}

/** Inline content made valid: unknown or broken marks dropped (the text stays), links made safe. */
function repairInline(nodes: unknown): InlineLike[] {
  if (!Array.isArray(nodes)) return [];
  const enums = SPEC.enums as Record<string, { values: readonly (string | number)[] }>;
  const out: InlineLike[] = [];
  for (const raw of nodes) {
    if (!isPlainObject(raw)) continue;
    const n = raw as Record<string, unknown>;
    if (n.type === "mention" && typeof n.userId === "string" && typeof n.label === "string") out.push({ type: "mention", userId: n.userId, label: n.label });
    else if (n.type === "date" && typeof n.date === "string") out.push({ type: "date", date: n.date });
    else if (n.type === "pageLink" && typeof n.documentId === "string" && typeof n.label === "string") out.push({ type: "pageLink", documentId: n.documentId, label: n.label });
    else if (n.type === "text" || typeof n.text === "string" || typeof n.label === "string") {
      const text = typeof n.text === "string" ? n.text : typeof n.label === "string" ? n.label : "";
      const marks: Record<string, unknown>[] = [];
      for (const m of Array.isArray(n.marks) ? n.marks : []) {
        if (!isPlainObject(m)) continue;
        const mk = m as Record<string, unknown>;
        if (["bold", "italic", "underline", "strike", "code"].includes(mk.type as string)) marks.push({ type: mk.type });
        else if (mk.type === "link") {
          const href = safeHref(mk.href);
          if (href) marks.push({ type: "link", href });
        } else if (mk.type === "color" && enums.TextColor!.values.includes(mk.value as string)) marks.push({ type: "color", value: mk.value });
        else if (mk.type === "highlight" && enums.HighlightColor!.values.includes(mk.value as string)) marks.push({ type: "highlight", value: mk.value });
      }
      out.push(marks.length ? { type: "text", text, marks } : { type: "text", text });
    }
  }
  return out;
}

type InlineLike = Record<string, unknown> & { type: string };

/** A table's optional settings made to fit it: what can't be kept (a column it no longer has) goes. */
function repairTableSettings(props: Record<string, unknown>, height: number, width: number): void {
  const enums = SPEC.enums as Record<string, { values: readonly (string | number)[] }>;
  const int = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi ? v : undefined);
  if (props.columns !== undefined) {
    const columns = (Array.isArray(props.columns) ? props.columns : []).slice(0, width).map((raw) => {
      const c = isPlainObject(raw) ? raw : {};
      const out: Record<string, unknown> = {};
      if (enums.TableColumnFormat!.values.includes(c.format as string)) out.format = c.format;
      if (typeof c.currency === "string" && /^[A-Z]{3}$/.test(c.currency.toUpperCase())) out.currency = c.currency.toUpperCase();
      const decimals = int(c.decimals, 0, 6);
      if (decimals !== undefined) out.decimals = decimals;
      // A width out of range is brought to the nearest one allowed (the column stays about as wide as it was
      // dragged); one that isn't a number goes, and the column is automatic again.
      if (typeof c.width === "number" && Number.isFinite(c.width)) out.width = Math.min(LIMITS.maxTableColumnWidth, Math.max(LIMITS.minTableColumnWidth, Math.round(c.width)));
      return out;
    });
    if (columns.some((c) => Object.keys(c).length)) props.columns = columns;
    else delete props.columns;
  }
  if (props.view !== undefined) {
    const raw = isPlainObject(props.view) ? props.view : {};
    const view: Record<string, unknown> = {};
    const sort = isPlainObject(raw.sort) ? raw.sort : null;
    const sortColumn = sort ? int(sort.column, 0, width - 1) : undefined;
    if (sort && sortColumn !== undefined) view.sort = sort.desc === true ? { column: sortColumn, desc: true } : { column: sortColumn };
    const filters = (Array.isArray(raw.filters) ? raw.filters : [])
      .filter(isPlainObject)
      .map((f) => ({ column: int(f.column, 0, width - 1), op: f.op, value: typeof f.value === "string" ? f.value.slice(0, 500) : undefined }))
      .filter((f) => f.column !== undefined && enums.TableFilterOp!.values.includes(f.op as string))
      .slice(0, MAX_TABLE_FILTERS)
      .map((f) => (f.value === undefined ? { column: f.column, op: f.op } : f));
    if (filters.length) view.filters = filters;
    if (Object.keys(view).length) props.view = view;
    else delete props.view;
  }
  if (props.totalsRow !== undefined) {
    if (props.totalsRow === true && height >= 2) props.totalsRow = true;
    else delete props.totalsRow;
  }
}

/**
 * A block the server would refuse, repaired where that keeps what the person wrote: uneven table rows padded
 * with empty cells, broken marks and unsafe links in text and table cells fixed or dropped (the words stay),
 * required props given their defaults and wrong optional or unknown props removed, a heading level or an
 * image width brought into range. Returns the block as is when it was already valid, and the issues still
 * left (for example text over the length limit, which can't be repaired without losing words).
 */
export function repairWireBlock(block: WireBlock): { block: WireBlock; repaired: boolean; issues: ValidationIssue[] } {
  let issues = validateWireBlock(block);
  if (!issues.length) return { block, repaired: false, issues };
  const def = (SPEC.blocks as Record<string, { text: boolean; props: Record<string, string> }>)[block.type];
  // An unknown type (from a newer app) is stored as it is: nothing here may change it.
  if (!def) return { block, repaired: false, issues };
  const props: Record<string, unknown> = { ...(isPlainObject(block.props) ? block.props : {}) };
  let text = def.text ? repairInline(block.text) : [];
  if (def.text && plainText(text as never).length > LIMITS.maxTextLength) text = block.text as never;
  for (const key of Object.keys(props)) if (!(key in def.props)) delete props[key];
  if (block.type === "heading") props.level = Math.min(3, Math.max(1, Math.round(Number(props.level) || 2)));
  if (block.type === "todo" || block.type === "toggle") {
    const key = block.type === "todo" ? "checked" : "collapsed";
    props[key] = props[key] === true;
  }
  if (block.type === "table" && Array.isArray(props.rows)) {
    const rows = (props.rows as unknown[]).filter(Array.isArray).map((r) => (r as unknown[]).map((cell) => repairInline(cell)));
    const width = Math.max(1, ...rows.map((r) => r.length));
    props.rows = (rows.length ? rows : [[[]]]).map((r) => [...r, ...Array.from({ length: width - r.length }, () => [])]);
    props.headerRow = props.headerRow !== false;
    repairTableSettings(props, (props.rows as unknown[][]).length, width);
  }
  if (block.type === "image" && typeof props.width === "number") props.width = Math.min(1, Math.max(0.2, props.width));
  if (block.type === "column" && typeof props.width === "number" && Number.isFinite(props.width)) props.width = Math.min(1, Math.max(LIMITS.minColumnWidth, props.width));
  if (block.type === "todo") {
    if (props.dueDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(String(props.dueDate))) delete props.dueDate;
    if (props.dueTime !== undefined && (props.dueDate === undefined || !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(props.dueTime)))) delete props.dueTime;
  }
  if (block.type === "code" && !(CODE_LANGUAGES as readonly string[]).includes(props.language as string)) props.language = "plaintext";
  // A mind map, board, chart or wireframe the server would refuse keeps what's usable of it (an idea whose
  // parent is gone hangs from the centre, a link to nowhere goes), and its height comes into range. One over
  // the size limit is left as it is: rewriting it would lose all of it.
  const visual = DATA_BLOCKS[block.type];
  if (visual?.rewrite) {
    const issue = typeof props.data === "string" ? visual.issue(props.data) : "missing";
    if (issue && issue !== visual.tooLarge) props.data = visual.rewrite(typeof props.data === "string" ? props.data : "");
    const h = Number(props.height);
    props.height = Math.round(Math.min(visual.maxHeight, Math.max(visual.minHeight, Number.isFinite(h) ? h : visual.minHeight)));
  }
  let next: WireBlock = { ...block, props, text: text as never };
  // Whatever props are still wrong: an optional one goes, a required one takes its default. One that is only too
  // long is left as it is (code, a formula): its default is empty, and all of it would be lost without a word.
  for (let pass = 0; pass < 2; pass++) {
    const left = validateWireBlock(next);
    const fixes = left.filter((i) => i.path.startsWith("props.") && i.code !== "too_long");
    if (!fixes.length) break;
    const p = { ...(next.props as Record<string, unknown>) };
    for (const issue of fixes) {
      const key = issue.path.slice("props.".length).split(/[.[]/)[0]!;
      const spec = def.props[key];
      if (!spec) delete p[key];
      else if (spec.endsWith("?")) delete p[key];
      else if (REQUIRED_DEFAULTS[block.type]?.[key] !== undefined) p[key] = REQUIRED_DEFAULTS[block.type]![key];
    }
    next = { ...next, props: p };
  }
  issues = validateWireBlock(next);
  return { block: next, repaired: JSON.stringify(next) !== JSON.stringify(block), issues };
}

/**
 * A block nothing has checked yet, made safe to show or export, or null when it can't be. A Standard note's
 * blocks are checked by the server on every write; an end-to-end encrypted note's are stored unread, so what
 * opens on a device is whatever its writer sealed. This gives it the same check: valid as it is, or repaired
 * the way repairWireBlock repairs an edit (broken marks and unsafe links dropped, wrong props removed or given
 * their defaults, the words kept). One that is only over a size limit keeps its words with its marks checked.
 * Anything else still wrong (a required prop that can't be mended) is null: the caller shows a placeholder.
 * A type this build doesn't know (a newer app's block) comes back as it is, as the server stores it.
 *
 * Only the content is judged (type, schema version, text, props): where the block sits (its id, parent and
 * rank) is the server's own and comes back untouched, whatever it is.
 */
export function checkedWireBlock(block: WireBlock): WireBlock | null {
  if (!isPlainObject(block) || typeof block.type !== "string") return null;
  const def = Object.hasOwn(SPEC.blocks, block.type) ? (SPEC.blocks as Record<string, { text: boolean; props: Record<string, string> }>)[block.type] : undefined;
  if (!def) return block;
  const place = { id: block.id, parentId: block.parentId, rank: block.rank };
  // Text is mended first: repairWireBlock leaves text over the length limit as it came, marks and all.
  const mend = def.text && (!Array.isArray(block.text) || validateInline(block.text).length > 0);
  const text = mend ? (repairInline(block.text) as never) : block.text;
  const { block: fixed, repaired, issues } = repairWireBlock({ ...block, id: "checked", parentId: null, rank: "V", text });
  if (issues.some((i) => i.code !== "too_long")) return null;
  return mend || repaired ? { ...fixed, ...place } : block;
}

const STYLE_BACKDROP = /^(art:[a-z0-9-]{1,40}|color:[a-z]{1,20})$/;

/**
 * A note's look from a source nothing has checked (an end-to-end encrypted note's sealed appearance): each
 * field kept only when it is one of the values Folevi has, since they are written into class names and CSS.
 * A field that is anything else takes its default (or goes, when it is optional).
 */
export function checkedDocumentStyle(value: unknown): DocumentStyle {
  const out: Record<string, unknown> = { ...DEFAULT_DOCUMENT_STYLE };
  if (!isPlainObject(value)) return out as unknown as DocumentStyle;
  for (const [key, spec] of Object.entries((SPEC.structs as Record<string, Record<string, string>>).DocumentStyle!)) {
    const v = value[key];
    if (v === undefined || v === null) continue;
    const { base, arrays } = parseType(spec);
    const issues: ValidationIssue[] = [];
    checkValue(v, base, arrays, key, issues);
    if (!issues.length && (key !== "backdrop" || STYLE_BACKDROP.test(v as string))) out[key] = v;
  }
  return out as unknown as DocumentStyle;
}

const COVER_VALUE = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * A note's cover from a source nothing has checked: a kind Folevi has, and a value that fits it (an accent
 * name for a colour or gradient, an id for an image or a theme). Anything else is no cover.
 */
export function checkedDocumentCover(value: unknown): DocumentCover {
  if (!isPlainObject(value)) return DEFAULT_COVER;
  const kind = value.kind;
  const v = value.value;
  if (kind === "color" || kind === "gradient") {
    if (v === undefined || v === null) return { kind };
    return isCoverAccent(v) ? { kind, value: v } : DEFAULT_COVER;
  }
  if (kind === "image" || kind === "art") return typeof v === "string" && COVER_VALUE.test(v) ? { kind, value: v } : DEFAULT_COVER;
  return DEFAULT_COVER;
}

/** The names a colour or gradient cover may carry: the page accents (DocumentAccent). */
export function isCoverAccent(value: unknown): value is DocumentStyle["accent"] {
  return typeof value === "string" && (DocumentAccentValues as readonly string[]).includes(value);
}
