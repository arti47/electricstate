// The dice engine (Phase 3): pools, the push economy, opposed rolls, damage and death.
// Pure resolution functions live at the top so the harness can test them without a DOM.
import { el, $, rollDice, countSixes, countOnes, clamp, d6, onReset } from "./core.js";
import { ATTRIBUTES, TALENTS, PUSH, COMBAT_REACTIONS, OPPOSED, TENSION, DEATH, WEAPONS, BODY_ARMOR,
         COVER, NEUROCASTERS, NEUROCASTER_DEFAULT_PENALTY, TASER_RULE, FULL_AUTO_MAX_BURSTS,
         TRAUMATIC_EVENTS, RANGES, FIREARM_RULES, TRAUMA_RESIST } from "../data.js";
import { STUNTS } from "../data-vehicles.js";
import { maxHealth, maxHope, conditionModifiers, pushLegality, tracksBliss, isDronePilot, isInstantKill, harm } from "./derived.js";
import { SURGERY } from "../data-tables.js";
import { getCharacter, saveCharacter, listCharacters, logRoll } from "./store.js";
import { talent as findTalent, buildPool, weapon as findWeapon, rangePenalty } from "./rules.js";
import { Settings } from "./settings.js";
import { showToast, modal, confirmModal, explain, diceRow, dieFace, haptic } from "./ui.js";
import { icon } from "./icons.js";
import { renderVitals } from "./sheet.js";
import { successSeal, failureStatic, poolPreview } from "./graphics.js";
import { refer, subj, obj, poss, Subj } from "./pronouns.js";
import { getCombat, findCombatant, defencePool, damageCombatant, forfeitNextTurn, markActed, bestiaryEntry } from "./combat.js";

/** "1 die", "3 dice". */
const diceWord = (n) => (n === 1 ? "1 die" : `${n} dice`);

// ============================================================ pure resolution

/** What each attribute is for, as something a person does. */
const DOING = {
  strength: "Using the body: force it, fight close, hold on",
  agility: "Quick or careful: sneak, drive, shoot",
  wits: "Using the head: notice, know, work it out",
  empathy: "With people: understand, charm, trick"
};

/** Roll a pool. Base dice and gear dice stay separate — their 1s cost different things. */
export function rollPool({ base, gear }, supplied = null) {
  return {
    base: supplied ? supplied.base.slice() : rollDice(base),
    gear: supplied ? supplied.gear.slice() : rollDice(gear),
    pushed: false
  };
}

export const successes = (r) => countSixes(r.base) + countSixes(r.gear);

/**
 * Push: re-roll everything that is not a 1 or a 6. Base 1s after the push cost Hope,
 * gear 1s reduce the gear bonus. Dice showing 1 or 6 stay on the table (PUSH.rerollExcludes).
 */
export function resolvePush(result, supplied = null) {
  if (result.pushed) throw new Error("A roll may only be pushed once.");
  const keep = (d) => PUSH.rerollExcludes.includes(d);
  const reroll = (dice, given) => {
    let i = 0;
    return dice.map((d) => (keep(d) ? d : given ? given[i++] : d6()));
  };
  const next = {
    base: reroll(result.base, supplied?.base),
    gear: reroll(result.gear, supplied?.gear),
    pushed: true
  };
  next.hopeLost = countOnes(next.base);
  next.gearDamage = countOnes(next.gear);
  return next;
}

/** Opposed roll outcome. Margin drives damage: base + 1 per success beyond what was needed. */
export function resolveOpposed(attackerSixes, defenderSixes, { baseDamage = 0, kind = "close" } = {}) {
  if (attackerSixes > defenderSixes) {
    const extra = attackerSixes - defenderSixes - 1;
    return { winner: "attacker", damage: baseDamage + extra, extra };
  }
  if (attackerSixes === defenderSixes) {
    return { winner: "tie", damage: 0, note: kind === "close" ? COMBAT_REACTIONS.close.active.tie : COMBAT_REACTIONS.ranged.active.tie };
  }
  if (kind === "close") {
    const extra = defenderSixes - attackerSixes - 1;
    return { winner: "defender", damage: baseDamage + extra, extra, note: "attackerTakesDefenderWeaponDamage" };
  }
  return { winner: "defender", damage: 0, note: "miss" };
}

/** Armor and cover roll their level in dice; each 6 cancels one point. */
export function soak(damage, armorLevel, supplied = null) {
  const dice = supplied || rollDice(armorLevel);
  const stopped = countSixes(dice);
  return { dice, stopped, damage: Math.max(0, damage - stopped) };
}

/** One death roll: cumulative successes to 3 stabilizes, three failed rolls kills. */
export function deathRollStep(state, dice) {
  const sixes = countSixes(dice);
  const next = {
    successes: state.successes + sixes,
    failures: state.failures + (sixes === 0 ? 1 : 0),
    dice
  };
  next.outcome = next.successes >= DEATH.successesToStabilize ? "stabilized"
    : next.failures >= DEATH.failuresToDie ? "dead" : "continue";
  return next;
}

export { isInstantKill };

// ============================================================ character effects

/** Talents that could plausibly apply to a roll on this attribute, for tap-to-use. */
export function applicableTalents(ch, attr) {
  return (ch.talents || [])
    .map((id) => findTalent(id, ch))
    .filter((t) => t && t.effect?.kind === "dice" && (!t.effect.attr || t.effect.attr === attr));
}

/**
 * Base damage for the attack on the table: the weapon's own, or a bare fist —
 * which a Dirty fighter throws harder than anyone else.
 */
export function baseDamage(ch, weaponId = null) {
  const weapon = weaponId ? findWeapon(weaponId) : WEAPONS.find((w) => w.unarmed);
  if (!weapon) return 1;
  const dirty = TALENTS.find((t) => t.effect?.rule === "unarmedDamage");
  if (weapon.unarmed && (ch?.talents || []).includes(dirty?.id)) return dirty.effect.value;
  return weapon.damage ?? 1;
}

/** Every extra 6 beyond the first is another point of damage. */
export const damageWithExtras = (ch, weaponId, sixes) =>
  baseDamage(ch, weaponId) + Math.max(0, (sixes || 0) - 1);

/**
 * What the helmet costs out here. Zero unless one is actually on their head —
 * the Stimulus GO is the light one at −1, everything else is −2 (p.92).
 */
export function casterDicePenalty(ch) {
  if (!ch?.state?.wearingCaster || !ch.neurocaster) return 0;
  const model = NEUROCASTERS.find((n) => n.id === ch.neurocaster);
  return model?.realWorldPenalty ?? NEUROCASTER_DEFAULT_PENALTY;
}

export function tensionToward(ch, otherId) {
  const raw = ch.tension?.[otherId] ?? 0;
  const doubled = (ch.talents || []).includes("dramaQueen") && TENSION.dramaQueenDoublesBonus;
  return doubled ? raw * 2 : raw;
}

function applyRollCosts(ch, { hopeLost = 0, gearDamage = 0, gearRef = null, bliss = 0 }) {
  const next = structuredClone(ch);
  if (hopeLost) next.state.hope = clamp(next.state.hope - hopeLost, 0, maxHope(next));
  if (bliss && tracksBliss(next)) next.state.bliss = (next.state.bliss || 0) + bliss;
  if (gearDamage && gearRef?.kind === "caster") {
    const model = NEUROCASTERS.find((n) => n.id === next.neurocaster);
    const caster = next.state.caster || { processor: model.processor, network: model.network, graphics: model.graphics };
    caster[gearRef.attr] = Math.max(0, caster[gearRef.attr] - gearDamage);
    next.state.caster = caster;
  } else if (gearDamage && gearRef?.kind === "item") {
    // By position, checked by name: dropping an item between roll and push shifts the list.
    const items = next.inventory.items;
    const at = items[gearRef.index]?.name === gearRef.name ? gearRef.index : items.findIndex((i) => i.name === gearRef.name);
    const item = items[at];
    if (item && item.bonus != null) item.bonus = Math.max(0, item.bonus - gearDamage);
  }
  saveCharacter(next);
  return next;
}

// ==================================================================== UI: dice

let pending = null;   // the roll currently on the table
let lastWeapon = {};  // the weapon each Traveler last held in the dice, by Traveler id

export function diceScreen() {
  const host = el("div");
  const rerender = () => host.replaceChildren(build(rerender));
  host.append(build(rerender));
  return host;
}

function build(rerender) {
  const chars = listCharacters();
  const wrap = el("div", {}, el("h1", {}, "Dice"));
  wrap.append(explain('Pick an attribute and roll. One 6 succeeds; extra 6s add damage or a better outcome. Tap a talent to add its dice; weapons, gear and modifiers are under the fold. Base dice come from you, gear dice from what you hold — it matters when you push: a 1 left on a base die costs Hope, a 1 on a gear die wears the gear down.'));

  if (!chars.length) {
    wrap.append(el("div", { class: "empty card" },
      el("p", {}, "Create a Traveler first — rolls belong to someone."),
      el("a", { class: "btn btn-primary", href: "#/create" }, "Create a Traveler")));
    return wrap;
  }

  pending = pending || { charId: chars[0].id, attr: "strength", gear: 0, modifier: 0, talents: [], opposedId: null, result: null, weaponId: null };
  const ch = getCharacter(pending.charId) || chars[0];
  pending.charId = ch.id;

  // Who is rolling is the vitals bar's switcher above — one control for it, not two.

  // attribute: four equal cells, the value large, so none of them wraps onto its own line
  // What the Traveler is doing decides the attribute, so ask that. "Which attribute?" is a
  // question only somebody who knows the rules can answer.
  const doing = `What is ${(ch.name || "this Traveler").split(" ")[0]} doing?`;
  wrap.append(el("div", { class: "field" }, el("label", {}, doing),
    el("div", { class: "attr-pick is-doing", role: "group", "aria-label": doing },
      ...ATTRIBUTES.map((a) => el("button", {
        // The chosen attribute is marked, not lit: Roll is the one lit button here.
        class: "btn" + (pending.attr === a.id ? " is-picked" : ""),
        "aria-pressed": pending.attr === a.id ? "true" : "false",
        "data-bot": "attr-pick", "data-bot-attr": a.id, "data-bot-value": ch.attributes[a.id], "data-bot-picked": pending.attr === a.id ? "1" : null,
        onclick: () => { haptic(); pending.attr = a.id; pending.talents = []; pending.result = null; rerender(); }
      }, el("span", { class: "attr-name" }, a.label), " ", el("span", { class: "attr-val" }, ch.attributes[a.id]), " ",
        el("small", { class: "attr-doing" }, DOING[a.id])))),
    el("p", { class: "faint attr-hint" }, ATTRIBUTES.find((a) => a.id === pending.attr)?.blurb || "")));

  // Talents that swap one attribute for another: Menacing threatens on Strength,
  // Techno babbler argues on Wits, both in place of Empathy.
  const swaps = (ch.talents || []).map((id) => findTalent(id, ch))
    .filter((t) => t?.effect?.rule === "substituteAttribute" && t.effect.from === pending.attr);
  if (swaps.length) {
    const card = el("div", { class: "card" }, el("h3", {}, "Instead of that"));
    for (const t of swaps) {
      card.append(el("div", { class: "card-row" },
        el("span", {}, el("strong", {}, t.name),
          el("div", { class: "faint" }, `${t.effect.when} — roll ${t.effect.to}${t.effect.bonus ? ` and add ${t.effect.bonus} dice` : ""}.`)),
        el("button", {
          class: "btn", onclick: () => {
            pending.attr = t.effect.to;
            pending.talents = [];
            pending.modifier = (pending.modifier || 0) + (t.effect.bonus || 0);
            pending.result = null;
            rerender();
          }
        }, `Use ${t.effect.to}`)));
    }
    wrap.append(card);
  }

  // talents that could apply
  const talents = applicableTalents(ch, pending.attr);
  // Talents that could apply are chips: tap one to add its dice. When it applies is on the chip.
  if (talents.length) {
    wrap.append(el("div", { class: "chip-set is-left", role: "group", "aria-label": "Talents" },
      ...talents.map((t) => el("label", { class: "chip-toggle", title: t.effect.when || "" },
        el("input", {
          type: "checkbox", "aria-label": `${t.name}${t.effect.when ? ` — ${t.effect.when}` : ""}`,
          "data-bot": "talent-chip", "data-bot-talent": t.id, "data-bot-dice": t.effect.bonus || 0,
          checked: pending.talents.includes(t.id),
          onchange: (e) => {
            pending.talents = e.target.checked ? [...pending.talents, t.id] : pending.talents.filter((x) => x !== t.id);
            pending.result = null; rerender();
          }
        }), icon("star", { size: 16 }), el("span", {}, `${t.name} +${t.effect.bonus || 0}`)))));
  }

  // Ids held from an earlier render can point at someone who has gone, or at yourself
  // after the header switched whose pool this is: drop them rather than roll with them.
  if (pending.opposedId && (pending.opposedId === ch.id || !chars.some((c) => c.id === pending.opposedId))) pending.opposedId = null;

  // target: when combat is running, attacks resolve against a real combatant
  const combat = getCombat();
  if (combat?.active) {
    const targets = combat.combatants.filter((c) => c.id !== ch.id);
    if (pending.targetId && !targets.some((t) => t.id === pending.targetId)) pending.targetId = null;
    wrap.append(el("div", { class: "card-row", style: "margin-bottom:var(--gap)" },
      el("span", { class: "faint" }, `Round ${combat.round} — a fight is running`),
      // Already on the tracker, the link would go nowhere: close the tray instead.
      location.hash.startsWith("#/combat")
        ? el("button", { class: "btn", onclick: async () => { const { closeTray } = await import("./router.js"); closeTray(); } }, "Back to the fight")
        : el("a", { class: "btn", href: "#/combat" }, "Back to combat")));
    wrap.append(el("div", { class: "field" }, el("label", {}, "Target"),
      el("select", { onchange: (e) => { pending.targetId = e.target.value || null; rerender(); } },
        el("option", { value: "" }, "No target"),
        ...targets.map((c) => el("option", { value: c.id, selected: pending.targetId === c.id },
          `${c.name}${c.kind === "threat" ? ` — ${c.health ?? "?"} hp` : ""}`)))));
  } else if (pending.targetId) {
    pending.targetId = null;
  }

  // weapon: sets the gear dice, the range penalty and the base damage in one place
  const weapons = WEAPONS.filter((w) => !w.explosive);
  // What this Traveler carries comes first; the rest of the book's list is there for a
  // weapon picked up on the spot.
  // By whole word, so "Combat knife" on the sheet is the book's Knife.
  const carriedNames = (ch.inventory?.items || []).map((i) => String(i.name || "").toLowerCase());
  const holds = (w) => carriedNames.some((n) => n === w.name.toLowerCase()
    || new RegExp(`\\b${w.name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(n));
  const carried = weapons.filter(holds);
  const weaponOption = (w) => el("option", { value: w.id, selected: pending.weaponId === w.id }, w.name);
  const weaponSelect = el("select", { "aria-label": "Weapon",
    onchange: (e) => { pending.weaponId = e.target.value || null; pending.result = null; if (pending.targetId) aimAttr(); rerender(); } },
    el("option", { value: "" }, "No weapon"),
    ...(carried.length ? [el("optgroup", { label: "Carried" }, ...carried.map(weaponOption)),
      el("optgroup", { label: "Other weapons" }, ...weapons.filter((w) => !carried.includes(w)).map(weaponOption))]
      : weapons.map(weaponOption)));
  const rangeSelect = el("select", { "aria-label": "Range",
    onchange: (e) => { pending.range = e.target.value; pending.result = null; rerender(); } },
    ...RANGES.map((r) => el("option", { value: r.id, selected: (pending.range || "engaged") === r.id }, r.label)));

  const chosen = pending.weaponId ? findWeapon(pending.weaponId) : null;
  // In a fight the zones say how far the target is: range follows them, not a guess.
  const zoneTarget = combat?.active && pending.targetId ? combat.combatants.find((x) => x.id === pending.targetId) : null;
  const zoneMe = combat?.active ? combat.combatants.find((x) => x.id === ch.id) : null;
  if (zoneTarget && zoneMe) {
    const d = Math.abs((zoneTarget.zone || 0) - (zoneMe.zone || 0));
    pending.range = d === 0 ? "engaged" : d === 1 ? "medium" : d <= 4 ? "long" : "extreme";
  }
  const rangeMod = chosen ? rangePenalty(chosen, pending.range || "engaged") : 0;
  const weaponCard = el("div", { class: "card" }, el("h3", {}, "Weapon"),
    el("div", { class: "field" }, weaponSelect),
    chosen ? (zoneTarget && zoneMe
      ? el("p", { class: "faint" }, `Range to the target: ${RANGES.find((r) => r.id === pending.range)?.label || pending.range}, from the zones.`)
      : el("div", { class: "field" }, el("label", {}, "Range to the target"), rangeSelect)) : null);

  if (chosen) {
    weaponCard.append(el("p", { class: "faint" },
      `${chosen.gearBonusSource === "neurocasterNetwork" ? "Gear dice from your neurocaster's Network" : `+${chosen.bonus || 0} gear dice`}` +
      ` · damage ${chosen.damage ?? (chosen.special === "stun" ? "stun only" : `blast ${chosen.blastPower}`)}` +
      ` · ${chosen.min} to ${chosen.max}`));
    if (rangeMod === null) weaponCard.append(el("p", { style: "color:var(--danger)" }, "Out of range — this weapon cannot reach that far."));
    else if (rangeMod < 0) weaponCard.append(el("p", { class: "faint" }, `${rangeMod} dice for firing inside its minimum range.`));
    // A gun used at arm's length is still a gun, but it is Strength that lands the shot.
    if (chosen.min !== "engaged" && (pending.range || "engaged") === "engaged"
        && pending.attr !== FIREARM_RULES.firearmsInCloseCombat.attr) {
      weaponCard.append(el("div", { class: "card-row" },
        el("span", { class: "faint" }, "A firearm in close combat hits on Strength, not Agility."),
        el("button", {
          class: "btn", onclick: () => { pending.attr = "strength"; pending.talents = []; pending.result = null; rerender(); }
        }, "Use Strength")));
    }
    if (chosen.fullAuto) weaponCard.append(toggleRow("Full auto", "fullAuto", "On a hit you may fire again, up to three bursts. Empties the magazine.", rerender));
    // You cannot ambush someone already fighting: anyone in the tracker is in active combat.
    if (combat?.active) {
      pending.ambush = false;
      weaponCard.append(el("p", { class: "faint" }, "No ambush: everyone here is already in active combat."));
    } else {
      weaponCard.append(toggleRow("Ambush", "ambush", "An unaware target cannot fight back or dodge. Sneaking into close combat costs 3 dice.", rerender));
    }
    if (chosen.special === "stun") weaponCard.append(el("p", { class: "faint" }, "No damage: the target rolls Strength at −2 dice or loses the next turn."));
  }
  // Away from a fight with no weapon picked (talking, sneaking, fixing), the weapon card
  // waits in the fold below instead of listing nineteen weapons over a social roll.
  const weaponInFold = !combat?.active && !pending.weaponId;
  if (!weaponInFold) wrap.append(weaponCard);

  // Everything else that can change a pool, folded: most rolls need none of it. It opens
  // by itself when something in it is already in play.
  const more = el("details", { class: "dice-more", ontoggle: (e) => { pending.moreOpen = e.target.open; } },
    el("summary", { "data-bot": "dice-more" }, "Gear, helpers, modifiers…"));
  if (weaponInFold) more.append(weaponCard);
  more.open = !!(pending.moreOpen || pending.gear || pending.helpers || pending.modifier || pending.opposedId
    || pending.driving || pending.gearItem != null);

  // circumstances that cost dice wherever you are: the helmet on your head, the wheel in your hands
  const casterPenalty = casterDicePenalty(ch);
  // Most things you do with a helmet on need eyes or legs, so it starts applied.
  if (casterPenalty && pending.casterOn === undefined) pending.casterOn = true;
  const circumstances = el("div", { class: "card" }, el("h3", {}, "Circumstances"));
  // The helmet is on by default and costs dice on most things: a chip on the main screen,
  // not a switch buried in the fold. Untick it for something you could do blind and still.
  if (casterPenalty) {
    wrap.insertBefore(el("div", { class: "chip-set is-left" },
      el("label", { class: "chip-toggle", title: "Needs mobility or vision? The helmet costs dice. Untick for something you could do blind and still." },
        el("input", { type: "checkbox", "aria-label": "Wearing the neurocaster", checked: !!pending.casterOn,
          onchange: (e) => { pending.casterOn = e.target.checked; pending.result = null; rerender(); } }),
        icon("helmet", { size: 16 }), el("span", {}, `Helmet on ${casterPenalty}`))), wrap.querySelector(".dice-more") || null);
  }
  circumstances.append(toggleRow("Doing this while driving", "driving",
    `${STUNTS.otherActionsWhileDriving} dice for anything that is not maneuvering the vehicle.`, rerender));
  more.append(circumstances);

  const casterMod = pending.casterOn && casterPenalty ? casterPenalty : 0;
  const drivingMod = pending.driving ? STUNTS.otherActionsWhileDriving : 0;

  // Where the gear dice come from. A push's gear-die 1s damage that item, so the dice
  // screen has to know which one: the item picked here, or the inventory item that shares
  // the chosen weapon's name, or the neurocaster for a weapon that runs on its Network.
  const items = ch.inventory?.items || [];
  const picked = pending.gearItem != null && items[pending.gearItem]?.name === pending.gearItemName ? pending.gearItem : null;
  const byWeapon = chosen ? items.findIndex((i) => i.name?.toLowerCase() === chosen.name.toLowerCase()) : -1;
  const linkedIndex = picked ?? (byWeapon >= 0 ? byWeapon : null);
  const linked = linkedIndex != null ? items[linkedIndex] : null;
  const casterModel = NEUROCASTERS.find((n) => n.id === ch.neurocaster);
  const casterNow = ch.state?.caster || (casterModel ? { processor: casterModel.processor, network: casterModel.network, graphics: casterModel.graphics } : null);
  const onNetwork = chosen?.gearBonusSource === "neurocasterNetwork";
  const sourceGear = onNetwork ? (casterNow?.network || 0)
    : linked ? (linked.bonus || 0)
      : chosen ? (chosen.bonus || 0) : 0;
  pending.gearRef = onNetwork && casterNow ? { kind: "caster", attr: "network" }
    : linked ? { kind: "item", index: linkedIndex, name: linked.name } : null;
  const gearItems = items.map((it, i) => [it, i]).filter(([it]) => (it.bonus ?? 0) > 0 || it.maxBonus);
  if (gearItems.length && !onNetwork) {
    more.append(el("div", { class: "field" }, el("label", {}, "Gear"),
      el("select", {
        "aria-label": "Gear", "data-bot": "gear-item",
        onchange: (e) => {
          const i = e.target.value === "" ? null : Number(e.target.value);
          pending.gearItem = i; pending.gearItemName = i == null ? null : items[i].name; pending.result = null; rerender();
        }
      },
        el("option", { value: "" }, chosen && byWeapon >= 0 ? `${chosen.name}` : "—"),
        ...gearItems.map(([it, i]) => el("option", { value: i, selected: picked === i, "data-bot-bonus": it.bonus ?? 0, "data-bot-name": it.name },
          `${it.name} +${it.bonus ?? 0}${it.bonus === 0 ? " · Busted" : ""}`)))));
  }

  // gear + modifier
  more.append(el("div", { class: "card" },
    numberRow("Gear dice", pending.gear, (v) => { pending.gear = Math.max(0, v); pending.result = null; rerender(); }, { min: 0 }),
    numberRow("Helpers", pending.helpers || 0, (v) => { pending.helpers = clamp(v, 0, 3); pending.result = null; rerender(); }, { min: 0, max: 3 }),
    numberRow("Modifier", pending.modifier, (v) => { pending.modifier = v; pending.result = null; rerender(); })));

  // opposed
  const others = chars.filter((c) => c.id !== ch.id);
  if (others.length) {
    more.append(el("div", { class: "field" }, el("label", {}, "Opposed by another Traveler (adds Tension dice)"),
      el("select", { onchange: (e) => { pending.opposedId = e.target.value || null; pending.result = null; rerender(); } },
        el("option", { value: "" }, "No one"),
        ...others.map((c) => el("option", { value: c.id, selected: pending.opposedId === c.id }, c.name || "Unnamed")))));
  }
  wrap.append(more);

  // pool preview
  const mods = conditionModifiers(ch, { attr: pending.attr });
  const talentDice = pending.talents.reduce((sum, id) => sum + (findTalent(id, ch)?.effect.bonus || 0), 0);
  // Traveler against Traveler: each side adds Tension toward the other (OPPOSED).
  const tension = pending.opposedId && OPPOSED.travelerVsTraveler.bothAddTension ? tensionToward(ch, pending.opposedId) : 0;
  const weaponGear = sourceGear;
  const ambushMod = pending.ambush && (pending.range || "engaged") === "engaged"
    ? FIREARM_RULES.ambush.closeCombatModifier : 0;
  const pool = buildPool({
    attributeValue: ch.attributes[pending.attr],
    talentBonus: talentDice + tension,
    gearBonus: pending.gear + weaponGear,
    modifier: pending.modifier + mods.mod + (rangeMod || 0) + ambushMod + (pending.helpers || 0)
      + casterMod + drivingMod
  });

  // What is in the pool besides the attribute, as small tags — only the ones that apply.
  const tags = [
    ...mods.notes.map((n) => `${n}`),
    tension ? `Tension +${tension}` : null,
    rangeMod ? `Range ${rangeMod}` : null,
    pending.helpers ? `${pending.helpers} helping +${pending.helpers}` : null,
    ambushMod ? `Ambush ${ambushMod}` : null,
    casterMod ? `Neurocaster ${casterMod}` : null,
    drivingMod ? `Driving ${drivingMod}` : null
  ].filter(Boolean);
  if (tags.length) wrap.append(el("div", { class: "pool-tags" }, ...tags.map((t) => el("span", { class: "tag" }, t))));

  const legality = pushLegality(ch);
  if (pending.result) wrap.append(resultCard(ch, pool, legality, rerender));

  // Roll is the most-pressed control in the game and sat below seven cards of setup.
  // It lives above the tab bar now, carrying the pool size with it.
  wrap.append(el("div", { class: "actionbar-spacer" }));
  const shift = pending.modifier + mods.mod + (rangeMod || 0) + ambushMod + (pending.helpers || 0) + casterMod + drivingMod;
  wrap.append(el("div", { class: "actionbar" },
    poolPreview({ attr: ch.attributes[pending.attr], boost: talentDice + tension + Math.max(0, shift),
      penalty: Math.max(0, -shift), gear: pool.gear }),
    el("div", { class: "actionbar-inner" },
      el("span", { class: "pool", "data-bot": "dice-pool", "data-bot-who": ch.id, "data-bot-attr": pending.attr,
        "data-bot-base": pool.base, "data-bot-gear": pool.gear, "data-bot-extras": tags.length,
        "data-bot-modifiers": (pending.modifier || 0) + (pending.helpers || 0) + (pending.gear || 0) + (pending.driving ? 1 : 0) + (pending.weaponId ? 1 : 0) }, `${pool.base + pool.gear}`, " ",
        el("small", {}, `${pool.base} base · ${pool.gear} gear`)),
      // The same pool gets rolled three times running in a fight — say so, so the button
      // reads as a repeat rather than as something that might have kept the old result.
      // Once the dice are down, the next thing is to read them (push, apply, or a new roll) —
      // not to roll the same pool again, so Roll again is not the lit button.
      // Once the dice are down the result card carries the way on (Done, or New roll on the
      // dice screen); a second roll button here only offered the same thing twice.
      pending.result ? null : el("button", { class: "btn btn-primary", "data-bot": "roll-go", onclick: () => doRoll(ch, pool, rerender, false) }, "Roll"),
      Settings.manualDice()
        ? el("button", { class: "btn", onclick: () => doRoll(ch, pool, rerender, true) }, "Enter dice")
        : null)));

  // The sheet's own header follows the Traveler you are rolling for, and switching in it
  // switches who the pool belongs to rather than throwing you onto their sheet.
  renderVitals(ch, {
    onSwitch: (id) => { pending.charId = id; pending.result = null; pending.talents = []; rerender(); }
  });
  return wrap;
}

function toggleRow(label, key, blurb, rerender) {
  return el("label", { class: "card-row", style: "padding:6px 0" },
    el("span", {}, el("strong", {}, label), el("div", { class: "faint" }, blurb)),
    el("input", {
      type: "checkbox",checked: !!pending[key],
      "aria-label": label,
      onchange: (e) => { pending[key] = e.target.checked; pending.result = null; rerender(); }
    }));
}

function numberRow(label, value, onChange, { min = null, max = null } = {}) {
  const step = (v) => { haptic(); onChange(v); };
  return el("div", { class: "card-row", style: "padding:6px 0" },
    el("span", {}, label),
    el("div", { class: "stepper" },
      el("button", {
        class: "stepper-btn", "aria-label": `Lower ${label}`,
        disabled: min != null && value <= min, onclick: () => step(value - 1)
      }, "−"),
      el("span", { class: "stepper-value" }, value > 0 ? `+${value}` : value),
      el("button", {
        class: "stepper-btn", "aria-label": `Raise ${label}`,
        disabled: max != null && value >= max, onclick: () => step(value + 1)
      }, "+")));
}

async function doRoll(ch, pool, rerender, manual, burst = 1) {
  let supplied = null;
  if (manual) {
    supplied = await askDice(pool.base, pool.gear, burst > 1 ? `Burst ${burst} — enter the dice` : "Enter the dice you rolled");
    if (!supplied) return;
  }
  pending.result = rollPool({ base: pool.base, gear: pool.gear }, supplied);
  pending.pool = pool;
  pending.burst = burst;
  pending.fresh = true;      // the next draw tumbles the dice in
  pending.kept = null;
  haptic(countSixes([...pending.result.base, ...pending.result.gear]) ? "success" : "roll");
  writeLog(ch, pool, pending.result, false, burst);
  // An attack aimed at someone in the fight is this Traveler's action for the round.
  if (pending.targetId && getCombat()?.active) markActed(ch.id);
  rerender();
  showResult();
}

/** The result lands below seven cards of setup; bring it to where the eyes are. */
function showResult() {
  requestAnimationFrame(() => {
    const card = [...document.querySelectorAll(".result-head")].pop()?.closest(".card");
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    card?.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  });
}

/** Manual entry: two stages, so a push charges Hope and degrades gear from the right dice. */
async function askDice(baseCount, gearCount, title) {
  const base = await dicePad(title, baseCount, gearCount ? "base dice (the bone ones)" : "dice");
  if (!base) return null;
  let gear = [];
  if (gearCount) {
    gear = await dicePad(title, gearCount, "gear dice (the coloured ones)");
    if (!gear) return null;
  }
  return { base, gear };
}

/**
 * Physical dice in, by tapping the faces you see — or typing, for anyone faster that way.
 * A wrong count used to throw the whole entry away with a toast; now the dialog stays,
 * keeps what you entered and says how many more it needs.
 */
async function dicePad(title, count, kind) {
  let text = "";
  let warn = "";
  for (;;) {
    const input = el("input", { value: text, inputmode: "numeric", "aria-label": `${count} ${kind}`, placeholder: Array.from({ length: count }, () => "4").join(" ") });
    const shown = el("div", { class: "dice dicepad-shown" });
    const values = () => String(input.value).match(/[1-6]/g)?.map(Number) || [];
    const sync = () => {
      shown.replaceChildren(...values().map((v) => dieFace(v, { mini: false })),
        ...Array.from({ length: Math.max(0, count - values().length) }, () => el("span", { class: "die-slot" })));
    };
    input.addEventListener("input", sync);
    const tap = (v) => { if (values().length >= count) return; input.value = [...values(), v].join(" "); sync(); haptic(); };
    const pad = el("div", { class: "dicepad", role: "group", "aria-label": "Tap the faces you rolled" },
      ...[1, 2, 3, 4, 5, 6].map((v) => el("button", { type: "button", class: "dicepad-key", "aria-label": String(v), onclick: () => tap(v) }, dieFace(v))),
      el("button", { type: "button", class: "dicepad-key is-back", "aria-label": "Remove the last die", onclick: () => { input.value = values().slice(0, -1).join(" "); sync(); } }, "⌫"));
    sync();
    const body = el("div", {},
      el("p", { class: "faint" }, `Roll ${count === 1 ? `one ${kind.replace("dice", "die").replace("ones)", "one)")}` : `${count} ${kind}`}, then tap ${count === 1 ? "the face" : "each face"} you see.`),
      shown, pad,
      el("div", { class: "field" }, el("label", {}, count === 1 ? "Or type the number, 1 to 6" : `Or type the ${count} numbers, each 1 to 6`), input),
      warn ? el("p", { class: "faint", style: "color:var(--danger)" }, warn) : null);
    const ok = await modal({ title, body, actions: [{ label: "Save", value: true, class: "btn-primary" }, { label: "Cancel", value: false }] });
    if (!ok) return null;
    const got = values();
    if (got.length === count) return got;
    text = input.value;
    warn = got.length < count ? `${count - got.length} more to go — ${count} in all.` : `That is ${got.length}; it needs exactly ${count}.`;
  }
}

function resultCard(ch, pool, legality, rerender) {
  const r = pending.result;
  const total = successes(r);
  const rolling = !!pending.fresh;
  pending.fresh = false;
  const card = el("div", { class: "card result-card", "aria-live": "polite",
    "data-bot": "roll-result", "data-bot-who": ch.id, "data-bot-base": r.base.join(" "), "data-bot-gear": r.gear.join(" "),
    "data-bot-successes": total, "data-bot-pushed": r.pushed ? "1" : "0",
    "data-bot-hopelost": r.pushed ? (r.hopeLost || 0) : null, "data-bot-geardamage": r.pushed ? (r.gearDamage || 0) : null },
    // A rubber stamp across the result: the verdict before the numbers.
    el("span", { class: `result-stamp ${total ? "is-success" : "is-failure"}${r.pushed ? " is-pushed" : ""}`, "aria-hidden": "true" },
      r.pushed ? "Pushed" : total ? "Success" : "Failure"),
    el("div", { class: "result-head" },
      el("h3", { class: "result-word " + (total ? "is-success" : "is-failure") }, total ? `${total} success${total > 1 ? "es" : ""}` : "Failure"),
      // A success is stamped; a failure goes to static.
      total ? successSeal() : el("span", { class: "faint" }, diceWord(r.base.length + r.gear.length))),
    total ? null : failureStatic(),
    diceRow(r, { rolling, kept: r.pushed ? pending.kept : null }),
    el("div", { class: "faint" },
      `base ${r.base.join(" ") || "—"}${r.gear.length ? ` · gear ${r.gear.join(" ")}` : ""}`));

  // A pile of numbers and the word "Failure" is not a result to someone who has not read
  // the book. Say what happened and why, in one line, every time.
  card.append(el("p", { class: "faint" }, total
    ? `A 6 is a success, and you rolled ${total === 1 ? "one" : total}. It works — say how.`
    : r.pushed ? "No 6, so it did not work, even with the push."
      : `No 6, so it did not work.${legality.may ? " You can leave it there, or push: roll again, for a price." : ""}`));

  if (total > 1) card.append(el("p", { class: "faint" }, `${total - 1} extra ${total - 1 === 1 ? "success" : "successes"} — +${total - 1} damage in combat, or a better result elsewhere.`));

  if (!r.pushed) {
    const rerollable = [...r.base, ...r.gear].filter((d) => !PUSH.rerollExcludes.includes(d)).length;
    if (!legality.may) {
      card.append(el("p", { class: "faint" }, "A trauma prevents you from pushing."));
    } else if (rerollable === 0) {
      card.append(el("p", { class: "faint" }, "Nothing left to re-roll — every die shows a 1 or a 6."));
    } else {
      card.append(el("button", {
        class: "btn btn-block" + (legality.must ? " btn-primary" : ""),
        "data-bot": "roll-push", "data-bot-dice": rerollable,
        onclick: () => doPush(ch, pool, rerender)
      }, legality.must ? `Push: roll ${diceWord(rerollable)} again — a trauma compels you` : `Push: roll ${diceWord(rerollable)} again`));
      card.append(el("p", { class: "faint" }, "A push rolls every die again that is not a 1 or a 6. The price: each 1 you end up with costs a Hope, or wears down your gear if it is on a gear die."));
      // The 1s already showing stay on the table through the push: say what they will cost.
      const baseOnes = r.base.filter((d) => d === 1).length, gearOnes = r.gear.filter((d) => d === 1).length;
      if (baseOnes || gearOnes) card.append(el("p", { class: "faint", style: "color:var(--danger)" },
        "If you push, " + [baseOnes ? `the ${baseOnes === 1 ? "1 you already have costs" : `${["", "", "two", "three", "four", "five", "six"][baseOnes] || baseOnes} 1s you already have cost`} ${baseOnes} Hope` : null,
         gearOnes ? `the ${gearOnes === 1 ? "1 on a gear die wears" : "1s on gear dice wear"} the gear down by ${gearOnes}` : null]
          .filter(Boolean).join(", and ") + ", whatever you roll next."));
    }
  } else {
    const bits = [];
    if (r.hopeLost) bits.push(`${r.hopeLost} Hope`);
    if (r.gearDamage) bits.push(`${r.gearDamage} off the gear's bonus`);
    card.append(el("p", { class: "faint" }, bits.length ? `The push cost ${bits.join(" and ")}.` : "The push cost nothing."));
  }

  const weapon = pending.weaponId ? findWeapon(pending.weaponId) : null;
  const burst = pending.burst || 1;

  // Full auto: a hit buys another burst, up to three rolls, at the same target or a new one.
  if (weapon?.fullAuto && pending.fullAuto && total > 0) {
    if (burst < FULL_AUTO_MAX_BURSTS) {
      card.append(el("button", {
        class: "btn btn-block", style: "margin-top:8px",
        onclick: () => doRoll(ch, pool, rerender, Settings.manualDice(), burst + 1)
      }, `Fire burst ${burst + 1} of ${FULL_AUTO_MAX_BURSTS}`));
      card.append(el("p", { class: "faint" }, "Same target or another. The magazine is empty either way — reloading is an action."));
    } else {
      card.append(el("p", { class: "faint" }, "Three bursts is the limit. The magazine is empty; reloading is an action."));
    }
  }

  // A taser deals no damage: the target rolls Strength at −2 or loses their next turn.
  if (weapon?.special === "stun" && total > 0) {
    card.append(el("button", {
      class: "btn btn-block", style: "margin-top:8px", onclick: () => stunDialog(rerender)
    }, "Resist the stun"));
  }

  // An attack has a target or a weapon; a roll to talk, sneak or fix has neither, and gets no
  // damage or fight-back buttons.
  const attack = !!(pending.targetId || pending.weaponId);
  const hitNow = total > 0 && pending.targetId && weapon?.special !== "stun" && !r.applied;
  // In the tray the dice were rolled for something happening elsewhere — the story, a fight —
  // so the lit way on is back to it. Lighting New roll here rolled the same pool forever.
  const inTray = document.getElementById("tray")?.hidden === false;
  const actions = el("div", { class: "btn-row", style: "margin-top:12px" },
    inTray ? el("button", { class: "btn" + (hitNow ? "" : " btn-primary"), onclick: async () => { const { closeTray } = await import("./router.js"); closeTray(); } }, "Done") : null,
    el("button", { class: "btn" + (hitNow || inTray ? "" : " btn-primary"), "data-bot": "roll-new", onclick: () => { pending.result = null; rerender(); } }, inTray ? "Roll something else" : "New roll"));
  if (!attack) { card.append(actions); return card; }
  if (pending.ambush) {
    const t = refer(pending.targetId ? findCombatant(pending.targetId) : null);
    card.append(el("p", { class: "faint" },
      `Ambushed — ${t.s} is unaware, so ${t.s} cannot fight back or dodge. The hit lands.`));
  } else {
    actions.append(el("button", { class: "btn", onclick: () => opposedDialog(ch, total, rerender) }, "The target fights back"));
  }
  // A miss deals nothing: no damage to apply.
  if (weapon?.special !== "stun" && total > 0) {
    // A hit on someone in the fight: applying it is the next thing to do, so it is lit.
    const hit = total > 0 && pending.targetId;
    actions.append(r.applied
      ? el("button", { class: "btn", disabled: true }, "Damage applied")
      : el("button", { class: "btn" + (hit ? " btn-primary" : ""), "data-bot": "roll-apply", "data-bot-lit": hit ? "1" : null, onclick: () => damageDialog(ch, rerender) }, "Apply damage"));
  }
  card.append(actions);
  return card;
}

/** The taser: no damage, a Strength roll at −2, and a lost turn on a failure (p.81). */
async function stunDialog(onDone) {
  const target = pending.targetId ? findCombatant(pending.targetId) : null;
  const t = refer(target);
  const pool = el("input", {
    type: "number", min: "1", "aria-label": "Strength of the one resisting",
    value: String(target ? defencePool(target, "close") : 3)
  });
  const go = await modal({
    title: "Stunned?",
    body: el("div", {},
      el("p", { class: "faint" }, `${t.S} rolls Strength at ${TASER_RULE.modifier} dice. No 6 and ${t.s} loses ${t.p} next turn.`),
      target ? el("p", {}, el("strong", {}, target.name), el("span", { class: "faint" }, " is resisting.")) : null,
      el("div", { class: "field" }, el("label", {}, `${t.P} Strength`), pool)),
    actions: [{ label: "Roll", value: true, class: "btn-primary" }, { label: "Cancel", value: false }]
  });
  if (!go) return;

  const dice = rollDice(Math.max(1, (Number(pool.value) || 1) + TASER_RULE.modifier));
  const held = countSixes(dice) > 0;
  if (!held && target) forfeitNextTurn(target.id, "stunned");
  logRoll({ label: "Resist the stun", by: target?.name, dice, outcome: held ? "shook it off" : "loses a turn" });
  await modal({
    title: held ? "Shook it off" : "Stunned",
    body: el("div", {},
      el("p", { class: "mono faint" }, dice.join(" ")),
      el("p", {}, held ? `${t.S} stays on ${t.p} feet and acts as normal.` : `${t.S} loses ${t.p} next turn.`),
      !held && !target ? el("p", { class: "faint" }, "Nothing tracked to mark — remember the lost turn.") : null),
    actions: [{ label: "Understood", value: true, class: "btn-primary" }]
  });
  onDone?.();
}

async function doPush(ch, pool, rerender) {
  let supplied = null;
  if (Settings.manualDice()) {
    const rerollBase = pending.result.base.filter((d) => !PUSH.rerollExcludes.includes(d)).length;
    const rerollGear = pending.result.gear.filter((d) => !PUSH.rerollExcludes.includes(d)).length;
    if (rerollBase || rerollGear) {
      supplied = await askDice(rerollBase, rerollGear, "Enter only the dice you re-rolled");
      if (!supplied) return;
    }
  }
  // A push leaves 1s and 6s where they lie; only the rest tumble again.
  const kept = (dice) => dice.map((d) => PUSH.rerollExcludes.includes(d));
  pending.kept = { base: kept(pending.result.base), gear: kept(pending.result.gear) };
  const pushed = resolvePush(pending.result, supplied);
  pending.result = pushed;
  pending.fresh = true;
  haptic(pushed.hopeLost || pushed.gearDamage ? "loss" : "roll");

  const updated = applyRollCosts(ch, {
    hopeLost: pushed.hopeLost,
    gearDamage: pushed.gearDamage,
    gearRef: pending.gearRef || null
  });
  writeLog(updated, pool, pushed, true);
  renderVitals(updated);
  if (pushed.hopeLost && updated.state.hope === 0) showToast("Hope has run out — Breakdown.", "danger");
  rerender();
  showResult();
}

function writeLog(ch, pool, result, pushed, burst = 1) {
  logRoll({
    by: ch.name || "Unnamed",
    label: `${ATTRIBUTES.find((a) => a.id === pending.attr)?.label || "Roll"}${burst > 1 ? ` — burst ${burst}` : ""}${pushed ? " (pushed)" : ""}`,
    parts: pool.parts,
    dice: [...result.base, ...result.gear],
    base: result.base, gear: result.gear,
    outcome: `${successes(result)} success${successes(result) === 1 ? "" : "es"}` +
      (pushed && result.hopeLost ? ` · −${result.hopeLost} Hope` : "") +
      (pushed && result.gearDamage ? ` · gear −${result.gearDamage}` : "")
  });
}

// ============================================================ opposed resolution
/**
 * The defender declares before dice: take the hit / stand tall, or fight back / dodge.
 * A reaction makes it opposed and costs their next turn.
 */
export async function opposedDialog(attacker, attackerSixes, onDone) {
  const target = pending.targetId ? findCombatant(pending.targetId) : null;
  const d = refer(target, "the defender");
  const defaultKind = (pending.range || "engaged") === "engaged" ? "close" : "ranged";

  const kindSelect = el("select", { "aria-label": "Kind of attack" },
    el("option", { value: "close", selected: defaultKind === "close" }, "Close combat — the target can fight back"),
    el("option", { value: "ranged", selected: defaultKind === "ranged" }, "Ranged — the target can dodge"));
  const dicePool = el("input", {
    type: "number", min: "1", "aria-label": "Defender's dice",
    value: String(target ? defencePool(target, defaultKind) : 4)
  });
  kindSelect.addEventListener("change", () => {
    if (target) dicePool.value = String(defencePool(target, kindSelect.value));
  });
  const damage = el("input", {
    type: "number", min: "0", "aria-label": "Base damage",
    value: String(baseDamage(attacker, pending.weaponId))
  });

  const go = await modal({
    title: `You rolled ${attackerSixes}`,
    body: el("div", {},
      el("p", { class: "faint" }, "A defender who reacts turns this into an opposed roll and forfeits a turn — but the reaction covers every attack until then."),
      target ? el("p", {}, el("strong", {}, target.name), el("span", { class: "faint" }, ` is defending — ${poss(target)} dice are filled in below.`)) : null,
      el("div", { class: "field" }, el("label", {}, "Kind of attack"), kindSelect),
      el("div", { class: "field" }, el("label", {}, "Defender's dice"), dicePool),
      el("div", { class: "field" }, el("label", {}, "Base damage"), damage)),
    actions: [{ label: "React", value: true, class: "btn-primary" }, { label: "Cancel", value: false }]
  });
  if (!go) return;

  const defenderDice = rollDice(Math.max(1, Number(dicePool.value) || 1));
  const defenderSixes = countSixes(defenderDice);
  // Reacting is not free: it costs the defender their next turn, however the roll lands.
  if (target) forfeitNextTurn(target.id, "reacted");
  const outcome = resolveOpposed(attackerSixes, defenderSixes, {
    baseDamage: Math.max(0, Number(damage.value) || 0),
    kind: kindSelect.value
  });

  logRoll({
    by: attacker.name, label: `Opposed (${kindSelect.value})`, dice: defenderDice,
    outcome: `${attackerSixes} vs ${defenderSixes} — ${outcome.winner}${outcome.damage ? `, ${outcome.damage} damage` : ""}`
  });

  const readings = {
    attacker: `You get through for ${outcome.damage} damage.`,
    tie: kindSelect.value === "close"
      ? "Tooth and nail — neither of you gets the upper hand, and nobody is hurt."
      : "Even — the shot misses.",
    defender: kindSelect.value === "close"
      ? `${d.S} turns it around: you take ${outcome.damage} damage from ${d.p} weapon.`
      : `${d.S} gets clear. The shot misses.`
  };

  await modal({
    title: `${attackerSixes} against ${defenderSixes}`,
    body: el("div", {},
      el("p", { class: "mono faint" }, defenderDice.join(" ")),
      el("p", {}, readings[outcome.winner]),
      el("p", { class: "faint" }, `Reacting costs ${d.o} ${d.p} next turn, but covers every attack until then.`)),
    actions: [{ label: "Understood", value: true, class: "btn-primary" }]
  });

  if (outcome.winner === "defender" && outcome.damage) {
    const next = structuredClone(getCharacter(attacker.id));
    const hurt = harm(next, outcome.damage);
    saveCharacter(next);
    renderVitals(next);
    await afterHarm(next, hurt, outcome.damage);
  }

  // A hit on a tracked combatant lands on them, wherever their health lives.
  if (outcome.winner === "attacker" && outcome.damage && target) {
    const result = damageCombatant(target.id, outcome.damage);
    if (result) {
      showToast(`${result.name}: ${result.health} left${result.health === 0 ? " — down" : ""}`,
        result.health === 0 ? "danger" : "");
      if (result.kind === "traveler") {
        renderVitals(getCharacter(target.id));
        await afterHarm(getCharacter(target.id), result.outcome, outcome.damage);
      }
    }
  }
  onDone?.();
}

// ============================================================ traumatic events
/** Empathy resists the loss; any Hope actually lost also costs your next turn (freeze). */
export function resolveTraumaticEvent(potential, sixes, ch) {
  const flashbacks = (ch.conditions || []).some((c) => (c.effects || []).some((e) => e.rule === "traumaticLossPlus"));
  const worse = flashbacks ? potential + 1 : potential;
  const lost = Math.max(0, worse - sixes * TRAUMA_RESIST.eachSuccessReduces);
  const panic = (ch.conditions || []).some((c) => (c.effects || []).some((e) => e.rule === "autoBreakdownOnHopeLoss"));
  const violent = (ch.conditions || []).some((c) => (c.effects || []).some((e) => e.rule === "attackInsteadOfFreeze"));
  const freezes = TRAUMA_RESIST.freezeOnLoss && lost > 0;
  return { lost, freeze: freezes && !violent, violent: freezes && violent, breakdown: lost > 0 && panic };
}

export async function traumaticEventDialog(ch, onDone) {
  const level = el("select", { "aria-label": "Potential Hope loss" },
    ...TRAUMATIC_EVENTS.map((e) => el("option", { value: e.hope }, `${e.event} — ${e.hope}`)),
    el("option", { value: "1" }, "Something else — 1"),
    el("option", { value: "2" }, "Something else — 2"),
    el("option", { value: "3" }, "Something else — 3"));

  const go = await modal({
    title: "Traumatic event",
    body: el("div", {},
      el("p", { class: "faint" }, "Roll Empathy — each 6 cancels a point of the loss. Pushing risks losing more."),
      el("div", { class: "field" }, el("label", {}, "Potential Hope loss"), level)),
    actions: [{ label: "Roll Empathy", value: true, class: "btn-primary" }, { label: "Cancel", value: false }]
  });
  if (!go) return;

  const hardened = (ch.talents || []).includes("hardened") ? 2 : 0;
  const overwhelmed = (ch.conditions || []).some((c) => (c.effects || []).some((e) => e.dice === -2 && e.when === "resisting traumatic events")) ? -2 : 0;
  const dice = rollDice(Math.max(1, ch.attributes.empathy + hardened + overwhelmed));
  const outcome = resolveTraumaticEvent(Number(level.value), countSixes(dice), ch);

  const next = structuredClone(ch);
  next.state.hope = clamp(next.state.hope - outcome.lost, 0, maxHope(next));
  if (outcome.freeze) { next.state.frozen = true; forfeitNextTurn(ch.id, "frozen"); }
  saveCharacter(next);
  renderVitals(next);

  logRoll({ by: ch.name, label: "Resist trauma", dice, outcome: `${outcome.lost} Hope lost${outcome.freeze ? " · frozen" : ""}` });

  await modal({
    title: outcome.lost ? `${outcome.lost} Hope lost` : "Held together",
    body: el("div", {},
      el("p", { class: "mono faint" }, dice.join(" ")),
      outcome.freeze ? el("p", {}, "You freeze — you lose your next turn.") : null,
      outcome.violent ? el("p", {}, "Instead of freezing you attack the nearest person in close combat, and fight until you take damage.") : null,
      outcome.breakdown ? el("p", { style: "color:var(--danger)" }, "Panic attacks: this triggers an immediate Breakdown.") : null,
      next.state.hope === 0 ? el("p", { style: "color:var(--danger)" }, "Hope is gone — Breakdown.") : null),
    actions: [{ label: "Understood", value: true, class: "btn-primary" }]
  });
  onDone?.();
}

// ================================================================ rally / stabilize
export async function rallyDialog(target, onDone) {
  const helpers = listCharacters().filter((c) => c.id !== target.id && c.state.health > 0);
  if (!helpers.length) { showToast("Nobody else is standing.", "danger"); return; }

  const who = el("select", { "aria-label": "Who helps" }, ...helpers.map((c) => el("option", { value: c.id }, c.name)));
  const isBreakdown = target.state.hope === 0;
  const body = el("div", {},
    el("p", { class: "faint" }, isBreakdown
      ? "An Empathy roll from someone in the same zone. Success restores Hope equal to the number of 6s."
      : "An Empathy roll from someone in the same zone. Success restores Health equal to the number of 6s — but does not stabilize; death rolls continue."),
    el("div", { class: "field" }, el("label", {}, "Who helps"), who));

  const mode = await modal({
    title: isBreakdown ? "Rally from Breakdown" : "Rally the Incapacitated", body,
    actions: [
      { label: "Rally (Empathy)", value: "rally", class: "btn-primary" },
      !isBreakdown ? { label: "Stabilize (Medic)", value: "stabilize" } : null,
      { label: "Cancel", value: null }
    ].filter(Boolean)
  });
  if (!mode) return;

  const helper = getCharacter(who.value);
  const leader = (helper.talents || []).includes("leader") ? 2 : 0;

  if (mode === "stabilize") {
    if (!(helper.talents || []).includes("medic")) { showToast("Only someone with the Medic talent can stabilize.", "danger"); return; }
    const dice = rollDice(Math.max(1, helper.attributes.wits));
    const ok = countSixes(dice) > 0;
    logRoll({ by: helper.name, label: "Stabilize", dice, outcome: ok ? "stabilized" : "failed" });
    if (ok) {
      const next = structuredClone(getCharacter(target.id));
      next.state.death = null;
      next.state.stabilized = true;
      saveCharacter(next);
    }
    await modal({
      title: ok ? "Stabilized" : "No good",
      body: el("p", {}, ok
        ? `The death rolls stop. ${Subj(target)} is still Incapacitated until rallied.`
        : "The bleeding continues — death rolls go on."),
      actions: [{ label: "Understood", value: true, class: "btn-primary" }]
    });
    onDone?.();
    return;
  }

  const depressed = isBreakdown && (target.conditions || []).some((c) => (c.effects || []).some((e) => e.rule === "cannotBeRallied"));
  if (depressed) { showToast("Depressed: this Traveler cannot be rallied by anyone.", "danger"); return; }

  const dice = rollDice(Math.max(1, helper.attributes.empathy + leader));
  const sixes = countSixes(dice);
  const next = structuredClone(getCharacter(target.id));
  if (sixes) {
    if (isBreakdown) next.state.hope = clamp(next.state.hope + sixes, 0, maxHope(next));
    else next.state.health = clamp(next.state.health + sixes, 0, maxHealth(next));
    saveCharacter(next);
    renderVitals(next);
  }
  logRoll({ by: helper.name, label: isBreakdown ? "Rally (Hope)" : "Rally (Health)", dice, outcome: sixes ? `+${sixes}` : "failed" });

  await modal({
    title: sixes ? `Back on ${poss(target)} feet — +${sixes}` : "No response",
    body: el("div", {},
      el("p", { class: "mono faint" }, dice.join(" ")),
      !isBreakdown && sixes ? el("p", {}, `Still not stabilized — the death rolls continue until a Medic stops ${obj(target)}.`) : null),
    actions: [{ label: "Understood", value: true, class: "btn-primary" }]
  });
  onDone?.();
}

// ================================================================ damage flow
export async function damageDialog(ch, onDone, { amount: preset = null, self = false, forced = false } = {}) {
  // From the sheet (`self`), the one hurt is that Traveler — never the target an attack in the
  // dice tray happens to be aimed at, and never with that attack's damage as the default.
  const combatTarget = !self && pending?.targetId ? findCombatant(pending.targetId) : null;
  // Default to what this attack actually did: the weapon's damage plus every extra 6.
  const sixes = !self && pending?.result ? successes(pending.result) : 0;
  const amount = el("input", {
    type: "number", min: "0", "aria-label": "Damage", "data-bot": "damage-amount",
    value: String(preset ?? (sixes ? damageWithExtras(ch, pending.weaponId, sixes) : 1))
  });
  const threatArmor = combatTarget?.kind === "threat" ? bestiaryEntry(combatTarget.threatId)?.armor || 0 : 0;
  // Whoever takes the hit starts in the armor the sheet says they wear.
  const victim = combatTarget && combatTarget.id !== ch.id
    ? (combatTarget.kind === "traveler" ? getCharacter(combatTarget.id) : null)
    : ch;
  const armor = el("select", { "aria-label": "Armor or cover", "data-bot": "damage-armor" },
    el("option", { value: "0" }, "None"),
    ...BODY_ARMOR.map((a) => el("option", { value: a.armor, selected: victim?.state?.armor === a.id }, `${a.name} (${a.armor})`)),
    ...COVER.map((c) => el("option", { value: c.armor }, `Cover: ${c.name} (${c.armor})`)),
    // A machine Threat carries its own plating in the bestiary.
    threatArmor ? el("option", { value: threatArmor, selected: true }, `${combatTarget.name}'s own armor (${threatArmor})`) : null);
  // Whose Health this is about to change, and to what: the dialog named nobody.
  const onOther = combatTarget && combatTarget.id !== ch.id;
  const hurtName = (onOther ? combatTarget.name : ch.name) || "Unnamed";
  const healthNow = (onOther ? (victim ? victim.state?.health : combatTarget.health) : ch.state?.health) ?? 0;
  const effect = el("p", { class: "damage-effect" });
  const showEffect = () => {
    const left = Math.max(0, healthNow - Math.max(0, Number(amount.value) || 0));
    effect.textContent = `${isDronePilot(victim || {}) ? "Hull" : "Health"} ${healthNow} → ${left}${Number(armor.value) ? ", unless the armor stops some of it" : ""}`;
  };
  amount.addEventListener("input", showEffect);
  amount.addEventListener("change", showEffect);
  armor.addEventListener("change", showEffect);
  showEffect();
  const body = el("div", {},
    el("div", { class: "field" }, el("label", {}, "Damage"), amount),
    el("div", { class: "field" }, el("label", {}, "Armor or cover"), armor),
    effect);

  // A hit that has already been rolled (`forced`) has to land: no Cancel, no dismissing it.
  const go = await modal({
    title: `${hurtName} takes damage`, body, dismissible: !forced,
    actions: forced ? [{ label: "Apply", value: true, class: "btn-primary" }]
      : [{ label: "Apply", value: true, class: "btn-primary" }, { label: "Cancel", value: false }]
  });
  if (!go) return;

  const raw = Math.max(0, Number(amount.value) || 0);
  const level = Number(armor.value) || 0;
  const soaked = level ? soak(raw, level) : { damage: raw, stopped: 0, dice: [] };

  // If a combatant is targeted and it is not this character, the damage lands on them.
  if (combatTarget && combatTarget.id !== ch.id) {
    const result = damageCombatant(combatTarget.id, soaked.damage);
    if (result?.kind === "traveler") {
      if (pending?.result) pending.result.applied = true;
      logRoll({ by: ch.name, label: "Damage", dice: soaked.dice, outcome: `${soaked.damage} to ${result.name}` });
      renderVitals(getCharacter(combatTarget.id));
      if (result.outcome === "hurt") showToast(`${result.name}: ${result.health} left`);
      await afterHarm(getCharacter(combatTarget.id), result.outcome, soaked.damage);
      onDone?.();
      return;
    }
    // One roll, one hit: the button that applied it cannot apply it again.
    if (pending?.result) pending.result.applied = true;
    logRoll({ by: ch.name, label: "Damage", dice: soaked.dice, outcome: `${soaked.damage} to ${result?.name ?? "target"}` });
    await modal({
      title: `${soaked.damage} to ${result?.name ?? "the target"}`,
      body: el("p", {}, result ? `${result.health} left${result.health === 0 ? " — down." : "."}` : "Applied."),
      actions: [{ label: "Understood", value: true, class: "btn-primary" }]
    });
    onDone?.();
    return;
  }

  const hMax = maxHealth(ch);
  const next = structuredClone(ch);
  const outcome = harm(next, soaked.damage);
  saveCharacter(next);
  renderVitals(next);

  logRoll({
    by: ch.name, label: "Damage",
    dice: soaked.dice,
    outcome: `${raw} damage${soaked.stopped ? `, ${soaked.stopped} stopped` : ""} → ${next.state.health}/${hMax} Health`
  });
  await afterHarm(next, outcome, soaked.damage);
  onDone?.();
}

/**
 * Say what a loss of Health set in motion, and start the death rolls where it did.
 * `outcome` is what `harm()` returned. Shared by every screen that deals damage.
 */
export async function afterHarm(ch, outcome, amount = 0) {
  if (outcome === "disconnected") {
    await modal({
      title: "Hull breached — disconnected",
      body: el("div", {},
        el("p", {}, "The drone's Hull is gone, so the operator is thrown out of it immediately."),
        el("p", { class: "faint" }, "No death rolls: your body is elsewhere. The drone cannot be used again until someone repairs it.")),
      actions: [{ label: "Understood", value: true, class: "btn-danger" }]
    });
  } else if (outcome === "killed") {
    await modal({
      title: `${ch.name} is killed outright`,
      body: el("p", {}, `${amount} damage is twice the maximum Health of ${maxHealth(ch)}. No death rolls — time to make a new Traveler.`),
      actions: [{ label: "Understood", value: true, class: "btn-danger" }]
    });
  } else if (outcome === "down" || outcome === "restarted") {
    showToast(outcome === "restarted" ? "Hit while down — death rolls start over." : "Incapacitated — death rolls begin.", "danger");
    await deathRollDialog(getCharacter(ch.id));
  }
}

// ================================================================= death rolls
export async function deathRollDialog(ch) {
  let state = ch.state.death || { successes: 0, failures: 0 };
  const nineLives = (ch.talents || []).includes("nineLives");
  const diceCount = nineLives ? 6 : DEATH.rollDice;

  // In a fight a turn is a round: one death roll per round, made on this Traveler's turn.
  // What the last roll did, said in words on whatever comes next: it used to go by in silence.
  let last = null;
  const lastRoll = () => (last ? el("div", { class: "death-last" }, diceRow({ base: last.dice }, { mini: true }), el("p", {}, last.text)) : null);
  const fightRound = () => (getCombat()?.active ? getCombat().round : null);
  while (true) {
    const round = fightRound();
    if (round != null && state.round === round) {
      await modal({
        title: `Death roll — ${ch.name}`,
        body: el("div", {}, lastRoll(), el("p", {}, `${ch.name} has made this round's death roll. The next one comes on ${poss(ch)} next turn, in round ${round + 1}.`)),
        actions: [{ label: "Understood", value: true, class: "btn-primary" }]
      });
      break;
    }
    const body = el("div", {}, lastRoll(),
      el("p", { class: "faint" }, `${ch.name} is dying. Roll ${diceCount} dice each turn. Three 6s in total and ${subj(ch)} lives; three rolls without a 6 and ${subj(ch)} dies. This roll can never be pushed.`),
      el("div", { class: "card-row" },
        el("span", {}, "6s so far"), el("span", { class: "mono" }, `${state.successes}/${DEATH.successesToStabilize}`)),
      el("div", { class: "card-row" },
        el("span", {}, "Rolls without a 6"), el("span", { class: "mono" }, `${state.failures}/${DEATH.failuresToDie}`)),
      nineLives ? el("p", { class: "faint" }, "Nine lives: six dice instead of four.") : null);

    const action = await modal({
      title: `Death roll — ${ch.name}`, body, dismissible: false,
      actions: [
        { label: "Roll", value: "roll", class: "btn-primary" },
        Settings.manualDice() ? { label: "Enter dice", value: "manual" } : null,
        { label: "Pause", value: "pause" }
      ].filter(Boolean)
    });
    if (action === "pause" || action === undefined) break;

    let dice;
    if (action === "manual") {
      const supplied = await askDice(diceCount, 0, "Enter your death roll");
      if (!supplied) continue;
      dice = supplied.base;
    } else {
      dice = rollDice(diceCount);
    }

    state = { ...deathRollStep(state, dice), round };
    const six = countSixes(dice), words = ["no", "one", "two", "three"];
    last = { dice, text: six
      ? `${six === 1 ? "One 6" : `${six} 6s`}: ${words[Math.min(3, state.successes)]} of the three ${subj(ch)} needs.`
      : `No 6: ${state.failures === 3 ? "the third" : words[state.failures]} failed roll${state.failures === 1 ? "" : state.failures === 3 ? "" : "s"} out of three.` };
    const next = structuredClone(getCharacter(ch.id) || ch);
    next.state.death = { successes: state.successes, failures: state.failures, round };

    logRoll({ by: ch.name, label: "Death roll", dice, outcome: `${countSixes(dice)} ${countSixes(dice) === 1 ? "success" : "successes"} · ${state.successes}/3 toward stable, ${state.failures}/3 failed` });

    if (state.outcome === "stabilized") {
      next.state.death = null;
      next.state.stabilized = true;
      saveCharacter(next);
      // Surviving Incapacitation is what triggers the D66 serious injury, so offer it here
      // rather than leaving the player to remember a screen they have not opened yet.
      const go = await modal({
        title: `${ch.name} will live`,
        body: el("div", {}, lastRoll(),
          el("p", {}, `The death rolls stop: ${subj(ch)} is stabilized. ${Subj(ch)} is still down until someone rallies ${obj(ch)}, or time passes.`),
          el("p", { class: "faint" }, "Surviving this means rolling for a serious injury.")),
        actions: [{ label: "Roll for injury", value: "injury", class: "btn-primary" }, { label: "Later", value: false }]
      });
      if (go === "injury") location.hash = `#/injury/${ch.id}`;
      break;
    }
    if (state.outcome === "dead") {
      next.state.dead = true;
      saveCharacter(next);
      const go = await modal({
        title: `${ch.name} has died`,
        body: el("div", {}, lastRoll(), el("p", {}, "Three rolls without a 6. The others go on. You can make a new Traveler to join the car.")),
        actions: [{ label: "Make one", value: "new", class: "btn-danger" }, { label: "Not yet", value: false }]
      });
      if (go === "new") location.hash = "#/create";
      break;
    }
    saveCharacter(next);
  }
  renderVitals(getCharacter(ch.id));
}

// ==================================================================== surgery
/** Surgery takes a Shift and a Wits roll from a Surgeon; failure re-Incapacitates the patient.
    Paid surgery is the cash alternative for a Traveler with no Surgeon in the group. */
export async function surgeryDialog(patient, condition, onDone) {
  const surgeons = listCharacters().filter((c) => (c.talents || []).includes("surgeon"));
  const who = el("select", { "aria-label": "Surgeon" },
    ...surgeons.map((c) => el("option", { value: c.id }, c.name)),
    el("option", { value: "__paid" }, `Pay for it — $${SURGERY.cashAlternative}`));

  const mode = await modal({
    title: `Operate — ${condition.name}`,
    body: el("div", {},
      el("p", { class: "faint" }, "A Shift of work and a Wits roll. A failed operation leaves the patient Incapacitated. Until it succeeds, this injury does not heal at all."),
      el("div", { class: "field" }, el("label", {}, "Who operates"), who)),
    actions: [{ label: "Operate", value: true, class: "btn-primary" }, { label: "Cancel", value: false }]
  });
  if (!mode) return;

  const clear = () => onDone?.((c) => {
    const target = c.conditions.find((x) => x.id === condition.id);
    if (target) target.surgery = false;
  });

  if (who.value === "__paid") {
    const cash = patient.inventory?.cash ?? 0;
    if (cash < SURGERY.cashAlternative) { showToast(`Not enough money — $${SURGERY.cashAlternative} is needed.`, "danger"); return; }
    onDone?.((c) => {
      c.inventory.cash -= SURGERY.cashAlternative;
      const target = c.conditions.find((x) => x.id === condition.id);
      if (target) target.surgery = false;
    });
    showToast("Paid for. The injury can heal now.");
    return;
  }

  const surgeon = getCharacter(who.value);
  const kit = (patient.inventory?.items || []).some((i) => i.gearId === "surgicalInstruments") ? 2 : 0;
  const dice = rollDice(Math.max(1, surgeon.attributes.wits + kit));
  const ok = countSixes(dice) > 0;
  logRoll({ by: surgeon.name, label: `Surgery — ${condition.name}`, dice, outcome: ok ? "succeeded" : "failed" });

  if (ok) { clear(); showToast("The operation holds. It can heal now."); }
  else {
    onDone?.((c) => { c.state.health = 0; });
    showToast("The operation fails — the patient is Incapacitated.", "danger");
  }
}

// ==================================================================== repairs
/** Repairs need tools, a Shift and a Wits roll; each 6 restores a point of the bonus. */
export async function repairDialog(ch, ref, onDone) {
  const helpers = listCharacters();
  const who = el("select", { "aria-label": "Who repairs it" }, ...helpers.map((c) => el("option", { value: c.id }, c.name)));
  const toolMap = { caster: "toolsNeurocaster", item: "toolsGeneral" };
  const go = await modal({
    title: `Repair ${ref.name}`,
    body: el("div", {},
      el("p", { class: "faint" }, "A Shift of work and a Wits roll. Each 6 restores one point of the gear bonus. The right tools add gear dice."),
      el("div", { class: "field" }, el("label", {}, "Who repairs it"), who)),
    actions: [{ label: "Repair", value: true, class: "btn-primary" }, { label: "Cancel", value: false }]
  });
  if (!go) return;

  const mechanic = getCharacter(who.value);
  const tools = (mechanic.inventory?.items || []).find((i) => i.gearId === toolMap[ref.kind] || i.gearId === "toolsGeneral");
  const toolDice = tools?.bonus || 0;
  const talentDice = (mechanic.talents || []).includes(ref.kind === "caster" ? "electronics" : "mechanic") ? 2 : 0;
  const dice = rollDice(Math.max(1, mechanic.attributes.wits + talentDice));
  const gear = rollDice(toolDice);
  const restored = countSixes(dice) + countSixes(gear);

  if (restored) {
    const next = structuredClone(getCharacter(ch.id));
    if (ref.kind === "caster") {
      const model = NEUROCASTERS.find((n) => n.id === next.neurocaster);
      const caster = next.state.caster || { processor: model.processor, network: model.network, graphics: model.graphics };
      caster[ref.attr] = Math.min(ref.max, caster[ref.attr] + restored);
      next.state.caster = caster;
    } else {
      const item = next.inventory.items[ref.index];
      if (item) item.bonus = Math.min(ref.max, (item.bonus || 0) + restored);
    }
    saveCharacter(next);
  }
  logRoll({ by: mechanic.name, label: `Repair — ${ref.name}`, dice: [...dice, ...gear], outcome: restored ? `+${restored}` : "no progress" });
  await modal({
    title: restored ? `Restored ${restored}` : "No progress",
    body: el("p", { class: "mono faint" }, [...dice, ...gear].join(" ")),
    actions: [{ label: "Understood", value: true, class: "btn-primary" }]
  });
  onDone?.();
}

/** Forcing someone out of the Electric State: Hope to zero, and a mental trauma. */
/**
 * Neuroresistant: one Wits roll to walk out of a neuroscape even with Bliss at or above
 * Hope. One roll only — the app remembers it until Bliss falls back below Hope (p.93).
 */
export async function neuroresistantEscape(ch, onDone) {
  const current = getCharacter(ch.id);
  if (current.state.neuroresistantUsed) { showToast("That roll has already been made."); return; }

  const go = await modal({
    title: "Pull yourself out",
    body: el("div", {},
      el("p", { class: "faint" }, "Neuroresistant buys one Wits roll to leave under your own power. One 6 is enough. There is no second attempt."),
      el("p", {}, `Rolling ${current.attributes.wits} dice.`)),
    actions: [{ label: "Roll Wits", value: true, class: "btn-primary" }, { label: "Not yet", value: false }]
  });
  if (!go) return;

  const dice = rollDice(Math.max(1, current.attributes.wits));
  const out = countSixes(dice) > 0;
  const next = structuredClone(current);
  next.state.neuroresistantUsed = true;
  if (out) next.state.wearingCaster = false;
  saveCharacter(next);
  logRoll({ by: ch.name, label: "Neuroresistant escape", dice, outcome: out ? "walked out" : "still in there" });

  await modal({
    title: out ? "Out" : "Still in there",
    body: el("div", {},
      el("p", { class: "mono faint" }, dice.join(" ")),
      el("p", {}, out
        ? "You take the helmet off yourself. Nothing else is lost."
        : "It does not let go. Someone else will have to pull it off you.")),
    actions: [{ label: "Understood", value: true, class: "btn-primary" }]
  });
  onDone?.();
}

export async function forcedDisconnect(ch) {
  const sure = await confirmModal("Pull the helmet off?",
    `${Subj(ch)} cannot leave on ${poss(ch)} own. Forcing ${obj(ch)} out drops ${poss(ch)} Hope to zero and inflicts a mental trauma — but the alternative is dying of thirst in there.`,
    `Pull ${obj(ch)} out`);
  if (!sure) return;

  const next = structuredClone(getCharacter(ch.id));
  next.state.hope = 0;
  saveCharacter(next);
  renderVitals(next);
  logRoll({ by: ch.name, label: "Forced disconnect", dice: [], outcome: "Hope to zero, roll for trauma" });
  await modal({
    title: `${Subj(ch)} is out`,
    body: el("p", {}, "Hope is gone and a Breakdown with it. Roll a mental trauma on the injury screen."),
    actions: [{ label: "Roll trauma", value: true, class: "btn-primary" }]
  });
  location.hash = `#/injury/${ch.id}`;
}

/** Repairing a wrecked drone body: Wits, tools, a Shift; each 6 restores a point of Hull. */
export async function repairDroneBody(ch, onDone) {
  const helpers = listCharacters();
  const who = el("select", { "aria-label": "Who repairs it" }, ...helpers.map((c) => el("option", { value: c.id }, c.name)));
  const go = await modal({
    title: "Repair the drone",
    body: el("div", {},
      el("p", { class: "faint" }, "A Shift of work and a Wits roll, with gear dice from vehicle or general tools. Each 6 restores a point of Hull. The Mechanic talent helps."),
      el("div", { class: "field" }, el("label", {}, "Who works on it"), who)),
    actions: [{ label: "Repair", value: true, class: "btn-primary" }, { label: "Cancel", value: false }]
  });
  if (!go) return;

  const mechanic = getCharacter(who.value);
  const tools = (mechanic.inventory?.items || []).find((i) => i.gearId === "toolsVehicle" || i.gearId === "toolsGeneral");
  const talentDice = (mechanic.talents || []).includes("mechanic") ? 2 : 0;
  const dice = rollDice(Math.max(1, mechanic.attributes.wits + talentDice));
  const gear = rollDice(tools?.bonus || 0);
  const restored = countSixes(dice) + countSixes(gear);

  const next = structuredClone(getCharacter(ch.id));
  if (restored) {
    next.state.health = clamp(next.state.health + restored, 0, maxHealth(next));
    saveCharacter(next);
    renderVitals(next);
  }
  logRoll({ by: mechanic.name, label: "Repair drone", dice: [...dice, ...gear], outcome: restored ? `+${restored} Hull` : "no progress" });
  await modal({
    title: restored ? `Restored ${restored} Hull` : "No progress",
    body: el("div", {},
      el("p", { class: "mono faint" }, [...dice, ...gear].join(" ")),
      next.state.health > 0 ? el("p", {}, "It moves again — you are back inside it.") : el("p", { class: "faint" }, "Still dead metal. Try again next Shift.")),
    actions: [{ label: "Understood", value: true, class: "btn-primary" }]
  });
  onDone?.();
}

/** The sheet's Roll button: the tray opens with this Traveler's pool already on it. */
export function rollFor(id) {
  if (pending?.charId === id) return;
  if (pending?.charId) lastWeapon[pending.charId] = pending.weaponId || null;
  // Whoever rolls next keeps the weapon they last held: switching Travelers mid-fight
  // used to put everyone back to "No weapon".
  pending = { charId: id, attr: "strength", gear: 0, modifier: 0, talents: [], opposedId: null, result: null, weaponId: lastWeapon[id] || null };
}

/** Tapping an attribute on the sheet: that Traveler's pool, built on that attribute. */
export function rollAttr(id, attr) {
  rollFor(id);
  // Talents picked for another attribute have no chip on this one: keeping them added dice
  // nobody could see. Changing the attribute clears them, as the dice screen's own tiles do.
  if (pending.attr !== attr) pending.talents = [];
  pending.attr = attr;
  pending.result = null;
}

/** Called from the combat tracker: pick a target, then send the player to the dice. */
export function setTarget(id) {
  pending = pending || { charId: null, attr: "strength", gear: 0, modifier: 0, talents: [], opposedId: null, result: null, weaponId: null };
  pending.targetId = id;
  pending.result = null;
  aimAttr();
}

/**
 * An attack starts on the attribute the rules use for it: Strength within arm's reach, Agility
 * with something that shoots. It used to keep whatever was rolled last, Empathy included. The
 * four tiles still change it.
 */
function aimAttr() {
  const c = getCombat();
  const at = (id) => c?.combatants?.find((x) => x.id === id)?.zone;
  const weapon = pending.weaponId ? findWeapon(pending.weaponId) : null;
  const apart = at(pending.charId) != null && at(pending.targetId) != null ? at(pending.charId) !== at(pending.targetId) : true;
  const attr = weapon && weapon.max !== "engaged" && apart ? "agility" : "strength";
  if (pending.attr !== attr) pending.talents = [];
  pending.attr = attr;
}

/** Something hit this Traveler: a clean table (no stale target), then the damage dialog. */
export function takeHit(ch, amount, onDone) {
  pending = { charId: ch.id, attr: "strength", gear: 0, modifier: 0, talents: [], opposedId: null, result: null, weaponId: null };
  return damageDialog(ch, onDone, { amount, forced: true });
}

/**
 * The tray closing with a hit rolled at someone in the fight and never applied: the attack
 * already cost the turn, so the hit must not vanish with the tray. Returns the attacker, or null.
 */
export function unappliedHit() {
  const r = pending?.result;
  if (!r || r.applied || !pending.targetId || !successes(r)) return null;
  if (pending.weaponId && findWeapon(pending.weaponId)?.special === "stun") return null;
  if (!getCombat()?.active || !findCombatant(pending.targetId)) return null;
  return getCharacter(pending.charId) || null;
}
export async function applyUnappliedHit(onDone) {
  const ch = unappliedHit();
  if (ch) await damageDialog(ch, onDone, { forced: true });
}

/** The fight's Attack button: this Traveler's pool, aimed at that combatant. */
export function attackWith(charId, targetId) {
  rollFor(charId);
  setTarget(targetId);
}

/** A tray opened for a new roll starts with an empty table, not the last result. */
export function clearResult() { if (pending) pending.result = null; }

onReset(() => { pending = null; lastWeapon = {}; });
