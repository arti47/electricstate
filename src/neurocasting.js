// Neurocasting — this game's "powers" subsystem (Phase 4).
// Difficulty is a number of successful rolls, each costing a Stretch and each failure a Bliss.
import { el, rollDice, countSixes, clamp, onReset } from "./core.js";
import { INFO_DIFFICULTY, HACK_DIFFICULTY, NEUROCASTERS, BLISS, WIRED_BONUS, DRONES, NEURO_TASKS } from "../data.js";
import { maxHope, maxHealth, tracksBliss, pushLegality } from "./derived.js";
import { getCharacter, saveCharacter, listCharacters, logRoll } from "./store.js";
import { talent as findTalent } from "./rules.js";
import { showToast, modal, explain, actionBar, related, onlyIf } from "./ui.js";
import { renderVitals } from "./sheet.js";
import { resolvePush } from "./roller.js";
import { PUSH } from "../data.js";
import { helmetGraphic, ringDial, windshieldFrame } from "./graphics.js";
import { sceneBand } from "./scene.js";
import { icon } from "./icons.js";
import { sound } from "./sound.js";


// Attribute, gear and talent come from NEURO_TASKS; this adds the label and difficulty table.
const fromRules = (id, extra) => ({ id, ...NEURO_TASKS[id], ...extra });
const TASK_KINDS = [
  fromRules("findInformation", { label: "Find information", table: INFO_DIFFICULTY }),
  fromRules("hackSystem", { label: "Hack a system", table: HACK_DIFFICULTY }),
  fromRules("avatarSocial", { label: "Persuade an avatar", table: null }),
  fromRules("avatarCombat", { label: "Fight an avatar", table: null }),
  // The rule gives no gear or talent here; an avatar is graphics, so the app uses those.
  fromRules("avatarManipulation", { label: "Rewrite what an avatar believes", table: null, gear: "graphics", talent: "gamer" }),
  { id: "droneControl", label: "Pilot a drone", table: null, gear: "network", attr: "wits", talent: "droneOperator", drone: true }
];

export const casterState = (ch) => {
  const model = NEUROCASTERS.find((n) => n.id === ch.neurocaster);
  if (!model) return null;
  return ch.state.caster || { processor: model.processor, network: model.network, graphics: model.graphics };
};

export const isBusted = (ch) => {
  const s = casterState(ch);
  return s ? ["processor", "network", "graphics"].some((k) => s[k] <= 0) : false;
};

export const isLost = (ch) => tracksBliss(ch) && (ch.state.bliss || 0) >= ch.state.hope;

/** One roll toward a Difficulty-N task. A failure before pushing costs a point of Bliss. */
export function neuroRoll(ch, kind, { wired = false, extraModifier = 0 } = {}) {
  const spec = TASK_KINDS.find((k) => k.id === kind);
  const caster = casterState(ch);
  const gearDice = caster ? caster[spec.gear] : 0;
  const talentDice = (ch.talents || []).includes(spec.talent) ? findTalent(spec.talent).effect.bonus : 0;
  const baseDice = Math.max(1, ch.attributes[spec.attr] + talentDice + extraModifier + (wired ? WIRED_BONUS : 0));

  const base = rollDice(baseDice);
  const gear = rollDice(gearDice);
  const sixes = countSixes(base) + countSixes(gear);
  return { base, gear, sixes, success: sixes > 0, spec, gearDice, baseDice };
}

export function applyNeuroResult(ch, result) {
  const next = structuredClone(ch);
  if (!result.success && tracksBliss(next)) {
    next.state.bliss = (next.state.bliss || 0) + BLISS.perFailedRoll;
  }
  saveCharacter(next);
  return next;
}

// ==================================================================== screen
export function neuroScreen() {
  const host = el("div");
  const rerender = () => host.replaceChildren(build(rerender));
  host.append(build(rerender));
  return host;
}

let session = null;

function build(rerender) {
  const chars = listCharacters();
  const wrap = el("div", {}, el("h1", {}, "Neuroscape"));
  wrap.append(explain("Jacking in. A task's Difficulty is how many successful rolls it needs, one per Stretch, with gear dice from whichever neurocaster rating suits the job. Every failed roll adds a point of Bliss before you even consider pushing — which is how the network takes people. With the helmet on, real-world actions needing mobility or vision lose dice and you act in one realm per round; take it off on the sheet. A terminal plugged in adds dice to everything."));
  wrap.append(onlyIf("Only when somebody plugs into the network."));
  if (!chars.length) {
    wrap.append(el("div", { class: "empty card" },
      el("p", {}, "Nobody to jack in. Make a Traveler, fit a neurocaster, and come back."),
      el("a", { class: "btn btn-primary", href: "#/create" }, "Create a Traveler")));
    return wrap;
  }

  session = session || { charId: chars[0].id, kind: "findInformation", difficulty: 1, wired: false, progress: 0, rolls: [] };
  const ch = getCharacter(session.charId) || chars[0];
  session.charId = ch.id;

  // Who is jacking in is the vitals bar's switcher — one control for it, not two.
  renderVitals(ch, { onSwitch: (id) => { session = { ...session, charId: id, progress: 0, rolls: [] }; rerender(); } });

  const caster = casterState(ch);
  if (!caster) {
    wrap.append(el("div", { class: "card" }, el("p", {}, "No neurocaster. Without one there is no way in.")));
    return wrap;
  }
  if (isBusted(ch)) {
    wrap.append(el("div", { class: "card", style: "border-left:3px solid var(--danger)" },
      el("strong", {}, "Neurocaster Busted"),
      el("p", { class: "faint" }, "Repair it before connecting. Being cut off mid-session drops Hope to zero and inflicts a trauma."),
      related([[`#/sheet/${ch.id}`, ch.name || "Unnamed", "traveler"]])));
    return wrap;
  }

  // Being in here means the helmet is on, which the real world charges you for.
  if (!ch.state.wearingCaster) {
    const worn = structuredClone(ch);
    worn.state.wearingCaster = true;
    saveCharacter(worn);
  }

  const model = NEUROCASTERS.find((n) => n.id === ch.neurocaster);
  // With the helmet on the windshield goes over to the network: a teal grid laid over the
  // road, the helmet's three ratings lit on the glass.
  const rating = (label, v, max) => el("span", { class: "neuro-rating" }, el("b", {}, String(v)), el("small", {}, `${label} / ${max}`));
  wrap.append(el("section", { class: "windshield neuro-shield is-neuro", "aria-label": "The neuroscape" },
    sceneBand("road"), windshieldFrame(),
    el("div", { class: "neuro-glass" },
      helmetGraphic({ ...caster, max: model }, { worn: true, near: (ch.state.bliss ?? 0) === (ch.state.hope ?? 0) - 1, lost: isLost(ch) }),
      el("div", {},
        el("strong", { class: "neuro-model" }, model.name),
        el("div", { class: "neuro-ratings" },
          rating("Processor", caster.processor, model.processor),
          rating("Network", caster.network, model.network),
          rating("Graphics", caster.graphics, model.graphics))),
      isLost(ch) ? el("p", { class: "neuro-lost" }, "Bliss has caught Hope. You cannot leave on your own.") : null)));
  wrap.append(el("div", { class: "chip-set is-left" },
    el("label", { class: "chip-toggle", title: `Plugged into a terminal: +${WIRED_BONUS} dice to everything` },
      el("input", { type: "checkbox", "aria-label": "Plugged into a terminal", checked: session.wired, onchange: (e) => { session.wired = e.target.checked; } }),
      icon("bolt", { size: 16 }), el("span", {}, `Plugged in +${WIRED_BONUS}`))),
    related([[`#/sheet/${ch.id}`, ch.name || "Unnamed", "traveler"]]));

  // task setup
  const kindSelect = el("select", { "aria-label": "Task",
    onchange: (e) => { session.kind = e.target.value; session.progress = 0; session.rolls = []; rerender(); } },
    ...TASK_KINDS.map((k) => el("option", { value: k.id, selected: session.kind === k.id }, k.label)));
  const spec = TASK_KINDS.find((k) => k.id === session.kind);

  const card = el("div", { class: "card" }, el("h3", {}, "Task"), el("div", { class: "field" }, kindSelect));
  if (spec.table) {
    card.append(el("div", { class: "field" }, el("label", {}, "Difficulty"),
      el("select", { onchange: (e) => { session.difficulty = +e.target.value; session.progress = 0; session.rolls = []; rerender(); } },
        ...spec.table.map((row) => el("option", { value: row.difficulty, selected: session.difficulty === row.difficulty },
          `${row.what} — ${row.difficulty}`)))));
    if (session.kind === "hackSystem") {
      card.append(el("p", { class: "faint" }, "Add 1 to take control rather than merely disable it, and another to hold it for a Shift."));
    }
  } else if (spec.id === "avatarManipulation") {
    card.append(el("div", { class: "field" }, el("label", {}, "Scope of the change"),
      el("select", { onchange: (e) => { session.difficulty = +e.target.value; session.progress = 0; session.rolls = []; rerender(); } },
        ...[2, 3, 4].map((n) => el("option", { value: n, selected: session.difficulty === n }, `${n} successful rolls`)))));
    card.append(el("p", { class: "faint" }, "One roll per Shift. Convinces an avatar that its core beliefs are wrong — non-human entities do this to people too."));
    if (session.difficulty < 2) session.difficulty = 2;
  } else if (spec.id === "droneControl") {
    const drone = el("select", { "aria-label": "Drone",
      onchange: (e) => { session.droneId = e.target.value; rerender(); } },
      ...DRONES.map((d) => el("option", { value: d.id, selected: session.droneId === d.id }, d.name)));
    card.append(el("div", { class: "field" }, el("label", {}, "Drone"), drone));
    const d = DRONES.find((x) => x.id === (session.droneId || DRONES[0].id));
    card.append(el("p", { class: "faint" },
      `Strength ${d.strength} · Agility ${d.agility} · Hull ${d.hull} · Armor ${d.armor} · damage ${d.damage} (${d.min}–${d.max}).`),
      el("p", { class: "faint" },
        "The drone's Strength and Agility replace yours; your Wits and Empathy stay your own; every roll gains Network as gear dice. Every failed roll still adds Bliss, which is how pilots stop being able to unplug."));
    session.difficulty = 1;
  } else {
    card.append(el("p", { class: "faint" }, session.kind === "avatarCombat"
      ? `Close combat at Engaged range, but rolled on Wits with Graphics as gear dice.`
      : `Empathy with Graphics as gear dice. An opponent resists with Wits and that opponent's own Network.`));
    session.difficulty = 1;
  }
  // Helpers on the same neuroscape lend a die each and can do nothing else that Stretch.
  card.append(el("div", { class: "card-row", style: "padding:6px 0" },
    el("span", {}, "Helpers in here",
      el("div", { class: "faint" }, "+1 die each, up to three. A helper can do nothing else.")),
    el("div", { class: "stepper" },
      el("button", { class: "stepper-btn", "aria-label": "Fewer helpers", disabled: (session.helpers || 0) <= 0,
        onclick: () => { session.helpers = Math.max(0, (session.helpers || 0) - 1); rerender(); } }, "−"),
      el("span", { class: "stepper-value" }, String(session.helpers || 0)),
      el("button", { class: "stepper-btn", "aria-label": "More helpers", disabled: (session.helpers || 0) >= 3,
        onclick: () => { session.helpers = Math.min(3, (session.helpers || 0) + 1); rerender(); } }, "+"))));

  // Difficulty as a ring: one segment per success the task needs.
  card.append(el("div", { class: "card-row" },
    el("span", { class: "faint" }, `${spec.attr} + ${spec.gear} · one Stretch per roll`),
    el("span", { class: "dial-row" },
      ringDial(session.progress, session.difficulty, { tone: "neuro", size: 48, label: "Progress", center: "" }),
      el("span", { class: "mono" }, `${session.progress}/${session.difficulty}`))));
  wrap.append(card);

  if (spec.id === "avatarCombat") wrap.append(avatarCombatCard(ch, rerender));

  if (session.rolls.length) {
    const log = el("div", { class: "card" }, el("h3", {}, "This task"));
    for (const r of session.rolls) {
      log.append(el("div", { class: "card-row", style: "padding:4px 0" },
        el("span", { class: "mono faint" }, r.dice.join(" ")),
        el("span", {}, r.success ? "success" : "+1 Bliss")));
    }
    const last = session.last;
    if (last && last.charId === ch.id && !last.pushed) {
      const rerollable = [...last.base, ...last.gear].filter((d) => !PUSH.rerollExcludes.includes(d)).length;
      if (!pushLegality(ch).may) log.append(el("p", { class: "faint" }, "A trauma prevents you from pushing."));
      else if (rerollable) {
        log.append(el("button", { class: "btn btn-block", style: "margin-top:8px", onclick: () => pushNeuro(ch, rerender) },
          `Push ${rerollable === 1 ? "1 die" : `${rerollable} dice`}`));
        log.append(el("p", { class: "faint" }, "Each 1 on a base die costs a point of Hope; each 1 on a gear die degrades the gear."));
      }
    }
    if (session.progress >= session.difficulty) {
      log.append(el("p", { style: "color:var(--ok)" }, "Task complete."));
      log.append(el("button", { class: "btn", onclick: () => { session.progress = 0; session.rolls = []; rerender(); } }, "New task"));
    }
    wrap.append(log);
  }

  wrap.append(scriptedExperienceCard(ch, rerender));
  wrap.append(el("p", { class: "faint" },
    "While wearing a neurocaster you act either out here or in there each round — never both."));

  // A Stretch per roll, and the roll was below the task card, the helpers and the fold.
  wrap.append(...actionBar({
    lead: el("span", { class: "pool" }, `${session.progress}/${session.difficulty}`,
      el("small", {}, `${spec.attr} + ${spec.gear}`)),
    // A finished task's next press is a new task, not a Roll that only says "already done".
    children: [session.progress >= session.difficulty
      ? el("button", { class: "btn btn-primary", onclick: () => { session.progress = 0; session.rolls = []; rerender(); } }, "New task")
      : el("button", { class: "btn btn-primary", onclick: () => doNeuroRoll(ch, rerender) }, "Roll")]
  }));
  return wrap;
}

/**
 * Avatar combat cuts the person, not the picture: damage lands on the user's Health,
 * and Incapacitation in here throws them out with a trauma to roll (p.97).
 */
function avatarCombatCard(ch, rerender) {
  const amount = el("input", { type: "number", value: "1", min: "1", "aria-label": "Damage taken" });
  const card = el("div", { class: "card" }, el("h3", {}, "Taking a hit in here"),
    el("p", { class: "faint" }, "Damage in a neuroscape reduces your own Health. At zero you are Incapacitated and thrown out — you come round a Stretch later on 1 Health, with a mental trauma to roll."),
    el("div", { class: "field" }, el("label", {}, "Damage taken"), amount),
    el("button", {
      class: "btn btn-block btn-danger",
      onclick: async () => {
        const current = getCharacter(ch.id);
        const next = structuredClone(current);
        const dealt = Math.max(1, Number(amount.value) || 1);
        next.state.health = clamp(next.state.health - dealt, 0, maxHealth(next));
        const out = next.state.health === 0;
        if (out) next.state.wearingCaster = false;
        saveCharacter(next);
        renderVitals(next);
        logRoll({ by: ch.name, label: "Avatar combat", dice: [], outcome: `${dealt} damage${out ? " — Incapacitated and disconnected" : ""}` });
        rerender();
        if (!out) return;

        const go = await modal({
          title: "Thrown out",
          body: el("div", {},
            el("p", {}, "Incapacitated inside the neuroscape: the connection drops and the helmet comes off."),
            el("p", { class: "faint" }, "A Stretch later you come round on 1 Health, with no death rolls in between — but the mind keeps the mark.")),
          actions: [{ label: "A Stretch passes", value: "rally", class: "btn-primary" }, { label: "Leave it", value: false }]
        });
        if (go !== "rally") return;
        const woken = structuredClone(getCharacter(ch.id));
        woken.state.health = Math.max(1, woken.state.health);
        saveCharacter(woken);
        renderVitals(woken);
        rerender();
        location.hash = `#/injury/${ch.id}`;
      }
    }, "Apply it"));
  return card;
}

/**
 * A scripted experience can push Bliss on you whether you fail anything or not.
 * Wits resists it, a point per 6 (p.93).
 */
function scriptedExperienceCard(ch, rerender) {
  const amount = el("input", { type: "number", value: "1", min: "1", "aria-label": "Bliss inflicted" });
  return el("details", { class: "explain" }, el("summary", {}, "A scripted experience"),
    el("p", { class: "faint" }, `Some experiences hand you Bliss directly. Roll ${BLISS.resistExperience.attr} — each 6 cancels a point.`),
    el("div", { class: "field" }, el("label", {}, "Bliss it carries"), amount),
    el("button", {
      class: "btn btn-block",
      onclick: async () => {
        const current = getCharacter(ch.id);
        const dice = rollDice(Math.max(1, current.attributes[BLISS.resistExperience.attr]));
        const carried = Math.max(1, Number(amount.value) || 1);
        const stopped = countSixes(dice) * BLISS.resistExperience.eachSuccessReduces;
        const taken = Math.max(0, carried - stopped);
        const next = structuredClone(current);
        if (taken && tracksBliss(next)) next.state.bliss = (next.state.bliss || 0) + taken;
        saveCharacter(next);
        renderVitals(next);
        logRoll({ by: ch.name, label: "Scripted experience", dice, outcome: `${taken} Bliss` });
        rerender();
        await modal({
          title: taken ? `${taken} Bliss` : "Shrugged it off",
          body: el("div", {}, el("p", { class: "mono faint" }, dice.join(" ")),
            el("p", {}, stopped ? `${stopped} of ${carried} cancelled.` : "Nothing cancelled.")),
          actions: [{ label: "Understood", value: true, class: "btn-primary" }]
        });
      }
    }, "Resist it"));
}

function doNeuroRoll(ch, rerender) {
  sound("static");   // the network answers in noise
  if (session.progress >= session.difficulty) { showToast("That task is already done."); return; }
  const result = neuroRoll(ch, session.kind, { wired: session.wired, extraModifier: session.helpers || 0 });
  const updated = applyNeuroResult(ch, result);

  session.rolls.push({ dice: [...result.base, ...result.gear], success: result.success });
  if (result.success) session.progress += 1;
  // A failure can be pushed, once. The Bliss for failing is already paid, before the push.
  session.last = result.success ? null : { base: result.base, gear: result.gear, gearAttr: result.spec.gear, label: result.spec.label, charId: ch.id };

  logRoll({
    by: ch.name, label: `Neurocasting — ${result.spec.label}`,
    dice: [...result.base, ...result.gear],
    outcome: result.success
      ? `success ${session.progress}/${session.difficulty}`
      : `failed · +1 Bliss (now ${updated.state.bliss})`
  });

  renderVitals(updated);
  if (!result.success && isLost(updated)) {
    modal({
      title: "Lost in the Electric State",
      body: el("p", {}, "Bliss has reached your current Hope. You cannot disconnect on your own. Someone must pull the helmet off — and that drops your Hope to zero and inflicts a mental trauma."),
      actions: [{ label: "Understood", value: true, class: "btn-danger" }]
    });
  }
  rerender();
}

/**
 * Push the failed neurocasting roll: re-roll everything but 1s and 6s. Base 1s cost Hope,
 * gear 1s wear down the neurocaster rating the task drew on — the link the dice screen's
 * cost function always had for a neurocaster and nothing ever reached.
 */
function pushNeuro(ch, rerender) {
  const last = session.last;
  if (!last) return;
  const pushed = resolvePush({ base: last.base, gear: last.gear });
  last.pushed = true;
  const next = structuredClone(ch);
  next.state.hope = clamp((next.state.hope ?? 0) - pushed.hopeLost, 0, maxHope(next));
  if (pushed.gearDamage) {
    const caster = casterState(next);
    caster[last.gearAttr] = Math.max(0, caster[last.gearAttr] - pushed.gearDamage);
    next.state.caster = caster;
  }
  saveCharacter(next);
  const success = countSixes(pushed.base) + countSixes(pushed.gear) > 0;
  session.rolls[session.rolls.length - 1] = { dice: [...pushed.base, ...pushed.gear], success, pushed: true };
  if (success) session.progress += 1;
  logRoll({
    by: ch.name, label: `Neurocasting — ${last.label} (pushed)`, dice: [...pushed.base, ...pushed.gear],
    outcome: success ? `success ${session.progress}/${session.difficulty}` : "failed"
  });
  renderVitals(next);
  if (pushed.hopeLost && next.state.hope === 0) showToast("Hope has run out — Breakdown.", "danger");
  rerender();
}

onReset(() => { session = null; });
