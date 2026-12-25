// The live character sheet and the persistent vitals header (Phase 2).
import { $, el, clamp, die } from "./core.js";
import { ATTRIBUTES, ARCHETYPES, NEUROCASTERS, TENSION } from "../data.js";
import { GEAR, SURGERY, SERVICES } from "../data-tables.js";
import { BODY_ARMOR } from "../data.js";
import { maxHealth, maxHope, isDronePilot, tracksBliss, usesCash, canRallyAlone } from "./derived.js";
import { getCharacter, saveCharacter, deleteCharacter, listCharacters, getJourney } from "./store.js";
import { talent as findTalent, rule, service } from "./rules.js";
import { describeTalent } from "./wizard.js";
import { diceRow, showToast, modal, promptModal, confirmModal, explain, dismissModal, moreMenu, haptic, related, odometer } from "./ui.js";
import { undoLast } from "./store.js";
import { helmetGraphic, archetypeGlyph, ringDial, portrait } from "./graphics.js";
import { syncVignette } from "./scene.js";
import { icon, gearIcon } from "./icons.js";
import { GENDERS, genderOf, subj, Subj, obj, poss } from "./pronouns.js";

// ---------------------------------------------------------------- vitals header
/**
 * The bar that follows you around the app.
 *
 * `onSwitch` is how a screen says "I can show a different Traveler without navigating" —
 * the dice screen passes one. Without it, switching goes to that Traveler's sheet. Solo
 * play runs two to four Travelers and every screen had its own select; this is the one
 * control that is always on screen.
 */
let lastShown = null;      // what the bar showed last time, so a change can flash
let lastOpts = {};

/**
 * Test tags for the play bots (bots/adapters/electricstate): the numbers a referee reads,
 * as invisible data-bot-* attributes. They change nothing anyone sees.
 */
function botReadings(node, name, ch, { health, hMax, hope, pMax, bliss, perm, lost }) {
  Object.assign(node.dataset, {
    bot: name, botWho: ch.id, botName: ch.name || "", botHealth: health, botHealthmax: hMax, botHope: hope, botHopemax: pMax,
    botBliss: bliss, botPerm: perm, botTracksbliss: tracksBliss(ch) ? "1" : "0", botLost: lost ? "1" : "0",
    botDrone: isDronePilot(ch) ? "1" : "0", botTalents: (ch.talents || []).join(" "),
    botConditions: (ch.conditions || []).map((c) => c.kind || c.id).join(" "),
    botSick: (ch.conditions || []).some((c) => c.kind === "disease" || (c.effects || []).some((e) => e.rule === "disease")) ? "1" : "0",
    botNohopetension: (ch.conditions || []).some((c) => (c.effects || []).some((e) => e.rule === "noHopeFromTension")) ? "1" : "0",
    botHungry: ch.state?.flags?.hungry ? "1" : "0", botCold: ch.state?.flags?.cold ? "1" : "0",
    botAwake: ch.state?.flags?.shiftsAwake || 0, botSleepless: ch.state?.flags?.sleepDeprived ? "1" : "0", botDead: ch.state?.dead ? "1" : "0",
    botStr: ch.attributes.strength, botAgi: ch.attributes.agility, botWit: ch.attributes.wits, botEmp: ch.attributes.empathy
  });
}

export function renderVitals(ch, { onSwitch = null } = {}) {
  const host = $("#vitals");
  if (!host) return;
  if (!ch) { host.hidden = true; host.replaceChildren(); host.classList.remove("is-alarm"); lastShown = null; syncVignette(""); delete host.dataset.bot; return; }
  lastOpts = { onSwitch };

  const journey = getJourney();
  const hMax = maxHealth(ch), pMax = maxHope(ch);
  const health = ch.state?.health ?? hMax;
  const hope = ch.state?.hope ?? pMax;
  const bliss = ch.state?.bliss ?? 0;
  const perm = ch.state?.permanentBliss ?? 0;
  const lost = tracksBliss(ch) && bliss >= hope;

  // A tile is a reading and, for the three tracks, a way to change it where you stand:
  // tapping one opens its stepper without leaving the screen.
  const tile = (label, value, cls = "", gauge = null, kind = null) =>
    el(kind ? "button" : "div", {
      class: "vital" + (cls ? ` ${cls}` : ""), "data-kind": kind,
      ...(kind ? { "aria-label": `${label} ${value} — change`, onclick: () => quickStep(ch.id, kind) } : {})
    },
      el("span", { class: "vital-label" }, label),
      el("span", { class: "vital-value" }, odometer(value, `vital:${ch.id}:${label}`)),
      gauge);

  const tiles = [
    tile(isDronePilot(ch) ? "Hull" : "Health", `${health}/${hMax}`, health === 0 ? "is-danger" : "",
      pips(health, hMax, "health", isDronePilot(ch) ? "Hull" : "Health"), "health"),
    tile("Hope", `${hope}/${pMax}`, hope === 0 ? "is-danger" : "", pips(hope, pMax, "hope", "Hope"), "hope")
  ];
  if (tracksBliss(ch)) {
    tiles.push(tile("Bliss", perm ? `${bliss} ⌊${perm}⌋` : String(bliss), lost ? "is-danger" : "is-neuro",
      blissBar(bliss, perm, hope, pMax), "bliss"));
  }
  if (usesCash(ch)) tiles.push(tile("Cash", `$${ch.inventory?.cash ?? 0}`, "", icon("cash", { size: 16 })));
  if (journey?.vehicle) {
    // The number rolls; the unit is plain words beside it ("5g" read as a typo).
    const fuel = tile("Fuel", `${journey.fuel ?? 0}`, (journey.fuel ?? 0) <= 2 ? "is-danger" : "", icon("fuel", { size: 16 }));
    fuel.querySelector(".vital-value")?.append(el("small", { class: "vital-unit" }, " gal"));
    tiles.push(fuel);
  }

  host.replaceChildren(...[switcher(ch, onSwitch), ...tiles].filter(Boolean));
  host.hidden = false;
  botReadings(host, "vitals", ch, { health, hMax, hope, pMax, bliss, perm, lost });

  if (lost) host.append(el("div", { class: "vital is-danger is-wide" },
    el("span", { class: "vital-label" }, "Lost in the Electric State"),
    el("span", { class: "vital-value" }, "cannot disconnect")));

  // Something just got worse: the tile flashes, and the phone says so.
  if (lastShown?.id === ch.id) {
    const flash = (kind) => host.querySelector(`[data-kind="${kind}"]`)?.classList.add("flash");
    if (health < lastShown.health) flash("health");
    if (hope < lastShown.hope) flash("hope");
    if (bliss > lastShown.bliss) flash("bliss");
    if (health < lastShown.health || hope < lastShown.hope || bliss > lastShown.bliss) haptic("loss");
  }
  lastShown = { id: ch.id, health, hope, bliss };
  host.classList.toggle("is-alarm", health === 0 || hope === 0 || lost);
  syncVignette(lost ? "lost" : health === 0 ? "incap" : hope === 0 ? "breakdown" : "");
}

/** Health and Hope as pips and Bliss as its bar, small: for a roster or a party panel. */
export function miniVitals(ch) {
  const hMax = maxHealth(ch), pMax = maxHope(ch);
  const health = ch.state?.health ?? hMax, hope = ch.state?.hope ?? pMax;
  return el("span", { class: "mini-vitals" },
    pips(health, hMax, "health", isDronePilot(ch) ? "Hull" : "Health"),
    pips(hope, pMax, "hope", "Hope"),
    tracksBliss(ch) ? blissBar(ch.state?.bliss ?? 0, ch.state?.permanentBliss ?? 0, hope, pMax) : null);
}

/** One segment per point: what is left, and how much there was. */
function pips(value, max, kind, label) {
  const row = el("span", { class: `pips gauge-${kind}`, role: "meter", "aria-label": label,
    "aria-valuemin": "0", "aria-valuemax": String(max), "aria-valuenow": String(value) });
  for (let i = 0; i < max; i++) row.append(el("span", { class: "pip" + (i < value ? " on" : "") }));
  return row;
}

/** Bliss on the Hope scale: hatched floor for Permanent Bliss, a tick where Hope stands. */
function blissBar(bliss, perm, hope, pMax) {
  const scale = Math.max(pMax, bliss, 1);
  const pct = (n) => `${Math.min(100, (n / scale) * 100)}%`;
  return el("span", { class: "bliss-bar", role: "meter", "aria-label": `Bliss, against Hope ${hope}`,
    "aria-valuemin": "0", "aria-valuemax": String(scale), "aria-valuenow": String(bliss) },
    el("span", { class: "bliss-fill", style: `width:${pct(bliss)}` }),
    perm ? el("span", { class: "bliss-floor", style: `width:${pct(perm)}` }) : null,
    el("span", { class: "bliss-mark", style: `left:${pct(hope)}` }));
}

/** The stepper for one track, from the vitals bar, on whatever screen you are on. */
async function quickStep(id, kind) {
  const body = el("div");
  const draw = () => {
    const c = getCharacter(id);
    if (!c) return;
    const patch = (fn) => { const next = structuredClone(getCharacter(id)); fn(next); saveCharacter(next); haptic(); draw(); renderVitals(getCharacter(id), lastOpts); };
    body.replaceChildren(...vitalSteppers(c, patch, kind === "bliss" ? ["bliss", "permanentBliss"] : [kind]));
  };
  draw();
  const ch = getCharacter(id);
  await modal({
    title: kind === "health" ? (isDronePilot(ch) ? "Hull" : "Health") : kind === "hope" ? "Hope" : "Bliss",
    body, actions: [{ label: "Done", value: true, class: "btn-primary" }]
  });
  // The sheet shows the same numbers in its own steppers; bring it up to date.
  if (location.hash.startsWith("#/sheet/") && !document.body.classList.contains("tray-open")) {
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }
}

/** The vitals steppers, shared by the sheet and the quick stepper behind each tile. */
function vitalSteppers(ch, patch, kinds = ["health", "hope", "bliss", "permanentBliss"]) {
  const hMax = maxHealth(ch), pMax = maxHope(ch);
  const rows = {
    health: () => stepper(isDronePilot(ch) ? "Hull" : "Health", ch.state.health, hMax,
      async (v) => {
        // Tapping + on someone dying wiped the death rolls away as if nothing had happened.
        if (v > 0 && ch.state.health === 0 && !ch.state.stabilized && !isDronePilot(ch)
          && !(await confirmModal(ch.state.dead ? "Bring back the dead?" : "Skip the death rolls?",
            `${ch.name || "This Traveler"} ${ch.state.dead ? "has died" : "is dying. Death rolls, or somebody rallying, decide what happens"}. Raise Health by hand only to put a mistake right.`, "Put it right"))) return;
        patch((c) => { c.state.health = clamp(v, 0, hMax); if (v > 0 && c.state.dead) c.state.dead = false; });
      }, "health", 0, null, "At 0 you are down"),
    hope: () => stepper("Hope", ch.state.hope, pMax,
      (v) => patch((c) => { c.state.hope = clamp(v, 0, pMax); }), "hope", 0, null, "The will to go on. Pushing dice can cost it"),
    bliss: () => tracksBliss(ch)
      ? stepper("Bliss", ch.state.bliss, null,
          (v) => patch((c) => { c.state.bliss = Math.max(c.state.permanentBliss || 0, v); }), "bliss",
          ch.state.permanentBliss || 0, blissBar(ch.state.bliss ?? 0, ch.state.permanentBliss ?? 0, ch.state.hope ?? pMax, pMax), "The network's pull. Keep it below Hope")   // permanent Bliss is the floor, by rule
      : el("p", { class: "faint" }, "You are a drone: no Bliss, no hunger, no cash."),
    permanentBliss: () => tracksBliss(ch)
      ? stepper("Permanent Bliss", ch.state.permanentBliss, null,
          (v) => patch((c) => {
            c.state.permanentBliss = Math.max(0, v);
            c.state.bliss = Math.max(c.state.bliss, c.state.permanentBliss);
          }), "bliss", 0, null, "The part that never fades")
      : null
  };
  return kinds.map((k) => rows[k]()).filter(Boolean);
}

function switcher(ch, onSwitch) {
  const all = listCharacters();
  // With one Traveler the header still says whose numbers these are; it just has nowhere
  // to go, so it is a label rather than a button that would do nothing.
  if (all.length < 2) return el("div", { class: "vital-switch is-static" }, portrait(ch, { size: 22, frame: false }), ch.name || "Unnamed");
  return el("button", {
    class: "vital-switch", "aria-label": `Showing ${ch.name || "Unnamed"} — switch Traveler`,
    onclick: async () => {
      const body = el("ul", { class: "list" });
      for (const other of all) {
        body.append(el("li", {}, el("button", {
          class: "row" + (other.id === ch.id ? " is-here" : ""),
          onclick: () => {
            dismissModal(false);
            if (other.id === ch.id) return;
            if (onSwitch) onSwitch(other.id);
            else location.hash = `#/sheet/${other.id}`;
          }
        },
          el("div", { class: "card-row" },
            el("span", { class: "who" }, portrait(other, { size: 36, frame: false }), el("strong", {}, other.name || "Unnamed")),
            el("span", { class: "mono faint" },
              `${other.state?.health ?? "?"}/${maxHealth(other)} · ${other.state?.hope ?? "?"}/${maxHope(other)}`)))));
      }
      await modal({ title: "Which Traveler?", body, actions: [{ label: "Cancel", value: false }] });
    }
  }, portrait(ch, { size: 22, frame: false }), ch.name || "Unnamed");
}

export function clearVitals() { renderVitals(null); }

// --------------------------------------------------------------------- sheet
export function sheetScreen(id) {
  const host = el("div");
  const rerender = () => {
    const ch = getCharacter(id);
    renderVitals(ch);
    host.replaceChildren(ch ? build(ch, rerender) : missing());
  };
  rerender();
  return host;
}

const missing = () => el("div", { class: "empty card" },
  el("p", {}, "That Traveler is gone."), el("a", { class: "btn btn-primary", href: "#/home" }, "Back"));

function build(ch, rerender) {
  const hMax = maxHealth(ch), pMax = maxHope(ch);
  const arch = ARCHETYPES.find((a) => a.id === ch.archetype);
  const patch = (fn) => { const next = structuredClone(ch); fn(next); saveCharacter(next); rerender(); };

  // The hero band: who this is, at a glance. The archetype's mark sits large behind the
  // name, the favourite song is a cassette label, the three description words are stamped.
  const hero = el("div", { class: "hero" },
    el("span", { class: "hero-mark" }, archetypeGlyph(ch.archetype, 132)),
    // The polaroid: a face made from the Traveler's id, pinned to the corner of the band.
    el("span", { class: "hero-photo" }, portrait(ch, { size: 84 })),
    // No Back button: the tab bar and the system's own back gesture already do that.
    // Deleting lives behind ⋯, and is undoable from the toast rather than confirmed first.
    el("div", { class: "titled" },
      el("h1", {}, ch.name || "Unnamed"),
      // The roster (and New Traveler) had no way in on a phone once play began: the Traveler
      // tab opens a sheet, and the sheet's back goes to Play.
      el("a", { class: "icon-btn more-btn has-text", href: "#/home" }, icon("traveler", { size: 20 }), el("span", { class: "more-text" }, "All Travelers")),
      moreMenu([{
        label: "Delete Traveler", danger: true,
        run: () => {
          const name = ch.name || "This Traveler";
          deleteCharacter(ch.id); clearVitals(); location.hash = "#/home";
          showToast(`${name} deleted.`, "danger", { label: "Undo", run: () => { undoLast(); location.hash = `#/sheet/${ch.id}`; } });
        }
      }], "Traveler actions", { text: "Actions" })),
    arch?.name ? el("p", { class: "hero-arch" }, arch.name) : null,
    // Its own row. Sharing a line with the archetype and a song title meant the switch
    // sat somewhere different on every sheet, and dropped to a second line on the long ones.
    el("div", { class: "identity" },
      el("div", { class: "seg", role: "group", "aria-label": "Gender" },
        ...GENDERS.map((g) => el("button", {
          class: "seg-item" + (genderOf(ch) === g.id ? " is-on" : ""),
          "aria-pressed": genderOf(ch) === g.id ? "true" : "false",
          onclick: () => patch((c) => { c.gender = g.id; })
        }, g.label))),
      el("span", { class: "identity-pronouns" }, `${subj(ch)} · ${obj(ch)} · ${poss(ch)}`)),
    ch.song ? el("div", { class: "cassette" },
      el("span", { class: "cassette-reels", "aria-hidden": "true" }, el("i"), el("i")),
      el("span", { class: "cassette-label" }, ch.song)) : null,
    ch.descriptorWords?.length
      ? el("div", { class: "stamps" }, ...ch.descriptorWords.map((w) => el("span", { class: "stamp" }, w)))
      : null);

  const wrap = el("div", {}, hero,
    explain("This Traveler, all of it. Tap an attribute to roll it. Injuries and traumas cost dice on every roll automatically, and gear wears down as you push with it. Everything else is in the drawers below — each opens on its own."));

  // --- the four attributes, as the things you roll. Tap one: the dice come out with it.
  wrap.append(el("div", { class: "stat-row", id: "sec-attributes", role: "group", "aria-label": "Attributes — tap to roll" },
    ...ATTRIBUTES.map((a) => {
      const v = ch.attributes[a.id];
      return el("button", {
        class: "stat", "aria-label": `Roll ${a.label}, ${v}`, "data-bot": "sheet-attr", "data-bot-attr": a.id, "data-bot-value": v,
        onclick: async () => {
          const [{ rollAttr }, { openTray }] = await Promise.all([import("./roller.js"), import("./router.js")]);
          rollAttr(ch.id, a.id); openTray();
        }
      }, el("span", { class: "stat-label" }, a.label),
        el("span", { class: "stat-value" }, odometer(v, `stat:${ch.id}:${a.id}`)),
        el("span", { class: "attr-bar", "aria-hidden": "true" }, ...Array.from({ length: 6 }, (_, i) => el("i", { class: i < v ? "on" : "" }))));
    })));

  // --- the three tracks, side by side, clamped to their real limits
  const grid = el("div", { class: "card vital-grid" }, ...vitalSteppers(ch, patch));
  {
    const hMax = maxHealth(ch), pMax = maxHope(ch), hope = ch.state?.hope ?? pMax, bliss = ch.state?.bliss ?? 0;
    botReadings(grid, "sheet-vitals", ch, { health: ch.state?.health ?? hMax, hMax, hope, pMax, bliss,
      perm: ch.state?.permanentBliss ?? 0, lost: tracksBliss(ch) && bliss >= hope });
  }
  const notes = statusNotes(ch, hMax, pMax, rerender);
  // Down, broken or dead: what to do about it comes first, above everything else on the sheet.
  // It sat under the portrait, the attributes and the tracks, with its button off the screen.
  const urgent = !!notes && (ch.state?.dead || ch.state?.health === 0 || ch.state?.hope === 0);
  const top = el("div", { class: "sheet-now" });
  if (urgent) { top.append(notes); hero.before(top); }
  wrap.append(grid);
  if (notes && !urgent) wrap.append(notes);

  // The things you reach for mid-scene. Rally and the death roll appear only when they apply.
  // While a fight is running the sheet is a detour from it: the way back is the lit button.
  const fighting = getJourney()?.combat?.active;
  const dying = (ch.state?.health ?? 1) === 0 && !ch.state?.dead && !ch.state?.stabilized && !isDronePilot(ch);
  // Down but out of danger (stabilized at 0 Health, or broken at 0 Hope) or dead: no attribute
  // roll is allowed, so the lit button is the way on — time to come round, or back to Play.
  const dead = !!ch.state?.dead;
  const out = dead || ch.state?.hope === 0 || ((ch.state?.health ?? 1) === 0 && !isDronePilot(ch));
  if (fighting && !dead) (urgent ? top : wrap).append(el("a", { class: "btn btn-primary btn-block", href: "#/combat", style: "margin-bottom:8px" }, "Back to the fight"));
  // Stabilized but unable to come round alone: the lit button is someone rallying (on the note).
  const needsHelp = !dead && (ch.state?.health ?? 1) === 0 && !isDronePilot(ch) && !canRallyAlone(ch);
  if (!fighting && out && !dying && !needsHelp && !dead) (urgent ? top : wrap).append(el("a", { class: "btn btn-primary btn-block", href: "#/time", style: "margin-bottom:8px" }, "Let time pass"));
  wrap.append(el("div", { class: "btn-grid" },
    // Rolling opens the dice tray over the sheet, already holding this Traveler's pool.
    // Dying, the death roll is the thing to press — not an attribute roll the rules forbid.
    el("button", { class: "btn" + (fighting || dying || out ? "" : " btn-primary"), onclick: async () => {
      const [{ rollFor }, { openTray }] = await Promise.all([import("./roller.js"), import("./router.js")]);
      rollFor(ch.id); openTray();
    } }, "Roll dice"),
    el("button", { class: "btn", "data-bot": "take-damage", onclick: async () => { const { damageDialog } = await import("./roller.js"); damageDialog(ch, rerender, { self: true }); } }, "Take damage"),
    el("button", { class: "btn", onclick: async () => { const { traumaticEventDialog } = await import("./roller.js"); await traumaticEventDialog(ch, rerender); } }, "Traumatic event"),
    // The status note above already carries Roll for death and the rally for anyone at 0
    // Health or 0 Hope; a second copy here was two buttons for one job. Only a Drone Pilot
    // at Hull 0 (whose note is about repairs) needs the rally offered here.
    ch.state.health === 0 && isDronePilot(ch) && ch.state.hope > 0
      ? el("button", { class: "btn", onclick: async () => { const { rallyDialog } = await import("./roller.js"); await rallyDialog(ch, rerender); } }, "Rally")
      : null));

  // --- drawers: one line each until opened. A drawer that needs you opens by itself.
  const names = (ch.talents || []).map((id) => findTalent(id, ch)?.name).filter(Boolean);
  const talents = el("div", { class: "card", id: "sec-talents" }, el("h3", {}, "Talents"));
  if (!names.length) talents.append(el("p", { class: "faint" }, "None yet."));
  for (const id of ch.talents || []) {
    const t = findTalent(id, ch);
    if (!t) continue;
    // A die badge for a talent that adds dice; a book for one that changes a rule.
    talents.append(el("div", { class: "talent-row" },
      el("span", { class: "talent-badge" + (t.effect?.bonus ? " is-dice" : "") }, icon(t.effect?.bonus ? "dice" : "book", { size: 18 })),
      el("div", {}, el("strong", {}, t.name), el("div", { class: "faint" }, describeTalent(t)))));
  }
  wrap.append(drawer(talents, "star", "Talents", names.join(", ") || "None"));

  // A dossier: the four things that drive this Traveler, kept in a manila folder.
  wrap.append(el("details", { class: "card phase-fold dossier" },
    el("summary", {}, "Dream, Flaw, Goal and Threat"),
    field("Dream", ch.dream, (v) => patch((c) => { c.dream = v; })),
    field("Flaw", ch.flaw, (v) => patch((c) => { c.flaw = v; })),
    field("Goal", ch.goal, (v) => patch((c) => { c.goal = v; })),
    ch.goalWords?.length ? el("p", { class: "faint" }, ch.goalWords.join(" · ")) : null,
    field("Threat", ch.threat, (v) => patch((c) => { c.threat = v; })),
    ch.threatWords?.length ? el("p", { class: "faint" }, ch.threatWords.join(" · ")) : null,
    field("Kicker", ch.kicker, (v) => patch((c) => { c.kicker = v; }))));

  const conds = ch.conditions || [];
  wrap.append(drawer(conditionsCard(ch, patch), "heart", "Injuries & trauma",
    conds.length ? conds.map((c) => c.name).join(", ") : "None", conds.length > 0 || ch.state.health === 0));
  const model = NEUROCASTERS.find((n) => n.id === ch.neurocaster);
  if (model || !isDronePilot(ch)) {
    wrap.append(drawer(neurocasterCard(ch, patch, rerender), "helmet", "Neurocaster",
      model ? `${model.name}${ch.state.wearingCaster ? " · on" : ""}` : "None", !!ch.state.wearingCaster));
  }
  const items = ch.inventory?.items || [];
  wrap.append(drawer(inventoryCard(ch, patch, rerender), "pack", "Gear",
    isDronePilot(ch) ? "You are the machine" : `${items.length} item${items.length === 1 ? "" : "s"} · $${ch.inventory?.cash ?? 0}`));
  const others = listCharacters().filter((c) => c.id !== ch.id);
  if (others.length) {
    wrap.append(drawer(tensionCard(ch), "link", "Tension",
      others.map((o) => `${(o.name || "?").split(" ")[0]} ${ch.tension?.[o.id] ?? 0}`).join(" · ")));
  }

  wrap.append(el("details", { class: "card phase-fold" },
    el("summary", {}, "Notes"),
    el("textarea", { rows: 4, "aria-label": "Notes", onchange: (e) => patch((c) => { c.notes = e.target.value; }) }, ch.notes || "")));
  return wrap;
}

/**
 * A card folded to one line: its mark, its name, and what it holds. Opened by default only
 * when what is inside needs attention now.
 */
function drawer(card, mark, title, sub, open = false) {
  card.querySelector(":scope > h3")?.remove();
  const d = el("details", { class: "card drawer", id: card.id || null },
    el("summary", {}, icon(mark, { size: 20 }), el("span", { class: "drawer-title" }, title), el("span", { class: "drawer-sub" }, sub)));
  d.append(...card.childNodes);
  d.open = open;
  return d;
}
/** A clamped stepper. At its floor or ceiling the button that cannot move is disabled,
 *  because a control that looks pressable and does nothing reads as a broken app. */
function stepper(label, value, max, onChange, kind, min = 0, gauge = null, says = null) {
  const v = value ?? 0;
  return el("div", { class: "card-row", style: "padding:6px 0" },
    el("div", { style: "flex:1;min-width:0" }, el("strong", {}, label),
      max != null ? el("span", { class: "faint" }, ` / ${max}`) : null,
      max != null ? el("div", { style: "margin-top:6px;max-width:160px" }, pips(v, max, kind, label)) : gauge
        ? el("div", { style: "margin-top:8px;max-width:160px" }, gauge) : null,
      says ? el("small", { class: "track-says" }, says) : null),
    el("div", { class: "stepper" },
      el("button", {
        class: "stepper-btn", "aria-label": `Lower ${label}`, "data-bot": "vital-step", "data-bot-track": label, "data-bot-dir": "down",
        disabled: min != null && v <= min, onclick: () => onChange(v - 1)
      }, "−"),
      el("span", { class: "stepper-value" }, odometer(v, `step:${label}`)),
      el("button", {
        class: "stepper-btn", "aria-label": `Raise ${label}`, "data-bot": "vital-step", "data-bot-track": label, "data-bot-dir": "up",
        disabled: max != null && v >= max, onclick: () => onChange(v + 1)
      }, "+")));
}

function statusNotes(ch, hMax, pMax, rerender) {
  // Dead is not a kind of down: no rally, no rolls, and the way on is right here.
  if (ch.state.dead) {
    return el("div", { class: "card", style: "border-left:3px solid var(--danger)" },
      el("strong", {}, `${ch.name || "This Traveler"} has died`),
      el("p", { class: "faint" }, "This sheet stays as a record. The others go on, and a new Traveler can join the car."),
      el("a", { class: "btn btn-primary btn-block", href: "#/session", style: "margin-top:8px" }, "Back to Play"),
      el("a", { class: "btn btn-block", href: "#/create", style: "margin-top:8px" }, "Make a new Traveler"));
  }
  const notes = [];
  if (ch.state.health === 0 && isDronePilot(ch)) {
    notes.push(["Disconnected", "The drone's Hull is gone, so you were thrown out of it. Your body is elsewhere, so there are no death rolls — but the drone is dead metal until someone repairs it.", "drones", "repairDrone"]);
  } else if (ch.state.health === 0) {
    const Name = ch.name || "This Traveler";
    notes.push(ch.state.stabilized
      ? ["Incapacitated", canRallyAlone(ch)
          ? `${Name} will live, but is down: no rolls, no talents. Someone can rally ${obj(ch)} now, or let time pass and ${subj(ch)} comes round.`
          : `${Name} will live, but is down, and will not come round alone while sick, hungry or cold. Someone has to rally ${obj(ch)}.`, "deathRoll", "rally"]
      : ["Incapacitated", `${Name} is dying: no rolls, no talents. Roll for death now. Three 6s in total and ${subj(ch)} lives; three rolls without a 6 and ${subj(ch)} dies.`, "deathRoll", "death"]);
  }
  if (ch.state.hope === 0) notes.push(["Breakdown", `${ch.name || "This Traveler"} has no Hope left: ${subj(ch)} can talk, move and run, but cannot roll dice or use talents. Someone can rally ${obj(ch)} now (calm ${obj(ch)} down), or let time pass and ${subj(ch)} comes round.`, "breakdown", "rally"]);
  if (tracksBliss(ch) && (ch.state.bliss ?? 0) >= ch.state.hope)
    notes.push(ch.state.wearingCaster
      ? ["Lost in the Electric State", "Bliss has caught your Hope. You cannot leave a neuroscape on your own — someone must pull the helmet off, and that costs everything.", "bliss", "pullOut"]
      : ["Lost in the Electric State", `Bliss has caught up with Hope. The helmet is off, so nothing happens yet: keep it off, or ${subj(ch)} could not leave the network alone.`, "bliss", null]);
  if (ch.state.frozen) notes.push(["Frozen", "Whatever just happened stopped you dead. You lose your next turn — clear this once you have sat it out.", "traumaticEvent", "unfreeze"]);
  if (!notes.length) return null;
  return el("div", { style: "margin-top:8px" },
    ...notes.map(([title, text, ruleId, action]) => el("div", { class: "card", style: "border-left:3px solid var(--danger)", "data-bot": "status-note", "data-bot-kind": ruleId },
      el("strong", {}, title), el("p", { class: "faint" }, text), ruleLink(ruleId),
      action === "death"
        ? el("button", {
            class: "btn btn-danger btn-primary btn-block", style: "margin-top:8px",
            onclick: async () => {
              const { deathRollDialog } = await import("./roller.js");
              await deathRollDialog(ch);
              rerender();
            }
          }, "Roll for death")
        : null,
      action === "death" || action === "rally"
        ? el("button", {
            // lit when waiting cannot bring this Traveler round: someone has to
            class: "btn btn-block" + (action === "death" ? " has-hint" : "") + (action === "rally" && ch.state.health === 0 && !ch.state.dead && !canRallyAlone(ch) && !getJourney()?.combat?.active ? " btn-primary" : ""),
            style: "margin-top:8px",
            onclick: async () => {
              const { rallyDialog } = await import("./roller.js");
              await rallyDialog(ch, rerender);
            }
          }, el("span", {}, `Someone rallies ${obj(ch)}`), action === "death"
            ? el("small", { class: "choice-hint" }, `Optional. ${Subj(ch)} can act again, but still has to keep rolling to live`) : null)
        : null,
      action === "unfreeze"
        ? el("button", {
            class: "btn btn-block", style: "margin-top:8px",
            onclick: () => {
              const next = structuredClone(ch);
              next.state.frozen = false;
              saveCharacter(next);
              rerender();
            }
          }, "That turn is spent")
        : null,
      action === "repairDrone"
        ? el("button", {
            class: "btn btn-block", style: "margin-top:8px",
            onclick: async () => {
              const { repairDroneBody } = await import("./roller.js");
              await repairDroneBody(ch, rerender);
            }
          }, "Repair the drone")
        : null,
      action === "pullOut" && (ch.talents || []).includes("neuroresistant") && !ch.state.neuroresistantUsed
        ? el("button", {
            class: "btn btn-block", style: "margin-top:8px",
            onclick: async () => {
              const { neuroresistantEscape } = await import("./roller.js");
              await neuroresistantEscape(ch, rerender);
            }
          }, "Neuroresistant: one Wits roll to leave")
        : null,
      action === "pullOut"
        ? el("button", {
            class: "btn btn-danger btn-block", style: "margin-top:8px",
            onclick: async () => {
              const { forcedDisconnect } = await import("./roller.js");
              await forcedDisconnect(ch);
            }
          }, "Someone pulls the helmet off")
        : null)));
}

export function ruleLink(id) {
  const r = rule(id);
  if (!r) return null;
  return el("a", { class: "faint", href: `#/rules`, onclick: () => sessionStorage.setItem("ruleFocus", id) }, `Rules: ${r.title} →`);
}

function field(label, value, onSave) {
  return el("div", { class: "field" },
    el("label", {}, label),
    el("input", { value: value || "", onchange: (e) => onSave(e.target.value) }));
}

// ------------------------------------------------------------------ conditions
function conditionsCard(ch, patch) {
  const card = el("div", { class: "card", id: "sec-conditions" }, el("h3", {}, "Injuries & trauma"));
  if (!ch.conditions?.length) card.append(el("p", { class: "faint" }, "None. It won't last."));
  for (const cond of ch.conditions || []) {
    // A healing clock as a ring of days still to go; traumas and the untimed get none.
    const clock = cond.heal ? ringDial(cond.heal, Math.max(cond.heal, cond.healTotal || cond.heal),
      { tone: "danger", size: 40, center: String(cond.heal), label: `${cond.heal} days to heal` }) : null;
    card.append(el("div", { style: "padding:8px 0; border-top:1px solid var(--line-soft)" },
      el("div", { class: "card-row" },
        el("span", { class: "dial-row", style: "gap:10px" }, clock, el("strong", {}, cond.name)),
        el("button", {
          class: "btn", onclick: () => patch((c) => { c.conditions = c.conditions.filter((x) => x.id !== cond.id); })
        }, "Heal")),
      el("div", { class: "faint" }, describeCondition(cond)),
      cond.heal ? el("div", { class: "faint" }, `Healing time: ${cond.heal} days${cond.surgery ? " — requires surgery first" : ""}`) : null,
      cond.surgery ? el("button", {
        class: "btn", onclick: async () => { const { surgeryDialog } = await import("./roller.js"); await surgeryDialog(ch, cond, patch); }
      }, `Operate ($${SURGERY.cashAlternative} or a Surgeon)`) : null));
  }
  card.append(el("a", { class: "btn btn-block", href: `#/injury/${ch.id}` }, "Add injury or trauma"));
  // Healing clocks tick when a Day passes, on the Time screen.
  if ((ch.conditions || []).some((x) => x.heal)) card.append(related([["#/time", "Time", "clock"]]));
  return card;
}

export function describeCondition(cond) {
  const parts = [];
  for (const e of cond.effects || []) {
    if (typeof e.dice === "number") {
      const attrs = Array.isArray(e.attr) ? e.attr.join(" and ") : e.attr;
      parts.push(`${e.dice > 0 ? "+" : ""}${e.dice} dice${attrs ? ` to ${attrs}` : ""}${e.when ? ` when ${e.when}` : ""}`);
    } else if (e.rule === "moveOrAction") parts.push("Move or act in a round, not both");
    else if (e.rule === "cannotPush") parts.push("Cannot push any roll");
    else if (e.rule === "mustPush") parts.push("Must push every roll");
    else if (e.rule) parts.push(e.rule.replace(/([A-Z])/g, " $1").toLowerCase());
  }
  return parts.join(" · ") || "No mechanical effect.";
}

// ----------------------------------------------------------------- neurocaster
function neurocasterCard(ch, patch, rerender) {
  const card = el("div", { class: "card", id: "sec-caster" }, el("h3", {}, "Neurocaster"));
  const model = NEUROCASTERS.find((n) => n.id === ch.neurocaster);
  if (!model) {
    card.append(el("p", { class: "faint" }, "None. Without one you cannot enter a neuroscape at all."));
    return card;
  }
  const state = ch.state.caster || { processor: model.processor, network: model.network, graphics: model.graphics };
  const busted = ["processor", "network", "graphics"].some((k) => state[k] <= 0);
  const hope = ch.state.hope ?? 0, bliss = ch.state.bliss ?? 0;
  card.append(el("div", { class: "art-row" },
    helmetGraphic({ ...state, max: model }, {
      worn: !!ch.state.wearingCaster, near: tracksBliss(ch) && bliss === hope - 1, lost: tracksBliss(ch) && bliss >= hope
    }),
    el("div", { class: "card-row" },
      el("strong", {}, model.name),
      busted ? el("span", { class: "faint", style: "color:var(--danger)" }, "Busted") : null)));
  for (const key of ["processor", "network", "graphics"]) {
    card.append(stepper(key[0].toUpperCase() + key.slice(1), state[key], model[key],
      (v) => patch((c) => {
        c.state.caster = { ...state, [key]: clamp(v, 0, model[key]) };
      }), "caster"));
  }
  const penalty = model.realWorldPenalty ?? -2;
  card.append(el("label", { class: "card-row", style: "text-transform:none;letter-spacing:0;color:inherit;padding:8px 0" },
    el("span", {},
      el("strong", {}, "On your head right now"),
      el("div", { class: "faint" }, `${penalty} dice to real-world actions needing mobility or vision, and you act in one realm per round.`)),
    el("input", {
      type: "checkbox",checked: !!ch.state.wearingCaster,
      "aria-label": "Wearing the neurocaster",
      onchange: (e) => patch((c) => { c.state.wearingCaster = e.target.checked; })
    })));
  if (busted) {
    card.append(el("p", { class: "faint", style: "color:var(--danger)" },
      "Busted: if you were inside a neuroscape, your Hope drops to zero and you roll for mental trauma."));
    card.append(el("button", {
      class: "btn btn-block", onclick: async () => {
        const { repairDialog } = await import("./roller.js");
        const attr = ["processor", "network", "graphics"].find((k) => state[k] <= 0);
        await repairDialog(ch, { kind: "caster", attr, name: `${model.name} ${attr}`, max: model[attr] }, rerender);
      }
    }, "Repair the neurocaster"));
  }
  card.append(related([["#/neuro", "Neuroscape", "helmet"]]));
  return card;
}

// ------------------------------------------------------------------- inventory
function inventoryCard(ch, patch, rerender) {
  const card = el("div", { class: "card", id: "sec-gear" }, el("h3", {}, "Gear"));
  if (isDronePilot(ch)) { card.append(el("p", { class: "faint" }, "You carry nothing — you are the machine.")); return card; }

  const items = ch.inventory?.items || [];
  if (!items.length) card.append(el("p", { class: "faint" }, "Empty pockets."));
  for (const [i, item] of items.entries()) {
    const busted = item.bonus != null && item.bonus <= 0;
    card.append(el("div", { style: "padding:8px 0;border-top:1px solid var(--line-soft)" },
      el("div", { class: "card-row" },
        el("span", { class: "item-name" }, el("span", { class: "item-icon" }, icon(gearIcon(item.name), { size: 20 })),
          item.name, busted ? el("span", { class: "faint", style: "color:var(--danger)" }, " · Busted") : null),
        el("button", { class: "btn", onclick: () => patch((c) => { c.inventory.items.splice(i, 1); }) }, "Drop")),
      item.bonus != null && item.bonus <= 0
        ? el("button", {
            class: "btn", onclick: async () => {
              const { repairDialog } = await import("./roller.js");
              await repairDialog(ch, { kind: "item", index: i, name: item.name, max: item.maxBonus ?? 1 }, rerender);
            }
          }, "Repair")
        : null,
      item.bonus != null
        ? stepper("Gear bonus", item.bonus, item.maxBonus ?? item.bonus,
            (v) => patch((c) => { c.inventory.items[i].bonus = Math.max(0, v); }), "gear")
        : null,
      item.uses != null ? el("div", { class: "faint" }, `${item.uses} uses left`) : null,
      item.hope
        ? el("div", {},
            el("div", { class: "faint" }, `A moment with this returns ${item.hope.amount} Hope, once per ${item.hope.per}${item.hope.healthCost ? `, at ${item.hope.healthCost} Health` : ""}.`),
            el("button", {
              class: "btn", onclick: async () => {
                const { useHopeItem } = await import("./lifecycle.js");
                const result = useHopeItem(ch, item);
                if (!result.ok) { showToast(result.reason, "danger"); return; }
                if (item.uses != null) patch((c) => { c.inventory.items[i].uses = Math.max(0, item.uses - 1); });
                else rerender();
                showToast(`${ch.name}: +1 Hope.`);
              }
            }, "Take a moment with it"))
        : null));
  }

  // Body armor: worn armor soaks damage but costs Agility, so it is equipped, not just carried.
  const armorSelect = el("select", { "aria-label": "Body armor" },
    el("option", { value: "" }, "No body armor"),
    ...BODY_ARMOR.map((a) => el("option", { value: a.id, selected: ch.state.armor === a.id },
      `${a.name} — armor ${a.armor}, ${a.agility} Agility`)));
  armorSelect.addEventListener("change", (e) => patch((c) => { c.state.armor = e.target.value || null; }));
  const worn = BODY_ARMOR.find((a) => a.id === ch.state.armor);
  card.append(el("div", { class: "field", style: "margin-top:12px" },
    el("label", {}, "Worn armor"), armorSelect,
    worn ? el("p", { class: "faint" }, `Every Agility roll takes ${worn.agility} dice while you wear it.`) : null));

  // Found gear is free; bought gear comes out of the cash on this sheet, at the list price.
  const addGear = (buy) => {
    const g = GEAR.find((x) => x.id === pick.value);
    if (!g) { showToast("Choose an item first."); return; }
    const price = g.price || 0;
    if (buy && (ch.inventory?.cash ?? 0) < price) { showToast(`Not enough money — $${price} is needed.`, "danger"); return; }
    patch((c) => {
      c.inventory.items.push({
        name: g.name, bonus: g.bonus || null, maxBonus: g.bonus || null,
        uses: g.uses ?? null, gearId: g.id,
        // Carried through, or the Hope-from-an-item rule has nothing to read.
        hope: g.hope || null, alcohol: !!g.alcohol
      });
      if (buy) c.inventory.cash = (c.inventory.cash || 0) - price;
    });
    if (buy && price) showToast(`Bought ${g.name} for $${price}.`);
  };
  const pick = el("select", { "aria-label": "Add gear" },
    el("option", { value: "" }, "Add from the gear list…"),
    ...GEAR.map((g) => el("option", { value: g.id }, `${g.name}${g.price ? ` — $${g.price}` : ""}`)));
  card.append(el("div", { class: "field", style: "margin-top:12px" }, pick),
    el("div", { class: "btn-row" },
      el("button", {
        class: "btn", onclick: () => addGear(false)
      }, "Add"),
      usesCash(ch) ? el("button", { class: "btn", onclick: () => addGear(true) }, "Buy") : null,
      el("button", {
        class: "btn", onclick: async () => {
          const v = await promptModal("Adjust cash", { label: "Dollars (use a minus sign to spend)", value: "" });
          if (v == null || v === "") return;
          const delta = Number(v);
          if (Number.isNaN(delta)) { showToast("That is not a number.", "danger"); return; }
          patch((c) => { c.inventory.cash = Math.max(0, (c.inventory.cash || 0) + delta); });
        }
      }, `Cash $${ch.inventory?.cash ?? 0}`)));

  // The book's price list for things you pay for rather than carry (surgery has its own button).
  if (usesCash(ch)) {
    const svc = el("select", { "aria-label": "Pay for a service" },
      el("option", { value: "" }, "Pay for a service…"),
      ...SERVICES.filter((x) => x.use !== "surgeryForCash").map((x) =>
        el("option", { value: x.id }, `${x.name} — $${x.price}${x.per ? ` a ${x.per}` : ""}`)));
    card.append(el("div", { class: "field", style: "margin-top:12px" }, svc),
      el("button", {
        class: "btn", onclick: () => {
          const x = service(svc.value);
          if (!x) { showToast("Choose a service first."); return; }
          if ((ch.inventory?.cash ?? 0) < x.price) { showToast(`Not enough money — $${x.price} is needed.`, "danger"); return; }
          patch((c) => { c.inventory.cash = (c.inventory.cash || 0) - x.price; });
          showToast(x.food
            ? `${x.name}: $${x.price}. ${x.food.personDays >= 1 ? "That covers the day's food" : "Half a day's food"} — Ate and drank on Time.`
            : `${x.name}: $${x.price}.`);
        }
      }, "Pay"),
      related([["#/time", "Time", "clock"]]));
  }
  return card;
}

// --------------------------------------------------------------------- tension
function tensionCard(ch) {
  const others = listCharacters().filter((c) => c.id !== ch.id);
  const card = el("div", { class: "card", id: "sec-tension" }, el("h3", {}, "Tension"));
  if (!others.length) {
    card.append(el("p", { class: "faint" }, "Tension needs someone to feel it toward."));
    return card;
  }
  for (const other of others) {
    const mine = ch.tension?.[other.id] ?? 0;
    const theirs = other.tension?.[ch.id] ?? 0;
    const meter = (v) => el("span", { class: "t-meter", "aria-hidden": "true" },
      ...[0, 1].map((i) => el("i", { class: i < v ? "on" : "" })));
    card.append(el("div", { class: "card-row tension-row", style: "padding:4px 0" },
      el("a", { class: "tension-who", href: `#/sheet/${other.id}` },
        portrait(other, { size: 28, frame: false }), el("span", {}, other.name || "Unnamed")),
      el("span", { class: "tension-vals" }, meter(mine),
        el("span", { class: "mono faint" }, `you ${mine} · ${subj(other)} ${theirs}`), meter(theirs))));
  }
  card.append(el("p", { class: "faint" }, TENSION.reduce.hopeGain === 1
    ? "Talking it through in a calm scene lowers both by 1 and returns 1 Hope each."
    : ""));
  card.append(el("a", { class: "btn btn-block", href: "#/tension" }, "Adjust Tension"));
  return card;
}

// ------------------------------------------------------- injury / trauma picker
import { SERIOUS_INJURIES, MENTAL_TRAUMAS } from "../data-tables.js";
import { d66, uid } from "./core.js";
import { rollInjury, rollTrauma } from "./rules.js";
import { Settings } from "./settings.js";

export function injuryScreen(id) {
  const host = el("div");
  const rerender = () => host.replaceChildren(build());
  function build() {
    const ch = getCharacter(id);
    if (!ch) return missing();
    // No Back button: the tab bar and the back gesture already go there.
    const wrap = el("div", {}, el("h1", {}, "Injury & trauma"));

    // A rolled D66 shows as its two dice, tens then ones, beside what it says.
    const said = (text, r) => r ? el("span", { class: "toast-dice" }, diceRow({ base: [Math.floor(r / 10), r % 10] }, { mini: true }), text) : text;
    const add = (entry, kind, r = null) => {
      if (!entry || entry.name === "None") { showToast(said("No lasting harm this time.", r)); return; }
      const next = structuredClone(ch);
      const heal = entry.heal ? rollNotationSafe(entry.heal) : null;
      next.conditions = [...(next.conditions || []), {
        id: uid(), kind, name: entry.name, effects: entry.effects || [],
        // healTotal is kept so the sheet can draw the clock as days gone of days needed.
        heal, healTotal: heal, surgery: !!entry.surgery
      }];
      saveCharacter(next);
      showToast(said(`${entry.name} applied.`, r));
      // Injured mid-fight: back to the fight, which is still waiting on everyone else.
      location.hash = getJourney()?.combat?.active ? "#/combat" : `#/sheet/${id}`;
    };

    if (isDronePilot(ch)) {
      wrap.append(el("div", { class: "card" },
        el("h3", {}, "Serious injury"),
        el("p", { class: "faint" }, "You are a drone: no broken ribs, no infected wounds. A wrecked Hull is repaired, not healed."),
        el("a", { class: "btn", href: `#/sheet/${id}` }, "Back to the sheet")));
    } else wrap.append(el("div", { class: "card" },
      el("h3", {}, "Serious injury"),
      el("p", { class: "faint" }, "Rolled after surviving Incapacitation. A D66 is two dice read as a two-digit number — the first die is the tens. Anything from 11 to 36 means no lasting harm."),
      el("div", { class: "btn-row" },
        el("button", { class: "btn btn-primary", onclick: () => { const r = d66(); add(rollInjury(r), "injury", r); } }, "Roll D66"),
        el("button", { class: "btn", onclick: () => picker(SERIOUS_INJURIES, "injury", add) }, "Choose"))));

    if (Settings.mentalTrauma()) {
      wrap.append(el("div", { class: "card" },
        el("h3", {}, "Mental trauma"),
        el("p", { class: "faint" }, "Rolled after a Breakdown you were rallied from, or after being Incapacitated inside a neuroscape. Roll it, or pick one if the table would rather choose."),
        el("div", { class: "btn-row" },
          el("button", { class: "btn", onclick: () => { const r = d66(); add(rollTrauma(r), "trauma", r); } }, "Roll D66"),
          el("button", { class: "btn", onclick: () => picker(MENTAL_TRAUMAS, "trauma", add) }, "Choose"))));
    } else {
      wrap.append(el("div", { class: "card" },
        el("p", { class: "faint" }, "Mental trauma is switched off for this table. Turn it back on in Settings.")));
    }
    return wrap;
  }
  rerender();
  return host;
}

function picker(table, kind, add) {
  const body = el("ul", { class: "list" });
  for (const entry of table) {
    if (entry.name === "None") continue;
    body.append(el("li", {}, el("button", {
      class: "row",
      onclick: () => { dismissModal(false); add(entry, kind); }
    },
      el("div", { class: "card-row" }, el("strong", {}, entry.name), el("span", { class: "faint mono" }, entry.roll)),
      el("div", { class: "faint" }, describeCondition(entry)))));
  }
  modal({ title: kind === "injury" ? "Serious injuries" : "Mental traumas", body, actions: [{ label: "Cancel", value: false }] });
}

function rollNotationSafe(notation) {
  const m = /^(\d*)d(\d+)$/i.exec(String(notation));
  if (!m) return null;
  const n = m[1] ? +m[1] : 1, faces = +m[2];
  let total = 0;
  for (let i = 0; i < n; i++) total += die(faces);
  return total;
}
