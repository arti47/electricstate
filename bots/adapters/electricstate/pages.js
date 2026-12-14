/* Book page for a transcript line, so every rule cites "Rulebook — <chapter>, p. N".
   The character sheet and the pre-made Travelers carry no page numbers in the transcript: the
   sheet follows p. 219, so it is cited as p. 220; the pre-made Travelers as the pages after it.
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

function footerPage(line) {
  for (const [l, n] of load()) if (l >= line) return n;
  return null;
}

/* The book's own index outranks the footers. Footers put the right page about four times in five;
   the rest are a page or two off where text runs across a page break. So every index entry whose
   heading is found in the text (within three pages of the footer guess, to skip same-named
   paragraphs elsewhere) becomes an anchor, and a line after an anchor, with no footer between
   them, takes the anchor's page. */
let anchors = null;
function loadAnchors() {
  if (anchors) return anchors;
  anchors = [];
  let lines = [];
  try { lines = fs.readFileSync(FILE, "utf8").split("\n"); } catch (_) { return anchors; }
  const start = lines.findIndex((s, i) => i > 16700 && /^Index$|^INDEX$/.test(s.trim()));
  for (let i = Math.max(start, 17000); i < lines.length; i++) {
    const m = lines[i].match(/^(.+?)\s{2,}(\d{1,3})(?:[–-]\d+)?(?:,.*)?$/);
    if (!m) continue;
    const term = m[1].trim().replace(/\s*\(.*\)$/, "").toUpperCase(), pg = Number(m[2]);
    if (term.length < 5) continue;
    for (let j = 0; j < 16600; j++) {
      const t = lines[j].trim();
      if ((t === term || t === "A " + term) && Math.abs((footerPage(j + 1) || 0) - pg) <= 3) anchors.push([j + 1, pg]);
    }
  }
  // Two entries can name one heading ("Recovery (Health) 84", "Recovery (Hope) 86"): keep the
  // one nearer the footer guess for that line.
  const best = new Map();
  for (const [l, pg] of anchors) {
    const d = Math.abs((footerPage(l) || 0) - pg), had = best.get(l);
    if (!had || d < had[1]) best.set(l, [pg, d]);
  }
  anchors = [...best].map(([l, [pg]]) => [l, pg]).sort((a, b) => a[0] - b[0]);
  return anchors;
}

/** The page a transcript line sits on, or null past the last numbered page. */
function page(line) {
  const foot = footerPage(line);
  let a = null;
  for (const x of loadAnchors()) { if (x[0] <= line) a = x; else break; }
  if (a) {
    const footerBetween = load().some(([l]) => l >= a[0] && l < line);
    if (!footerBetween) return a[1];
  }
  return foot;
}
function chapter(line) {
  let name = "Front matter";
  for (const [l, n] of CHAPTERS) if (line >= l) name = n;
  return name;
}
/** "Rulebook — Ch. 3 Your Traveler, p. 53 (transcript :2676)" from a transcript line. */
function cite(line) {
  const p = page(line), ch = chapter(line);
  const where = line >= 16677 ? "the unnumbered pages after p. 220" : line >= 16602 ? "p. 220 (unnumbered, follows p. 219)" : p ? `p. ${p}` : "page unknown";
  return `Rulebook — ${ch}, ${where} (transcript :${line})`;
}
/** A coverage.json source ("docs/source/…md:2536 (Ch3 …)") or a bare ":line" cite, as a book cite. */
function fromSource(src) {
  const m = String(src || "").match(/transcript\.md:(\d+)/) || String(src || "").match(/:(\d+)\b/);
  return m ? cite(Number(m[1])) : String(src || "");
}

module.exports = { page, chapter, cite, fromSource };
