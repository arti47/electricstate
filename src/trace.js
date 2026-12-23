// The recorder behind the problem report (Settings → "Make a problem report").
//
// The save says what the game is; it cannot say how the player got there. This keeps a short
// running list of screens opened, things tapped, what the app said back, and errors, but only
// while the player has "Record my taps" switched on. Off, nothing at all is kept. It stays
// on this device, outside the backup, and goes nowhere unless the player shares a report.
// What is typed into a box is never recorded here, only that the box was opened.
import { STORAGE_KEY } from "./core.js";
import { Settings, set as setSetting } from "./settings.js";

const KEY = STORAGE_KEY + ".trace";
const CAP = 1000;
let gameId = () => null;
let cache = null;

function load() {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { cache = {}; }
  if (!Array.isArray(cache.entries)) cache = { entries: [], seen: null };
  return cache;
}

function save() {
  // The recorder must never be the reason the game cannot save: out of room, it gives way.
  try { localStorage.setItem(KEY, JSON.stringify(cache)); }
  catch { cache.entries = cache.entries.slice(-100); try { localStorage.removeItem(KEY); } catch { /* storage blocked */ } }
}

const squash = (text, max = 90) => {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
};
const here = () => (typeof location === "undefined" ? "" : location.hash || "#/");

export function trace(kind, text) {
  if (!Settings.recording()) return;
  const t = load();
  let game = null;
  try { game = gameId(); } catch { /* a broken save still gets its errors recorded */ }
  t.entries = [...t.entries, { ts: Date.now(), kind, at: here(), text: squash(text, kind === "error" ? 600 : 90), game }].slice(-CAP);
  save();
}

/** Turn recording on or off. Turning it off keeps what was recorded, for the report. */
export function setRecording(on) {
  if (!on) trace("recorder", "Recording switched off");
  setSetting("recording", on);
  if (on) trace("recorder", "Recording switched on");
  markRecording();
}
const markRecording = () => document.documentElement.toggleAttribute("data-recording", Settings.recording());

export const getTrace = () => load();
export function clearTrace() { cache = { entries: [], seen: null }; save(); }

const shown = (node) => !!node && !node.hidden && node.getClientRects().length > 0;
const nameOf = (node) => squash(node.getAttribute("aria-label") || node.innerText || node.title || node.placeholder || node.tagName.toLowerCase());

/** What is in front of the player: the words, and the buttons with the lit one marked. */
export function readScreen() {
  const parts = [document.getElementById("screen"), document.getElementById("tray")].filter(shown);
  return {
    text: parts.map((p) => p.innerText.replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n").trim()).join("\n--- dice tray ---\n").slice(0, 6000),
    buttons: parts.flatMap((p) => [...p.querySelectorAll("button, a.btn, a.knob, a.lamp")]).filter(shown).slice(0, 80)
      .map((b) => `${nameOf(b)}${b.classList.contains("btn-primary") ? " [LIT]" : ""}${b.disabled ? " [greyed out]" : ""}`)
  };
}

/** Start recording. `game` says which campaign is in play. Call before the router starts. */
export function startTrace(game) {
  gameId = game;
  markRecording();
  trace("open", "The app was opened");

  // Before the router redraws: the screen being left is still up, so the report can show the
  // screen the player came from and not Settings, where the button is.
  window.addEventListener("hashchange", (e) => {
    if (!e.oldURL || !Settings.recording()) return;   // a redraw, not a move; or not asked to
    const from = new URL(e.oldURL).hash || "#/";
    if (!from.startsWith("#/settings")) { load().seen = { ts: Date.now(), at: from, ...readScreen() }; }
    trace("screen", here());
  }, true);

  document.addEventListener("click", (e) => {
    if (!(e.target instanceof Element)) return;
    const box = e.target.closest("input, select, textarea");
    if (box) {
      const what = /checkbox|radio/.test(box.type) ? `${box.checked ? "switched on" : "switched off"}: ${squash(box.closest("label")?.innerText || nameOf(box))}` : `opened the box: ${nameOf(box)}`;
      trace("tap", what);
      return;
    }
    const hit = e.target.closest("button, a, summary, [role=button]");
    if (hit) { trace("tap", `${nameOf(hit)}${hit.classList.contains("btn-primary") ? " [LIT]" : ""}`); return; }
    if (e.target.closest("label")) return;       // its switch reports itself
    trace("tap", `(not a button) ${squash(e.target.innerText || e.target.tagName.toLowerCase(), 50)}`);
  }, true);

  window.addEventListener("error", (e) => {
    if (/ResizeObserver loop/.test(e.message || "")) return;   // browser chatter, nothing broke
    trace("error", `${e.message} ${e.error?.stack || `${e.filename}:${e.lineno}`}`);
  });
  window.addEventListener("unhandledrejection", (e) => trace("error", `${e.reason?.message || e.reason} ${e.reason?.stack || ""}`));
}
