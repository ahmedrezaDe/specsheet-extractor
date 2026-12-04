# SpecSheet Extractor

Paste the text of a datasheet and get every specification as a clean, unit-normalised table, exportable as CSV or JSON.

**Live:** https://specsheet-extractor.vercel.app

I wrote it because pulling values out of motor, pump and bearing datasheets by hand is slow and the units never match: kW next to hp, bar next to psi, °C next to °F. It runs entirely in the browser, and nothing is uploaded.

## What it does

- Finds every number followed by a known unit, plus ranges (`-20 ... +40 °C`, `380–420 V`), tolerances (`± 10 %`) and rating codes (`IP55`, `IE3`)
- Takes the label from the text before the value on the same line, including leader dots and tab-separated tables
- Converts to common units: power to kW, torque to Nm, mass to kg, pressure to bar, flow to L/min, length to mm, temperature to °C. The value as written is kept next to the converted one
- Marks each value on the source text in a highlighter colour per kind of quantity, and clicking a row jumps to its mark
- Uses the nearest heading above a value as its section, so a "Weight" under "Brake version" is kept apart from the motor weight
- Groups repeated parameters and flags the ones whose values differ by more than 2 %, such as the same weight stated twice with different numbers. `7.5 kW` and `10 hp` count as the same
- Exports CSV or JSON

## Limits

It reads text, not scanned images, so copy the text out of the PDF first. A value needs a unit to be found. A number with the unit in a column header (`Power (kW)   7.5`) is not read yet. A decimal comma is read as a decimal point, and a comma followed by exactly three digits as a thousands separator.

## Run it

```
npm install
npm run dev
npm test
```

The extraction lives in `src/extract/` with no DOM dependency: `units.ts` is the unit table, `parse.ts` the parser, grouping and CSV export. `parse.test.ts` has 28 tests covering number formats, unit conversions, ranges, tolerances, multi-value lines, offsets with Windows line endings, conflict detection and a realistic motor datasheet.

Built with Vite and TypeScript, no UI libraries. The highlighting is a transparent textarea over a layer of `<mark>` elements with the same font metrics.

## License

MIT
