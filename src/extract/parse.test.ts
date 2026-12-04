import { describe, expect, it } from "vitest";
import { group, parse, parseNumber, toCsv, cleanLabel } from "./parse";

const one = (t: string) => parse(t)[0];

describe("numbers", () => {
  it("reads decimal comma, thousands comma and minus sign", () => {
    expect(parseNumber("7,5")).toBe(7.5);
    expect(parseNumber("1,450")).toBe(1450);
    expect(parseNumber("12,345.6")).toBe(12345.6);
    expect(parseNumber("−20")).toBe(-20);
  });
  it("cleans leader dots and colons off labels", () => {
    expect(cleanLabel("Rated power ........ ")).toBe("Rated power");
    expect(cleanLabel("  Weight:")).toBe("Weight");
  });
});

describe("single values", () => {
  it("label colon value unit", () => {
    const s = one("Rated power: 7.5 kW");
    expect(s).toMatchObject({ label: "Rated power", quantity: "power", value: 7.5, canonValue: 7.5, canonUnit: "kW", line: 1 });
  });
  it("converts to canonical units", () => {
    expect(one("Output 10 hp").canonValue).toBeCloseTo(7.457, 3);
    expect(one("Weight 2500 g").canonValue).toBe(2.5);
    expect(one("Max pressure 250 bar").canonValue).toBe(250);
    expect(one("Working pressure 25 MPa").canonValue).toBe(250);
    expect(one("Pressure 3625 psi").canonValue).toBeCloseTo(249.9, 1);
    expect(one("Flow 6 m³/h").canonValue).toBe(100);
    expect(one("Housing temp 212 °F").canonValue).toBeCloseTo(100, 6);
    expect(one("Ambient 300 K").canonValue).toBeCloseTo(26.85, 6);
  });
  it("handles leader dots and tab-separated tables", () => {
    expect(one("Speed ............ 1450 rpm")).toMatchObject({ label: "Speed", canonValue: 1450 });
    expect(one("Frequency\t50 Hz")).toMatchObject({ label: "Frequency", quantity: "frequency" });
  });
  it("reads unit spellings and no space before the unit", () => {
    expect(one("Rated current 15.2A").canonValue).toBe(15.2);
    expect(one("Efficiency 92.4%")).toMatchObject({ quantity: "efficiency", canonValue: 92.4 });
    expect(one("Speed 1450 min-1").canonUnit).toBe("rpm");
    expect(one("Ambient 40 deg C").canonUnit).toBe("°C");
    expect(one("Power 7,5 KW").canonValue).toBe(7.5);
  });
  it("does not read units out of words", () => {
    expect(parse("Series 5 Motors, model 3 Amazing")).toEqual([]);
    expect(parse("Order 12 items")).toEqual([]);
  });
  it("reads kW rather than k and W, and mm rather than m", () => {
    expect(one("Power 11 kW").unit).toBe("kW");
    expect(one("Shaft 38 mm").unit).toBe("mm");
    expect(one("Length 1.2 m").canonValue).toBe(1200);
  });
});

describe("ranges and tolerances", () => {
  it("reads a range with the unit at the end", () => {
    const s = one("Supply voltage 380–420 V");
    expect(s).toMatchObject({ kind: "range", min: 380, max: 420, canonUnit: "V" });
  });
  it("reads temperature ranges with negatives and dots", () => {
    const s = one("Operating temperature -20 ... +40 °C");
    expect(s).toMatchObject({ kind: "range", min: -20, max: 40, quantity: "temperature" });
  });
  it("reads a range with a unit on both numbers", () => {
    expect(one("Speed 500 rpm to 3000 rpm")).toMatchObject({ kind: "range", min: 500, max: 3000 });
  });
  it("converts ranges", () => {
    const s = one("Pressure 1 – 10 MPa");
    expect(s.canonMin).toBe(10);
    expect(s.canonMax).toBe(100);
  });
  it("reads tolerances as their own kind", () => {
    const t = parse("Voltage tolerance ±5 %");
    expect(t[0]).toMatchObject({ kind: "tolerance", value: 5, canonValue: undefined });
  });
});

describe("several values on one line", () => {
  it("splits voltage and frequency", () => {
    const s = parse("Supply 400 V 50 Hz");
    expect(s.map((x) => x.quantity)).toEqual(["voltage", "frequency"]);
    expect(s[0].label).toBe("Supply");
    expect(s[1].label).toBe("Frequency");
  });
  it("uses the words between values as the label", () => {
    const s = parse("Rated 7.5 kW, starting current 82 A");
    expect(s[1]).toMatchObject({ label: "starting current", quantity: "current" });
  });
});

describe("alternative units and tolerances", () => {
  it("keeps (10 hp) under the same parameter as 7.5 kW", () => {
    const s = parse("Rated output ..... 7.5 kW (10 hp)");
    expect(s.map((x) => x.label)).toEqual(["Rated output", "Rated output"]);
    expect(group(s)).toHaveLength(1);
    expect(group(s)[0].conflict).toBe(false);
  });
  it("attaches a tolerance to the value it follows without a conflict", () => {
    const g = group(parse("Rated voltage 400 V ± 10 %"));
    expect(g).toHaveLength(1);
    expect(g[0].items.map((x) => x.kind)).toEqual(["value", "tolerance"]);
    expect(g[0].conflict).toBe(false);
  });
});

describe("sections", () => {
  const sheet = "Motor data\nWeight 58 kg\n\nBrake version\nWeight 62 kg\n";
  it("tags each value with the heading above it", () => {
    const s = parse(sheet);
    expect(s.map((x) => x.section)).toEqual(["Motor data", "Brake version"]);
  });
  it("keeps the same label in different sections apart, with no conflict", () => {
    const g = group(parse(sheet));
    expect(g).toHaveLength(2);
    expect(g.every((x) => !x.conflict)).toBe(true);
  });
  it("still flags a contradiction inside one section", () => {
    const g = group(parse("Motor data\nWeight 58 kg\nWeight 62 kg\n"));
    expect(g).toHaveLength(1);
    expect(g[0].conflict).toBe(true);
  });
  it("does not treat a line followed by nothing, or one inside a block, as a heading", () => {
    const s = parse("Note\n\nWeight 58 kg");
    expect(s[0].section).toBe("");
    expect(parse("Motor\nsome text\nWeight 58 kg")[0].section).toBe("Motor");
  });
});

describe("codes", () => {
  it("picks out IP rating and efficiency class", () => {
    const s = parse("Protection IP55\nEfficiency class IE3");
    expect(s).toHaveLength(2);
    expect(s[0]).toMatchObject({ label: "Protection", kind: "code", raw: "IP55" });
    expect(s[1].raw).toBe("IE3");
  });
});

describe("positions", () => {
  it("gives offsets into the original text", () => {
    const text = "Name: Motor X\nRated power: 7.5 kW";
    const s = one(text);
    expect(text.slice(s.start, s.end)).toBe("7.5 kW");
    expect(s.line).toBe(2);
  });
  it("copes with Windows line endings", () => {
    const text = "A 1 V\r\nB 2 A";
    const s = parse(text);
    expect(text.slice(s[1].start, s[1].end)).toBe("2 A");
  });
});

describe("grouping and export", () => {
  const text = "Rated power 7.5 kW\nRated power 7.5 kW\nWeight 58 kg\nWeight 62 kg";
  it("merges identical repeats and flags conflicts", () => {
    const g = group(parse(text));
    const power = g.find((x) => x.label === "Rated power")!;
    const weight = g.find((x) => x.label === "Weight")!;
    expect(power.items).toHaveLength(2);
    expect(power.conflict).toBe(false);
    expect(weight.conflict).toBe(true);
  });
  it("treats the same value in different units as no conflict", () => {
    const g = group(parse("Output 10 hp\nOutput 7.457 kW"));
    expect(g[0].conflict).toBe(false);
  });
  it("writes CSV with quoting", () => {
    const csv = toCsv(group(parse('Speed, rated: 1450 rpm')));
    const rows = csv.split("\n");
    expect(rows[0]).toBe("parameter,section,quantity,kind,value,min,max,unit,as_written,line");
    expect(rows[1]).toContain('"Speed, rated"');
    expect(rows[1]).toContain("1450");
  });
});

describe("a realistic datasheet", () => {
  const sheet = `
  ACME M3AA 132 M-4  Three-phase induction motor
  Rated output ........ 7.5 kW
  Rated voltage        400 V  ± 10 %
  Frequency            50 Hz
  Rated speed          1,450 min-1
  Rated current        15.2 A
  Rated torque         49,4 Nm
  Efficiency (IE3)     90.4 %
  Ambient temperature  -20 ... +40 °C
  Weight               58 kg
  Protection           IP55
  `;
  const s = parse(sheet);
  it("finds the key specs", () => {
    const by = (l: string) => s.find((x) => x.label.toLowerCase().includes(l))!;
    expect(by("output").canonValue).toBe(7.5);
    expect(by("speed").canonValue).toBe(1450);
    expect(by("torque").canonValue).toBe(49.4);
    expect(by("ambient")).toMatchObject({ min: -20, max: 40 });
    expect(by("weight").canonValue).toBe(58);
    expect(by("protection").raw).toBe("IP55");
  });
});
