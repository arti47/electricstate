// Scene/session lifecycle, rest and recovery, and the advancement debrief (Phase 4).
// The app owns the boundaries: each one fires a bundle, shows what it did, and can be undone once.
import { el, d6, uid, rollDice, countSixes, clamp } from "./core.js";
import { RECOVERY, BLISS, ADVANCEMENT, SHIFT_NAMES, SHIFTS_PER_DAY, TIME_UNITS, ATTRIBUTES,
         ARCHETYPES, TALENTS, TENSION, HAZARD_RULES } from "../data.js";
import { maxHealth, maxHope, tracksBliss, needsFood, healsByResting, harm, isSick, canRallyAlone } from "./derived.js";
import { listCharacters, saveCharacter, getJourney, saveJourney, logRoll, noteEvent, getSessionLog,
         clearSessionLog, snapshot, undoLast, canUndo, getRollLog } from "./store.js";
import { talent as findTalent } from "./rules.js";
import { activeStop, setActiveStop, hasTank, outOfFuel } from "./stops.js";
import { skyArc, portrait } from "./graphics.js";
import { icon } from "./icons.js";
import { subj } from "./pronouns.js";
import { showToast, modal, confirmModal, explain, actionBar, haptic, related } from "./ui.js";
import { renderVitals } from "./sheet.js";
import { describeTalent } from "./wizard.js";
import { journalMode, sessionSummary } from "./journal.js";
import { addJournal, nextSession, sessionNo, getJournal } from "./store.js";

/** What a boundary's 1 damage set in motion, as a clause for its report. */
const downNote = (outcome) => ({
  down: " Incapacitated — death rolls begin on the sheet.",
  restarted: " Hurt again while down — death rolls start over.",
  disconnected: " The drone's Hull is gone."
}[outcome] || "");

// Undo lives in the store now, so every destructive action shares one stack.
export { undoLast, canUndo } from "./store.js";

// ------------------------------------------------------------------- bundles
/**
 * Advance time. Returns a list of human-readable effects so the confirmation
 * summary reports exactly what changed.
 */
/**
 * Cold with no shelter or clothing: a Strength roll, a point of damage on a failure,
 * and no natural healing until they are warm again (p.89).
 */
function exposure(ch, name) {
  const notes = [];
  const dice = rollDice(Math.max(1, ch.attributes[HAZARD_RULES.cold.attr]));
  const ok = countSixes(dice) > 0;
  logRoll({ by: name, label: "Cold", dice, outcome: ok ? "endured" : "1 damage" });
  if (!ok) {
    notes.push(`${name} is freezing — 1 damage.${downNote(harm(ch, 1))}`);
  } else notes.push(`${name} keeps the cold out.`);
  ch.state.flags.cold = true;
  return notes;
}

export function advanceTime(unit, options = {}) {
  snapshot(`end of ${unit}`);
  const notes = [];
  const journey = getJourney() || {};

  // A Day is four Shifts: the Shift that rolls the clock past Night is the day's end too, so
  // healing clocks, hunger and Bliss decay run on it — not only on the Day button.
  const lastShift = SHIFT_NAMES[SHIFT_NAMES.length - 1];
  const dayEnds = unit === "day" || (unit === "shift" && (journey.shift || SHIFT_NAMES[0]) === lastShift);
  for (const raw of listCharacters()) {
    const ch = structuredClone(raw);
    const hMax = maxHealth(ch), pMax = maxHope(ch);
    const name = ch.name || "Unnamed";
    ch.state.flags = ch.state.flags || {};

    // Unaided rally after a Stretch: 1 Health, only while Incapacitated. A Shift or a day is
    // made of Stretches, so it rallies too. Not a drone's Hull: that needs repairing.
    let rallied = false;
    // …unless something blocks recovery, like disease or hunger (transcript :5449).
    const noRecovery = !canRallyAlone(ch);
    if (ch.state.health === 0 && !ch.state.dead && healsByResting(ch) && !noRecovery) {
      rallied = true;
      ch.state.health = 1;
      ch.state.death = null;
      notes.push(`${name} rallies alone — 1 Health.`);
    }
    if (unit === "stretch") {
      // Extreme cold bites every Stretch rather than every Shift.
      if (options.cold && options.extremeCold) notes.push(...exposure(ch, name));
    }

    if (unit === "shift") {
      ch.state.flags.hopeItemUsedThisShift = false;
      if (options.cold && !options.extremeCold) notes.push(...exposure(ch, name));
      if (!options.cold) ch.state.flags.cold = false;

      const blocked = isSick(ch) ||
        ch.state.flags.hungry || ch.state.flags.cold;
      if (!healsByResting(ch) && ch.state.health < hMax) {
        notes.push(`${name} is a drone — rest does nothing. It needs repairing.`);
      } else if (options.resting && !rallied && ch.state.health > 0 && ch.state.health < hMax && !blocked) {
        const rate = options.nurse ? RECOVERY.healthPerShiftWithNurse : RECOVERY.healthPerShift;
        ch.state.health = clamp(ch.state.health + rate, 0, hMax);
        notes.push(`${name} heals ${rate} Health.`);
      } else if (blocked && ch.state.health < hMax) {
        notes.push(`${name} cannot heal — disease, hunger or cold.`);
      }

      if (ch.state.hope === 0 && !ch.state.dead) {
        ch.state.hope = RECOVERY.breakdownSelfRallyHope;
        notes.push(`${name} recovers 1 Hope after the Breakdown.`);
      }

      ch.state.flags.shiftsAwake = (ch.state.flags.shiftsAwake || 0) + 1;
      if (options.slept) {
        ch.state.flags.shiftsAwake = 0;
        ch.state.flags.sleepDeprived = false;
      } else if (ch.state.flags.shiftsAwake >= HAZARD_RULES.sleep.shiftsBeforeDeprived && !ch.state.flags.sleepDeprived) {
        ch.state.flags.sleepDeprived = true;
        notes.push(`${name} is sleep deprived — no Hope recovery until a Shift is slept.`);
      }
    }

    if (dayEnds) {
      // Bliss fades by one, but each point may stick for good.
      if (tracksBliss(ch) && ch.state.bliss > (ch.state.permanentBliss || 0) && !options.neurocastToday) {
        const die = d6();
        if (BLISS.permanenceRoll.permanentOn.includes(die)) {
          ch.state.permanentBliss = (ch.state.permanentBliss || 0) + 1;
          notes.push(`${name} rolled a 1 — that point of Bliss is permanent now (${ch.state.permanentBliss} total).`);
        } else {
          ch.state.bliss = Math.max(ch.state.permanentBliss || 0, ch.state.bliss - BLISS.decayPerDayOffcast);
          notes.push(`${name} sheds a point of Bliss.`);
        }
        logRoll({ by: name, label: "Bliss decay", dice: [die], outcome: die === 1 ? "became permanent" : "faded" });
      }

      if (needsFood(ch) && !options.fed) {
        const dice = rollDice(ch.attributes.strength);
        const ok = countSixes(dice) > 0;
        logRoll({ by: name, label: "Hunger", dice, outcome: ok ? "endured" : "1 damage" });
        // Said either way: a Traveler who holds up is still hungry, and heals nothing until fed.
        notes.push(ok ? `${name} goes without food and holds up (Strength roll), but is hungry — no recovery until fed.`
          : `${name} goes hungry — 1 damage.${downNote(harm(ch, 1))}`);
        ch.state.flags.hungry = true;
      } else if (options.fed) {
        ch.state.flags.hungry = false;
      }

      // Injury healing clocks tick down; surgery-flagged injuries wait for surgery.
      for (const cond of ch.conditions || []) {
        if (cond.heal == null || cond.surgery) continue;
        cond.heal -= 1;
      }
      const healed = (ch.conditions || []).filter((c) => c.heal != null && c.heal <= 0);
      if (healed.length) {
        ch.conditions = ch.conditions.filter((c) => !healed.includes(c));
        notes.push(`${name} recovers from ${healed.map((h) => h.name).join(", ")}.`);
      }
    }

    saveCharacter(ch);
  }

  if (unit === "shift" && options.travelled && outOfFuel(journey)) {
    notes.push("The tank is empty, so nobody drove anywhere.");
  } else if (unit === "shift" && options.travelled && hasTank(journey)) {
    const burn = options.gallons ?? 5;
    const fuel = Math.max(0, (journey.fuel ?? 0) - burn);
    saveJourney({ ...journey, fuel });
    notes.push(`Fuel down to ${fuel} gallons.`);
    if (fuel === 0) notes.push("The tank is empty. Nobody drives on until it is filled.");
  }

  if (unit === "shift") {
    const j = getJourney();
    if (j) {
      const idx = SHIFT_NAMES.indexOf(j.shift || SHIFT_NAMES[0]);
      const next = (idx + 1) % SHIFT_NAMES.length;
      saveJourney({ ...j, shift: SHIFT_NAMES[next], day: (j.day || 1) + (next === 0 ? 1 : 0) });
      notes.push(`It is now ${SHIFT_NAMES[next]}.`);
    }
  }

  if (unit === "day") {
    const j = getJourney();
    if (j) saveJourney({ ...j, day: (j.day || 1) + 1 });
  }

  if (!notes.length) notes.push("Nothing changed.");
  // The debrief asks what the session was about; this is where the answer accumulates. A
  // boundary that changed nothing still passed: it says so rather than leaving a blank line.
  const told = notes.filter((n) => n !== "Nothing changed.").join(" ") || `A ${unit} passes.`;
  noteEvent(unit, told);
  // …and the journal says time went by, so the diary keeps the same clock as the Time screen.
  if (journalMode()) addJournal({ kind: "consequence", text: `A ${unit} passes. ${told === `A ${unit} passes.` ? "" : told}`.trim() });
  return notes;
}

// -------------------------------------------------------------- recovery: Hope
/** A Lone wolf works it out alone: their own Tension drops a step and they regain a Hope. */
export function reduceTensionAlone(aId, towardId) {
  const a = listCharacters().find((c) => c.id === aId);
  if (!a) return { ok: false, reason: "No such Traveler." };
  if (!(a.talents || []).includes("loneWolf") || !TENSION.loneWolfMayReduceAlone) {
    return { ok: false, reason: "Only a Lone wolf can settle it without the other person there." };
  }
  const mine = a.tension?.[towardId] ?? 0;
  if (mine < TENSION.reduce.minimumTensionToReduce) return { ok: false, reason: "No Tension there to work off." };

  snapshot();
  const next = structuredClone(a);
  const blocked = (next.conditions || []).some((c) => (c.effects || []).some((e) => e.rule === "noHopeFromTension"));
  next.tension = { ...(next.tension || {}), [towardId]: Math.max(0, mine - 1) };
  const notes = [`${next.name}: Tension ${mine} → ${mine - 1}.`];
  if (blocked) notes.push(`${next.name} is too withdrawn to gain Hope this way.`);
  else if (next.state.hope < maxHope(next)) { next.state.hope += TENSION.reduce.hopeGain; notes.push("+1 Hope."); }
  else notes.push("Already at full Hope.");
  saveCharacter(next);
  return { ok: true, notes };
}

/** Reduce Tension between two Travelers: both drop one step and each regains a Hope. */
export function reduceTension(aId, bId) {
  const a = listCharacters().find((c) => c.id === aId);
  const b = listCharacters().find((c) => c.id === bId);
  if (aId === bId) return { ok: false, reason: "Pick two different Travelers." };
  if (!a || !b) return { ok: false, reason: "Both Travelers must exist." };

  const aT = a.tension?.[bId] ?? 0, bT = b.tension?.[aId] ?? 0;
  if (aT < TENSION.reduce.minimumTensionToReduce && bT < TENSION.reduce.minimumTensionToReduce) {
    return { ok: false, reason: "Neither of you carries any Tension toward the other." };
  }
  snapshot();
  const notes = [];
  for (const [self, other, mine] of [[a, b, aT], [b, a, bT]]) {
    const next = structuredClone(self);
    const blocked = (next.conditions || []).some((c) => (c.effects || []).some((e) => e.rule === "noHopeFromTension"));
    next.tension = { ...(next.tension || {}), [other.id]: Math.max(0, mine - 1) };
    if (blocked) notes.push(`${next.name} is too withdrawn to gain Hope this way.`);
    else if (next.state.hope < maxHope(next)) {
      next.state.hope += TENSION.reduce.hopeGain;
      notes.push(`${next.name}: Tension ${mine} → ${Math.max(0, mine - 1)}, +1 Hope.`);
    } else notes.push(`${next.name}: Tension ${mine} → ${Math.max(0, mine - 1)}, already at full Hope.`);
    saveCharacter(next);
  }
  return { ok: true, notes };
}

/** Hope-restoring gear, capped at one point per Shift however many items you own. */
export function useHopeItem(ch, item) {
  const next = structuredClone(ch);
  next.state.flags = next.state.flags || {};
  if (next.state.flags.hopeItemUsedThisShift) return { ok: false, reason: "You have already drawn Hope from an item this Shift." };
  if (next.state.flags.hungry || next.state.flags.sleepDeprived) return { ok: false, reason: "Hunger and exhaustion block any Hope recovery." };
  const onlyFrom = (next.conditions || []).flatMap((c) => (c.effects || []).filter((e) => e.rule === "hopeOnlyFrom"));
  if (onlyFrom.length && !onlyFrom.some((e) => e.source === "alcohol" && item.alcohol)) {
    return { ok: false, reason: "Your trauma allows Hope from only one source." };
  }
  const pMax = maxHope(next);
  if (next.state.hope >= pMax) return { ok: false, reason: "Your Hope is already full." };

  next.state.hope = clamp(next.state.hope + 1, 0, pMax);
  next.state.flags.hopeItemUsedThisShift = true;
  if (item.healthCost) harm(next, item.healthCost);
  saveCharacter(next);
  return { ok: true, character: next };
}

/** The pairs with something to talk through: Tension on either side. */
export function tensePairs() {
  const living = listCharacters().filter((c) => !c.state?.dead);
  const pairs = [];
  living.forEach((a, i) => living.slice(i + 1).forEach((b) => {
    if ((a.tension?.[b.id] ?? 0) >= TENSION.reduce.minimumTensionToReduce
      || (b.tension?.[a.id] ?? 0) >= TENSION.reduce.minimumTensionToReduce) pairs.push([a, b]);
  }));
  return pairs;
}

const firstName = (c) => (c.name || "Unnamed").split(" ")[0];

/** Play's own way into the talk: the same rule as the Time screen, without leaving the story. */
export async function talkItThrough() {
  const pairs = tensePairs();
  if (!pairs.length) { showToast("Nobody has any Tension to talk through."); return false; }
  const picked = pairs.length === 1 ? 0 : await modal({
    title: "Talk it through",
    body: el("p", { class: "faint" }, "A quiet Stretch: both drop a step of Tension and get a Hope back. Who talks?"),
    actions: [...pairs.map(([a, b], i) => ({ label: `${firstName(a)} and ${firstName(b)}`, value: i })),
      { label: "Not now", value: null }]
  });
  if (picked == null) return false;
  const [a, b] = pairs[picked];
  const res = reduceTension(a.id, b.id);
  if (!res.ok) { showToast(res.reason, "danger"); return false; }
  const line = `${firstName(a)} and ${firstName(b)} talk it through. ${res.notes.join(" ")}`;
  // After the debrief this is not a new session: noting it would earn a second improvement roll.
  if (debriefDue()) noteEvent("scene", line);
  if (journalMode()) addJournal({ kind: "consequence", text: line });
  await modal({
    title: "Tension reduced",
    body: el("div", {}, ...res.notes.map((t) => el("p", {}, t)), el("p", { class: "faint" }, "What was said? Write a line of it if you like.")),
    actions: [{ label: "Good", value: true, class: "btn-primary" }]
  });
  return true;
}

/** Everyone who could still feel more toward somebody. */
export function risingTension() {
  const living = listCharacters().filter((c) => !c.state?.dead);
  return living.flatMap((from) => living.filter((to) => to.id !== from.id && (from.tension?.[to.id] ?? 0) < TENSION.max)
    .map((to) => ({ from, to, now: from.tension?.[to.id] ?? 0 })));
}

/** A card said a conversation raises Tension: choose whose, right there on the story. */
export async function raiseTension() {
  const options = risingTension();
  if (!options.length) { showToast("Tension is already as high as it goes."); return false; }
  const picked = await modal({
    title: "Raise the Tension",
    body: el("p", { class: "faint" }, "Tension is how much one Traveler gets under another's skin, 0 to 2. Who feels it more after that conversation?"),
    actions: [...options.map((o, i) => ({ label: `${firstName(o.from)} toward ${firstName(o.to)}: ${o.now} → ${o.now + 1}`, value: i })),
      { label: "Not now", value: null }]
  });
  if (picked == null) return false;
  const { from, to, now } = options[picked];
  snapshot();
  const next = structuredClone(from);
  next.tension = { ...(next.tension || {}), [to.id]: Math.min(TENSION.max, now + 1) };
  saveCharacter(next);
  const line = `${firstName(from)} toward ${firstName(to)}: Tension ${now} → ${now + 1}.`;
  // After the debrief this is not a new session: noting it would earn a second improvement roll.
  if (debriefDue()) noteEvent("scene", line);
  if (journalMode()) addJournal({ kind: "consequence", text: line });
  showToast(line);
  return true;
}

// ==================================================================== UI
/** Two portraits facing each other, following the two pickers. */
function talkPair(a, b, chars) {
  const pair = el("div", { class: "talk-pair", "aria-hidden": "true" });
  const draw = () => {
    const one = chars.find((c) => c.id === a.value), two = chars.find((c) => c.id === b.value);
    pair.replaceChildren(
      one ? portrait(one, { size: 72 }) : el("span"),
      el("span", { class: "talk-link" }, icon("chat", { size: 22 })),
      two ? portrait(two, { size: 72 }) : el("span"));
  };
  a.addEventListener("change", draw); b.addEventListener("change", draw);
  draw();
  return pair;
}

export function lifecycleScreen(param) {
  const host = el("div");
  const rerender = () => host.replaceChildren(build(rerender));
  host.append(build(rerender));
  // "End the session" from Play lands here as #/time/debrief: run the debrief at once
  // instead of leaving it folded under Bigger boundaries for someone to find.
  if (param === "epilogue") {
    history.replaceState(null, "", "#/time");
    requestAnimationFrame(() => epilogue(rerender));
  }
  if (param === "debrief") {
    history.replaceState(null, "", "#/time");
    // …and then back to Play, where the next session starts from the top.
    requestAnimationFrame(async () => {
      if (!(await debrief(rerender))) return;
      location.hash = "#/session";
    });
  }
  return host;
}

function build(rerender) {
  const j = getJourney() || {};
  const chars = listCharacters();
  const wrap = el("div", {}, el("h1", {}, "Time"));
  wrap.append(explain(`The app owns the clock. Tick what the group did, then end a Stretch, Shift or Day: healing, hunger, sleep, fuel and Bliss all happen at once, you see what changed, and you can undo it once. ${TIME_UNITS.map((u) => `${u.label}: ${u.duration}`).join(" · ")} · ${SHIFTS_PER_DAY} Shifts a day. Resting heals only if nobody is fighting or marching; a Nurse makes it 2 Health a Shift. Going without food means a Strength roll and no recovery. Out in the cold is a Strength roll each Shift (each Stretch if extreme) and no healing until warm. Bliss only fades on a day spent off-cast.`));

  // The clock, large: four Shifts round a dial, sun or moon at its heart.
  wrap.append(el("div", { class: "clock-face is-arc" },
    skyArc(SHIFT_NAMES, j.shift || SHIFT_NAMES[0], j.day || 1),
    el("div", {},
      el("strong", { class: "clock-shift" }, j.shift || SHIFT_NAMES[0]),
      el("div", { class: "faint" }, `Journey day ${j.day || 1}${j.vehicle ? ` · ${j.fuel ?? 0} gal` : ""}`))));

  // The Night Shift is the one people sleep through: pre-ticked, so pressing Shift all day
  // does not quietly sleep-deprive everyone. Untick it for a night spent driving.
  const opts = { resting: true, slept: (j.shift || SHIFT_NAMES[0]) === "Night", fed: true, travelled: false, nurse: false, neurocastToday: false };
  // Each thing that happened is a chip with its mark: tap to switch. Still a real checkbox.
  const OPTION_ICON = { resting: "bed", nurse: "med", slept: "moon", fed: "food", cold: "snow",
    extremeCold: "snow", travelled: "car", neurocastToday: "helmet" };
  const chip = (label, key) => el("label", { class: "chip-toggle" },
    el("input", { type: "checkbox", checked: opts[key], "aria-label": label, "data-bot": "time-option", "data-bot-key": key, onchange: (e) => { opts[key] = e.target.checked; } }),
    icon(OPTION_ICON[key] || "info", { size: 18 }), el("span", {}, label));

  wrap.append(el("p", { class: "chip-lead" }, "In that time, everyone:"));
  wrap.append(el("div", { class: "chip-set", role: "group", "aria-label": "What happened" },
    chip("Rested", "resting"), chip("Slept", "slept"), chip("Ate", "fed"), chip("Drove", "travelled")));
  wrap.append(el("details", { class: "chip-more" }, el("summary", {}, "Cold, a Nurse, the network…"),
    el("div", { class: "chip-set" },
      chip("Nurse's care", "nurse"), chip("Cold", "cold"), chip("Extreme cold", "extremeCold"), chip("Neurocast today", "neurocastToday"))));

  wrap.append(el("details", { class: "explain" }, el("summary", {}, "End a session or the trip"),
    el("p", { class: "faint" }, "End of session is the debrief where Travelers improve. A week is the interval mental trauma recovers on. Ending the Journey rolls each Traveler's epilogue and closes the campaign."),
    el("div", { class: "btn-row" },
      el("button", { class: "btn", onclick: () => debrief(rerender) }, "End session"),
      el("button", { class: "btn", onclick: () => weekPasses(rerender) }, "A week passes"),
      el("button", { class: "btn btn-danger", onclick: () => epilogue(rerender) }, "End the Journey"))));

  // Tension → Hope
  if (chars.length > 1) {
    const a = el("select", { "aria-label": "First Traveler", "data-bot": "talk-first" }, ...chars.map((c) => el("option", { value: c.id }, c.name)));
    const b = el("select", { "aria-label": "Second Traveler", "data-bot": "talk-second" }, ...chars.map((c, i) => el("option", { value: c.id, selected: i === 1 }, c.name)));
    wrap.append(el("div", { class: "card" }, el("h3", {}, "Talk it through"),
      el("p", { class: "faint" }, "A quiet Stretch: both drop a step of Tension and get a Hope back."),
      // The two people at the table, face to face, above the two pickers.
      talkPair(a, b, chars),
      related([["#/tension", "Tension", "link"]]),
      el("div", { class: "field" }, a), el("div", { class: "field" }, b),
      el("button", {
        class: "btn btn-block", "data-bot": "talk-go", onclick: async () => {
          const res = reduceTension(a.value, b.value);
          if (!res.ok) { showToast(res.reason, "danger"); return; }
          await summary("Tension reduced", res.notes, rerender);
        }
      }, "Reduce Tension"),
      // Lone wolf settles it without the other person in the room.
      chars.some((c) => (c.talents || []).includes("loneWolf"))
        ? el("button", {
            class: "btn btn-block", style: "margin-top:8px", onclick: async () => {
              const res = reduceTensionAlone(a.value, b.value);
              if (!res.ok) { showToast(res.reason, "danger"); return; }
              await summary("Worked out alone", res.notes, rerender);
            }
          }, "Lone wolf: settle it alone")
        : null));
  }

  if (canUndo()) {
    wrap.append(el("button", {
      class: "btn btn-block", style: "margin-top:12px",
      onclick: () => { undoLast(); showToast("Reverted."); rerender(); }
    }, "Undo the last boundary"));
  }

  // Seven option rows pushed these off the bottom of the screen; they are the point of it.
  // Each says how long it is: "Stretch" and "Shift" are the book's words, not anybody's.
  const span = (word, long) => [word, " ", el("small", { class: "choice-hint" }, long)];
  wrap.append(...actionBar({
    wide: crossedHere ? el("a", { class: "btn btn-primary", href: "#/session" }, "Back to Play") : null,
    children: [
      el("button", { class: "btn", "data-bot": "time-stretch", onclick: () => fire("stretch", opts, rerender) }, ...span("Stretch", "5–10 minutes")),
      el("button", { class: "btn" + (crossedHere ? "" : " btn-primary"), "data-bot": "time-shift", onclick: () => fire("shift", opts, rerender) }, ...span("Shift", "5–10 hours")),
      el("button", { class: "btn", "data-bot": "time-day", onclick: () => fire("day", opts, rerender) }, ...span("Day", "4 Shifts"))
    ]
  }));
  return wrap;
}

// Time is a detour from Play: once a boundary has been crossed on this visit, the way back is
// the lit button. Cleared on any navigation, so it only ever describes the screen in view.
let crossedHere = false;
if (typeof window !== "undefined") window.addEventListener("hashchange", () => { crossedHere = false; });

async function fire(unit, opts, rerender) {
  crossedHere = true;
  const notes = advanceTime(unit, opts);
  await summary(`End of ${unit}`, notes, rerender);
}

async function summary(title, notes, rerender) {
  const body = el("ul", { class: "list" }, ...notes.map((n) => el("li", {}, el("div", { style: "padding:8px 4px" }, n))));
  const undo = await modal({
    title, body,
    actions: [{ label: "Good", value: false, class: "btn-primary" }, { label: "Undo", value: true }]
  });
  if (undo && undoLast()) showToast("Reverted.");
  listCharacters().forEach(() => {});
  renderVitals(null);
  rerender();
}

/** Mental trauma allows one Wits or Empathy roll a week to shake it. */
async function weekPasses(rerender) {
  snapshot();
  const notes = [];
  for (const raw of listCharacters()) {
    const ch = structuredClone(raw);
    const traumas = (ch.conditions || []).filter((c) => c.kind === "trauma");
    if (!traumas.length) continue;
    for (const trauma of traumas) {
      const attr = ch.attributes.wits >= ch.attributes.empathy ? "wits" : "empathy";
      const dice = rollDice(ch.attributes[attr]);
      const ok = countSixes(dice) > 0;
      logRoll({ by: ch.name, label: `Recover from ${trauma.name}`, dice, outcome: ok ? "recovered" : "still there" });
      if (ok) {
        ch.conditions = ch.conditions.filter((c) => c.id !== trauma.id);
        notes.push(`${ch.name} shakes off ${trauma.name}.`);
      } else {
        notes.push(`${ch.name} is still living with ${trauma.name}.`);
      }
    }
    saveCharacter(ch);
  }
  if (!notes.length) notes.push("Nobody is carrying a mental trauma.");
  await summary("A week passes", notes, rerender);
}

/** End of the Journey: each player rolls three base dice, each one a life event. */
async function epilogue(rerender) {
  const chars = listCharacters();
  if (!chars.length) { showToast("No Travelers."); return; }
  const body = el("div", {},
    el("p", { class: "faint" }, `Three dice each. A high result is fortune, wealth or happiness; a low one is not. ${journalMode() ? "In your head, put" : "Put"} the three in any order, decide how much time passes between one and the next, and ${journalMode() ? "imagine how each one goes" : "tell the story round the table"}.`));
  for (const ch of chars) {
    const dice = rollDice(3);
    logRoll({ by: ch.name, label: "Epilogue", dice, outcome: dice.join(" ") });
    body.append(el("div", { class: "card" },
      el("div", { class: "card-row" }, el("strong", {}, ch.name || "Unnamed"), el("span", { class: "mono" }, dice.join(" "))),
      el("div", { class: "faint" }, dice.map((d) => (d >= 5 ? "good fortune" : d >= 3 ? "mixed" : "hard times")).join(" · "))));
  }
  await modal({ title: "The road ends", body, dismissible: false, actions: [{ label: "Finish the Journey", value: true, class: "btn-primary" }] });
  // Ending the Journey closes the campaign as a record. Nothing set this before, so the
  // home card, Play and Running a session never knew the road had ended.
  saveJourney({ ...(getJourney() || {}), ended: true, endedAt: Date.now() });
  noteEvent("journey", "The Journey ended.");
  rerender();
  // It used to drop back onto the clock with Shift lit, as if nothing had ended.
  const solo = journalMode();
  const last = el("textarea", { rows: 4, "aria-label": "How it ends, in your words", placeholder: "How does it end? (optional)" });
  const next = await modal({
    title: "The End",
    body: el("div", {}, el("p", {}, getJourney()?.destination ? `That was the road to ${getJourney().destination.split(" — ")[0]}.` : "That was the whole Journey."),
      solo ? el("p", { class: "faint" }, "Write a last line if you like. Both buttons keep it.") : null, solo ? last : null),
    actions: [solo ? { label: "Read your story", value: "book", class: "btn-primary" } : null,
      { label: "Done", value: "done", class: solo ? "" : "btn-primary" }].filter(Boolean)
  });
  if (solo && last.value.trim()) addJournal({ kind: "mine", text: last.value.trim() });
  location.hash = next === "book" ? "#/book" : "#/session";
}

// ------------------------------------------------------------------ debrief
const EVENT_LABEL = { scene: "Scene", stretch: "A Stretch", shift: "A Shift", day: "A day", journey: "The Journey" };

/**
 * Has anything happened since the last debrief? A session has to have happened to be
 * debriefed (an empty one would be a free advancement roll), and Play asks the same question
 * to know whether the group is still owed one before the Journey ends.
 */
export function debriefDue() {
  const n = sessionNo();
  const since = getJourney()?.lastDebriefAt || 0;
  return !!(getSessionLog().length
    || getRollLog().some((r) => (r.ts || 0) > since && r.label !== "Improvement")
    // Story only: the debrief's own aftermath (a raised attribute moving max Health, a talent
    // learned) writes consequence lines into the next session, and those are not play.
    || getJournal().some((e) => e.session === n && ["beat", "choice", "mine", "answer", "roll", "oracle"].includes(e.kind))
    // A Stop settled or driven out of since then, on any screen (the Solo tools write no log).
    || (getJourney()?.stops || []).some((s) => (s.endedAt || 0) > since)
    // A save from before stops were stamped: an ended Stop with no stamp still counts once.
    || (!since && (getJourney()?.stops || []).some((s) => (s.resolved || s.left) && !s.endedAt)));
}

async function debrief(rerender) {
  const chars = listCharacters();
  if (!chars.length) { showToast("No Travelers to debrief."); return; }
  // One debrief per session, per Traveler. Each Traveler is marked with the session number
  // the moment an advancement choice is made, so pressing End the session again — or the
  // page dying mid-debrief — never grants a second roll for the same session.
  const n = sessionNo();
  if (!debriefDue()) {
    await modal({
      title: "Nothing to debrief yet",
      body: el("p", {}, "Nothing has happened since the last debrief. Play the session first; the debrief is where what happened turns into change."),
      actions: [{ label: "Understood", value: true, class: "btn-primary" }]
    });
    return false;
  }
  const pending = chars.filter((c) => c.state?.debriefedSession !== n && !c.state?.dead);

  // "Say how this Traveler followed their Dream this session" is a memory test three weeks
  // after the fact. The app watched the whole thing; show it before asking — in the order it
  // happened, with your own lines from the journal among it.
  const record = [...getSessionLog()].reverse();
  const mine = journalMode() ? getJournal().filter((e) => e.session === n && (e.kind === "mine" || e.kind === "answer")) : [];
  if (pending.length && (record.length || mine.length)) {
    const body = el("div", {}, el("p", { class: "faint" }, "What happened since the last debrief, oldest first."));
    const rows = [
      ...record.map((e) => ({ ts: e.ts || 0, label: EVENT_LABEL[e.kind] || (e.kind ? e.kind[0].toUpperCase() + e.kind.slice(1) : "Event"), text: e.text })),
      ...mine.map((e) => ({ ts: e.ts || 0, label: "You wrote", text: e.text }))
    ].sort((a, b) => a.ts - b.ts);
    // All of it, not the last few: the arrival and the fight are what the debrief is about.
    const list = el("div", { class: "debrief-record" });
    body.append(list);
    for (const e of rows) {
      list.append(el("div", { style: "padding:4px 0;border-top:1px solid var(--line-soft)" },
        el("strong", {}, e.label), el("div", { class: "faint" }, e.text || "—")));
    }
    await modal({
      title: "This session", body,
      actions: [{ label: "Go on", value: true, class: "btn-primary" }]
    });
  }

  for (const ch of pending) {
    if (ch.state?.improvementLocked) {
      markDebriefed(ch.id, n);
      await modal({
        title: `${ch.name}`,
        body: el("p", { class: "faint" }, `This Traveler overcame the Flaw, so ${subj(ch)} cannot improve further — the debrief is still worth playing for the story and for Tension.`),
        actions: [{ label: "Next", value: true }]
      });
      continue;
    }
    // Closed without choosing: this Traveler is still owed a debrief, and the session stays open.
    if (!(await debriefOne(ch, n))) { rerender(); return false; }
  }

  // Close the session before saying so, so nothing hangs on the last dialog being answered.
  clearSessionLog();   // the record covers one session; the next one starts empty
  let summary = null;
  if (journalMode()) {
    const sum = sessionSummary(n);
    const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
    const text = `${count(sum.beats, "beat")} · ${count(sum.lines, "line")} of yours · ${count(sum.rolls, "roll")}, ${count(sum.sixes, "six", "sixes")}${sum.pushes ? ` · ${sum.pushes} pushed` : ""}`;
    addJournal({ kind: "session", text, summary: sum });
    summary = { sum, text };
  }
  nextSession();
  saveJourney({ ...(getJourney() || {}), lastDebriefAt: Date.now() });
  // A Stop resolved this session is behind the group now: the next session starts on the
  // road, not back at "That is the Stop" asking for another debrief.
  const done = activeStop();
  if (done?.resolved || done?.left) setActiveStop(null);
  const { resetDirector } = await import("./session.js");
  resetDirector();
  rerender();
  if (summary) {
    await modal({
      title: `Session ${n} complete`,
      body: el("div", { class: "session-card" },
        el("p", { class: "book-title" }, summary.sum.chapters.length ? summary.sum.chapters.join(" · ") : "On the road"),
        el("p", {}, summary.text),
        el("p", { class: "faint" }, "It is all in the book.")),
      actions: [{ label: "Good", value: true, class: "btn-primary" }]
    });
  }
  return true;
}

function markDebriefed(id, n) {
  const next = structuredClone(listCharacters().find((c) => c.id === id));
  next.state.debriefedSession = n;
  saveCharacter(next);
}

async function debriefOne(ch, n) {
  const attrSelect = el("select", { "aria-label": "Attribute" },
    ...ATTRIBUTES.map((a) => el("option", { value: a.id }, `${a.label} ${ch.attributes[a.id]}`)));

  const body = el("div", {},
    el("p", { class: "faint" }, `${journalMode() ? "Think of" : "Say"} how this Traveler followed the Dream or the Flaw this session. ${journalMode() ? "Then" : "If the table agrees,"} choose the attribute that best matches what ${subj(ch)} learned.`),
    el("p", { class: "faint" }, "One die is rolled. Higher than the attribute, and it goes up by 1. Otherwise you choose a new talent."),
    el("div", { class: "card" }, el("h3", {}, "Dream"), el("p", {}, ch.dream || "—"),
      el("h3", {}, "Flaw"), el("p", {}, ch.flaw || "—")),
    el("div", { class: "field" }, el("label", {}, "Attribute"), attrSelect));

  const choice = await modal({
    title: `What did ${ch.name || "this Traveler"} learn?`, body,
    actions: [
      { label: "Improvement roll", value: "roll", class: "btn-primary" },
      { label: "Beat the Flaw: 3 rolls now, none later", value: "flaw", class: "btn-danger" },
      { label: "Skip, nothing changes", value: "skip" }
    ]
  });
  if (!choice) return false;
  if (choice === "skip") { markDebriefed(ch.id, n); return true; }

  if (choice === "flaw") {
    const sure = await confirmModal("Overcome the Flaw?",
      "Three improvement rolls right now, the Flaw is removed — and this Traveler can never improve again. The book advises leaving a session or two of play after this.", "Do it");
    if (!sure) return debriefOne(ch, n);
    markDebriefed(ch.id, n);
    for (let i = 0; i < ADVANCEMENT.overcomeFlaw.immediateImprovementRolls; i++) {
      await improvementRoll(ch, attrSelect.value, i + 1);
    }
    const next = structuredClone(listCharacters().find((c) => c.id === ch.id));
    next.flaw = "";
    next.state.improvementLocked = true;
    saveCharacter(next);
    showToast(`${ch.name} is changed for good.`);
    return true;
  }
  markDebriefed(ch.id, n);
  await improvementRoll(ch, attrSelect.value);
  return true;
}

/** d6 against the attribute: higher raises it, equal or lower grants a talent. */
async function improvementRoll(ch, attrId, index) {
  const current = listCharacters().find((c) => c.id === ch.id);
  const value = current.attributes[attrId];
  const die = d6();
  logRoll({ by: current.name, label: "Improvement", dice: [die], outcome: die > value ? `${attrId} +1` : "new talent" });

  if (die > value) {
    const next = structuredClone(current);
    next.attributes[attrId] = Math.min(6, value + 1);
    const beforeH = maxHealth(current), beforeP = maxHope(current);
    const afterH = maxHealth(next), afterP = maxHope(next);
    if (afterH > beforeH) next.state.health += afterH - beforeH;
    if (afterP > beforeP) next.state.hope += afterP - beforeP;
    saveCharacter(next);
    haptic("success");
    await modal({
      title: index ? `Improvement ${index} of 3` : "Improvement",
      body: el("div", {},
        // The new value bursts in: the one moment of the debrief worth celebrating.
        el("div", { class: "levelup", "aria-hidden": "true" },
          el("span", { class: "levelup-from" }, String(value)), el("span", { class: "levelup-arrow" }, "→"),
          el("span", { class: "levelup-to" }, String(next.attributes[attrId]))),
        el("p", {}, `Rolled ${die} against ${value}. ${ATTRIBUTES.find((a) => a.id === attrId).label} rises to ${next.attributes[attrId]}.`)),
      actions: [{ label: "Good", value: true, class: "btn-primary" }]
    });
    return;
  }

  // Forty-six names in a select tells you nothing about what any of them do. The
  // archetype's own three come first, and the chosen one describes itself.
  const arch = ARCHETYPES.find((a) => a.id === current.archetype);
  const owned = new Set(current.talents || []);
  const suggested = (arch?.talents || []).filter((id) => !owned.has(id));
  const available = [
    ...suggested.map((id) => findTalent(id)),
    ...TALENTS.filter((t) => !owned.has(t.id) && !suggested.includes(t.id))
  ].filter(Boolean);

  const pick = el("select", { "aria-label": "New talent" },
    ...available.map((t) => el("option", { value: t.id },
      suggested.includes(t.id) ? `${t.name} — from your archetype` : t.name)));
  const detail = el("p", { class: "faint" }, describeTalent(available[0]));
  pick.addEventListener("change", () => {
    detail.textContent = describeTalent(available.find((t) => t.id === pick.value));
  });

  const body = el("div", {},
    el("p", {}, `Rolled ${die} against ${value} — no attribute gain, but experience turns into a talent. Justify it from something that happened in play.`),
    el("div", { class: "field" }, pick),
    detail);
  // The roll is already spent: this choice cannot be dismissed, or the talent would be lost.
  for (;;) {
    const confirmed = await modal({
      title: index ? `Improvement ${index} of 3` : "Improvement", body, dismissible: false,
      actions: [
        { label: "Take it", value: "take", class: "btn-primary" },
        { label: "Invent one", value: "invent" },
        { label: "Skip", value: false }
      ]
    });
    if (!confirmed) return;
    if (confirmed === "invent") {
      const invented = await inventTalent();
      if (!invented) continue;
      const next = structuredClone(listCharacters().find((c) => c.id === ch.id));
      next.customTalents = [...(next.customTalents || []), invented];
      next.talents = [...(next.talents || []), invented.id];
      saveCharacter(next);
      showToast(`${invented.name} learned.`);
      return;
    }
    break;
  }
  const next = structuredClone(listCharacters().find((c) => c.id === ch.id));
  next.talents = [...(next.talents || []), pick.value];
  saveCharacter(next);
  showToast(`${findTalent(pick.value)?.name} learned.`);
}

/** "You can choose any talent listed on page 56 or even create a new one" (p.65). */
async function inventTalent() {
  const name = el("input", { "aria-label": "Talent name", placeholder: "Wheelman" });
  const when = el("input", { "aria-label": "When it applies", placeholder: "keeping a vehicle on the road in bad weather" });
  const dice = el("input", { type: "checkbox", checked: true, "aria-label": "Gives two dice" });

  const ok = await modal({
    title: "Invent a talent",
    body: el("div", {},
      el("p", { class: "faint" }, "The book allows one of your own, so long as you can justify it from play. Most printed talents are worth two dice in a named situation."),
      el("div", { class: "field" }, el("label", {}, "Name"), name),
      el("div", { class: "field" }, el("label", {}, "When it applies"), when),
      el("label", { class: "card-row", style: "text-transform:none;letter-spacing:0;color:inherit" },
        el("span", {}, "Worth two dice", el("div", { class: "faint" }, "Leave it off for a talent that changes a rule instead.")),
        dice)),
    actions: [{ label: "Learn it", value: true, class: "btn-primary" }, { label: "Cancel", value: false }]
  });
  if (!ok || !name.value.trim()) return null;

  const text = when.value.trim();
  return {
    id: `custom-${uid()}`, name: name.value.trim(), invented: true,
    effect: dice.checked
      ? { kind: "dice", bonus: 2, when: text }
      : { kind: "rule", rule: "invented", when: text }
  };
}
