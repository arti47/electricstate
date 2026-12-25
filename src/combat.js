// Combat tracker and the generic progress-task tracker (Phase 4).
// One task component serves neurocasting difficulties, countdowns, healing clocks and diseases.
import { el, uid, rollDice, countSixes, d6, clamp, randomInt, onReset } from "./core.js";
import { RANGES, WEAPONS, INITIATIVE, ACTION_ECONOMY } from "../data.js";
import { weapon as findWeapon, rangePenalty } from "./rules.js";
import { THREATS, ANIMALS } from "../data-npcs.js";
import { listCharacters, getCharacter, saveCharacter, logRoll, getJourney, saveJourney } from "./store.js";
import { maxHealth, isDronePilot, harm } from "./derived.js";
import { activeStop } from "./stops.js";
import { showToast, modal, promptModal, confirmModal, explain, moreMenu, related } from "./ui.js";

import { rollGender, subj, poss } from "./pronouns.js";
import { portrait, windshieldFrame } from "./graphics.js";
import { sceneBand } from "./scene.js";
import { icon } from "./icons.js";

// ------------------------------------------------------------- progress tasks
/** A task is N successes against an optional opposing count. Used everywhere. */
export function makeTask({ name, requirement, kind = "generic", failuresAllowed = null }) {
  return { id: uid(), name, requirement, kind, progress: 0, failures: 0, failuresAllowed, done: false, log: [] };
}

export function advanceTask(task, { success, note = "" }) {
  const next = { ...task, log: [...task.log, { success, note, at: Date.now() }] };
  if (success) next.progress += 1;
  else next.failures += 1;
  next.done = next.progress >= next.requirement;
  next.failed = next.failuresAllowed != null && next.failures >= next.failuresAllowed;
  return next;
}

const tasks = () => getJourney()?.tasks || [];
const writeTasks = (list) => { const j = getJourney() || {}; saveJourney({ ...j, tasks: list }); };

// ------------------------------------------------------------------- combat
export const getCombat = () => getJourney()?.combat || null;
const combat = getCombat;
const writeCombat = (c) => { const j = getJourney() || {}; saveJourney({ ...j, combat: c }); };

export function startCombat(side = "travelers") {
  const combatants = listCharacters().map((c) => ({
    id: c.id, kind: "traveler", name: c.name || "Unnamed", side: "travelers",
    gender: c.gender, zone: 1, acted: false, realm: "real"
  }));
  writeCombat({ active: true, round: 1, startingSide: side, combatants });
  return combat();
}

export function endCombat() {
  // When the fight ended, so the story that sent you here knows it is over and moves on.
  // And how: won if nobody on the other side is left standing, lost otherwise.
  const j = getJourney() || {};
  const foes = (j.combat?.combatants || []).filter((x) => x.side !== "travelers");
  const fightWon = !foes.some((x) => (x.health ?? 1) > 0);
  saveJourney({ ...j, combat: null, fightEndedAt: Date.now(), fightWon });
}

/** This combatant has taken a turn this round. */
export function markActed(id) {
  const c = getCombat();
  if (!c?.combatants.some((x) => x.id === id && !x.acted)) return;
  writeCombat({ ...c, combatants: c.combatants.map((x) => (x.id === id ? { ...x, acted: true } : x)) });
}

export const findCombatant = (id) => (getCombat()?.combatants || []).find((c) => c.id === id) || null;

/** Anything with a stat block that can stand opposite the Travelers, animals included. */
export const bestiaryEntry = (id) => [...THREATS, ...ANIMALS].find((t) => t.id === id) || null;

/** Defence pool for a combatant: their own attribute if a Traveler, the block's if a Threat. */
export function defencePool(combatant, kind = "close") {
  if (!combatant) return 4;
  if (combatant.kind === "traveler") {
    const ch = getCharacter(combatant.id);
    return ch ? ch.attributes[kind === "close" ? "strength" : "agility"] : 4;
  }
  const threat = bestiaryEntry(combatant.threatId);
  if (!threat) return 4;
  return (kind === "close" ? threat.strength : threat.agility) ?? 4;
}

/** Damage a combatant wherever their health actually lives. */
export function damageCombatant(id, amount) {
  const c = getCombat();
  const combatant = findCombatant(id);
  if (!combatant) return null;

  if (combatant.kind === "traveler") {
    const ch = getCharacter(combatant.id);
    if (!ch) return null;
    const next = structuredClone(ch);
    const outcome = harm(next, amount);
    saveCharacter(next);
    return { name: combatant.name, health: next.state.health, kind: "traveler", outcome };
  }

  const health = Math.max(0, (combatant.health ?? 0) - amount);
  writeCombat({ ...c, combatants: c.combatants.map((x) => (x.id === id ? { ...x, health } : x)) });
  return { name: combatant.name, health, kind: "threat" };
}

/**
 * A reaction covers every attack until the defender's next turn, and costs that turn.
 * The same flag carries a stun: both mean "does not act next round".
 */
export function forfeitNextTurn(id, reason = "reacted") {
  const c = getCombat();
  if (!c) return null;
  const combatant = findCombatant(id);
  if (!combatant) return null;
  writeCombat({ ...c, combatants: c.combatants.map((x) => (x.id === id ? { ...x, forfeit: reason } : x)) });
  return combatant;
}

/** Advance a round: everyone acts again except whoever spent their turn reacting. */
export function nextRound(c = getCombat()) {
  if (!c) return null;
  const next = {
    ...c, round: c.round + 1,
    combatants: c.combatants.map((x) => x.forfeit
      ? { ...x, acted: true, forfeit: null, forfeited: x.forfeit }
      : { ...x, acted: false, forfeited: null })
  };
  writeCombat(next);
  return next;
}

/**
 * Side-based initiative (INITIATIVE): each side rolls a d6 plus the best Wits on that side,
 * re-rolling ties. Sides come from the fight in progress; a Threat's Wits from the bestiary.
 */
export function bestWitsBySide(c = getCombat()) {
  const fighters = c?.combatants || [];
  const travelerIds = fighters.filter((x) => x.kind === "traveler").map((x) => x.id);
  const travelers = travelerIds.length ? travelerIds.map(getCharacter).filter(Boolean) : listCharacters();
  const theirs = fighters.filter((x) => x.side === "enemies")
    .map((x) => bestiaryEntry(x.threatId)?.[INITIATIVE.tieBreaker.addAttribute]).filter((n) => n != null);
  return {
    mine: travelers.length ? Math.max(...travelers.map((ch) => ch.attributes[INITIATIVE.tieBreaker.addAttribute] || 0)) : 0,
    // Nobody added yet: assume an ordinary opponent.
    theirs: theirs.length ? Math.max(...theirs) : 3
  };
}

export function rollInitiative() {
  const wits = bestWitsBySide();
  let a, b;
  do { a = d6(); b = d6(); } while (INITIATIVE.tieBreaker.rerollTies && a + wits.mine === b + wits.theirs);
  const mine = a + wits.mine, theirs = b + wits.theirs;
  logRoll({ label: "Initiative", dice: [a, b], outcome: mine > theirs ? "Travelers act first" : "The other side acts first" });
  return { mine, theirs, side: mine > theirs ? "travelers" : "enemies" };
}

// ==================================================================== screen
// ------------------------------------------------------------------ zone map
/** Initials for a token, made longer only where two combatants would otherwise share them. */
function tokenLabel(x, all) {
  const words = (n) => String(n || "?").split(/\s+/).filter(Boolean);
  const short = (n) => words(n).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  const mine = short(x.name);
  if (all.filter((o) => short(o.name) === mine).length < 2) return mine;
  const w = words(x.name);
  return (w[0][0] + (w[w.length - 1] || "").slice(0, 2)).toUpperCase();
}
let picked = null;   // the token lifted off the map, waiting for a zone to land in
onReset(() => { picked = null; });

/**
 * The fight as a map: one column per zone, a token per combatant — amber for Travelers,
 * rust for the other side, teal for anything with a Hull. Tap a token, then a zone.
 */
function zoneMap(c, ordered, upNext, rerender) {
  const top = Math.max(3, ...c.combatants.map((x) => x.zone || 1)) + 1;
  if (picked && !c.combatants.some((x) => x.id === picked)) picked = null;
  const moving = picked ? c.combatants.find((x) => x.id === picked) : null;
  const map = el("div", { class: "zonemap" + (moving ? " is-moving" : ""), role: "group", "aria-label": "Zones" });
  for (let z = 1; z <= top; z++) {
    const here = ordered.filter((x) => (x.zone || 1) === z);
    const lane = moving && moving.zone !== z
      ? el("button", {
          class: "zone is-target", "aria-label": `Move ${moving.name} to zone ${z}`,
          onclick: () => {
            writeCombat({ ...c, combatants: c.combatants.map((x) => (x.id === moving.id ? { ...x, zone: z } : x)) });
            picked = null; rerender();
          }
        })
      : el("div", { class: "zone" });
    lane.append(el("span", { class: "zone-n" }, String(z)));
    for (const x of here) {
      const ch = x.kind === "traveler" ? getCharacter(x.id) : null;
      const machine = x.gender === "neuter" || isDronePilot(ch || {});
      const initials = tokenLabel(x, c.combatants);
      lane.append(el(moving && moving.zone !== z ? "span" : "button", {
        class: ["token", x.side === "travelers" ? "is-ally" : "is-foe", machine && "is-machine",
          x.acted && "is-spent", upNext?.id === x.id && "is-up", picked === x.id && "is-picked"].filter(Boolean).join(" "),
        title: x.name, "aria-label": `${x.name}, zone ${z}${picked === x.id ? " — choose a zone" : " — move"}`,
        onclick: (e) => { e.stopPropagation(); picked = picked === x.id ? null : x.id; rerender(); }
      }, ch ? portrait(ch, { size: 34, frame: false }) : initials));
    }
    map.append(lane);
  }
  // The fight seen through the windshield: the zones are the ground ahead, nearest at the
  // left, the crisis landscape behind them.
  return el("section", { class: "windshield fight-shield zonecard", "aria-label": "The fight" },
    sceneBand("crisis"), windshieldFrame(),
    el("div", { class: "fight-glass" }, map,
      moving ? el("p", { class: "fight-hint" }, `${moving.name}: tap a zone.`) : null));
}

/**
 * Turn order is the thing you are constantly re-deriving at the table: the side that acts
 * first, then whoever has not gone, then the spent. The tracker lists it; the combat strip
 * on every other screen names whoever is up.
 */
export function turnOrder(c = getCombat()) {
  if (!c) return { ordered: [], upNext: null, waiting: 0 };
  const rank = (x) => (x.side === c.startingSide ? 0 : 2) + (x.acted ? 1 : 0);
  const ordered = [...c.combatants].sort((a, b) => rank(a) - rank(b));
  // A Threat at 0 Health is out of the fight (Threats make no death rolls): never "up".
  const waiting = ordered.filter((x) => !x.acted && !(x.kind === "threat" && (x.health ?? 1) <= 0));
  return { ordered, upNext: waiting[0] || null, waiting: waiting.length };
}

export function combatScreen() {
  const host = el("div");
  const rerender = () => host.replaceChildren(build(rerender));
  host.append(build(rerender));
  return host;
}

function build(rerender) {
  const c = combat();
  const wrap = el("div", {}, el("h1", {}, "Combat"));
  wrap.append(explain(`Zones rather than a grid. The side that starts the fight acts first, everyone gets a move and an action (or two moves), and a reaction costs your next turn. Free, no action needed: ${ACTION_ECONOMY.freeActions.join(", ")}. Anyone wearing a neurocaster picks a realm each round and is inert in the other one.`));

  if (!c && !listCharacters().length) {
    wrap.append(el("div", { class: "empty card" },
      el("p", {}, "A fight needs somebody in it. Make a Traveler and this becomes the tracker: who is where, who has gone, and what health is left."),
      el("a", { class: "btn btn-primary", href: "#/create" }, "Create a Traveler")));
    wrap.append(tasksCard(rerender));
    return wrap;
  }

  if (!c) {
    wrap.append(el("div", { class: "card has-band" }, sceneBand("crisis"),
      el("p", { class: "faint" }, "The side that started the fight acts first. If nobody can say who that was, roll initiative: a die plus the best Wits on each side."),
      el("div", { class: "btn-row" },
        // The side that starts the fight acts first (transcript :4876): ask which, rather than guess.
        el("button", { class: "btn btn-primary", onclick: async () => {
          const side = await modal({
            title: "Who started it?",
            body: el("p", { class: "faint" }, "The side that starts the fight acts first. Not sure? Cancel and roll initiative."),
            actions: [{ label: "The Travelers", value: "travelers", class: "btn-primary" },
              { label: "The other side", value: "enemies" }, { label: "Cancel", value: null }]
          });
          if (!side) return;
          startCombat(side);
          rerender();
        } }, "Start combat"),
        el("button", {
          class: "btn", onclick: async () => {
            const r = rollInitiative();
            await modal({
              title: "Initiative",
              body: el("p", {}, `${r.mine} against ${r.theirs}. ${r.side === "travelers" ? "The Travelers act" : "The other side acts"} first.`),
              actions: [{ label: "Start combat", value: true, class: "btn-primary" }]
            });
            startCombat(r.side === "travelers" ? "travelers" : "enemies");
            rerender();
          }
        }, "Roll initiative"))));
    wrap.append(tasksCard(rerender));
    return wrap;
  }

  // Turn order is the thing you are constantly re-deriving at the table, so the list
  // states it: the side that acts first, then whoever has not gone, then the spent.
  const { ordered, upNext, waiting } = turnOrder(c);

  // Ending the fight is behind ⋯ — it discards every Threat's health, so it should not
  // sit as a red block between "Next round" and the person whose turn it is.
  const endFight = async () => {
    const down = c.combatants.filter((x) => x.kind === "threat" && (x.health ?? 1) <= 0).length;
    const ok = await confirmModal("End the fight?",
      `Zones, rounds and every Threat's remaining health are discarded.${down ? (down === 1 ? " One of the Threats is already down." : ` ${down} of the Threats are already down.`) : ""} Each Traveler keeps the Health on the sheet, and anyone Incapacitated still owes a serious injury roll.`,
      "End it");
    if (!ok) return;
    endCombat();
    // Back to the story if the app was running one; otherwise stay on the tracker.
    const beat = getJourney()?.director?.beat;
    if (beat && beat !== "idle") location.hash = "#/session";
    else rerender();
  };
  // A fight with nobody on the other side is the first thing a newcomer creates, and the
  // round loop spins forever on it. Say so, and make adding the other side the button.
  const foes = c.combatants.filter((x) => x.side !== "travelers");
  if (!foes.length) {
    // Nobody new to the game knows whom to pick from a list of ten: offer one that fits here.
    const fit = suggestThreat();
    wrap.append(el("div", { class: "card is-up" },
      el("strong", {}, "Who are you fighting?"),
      el("p", { class: "faint" }, `${activeStop() ? "Going by what is in the way here, perhaps" : "Perhaps"} this one: ${fit.name}. ${toughness(fit)}.`),
      el("button", { class: "btn btn-primary btn-block", onclick: () => { putIn(fit, 1); rerender(); } }, `Fight this one: ${fit.name}`),
      el("button", { class: "btn btn-block", style: "margin-top:8px", onclick: () => addThreat(rerender) }, "Add who you are fighting")));
  } else if (foes.every((x) => (x.health ?? 1) <= 0)) {
    wrap.append(el("div", { class: "card is-up" },
      el("strong", {}, "The other side is down"),
      el("p", { class: "faint" }, "Nobody is left standing against you. End the fight; anyone Incapacitated still owes a serious injury roll."),
      el("button", { class: "btn btn-primary btn-block", onclick: endFight }, "End the fight")));
  }
  wrap.append(zoneMap(c, ordered, upNext, rerender));
  wrap.append(el("div", { class: "card" },
    el("div", { class: "card-row" },
      el("strong", {}, `Round ${c.round}`),
      el("span", { style: "display:flex;align-items:center;gap:4px" },
        el("span", { class: "faint" }, !upNext || upNext.side === c.startingSide
          ? (c.startingSide === "travelers" ? "Travelers act first" : "The other side acts first")
          : (upNext.side === "travelers" ? "Now the Travelers" : "Now the other side")),
        moreMenu([{ label: "End combat", danger: true, run: endFight }], "Combat actions"))),
    el("div", { class: "card-row" },
      el("span", {}, upNext ? el("strong", {}, `${upNext.name} is up`) : el("strong", {}, "Everyone has gone")),
      el("span", { class: "faint" }, upNext ? `${waiting} still to act` : "End the round")),
    el("div", { class: "btn-grid" },
      el("button", {
        class: "btn" + (upNext ? "" : " btn-primary"), onclick: () => { nextRound(c); rerender(); }
      }, "Next round"),
      el("button", { class: "btn", onclick: () => addThreat(rerender) }, "Add threat"))));

  // Whoever is up comes first in the list — their turn is the thing to press — then everyone else.
  for (const combatant of ordered) wrap.append(combatantCard(combatant, c, rerender));
  wrap.append(tasksCard(rerender));
  return wrap;
}

function combatantCard(combatant, c, rerender) {
  const ch = combatant.kind === "traveler" ? getCharacter(combatant.id) : null;
  const update = (patch) => {
    writeCombat({ ...c, combatants: c.combatants.map((x) => (x.id === combatant.id ? { ...x, ...patch } : x)) });
    rerender();
  };

  const health = ch ? `${ch.state.health}/${maxHealth(ch)}` : `${combatant.health ?? "?"} hp`;
  // A face for a Traveler, a mark for anything else, so the list reads at a glance.
  const face = () => ch
    ? el("span", { class: "cbt-face" }, portrait(ch, { size: 30, frame: false }))
    : el("span", { class: "cbt-face is-threat" }, icon(ANIMALS.some((a) => a.id === combatant.threatId) ? "animal" : combatant.gender === "neuter" ? "bolt" : "person", { size: 18 }));

  // Ten combatants is five screens of identical cards. Whoever has taken their turn
  // collapses to a line — you only need the ones who have not gone yet.
  if (combatant.acted) {
    return el("div", { class: "card is-spent" },
      el("div", { class: "card-row" },
        el("span", { class: "cbt-name" }, face(), el("strong", {}, combatant.name),
          el("span", { class: "faint" }, ` · zone ${combatant.zone}`)),
        el("div", { class: "btn-row" },
          el("span", { class: "mono faint" }, health),
          el("button", { class: "btn", onclick: () => update({ acted: false }) }, "Undo"))));
  }

  // Whoever is up is the one card that matters this second: amber edge, primary button.
  const isUp = turnOrder(c).upNext?.id === combatant.id;
  const card = el("div", { class: "card" + (isUp ? " is-up" : "") + (combatant.side !== "travelers" ? " is-enemy" : "") },
    el("div", { class: "card-row" },
      el("span", { class: "cbt-name" }, face(), el("strong", {}, combatant.name)),
      el("span", { class: "mono faint" }, health)));

  if (combatant.forfeit) {
    card.append(el("p", { class: "faint" }, combatant.forfeit === "stunned"
      ? `Stunned — ${subj(combatant)} loses ${poss(combatant)} next turn.`
      : `Reacted — that costs ${poss(combatant)} next turn, but it answers every attack until then.`));
  }
  if (combatant.forfeited) {
    card.append(el("p", { class: "faint" }, combatant.forfeited === "stunned"
      ? "Sitting this round out: stunned."
      : `Sitting this round out: ${subj(combatant)} reacted last round.`));
  }

  card.append(el("div", { class: "card-row", style: "margin-top:6px" },
    el("span", { class: "faint" }, "Zone"),
    el("div", { class: "stepper" },
      el("button", {
        class: "stepper-btn", "aria-label": `${combatant.name} back a zone`,
        disabled: combatant.zone <= 1,
        onclick: () => update({ zone: Math.max(1, combatant.zone - 1) })
      }, "←"),
      el("span", { class: "stepper-value" }, combatant.zone),
      el("button", {
        class: "stepper-btn", "aria-label": `${combatant.name} forward a zone`,
        onclick: () => update({ zone: combatant.zone + 1 })
      }, "→"))));

  // Dual-realm: a character acts in one realm per round and is inert in the other.
  // Only someone with the helmet on can be in the network at all.
  if (ch?.neurocaster && ch.state?.wearingCaster) {
    card.append(el("div", { class: "card-row" },
      el("span", { class: "faint" }, "Acts in"),
      el("div", { class: "seg", role: "group", "aria-label": "Realm this round" },
        ...["real", "neuroscape"].map((realm) => el("button", {
          class: "seg-item" + (combatant.realm === realm ? " is-on" : ""),
          "aria-pressed": combatant.realm === realm ? "true" : "false",
          onclick: () => update({ realm })
        }, realm === "real" ? "World" : "Network")))));
    if (combatant.realm === "neuroscape") {
      card.append(el("p", { class: "faint" },
        `Inert out here until ${poss(combatant)} next turn — ${subj(combatant)} cannot answer an attack in the real world.`),
        related([["#/neuro", "Neuroscape", "helmet"]]));
    }
  }

  // Whoever is up gets the thing they would actually do as the lit button: a Traveler
  // attacks the nearest Threat still standing, a Threat rolls its attack on a Traveler.
  // "Turn spent" stays beside it for every other kind of turn.
  const standing = c.combatants.filter((x) => x.side !== "travelers" && (x.health ?? 1) > 0)
    .sort((a, b) => Math.abs(a.zone - combatant.zone) - Math.abs(b.zone - combatant.zone));
  const turnAct = !isUp ? null
    : ch && standing.length
      ? el("button", { class: "btn btn-primary", onclick: async () => {
          const [{ attackWith }, { openTray }] = await Promise.all([import("./roller.js"), import("./router.js")]);
          attackWith(ch.id, standing[0].id);
          openTray();
        } }, `Attack ${standing[0].name}`)
      : !ch && (combatant.health ?? 1) > 0
        ? el("button", { class: "btn btn-primary", onclick: () => enemyAttack(combatant, c, rerender) }, "Roll its attack")
        : null;
  card.append(el("div", { class: "btn-grid", style: "margin-top:8px" },
    turnAct,
    // With nobody standing on the other side, "Add who you are fighting" or "End the fight" is
    // the lit button: lighting Turn spent as well sent the round loop spinning with no one to fight.
    el("button", { class: "btn" + (isUp && !turnAct && c.combatants.some((x) => x.side !== "travelers" && (x.health ?? 1) > 0) ? " btn-primary" : ""), onclick: () => update({ acted: true }) }, "End this turn"),
    // Attacking someone is done from the other side's card — never on your own.
    combatant.side !== "travelers" ? el("button", {
      class: "btn", onclick: async () => {
        // The tray rolls over the fight, so the tracker stays where it was.
        const [{ setTarget }, { openTray }] = await Promise.all([import("./roller.js"), import("./router.js")]);
        setTarget(combatant.id);
        openTray();
      }
    }, "Attack this") : null,
    ch ? el("a", { class: "btn", href: `#/sheet/${ch.id}` }, "Sheet") : null,
    // "Law Enforcement 1, 2, 3" gets real names at the table within thirty seconds.
    !ch ? el("button", {
      class: "btn", onclick: async () => {
        const v = await promptModal("Name this one", { label: "Name", value: combatant.name });
        if (v == null || v === "") return;
        update({ name: v });
      }
    }, "Rename") : null,
    !ch ? el("button", {
      class: "btn", onclick: async () => {
        const v = await promptModal("Damage the threat", { label: "Points of damage", value: "1" });
        if (v == null) return;
        const dmg = Number(v) || 0;
        const health = Math.max(0, (combatant.health ?? 0) - dmg);
        update({ health });
        if (health === 0) showToast(`${combatant.name} is Incapacitated. Threats make no death rolls — you decide.`);
      }
    }, "Damage") : null));
  return card;
}

/**
 * A Threat's turn, rolled for whoever runs the other side, by the combat rules
 * (docs/rules/03-combat-hazards.md): Engaged is close combat on Strength, anything further
 * is ranged on Agility; the weapon adds its gear dice and its range penalty; one 6 hits
 * and each extra 6 adds a point to the weapon's Damage. The target then chooses: take the
 * hit, or react — fight back up close, dodge at range — as an opposed roll that costs the
 * target's next turn. The attacker must beat the target's 6s; a target who fights back and
 * wins deals its own base Damage plus extras. NPCs never push.
 */
async function enemyAttack(combatant, c, rerender) {
  const t = bestiaryEntry(combatant.threatId) || {};
  const travelers = c.combatants.filter((x) => x.kind === "traveler" && getCharacter(x.id));
  if (!travelers.length) return;
  const nearest = [...travelers].sort((a, b) => Math.abs(a.zone - combatant.zone) - Math.abs(b.zone - combatant.zone))[0];

  // The Threat's own weapon where its gear names one; an animal's bite is its printed Damage.
  const gearText = (t.gear || []).join(" ").toLowerCase();
  const named = WEAPONS.filter((w) => !w.unarmed && gearText.includes(w.name.toLowerCase()));
  const target = el("select", { "aria-label": "Target" }, ...travelers.map((x) => el("option", { value: x.id, selected: x.id === nearest.id }, x.name)));
  const weapon = el("select", { "aria-label": "Weapon" },
    ...(t.damage != null ? [el("option", { value: "__natural" }, `Teeth and claws (Damage ${t.damage})`)] : []),
    ...WEAPONS.map((w) => el("option", { value: w.id, selected: named[0]?.id === w.id }, w.name)));
  const bandFor = (x) => { const d = Math.abs(x.zone - combatant.zone); return d === 0 ? "engaged" : d === 1 ? "medium" : d <= 4 ? "long" : "extreme"; };
  // The zones already say how far it is: range follows the target, it is not a question.
  const rangeLabel = (id) => RANGES.find((r) => r.id === id)?.label || id;
  const range = { value: bandFor(nearest) };
  const rangeText = el("p", { class: "faint" }, `Range: ${rangeLabel(range.value)}, from the zones.`);
  target.addEventListener("change", () => {
    range.value = bandFor(c.combatants.find((x) => x.id === target.value));
    rangeText.textContent = `Range: ${rangeLabel(range.value)}, from the zones.`;
  });

  const go = await modal({
    title: `${combatant.name} attacks`,
    body: el("div", {},
      el("div", { class: "field" }, el("label", {}, "Who at"), target),
      el("div", { class: "field" }, el("label", {}, "With"), weapon),
      rangeText,
      el("p", { class: "faint" }, "Engaged is close combat on Strength; further is ranged on Agility. The weapon adds its gear dice. One 6 hits; each extra 6 adds a point of damage. Threats never push.")),
    actions: [{ label: "Roll", value: true, class: "btn-primary" }, { label: "Cancel", value: false }]
  });
  if (!go) return;

  const natural = weapon.value === "__natural";
  const w = natural ? { bonus: 0, damage: t.damage, min: "engaged", max: "engaged" } : findWeapon(weapon.value);
  let penalty = rangePenalty(w, range.value);
  // Out of reach: a turn is a move and an action (transcript :4885), so the Threat closes a
  // zone toward its target first, then attacks if that brings it within reach. A Threat
  // used to stop dead here with "Out of range", and the fight could not go on.
  if (penalty === null) {
    const tgt = c.combatants.find((x) => x.id === target.value);
    const step = Math.sign((tgt?.zone ?? combatant.zone) - combatant.zone);
    if (!step) { showToast(`Out of range for ${natural ? "that" : w.name}.`, "danger"); return; }
    const moved = { ...combatant, zone: combatant.zone + step };
    c = { ...c, combatants: c.combatants.map((x) => (x.id === combatant.id ? moved : x)) };
    combatant = moved;
    range.value = bandFor(tgt);
    penalty = rangePenalty(w, range.value);
    if (penalty === null) {
      writeCombat({ ...c, combatants: c.combatants.map((x) => (x.id === combatant.id ? { ...x, acted: true } : x)) });
      showToast(`${combatant.name} closes in — zone ${combatant.zone}. Still out of reach this turn.`);
      rerender();
      return;
    }
    showToast(`${combatant.name} closes in to zone ${combatant.zone}.`);
  }
  const close = range.value === "engaged";
  const attr = (close ? t.strength : t.agility) ?? 3;
  const dice = rollDice(Math.max(1, attr + (w.bonus || 0) + penalty));
  const hits = countSixes(dice);
  const victim = getCharacter(target.value);
  const victimFighter = c.combatants.find((x) => x.id === victim.id);
  writeCombat({ ...c, combatants: c.combatants.map((x) => (x.id === combatant.id ? { ...x, acted: true } : x)) });

  if (!hits) {
    logRoll({ label: `${combatant.name} attacks`, dice, outcome: "Misses" });
    showToast(`${combatant.name} misses.`);
    rerender();
    return;
  }

  // The target's choice. Someone down, or already reacting this round, just takes it.
  let defence = 0, defDice = null;
  const canReact = (victim.state?.health ?? 1) > 0 && !(victimFighter?.realm === "neuroscape" && victim.state?.wearingCaster);
  const reactLabel = close ? "Fight back" : "Dodge";
  // Already reacting this round: the reaction covers every attack until that next turn, so
  // it applies again at once, with no further turn spent and nothing to ask.
  const covered = canReact && victimFighter?.forfeit === "reacted";
  const choice = covered ? "react" : canReact ? await modal({
    title: `${hits} ${hits === 1 ? "hit" : "hits"} on ${victim.name}`,
    body: el("div", {},
      el("p", { class: "mono faint" }, dice.join(" ")),
      el("p", {}, `${victim.name} can take the hit, or ${close ? "fight back with Strength" : "dodge with Agility"} — an opposed roll. Reacting costs ${poss(victim)} next turn but covers every attack until then.`)),
    // The attack is rolled: the answer cannot be dismissed, or the hit would vanish.
    dismissible: false,
    actions: [{ label: "Take the hit", value: "take", class: "btn-primary" }, { label: reactLabel, value: "react" }]
  }) : "take";

  if (choice === "react") {
    defDice = rollDice(Math.max(1, defencePool(victimFighter, close ? "close" : "ranged")));
    defence = countSixes(defDice);
    if (!covered) forfeitNextTurn(victim.id, "reacted");
  }
  const net = hits - defence;
  logRoll({ label: `${combatant.name} attacks`, dice, outcome: net > 0 ? `Hits ${victim.name}` : `${victim.name} ${close ? "fights it off" : "dodges"}` });

  if (net <= 0) {
    // Fight back won by the target: the attacker takes the target's base Damage + extras.
    let note = "";
    if (close && choice === "react" && defence > hits) {
      const { baseDamage } = await import("./roller.js");
      const dmg = baseDamage(victim) + (defence - hits - 1);
      const after = damageCombatant(combatant.id, dmg);
      note = ` ${victim.name} hits back for ${dmg}${after ? ` — ${after.health} left` : ""}.`;
    }
    await modal({
      title: close ? "Fought off" : "Dodged",
      body: el("div", {}, el("p", { class: "mono faint" }, `${dice.join(" ")} against ${defDice?.join(" ") || "—"}`),
        el("p", {}, `${combatant.name} rolled no more 6s than ${victim.name}, so the attack fails.${note}`)),
      actions: [{ label: "Good", value: true, class: "btn-primary" }]
    });
    rerender();
    return;
  }
  // Fighting back and losing used to go straight to a damage box: say how it went first.
  const dealt = (w.damage ?? 1) + net - 1;
  if (choice === "react") {
    await modal({
      title: close ? `${victim.name} loses the fight back` : `${victim.name} is not quick enough`,
      body: el("div", {}, el("p", { class: "mono faint" }, `${dice.join(" ")} against ${defDice.join(" ")}`),
        el("p", {}, `${combatant.name} rolled ${hits === 1 ? "one 6" : `${hits} 6s`}, ${victim.name} ${defence ? (defence === 1 ? "only one" : `only ${defence}`) : "none"}: ${dealt} damage.`)),
      actions: [{ label: "Good", value: true, class: "btn-primary" }]
    });
  }
  const { takeHit } = await import("./roller.js");
  await takeHit(victim, dealt, rerender);
  rerender();
}

async function addThreat(rerender) {
  const select = el("select", { "aria-label": "Threat" },
    ...THREATS.filter((t) => !t.unstatted).map((t) => el("option", { value: t.id }, `${t.name} — ${toughness(t).toLowerCase()}`)),
    el("optgroup", { label: "Animals" }, ...ANIMALS.map((a) => el("option", { value: a.id }, `${a.name} — ${toughness(a).toLowerCase()}`))));
  const count = el("input", { type: "number", value: "1", min: "1", "aria-label": "How many" });
  const body = el("div", {},
    el("div", { class: "field" }, el("label", {}, "Threat"), select),
    el("div", { class: "field" }, el("label", {}, "How many"), count));
  const go = await modal({ title: "Add a threat", body, actions: [{ label: "Add", value: true, class: "btn-primary" }, { label: "Cancel", value: false }] });
  if (!go) return;

  putIn(bestiaryEntry(select.value), Math.max(1, Number(count.value) || 1));
  rerender();
}

/** Put this many of one Threat on the other side. */
function putIn(t, many) {
  const c = combat();
  // A robot is an "it"; anything with a person inside gets a rolled pronoun, so the app
  // can say what happens to that one rather than to "them".
  const additions = Array.from({ length: many }, (_, i) => ({
    id: uid(), kind: "threat", name: many > 1 ? `${t.name} ${i + 1}` : t.name,
    side: "enemies", zone: 2, acted: false,
    gender: t.isDrone || t.hull != null ? "neuter" : rollGender(randomInt),
    health: t.health ?? t.hull ?? 4, threatId: t.id
  }));
  writeCombat({ ...c, combatants: [...c.combatants, ...additions] });
}

/** How hard it would be, in words, from the bestiary's own numbers. The app's reading, not a rule. */
export function toughness(t) {
  const body = t.health ?? t.hull ?? 4, armor = t.armor || 0, best = Math.max(t.strength || 0, t.agility || 0);
  if (body >= 10 || (armor && best >= 7)) return "Very hard: run if you can";
  if (armor || body >= 8 || best >= 5) return "Hard";
  return best <= 3 ? "Easy" : "An even fight";
}

/** Someone from the bestiary who fits this Stop: its Blocker first, then its two quarrelling sides. */
function suggestThreat() {
  const stop = activeStop();
  const FITS = [[/dog|animal|wolf|bear/i, "guardDog"], [/cult/i, "cultist"], [/drone growth/i, "droneGrowth"], [/robot|drone|machine/i, "robot"],
    [/police|sheriff|officer|roadblock|detective|warrant/i, "lawEnforcement"], [/soldier|military|army|convergence|agent/i, "secretAgent"],
    [/gang|biker|mob|scaveng|robber|riot|troublemaker|addict/i, "gangMember"], [/politic|landowner|strongman|leader/i, "localStrongman"], [/investor|business|owner/i, "businessLeader"]];
  for (const text of stop ? [stop.blocker, stop.conflict?.a, stop.conflict?.b] : []) {
    const hit = FITS.find(([re]) => re.test(String(text || "")));
    // Never steer a newcomer into the one fight nobody wins.
    if (hit && !/^Very/.test(toughness(bestiaryEntry(hit[1])))) return bestiaryEntry(hit[1]);
  }
  return bestiaryEntry("gangMember");
}

// -------------------------------------------------------------- tasks card
function tasksCard(rerender) {
  const list = tasks();
  const card = el("div", { class: "card" }, el("h3", {}, "Progress tasks"),
    el("p", { class: "faint" }, "Countdowns, neurocasting difficulties, healing clocks, diseases — anything resolved over several rolls."));

  for (const task of list) {
    const bar = el("div", { class: "card-row" },
      el("span", {}, task.name),
      el("span", { class: "mono" }, `${task.progress}/${task.requirement}${task.failuresAllowed ? ` · ${task.failures}/${task.failuresAllowed} failed` : ""}`));
    const controls = el("div", { class: "btn-row" },
      el("button", {
        class: "btn", onclick: () => { writeTasks(list.map((t) => (t.id === task.id ? advanceTask(t, { success: true }) : t))); rerender(); }
      }, "Success"),
      el("button", {
        class: "btn", onclick: () => { writeTasks(list.map((t) => (t.id === task.id ? advanceTask(t, { success: false }) : t))); rerender(); }
      }, "Setback"),
      el("button", { class: "btn btn-danger", onclick: () => { writeTasks(list.filter((t) => t.id !== task.id)); rerender(); } }, "Drop"));
    card.append(el("div", { style: "padding:8px 0;border-top:1px solid var(--line-soft)" }, bar, controls,
      task.done ? el("p", { style: "color:var(--ok)" }, "Complete.") : null,
      task.failed ? el("p", { style: "color:var(--danger)" }, "Failed.") : null));
  }

  card.append(el("button", {
    class: "btn btn-block", style: "margin-top:8px",
    onclick: async () => {
      const name = await promptModal("New task", { label: "What is being attempted?" });
      if (!name) return;
      const req = await promptModal("How many successes?", { label: "Requirement", value: "3" });
      const requirement = Math.max(1, Number(req) || 3);
      writeTasks([...tasks(), makeTask({ name, requirement })]);
      rerender();
    }
  }, "New task"));
  return card;
}
