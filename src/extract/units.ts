export type Quantity =
  | "voltage" | "current" | "power" | "speed" | "torque" | "frequency" | "temperature"
  | "mass" | "length" | "pressure" | "flow" | "force" | "efficiency" | "time";

export interface UnitDef {
  quantity: Quantity;
  /** canonical unit that values are converted to */
  canon: string;
  /** value in canonical = value * factor + offset */
  factor: number;
  offset?: number;
}

/** Longest spellings first so "kW" is never read as "k" + "W". */
export const UNITS: Record<string, UnitDef> = {
  V: { quantity: "voltage", canon: "V", factor: 1 },
  mV: { quantity: "voltage", canon: "V", factor: 1e-3 },
  kV: { quantity: "voltage", canon: "V", factor: 1e3 },
  A: { quantity: "current", canon: "A", factor: 1 },
  mA: { quantity: "current", canon: "A", factor: 1e-3 },
  kA: { quantity: "current", canon: "A", factor: 1e3 },
  W: { quantity: "power", canon: "kW", factor: 1e-3 },
  kW: { quantity: "power", canon: "kW", factor: 1 },
  MW: { quantity: "power", canon: "kW", factor: 1e3 },
  hp: { quantity: "power", canon: "kW", factor: 0.745699872 },
  PS: { quantity: "power", canon: "kW", factor: 0.73549875 },
  rpm: { quantity: "speed", canon: "rpm", factor: 1 },
  "min-1": { quantity: "speed", canon: "rpm", factor: 1 },
  "1/min": { quantity: "speed", canon: "rpm", factor: 1 },
  "rev/min": { quantity: "speed", canon: "rpm", factor: 1 },
  Nm: { quantity: "torque", canon: "Nm", factor: 1 },
  "N·m": { quantity: "torque", canon: "Nm", factor: 1 },
  "N.m": { quantity: "torque", canon: "Nm", factor: 1 },
  "lb-ft": { quantity: "torque", canon: "Nm", factor: 1.3558179483 },
  Hz: { quantity: "frequency", canon: "Hz", factor: 1 },
  kHz: { quantity: "frequency", canon: "Hz", factor: 1e3 },
  "°C": { quantity: "temperature", canon: "°C", factor: 1 },
  "°F": { quantity: "temperature", canon: "°C", factor: 5 / 9, offset: (-32 * 5) / 9 },
  K: { quantity: "temperature", canon: "°C", factor: 1, offset: -273.15 },
  g: { quantity: "mass", canon: "kg", factor: 1e-3 },
  kg: { quantity: "mass", canon: "kg", factor: 1 },
  t: { quantity: "mass", canon: "kg", factor: 1e3 },
  lb: { quantity: "mass", canon: "kg", factor: 0.45359237 },
  lbs: { quantity: "mass", canon: "kg", factor: 0.45359237 },
  mm: { quantity: "length", canon: "mm", factor: 1 },
  cm: { quantity: "length", canon: "mm", factor: 10 },
  m: { quantity: "length", canon: "mm", factor: 1000 },
  in: { quantity: "length", canon: "mm", factor: 25.4 },
  bar: { quantity: "pressure", canon: "bar", factor: 1 },
  mbar: { quantity: "pressure", canon: "bar", factor: 1e-3 },
  Pa: { quantity: "pressure", canon: "bar", factor: 1e-5 },
  kPa: { quantity: "pressure", canon: "bar", factor: 1e-2 },
  MPa: { quantity: "pressure", canon: "bar", factor: 10 },
  psi: { quantity: "pressure", canon: "bar", factor: 0.0689475729 },
  "l/min": { quantity: "flow", canon: "L/min", factor: 1 },
  "L/min": { quantity: "flow", canon: "L/min", factor: 1 },
  lpm: { quantity: "flow", canon: "L/min", factor: 1 },
  "m³/h": { quantity: "flow", canon: "L/min", factor: 1000 / 60 },
  "m3/h": { quantity: "flow", canon: "L/min", factor: 1000 / 60 },
  gpm: { quantity: "flow", canon: "L/min", factor: 3.785411784 },
  N: { quantity: "force", canon: "kN", factor: 1e-3 },
  kN: { quantity: "force", canon: "kN", factor: 1 },
  "%": { quantity: "efficiency", canon: "%", factor: 1 },
  ms: { quantity: "time", canon: "s", factor: 1e-3 },
  s: { quantity: "time", canon: "s", factor: 1 },
  min: { quantity: "time", canon: "s", factor: 60 },
  h: { quantity: "time", canon: "s", factor: 3600 },
};

/** Spellings that are common in datasheets but awkward for a regex. */
export const ALIASES: Record<string, string> = {
  "deg C": "°C", "degC": "°C", "° C": "°C", "℃": "°C", "ºC": "°C", "°c": "°C",
  "deg F": "°F", "℉": "°F",
  "m3/h": "m³/h", "min⁻¹": "min-1", "1/min": "1/min", "r/min": "rpm", "RPM": "rpm", "Rpm": "rpm",
  "KW": "kW", "Kw": "kW", "HP": "hp", "BAR": "bar", "Bar": "bar", "PSI": "psi", "HZ": "Hz", "hz": "Hz",
  "VAC": "V", "VDC": "V", "Vac": "V", "Vdc": "V", "KG": "kg", "Kg": "kg", "LPM": "lpm", "GPM": "gpm",
};

export function lookupUnit(raw: string): { symbol: string; def: UnitDef } | null {
  const symbol = ALIASES[raw] ?? raw;
  const def = UNITS[symbol];
  return def ? { symbol, def } : null;
}

export function toCanon(value: number, def: UnitDef): number {
  return value * def.factor + (def.offset ?? 0);
}

/** Longest-first alternation used by the parser. */
export const UNIT_PATTERN = [...new Set([...Object.keys(UNITS), ...Object.keys(ALIASES)])]
  .sort((a, b) => b.length - a.length)
  .map((u) => u.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&"))
  .join("|");
