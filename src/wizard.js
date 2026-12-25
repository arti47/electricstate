// Creation wizard (Phase 1). Follows the book's 17-step order, grouped into screens.
// Rolling is the default method (p.52); point-buy is offered as the book's stated alternative.
import { tensionGraph, archetypeGlyph, routeStrip, fuelDial, vehicleArt, ringDial, portrait } from "./graphics.js";
import { icon, gearIcon } from "./icons.js";
import { el, add, clamp, d6, d100, fromD100, rollNotation, uid, pick, shuffle, onReset } from "./core.js";
import { ATTRIBUTES, ARCHETYPES, TALENTS, NEUROCASTERS, VEHICLES, VEHICLE_TRAITS, FUEL, ATTRIBUTE_MIN,
         ATTRIBUTE_MAX, POINT_BUY_TOTAL, BONUS_TALENT_THRESHOLD, TENSION } from "../data.js";
import { JOURNEY_LENGTH } from "../data-gm.js";
import { SHARED_ITEMS, GEAR } from "../data-tables.js";
import { JOURNEY_PLACES, JOURNEY_PURPOSE, ROUTE_FEATURES, VEHICLE_DETAILS, JOURNEY_ROLLS, KICKERS } from "../data-journey.js";
import { DESTINATIONS as SOLO_DESTINATIONS } from "../data-solo.js";
import { PREGENS } from "../data-pregens.js";
import { FIRST_NAMES, SURNAMES, SONGS, DESCRIPTOR_TABLES, GOAL_SEEDS, THREAT_SEEDS, SEED_ROLLS } from "../data-names.js";
import { maxHealth, maxHope, attributeTotal, qualifiesForBonusTalent, isDronePilot, usesCash } from "./derived.js";
import { listCharacters, getCharacter, saveCharacter, getJourney, saveJourney, activeCampaignId } from "./store.js";
import { listStops, activeStop } from "./stops.js";
import { showToast, modal, explain, actionBar, dismissModal, related, dieFace, haptic } from "./ui.js";
import { talent as findTalent } from "./rules.js";
import { GENDERS, DEFAULT_GENDER, splitPairedName, resolvePairedName, genderOf } from "./pronouns.js";

const STEPS = ["archetype", "attributes", "talents", "identity", "gear", "journey", "review"];

let draft = null;

// A half-made Traveler survives a reload, a trip to another tab, or the phone killing the
// page: it is kept beside the save, for the Journey it was started in, until it is finished.
const DRAFT_KEY = "electricState.v1.draft";
function keepDraft() {
  // Before anything is saved the campaign id is made up afresh on every load, so a draft
  // from that cold start is kept as "*": the not-yet-saved Journey.
  const campaign = localStorage.getItem("electricState.v1") ? activeCampaignId() : "*";
  try { if (draft) localStorage.setItem(DRAFT_KEY, JSON.stringify({ campaign, draft })); } catch { /* storage full or blocked */ }
}
function dropDraft() {
  draft = null;
  try { localStorage.removeItem(DRAFT_KEY); } catch { /* nothing kept */ }
}
function keptDraft() {
  try {
    const k = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    const mine = k && (k.campaign === activeCampaignId() || (k.campaign === "*" && !localStorage.getItem("electricState.v1")));
    return mine && k.draft ? { ...blankDraft(), ...k.draft } : null;
  } catch { return null; }
}

function blankDraft() {
  return {
    id: uid(), name: "", archetype: null, gender: DEFAULT_GENDER,
    method: "roll",                        // the book's primary method
    attributes: { strength: null, agility: null, wits: null, empathy: null },
    rolled: null,                          // the four rolled scores awaiting assignment
    talents: [], dream: "", flaw: "", song: "", description: "",
    neurocaster: null, personalItem: "", cash: 0,
    goal: "", threat: "", step: 0
  };
}

// One archetype per group — of the living. A dead Traveler's archetype is free for the
// replacement the book tells you to make.
const takenArchetypes = () => new Set(listCharacters().filter((c) => !c.state?.dead).map((c) => c.archetype));
const knownTalents = (d) => new Set(d.talents);

// ---------------------------------------------------------------- step: archetype
function stepArchetype(rerender) {
  const taken = takenArchetypes();
  const wrap = el("div", {});
  // The archetypes are dealt like cards: the mark large, the key attribute, and one of the
  // book's own Dreams for the archetype as a taste of who this person is.
  const open = ARCHETYPES.filter((a) => !taken.has(a.id) || draft.archetype === a.id);
  wrap.append(el("div", { class: "deal-row" },
    el("span", { class: "faint" }, "One per group — taken ones are face down."),
    el("button", {
      class: "btn", disabled: !open.length,
      onclick: () => { const a = pick(open); draft.archetype = a.id; draft.talents = []; haptic("roll"); rerender(); }
    }, icon("dice", { size: 16 }), "Deal me one")));
  const list = el("ul", { class: "list arch-grid arch-deal" });
  ARCHETYPES.forEach((a, k) => {
    const isTaken = taken.has(a.id) && draft.archetype !== a.id;
    const chosen = draft.archetype === a.id;
    list.append(el("li", { style: `--k:${k}` },
      el("button", {
        class: "row arch-tile arch-card" + (chosen ? " is-chosen" : "") + (isTaken ? " is-down" : ""), disabled: isTaken,
        "aria-pressed": chosen ? "true" : "false",
        onclick: () => { draft.archetype = a.id; draft.talents = []; rerender(); }
      },
        el("span", { class: "glyph-tile" }, archetypeGlyph(a.id, 44)),
        el("strong", {}, a.name),
        el("span", { class: "faint" }, chosen ? "✓ Chosen" : ATTRIBUTES.find((x) => x.id === a.key)?.label),
        !isTaken && a.dreams?.[0] ? el("span", { class: "arch-dream" }, `“${a.dreams[0]}”`) : null,
        isTaken ? el("span", { class: "faint" }, "Already in the group") : null)));
  });
  wrap.append(list);
  if (draft.archetype && isDronePilot(draft)) {
    wrap.append(el("div", { class: "card" },
      el("h3", {}, "You are a drone"),
      el("p", { class: "faint" }, "No gear, no cash, and no hunger. You take damage as a drone rather than as a body, you never accumulate Bliss, and you can only reach global neuroscapes.")));
  }
  return wrap;
}

// --------------------------------------------------------------- step: attributes
function stepAttributes(rerender) {
  const wrap = el("div");
  // A choice of method, not the thing to press: the quiet switch, so the lit button on this
  // screen is only ever the roll (or Next).
  const method = el("div", { class: "seg", role: "group", "aria-label": "How to get your scores", style: "margin-bottom:12px" },
    el("button", { type: "button", class: "seg-item" + (draft.method === "roll" ? " is-on" : ""), "aria-pressed": String(draft.method === "roll"), onclick: () => { draft.method = "roll"; rerender(); } }, "Roll the scores"),
    el("button", { type: "button", class: "seg-item" + (draft.method === "buy" ? " is-on" : ""), "aria-pressed": String(draft.method === "buy"), onclick: () => {
      // Every score starts at the floor it shows, so a 2 left untouched counts as chosen.
      draft.method = "buy"; draft.rolled = null;
      draft.attributes = Object.fromEntries(ATTRIBUTES.map((a) => [a.id, ATTRIBUTE_MIN]));
      rerender();
    } }, `Share out ${POINT_BUY_TOTAL} points`));
  wrap.append(method);

  if (draft.method === "roll") {
    wrap.append(el("p", { class: "faint" }, "Roll four dice, re-rolling 1s until every die shows 2 or higher, then assign the scores as you like."));
    if (!draft.rolled) {
      wrap.append(el("button", {
        class: "btn btn-primary btn-block",
        onclick: () => {
          draft.rolled = Array.from({ length: 4 }, () => { let v = d6(); while (v === 1) v = d6(); return v; });
          draft.attributes = { strength: null, agility: null, wits: null, empathy: null };
          rerender();
        }
      }, "Roll four dice"));
    } else {
      const used = Object.values(draft.attributes).filter((v) => v != null);
      const pool = [...draft.rolled];
      for (const v of used) { const i = pool.indexOf(v); if (i > -1) pool.splice(i, 1); }
      // The rolled dice as dice; the ones already assigned sit dimmed.
      const left = [...pool];
      const faces = draft.rolled.map((v, i) => {
        const k = left.indexOf(v);
        const free = k > -1; if (free) left.splice(k, 1);
        const f = dieFace(v, { index: i }); if (!free) f.classList.add("is-spent");
        return f;
      });
      wrap.append(el("div", { class: "card rolled-card" },
        el("div", { class: "card-row" },
          el("div", { class: "dice" }, ...faces),
          el("button", { class: "btn", onclick: () => { draft.rolled = null; rerender(); } }, "Re-roll"))));
      for (const attr of ATTRIBUTES) {
        const current = draft.attributes[attr.id];
        const options = [...new Set([...(current != null ? [current] : []), ...pool])].sort((a, b) => b - a);
        wrap.append(el("div", { class: "field attr-assign" + (current != null ? " is-set" : "") },
          el("label", {}, `${attr.label} — ${attr.blurb}`),
          el("div", { class: "attr-slot" },
            current != null ? dieFace(current) : el("span", { class: "die-slot", "aria-hidden": "true" }),
            el("select", {
            "aria-label": attr.label,
            onchange: (e) => { draft.attributes[attr.id] = e.target.value ? +e.target.value : null; rerender(); }
          },
            el("option", { value: "", selected: current == null }, "Pick"),
            ...options.map((v) => el("option", { value: v, selected: current === v }, v))))));
      }
    }
  } else {
    const spent = Object.values(draft.attributes).reduce((a, b) => a + (b || ATTRIBUTE_MIN), 0);
    wrap.append(el("p", { class: "faint" }, `Distribute ${POINT_BUY_TOTAL} points, nothing below ${ATTRIBUTE_MIN} or above ${ATTRIBUTE_MAX}. Spent: ${spent}/${POINT_BUY_TOTAL}.`));
    for (const attr of ATTRIBUTES) {
      const v = draft.attributes[attr.id] ?? ATTRIBUTE_MIN;
      wrap.append(el("div", { class: "field attr-assign is-set" },
        el("label", {}, `${attr.label} — ${attr.blurb}`),
        el("div", { class: "attr-slot" },
          dieFace(v),
          el("span", { class: "stepper" },
            el("button", { class: "stepper-btn", type: "button", "aria-label": `Lower ${attr.label}`, disabled: v <= ATTRIBUTE_MIN, onclick: () => { draft.attributes[attr.id] = clamp(v - 1, ATTRIBUTE_MIN, ATTRIBUTE_MAX); rerender(); } }, "−"),
            el("span", { class: "stepper-value mono" }, v),
            el("button", { class: "stepper-btn", type: "button", "aria-label": `Raise ${attr.label}`, disabled: v >= ATTRIBUTE_MAX, onclick: () => { draft.attributes[attr.id] = clamp(v + 1, ATTRIBUTE_MIN, ATTRIBUTE_MAX); rerender(); } }, "+")))));
    }
  }

  const total = attributeTotal({ attributes: filledAttributes() });
  if (Object.values(draft.attributes).every((v) => v != null)) {
    const hp = maxHealth({ attributes: filledAttributes(), talents: draft.talents });
    const ho = maxHope({ attributes: filledAttributes(), talents: draft.talents });
    wrap.append(el("div", { class: "card derived-card" },
      el("div", { class: "derived-dials" },
        el("div", { class: "derived-dial" }, ringDial(total, 24, { tone: "neutral", size: 64, center: String(total), label: `Total ${total}` }), el("span", { class: "faint" }, "Total")),
        el("div", { class: "derived-dial" }, ringDial(hp, hp, { tone: "danger", size: 64, center: String(hp), label: `Health ${hp}` }), el("span", { class: "faint" }, "Health")),
        el("div", { class: "derived-dial" }, ringDial(ho, ho, { tone: "accent", size: 64, center: String(ho), label: `Hope ${ho}` }), el("span", { class: "faint" }, "Hope"))),
      qualifiesForBonusTalent(total)
        ? el("p", { class: "faint", style: "margin-top:8px" }, `Total is ${total} — ${BONUS_TALENT_THRESHOLD} or lower, so you get a second starting talent.`)
        : null));
  }
  return wrap;
}

const filledAttributes = () =>
  Object.fromEntries(ATTRIBUTES.map((a) => [a.id, draft.attributes[a.id] ?? ATTRIBUTE_MIN]));

// ------------------------------------------------------------------ step: talents
function talentAllowance() {
  return qualifiesForBonusTalent(attributeTotal({ attributes: filledAttributes() })) ? 2 : 1;
}

/** A die face used as a label: plain bone, never the lit six or the rusted one of a result. */
function keyDie(v) {
  const f = dieFace(v, { mini: true });
  f.classList.remove("is-one", "is-six");
  return f;
}

function stepTalents(rerender) {
  const arch = ARCHETYPES.find((a) => a.id === draft.archetype);
  const allowed = talentAllowance();
  const wrap = el("div", {},
    el("p", { class: "muted" }, `Choose ${allowed} talent${allowed > 1 ? "s" : ""}. Your archetype suggests three, but any talent is legal.`));

  const suggested = el("div", { class: "card" }, el("h3", {}, "Suggested"),
    el("div", { class: "talent-tiles" },
      ...(arch?.talents || []).map((id, i) => {
        const t = findTalent(id);
        const on = draft.talents.includes(id);
        return el("button", {
          class: "talent-tile" + (on ? " is-on" : ""), "aria-pressed": String(on),
          onclick: () => toggleTalent(id, allowed, rerender)
        }, el("span", { class: "talent-face", "aria-hidden": "true" }, keyDie(i * 2 + 1), keyDie(i * 2 + 2)),
           el("strong", {}, t?.name || id),
           t ? el("span", { class: "faint" }, describeTalent(t)) : null);
      })),
    // The dice beside each talent are a key, not a result: say so, beside the button they key.
    el("p", { class: "faint" }, "Not sure? Roll D6 picks one: 1–2 the first, 3–4 the second, 5–6 the third."),
    el("div", { class: "btn-row" },
      el("button", {
        class: "btn", onclick: () => {
          const suggested = arch.talents[Math.floor((d6() - 1) / 2)];
          if (!draft.talents.includes(suggested)) toggleTalent(suggested, allowed, rerender);
          else showToast("You already have that one — pick another.");
        }
      }, "Roll D6")));
  wrap.append(suggested);

  const all = el("select", {
    "aria-label": "All talents",
    onchange: (e) => { if (e.target.value) toggleTalent(e.target.value, allowed, rerender); }
  }, el("option", { value: "" }, "Every talent…"),
     ...TALENTS.map((t) => el("option", { value: t.id, disabled: draft.talents.includes(t.id) }, t.name)));
  wrap.append(el("div", { class: "field" }, el("label", {}, "Or choose any"), all));

  if (draft.talents.length) {
    const chosen = el("ul", { class: "list" });
    for (const id of draft.talents) {
      const t = findTalent(id);
      chosen.append(el("li", {}, el("div", { style: "padding:10px 4px" },
        el("div", { class: "card-row" },
          el("strong", {}, t.name),
          el("button", { class: "btn", onclick: () => { draft.talents = draft.talents.filter((x) => x !== id); rerender(); } }, "Remove")),
        el("div", { class: "faint" }, describeTalent(t)))));
    }
    wrap.append(el("div", { class: "card" }, el("h3", {}, `Chosen (${draft.talents.length}/${allowed})`), chosen));
  }
  return wrap;
}

function toggleTalent(id, allowed, rerender) {
  if (draft.talents.includes(id)) draft.talents = draft.talents.filter((x) => x !== id);
  else if (draft.talents.length >= allowed) { showToast(`You may only take ${allowed} starting talent${allowed > 1 ? "s" : ""}.`, "danger"); return; }
  else draft.talents.push(id);
  rerender();
}

/**
 * Meaning-table roll. Repeats are kept, not re-rolled: on a Mythic-style table a doubled
 * word is an amplification — "Decrease Decrease" is not less, it is almost nothing left.
 */
export function rollSeeds(table = GOAL_SEEDS, count = SEED_ROLLS) {
  const words = Array.from({ length: count }, () => fromD100(table));
  const counts = words.reduce((acc, w) => ({ ...acc, [w]: (acc[w] || 0) + 1 }), {});
  const amplified = Object.entries(counts).filter(([, n]) => n > 1).map(([w]) => w);
  return { words, amplified };
}

/** Formats a seed roll, marking any amplified word. */
export function formatSeeds({ words, amplified }) {
  const seen = new Set();
  return words
    .filter((w) => (seen.has(w) ? false : seen.add(w)))
    .map((w) => (amplified.includes(w) ? `${w} ×${words.filter((x) => x === w).length}` : w))
    .join(" · ");
}

/** One word from each descriptor table, so a description always covers build, wear and manner. */
export function rollDescriptorSet(tables = DESCRIPTOR_TABLES) {
  return tables.map((t) => ({ id: t.id, label: t.label, word: fromD100(t.table) }));
}

export function describeTalent(t) {
  const e = t?.effect || {};   // an id the book does not list still renders
  if (e.kind === "dice") return `+${e.bonus} dice${e.attr ? ` to ${e.attr}` : ""}${e.when ? ` when ${e.when}` : ""}.`;
  if (e.kind === "stat") return `Maximum ${e.stat === "hopeMax" ? "Hope" : "Health"} +${e.value}.`;
  // A rule talent changes how something works rather than adding dice. Three of them side by
  // side all saying "changes a rule" could not be told apart, so each names what it touches;
  // the numbers stay in the rules library.
  const RULE_LINE = {
    unarmedDamage: "Your bare-handed hits hurt more.",
    tensionBonusMultiplier: "Tension counts for more when it is in play.",
    askGmOncePerSession: "Once a session, ask a question and get a straight answer.",
    reduceTensionAlone: "Lets you settle Tension without the other person.",
    stabilize: "Lets you stabilize someone who is dying.",
    substituteAttribute: `Roll a different attribute${e.when ? ` when ${e.when}` : ""}.`,
    blissEscapeRoll: "Gives you a way out when the network has you.",
    deathRollDice: "Changes your death rolls in your favour.",
    healRate: "Helps others heal faster while resting.",
    surgery: "Lets you operate on injuries that need surgery."
  };
  return `${RULE_LINE[e.rule] || "Changes how a rule works."} The rules library has the details.`;
}

// ----------------------------------------------------------------- step: identity
function stepIdentity(rerender) {
  const arch = ARCHETYPES.find((a) => a.id === draft.archetype);
  const wrap = el("div");
  const field = (label, key, placeholder) => el("div", { class: "field" },
    el("label", {}, label),
    el("input", { value: draft[key] || "", placeholder: placeholder || "", oninput: (e) => { draft[key] = e.target.value; } }));

  // Name — two d100 tables. Pairs follow the book's own pre-made convention.
  const nameInput = el("input", {
    value: draft.name || "", placeholder: "A name that fits 1997",
    oninput: (e) => { draft.name = e.target.value; refreshBar(); }
  });
  // Gender first: it decides which half of the paired name table the roller takes, and
  // every "he loses his next turn" the app says about this Traveler from here on.
  wrap.append(el("div", { class: "field" },
    el("label", {}, "Gender"),
    el("div", { class: "btn-row" },
      ...GENDERS.map((g) => el("button", {
        class: "btn" + (genderOf(draft) === g.id ? " btn-primary" : ""),
        onclick: () => { draft.gender = g.id; rerender(); }
      }, g.label))),
    el("p", { class: "faint" }, "The app uses this for every pronoun it writes about this Traveler.")));

  wrap.append(el("div", { class: "field" },
    el("label", {}, "Name"),
    el("div", { class: "card-row" }, nameInput,
      el("button", {
        class: "btn", "aria-label": "Roll a name",
        onclick: () => {
          draft.name = `${splitPairedName(fromD100(FIRST_NAMES), draft)} ${fromD100(SURNAMES)}`;
          rerender();
        }
      }, "Roll a name")),
    el("p", { class: "faint" }, "The roll gives a first name that fits, and a surname.")));

  wrap.append(rollableField("Dream", "dream", arch?.dreams, rerender));
  wrap.append(rollableField("Flaw", "flaw", arch?.flaws, rerender));

  // Song — d100 of the decade. No mechanical effect, by the book.
  const songInput = el("input", { value: draft.song || "", oninput: (e) => { draft.song = e.target.value; } });
  wrap.append(el("div", { class: "field" },
    el("label", {}, "Favorite '90s song"),
    el("div", { class: "card-row" }, songInput,
      el("button", {
        class: "btn", "aria-label": "Roll a song",
        onclick: () => { draft.song = fromD100(SONGS); rerender(); }
      }, "Roll a song"))));

  // Description — three distinct words to write around.
  const descBox = el("textarea", { rows: 3, oninput: (e) => { draft.description = e.target.value; } }, draft.description || "");
  wrap.append(el("div", { class: "field" },
    el("label", {}, "Description"),
    descBox,
    el("div", { class: "card-row", style: "margin-top:6px" },
      el("span", { class: "faint" }, draft.descriptorWords?.length
        ? draft.descriptorWords.join(" · ")
        : "One roll each for build, wear and manner"),
      el("button", {
        class: "btn", onclick: () => { draft.descriptorWords = rollDescriptorSet().map((d) => d.word); rerender(); }
      }, "Roll 3 words"))));
  return wrap;
}

function rollableField(label, key, options, rerender) {
  const input = el("input", { value: draft[key] || "", oninput: (e) => { draft[key] = e.target.value; refreshBar(); } });
  return el("div", { class: "field" },
    el("label", {}, label),
    el("div", { class: "card-row" }, input,
      options ? el("button", {
        class: "btn", "aria-label": `Roll ${label}`,
        onclick: () => { draft[key] = options[Math.floor((d6() - 1) / 2)]; rerender(); }
      }, `Roll a ${label.toLowerCase()}`) : null));
}

// --------------------------------------------------------------------- step: gear
function stepGear(rerender) {
  const arch = ARCHETYPES.find((a) => a.id === draft.archetype);
  const wrap = el("div");

  if (isDronePilot(draft)) {
    wrap.append(el("div", { class: "card" },
      el("h3", {}, "No gear, no cash"),
      el("p", { class: "faint" }, "You are a drone. You carry nothing and hold no money.")));
  }

  const casters = (arch?.neurocasters || []).map((id, i) => ({ id, slot: i }));
  wrap.append(el("div", { class: "card" }, el("h3", {}, "Neurocaster"),
    el("p", { class: "faint" }, "A helmet that connects to the network. Pick one, or go without."),
    el("div", { class: "btn-row" },
      ...casters.map(({ id }) => el("button", {
        class: "btn" + (draft.neurocaster === id ? " is-picked" : ""), "aria-pressed": String(draft.neurocaster === id),
        onclick: () => { draft.neurocaster = id; rerender(); }
      }, id ? NEUROCASTERS.find((n) => n.id === id)?.name : "None — go without")),
      el("button", { class: "btn", onclick: () => { draft.neurocaster = casters[Math.floor((d6() - 1) / 2)].id; rerender(); } }, "Roll")),
    draft.neurocaster ? el("p", { class: "faint", style: "margin-top:8px" }, casterBlurb(draft.neurocaster)) : null));

  if (!isDronePilot(draft)) {
    wrap.append(el("div", { class: "card" }, el("h3", {}, "Personal item"),
      el("p", { class: "faint" }, "Pick one thing to bring, or none."),
      el("div", { class: "btn-row" },
        ...(arch?.items || []).map((item) => el("button", {
          class: "btn" + (draft.personalItem === item ? " is-picked" : ""), "aria-pressed": String(draft.personalItem === item),
          onclick: () => { draft.personalItem = item; rerender(); }
        }, item)),
        el("button", { class: "btn", onclick: () => { draft.personalItem = arch.items[Math.floor((d6() - 1) / 2)]; rerender(); } }, "Roll"))));

    const cash = arch?.cash;
    wrap.append(el("div", { class: "card" }, el("h3", {}, "Starting cash"),
      el("div", { class: "card-row" },
        el("span", { class: "mono", style: "font-size:1.2rem" }, `$${draft.cash || 0}`),
        cash ? el("button", {
          class: "btn",
          onclick: () => { draft.cash = cash.mult * rollNotation(cash.dice); rerender(); }
        }, `Roll ${cash.mult} × ${cash.dice}`) : null)));
  }
  return wrap;
}

const casterBlurb = (id) => {
  const n = NEUROCASTERS.find((x) => x.id === id);
  if (!n) return "Without a neurocaster you cannot enter a neuroscape at all.";
  return `Processor +${n.processor}, Network +${n.network}, Graphics +${n.graphics}. ${n.realWorldPenalty === -1 ? "Only −1 die to real-world actions." : "−2 dice to real-world actions while worn."}`;
};

// ------------------------------------------------------------------ step: journey
function stepJourney(rerender) {
  const wrap = el("div", {},
    el("p", { class: "muted" }, "What this Traveler is after on this trip, and what stands in the way. You can leave all of these empty and come back later."));
  wrap.append(seedField({
    label: "Personal Goal", key: "goal", wordsKey: "goalWords", table: GOAL_SEEDS,
    hint: "Three words to spark an idea: an act, a thing, a condition.",
    rerender
  }));
  wrap.append(seedField({
    label: "Personal Threat", key: "threat", wordsKey: "threatWords", table: THREAT_SEEDS,
    hint: "Three words to spark an idea: who or what, how, and why.",
    rerender
  }));

  // Kicker — what happened just before the Journey. A finished event, so one roll, not seeds.
  const kickerInput = el("input", { value: draft.kicker || "", oninput: (e) => { draft.kicker = e.target.value; } });
  wrap.append(el("div", { class: "field" },
    el("label", {}, "Why now? (the Kicker)"),
    kickerInput,
    el("div", { class: "card-row", style: "margin-top:6px" },
      el("span", { class: "faint" }, "The thing that put you on the road now, rather than next year"),
      el("button", {
        class: "btn", "aria-label": "Roll a reason",
        onclick: () => { draft.kicker = fromD100(KICKERS); rerender(); }
      }, "Roll a reason"))));

  const journey = getJourney();
  wrap.append(el("div", { class: "card" },
    el("h3", {}, "The Journey"),
    journey
      ? el("div", {}, el("p", {}, journey.destination || "Destination not set"),
          el("p", { class: "faint" }, `${journey.vehicle?.name || "No vehicle"} · ${journey.sharedItems?.length || 0} shared items`),
          el("a", { class: "btn", href: "#/journey" }, "Edit the Journey"))
      : el("div", {}, el("p", { class: "faint" }, "No Journey yet. The group shares one Destination, one vehicle and three items."),
          el("a", { class: "btn", href: "#/journey" }, "Set up the Journey"))));
  return wrap;
}

/** A free-text field with a d100 seed roller beneath it. */
function seedField({ label, key, wordsKey, table, hint, rerender }) {
  const input = el("input", { value: draft[key] || "", oninput: (e) => { draft[key] = e.target.value; } });
  const words = draft[wordsKey] || [];
  return el("div", { class: "field" },
    el("label", {}, label),
    input,
    el("div", { class: "card-row", style: "margin-top:6px" },
      el("span", { class: "faint" }, words.length ? words.join(" · ") : hint),
      el("button", {
        class: "btn", "aria-label": `Roll seeds for ${label}`,
        onclick: () => { draft[wordsKey] = formatSeeds(rollSeeds(table, SEED_ROLLS)).split(" · "); rerender(); }
      }, "Roll 3 words")));
}

// ------------------------------------------------------------------- step: review
function stepReview() {
  const attrs = filledAttributes();
  const ch = { attributes: attrs, talents: draft.talents, archetype: draft.archetype };
  const row = (k, v) => el("div", { class: "card-row" }, el("span", { class: "faint" }, k), el("span", { class: "mono" }, v));
  return el("div", {},
    el("div", { class: "card" },
      el("h3", {}, draft.name || "Unnamed"),
      el("p", { class: "faint" }, ARCHETYPES.find((a) => a.id === draft.archetype)?.name || ""),
      ...ATTRIBUTES.map((a) => row(a.label, attrs[a.id])),
      row("Health", maxHealth(ch)), row("Hope", maxHope(ch)),
      isDronePilot(draft) ? row("Bliss", "not tracked") : null),
    el("div", { class: "card" },
      el("h3", {}, "Talents"),
      el("p", {}, draft.talents.map((id) => findTalent(id)?.name).join(", ") || "None")),
    el("div", { class: "card" },
      el("h3", {}, "Dream"), el("p", {}, draft.dream || "—"),
      el("h3", {}, "Flaw"), el("p", {}, draft.flaw || "—")),
    el("p", { class: "faint" }, "Tension with the other Travelers is set once more than one exists — start at 1 toward one or two of the others."));
}

// -------------------------------------------------------------------- validation
function problems() {
  const out = [];
  const step = STEPS[draft.step];
  if (step === "archetype" && !draft.archetype) out.push("Choose an archetype.");
  if (step === "attributes") {
    if (Object.values(draft.attributes).some((v) => v == null)) out.push("Assign all four attributes.");
    else if (draft.method === "buy" && attributeTotal({ attributes: filledAttributes() }) !== POINT_BUY_TOTAL)
      out.push(`Distribute exactly ${POINT_BUY_TOTAL} points.`);
  }
  if (step === "talents" && draft.talents.length !== talentAllowance())
    out.push(`Choose ${talentAllowance()} talent${talentAllowance() > 1 ? "s" : ""}.`);
  if (step === "identity") {
    // All of it at once: naming only the first made a name look like all that was missing.
    const missing = [!draft.name.trim() && "a name", !draft.dream.trim() && "a Dream", !draft.flaw.trim() && "a Flaw"].filter(Boolean);
    if (missing.length) out.push(`Still needed: ${missing.join(", ")}.`);
  }
  return out;
}

/** Next and its reason follow the typing: they waited until the field lost the cursor. */
function refreshBar() {
  const issue = problems()[0] || "";
  const next = document.querySelector("#screen .actionbar .btn-primary");
  const note = document.querySelector("#screen .actionbar .actionbar-note");
  if (next) next.disabled = !!issue;
  if (note) { note.textContent = issue; note.hidden = !issue; }
}

// ------------------------------------------------------------------------ screen
export function wizardScreen() {
  if (!draft) draft = keptDraft() || blankDraft();
  const host = el("div");
  const rerender = () => host.replaceChildren(build(rerender));
  host.append(build(rerender));
  return host;
}

const STEP_ICON = { archetype: "traveler", attributes: "dice", talents: "star", identity: "info",
  gear: "pack", journey: "road", review: "book" };

function build(rerender) {
  keepDraft();
  const step = STEPS[draft.step];
  const titles = {
    archetype: "Archetype", attributes: "Attributes", talents: "Talents",
    identity: "Who you are", gear: "Gear", journey: "The road ahead", review: "Review"
  };
  const body = {
    archetype: stepArchetype, attributes: stepAttributes, talents: stepTalents,
    identity: stepIdentity, gear: stepGear, journey: stepJourney, review: stepReview
  }[step](rerender);

  const issues = problems();
  // Each screen asks one thing, large, the way a person across the table would ask it.
  const questions = {
    archetype: "Who were you, before everything fell apart?",
    attributes: "How strong, how quick, how sharp, how warm?",
    talents: "What are you good at?",
    identity: "What is your name, and what do you want?",
    gear: "What did you bring?",
    journey: "What are you driving toward?",
    review: "Is this you?"
  };
  const wrap = el("div", {},
    el("h1", {}, titles[step]),
    // The seven steps as a track: done, here, still to come.
    // Each mark says which step it is, so the track reads as a list of the seven steps rather
    // than seven unexplained icons.
    el("ol", { class: "stepper-track", "aria-label": `Step ${draft.step + 1} of ${STEPS.length}: ${titles[step]}` },
      ...STEPS.map((id, i) => el("li", {
        class: i < draft.step ? "is-done" : i === draft.step ? "is-here" : "", title: titles[id],
        "aria-current": i === draft.step ? "step" : null
      }, icon(STEP_ICON[id] || "info", { size: 16 }),
        el("span", { class: "sr-only" }, `${i + 1}. ${titles[id]}${i < draft.step ? " (done)" : i === draft.step ? " (you are here)" : ""}`)))),
    // Seven screens of choices from a game you may not have read. Say what the whole thing
    // is for, once, at the top of every step.
    explain("Seven screens make one Traveler. Nothing here is permanent and nothing has to be invented: every field has a roll button, so you can put the whole character together by tapping if you would rather find out who this Traveler is than decide it. If you want to start playing this minute, tap the ready-made Traveler button on the first screen instead — the book's four ready-made Travelers, complete."),
    el("p", { class: "ritual-q" }, questions[step]),
    // The fastest way in sits above the archetypes, not under four screens of them.
    draft.step === 0
      ? el("button", { class: "btn btn-block", "data-bot": "pregen-open", onclick: choosePregen }, "In a hurry? Use a ready-made Traveler")
      : null,
    body);

  // Seven steps, and Next sat below the content of each one.
  wrap.append(...actionBar({
    // A greyed Next with no reason is a dead end: while it is off, the bar says what is missing.
    note: issues[0] || null,
    lead: el("span", { class: "pool" }, `${draft.step + 1}/${STEPS.length}`, el("small", {}, titles[step])),
    children: [
      draft.step > 0 ? el("button", { class: "btn", onclick: () => { draft.step--; rerender(); } }, "Back") : null,
      draft.step < STEPS.length - 1
        ? el("button", { class: "btn btn-primary", disabled: issues.length > 0, onclick: () => { draft.step++; rerender(); } }, "Next")
        : el("button", { class: "btn btn-primary", onclick: finish }, "Create Traveler")
    ]
  }));
  return wrap;
}

function finish() {
  const ch = {
    id: draft.id, name: draft.name.trim(), archetype: draft.archetype, gender: genderOf(draft),
    attributes: filledAttributes(), talents: draft.talents,
    dream: draft.dream, flaw: draft.flaw, song: draft.song, description: draft.description,
    descriptorWords: draft.descriptorWords || [],
    goalWords: draft.goalWords || [], threatWords: draft.threatWords || [],
    kicker: draft.kicker || "",
    neurocaster: draft.neurocaster, personalItem: draft.personalItem,
    goal: draft.goal, threat: draft.threat,
    inventory: { items: draft.personalItem ? [{ name: draft.personalItem }] : [], cash: draft.cash || 0 },
    conditions: [], tension: {}, createdAt: Date.now()
  };
  saveCharacter(ch);
  dropDraft();
  showToast("Traveler created.");
  location.hash = "#/home";
}

async function choosePregen() {
  const body = el("ul", { class: "list" });
  // One archetype per group: a ready-made Traveler whose archetype is taken cannot be
  // picked, so it says so and sits at the bottom instead of failing on the tap.
  const taken = takenArchetypes();
  const order = [...PREGENS].sort((a, b) => taken.has(a.archetype) - taken.has(b.archetype));
  for (const p of order) {
    const used = taken.has(p.archetype);
    // The book prints each one with a paired name — either half can play it. The card is
    // just the person; the two buttons are the choice, in the order the book names them,
    // and the choice also fixes every pronoun the app will write.
    const first = (p.name.split("/")[0] || "").trim().split(" ")[0];
    const halves = [...GENDERS].sort((a, b) =>
      (pregenName(p, b.id).startsWith(first) ? 1 : 0) - (pregenName(p, a.id).startsWith(first) ? 1 : 0));
    body.append(el("li", { class: "pregen" + (used ? " is-used" : "") },
      el("div", { class: "card-row" }, el("strong", {}, p.name),
        el("span", { class: "faint mono", title: "Health / Hope" }, used ? "Already in the group" : `Health ${p.health} · Hope ${p.hope}`)),
      el("div", { class: "faint" }, p.blurb),
      el("div", { class: "btn-grid pregen-pick" },
        ...halves.map((g) => el("button", {
          class: "btn", disabled: used, "data-bot": "pregen-pick", "data-bot-pregen": p.id, "data-bot-archetype": p.archetype, "data-bot-gender": g.id,
          onclick: () => { instantiatePregen(p, g.id); dismissModal(false); }
        }, `Play ${pregenName(p, g.id).replace(/ \S+$/, "")}`, el("small", {}, ` · ${g.id === "male" ? "he" : "she"}`))))));
  }
  await modal({ title: "Pre-made Travelers", body, actions: [{ label: "Cancel", value: false }] });
}

/** The book prints both halves; which half is which varies by pregen, so the data says. */
const pregenName = (p, gender) => p.names?.[gender] || resolvePairedName(p.name, gender);

function instantiatePregen(p, gender = DEFAULT_GENDER) {
  const taken = takenArchetypes();
  if (taken.has(p.archetype)) { showToast("Someone in the group already has that archetype.", "danger"); return; }
  const name = pregenName(p, gender);
  saveCharacter({
    id: uid(), name, archetype: p.archetype, gender,
    attributes: { strength: p.strength, agility: p.agility, wits: p.wits, empathy: p.empathy },
    talents: p.talents, dream: p.dream, flaw: p.flaw, song: p.favoriteSong,
    description: p.blurb, neurocaster: p.neurocaster,
    inventory: { items: (p.gear || []).map((g) => ({ name: g })), cash: 0 },
    conditions: [], tension: {}, fromPregen: p.id, createdAt: Date.now()
  });
  dropDraft();
  showToast(`${name} joins the Journey.`);
  location.hash = "#/home";
}

onReset(() => { draft = null; });   // the kept draft is keyed to its Journey, so it waits there

// ============================================================ Journey / vehicle
// The group entity: one Destination, one vehicle, three shared items (p.62).
const ROAD_VEHICLES = ["motorcycle", "dirtBike", "car2wd", "car4wd", "pickup", "van", "lightTruck", "heavyTruck", "bus"];

export function journeyScreen() {
  const host = el("div");
  const rerender = () => host.replaceChildren(buildJourney(rerender));
  host.append(buildJourney(rerender));
  return host;
}

/**
 * The Journey drawn as a road: Stops played, the one you are at, the ones the chosen
 * length still promises, with the starting point and destination under its two ends.
 */
export function routeCard(j) {
  const stops = listStops();
  const current = activeStop();
  const length = JOURNEY_LENGTH.find((l) => l.id === j?.length);
  const played = stops.filter((st) => st.resolved || st.left).length;
  return el("div", { class: "route-card" },
    routeStrip({ planned: length ? length.stops[0] : 0, played, current: !!(current && !current.resolved) }),
    el("div", { class: "route-ends" },
      el("span", {}, j?.start || "—"), el("span", {}, j?.destination || "—")));
}

/**
 * The Journey as a road map, read bottom to top like the road ahead: where you set out, the
 * Stops behind you, the one you are at (the car sits there), what the length still promises,
 * the rolled sights between them, and the destination flag at the top.
 */
function roadMap(j) {
  const stops = listStops();
  const current = activeStop();
  const length = JOURNEY_LENGTH.find((l) => l.id === j?.length);
  const resolved = stops.filter((st) => st.resolved || st.left);
  const planned = Math.max(length ? length.stops[0] : 0, resolved.length + (current && !current.resolved ? 1 : 0));
  const features = j?.routeFeatures || [];
  const seen = j?.director?.routeSeen || 0;
  const rows = [];   // bottom-up, reversed at the end
  const pin = (kind, label, sub = null, extra = null) =>
    rows.push(el("li", { class: `rm-${kind}` }, el("span", { class: "rm-mark", "aria-hidden": "true" }, extra),
      el("span", { class: "rm-text" }, el("span", { class: "rm-label" }, label), sub ? el("span", { class: "rm-sub" }, sub) : null)));
  const car = () => icon("car", { size: 18 });

  pin("start", j?.start || "Somewhere to start from", "Set out from", !resolved.length && !(current && !current.resolved) ? car() : null);
  let f = 0;
  const sight = () => {
    if (f >= features.length) return;
    pin(f < seen ? "sight is-passed" : "sight", features[f], f < seen ? "Passed" : "On the road");
    f += 1;
  };
  for (const st of resolved) { sight(); pin("stop is-done", st.name || "A Stop", "Behind you"); }
  if (current && !current.resolved) { sight(); pin("stop is-here", current.name || "A Stop", "You are here", car()); }
  else if (resolved.length) rows[rows.length - 1].append(el("span", { class: "rm-car" }, car()));
  for (let i = resolved.length + (current && !current.resolved ? 1 : 0); i < planned; i++) { sight(); pin("stop", `Stop ${i + 1}`, "Ahead"); }
  while (f < features.length) sight();
  if (!planned && !features.length) pin("stop", "The road ahead", "Choose a length to see the Stops");
  pin("end", j?.destination || "Somewhere to get to", length ? `${length.label} · ${length.stops[0] === length.stops[1] ? `${length.stops[0]} Stop${length.stops[0] === 1 ? "" : "s"}` : `${length.stops[0]}–${length.stops[1]} Stops`}` : "Destination", icon("flag", { size: 18 }));
  return el("ol", { class: "roadmap", "aria-label": "The road, from where you set out to where you are going", reversed: true }, ...rows.reverse());
}

function buildJourney(rerender) {
  const j = getJourney() || { destination: "", route: "", stops: null, vehicle: null, sharedItems: [], fuel: null };
  const save = (patch) => { saveJourney({ ...j, ...patch }); rerender(); };

  const wrap = el("div", {}, el("h1", {}, "The Journey"));
  wrap.append(explain("The group's shared entity: where you are going, what you are driving, and the three items in the back. Destination rolls a place and a reason together. Fuel starts at half a tank — running dry is a Blocker in its own right."));

  // Start and Destination. The book's only destination table is the Chapter 8 D6;
  // the d100 place and purpose tables are house aids that fill the rest.
  const startInput = el("input", { value: j.start || "", onchange: (e) => save({ start: e.target.value }) });
  const destInput = el("input", { value: j.destination || "", onchange: (e) => save({ destination: e.target.value }) });

  wrap.append(el("div", { class: "card roadmap-card" }, roadMap(j)));
  // The plan folds away once it is made: start, destination and length all chosen.
  const planned = !!(j.start && j.destination && j.length);
  const plan = el("details", { class: "card phase-fold plan-fold" }, el("summary", {}, "Plan the road"));
  plan.open = !planned;
  wrap.append(add(plan,
    el("div", { class: "field" }, el("label", {}, "Starting point"),
      el("div", { class: "card-row" }, startInput,
        el("button", { class: "btn", "aria-label": "Roll a starting point", onclick: () => save({ start: fromD100(JOURNEY_PLACES) }) }, "Roll a place"))),

    el("div", { class: "field" }, el("label", {}, "Destination"),
      el("div", { class: "card-row" }, destInput,
        el("button", {
          class: "btn", "aria-label": "Roll a destination",
          onclick: () => save({ destination: `${fromD100(JOURNEY_PLACES)} — ${fromD100(JOURNEY_PURPOSE)}` })
        }, "Roll a place")),
      el("div", { class: "card-row", style: "margin-top:6px" },
        el("span", { class: "faint" }, "Or the book's own D6"),
        el("button", {
          class: "btn", "aria-label": "Roll the book's destination table",
          onclick: () => save({ destination: SOLO_DESTINATIONS[d6() - 1] })
        }, "D6"))),

    el("div", { class: "field" }, el("label", {}, "Length"),
      el("select", { onchange: (e) => save({ length: e.target.value }) },
        el("option", { value: "" }, "How many Stops?"),
        ...JOURNEY_LENGTH.map((l) => el("option", { value: l.id, selected: j.length === l.id },
          `${l.label} — ${l.stops[0] === l.stops[1] ? `${l.stops[0]} Stop${l.stops[0] === 1 ? "" : "s"}` : `${l.stops[0]}–${l.stops[1]} Stops`}`)))),

    el("div", { class: "field" }, el("label", {}, "Route notes"),
      el("input", { value: j.route || "", onchange: (e) => save({ route: e.target.value }) }),
      el("div", { class: "card-row", style: "margin-top:6px" },
        el("span", { class: "faint" }, "What lies between the Stops"),
        el("button", {
          // A new road starts from its first feature.
          class: "btn", onclick: () => save({ routeFeatures: pickDistinct(ROUTE_FEATURES, JOURNEY_ROLLS.routeFeatures), ...(j.director ? { director: { ...j.director, routeSeen: 0 } } : {}) })
        }, (j.routeFeatures || []).length ? "Roll again" : "Roll 3")),
      // The rolled road, listed where it was rolled, and said plainly where it goes next:
      // Play's road scenes pass these, in this order, before drawing any others.
      (j.routeFeatures || []).length
        ? el("div", { class: "rolled-list" },
            el("ol", {}, ...j.routeFeatures.map((f) => el("li", {}, f))),
            el("p", { class: "faint" }, "Play drives you past these, in this order, when you are on the road."))
        : null)));

  // vehicle
  const vehicleCard = el("div", { class: "card" }, el("h3", {}, "Vehicle"));
  if (j.vehicle) {
    const v = j.vehicle;
    const fuel = j.fuel ?? Math.round(FUEL.tankGallons * FUEL.startingFraction);
    add(vehicleCard,
      el("div", { class: "art-row" }, vehicleArt(v, { hull: j.hull ?? v.hull, max: v.hull }), fuelDial(fuel, FUEL.tankGallons)),
      el("div", { class: "card-row" }, el("strong", {}, v.label || v.name), el("span", { class: "faint mono" }, `Hull ${v.hull}`)),
      el("div", { class: "faint" }, `Passengers ${v.passengers ?? "—"} · Maneuverability ${v.maneuverability >= 0 ? "+" : ""}${v.maneuverability ?? "—"} · Speed ${v.speed} · Armor ${v.armor}`),
      v.traits?.length ? el("p", { class: "faint" }, "Traits: " + v.traits.map((t) => t.name).join(", ")) : null,
      el("div", { class: "card-row", style: "margin-top:6px" },
        el("span", { class: "faint" }, "What it looks like, how it smells inside"),
        el("button", {
          class: "btn", onclick: () => save({ vehicleDetails: pickDistinct(VEHICLE_DETAILS, JOURNEY_ROLLS.vehicleDetails) })
        }, (j.vehicleDetails || []).length ? "Roll again" : "Roll 3")),
      (j.vehicleDetails || []).length
        ? el("div", { class: "rolled-list" },
            el("ul", {}, ...j.vehicleDetails.map((f) => el("li", {}, f))),
            el("p", { class: "faint" }, "Play opens each session with one of these."))
        : null,
      el("div", { class: "card-row", style: "margin-top:8px" },
        el("span", { class: "faint" }, `Fuel ${fuel} / ${FUEL.tankGallons} gal`),
        el("button", { class: "btn", onclick: () => save({ vehicle: null }) }, "Change")),
      fuelRow(j, fuel, save),
      related([["#/driving", "Driving", "car"], ["#/time", "Time", "clock"]]));
  } else {
    const select = el("select", { "aria-label": "Vehicle" },
      el("option", { value: "" }, "Choose a vehicle…"),
      ...VEHICLES.map((v) => el("option", { value: v.id }, `${v.name}${v.price ? ` — $${v.price.toLocaleString()}` : ""}`)));
    vehicleCard.append(el("div", { class: "field" }, select),
      el("button", {
        class: "btn btn-block",
        onclick: () => {
          const base = VEHICLES.find((v) => v.id === select.value);
          if (!base) { showToast("Pick a vehicle first."); return; }
          const trait = rollTrait();
          save({
            vehicle: { ...base, label: base.name, traits: [trait], ...applyTrait(base, trait) },
            fuel: Math.round(FUEL.tankGallons * FUEL.startingFraction),
            // A new vehicle starts whole: the old one's damage and chase do not carry over.
            hull: null, maneuverability: null, componentHits: 0, chase: null
          });
        }
      }, "Take this one (rolls one trait)"));
  }
  wrap.append(vehicleCard);

  // shared items
  const itemsCard = el("div", { class: "card" }, el("h3", {}, `Shared items (${(j.sharedItems || []).length}/3)`));
  const list = el("ul", { class: "list" });
  for (const item of j.sharedItems || []) {
    list.append(el("li", {}, el("div", { style: "padding:10px 4px" },
      el("div", { class: "card-row" }, el("span", { class: "item-name" }, el("span", { class: "item-icon" }, icon(gearIcon(item.name), { size: 20 })), el("strong", {}, item.name)),
        el("button", { class: "btn", onclick: () => save({ sharedItems: j.sharedItems.filter((x) => x !== item) }) }, "Drop")))));
  }
  itemsCard.append(list);
  if ((j.sharedItems || []).length < 3) {
    const itemSelect = el("select", { "aria-label": "Shared item" },
      el("option", { value: "" }, "Choose an item…"),
      ...SHARED_ITEMS.map((i) => el("option", { value: i.roll }, `${i.roll} · ${i.name}`)));
    itemsCard.append(el("div", { class: "field" }, itemSelect),
      el("div", { class: "btn-row" },
        el("button", {
          class: "btn", onclick: () => {
            const item = SHARED_ITEMS.find((i) => i.roll === +itemSelect.value);
            if (!item) { showToast("Choose an item first."); return; }
            save({ sharedItems: [...(j.sharedItems || []), item] });
          }
        }, "Add"),
        el("button", {
          class: "btn", onclick: () => {
            const item = pick(SHARED_ITEMS);
            save({ sharedItems: [...(j.sharedItems || []), item] });
          }
        }, "Roll D66")));
  }
  wrap.append(itemsCard);

  // The Journey is a form you fill in over a few minutes, so what it needs is a running
  // statement of what is still missing and one way out — both pinned, not at the bottom
  // of a page that grows every time you roll something.
  const living = () => listCharacters().filter((c) => !c.state?.dead).length;
  const missing = [!j.destination && "a destination", !j.vehicle && "a vehicle",
    (j.sharedItems || []).length < 3 && `${3 - (j.sharedItems || []).length} more shared items`].filter(Boolean);
  // Someone who does not know what a good destination or vehicle is should not have to
  // decide: one tap rolls every empty field with the same tables the buttons above use.
  const rollRest = () => {
    const patch = {};
    if (!j.start) patch.start = fromD100(JOURNEY_PLACES);
    // No length chosen: a short Journey, two to four Stops — enough to finish one.
    if (!j.length) patch.length = "short";
    if (!j.destination) {
      // Not back to where the trip starts.
      const from = patch.start || j.start;
      let to = fromD100(JOURNEY_PLACES);
      for (let i = 0; i < 20 && to === from; i++) to = fromD100(JOURNEY_PLACES);
      patch.destination = `${to} — ${fromD100(JOURNEY_PURPOSE)}`;
    }
    if (!j.vehicle) {
      // A road trip, rolled: a motor vehicle that drives on roads. Boats, aircraft, horses and
      // bicycles stay choosable by hand, never handed out by the dice.
      // Passengers do not include the driver (transcript :6970): everybody has to fit.
      const base = pick(VEHICLES.filter((v) => ROAD_VEHICLES.includes(v.id) && (v.passengers ?? 0) + 1 >= living()));
      const trait = rollTrait();
      Object.assign(patch, { vehicle: { ...base, label: base.name, traits: [trait], ...applyTrait(base, trait) },
        fuel: Math.round(FUEL.tankGallons * FUEL.startingFraction), hull: null, maneuverability: null, componentHits: 0, chase: null });
    }
    const items = [...(j.sharedItems || [])];
    let guard = 0;
    while (items.length < 3 && guard++ < 100) {
      const item = pick(SHARED_ITEMS);
      if (!items.some((x) => x.roll === item.roll)) items.push(item);
    }
    patch.sharedItems = items;
    save(patch);
    haptic("roll");
  };
  wrap.append(...actionBar({
    note: missing.length ? `Still needs ${missing.join(", ").replace(/, ([^,]*)$/, " and $1")}. “Roll the rest” fills in all of it.` : null,
    lead: missing.length ? null : el("span", { class: "faint" }, "Ready to set out"),
    children: missing.length
      ? [el("button", { class: "btn btn-primary", onclick: rollRest }, "Roll the rest"),
         el("a", { class: "btn", href: listCharacters().length ? "#/session" : "#/home" }, "Done")]
      : [el("a", { class: "btn btn-primary", href: listCharacters().length ? "#/session" : "#/home" }, "Done")]
  }));
  return wrap;
}

/** N distinct rows from a d100 table. */
export function pickDistinct(table, count) {
  const picked = new Set();
  let guard = 0;
  while (picked.size < Math.min(count, table.length) && guard++ < 500) picked.add(fromD100(table));
  return [...picked];
}

function rollTrait() {
  const roll = (d6() * 10) + d6();
  return VEHICLE_TRAITS.find((t) => roll >= t.range[0] && roll <= t.range[1]) || VEHICLE_TRAITS[0];
}

function applyTrait(base, trait) {
  const e = trait.effect || {};
  const out = {};
  for (const key of ["speed", "passengers", "hull", "maneuverability", "armor"]) {
    if (typeof e[key] === "number") {
      const floor = key === "armor" ? 0 : key === "hull" ? 1 : key === "maneuverability" ? 1 : 0;
      out[key] = Math.max(floor, (base[key] ?? 0) + e[key]);
    }
  }
  return out;
}

// ------------------------------------------------------------------- Tension
export function tensionScreen() {
  const host = el("div");
  const rerender = () => host.replaceChildren(buildTension(rerender));
  host.append(buildTension(rerender));
  return host;
}

function buildTension(rerender) {
  // Read fresh every time. The list used to be captured once when the screen opened, so a
  // second change wrote back the first Traveler's stale Tension and silently undid it.
  const chars = listCharacters();
  const wrap = el("div", {}, el("h1", {}, "Tension"));
  wrap.append(explain("What each Traveler feels toward each other Traveler, from 0 to 2. It is asymmetric on purpose — you can resent someone who thinks you are friends. It adds dice when you two are opposed, and talking it down is how Hope comes back."));
  if (chars.length < 2) {
    wrap.append(el("div", { class: "empty card" },
      el("p", {}, "Tension needs at least two Travelers. It runs between people, not inside one."),
      el("a", { class: "btn btn-primary", href: "#/create" }, "Create another Traveler")));
    return wrap;
  }
  const setTension = (fromId, toId, n) => {
    const from = getCharacter(fromId);
    if (!from) return;
    saveCharacter({ ...from, tension: { ...(from.tension || {}), [toId]: n } });
    rerender();
  };
  wrap.append(el("p", { class: "faint" }, "What is left unsaid between two people: 0 is nothing, 2 is the most. When the two clash, it adds dice. Talking it through lowers it and gives Hope back. High is not bad: it gives more to talk through. Each side has a number of its own."));
  // The whole matrix at a glance: an arrow from each Traveler to each other, heavier and
  // redder as it climbs. Tap an arrow to step it.
  wrap.append(el("div", { class: "card" }, tensionGraph(chars, setTension),
    // Talking it down happens on the Time screen; that is where these numbers fall.
    related([["#/time", "Time", "clock"]])));
  for (const from of chars) {
    const card = el("div", { class: "card" },
      el("a", { class: "face-head", href: `#/sheet/${from.id}` }, portrait(from, { size: 36, frame: false }), el("h3", {}, from.name || "Unnamed")));
    for (const to of chars) {
      if (to.id === from.id) continue;
      const value = from.tension?.[to.id] ?? 0;
      card.append(el("div", { class: "card-row", style: "margin:6px 0",
        "data-bot": "tension", "data-bot-from": from.id, "data-bot-to": to.id, "data-bot-value": value },
        el("span", {}, `toward ${to.name || "Unnamed"}`),
        el("div", { class: "seg", role: "group", "aria-label": `Tension toward ${to.name || "Unnamed"}` },
          ...[0, 1, 2].map((n) => el("button", {
            class: "seg-item" + (value === n ? " is-on" : ""),
            "aria-pressed": value === n ? "true" : "false",
            "aria-label": `${from.name} tension ${n} toward ${to.name}`,
            "data-bot": "tension-set", "data-bot-from": from.id, "data-bot-to": to.id, "data-bot-n": n,
            onclick: () => setTension(from.id, to.id, n)
          }, n)))));
    }
    card.append(el("p", { class: "faint" }, TENSION.labels[Math.max(...Object.values(from.tension || { x: 0 }))] || TENSION.labels[0]));
    wrap.append(card);
  }
  // The book's starting rule, done for you: each Traveler at 1 toward one or two of the
  // others (never more than there are), 0 toward the rest.
  const rollStart = () => {
    for (const from of listCharacters()) {
      const others = shuffle(chars.filter((c) => c.id !== from.id));
      const count = Math.min(others.length, d6() <= 3 ? 1 : 2);
      const tension = Object.fromEntries(others.map((c, i) => [c.id, i < count ? 1 : 0]));
      saveCharacter({ ...getCharacter(from.id), tension });
    }
    haptic("roll");
    rerender();
  };
  const anySet = chars.some((c) => Object.values(c.tension || {}).some((v) => v > 0));
  wrap.append(...actionBar({
    lead: el("span", { class: "faint" }, anySet ? "Tension is set" : "Nobody feels anything yet"),
    children: anySet
      ? [el("button", { class: "btn", onclick: rollStart }, "Roll it again"),
         el("a", { class: "btn btn-primary", href: listCharacters().length ? "#/session" : "#/home" }, "Done")]
      : [el("button", { class: "btn btn-primary", "data-bot": "tension-roll", onclick: rollStart }, "Roll starting Tension")]
  }));
  return wrap;
}

/**
 * Fuel only ever went down: Time burns it, and nothing put it back. Gasoline is on the
 * gear list at a price per gallon, and a jerrycan among the shared items holds five.
 */
function fuelRow(j, fuel, save) {
  const room = FUEL.tankGallons - fuel;
  const gas = GEAR.find((g) => g.id === "gasoline");
  const can = (j.sharedItems || []).findIndex((i) => i.fuelGallons > 0);
  const payers = listCharacters().filter((c) => !c.state?.dead && usesCash(c));
  return el("div", { class: "btn-row" },
    room > 0 && payers.length ? el("button", {
      class: "btn", onclick: async () => {
        const who = el("select", { "aria-label": "Who pays" },
          ...payers.map((c) => el("option", { value: c.id }, `${c.name || "Unnamed"} — $${c.inventory?.cash ?? 0}`)),
          // Gas won in the story (siphoned, given, traded) had no way into the tank.
          el("option", { value: "__found" }, "Nobody — we found it in the story"));
        const gallons = el("input", { type: "number", min: "1", max: String(room), value: String(room), "aria-label": "Gallons" });
        const ok = await modal({
          title: "Fill up",
          body: el("div", {},
            el("p", { class: "faint" }, `$${gas.price} a gallon. The tank has room for ${room}.`),
            el("div", { class: "field" }, el("label", {}, "Gallons"), gallons),
            el("div", { class: "field" }, el("label", {}, "Who pays"), who)),
          actions: [{ label: "Fill up", value: true, class: "btn-primary" }, { label: "Cancel", value: false }]
        });
        if (!ok) return;
        const n = clamp(Math.floor(Number(gallons.value) || 0), 0, room);
        if (n && who.value === "__found") { save({ fuel: fuel + n }); showToast(`${n} gallons in the tank.`); return; }
        const payer = getCharacter(who.value);
        const cost = n * gas.price;
        if (!n) return;
        if ((payer.inventory?.cash ?? 0) < cost) { showToast(`Not enough money — $${cost} is needed.`, "danger"); return; }
        saveCharacter({ ...payer, inventory: { ...payer.inventory, cash: payer.inventory.cash - cost } });
        save({ fuel: fuel + n });
        showToast(`${n} gallons for $${cost}.`);
      }
    }, "Fill up") : null,
    room > 0 && can >= 0 ? el("button", {
      class: "btn", onclick: () => {
        const item = j.sharedItems[can];
        const n = Math.min(room, item.fuelGallons);
        const items = j.sharedItems.map((x, i) => (i === can ? { ...x, fuelGallons: x.fuelGallons - n } : x));
        save({ fuel: fuel + n, sharedItems: items });
        showToast(`${n} gallons from the ${item.name.toLowerCase()}.`);
      }
    }, "Pour in the jerrycan") : null);
}
