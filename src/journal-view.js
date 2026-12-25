// Play, in solo mode, as a journal you play in.
//
// From the top: a short strip of windshield (the road, the mirror with the last roll, and the
// controls you reach for between scenes), Read back (everything earlier, folded), then one card:
// the beat happening now and whatever has been rolled or written since it began. Under it the
// choices, and two quiet extras: write a line, and ideas for when you are stuck. A slim dash pinned
// above the tabs keeps the gauges and the warning lamps in sight the whole time.
import { el, onReset } from "./core.js";
import { getJournal, addJournal, updateJournal, removeJournal, sessionNo, getMemory, keepMemory, forgetMemory,
         listCharacters, getRollLog, getJourney } from "./store.js";
import { write as jwrite, chapters, bookMarkdown, questionFor, meaningWords, readings, chooseReading, candidates,
         syncChapters, syncMilestones, syncConsequences } from "./journal.js";
import { director, playAct, turnLine, rollForTurn, settleChoices, choiceButton, meaningQuestion, stopGoal, fuelNote, SCENE_FOR, atTheWheel, passTheWheel } from "./session.js";
import { activeStop } from "./stops.js";
import { Settings } from "./settings.js";
import { maxHealth, maxHope, tracksBliss, isDronePilot } from "./derived.js";
import { showToast, explain, modal, diceRow, haptic, dismissModal } from "./ui.js";
import { sceneBand } from "./scene.js";
import { portrait, playingCard, gauge, windshieldFrame, ringDial, archColor } from "./graphics.js";
import { icon } from "./icons.js";
import { getCombat } from "./combat.js";

// Which question the beat is asking, and whether you would rather write freely. View state:
// it resets with the campaign, and nothing else reads it.
let questionTurn = 0;
let writing = null;       // the beat the writing box is open for
let helping = null;       // …and the beat the three helpers are open for
let nudge = null;
onReset(() => { questionTurn = 0; writing = null; helping = null; clearTimeout(nudge); nudge = null; });

// Before the story starts there is nothing to write about, and a box there read as a form.
const NOT_YET = ["no-one", "solo-party", "no-destination", "no-vehicle", "no-tension", "idle"];

/** Table entries that end in their own ? or ! leave "?." behind in a sentence; read it clean. */
export const tidy = (text) => String(text ?? "").replace(/([?!])\.(?=\s|$)/g, "$1");

const KEEP_KINDS = [["people", "Person"], ["places", "Place"], ["threads", "Thread"]];

export function buildJournal(rerender, state, beat, j) {
  // What happened since Play last looked: chapters begun and ended, firsts, and every
  // gauge that moved, wherever it moved.
  syncChapters();
  const moved = syncConsequences();
  const won = syncMilestones();
  // Several firsts can land at once; one toast says them all rather than a stack of four.
  if (won.length) { haptic("success"); showToast(`★ ${won.join(" · ")}`); }

  const cast = listCharacters();
  const lastRoll = getRollLog()[0];
  const wrap = el("div", { class: "jplay" }, el("h1", {}, "Play"));
  wrap.append(explain("Your Journey as a journal. The game writes what happens; you choose what to do, and the bright button is always a next step. Writing a line of your own is optional, and so is saying what a roll looked like. Read back opens everything earlier. Tap Keep on anything you wrote to remember a person, a place or a thread, and the road brings it back later. Stuck? Ask the deck yes or no (the book's Tilt, read as a yes or no — a house aid), roll two meaning words, or take one of three readings from the book's tables."));

  // ------------------------------------------------------------- the strip
  const jacked = cast.some((c) => c.state?.wearingCaster);
  const knob = (href, mark, label) => el("a", { class: "knob", href, "aria-label": label }, icon(mark, { size: 18 }), el("span", {}, label));
  const radio = Settings.solo() ? ["#/solo", "radio", "Deck"] : null;
  const driver = j?.vehicle ? atTheWheel(j, cast) : null;
  const strip = el("section", { class: `windshield is-strip shield-${SCENE_FOR[beat.id] || "road"}${jacked ? " is-neuro" : ""}`, "aria-label": "The road" },
    sceneBand(SCENE_FOR[beat.id] || "road"), windshieldFrame(),
    el("a", { class: "mirror", href: "#/log", "aria-label": "Roll log" },
      lastRoll?.dice?.some((v) => v <= 6) ? diceRow({ base: lastRoll.dice.filter((v) => v <= 6).slice(0, 5) }, { mini: true }) : icon("book", { size: 16 })),
    el("nav", { class: "visor", "aria-label": "Between scenes" },
      knob("#/journey", "road", "Map"),
      knob("#/time", "clock", "Time"),
      cast.length > 1 ? knob("#/tension", "link", "Tension") : knob("#/home", "traveler", "Party"),
      radio ? knob(...radio) : null,
      knob("#/book", "book", "Book"),
      el("button", { class: "knob", type: "button", "aria-label": "Kept people, places and threads", onclick: () => keptDialog(rerender) },
        icon("star", { size: 18 }), el("span", {}, "Kept")),
      driver && cast.filter((c) => !c.state?.dead).length > 1
        ? el("button", { class: "knob driver-swap", type: "button", "aria-label": `${driver.name || "Unnamed"} is at the wheel — tap to hand it on`, title: "Tap to hand the wheel on",
            onclick: () => { const n = passTheWheel(1); if (n) showToast(`${n.name || "Unnamed"} takes the wheel.`); rerender(); } },
            icon("wheel", { size: 18 }), el("span", {}, `${(driver.name || "Driver").split(" ")[0]} ⇄`))
        : null));
  wrap.append(strip);

  // ------------------------------------------------------------- the journal
  const all = getJournal();
  const entries = all.filter((e) => e.session === sessionNo());
  // The beat happening now is shown below as the present, not twice.
  const nowIdx = beat.now ? entries.map((e) => e.kind === "beat" && e.text === beat.now).lastIndexOf(true) : -1;
  // One place to look: what is happening now, with everything written since it began right
  // under it. A line you wrote used to land above the scene it answered.
  const lastBeat = nowIdx >= 0 ? nowIdx : entries.map((e) => e.kind === "beat").lastIndexOf(true);
  const lastChoice = entries.slice(0, Math.max(0, lastBeat)).map((e) => e.kind === "choice").lastIndexOf(true);
  // A gauge that moved on the way into this beat is news too, though it was written before it.
  // The Countdown is on the card and the ring already, and a first of its kind was a message at
  // the top: repeated here, the two pushed the buttons off the screen. Read back keeps both.
  const told = (e) => e.kind === "milestone" || e.kind === "chapter-end" || (e.kind === "consequence" && /^The Countdown moves/.test(e.text));
  const fresh = (e, i) => told(e) ? false : i > lastBeat ? e.kind !== "choice"
    : i !== nowIdx && i > lastChoice && e.kind === "consequence" && /Health|Hope|Bliss|Hull/.test(e.text);
  const newest = entries[entries.length - 1];
  const words = newest?.kind === "meaning-words" && helping === `${beat.id}|${state.at || 0}` ? newest : null;   // shown beside the button that asked
  const since = entries.filter((e, i) => fresh(e, i) && e !== words);
  const before = entries.filter((e, i) => i !== nowIdx && !fresh(e, i));
  // Only the newest unanswered roll asks what it looks like.
  const askId = [...since].reverse().find((e) => e.kind === "roll" && !e.meaning)?.id;

  // Earlier pages fold away: there when you want them, never between you and the present.
  let back = null;
  if (before.length || all.length > entries.length) {
    const list = el("ol", { class: "journal", "aria-label": "Earlier this session" });
    back = el("details", { class: "readback" }, el("summary", {}, icon("book", { size: 16 }), el("span", {}, "Read back"),
      before.length ? el("span", { class: "faint" }, ` ${before.length} line${before.length === 1 ? "" : "s"}`) : null), list);
    back.addEventListener("toggle", () => {
      if (!back.open || list.childElementCount) return;
      if (all.length > entries.length) list.append(el("li", { class: "j-earlier" }, el("a", { href: "#/book" }, "Earlier sessions are in the book →")));
      list.append(...before.map((e) => entryView(e, rerender)));
    });
    wrap.append(back);
  }

  // ------------------------------------------------------------- now
  const { choices, rolledNow, said, you = beat.you } = settleChoices(state, beat, lastRoll, j);
  const showCard = state.card && beat.id === "scene";
  const asks = meaningQuestion(state);
  const goal = said ? null : stopGoal(beat), dry = fuelNote(j, beat.id);
  const now = el("section", { class: "beat jnow" },
    beat.step ? el("p", { class: "beat-step" }, beat.step) : null,
    el("div", { class: "beat-heading" }, beat.heading),
    showCard ? el("div", { class: "jnow-card" }, playingCard(state.card, { flip: false })) : null,
    el("p", { class: "beat-now" }, tidy(beat.now) || "—"),
    showCard ? el("p", { class: "beat-card-line" }, state.card.line) : null,
    goal ? el("p", { class: "beat-goal" }, goal) : null,
    dry ? el("p", { class: "beat-goal is-dry" }, dry, " ", el("a", { class: "tap-link", href: "#/journey" }, "Fill the tank")) : null,
    // Once the dice have landed the question is what they look like, asked on the roll itself.
    asks && !rolledNow ? el("p", { class: "beat-ask" }, asks, el("small", {}, "Just think of an answer. Writing it down is optional.")) : null,
    you && !rolledNow ? el("p", { class: "beat-you" }, you) : null,
    turnLine(choices) && !rolledNow ? el("p", { class: "beat-turn" }, turnLine(choices)) : null,
    ...sinceView(since, rerender, askId, (j?.fightEndedAt || 0) > (state.at || 0)),
    // What the dice decided, in words, right above the button it lights.
    said ? el("p", { class: "beat-said", role: "status" }, said) : null);
  wrap.append(now);

  const grid = el("div", { class: "btn-grid dash-choices" });
  for (const c of choices) {
    // Choosing is one of the three ways in: the choice itself goes on the page.
    // Opening the dice is not a choice made: the roll writes its own line if one happens.
    // Only story choices go in the diary: opening the dice writes its own line if a roll
    // happens, and setup links ("Carry on with one", "Plan the road") are not the story.
    const mark = () => { if (!c.href || c.href === "#/combat") addJournal({ kind: "choice", text: c.label }); };
    grid.append(choiceButton(c, beat, c.href
      ? () => { mark(); if (c.href === "#/dice") rollForTurn(c.attr); }
      : async () => { if (c.act !== "talk" && c.act !== "raise") mark(); haptic(); await playAct(c.act); rerender(); }));
  }
  wrap.append(grid);

  // ------------------------------------------------------------- your words
  // Writing and the helpers are extras, so they wait behind two quiet buttons and open where
  // they were pressed. An always-open box read as something to fill in before going on.
  const key = `${beat.id}|${state.at || 0}`;
  const open = writing === key, stuck = helping === key;
  if (!NOT_YET.includes(beat.id)) {
    const toggle = (isOn, mark, label, press) => el("button", { class: "btn" + (isOn ? " is-on" : ""), type: "button",
      "aria-expanded": String(isOn), onclick: press }, icon(mark, { size: 16 }), el("span", {}, label));
    wrap.append(el("div", { class: "extras", role: "group", "aria-label": "If you like" },
      toggle(open, "book", "Write a line (optional)", () => { writing = open ? null : key; rerender(); }),
      toggle(stuck, "dice", "Stuck for ideas?", () => { helping = stuck ? null : key; rerender(); })));
    if (open) wrap.append(composer(beat, rerender, !!asks && !rolledNow));
    if (stuck) wrap.append(helpers(rerender, words));
  }

  // ------------------------------------------------------------- the slim dash
  wrap.append(el("div", { class: "slimdash-spacer" }), slimDash(cast, moved, beat));

  // Momentum: a page left alone for a while nudges the lit button.
  clearTimeout(nudge);
  nudge = setTimeout(() => wrap.querySelector(".dash-choices .btn-primary")?.classList.add("is-nudge"), 45000);
  // Arrive at the present: a new beat starts at the top of its card. Anything done within the
  // same beat (a line, a word, a roll) leaves the page where the reader had it.
  wrap.dataset.beat = key;
  const shown = document.querySelector(".jplay");
  const stay = shown?.dataset.beat === key ? window.scrollY : null;
  requestAnimationFrame(() => {
    if (!wrap.isConnected) return;
    if (stay != null) window.scrollTo(0, stay);
    else {
      const head = document.querySelector(".topbar")?.getBoundingClientRect().bottom || 0;
      const dash = wrap.querySelector(".slimdash")?.getBoundingClientRect().top || window.innerHeight;
      const y = window.scrollY;
      // Everything already in view from the top: stay there, with the road and its buttons.
      const fits = grid.getBoundingClientRect().bottom + y <= dash;
      window.scrollTo(0, fits ? 0 : Math.max(0, (back || now).getBoundingClientRect().top + y - head - 8));
    }
    // Back from the dice, the roll pushes the buttons down: bring the lit one up over the dash.
    if (rolledNow && !open && !stuck) {
      const lit = grid.querySelector(".btn-primary")?.getBoundingClientRect().bottom || 0;
      const over = lit + 8 - (wrap.querySelector(".slimdash")?.getBoundingClientRect().top || window.innerHeight);
      if (over > 0) window.scrollBy(0, over);
    }
    // …but whatever that press opened has to be in view.
    if (shown?.dataset.beat === key) (words && stuck ? wrap.querySelector(".jtools-result") : open ? wrap.querySelector(".composer") : null)?.scrollIntoView({ block: "nearest" });
  });
  return wrap;
}

/**
 * What has happened since this beat began. A fight writes a line per roll and per wound: twenty
 * of them put the next button four screens down. More than a few, and they are one line with
 * the rest folded behind it; your own words always stay in view.
 */
function sinceView(since, rerender, askId, fought) {
  if (!since.length) return [];
  const own = (e) => ["mine", "answer", "oracle", "meaning-words", "reading"].includes(e.kind) || Boolean(e.meaning);
  const auto = since.filter((e) => !own(e));
  const list = (entries, label) => el("ol", { class: "journal jnow-lines", "aria-label": label }, ...entries.map((e) => entryView(e, rerender, { askId })));
  if (auto.length <= 4) return [list(since, "Since this began")];
  const rolls = auto.filter((e) => e.kind === "roll").length;
  const fold = el("details", { class: "readback is-since" },
    el("summary", {}, icon("dice", { size: 16 }), el("span", {}, fought ? "The fight is over." : "A lot has happened."),
      el("span", { class: "faint" }, ` ${rolls} roll${rolls === 1 ? "" : "s"} — see all`)), list(auto, "Every roll and wound"));
  // The newest roll still asks what it looked like, unless a whole fight has come after it.
  const kept = since.filter((e) => own(e) || (!fought && e.id === askId));
  return [fold, kept.length ? list(kept, "Since this began") : null];
}

// ---------------------------------------------------------------- an entry
function entryView(e, rerender, { readOnly = false, askId = null } = {}) {
  const keep = (text) => readOnly ? null : el("button", { class: "j-keep", type: "button", "aria-label": "Keep a name from this", title: "Keep a person, place or thread",
    onclick: () => keepDialog(text, rerender) }, icon("star", { size: 14 }));
  const remove = readOnly ? null : el("button", { class: "j-x", type: "button", "aria-label": "Remove this line", onclick: () => { removeJournal(e.id); rerender(); } }, icon("close", { size: 12 }));
  switch (e.kind) {
    case "chapter":
      return el("li", { class: "j-chapter" }, el("span", {}, `Chapter ${e.n}`), el("strong", {}, e.text));
    case "chapter-end":
      return el("li", { class: "j-chapter-end" }, e.text);
    case "milestone":
      return el("li", { class: "j-milestone" }, icon("star", { size: 16 }), el("span", {}, e.text));
    case "choice":
      return el("li", { class: "j-choice" }, `→ ${e.text}`);
    case "consequence":
      return el("li", { class: "j-consequence" }, icon("heart", { size: 14 }), el("span", {}, e.text));
    case "mine":
      return el("li", { class: "j-mine" }, el("span", {}, e.text), keep(e.text), remove);
    case "answer":
      return el("li", { class: "j-mine" }, el("span", { class: "j-q" }, e.q), el("span", {}, e.text), keep(e.text), remove);
    case "oracle":
      return el("li", { class: "j-oracle" }, el("span", { class: "j-q" }, e.q),
        el("strong", {}, e.answer), e.card ? el("span", { class: "j-card" }, playingCard(e.card, { flip: false })) : null);
    case "meaning-words":
      return el("li", { class: "j-words" }, ...(e.words || [e.text]).map((w) => el("span", { class: "tag" }, w)));
    case "reading":
      return el("li", { class: "j-reading" }, e.text);
    case "session":
      return el("li", { class: "j-session" }, el("strong", {}, `End of session ${e.session}`), el("span", {}, e.text));
    case "roll": {
      const input = el("input", { type: "text", "aria-label": "What does that look like?", placeholder: "What does that look like?" });
      const save = () => { if (input.value.trim()) { updateJournal(e.id, { meaning: input.value.trim() }); rerender(); } };
      input.addEventListener("keydown", (k) => { if (k.key === "Enter") save(); });
      const who = listCharacters().find((c) => c.id === e.byId);
      return el("li", { class: "j-roll", style: `--arch:${archColor(who)}` },
        el("div", { class: "j-roll-head" }, diceRow({ base: e.dice }, { mini: true }),
          el("span", {}, el("strong", {}, e.by), ` · ${e.label}`), el("span", { class: "j-out" }, e.outcome)),
        e.meaning
          ? el("div", { class: "j-meaning" }, el("span", {}, e.meaning), keep(e.meaning))
          : !readOnly && e.id === askId ? el("div", { class: "j-ask" }, input, el("button", { class: "btn", type: "button", onclick: save }, "Write (optional)")) : null);
    }
    default:
      return el("li", { class: `j-beat${e.beat === "card" ? " is-card" : ""}${e.beat === "callback" ? " is-callback" : ""}` }, tidy(e.text));
  }
}

// ---------------------------------------------------------------- your words
/**
 * One box. Above it, the question already asked on the card, or one of the beat's own to start
 * from. What you write is kept as written: it answers the scene right above it.
 */
function composer(beat, rerender, asked) {
  const q = questionFor(beat.id, questionTurn, listCharacters().filter((c) => !c.state?.dead).length);
  const box = el("textarea", { rows: 2, "aria-label": "Your line", placeholder: "Write what happens, in your own words" });
  const send = () => {
    if (!box.value.trim()) { box.focus(); return; }
    jwrite(box.value);
    writing = null;
    haptic();
    rerender();
  };
  return el("section", { class: "composer" },
    asked ? null : el("div", { class: "composer-head" },
      el("p", { class: "composer-q" }, `Perhaps: ${q}`),
      el("button", { class: "icon-btn", type: "button", "aria-label": "Another idea", title: "Another idea",
        onclick: () => { questionTurn += 1; rerender(); } }, "↻")),
    box,
    el("button", { class: "btn btn-block", type: "button", onclick: send }, "Add to the journal"));
}

/** Three ways to get an idea, each saying what it gives. */
function helpers(rerender, words) {
  const help = (mark, label, what, press) => el("button", { class: "btn has-hint", type: "button", onclick: press },
    el("span", {}, icon(mark, { size: 16 }), " ", label), " ", el("small", { class: "choice-hint" }, what));
  return el("section", { class: "helpers", "aria-label": "When you are stuck" },
    el("div", { class: "jtools" },
      help("dice", "Words", "Two words to spark an idea", () => { meaningWords(); haptic(); rerender(); }),
      help("radio", "Ask the deck", "A yes or no", () => askDialog(rerender)),
      help("book", "Readings", "What somebody is after", () => readingsDialog(rerender))),
    words ? el("p", { class: "jtools-result", role: "status" },
      el("span", { class: "faint" }, "Words: "), ...(words.words || [words.text]).map((w) => el("span", { class: "tag" }, w))) : null);
}

// ---------------------------------------------------------------- memory
async function keepDialog(text, rerender) {
  const name = el("input", { type: "text", "aria-label": "Name to keep", placeholder: "A name, a place, a thread…" });
  let kind = "people";
  const seg = el("div", { class: "seg", role: "group", "aria-label": "Kind" });
  const drawSeg = () => seg.replaceChildren(...KEEP_KINDS.map(([k, label]) => el("button", {
    type: "button", class: "seg-item" + (kind === k ? " is-on" : ""), "aria-pressed": String(kind === k),
    onclick: () => { kind = k; drawSeg(); }
  }, label)));
  drawSeg();
  const picks = candidates(text);
  const body = el("div", {},
    picks.length ? el("div", { class: "chip-set is-left" }, ...picks.map((p) => el("button", { type: "button", class: "chip-toggle", onclick: () => { name.value = p; } }, p))) : null,
    el("div", { class: "field" }, name),
    el("div", { class: "field" }, seg));
  const ok = await modal({ title: "Keep it", body, actions: [{ label: "Keep", value: true, class: "btn-primary" }, { label: "Cancel", value: false }] });
  if (!ok || !name.value.trim()) return;
  const kept = keepMemory(kind, name.value);
  showToast(kept ? `Kept: ${kept.name}. The road will bring it back.` : "Already kept.");
  rerender();
}

async function keptDialog(rerender) {
  const m = getMemory();
  const body = el("div", {});
  let any = false;
  for (const [k, label] of KEEP_KINDS) {
    if (!m[k].length) continue;
    any = true;
    body.append(el("h3", {}, `${label === "Person" ? "People" : `${label}s`}`),
      el("ul", { class: "list" }, ...m[k].map((x) => el("li", { class: "card-row" }, el("span", {}, x.name),
        el("button", { class: "btn", type: "button", onclick: () => { forgetMemory(k, x.id); dismissModal(false); keptDialog(rerender); } }, "Forget")))));
  }
  if (!any) body.append(el("p", { class: "faint" }, "Nothing kept yet. Tap the star beside a line you wrote to keep a person, a place or a thread from it."));
  await modal({ title: "Kept", body, actions: [{ label: "Close", value: false, class: "btn-primary" }] });
  rerender();
}

// ---------------------------------------------------------------- helpers
async function askDialog(rerender) {
  const q = el("input", { type: "text", "aria-label": "Your yes or no question", placeholder: "Is the farmer armed?" });
  const ok = await modal({
    title: "Ask the deck",
    body: el("div", {}, el("p", { class: "faint" }, "One card off the solo deck. Red is yes, black is no, and the rank says how firmly — the book's Tilt, read as a yes or no (a house aid)."), el("div", { class: "field" }, q)),
    actions: [{ label: "Turn a card", value: true, class: "btn-primary" }, { label: "Cancel", value: false }]
  });
  if (!ok) return;
  const question = q.value.trim() || "Does it go our way?";
  const { askTheDeck } = await import("./solo.js");
  const r = askTheDeck(question);
  addJournal({ kind: "oracle", q: question, answer: r.answer, card: { suit: r.card.suit, rank: r.card.rank } });
  haptic("roll");
  await modal({
    title: r.answer,
    body: el("div", {}, el("div", { class: "card-reveal" }, playingCard(r.card)), el("p", { class: "faint" }, question),
      // A yes/no to your question is not "good or bad for the Travelers": the card's colour
      // answers, its rank says how firmly. House reading, said so.
      el("p", { class: "faint" }, "Red is yes, black is no; the higher the card, the firmer the answer. A house reading of the book's Tilt.")),
    actions: [{ label: "Got it", value: true, class: "btn-primary" }]
  });
  rerender();
}

async function readingsDialog(rerender) {
  const options = readings();
  const choice = await modal({
    title: "Three readings",
    body: el("p", { class: "faint" }, "From the book's own tables for people and conversations. Take the one that fits."),
    actions: [...options.map((o) => ({ label: o, value: o })), { label: "Not these", value: false }]
  });
  if (!choice) return;
  chooseReading(choice);
  rerender();
}

// ---------------------------------------------------------------- the slim dash
function slimDash(cast, moved, beat) {
  const j = getJourney();
  const driver = j?.vehicle ? atTheWheel(j, cast) : null;
  const dash = el("nav", { class: "slimdash dashboard", "aria-label": "Dashboard" });
  const cluster = el("div", { class: "cluster" });
  for (const c of cast) {
    const hMax = maxHealth(c), pMax = maxHope(c);
    const health = c.state?.health ?? hMax, hope = c.state?.hope ?? pMax;
    cluster.append(el("a", {
      class: "instrument" + (c.state?.dead ? " is-dead" : "") + (driver?.id === c.id ? " is-driver" : "") + (moved[c.id] ? " is-moved" : ""),
      href: `#/sheet/${c.id}`,
      "aria-label": `${c.name || "Unnamed"}: ${isDronePilot(c) ? "Hull" : "Health"} ${health} of ${hMax}, Hope ${hope} of ${pMax}${tracksBliss(c) ? `, Bliss ${c.state?.bliss ?? 0}` : ""}`
    }, el("span", { class: "instrument-face" },
      gauge({ health, hMax, hope, pMax, bliss: tracksBliss(c) ? (c.state?.bliss ?? 0) : null }),
      portrait(c, { size: 26, frame: false }),
      driver?.id === c.id ? el("span", { class: "wheel-badge" }, icon("wheel", { size: 10 })) : null)));
  }
  // The Countdown, where it can be seen ticking.
  const stop = activeStop();
  if (stop?.countdown?.length && !stop.resolved) {
    cluster.append(el("a", { class: "instrument is-countdown" + (moved.countdown ? " is-moved" : ""), href: "#/solo", "aria-label": `Trouble (the Countdown): ${stop.countdownProgress || 0} of ${stop.countdown.length}` },
      el("span", { class: "instrument-face" }, ringDial(stop.countdownProgress || 0, stop.countdown.length, { tone: "danger", size: 40 })),
      el("span", { class: "instrument-word" }, "Trouble")));
  }
  dash.append(cluster);

  const combat = getCombat();
  // A fight that has ended since this beat is not still "needed now".
  const settled = (getJourney()?.fightEndedAt || 0) > (director().at || 0);
  const crisis = ["pressure", "crisis", "fighting"].includes(beat.id) && !settled;
  const helmetOn = cast.some((c) => c.state?.wearingCaster);
  const hurtCar = j?.vehicle && ((j.hull ?? j.vehicle.hull) < j.vehicle.hull || j.chase || (j.maneuverability != null && j.maneuverability < j.vehicle.maneuverability));
  const lamp = (href, mark, label, lit, badge = null) => el("a", {
    class: "lamp" + (lit ? " is-lit" : ""), href, "aria-label": label + (lit ? " — needed now" : ""), title: label
  }, icon(mark, { size: 18 }), badge ? el("span", { class: "lamp-badge" }, badge) : null);
  dash.append(el("div", { class: "lamps", role: "group", "aria-label": "Tools" },
    lamp("#/combat", "fight", "Fight", !!combat?.active || crisis, combat?.active ? `R${combat.round}` : null),
    lamp("#/hazards", "hazard", "Hazard", crisis && !combat?.active),
    lamp("#/neuro", "helmet", "Network", helmetOn),
    lamp("#/driving", "car", "Wheel", !!hurtCar)));
  return dash;
}


// ---------------------------------------------------------------- the book
/**
 * The journal read back as a book: a chapter per Stop, everything before the first Stop as
 * the road out, sessions marked where they ended. Read here, or keep it as a file.
 */
export function bookScreen() {
  const host = el("div");
  const rerender = () => host.replaceChildren(buildBook(rerender));
  host.append(buildBook(rerender));
  return host;
}

function buildBook(rerender) {
  const wrap = el("div", { class: "book manual" }, el("h1", {}, "The book"));
  wrap.append(explain("Everything this Journey has been, as it was played: what the game told you, what you chose and wrote, and what the dice said. A chapter for every Stop. Keep it as a file to read anywhere."));
  const name = getJourney()?.destination ? `The road to ${getJourney().destination}` : "The Journey";
  const parts = chapters();
  const empty = !getJournal().length;
  wrap.append(el("div", { class: "card book-cover" },
    el("p", { class: "book-title" }, name),
    el("p", { class: "faint" }, empty ? "Nothing written yet. Play a scene in solo mode and the book starts filling itself." : `${parts.filter((c) => c.n).length} chapter${parts.filter((c) => c.n).length === 1 ? "" : "s"} · ${getJournal().length} lines`),
    empty
      ? el("a", { class: "btn btn-primary", href: "#/session" }, "Start playing")
      : el("button", { class: "btn btn-primary", type: "button", onclick: () => downloadBook(name) }, "Save the book as a file")));
  // A long Journey is thousands of lines: drawing every one at once grew this page past
  // 13,000 elements by session twenty (the health soak). Each chapter is a fold that draws
  // its lines the first time it is opened; the newest starts open. The saved file has it all.
  parts.forEach((c, i) => {
    const list = el("ol", { class: "journal is-read" });
    const fold = el("details", { class: "card book-chapter", open: i === parts.length - 1 },
      el("summary", {}, el("h2", {}, c.n ? `Chapter ${c.n}: ${c.title}` : c.title),
        el("span", { class: "faint" }, ` ${c.entries.length} line${c.entries.length === 1 ? "" : "s"}`)),
      list);
    const draw = () => { if (fold.open && !list.childElementCount) list.append(...c.entries.map((e) => entryView(e, rerender, { readOnly: true }))); };
    fold.addEventListener("toggle", draw);
    draw();
    wrap.append(fold);
  });
  return wrap;
}

function downloadBook(name) {
  const blob = new Blob([bookMarkdown(name)], { type: "text/markdown" });
  const a = el("a", { href: URL.createObjectURL(blob), download: "electric-state-journal.md" });
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  showToast("The book is saved as a file.");
}
