// Local persistence + JSON export/import. Cloud sync arrives in Phase 5 behind the same API.
import { STORAGE_KEY, uid } from "./core.js";
import { normalize } from "./derived.js";
import { repairLinks } from "./integrity.js";

const SCHEMA_VERSION = 2;
let db = null;

/** One campaign: its Travelers, its Journey, its rolls and its session record. */
function blankCampaign(name = "First Journey") {
  return { id: uid(), name, createdAt: Date.now(), characters: {}, journey: null, rollLog: [], sessionLog: [] };
}

function blank() {
  const first = blankCampaign();
  return { schema: SCHEMA_VERSION, activeCampaignId: first.id, campaigns: { [first.id]: first } };
}

function load() {
  if (db) return db;
  try {
    db = JSON.parse(localStorage.getItem(STORAGE_KEY)) || blank();
  } catch { db = blank(); }
  db = migrate(db);
  for (const c of Object.values(db.campaigns || {})) repairLinks(c);
  return db;
}

/** Never crash on old data: back-fill anything a newer schema expects. */
function migrate(data) {
  let d = { ...data };

  // Schema 1 kept one game per device at the top level. Fold it into a campaign so a
  // second game no longer means wiping the first.
  if (!d.campaigns) {
    const only = blankCampaign();
    only.characters = d.characters || {};
    only.journey = d.journey || null;
    only.rollLog = Array.isArray(d.rollLog) ? d.rollLog : [];
    d = { schema: SCHEMA_VERSION, activeCampaignId: only.id, campaigns: { [only.id]: only } };
  }

  d.schema = SCHEMA_VERSION;
  for (const [cid, raw] of Object.entries(d.campaigns)) {
    const c = { ...blankCampaign(), ...raw, id: cid };
    for (const [id, ch] of Object.entries(c.characters || {})) c.characters[id] = normalize({ id, ...ch });
    if (!Array.isArray(c.rollLog)) c.rollLog = [];
    if (!Array.isArray(c.sessionLog)) c.sessionLog = [];
    c.journey = migrateJourney(c.journey);
    d.campaigns[cid] = c;
  }
  if (!d.campaigns[d.activeCampaignId]) d.activeCampaignId = Object.keys(d.campaigns)[0];
  return d;
}

/** Everything below operates on the campaign in play. */
function current() {
  const d = load();
  return d.campaigns[d.activeCampaignId];
}

export const listCampaigns = () => Object.values(load().campaigns)
  .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
export const activeCampaign = () => current();
export const activeCampaignId = () => load().activeCampaignId;

export function createCampaign(name) {
  load();
  const c = blankCampaign(name || "New Journey");
  db.campaigns[c.id] = c;
  db.activeCampaignId = c.id;
  persist();
  return c;
}

export function switchCampaign(id) {
  load();
  if (!db.campaigns[id]) return null;
  db.activeCampaignId = id;
  persist();
  return db.campaigns[id];
}

export function renameCampaign(id, name) {
  load();
  if (!db.campaigns[id]) return null;
  db.campaigns[id] = { ...db.campaigns[id], name: name || db.campaigns[id].name };
  persist();
  return db.campaigns[id];
}

/** Deleting the last campaign leaves a fresh empty one rather than nothing at all. */
export function deleteCampaign(id) {
  load();
  snapshot(`delete ${db.campaigns[id]?.name || "campaign"}`);
  delete db.campaigns[id];
  if (!Object.keys(db.campaigns).length) {
    const fresh = blankCampaign();
    db.campaigns[fresh.id] = fresh;
    db.activeCampaignId = fresh.id;
  } else if (id === db.activeCampaignId) {
    db.activeCampaignId = Object.keys(db.campaigns)[0];
  }
  persist();
}

/**
 * Stops were once two different shapes: a GM record with a name and a countdown, and a
 * flat solo object with the setting spread across the top level. Both become one record.
 */
function migrateJourney(journey) {
  if (!journey) return journey;
  const j = { ...journey };
  const asRecord = (stop, name = "") => {
    if (!stop) return null;
    if (stop.setting && Array.isArray(stop.countdown)) {
      return { countdownProgress: 0, threat: null, resolved: false, name, ...stop };
    }
    // legacy solo shape: setting fields at the top level, no countdown
    const { terrain, population, communications, size, prosperity, weather, ...rest } = stop;
    return {
      id: rest.id || `stop-${Date.now()}`, name, createdAt: Date.now(),
      setting: { terrain, population, communications, size, prosperity, weather },
      blocker: rest.blocker || "", need: rest.need || "",
      conflict: rest.conflict || { a: "", b: "", over: "" },
      locations: rest.locations || [], mood: rest.mood || [],
      countdown: rest.countdown || [], countdownProgress: 0,
      threat: rest.threat || null, resolved: false
    };
  };

  j.stops = (j.stops || []).map((stop) => asRecord(stop, stop.name || ""));

  const legacySolo = j.solo?.stop;
  if (legacySolo) {
    const record = asRecord(legacySolo, "Solo Stop");
    if (record) {
      j.stops = [...j.stops, record];
      if (!j.activeStopId) j.activeStopId = record.id;
    }
    j.solo = { ...j.solo, stop: null, threat: null };
  }
  return j;
}

function persist() {
  // Every write passes through here, so every write leaves the game's links whole: a
  // deleted Traveler leaves no Tension, fight or solo lead behind, a rename reaches the
  // fight, a removed Stop is no longer active. See src/integrity.js.
  for (const c of Object.values(db.campaigns || {})) repairLinks(c);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  window.dispatchEvent(new CustomEvent("storechange"));
}

export const listCharacters = () => Object.values(current().characters);
export const getCharacter = (id) => current().characters[id] || null;

const saveListeners = [];
/** Called after every character save — the journal writes consequences as they happen. */
export const onCharacterSaved = (fn) => { saveListeners.push(fn); };

export function saveCharacter(ch) {
  const c = current();
  const id = ch.id || uid();
  c.characters[id] = normalize({ ...ch, id, updatedAt: Date.now() });
  persist();
  for (const fn of saveListeners) { try { fn(c.characters[id]); } catch { /* a listener never breaks a save */ } }
  return c.characters[id];
}

export function deleteCharacter(id) {
  const c = current();
  snapshot(`delete ${c.characters[id]?.name || "Traveler"}`);
  delete c.characters[id];
  persist();
}

export const getJourney = () => current().journey;
export function saveJourney(j) { current().journey = j; persist(); return j; }

// ------------------------------------------------------------------ undo
// One snapshot, taken before anything destructive. Lifecycle boundaries used to be the
// only reversible actions in the app, which made ending a fight riskier than ending a day.
let undoState = null;

export function snapshot(label = "") {
  undoState = { data: JSON.stringify(load()), label };
}
export const canUndo = () => !!undoState;
export const undoLabel = () => undoState?.label || "";
export function undoLast() {
  if (!undoState) return false;
  db = migrate(JSON.parse(undoState.data));
  undoState = null;
  persist();
  return true;
}

// ------------------------------------------------------------ session record
/**
 * What happened, in order. The roll log answers "what did I roll"; the debrief asks what
 * the session was about, and nothing could answer that.
 */
const SESSION_LOG_CAP = 200;
export function noteEvent(kind, text) {
  const c = current();
  c.sessionLog = [{ id: uid(), ts: Date.now(), kind, text }, ...(c.sessionLog || [])].slice(0, SESSION_LOG_CAP);
  persist();
}
export const getSessionLog = () => current().sessionLog || [];
export function clearSessionLog() { current().sessionLog = []; persist(); }

// ------------------------------------------------------------------ roll log
const ROLL_LOG_CAP = 1000;   // a whole Journey of rolls: the problem report tells the game from the start
export function logRoll(entry) {
  const c = current();
  const record = { id: uid(), ts: Date.now(), ...entry };
  // Callers pass a display name; resolve it to an id once, at write time, so the
  // log can still be filtered by Traveler after a rename or a duplicate name.
  if (record.by && !record.byId) {
    const match = Object.values(c.characters).find((x) => x.name === record.by);
    if (match) record.byId = match.id;
  }
  c.rollLog.unshift(record);
  if (c.rollLog.length > ROLL_LOG_CAP) c.rollLog.length = ROLL_LOG_CAP;
  persist();
  for (const fn of rollListeners) { try { fn(record); } catch { /* a listener never breaks a roll */ } }
}

/** Group key for one entry: a Traveler id, a bare name, or the table itself. */
export const rollLogKey = (entry) =>
  entry.byId || (entry.by ? `name:${entry.by}` : "table");

export function filterRollLog(key) {
  const log = getRollLog();
  return !key || key === "all" ? log : log.filter((r) => rollLogKey(r) === key);
}
export const getRollLog = () => current().rollLog;

// Rolls also reach the journal: anything that listens is told after the roll is saved.
const rollListeners = [];
export const onRoll = (fn) => { rollListeners.push(fn); };

// ------------------------------------------------------------------- journal
// The Journey as it was played: what the game said, what you chose, wrote and rolled.
// Kept on the campaign beside the roll log, not on the Journey, so a screen holding a copy
// of the Journey while it rolls can never write an older Journey back over a new line.
const JOURNAL_CAP = 3000;
export const getJournal = () => current().journal || [];
export const sessionNo = () => current().sessionNo || 1;
export function addJournal(entry) {
  const c = current();
  const e = { id: uid(), ts: Date.now(), session: c.sessionNo || 1, stopId: c.journey?.activeStopId || null, ...entry };
  c.journal = [...(c.journal || []), e].slice(-JOURNAL_CAP);
  persist();
  return e;
}
export function updateJournal(id, patch) {
  const c = current();
  c.journal = (c.journal || []).map((e) => (e.id === id ? { ...e, ...patch } : e));
  persist();
}
export function removeJournal(id) {
  const c = current();
  c.journal = (c.journal || []).filter((e) => e.id !== id);
  persist();
}
/** The debrief closes a session: the next lines belong to the next one. */
export function nextSession() { const c = current(); c.sessionNo = (c.sessionNo || 1) + 1; persist(); }

/** People, places and threads you chose to keep from what you wrote. */
export const getMemory = () => ({ people: [], places: [], threads: [], ...(current().memory || {}) });
export function keepMemory(kind, name) {
  const c = current(), m = getMemory();
  const list = m[kind] || [];
  const clean = String(name || "").trim();
  if (!clean || list.some((x) => x.name.toLowerCase() === clean.toLowerCase())) return null;
  const item = { id: uid(), name: clean, ts: Date.now(), seen: 0 };
  c.memory = { ...m, [kind]: [...list, item] };
  persist();
  return item;
}
export function forgetMemory(kind, id) {
  const c = current(), m = getMemory();
  c.memory = { ...m, [kind]: (m[kind] || []).filter((x) => x.id !== id) };
  persist();
}
export function touchMemory(kind, id) {
  const c = current(), m = getMemory();
  c.memory = { ...m, [kind]: (m[kind] || []).map((x) => (x.id === id ? { ...x, seen: (x.seen || 0) + 1 } : x)) };
  persist();
}

/** Firsts already celebrated, so each one is celebrated once. */
export const getMilestones = () => current().milestones || {};
export function markMilestone(key) {
  const c = current();
  if ((c.milestones || {})[key]) return false;
  c.milestones = { ...(c.milestones || {}), [key]: Date.now() };
  persist();
  return true;
}

/** What Play last showed of each gauge, so a change made anywhere is told once. */
export const getSeen = () => current().seen || {};
export function setSeen(seen) { current().seen = seen; persist(); }
export function clearRollLog() { snapshot("clear the roll log"); current().rollLog = []; persist(); }

// ------------------------------------------------------------ export/import
export function exportJSON() {
  return JSON.stringify({ ...load(), exportedAt: new Date().toISOString() }, null, 2);
}
export function importJSON(text) {
  const parsed = JSON.parse(text);
  const looksRight = parsed && typeof parsed === "object" && ("characters" in parsed || "campaigns" in parsed);
  if (!looksRight) throw new Error("That file does not look like an Electric State backup.");
  db = migrate(parsed);
  persist();
  return Object.keys(current().characters).length;
}

/**
 * Run the migration over what is stored and report what it changed. Migrations run
 * silently at load, so when one is wrong the player sees odd numbers and no explanation.
 */
export function checkData() {
  const before = localStorage.getItem(STORAGE_KEY) || "";
  db = null;
  const after = JSON.stringify(load());
  const campaigns = Object.values(db.campaigns);
  persist();
  return {
    repaired: before !== after,
    campaigns: campaigns.length,
    characters: campaigns.reduce((n, c) => n + Object.keys(c.characters).length, 0),
    rolls: campaigns.reduce((n, c) => n + c.rollLog.length, 0)
  };
}
/** Wiping everything is the most destructive thing here, so it is the first thing undo covers. */
export function resetAll() { snapshot("erase everything"); db = blank(); persist(); }
