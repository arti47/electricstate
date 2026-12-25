// One Stop record, shared by the GM screen and solo play.
// A Stop is the game's adventure: a Setting, a Blocker that holds the Travelers there,
// a Situation, a Countdown that escalates while they stay, Locations and Threats.
import { el, uid, randomInt, d66Pick, d6Pick } from "./core.js";
import { SETTING, BLOCKERS, NEEDS, CONFLICT_PARTIES, CONFLICT_SUBJECTS, LOCATIONS, ELECTRIC_STATE_ELEMENTS,
         NINETIES_NOSTALGIA, COUNTDOWN_ELEMENTS } from "../data-gm.js";
import { FUEL } from "../data.js";
import { getJourney, saveJourney } from "./store.js";
import { spoiler } from "./ui.js";
import { ringDial } from "./graphics.js";


export const COUNTDOWN_STEPS = 3;

/** The book's own Blocker for an empty tank (transcript :9225). */
export const OUT_OF_FUEL = "Out of fuel";
/** Vehicles that run on something other than gasoline never have an empty tank. */
const NO_TANK = ["horse", "wagon", "bicycle", "rowboat", "sailingBoat"];
export const hasTank = (j = getJourney()) => !!j?.vehicle && !NO_TANK.includes(j.vehicle.id);
export const outOfFuel = (j = getJourney()) => hasTank(j) && (j.fuel ?? 1) <= 0;
/** What solving an empty tank puts back: half a tank, as a Journey starts with. */
const FOUND_FUEL = Math.round(FUEL.tankGallons * FUEL.startingFraction);

/** The car has stopped: a Stop like any other, whose Blocker is the empty tank. */
export const makeDryStop = () => ({ ...makeStop(""), blocker: OUT_OF_FUEL, need: "Fuel", dry: true });

/** The canonical Stop shape. Both producers build this, so both can read each other's. */
export function makeStop(name = "") {
  const pool = [...COUNTDOWN_ELEMENTS];
  const countdown = Array.from({ length: COUNTDOWN_STEPS }, () =>
    pool.splice(randomInt(pool.length), 1)[0]);

  return {
    id: uid(),
    name: name || "",
    createdAt: Date.now(),
    setting: {
      terrain: d6Pick(SETTING.terrain),
      population: d6Pick(SETTING.population),
      communications: d6Pick(SETTING.communications),
      size: d6Pick(SETTING.size),
      prosperity: d6Pick(SETTING.prosperity),
      weather: d6Pick(SETTING.weather)
    },
    blocker: d66Pick(BLOCKERS),
    need: d6Pick(NEEDS),
    conflict: { a: d66Pick(CONFLICT_PARTIES), b: d66Pick(CONFLICT_PARTIES), over: d66Pick(CONFLICT_SUBJECTS) },
    locations: [d66Pick(LOCATIONS), d66Pick(LOCATIONS), d66Pick(LOCATIONS)],
    mood: [d66Pick(ELECTRIC_STATE_ELEMENTS), d66Pick(NINETIES_NOSTALGIA)],
    countdown,
    countdownProgress: 0,
    threat: null,
    resolved: false
  };
}

export const listStops = () => getJourney()?.stops || [];
export const activeStopId = () => getJourney()?.activeStopId || null;
export const activeStop = () => listStops().find((s) => s.id === activeStopId()) || null;

export function saveStop(stop, { makeActive = false } = {}) {
  const j = getJourney() || {};
  const stops = (j.stops || []).filter((s) => s.id !== stop.id);
  saveJourney({
    ...j,
    stops: [...stops, stop],
    activeStopId: makeActive || j.activeStopId === stop.id ? stop.id : j.activeStopId
  });
  return stop;
}

export function setActiveStop(id) {
  const j = getJourney() || {};
  saveJourney({ ...j, activeStopId: id });
}

export function removeStop(id) {
  const j = getJourney() || {};
  saveJourney({
    ...j,
    stops: (j.stops || []).filter((s) => s.id !== id),
    activeStopId: j.activeStopId === id ? null : j.activeStopId
  });
}

/** Advance the Countdown one step and return the step's text, or null when it is spent. */
export function advanceCountdown(id) {
  const stop = listStops().find((s) => s.id === id);
  if (!stop) return null;
  if (stop.countdownProgress >= stop.countdown.length) return null;
  const step = stop.countdown[stop.countdownProgress];
  saveStop({ ...stop, countdownProgress: stop.countdownProgress + 1 });
  return { step, index: stop.countdownProgress + 1, of: stop.countdown.length };
}

export function attachThreat(id, threat) {
  const stop = listStops().find((s) => s.id === id);
  if (!stop) return null;
  return saveStop({ ...stop, threat });
}

/**
 * Driving out with the Blocker still standing: the Stop is over for the group (it counts as
 * played, and is no longer the one you are at), but it stays unresolved in the record.
 */
export function leaveStop(id) {
  const stop = listStops().find((s) => s.id === id);
  if (!stop) return null;
  const left = saveStop({ ...stop, left: true, endedAt: Date.now() });
  const j = getJourney() || {};
  if (j.activeStopId === id) setActiveStop(null);
  return left;
}

export function resolveStop(id) {
  const stop = listStops().find((s) => s.id === id);
  if (!stop) return null;
  // Getting past an empty tank means there is fuel in it again, whichever screen says so.
  if (stop.dry && outOfFuel()) saveJourney({ ...getJourney(), fuel: FOUND_FUEL });
  return saveStop({ ...stop, resolved: true, endedAt: Date.now() });
}

/** Shared renderer, so a Stop looks the same whoever rolled it. */
export function stopCard(stop, { onCountdown, onResolve, compact = false, litCountdown = false } = {}) {
  if (!stop) return null;
  const row = (k, v) => el("div", { class: "def" },
    el("span", { class: "def-key" }, k), el("span", { class: "def-value" }, v));

  const card = el("div", { class: "card" },
    el("div", { class: "card-row" },
      el("h3", { style: "margin:0" }, stop.name || "The Stop"),
      stop.resolved ? el("span", { class: "faint" }, "resolved") : null));

  if (!compact) {
    card.append(
      row("Terrain", stop.setting.terrain), row("Population", stop.setting.population),
      row("Communications", stop.setting.communications), row("Size", stop.setting.size),
      row("Prosperity", stop.setting.prosperity), row("Weather", stop.setting.weather));
  }

  card.append(
    el("h3", {}, "Blocker"), el("p", {}, stop.blocker),
    el("p", { class: "faint" }, `What the Travelers need here: ${String(stop.need).toLowerCase()}`),
    el("h3", {}, "Conflict"),
    el("p", {}, `${stop.conflict.a} against ${stop.conflict.b}, over ${String(stop.conflict.over).toLowerCase()}`),
    el("h3", {}, "Locations"), el("p", {}, stop.locations.join(" · ")),
    el("h3", {}, "In the air"), el("p", { class: "faint" }, stop.mood.join(" · ")));

  if (stop.threat) {
    card.append(el("h3", {}, "Threat"),
      el("p", {}, stop.threat.sub ? `${stop.threat.type} — ${stop.threat.sub}` : stop.threat.type));
  }

  const done = stop.countdownProgress || 0;
  // The Countdown as a ring that fills in rust as it fires.
  card.append(el("div", { class: "dial-row", style: "margin-top:var(--s4)" },
    ringDial(done, stop.countdown.length, { tone: "danger", size: 52, label: "Countdown" }),
    el("h3", { style: "margin:0" }, `Countdown ${done}/${stop.countdown.length}`)));
  const list = el("ol", { class: "countdown-steps" });
  stop.countdown.forEach((step, i) => {
    list.append(el("li", { class: i < done ? "" : "faint", style: i < done ? "color:var(--danger)" : "" },
      i < done ? `${step} — fired` : spoiler(step)));
  });
  card.append(list);

  const actions = el("div", { class: "btn-row" });
  // The Countdown is pressure, not the next thing to press: lit, a newcomer fires all
  // three steps before a single scene is played. Once it is spent, ending the Stop is.
  const spent = done >= stop.countdown.length;
  if (onCountdown && !spent) {
    actions.append(el("button", { class: "btn" + (litCountdown ? " btn-primary" : ""), onclick: () => onCountdown(stop) }, "Fire the next step"));
  }
  if (onResolve && !stop.resolved) {
    actions.append(el("button", { class: "btn" + (spent ? " btn-primary" : ""), onclick: () => onResolve(stop) }, "Blocker resolved"));
  }
  if (actions.children.length) card.append(actions);

  return card;
}
