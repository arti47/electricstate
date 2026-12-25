// GM screen (Phase 6): Stop builder, threat reference and every rollable table.
import { el, roll2d6, pick, fromRangeTable, d66Pick, d6Pick } from "./core.js";
import { BLOCKERS, NEEDS, CONFLICT_PARTIES, CONFLICT_SUBJECTS, LOCATIONS, ELECTRIC_STATE_ELEMENTS,
         NINETIES_NOSTALGIA, NPC_QUIRKS, COUNTDOWN_ELEMENTS, COUNTDOWN_PRINCIPLE, NEUROSCAPE,
         NPC_REACTIONS, COMBAT_MORALE, KICKER_EXAMPLES, WHY_STICK_TOGETHER, MINOR_NPC_BASELINE,
         MECHANICAL_QUIRKS, SESSIONS_PER_STOP } from "../data-gm.js";
import { THREATS, ANIMALS, SPECIAL_ABILITIES, PERSONAL_THREAT_RULES, THREAT_ANATOMY, THREAT_GOAL_KINDS } from "../data-npcs.js";
import { listCharacters, getJourney, saveJourney } from "./store.js";
import { makeStop, saveStop, listStops as sharedStops, activeStopId, setActiveStop, removeStop,
         advanceCountdown, resolveStop, stopCard } from "./stops.js";
import { maxHealth, maxHope } from "./derived.js";
import { modal, promptModal, explain, spoiler, actionBar } from "./ui.js";
import { miniVitals } from "./sheet.js";
import { icon } from "./icons.js";
import { archetypeGlyph, portrait } from "./graphics.js";


export function gmScreen() {
  const host = el("div");
  const rerender = () => host.replaceChildren(build(rerender));
  host.append(build(rerender));
  return host;
}

const stops = () => getJourney()?.stops || [];
const writeStops = (list) => { const j = getJourney() || {}; saveJourney({ ...j, stops: list }); };

function build(rerender) {
  const wrap = el("div", {}, el("h1", {}, "GM"));
  wrap.append(explain("Everything behind the screen. The party panel watches each Traveler's Bliss against that same Traveler's Hope; the Stop builder rolls a setting, a Blocker, a conflict, locations and a three-step Countdown; and every rollable table in the book is under Roll a table."));

  wrap.append(el("p", { class: "faint screen-for" }, "For the person running the game for friends. Playing on your own? Everything you need is in Play."));
  // A GM runs Threats through the tracker and calls for rolls constantly; both were
  // three taps away through another tab.
  wrap.append(el("div", { class: "chip-row" },
    el("a", { class: "chip", href: "#/combat" }, "Combat"),
    el("a", { class: "chip", href: "#/dice" }, "Dice"),
    el("a", { class: "chip", href: "#/time" }, "Time")));

  // Two panes on a tablet: the party stays in view while the work happens beside it.
  wrap.append(el("div", { class: "gm-layout" },
    el("div", { class: "gm-side" }, partyCard()),
    el("div", {}, stopBuilder(rerender), threatCard(), tablesCard())));
  // With no Stop in play, building one is the GM's next job — pinned, not under the party.
  const live = sharedStops().find((x) => x.id === activeStopId());
  if (!live || live.resolved) {
    wrap.append(...actionBar({
      lead: el("span", { class: "faint" }, live ? "That Stop is dealt with" : "No Stop in play"),
      children: [el("button", { class: "btn btn-primary", onclick: () => newStop(rerender) }, "Roll up a Stop")]
    }));
  }
  return wrap;
}

// ------------------------------------------------------------------- party
function partyCard() {
  const chars = listCharacters();
  const card = el("div", { class: "card" }, el("h3", {}, "The party"));
  if (!chars.length) {
    // Players keep their Travelers on their own phones; a GM adds one here only to watch it.
    card.append(el("p", { class: "faint" }, "Each player's Traveler lives on that player's own phone. Add one here only if you want this panel to watch that Traveler's Bliss against Hope during play."),
      el("a", { class: "btn", href: "#/create" }, "Add a Traveler to watch"));
    return card;
  }
  for (const c of chars) {
    const bliss = c.state?.bliss ?? 0;
    const lost = bliss >= (c.state?.hope ?? 0);
    card.append(el("a", { class: "party-row has-face", href: `#/sheet/${c.id}`, style: "padding:8px 0;border-top:1px solid var(--line-soft)" },
      portrait(c, { size: 44, frame: false }),
      el("div", { class: "card-row" },
        el("strong", {}, c.name || "Unnamed"),
        el("span", { class: "mono faint" },
          `Health ${c.state?.health ?? "?"}/${maxHealth(c)} · Hope ${c.state?.hope ?? "?"}/${maxHope(c)} · Bliss ${bliss}`)),
      miniVitals(c),
      el("div", { class: "faint" }, [c.goal && `Goal: ${c.goal}`, c.threat && `Threat: ${c.threat}`].filter(Boolean).join(" · ") || "No Goal or Threat set"),
      lost && bliss > 0 ? el("div", { class: "faint", style: "color:var(--danger)" }, "Lost in the Electric State") : null,
      (c.conditions || []).length ? el("div", { class: "faint" }, (c.conditions || []).map((x) => x.name).join(", ")) : null));
  }
  return card;
}

// ------------------------------------------------------------- stop builder
async function newStop(rerender) {
  // A name is optional: Save with the box empty and the Stop is named after its Blocker.
  const name = await promptModal("New Stop", { label: "Name it (or leave it blank)", value: "" });
  if (name === undefined) return;
  const stop = makeStop(name || "");
  if (!stop.name) stop.name = stop.blocker;
  // Into play if nothing is — and a resolved Stop is nothing.
  const live = sharedStops().find((x) => x.id === activeStopId());
  saveStop(stop, { makeActive: !live || live.resolved });
  rerender();
}

function stopBuilder(rerender) {
  const list = sharedStops();
  const activeId = activeStopId();
  const card = el("div", { class: "card" }, el("h3", {}, "Stops"),
    el("p", { class: "faint" }, "The same Stop record solo play uses, so either can pick up the other's work."));

  for (const stop of list) {
    const isActive = stop.id === activeId;
    card.append(el("div", { style: "padding:8px 0;border-top:1px solid var(--line-soft)" },
      el("div", { class: "card-row" },
        el("strong", {}, `${stop.name || "Unnamed Stop"}${isActive ? " · in play" : ""}`),
        el("div", { class: "btn-row" },
          !isActive ? el("button", { class: "btn", onclick: () => { setActiveStop(stop.id); rerender(); } }, "Play this") : null,
          el("button", { class: "btn", onclick: () => { removeStop(stop.id); rerender(); } }, "Remove"))),
      // A Stop that is not in play yet is prep, and prep is exactly what a passed-around
      // phone should not show.
      el("div", { class: "faint" }, isActive
        ? `${stop.setting.terrain} · ${stop.blocker} · Countdown ${stop.countdownProgress}/${stop.countdown.length}`
        : spoiler(`${stop.setting.terrain} · ${stop.blocker} · Countdown ${stop.countdownProgress}/${stop.countdown.length}`)),
      isActive
        ? stopCard(stop, {
            // At a table the GM is the deck: firing the Countdown when a scene stalls is the
            // GM's lit job (in solo the cards do it, so it stays plain there).
            litCountdown: true,
            onCountdown: async (s2) => {
              const fired = advanceCountdown(s2.id);
              rerender();
              if (fired) {
                await modal({
                  title: `Countdown ${fired.index} of ${fired.of}`,
                  body: el("p", {}, fired.step),
                  actions: [{ label: "Good", value: true, class: "btn-primary" }]
                });
              }
            },
            onResolve: (s2) => { resolveStop(s2.id); rerender(); }
          })
        : null));
  }

  // With no Stop in play the pinned bar already offers this; here it is for rolling another.
  const live = list.find((x) => x.id === activeId);
  if (live && !live.resolved) card.append(el("button", { class: "btn btn-block", style: "margin-top:8px", onclick: () => newStop(rerender) }, "Roll up another Stop"));
  card.append(el("p", { class: "faint" }, COUNTDOWN_PRINCIPLE));
  card.append(el("p", { class: "faint" }, `A Stop is worth ${SESSIONS_PER_STOP[0]} to ${SESSIONS_PER_STOP[1]} sessions of play.`));
  return card;
}

// ----------------------------------------------------------------- threats
function threatCard() {
  const card = el("div", { class: "card" }, el("h3", {}, "Threats"));
  const select = el("select", { "aria-label": "Threat" },
    ...THREATS.map((t) => el("option", { value: t.id }, t.name)),
    el("optgroup", { label: "Animals" }, ...ANIMALS.map((a) => el("option", { value: a.id }, a.name))));
  const detail = el("div", { class: "faint" });

  const show = () => {
    const t = [...THREATS, ...ANIMALS].find((x) => x.id === select.value);
    detail.replaceChildren();
    if (!t) return;
    if (t.unstatted) detail.append(el("p", {}, t.note));
    else {
      const stats = ["strength", "agility", "wits", "empathy", "health", "hull", "armor"]
        .filter((k) => t[k] != null).map((k) => `${k} ${t[k]}`).join(" · ");
      // The stat block drawn: a silhouette by kind, and the four attributes as die slots.
      const kind = t.hull != null ? "dronePilot" : ANIMALS.includes(t) ? "animal" : "person";
      detail.append(el("div", { class: "threat-art" },
        el("span", { class: "glyph-tile threat-mark" }, kind === "dronePilot" ? archetypeGlyph("dronePilot", 34) : icon(kind, { size: 34 })),
        el("div", { class: "threat-bars" }, ...["strength", "agility", "wits", "empathy"].filter((k) => t[k] != null).map((k) =>
          el("div", { class: "attr-row" }, el("span", { class: "faint" }, k),
            el("span", { class: "attr-bar" }, ...Array.from({ length: 6 }, (_, i) => el("i", { class: i < t[k] ? "on" : "" }))))))));
      detail.append(el("p", { class: "mono" }, stats));
      if (t.talents) detail.append(el("p", {}, `Talents: ${t.talents.join(", ")}`));
      if (t.gear) detail.append(el("p", {}, `Gear: ${t.gear.join(", ")}`));
      if (t.weapons) detail.append(el("p", {}, t.weapons.map((w) => `${w.name} (damage ${w.damage ?? "—"})`).join(" · ")));
      if (t.note) detail.append(el("p", {}, t.note));
    }
    if (t.countdown) detail.append(el("ol", {}, ...t.countdown.map((c) => el("li", {}, c))));
  };
  select.addEventListener("change", show);

  card.append(el("div", { class: "field" }, select), detail);
  card.append(el("p", { class: "faint" }, "Threats have no Hope, never push, and make no death rolls — you decide whether an Incapacitated Threat dies."));
  card.append(el("p", { class: "faint" }, `Minor NPCs: ${MINOR_NPC_BASELINE.allAttributes} in every attribute, optionally one talent.`));

  // Building one from scratch: the four slots, which way its goal points, and a rollable ability.
  const built = el("div", { class: "faint", "aria-live": "polite" });
  card.append(el("details", { class: "explain" },
    el("summary", {}, "Build a Threat"),
    el("p", { class: "faint" }, `Four slots: ${THREAT_ANATOMY.join(", ")}.`),
    ...THREAT_GOAL_KINDS.map((k) => el("p", { class: "faint" }, `${k.id === "atStop" ? "Aimed at the Stop" : "Aimed at the Travelers"}: ${k.blurb}`)),
    el("p", { class: "faint" }, `A personal Threat runs ${PERSONAL_THREAT_RULES.countdownSteps} steps of its own. ${PERSONAL_THREAT_RULES.principle}`),
    el("p", { class: "faint" }, PERSONAL_THREAT_RULES.mayEnd),
    el("div", { class: "btn-row" },
      el("button", {
        class: "btn",
        onclick: () => built.replaceChildren(el("strong", {}, "Special ability: "),
          pick(SPECIAL_ABILITIES))
      }, "Roll a special ability")),
    built));
  show();
  return card;
}

// ------------------------------------------------------------------ tables
const TABLE_ICON = { Blocker: "hazard", Need: "pack", Location: "road", Conflict: "fight", "Electric State": "helmet",
  "'90s": "cassette", Quirk: "mask", Reaction: "chat", Morale: "flag", Neuroscape: "grid", "Countdown step": "clock",
  Kicker: "bolt", "Why together": "link" };

function tablesCard() {
  const out = el("div", { class: "roll-slip", "aria-live": "polite" });
  // Each table wears its own mark; the result lands on a slip under the buttons.
  const roll = (label, fn) => el("button", {
    class: "chip table-chip", onclick: () => { out.replaceChildren(el("strong", {}, `${label}: `), fn()); out.classList.add("has-result"); }
  }, icon(TABLE_ICON[label] || "dice", { size: 18 }), label);

  const card = el("div", { class: "card" }, el("h3", {}, "Roll a table"),
    el("p", { class: "faint" }, "Each button rolls one of the book's tables and puts the result on the slip below."),
    el("div", { class: "chip-row" },
      roll("Blocker", () => d66Pick(BLOCKERS)),
      roll("Need", () => d6Pick(NEEDS)),
      roll("Location", () => d66Pick(LOCATIONS)),
      roll("Conflict", () => `${d66Pick(CONFLICT_PARTIES)} vs ${d66Pick(CONFLICT_PARTIES)} over ${d66Pick(CONFLICT_SUBJECTS).toLowerCase()}`),
      roll("Electric State", () => d66Pick(ELECTRIC_STATE_ELEMENTS)),
      roll("'90s", () => d66Pick(NINETIES_NOSTALGIA)),
      // A couple of quirks carry mechanics rather than colour; say so when they land.
      roll("Quirk", () => {
        const q = d66Pick(NPC_QUIRKS);
        const mech = MECHANICAL_QUIRKS[q];
        if (!mech) return q;
        const note = mech.realWorldPenalty
          ? `${mech.realWorldPenalty} dice to real-world actions`
          : "Hope only ever comes back from neurine";
        return `${q} — ${note}`;
      }),
      roll("Reaction", () => {
        const r = roll2d6();
        return `${fromRangeTable(NPC_REACTIONS.map((x) => ({ range: x.roll, ...x })), r).reaction} (${r})`;
      }),
      roll("Morale", () => {
        const r = roll2d6();
        return `${fromRangeTable(COMBAT_MORALE.map((x) => ({ range: x.roll, ...x })), r).reaction} (${r})`;
      }),
      roll("Neuroscape", () => `${d6Pick(NEUROSCAPE.type)} · ${d6Pick(NEUROSCAPE.theme)} · ${d6Pick(NEUROSCAPE.mood)}`),
      roll("Countdown step", () => pick(COUNTDOWN_ELEMENTS)),
      roll("Kicker", () => pick(KICKER_EXAMPLES)),
      roll("Why together", () => d6Pick(WHY_STICK_TOGETHER))),
    out);
  return card;
}
