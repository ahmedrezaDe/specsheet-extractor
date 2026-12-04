import { UNIT_PATTERN, lookupUnit, toCanon, type Quantity } from "./units";

export type Kind = "value" | "range" | "tolerance" | "code";

export interface Spec {
  label: string;
  quantity: Quantity | "code";
  kind: Kind;
  /** text exactly as it appears in the source */
  raw: string;
  /** value as written, in the written unit */
  value?: number;
  min?: number;
  max?: number;
  unit: string;
  /** values converted to the canonical unit for the quantity */
  canonUnit: string;
  canonValue?: number;
  canonMin?: number;
  canonMax?: number;
  /** nearest heading above the value, e.g. "Brake version" */
  section: string;
  line: number;
  start: number;
  end: number;
}

const NUM = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?`;
const SIGN = String.raw`[-+−]?`;
const SEP = String.raw`\s*(?:–|—|…|\.{2,3}|~|to\b|bis\b|-)\s*`;
const UNIT = String.raw`(${UNIT_PATTERN})(?![A-Za-z0-9²³])`;

// optional unit after the first number so "380 ... 420 V" reads as one range
const RANGE = new RegExp(String.raw`(${SIGN}\s?(?:${NUM}))(?:\s*(${UNIT_PATTERN}))?${SEP}(${SIGN}\s?(?:${NUM}))\s*${UNIT}`, "g");
const SINGLE = new RegExp(String.raw`(?:(±|\+/-|\+-)\s?)?(${SIGN}(?:${NUM}))\s*${UNIT}`, "g");
const CODE = /\b(IP\s?\d{2}[0-9KX]?|IE[1-5]|IC\d{3}|IM\s?[A-Z]\d{3,4}|NEMA\s?\d+[A-Z]?)\b/g;

export function parseNumber(s: string): number {
  let t = s.replace(/[−\s]/g, (c) => (c === "−" ? "-" : ""));
  if (/^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, "");
  else t = t.replace(",", ".");
  return Number(t);
}

/** Drop trailing separators and leader dots so "Rated power ........" becomes "Rated power". */
export function cleanLabel(s: string): string {
  return s
    .replace(/[\s.,;:=·•_\-–—|/(\[]+$/g, "")
    .replace(/^[\s.,;:=·•_\-–—|)\]]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const QUANTITY_NAME: Record<string, string> = {
  voltage: "Voltage", current: "Current", power: "Power", speed: "Speed", torque: "Torque",
  frequency: "Frequency", temperature: "Temperature", mass: "Weight", length: "Length",
  pressure: "Pressure", flow: "Flow", force: "Force", efficiency: "Efficiency", time: "Time", code: "Rating",
};

interface Hit { start: number; end: number; build: (label: string) => Spec | null }

export function parse(text: string): Spec[] {
  const out: Spec[] = [];
  let offset = 0;
  let section = "";
  const parts = text.split(/(\r?\n)/);
  for (let li = 0; li * 2 < parts.length; li++) {
    const lineText = parts[li * 2];
    const brk = parts[li * 2 + 1] ?? "";
    const hits: Hit[] = [];
    const taken: [number, number][] = [];
    const free = (s: number, e: number) => !taken.some(([a, b]) => s < b && e > a);
    const claim = (s: number, e: number) => taken.push([s, e]);
    const base = offset;

    const mk = (m: RegExpExecArray, kind: Kind, nums: number[], unitRaw: string): Hit | null => {
      const u = lookupUnit(unitRaw);
      if (!u) return null;
      const s = m.index, e = m.index + m[0].length;
      return {
        start: s,
        end: e,
        build: (label) => {
          const spec: Spec = {
            label: label || QUANTITY_NAME[u.def.quantity],
            quantity: u.def.quantity,
            kind,
            raw: m[0].trim(),
            unit: u.symbol,
            canonUnit: u.def.canon,
            section: "",
            line: li + 1,
            start: base + s,
            end: base + e,
          };
          if (kind === "range") {
            spec.min = Math.min(nums[0], nums[1]);
            spec.max = Math.max(nums[0], nums[1]);
            spec.canonMin = toCanon(spec.min, u.def);
            spec.canonMax = toCanon(spec.max, u.def);
          } else {
            spec.value = nums[0];
            spec.canonValue = kind === "tolerance" ? undefined : toCanon(nums[0], u.def);
          }
          return spec;
        },
      };
    };

    for (const m of lineText.matchAll(RANGE)) {
      const a = parseNumber(m[1]);
      const b = parseNumber(m[3]);
      // "5 - 3 kW" style subtraction nonsense: ignore when the dash has no spaces and numbers are tiny
      const unit = m[4];
      const h = mk(m as RegExpExecArray, "range", [a, b], unit);
      if (h && free(h.start, h.end)) { claim(h.start, h.end); hits.push(h); }
    }
    for (const m of lineText.matchAll(SINGLE)) {
      const tol = !!m[1];
      const h = mk(m as RegExpExecArray, tol ? "tolerance" : "value", [parseNumber(m[2])], m[3]);
      if (h && free(h.start, h.end)) { claim(h.start, h.end); hits.push(h); }
    }
    for (const m of lineText.matchAll(CODE)) {
      const s = m.index!, e = s + m[0].length;
      if (!free(s, e)) continue;
      claim(s, e);
      hits.push({
        start: s, end: e,
        build: (label) => ({
          label: label || "Rating", quantity: "code", kind: "code", raw: m[0], unit: "", canonUnit: "",
          section: "", line: li + 1, start: base + s, end: base + e,
        }),
      });
    }

    // a short line with no values, after a blank line and before text, is a heading
    const prevBlank = li === 0 || !parts[(li - 1) * 2].trim();
    const nextText = (parts[(li + 1) * 2] ?? "").trim();
    if (!hits.length && lineText.trim() && lineText.trim().length <= 48 && prevBlank && nextText) section = cleanLabel(lineText);

    hits.sort((a, b) => a.start - b.start);
    let prevEnd = 0;
    let prevLabel = "";
    let prevSpec: Spec | undefined;
    hits.forEach((h, i) => {
      const label = cleanLabel(lineText.slice(prevEnd, h.start));
      const bare = label.replace(/[^A-Za-z]/g, "").length < 2;
      let spec = h.build(bare ? "" : label);
      // "7.5 kW (10 hp)" and "400 V ± 10 %": no words between the values and the same
      // quantity (or a tolerance), so it is the same parameter
      if (spec && bare && i > 0 && prevSpec && (spec.kind === "tolerance" || spec.quantity === prevSpec.quantity)) {
        spec = { ...spec, label: prevLabel };
      }
      if (spec) {
        spec.section = section;
        prevSpec = spec;
        out.push(spec);
        prevLabel = spec.label;
      }
      prevEnd = h.end;
    });
    offset += lineText.length + brk.length;
  }
  return out;
}

/** Group by label + quantity; flag labels that hold more than one distinct value. */
export interface Group { key: string; label: string; section: string; quantity: string; items: Spec[]; conflict: boolean }

export function group(specs: Spec[]): Group[] {
  const map = new Map<string, Group>();
  for (const s of specs) {
    const key = `${s.section}|${s.label.toLowerCase()}|${s.kind === "tolerance" ? "*" : s.quantity}`;
    let g = map.get(key);
    if (!g && s.kind === "tolerance") g = [...map.values()].find((x) => x.section === s.section && x.label.toLowerCase() === s.label.toLowerCase());
    if (!g) map.set(key, (g = { key, label: s.label, section: s.section, quantity: s.quantity, items: [], conflict: false }));
    g.items.push(s);
  }
  for (const g of map.values()) {
    const vals = g.items.filter((x) => x.kind !== "tolerance");
    g.conflict = vals.some((b) => differs(vals[0], b));
  }
  return [...map.values()];
}
const close = (x?: number, y?: number) =>
  x === undefined || y === undefined ? x === y : Math.abs(x - y) <= 0.02 * Math.max(Math.abs(x), Math.abs(y), 1e-9);
const differs = (a: Spec, b: Spec) =>
  a.kind !== b.kind ||
  (a.kind === "code" ? a.raw !== b.raw : !(close(a.canonValue, b.canonValue) && close(a.canonMin, b.canonMin) && close(a.canonMax, b.canonMax)) &&
    !(a.kind === "tolerance" && a.value === b.value));
const r = (n?: number) => (n === undefined ? "" : String(Math.round(n * 1e6) / 1e6));

export function toCsv(groups: Group[]): string {
  const q = (s: string) => (/[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const rows = [["parameter", "section", "quantity", "kind", "value", "min", "max", "unit", "as_written", "line"]];
  for (const g of groups)
    for (const s of g.items)
      rows.push([
        s.label, s.section, s.quantity, s.kind,
        s.canonValue !== undefined ? String(r(s.canonValue)) : s.kind === "tolerance" ? String(s.value) : "",
        s.canonMin !== undefined ? String(r(s.canonMin)) : "",
        s.canonMax !== undefined ? String(r(s.canonMax)) : "",
        s.canonUnit || s.unit, s.raw, String(s.line),
      ]);
  return rows.map((row) => row.map(q).join(",")).join("\n");
}
