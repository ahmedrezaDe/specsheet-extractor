import "./style.css";
import { group, parse, toCsv, type Group, type Spec } from "./extract/parse";
import { EXAMPLE } from "./example";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmt = (n: number) => (Math.abs(n) >= 1000 ? n.toLocaleString("en-GB", { maximumFractionDigits: 1 }) : String(Math.round(n * 100) / 100));

document.querySelector<HTMLDivElement>("#app")!.innerHTML = `
  <header class="top">
    <div>
      <h1>SpecSheet Extractor</h1>
      <p>Paste the text of a datasheet. Every value with a unit gets marked, converted to common units, and listed on the right.</p>
    </div>
    <div class="acts">
      <button id="example" type="button">Load an example</button>
      <label class="btn">Open a text file<input id="file" type="file" accept=".txt,.csv,.text,text/plain" hidden /></label>
    </div>
  </header>

  <main class="desk">
    <section class="sheet" aria-label="Datasheet text">
      <div class="paper" id="paper">
        <div class="hl" id="hl" aria-hidden="true"></div>
        <textarea id="src" spellcheck="false" placeholder="Paste text copied from a datasheet here.&#10;&#10;Copy it out of the PDF first: the tool reads text, not scanned images." aria-label="Datasheet text"></textarea>
      </div>
    </section>

    <section class="index" aria-live="polite">
      <div class="bar">
        <p id="count"></p>
        <div class="acts">
          <button id="copy" type="button">Copy CSV</button>
          <button id="csv" type="button">Download CSV</button>
          <button id="json" type="button">Download JSON</button>
        </div>
      </div>
      <div id="list"></div>
    </section>
  </main>

  <footer class="foot"><p>A value is a number followed by a known unit. The label is the text before it on the same line. Power, torque, mass, pressure, flow, length and temperature are converted to kW, Nm, kg, bar, L/min, mm and °C. A decimal comma is read as a decimal point, and a comma followed by exactly three digits as a thousands separator. Built by <a href="https://github.com/ahmedrezaDe">ahmedrezaDe</a>. <a href="https://github.com/ahmedrezaDe/specsheet-extractor">Source on GitHub</a>.</p></footer>
`;

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const src = $<HTMLTextAreaElement>("#src");
let specs: Spec[] = [];
let groups: Group[] = [];

const GROUP_OF: Record<string, string> = {
  voltage: "e", current: "e", power: "e", frequency: "e", efficiency: "e",
  speed: "m", torque: "m", force: "m",
  pressure: "f", flow: "f", temperature: "f",
  mass: "d", length: "d", time: "d", code: "c",
};
const mk = (s: Spec) => `m-${GROUP_OF[s.quantity] ?? "c"}`;

function display(s: Spec): string {
  if (s.kind === "code") return s.raw;
  if (s.kind === "tolerance") return `± ${fmt(s.value!)} ${s.unit}`;
  if (s.kind === "range") return `${fmt(s.canonMin!)} to ${fmt(s.canonMax!)} ${s.canonUnit}`;
  if (s.quantity === "length" && s.canonValue! >= 10000) return `${fmt(s.canonValue! / 1000)} m`;
  return `${fmt(s.canonValue!)} ${s.canonUnit}`;
}

function paintMarks(sweep = false) {
  const text = src.value;
  let html = "";
  let at = 0;
  specs.forEach((s, i) => {
    html += esc(text.slice(at, s.start));
    html += `<mark id="mk${i}" class="${mk(s)}${sweep ? " sweep" : ""}" style="--i:${i}">${esc(text.slice(s.start, s.end))}</mark>`;
    at = s.end;
  });
  html += esc(text.slice(at));
  $("#hl").innerHTML = html + "\n";
  src.style.height = "auto";
  src.style.height = src.scrollHeight + "px";
}

function renderList() {
  if (!specs.length) {
    $("#count").textContent = src.value.trim() ? "No values with units found." : "";
    $("#list").innerHTML = src.value.trim()
      ? `<p class="empty">Nothing here matched. A value needs a number followed by a unit, such as <b>7.5 kW</b> or <b>-20 … +40 °C</b>.</p>`
      : `<p class="empty">The table fills in as you paste. Not sure what to paste? <button type="button" class="link" id="empty-ex">Load the example</button> and see.</p>`;
    $("#empty-ex")?.addEventListener("click", loadExample);
    return;
  }
  const conflicts = groups.filter((g) => g.conflict).length;
  $("#count").textContent = `${specs.length} values, ${groups.length} parameters` + (conflicts ? `, ${conflicts} with conflicting values` : "");
  const dup = (g: Group) => groups.filter((x) => x.label.toLowerCase() === g.label.toLowerCase()).length > 1;
  $("#list").innerHTML = groups
    .map(
      (g) => `<article class="g${g.conflict ? " clash" : ""}">
        <h2>${esc(g.label)}${g.section && dup(g) ? `<span class="sec">${esc(g.section)}</span>` : ""}${g.conflict ? `<span class="flag">values differ</span>` : ""}</h2>
        ${g.items
          .map((s) => {
            const i = specs.indexOf(s);
            return `<button type="button" class="row ${mk(s)}" data-i="${i}"><span class="v">${esc(display(s))}</span><span class="w">${s.kind === "code" ? "" : `as written: ${esc(s.raw)}`}</span><span class="ln">line ${s.line}</span></button>`;
          })
          .join("")}
      </article>`,
    )
    .join("");
}

function update(sweep = false) {
  specs = parse(src.value);
  groups = group(specs);
  paintMarks(sweep);
  renderList();
}

function loadExample() {
  src.value = EXAMPLE;
  update(true);
  src.scrollIntoView({ block: "nearest" });
}

src.addEventListener("input", () => update());
$("#example").addEventListener("click", loadExample);
$<HTMLInputElement>("#file").addEventListener("change", async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (!f) return;
  src.value = await f.text();
  update(true);
});

$("#list").addEventListener("click", (e) => {
  const row = (e.target as HTMLElement).closest<HTMLElement>(".row");
  if (!row) return;
  const m = document.getElementById(`mk${row.dataset.i}`);
  if (!m) return;
  m.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  m.classList.remove("ping");
  void m.offsetWidth;
  m.classList.add("ping");
});

const save = (name: string, type: string, body: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
};
const json = () =>
  JSON.stringify(
    groups.map((g) => ({
      parameter: g.label,
      section: g.section,
      quantity: g.quantity,
      conflict: g.conflict,
      values: g.items.map((s) => ({ kind: s.kind, value: s.canonValue ?? s.value ?? null, min: s.canonMin ?? null, max: s.canonMax ?? null, unit: s.canonUnit || s.unit, asWritten: s.raw, line: s.line })),
    })),
    null,
    2,
  );
$("#csv").addEventListener("click", () => groups.length && save("specs.csv", "text/csv", toCsv(groups)));
$("#json").addEventListener("click", () => groups.length && save("specs.json", "application/json", json()));
$("#copy").addEventListener("click", async (e) => {
  if (!groups.length) return;
  await navigator.clipboard.writeText(toCsv(groups));
  const b = e.currentTarget as HTMLButtonElement;
  b.textContent = "Copied";
  setTimeout(() => (b.textContent = "Copy CSV"), 1400);
});

update();
