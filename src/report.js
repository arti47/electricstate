// The problem report: one text file holding everything needed to understand what the player is
// looking at and how the game got there. Read by a person or by Claude, so it opens with the
// player's own words and ends with the raw save.
import { CACHE_VERSION, el } from "./core.js";
import { exportJSON, listCampaigns, activeCampaign, getJournal, getSessionLog, getRollLog, getMemory, listCharacters, getJourney, sessionNo } from "./store.js";
import { maxHealth, maxHope, isDronePilot } from "./derived.js";
import { beatFor } from "./session.js";
import { Settings } from "./settings.js";
import { getTrace, trace } from "./trace.js";
import { modal, showToast } from "./ui.js";
import { talent } from "./rules.js";

const two = (n) => String(n).padStart(2, "0");
const when = (ts) => { const d = new Date(ts); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`; };
const flat = (v) => (v == null || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));
const signed = (n) => (n > 0 ? `+${n}` : String(n));

function travelerLines(c, cast) {
  const s = c.state || {}, a = c.attributes || {};
  const names = new Map(cast.map((x) => [x.id, x.name || "Unnamed"]));
  const tension = Object.entries(c.tension || {}).filter(([id]) => names.has(id)).map(([id, v]) => `${names.get(id)} ${v}`);
  const items = (c.inventory?.items || []).map((i) => `${i.name}${i.bonus ? ` (${signed(i.bonus)})` : ""}`);
  return [
    `### ${c.name || "Unnamed"} (${c.archetype || "no archetype"}, ${c.gender})${s.dead ? " — DEAD" : ""}`,
    `Strength ${a.strength} · Agility ${a.agility} · Wits ${a.wits} · Empathy ${a.empathy}`,
    `${isDronePilot(c) ? "Hull" : "Health"} ${s.health} of ${maxHealth(c)} · Hope ${s.hope} of ${maxHope(c)} · Bliss ${s.bliss} (permanent ${s.permanentBliss})`,
    `Talents: ${(c.talents || []).map((id) => talent(id, c)?.name || flat(id)).join(", ") || "—"}`,
    `Conditions: ${(c.conditions || []).map((x) => `${x.name}${x.heal ? ` (${x.heal} days left)` : ""}`).join(", ") || "none"}`,
    `Gear: ${items.join(", ") || "none"} · Cash $${c.inventory?.cash ?? 0}`,
    `Tension towards: ${tension.join(", ") || "nobody"}`,
    `Dream: ${flat(c.dream)} · Flaw: ${flat(c.flaw)} · Goal: ${flat(c.goal)} · Threat: ${flat(c.threat)}`,
    c.notes ? `Notes: ${c.notes}` : null,
    `Everything else tracked: ${JSON.stringify(s)}`, ""
  ];
}

function storyLine(e) {
  const at = `[${when(e.ts)}] s${e.session ?? "?"}`;
  switch (e.kind) {
    case "choice": return `${at} PRESSED → ${e.text}`;
    case "mine": return `${at} PLAYER WROTE: ${e.text}`;
    case "answer": return `${at} PLAYER ANSWERED "${e.q}": ${e.text}`;
    case "roll": return `${at} ROLL ${e.by}: ${e.label} [${(e.dice || []).join(" ")}] ${e.outcome || ""}${e.meaning ? ` — player wrote: ${e.meaning}` : ""}`;
    case "oracle": return `${at} ASKED THE DECK "${e.q}": ${e.answer}`;
    default: return `${at} ${String(e.kind).toUpperCase()}: ${e.text ?? ""}`;
  }
}

/** The whole report as text. `problem` is what the player typed, if anything. */
export function buildReport(problem = "", device = []) {
  const game = activeCampaign(), j = getJourney(), cast = listCharacters();
  const { entries, seen } = getTrace();
  // Errors count whichever game they struck in: a broken save cannot always say which it is.
  const mine = entries.filter((e) => e.game === game.id || e.kind === "error");
  const errors = mine.filter((e) => e.kind === "error");
  const journal = getJournal();
  const beat = beatFor();
  const off = `none recorded (recording is ${Settings.recording() ? "on" : "off"})`;
  const out = [
    "# Electric State Player — problem report", "",
    "## What the player says is wrong", problem.trim() || "(left empty)", "",
    "## App and device", `Made: ${when(Date.now())} · App version: ${CACHE_VERSION}`, ...device,
    `Game: ${game.name} (started ${when(game.createdAt)}) · session ${sessionNo()}`,
    `Other games on this device: ${listCampaigns().filter((c) => c.id !== game.id).map((c) => c.name).join(", ") || "none"}`, "",
    "## What Play is showing (worked out from the save)", `${beat.heading}: ${beat.now || ""}`,
    `Buttons: ${(beat.choices || []).map((c) => `${c.label}${c.primary ? " [LIT]" : ""}`).join(" | ") || "none"}`, "",
    "## The last screen before Settings, while recording",
    ...(seen ? [`${seen.at}, left at ${when(seen.ts)}`, "", seen.text || "(blank)", "", `Buttons: ${(seen.buttons || []).join(" | ")}`] : [off]), "",
    "## Errors", ...(errors.length ? errors.map((e) => `[${when(e.ts)}] ${e.at} ${e.text}`) : [off]), "",
    "## Travelers now", ...(cast.length ? cast.flatMap((c) => travelerLines(c, cast)).filter((l) => l !== null) : ["none", ""]),
    "## The Journey now",
    ...(j ? [`From: ${flat(j.start)} · To: ${flat(j.destination)} · Length: ${flat(j.length)}`, `Day ${j.day ?? 1}, ${j.shift || "Morning"} · Vehicle: ${flat(j.vehicle?.label || j.vehicle?.name)} · Hull ${flat(j.hull)} · Fuel ${flat(j.fuel)}`,
      `Shared: ${(j.sharedItems || []).map((i) => i.name || i).join(", ") || "nothing"}`,
      ...(j.stops || []).map((s, i) => `Stop ${i + 1}: ${s.name || "unnamed"} — ${s.resolved ? "resolved" : s.left ? "driven out of" : s.id === j.activeStopId ? "THE GROUP IS HERE" : "not played"} · Countdown ${s.countdownProgress || 0} of ${(s.countdown || []).length} · Blocker: ${flat(s.blocker)}`)] : ["not planned yet"]),
    `Kept: ${JSON.stringify(getMemory())}`, "",
    "## The story from the start, oldest first (s = session)",
    ...(journal.length ? journal.map(storyLine)
      : getSessionLog().length ? ["(This game keeps no journal, so only the current session is on record.)", ...[...getSessionLog()].reverse().map((e) => `[${when(e.ts)}] ${e.kind}: ${e.text}`)] : ["nothing yet"]), "",
    "## Every roll kept, oldest first",
    ...(getRollLog().length ? [...getRollLog()].reverse().map((r) => `[${when(r.ts)}] ${r.by || "Table"}: ${r.label || "Roll"} [${(r.dice || []).join(" ")}] ${r.outcome || ""}${r.parts ? ` from ${JSON.stringify(r.parts)}` : ""}`) : ["none"]), "",
    "## Screens opened and taps, oldest first (typed text is never recorded here)",
    ...(mine.length ? mine.map((e) => `[${when(e.ts)}] ${e.at} ${e.kind}: ${e.text}`) : [off]), "",
    "## Raw save of this game (can be loaded with Import JSON on a spare device)", JSON.stringify(rawSave(game.id)), ""
  ];
  return out.join("\n");
}

function rawSave(id) {
  const all = JSON.parse(exportJSON());
  return { ...all, campaigns: { [id]: all.campaigns[id] } };
}

async function deviceLines() {
  const line = [`Browser: ${navigator.userAgent}`,
    `Screen: ${innerWidth}×${innerHeight} at ${devicePixelRatio}x · ${matchMedia("(display-mode: standalone)").matches ? "installed app" : "browser tab"} · ${navigator.onLine ? "online" : "offline"}`];
  try { line.push(`Settings: ${localStorage.getItem("electricState.v1.settings") || "{}"}`); } catch { /* storage blocked */ }
  try { line.push(`Stored app versions: ${(await caches.keys()).join(", ") || "none"}`); } catch { /* no cache here */ }
  return line;
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* older phones: the long way round */ }
  const box = el("textarea", { style: "position:fixed;left:0;top:0;opacity:0", "aria-hidden": "true" });
  box.value = text;
  document.body.append(box); box.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { /* refused */ }
  box.remove();
  return ok;
}

function saveFile(text) {
  const d = new Date();
  const a = el("a", { href: URL.createObjectURL(new Blob([text], { type: "text/plain" })),
    download: `electric-state-report-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.txt` });
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/** Ask what is wrong (optional), then save or copy. A copy that fails keeps what was typed. */
export async function makeReport() {
  // Fetched first: copying only works straight after the tap, with nothing to wait for between.
  const device = await deviceLines();
  let typed = "";
  for (;;) {
    const box = el("textarea", { rows: 4, "aria-label": "What is the problem? (optional)", placeholder: "What did you expect, and what happened instead?" });
    box.value = typed;
    const how = await modal({
      title: "Make a problem report",
      body: el("div", {}, el("div", { class: "field" }, el("label", {}, "What is the problem? (optional)"), box),
        el("p", { class: "faint" }, `The report holds this whole game and everything you wrote in it${getTrace().entries.length ? ", plus the taps and errors you recorded" : ""}. Nothing is sent: you choose where it goes.`)),
      actions: [{ label: "Save as a file", value: "file", class: "btn-primary" }, { label: "Copy it all", value: "copy" }, { label: "Cancel", value: null }]
    });
    if (!how) return;
    typed = box.value;
    const text = buildReport(typed, device);
    if (how === "file") { saveFile(text); showToast("Report saved. Attach the file in your chat with Claude."); return; }
    if (await copyText(text)) { showToast("Report copied. Paste it in your chat with Claude."); return; }
    trace("error", "Copying the report was refused by the browser");
    showToast("This phone would not copy it. Save it as a file instead.", "danger");
  }
}
