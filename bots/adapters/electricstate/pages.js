/* Book page for a transcript line, so every rule cites "Rulebook — <chapter>, p. N".
   The transcript keeps each page's footer number on a line of its own. D66 tables also hold bare
   numbers, one every other line, so only isolated numbers count, and they must climb through the
   book. Checked against the book's own index (Pushing 53, Tension 64, Reducing Tension 65,
   Stabilizing 82, Recovery 84, Traumatic Events 85, Zones 78, Ranged Combat 80). */
const fs = require("fs");
const path = require("path");

const FILE = path.join(__dirname, "../../../docs/source/core-rulebook-transcript.md");
const CHAPTERS = [
  [254, "Ch. 1 Welcome to the Electric State"], [919, "Ch. 2 The State of Pacifica"], [2428, "Ch. 3 Your Traveler"],
  [4799, "Ch. 4 Combat & Neuronics"], [8146, "Ch. 5 The Journey"], [10357, "Ch. 6 Threats"], [11361, "Ch. 7 Into the Dust"],
  [15027, "Ch. 8 The Lone Traveler"], [16602, "Character sheet"], [16677, "Pre-made Travelers"]
];

let chain = null;
function load() {
  if (chain) return chain;
  let lines = [];
  try { lines = fs.readFileSync(FILE, "utf8").split("\n"); } catch (_) { return (chain = []); }
  const marks = [];
  lines.forEach((s, i) => { const m = s.match(/^(\d{1,3})$/); if (m) marks.push([i + 1, Number(m[1])]); });
  const iso = marks.filter((m, i) => !(i > 0 && m[0] - marks[i - 1][0] <= 6) && !(i < marks.length - 1 && marks[i + 1][0] - m[0] <= 6));
  const ok = (a, b) => b[1] > a[1] && b[1] <= a[1] + 3;
  chain = [];
  let prev = 0;
  iso.forEach((m, i) => {
    const n = m[1];
    if (n < prev) return;
    const near = n <= prev + 3, conf = iso.slice(i + 1, i + 4).some((x) => ok(m, x));
    if ((near && n > prev) || (near && conf) || (n > prev && n <= prev + 40 && conf)) { chain.push(m); prev = n; }
  });
  return chain;
}

/** The page a transcript line sits on (the next footer), or null past the last footer. */
function page(line) {
  for (const [l, n] of load()) if (l >= line) return n;
  return null;
}
function chapter(line) {
  let name = "Front matter";
  for (const [l, n] of CHAPTERS) if (line >= l) name = n;
  return name;
}
/** "Rulebook — Ch. 3 Your Traveler, p. 53 (transcript :2676)" from a transcript line. */
function cite(line) {
  const p = page(line), ch = chapter(line);
  return `Rulebook — ${ch}, ${p && line < 16602 ? `p. ${p}` : "page unknown"} (transcript :${line})`;
}
/** A coverage.json source ("docs/source/…md:2536 (Ch3 …)") or a bare ":line" cite, as a book cite. */
function fromSource(src) {
  const m = String(src || "").match(/transcript\.md:(\d+)/) || String(src || "").match(/:(\d+)\b/);
  return m ? cite(Number(m[1])) : String(src || "");
}

module.exports = { page, chapter, cite, fromSource };
