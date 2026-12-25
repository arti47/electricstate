// Play mode: the app runs the session, one beat at a time.
//
// Everything else in this app is a reference you have to know how to use. #/play tells you
// the procedure; this performs it. One screen, one thing happening, two or three big
// buttons — press one and the next thing happens. No rule has to be known in advance and
// nothing has to be read first.
//
// It is not a separate game. Every beat writes to the same Journey, the same Stop record
// and the same roll log the manual screens use, so you can drop out of it at any point and
// carry on by hand, or come back and it picks up where the game actually is.
import { el, d6, pick, randomInt, d66Pick, onReset } from "./core.js";
import { SETTING, LOCATIONS, NPC_QUIRKS, NPC_REACTIONS } from "../data-gm.js";
import { MINOR_ENCOUNTERS, CONVERSATION_SUBJECTS, NPC_PERSONALITY, NPC_EMOTION,
         NPC_MOTIVE, NPC_METHOD } from "../data-solo.js";
import { ROUTE_FEATURES } from "../data-journey.js";
import { FIRST_NAMES, SURNAMES } from "../data-names.js";
import { SHIFT_NAMES, FUEL } from "../data.js";
import { listCharacters, getJourney, saveJourney, noteEvent, getRollLog, addJournal, getJournal, updateJournal, sessionNo } from "./store.js";
import { journalMode, callback, syncChapters } from "./journal.js";
import { buildJournal, tidy } from "./journal-view.js";
import { makeStop, saveStop, activeStop, setActiveStop, advanceCountdown, resolveStop, leaveStop, listStops, makeDryStop, hasTank, outOfFuel, OUT_OF_FUEL } from "./stops.js";
import { currentStep } from "./play.js";
import { Settings } from "./settings.js";
import { getCombat } from "./combat.js";
import { rollGender, splitPairedName, subj, Subj, obj } from "./pronouns.js";
import { travelerEvent } from "./solo.js";
import { rollFor, rollAttr } from "./roller.js";
import { advanceTime, debriefDue, tensePairs, risingTension, talkItThrough, raiseTension } from "./lifecycle.js";
import { showToast, explain, modal, diceRow, haptic } from "./ui.js";
import { sceneBand } from "./scene.js";
import { portrait, playingCard, gauge, windshieldFrame, fuelDial } from "./graphics.js";
import { maxHealth, maxHope, tracksBliss, isDronePilot, canRallyAlone } from "./derived.js";
import { icon } from "./icons.js";

/** Which picture each beat gets: the road at first light, a stop, trouble, nightfall. */
export const SCENE_FOR = { idle: "open", opening: "open", road: "road", rested: "close", arrived: "stop", scene: "stop",
  pressure: "crisis", crisis: "crisis", fighting: "crisis", wrap: "close", "no-one": "open",
  "no-destination": "open", "no-vehicle": "open", "no-tension": "open", "journey-over": "close" };

const someone = () => {
  const gender = rollGender(randomInt);
  return { gender, name: `${splitPairedName(pick(FIRST_NAMES), gender)} ${pick(SURNAMES)}` };
};

// ------------------------------------------------------------------ the state
const blank = () => ({ beat: "idle", log: [], scenes: 0, stopId: null });
// Always whole: any screen that writes one field of the director (the Journey screen resets
// `routeSeen`) must not leave Play reading a record with no log.
export const director = () => ({ ...blank(), ...(getJourney()?.director || {}) });
const write = (patch) => {
  const j = getJourney() || {};
  saveJourney({ ...j, director: { ...director(), ...patch } });
};

/** One line of what happened, newest first. This is the session as the table saw it. */
function say(text, kind = "") {
  const d = director();
  // `at` marks when this beat was told, so a roll made after it can move the story on.
  write({ log: [{ id: `${Date.now()}-${d.log.length}`, text, kind }, ...d.log].slice(0, 40), at: Date.now(), card: null });
  noteEvent("scene", text);
  // In solo play the journal is the record: every beat the game tells is a line in it.
  // Arriving opens a chapter: the heading goes in before the arrival line, not after it.
  if (journalMode() && kind === "arrive") syncChapters();
  if (journalMode()) addJournal({ kind: "beat", beat: kind, text });
}

/** Someone or somewhere you chose to keep, now and then brought back into the road. */
function recall() {
  const line = journalMode() ? callback() : null;
  if (line) say(line, "callback");
}

// A new session is a new evening, not a new road: how far along the rolled route the group
// has got carries over.
export function resetDirector() { write({ ...blank(), routeSeen: director().routeSeen || 0 }); }

// -------------------------------------------------------------- the narration
// Concrete sentences built from the book's own tables, so a beat is something that has
// happened rather than a category of thing that could.

/**
 * Whoever has their hands on the wheel: the Journey's `driverId` while that Traveler is
 * alive, else the first living one. The Driving screen, the dashboard and the narration all
 * read this, so they never disagree about who is driving.
 */
export function atTheWheel(j = getJourney(), cast = listCharacters()) {
  const living = cast.filter((c) => !c.state?.dead);
  return living.find((c) => c.id === j?.driverId) || living[0] || null;
}

/** Hand the wheel on: +1 to the next living Traveler, -1 to the one before. */
export function passTheWheel(step = 1) {
  const j = getJourney() || {};
  const living = listCharacters().filter((c) => !c.state?.dead);
  if (living.length < 2) return null;
  const now = atTheWheel(j, living);
  const next = living[(living.findIndex((c) => c.id === now?.id) + step + living.length) % living.length];
  saveJourney({ ...j, driverId: next.id });
  // The beat on the glass may say who is driving ("X is driving, out past…"). It is the present,
  // so it follows the wheel — in the director and in its journal line, which are matched by
  // text — and the record notes the change, so the story says when it happened.
  if (now && next && now.id !== next.id) {
    const was = `${now.name} is driving`, is = `${next.name} is driving`;
    // The card shows director.now; the log and the journal keep the same sentence.
    const d = director();
    if (d.now?.includes(was)) {
      const oldText = d.now, newText = oldText.replace(was, is);
      write({ now: newText, log: d.log.map((x, i) => (i === 0 && x.text === oldText ? { ...x, text: newText } : x)) });
      const line = [...getJournal()].reverse().find((e) => e.kind === "beat" && e.text === oldText);
      if (line) updateJournal(line.id, { text: newText });
    }
    noteEvent("scene", `${next.name} takes the wheel.`);
    if (journalMode()) addJournal({ kind: "consequence", text: `${next.name} takes the wheel.` });
  }
  return next;
}

function openingLine() {
  const j = getJourney() || {};
  const cast = listCharacters();
  const driver = atTheWheel(j, cast);
  // The Journey's own Shift, so the narration and the clock never disagree.
  const shift = j.shift || SHIFT_NAMES[0];
  const weather = pick(SETTING.weather).toLowerCase();
  const where = j.start ? `out past ${j.start}` : "somewhere between two places with no names";
  const dest = j.destination ? ` You are still heading for ${j.destination}.` : "";
  // What the group rolled and wrote on the Journey screen is the road this scene is on.
  const route = j.route ? ` Route: ${j.route}.` : "";
  const car = (j.vehicleDetails || []).length ? ` The ${j.vehicle?.label || j.vehicle?.name || "car"}: ${pick(j.vehicleDetails)}.` : "";
  return driver
    ? `${shift}. ${weather.charAt(0).toUpperCase()}${weather.slice(1)}. ${driver.name} is driving, ${where}.${dest}${route}${car}`
    : `${shift}. ${weather}. The road runs ${where}.${dest}${route}${car}`;
}

function roadLine() {
  if (d6() > 3) {
    // The route features rolled for this Journey come first, in order, so the road you
    // rolled is the road you drive; once they are all passed, the table supplies more.
    const j = getJourney() || {};
    const rolled = j.routeFeatures || [];
    const seen = director().routeSeen || 0;
    if (seen < rolled.length) {
      write({ routeSeen: seen + 1 });
      return { text: `Ahead of you: ${rolled[seen]}.`, stop: false, place: rolled[seen] };
    }
    const place = pick(ROUTE_FEATURES);
    return { text: `Ahead of you: ${place}.`, stop: false, place };
  }
  const encounter = MINOR_ENCOUNTERS[d6() + 1] || pick(Object.values(MINOR_ENCOUNTERS));
  const who = someone();
  return {
    text: `${encounter.replace(/\.$/, "")}. ${who.name} is there, and has already seen you.`,
    stop: false, who
  };
}

// Table entries are fragments with no fixed part of speech: they go after a label and a
// colon, never inside a sentence.
function arrivalLine(stop, place = null) {
  const here = String(place || pick(LOCATIONS)).replace(/\.$/, "");
  // A sight on the road can be a dog as easily as a town: it is what you saw, not "the place".
  return `You stop. ${place ? "What you saw" : "The place"}: ${here}. In the way: ${stop.blocker.replace(/\.$/, "")} — you are not driving through that today. What you need here: ${String(stop.need).replace(/\.$/, "")}.`;
}

/** The tank ran dry on the road: the car stops, and getting fuel is what this Stop is about. */
const DRY_LINE = () => `The engine dies. The tank is empty, and nobody drives on until it is filled. The place: ${String(pick(LOCATIONS)).replace(/\.$/, "")}. What you need here: Fuel.`;

/** Pulling over for what the road put in front of you: the same people, played out. */
function encounterLine(enc) {
  const who = enc.who || someone();
  return `You pull over. ${enc.text}${enc.text.includes(who.name) ? "" : ` ${who.name} is there.`} Ideas for ${obj(who)}. Mood: ${pick(NPC_EMOTION_LIST).toLowerCase()}. Driven by: ${pick(NPC_MOTIVE_LIST).toLowerCase()}.`;
}

/** What a scene is about, so the page can ask what the card means for it. Set as it is told. */
let about = "this";
onReset(() => { about = "this"; });

function sceneLine(stop) {
  const who = someone();
  about = who.name;
  const roll = 2 + randomInt(11);
  const reaction = (NPC_REACTIONS.find((r) => roll >= r.roll[0] && roll <= r.roll[1]) || NPC_REACTIONS[2]).reaction.toLowerCase();
  const options = [
    () => `${who.name} finds you first — ${reaction}. ${Subj(who)} wants to talk about one thing: ${pick(CONVERSATION_SUBJECTS).toLowerCase()}.`,
    () => `${who.name} is here. Ideas for ${obj(who)}. Type: ${pick(NPC_PERSONALITY_LIST).toLowerCase()}. Mood: ${pick(NPC_EMOTION_LIST).toLowerCase()}. Driven by: ${pick(NPC_MOTIVE_LIST).toLowerCase()}. Way of getting it: ${pick(NPC_METHOD_LIST).toLowerCase()}.`,
    () => `An argument, loud, and both sides look round at you. One side: ${stop.conflict.a}. The other: ${stop.conflict.b}. Over: ${String(stop.conflict.over).toLowerCase()}.`,
    () => `${who.name} says to be careful at one place here, and will not say why. The place: ${pick(stop.locations).replace(/\.$/, "")}.`,
    () => `${who.name} is the only one here who will answer a question. Quirk: ${d66Pick(NPC_QUIRKS).toLowerCase().replace(/\.$/, "")}.`
  ];
  const told = pick(options)();
  if (told.startsWith("An argument")) about = "this argument";
  return told;
}

/**
 * The question to answer with your own story. The app deals a card and some fragments; joining
 * them is the player's part, and nobody who has not played before knows that is being asked.
 */
export function meaningQuestion(state = director()) {
  const t = state.card?.tilt;
  if (state.beat === "scene" && t) {
    return `How does ${state.about || "this"} ${t.good ? "help you" : "make things worse"}, ${t.much}?`;
  }
  if (state.beat === "scene" && state.card) return `What does ${state.about || "this"} change?`;
  if (state.beat === "pressure" || state.beat === "crisis") return "Who or what in your story is behind this?";
  return null;
}

const NPC_PERSONALITY_LIST = Object.values(NPC_PERSONALITY);
const NPC_EMOTION_LIST = Object.values(NPC_EMOTION);
const NPC_MOTIVE_LIST = Object.values(NPC_MOTIVE);
const NPC_METHOD_LIST = Object.values(NPC_METHOD);

function travelerEventLine() {
  const cast = listCharacters();
  if (!cast.length) return null;
  const ch = pick(cast);
  const event = travelerEvent().event;
  about = "this";
  // An event about the Flaw or the Dream says which one, so nobody has to go and look.
  const flaw = /flaw/i.test(event) && ch.flaw ? ` The Flaw: ${String(ch.flaw).replace(/\.$/, "")}.` : "";
  const dream = /dream/i.test(event) && ch.dream ? ` The Dream: ${String(ch.dream).replace(/\.$/, "")}.` : "";
  return `This one is about ${ch.name}. ${event}${flaw}${dream}`;
}

// ----------------------------------------------------------------- the script
/**
 * What a Stop leaves to do, in order, on the story itself: talk it through while there is
 * Tension to turn into Hope, look back on the session, and only then end the Journey. All
 * three were on the Time screen, where nothing in Play ever sent anyone.
 */
function closing(state, last) {
  const pairs = state.talked ? [] : tensePairs();
  // Lit only when a talk would give somebody Hope back; otherwise it is there, but quiet.
  const worn = pairs.some((p) => p.some((c) => (c.state?.hope ?? maxHope(c)) < maxHope(c)));
  const owed = debriefDue();
  // Exactly one of these is lit: the talk, the debrief, the ending, or the road.
  const lit = worn && (owed || !last) ? "talk" : owed ? "debrief" : last ? "end" : "road";
  return [
    pairs.length ? { label: "Talk it through", act: "talk", primary: lit === "talk", hint: "Tension goes down, Hope comes back" } : null,
    // Sleeping was only ever on the Time screen, and nobody hurt found it there.
    last ? null : REST,
    owed ? { label: "End the session", href: "#/time/debrief", primary: lit === "debrief", hint: "Get better at something. You can play on after" } : null,
    last ? { ...last, primary: lit === "end" } : null,
    { label: "Keep driving", act: "road", primary: lit === "road", hint: outOfFuel() ? "The tank is empty. You will not get far" : "The story is not done yet" }
  ].filter(Boolean);
}

/** One Shift slept: wounds close, sleep and food are counted, the clock moves on. */
const REST = { label: "Rest and sleep", act: "rest", hint: "5 to 10 hours pass. Wounds start to heal" };

/** Out of fuel, said where the story is — it used to be a number on another screen. */
export function fuelNote(j = getJourney(), beat = "road") {
  if (!j || j.ended || !outOfFuel(j)) return null;
  // Stopped by the empty tank itself: the way to fill it is there all through the Stop.
  if (activeStop()?.dry && STOP_BEATS.includes(beat)) return "Bought or found fuel?";
  // Otherwise said on the road and around a Stop, where something can be done about it.
  if (!["opening", "road", "rested", "arrived", "wrap"].includes(beat)) return null;
  return "The tank is empty. Fill it, or you are stuck the next time you drive.";
}

/** What still stands in the way at this Stop, so "when is this place finished?" has an answer. */
export function stopGoal(beat) {
  const stop = activeStop();
  if (!stop || stop.resolved || stop.left || !["scene", "pressure", "crisis"].includes(beat.id)) return null;
  const end = (t) => String(t || "").replace(/\.$/, "");
  return `In the way: ${end(stop.blocker)}. You need: ${end(stop.need)}.`;
}

/** Where the story was left, for the first screen of a later session. */
function lastTime() {
  const stop = [...listStops()].reverse().find((s) => s.resolved || s.left);
  if (stop) return `Last time: ${String(stop.name || stop.blocker).replace(/\.$/, "")} — ${stop.resolved ? "you dealt with it" : "you drove away and left it"}.`;
  return "Last time you were out on the road.";
}

/** A card moved the Tension between two Travelers: say so with a button, not a rule to look up. */
function tensionChoice(state) {
  if (state.tensionCue === "up" && risingTension().length) {
    return { label: "Raise the Tension", act: "raise", primary: true, hint: "Choose who feels it more" };
  }
  if (state.tensionCue === "down" && tensePairs().length) {
    return { label: "Talk it through", act: "talk", primary: true, hint: "Tension goes down, Hope comes back" };
  }
  return null;
}

/**
 * Each beat is what is happening now, what the table should do about it, and two to four
 * buttons. Every button either advances the story or opens the screen that resolves it —
 * none of them requires knowing a rule first.
 */
export function beatFor(state = director()) {
  const stop = activeStop();
  const combat = getCombat();
  const cast = listCharacters();

  if (!cast.length) {
    return { id: "no-one", heading: "Nobody to play yet",
      now: "You need at least one Traveler before anything can happen.",
      you: "Make one — it takes a minute, and every field can be rolled.",
      choices: [{ label: "Make a Traveler", href: "#/create", primary: true }] };
  }

  // The Journey has to exist before a session can run on it. The same ladder the home card
  // and Running a session use, so all three always agree on what is missing.
  const ladder = currentStep();
  if (ladder.phase === "setup" || ladder.phase === "done" || ladder.id === "player-ready") {
    return { id: ladder.id, heading: ladder.title, now: ladder.blurb, you: ladder.aside || null, step: ladder.step,
      choices: ladder.actions };
  }

  // A Stop resolved somewhere else (the Solo or GM tools) while Play sat idle: Play picks
  // the story up at its end, not at "Ready when you are".
  if (ladder.id === "stop-resolved" && state.beat === "idle") {
    return { id: "wrap", heading: "That is the Stop", now: RESOLVED_LINE,
      you: WRAP_LINE,
      choices: closing(state) };
  }

  // The planned Stops are all played: between Stops, say so instead of driving on blind.
  if (ladder.id === "journey-end" && ["idle", "wrap"].includes(state.beat)) {
    return { id: ladder.id, heading: ladder.title, now: ladder.blurb, you: null,
      choices: closing(state, { ...ladder.actions[0], hint: "Three dice each, for what comes after" }) };
  }

  if (combat?.active) {
    return { id: "fighting", heading: `A fight — round ${combat.round}`,
      now: "Somebody swung first. Nothing else happens until this is over.",
      you: "Work through the tracker: everyone gets a move and an action. Come back here when it ends.",
      choices: [{ label: "Go to the fight", href: "#/combat", primary: true }] };
  }

  switch (state.beat) {
    case "idle":
      if (sessionNo() > 1) {
        return { id: "idle", heading: `Session ${sessionNo()}`, now: lastTime(),
          you: "The story goes on from there. Press the button and the app tells you what happens next.",
          choices: [{ label: "Carry on", act: "open", primary: true, hint: "Back on the road" }] };
      }
      return { id: "idle", heading: "Ready when you are",
        now: `The ${(getJourney()?.vehicle?.name || "car").toLowerCase().replace(/^([24])wd/, "$1WD")} is packed and the road is out there.`,
        you: "Press the button. The app will tell you what is happening and what to do about it, one thing at a time.",
        choices: [{ label: "Start playing", act: "open", primary: true }] };

    case "opening":
      return { id: "opening", heading: "The session opens",
        now: state.now,
        you: "Picture it for a moment. Then get moving.",
        choices: [{ label: "Drive on", act: "road", primary: true, hint: "See what is out there" },
                  { label: "Something happens here", act: "scene", hint: "A scene before you set off" }] };

    case "road":
      return { id: "road", heading: "On the road",
        now: state.now,
        you: outOfFuel() ? "Stop for this, or fill the tank before you drive on." : "You can stop for this or drive past. Neither is wrong.",
        // Someone on the road is an encounter to deal with; a sight is a place you can stop at.
        choices: [state.roadside ? { label: "Stop and deal with it", act: "encounter", primary: true, hint: "Play out this meeting" }
                  : { label: "Stop here", act: "arrive", primary: true, hint: "The story happens at this place" },
                  { label: "Drive past", act: "road", hint: outOfFuel() ? "The tank is empty. You will not get far" : "See what comes next" },
                  { label: "Roll for it", href: "#/dice", hint: "You try something that could fail" }, REST] };

    case "rested":
      return { id: "rested", heading: "You rest", now: state.now,
        you: "When you are ready, the road goes on.",
        choices: [{ label: "Drive on", act: "road", primary: true, hint: "See what is out there" },
                  { label: "Something happens here", act: "scene", hint: "A scene before you set off" }] };

    case "encounter":
      // A roadside encounter is a scene of its own, not a Stop: deal with it, then drive on.
      return { id: "encounter", heading: "By the road", now: state.now, after: "road",
        you: "Imagine what you do. Roll if it could go badly. When it is done, the road is still there.",
        choices: [{ label: "Roll for it", href: "#/dice", primary: true, hint: "You try something that could fail" },
                  { label: "Back on the road", act: "road", hint: "This meeting is over" },
                  { label: "Stay — this is where we stop", act: "arrive", hint: "Make this the next Stop: a longer story" }] };

    case "arrived":
      return { id: "arrived", heading: stop?.dry ? "Out of fuel" : "You have arrived", now: state.now,
        // The ring on the dash is the only sign of the Countdown, and it had no words.
        you: stop?.dry ? "Find fuel: ask, trade, search or take it. Start with whoever is here. The ring marked Trouble fills as things get worse."
          : "Look around and talk to somebody first. The ring marked Trouble, at the bottom, fills as things here get worse. When it is full, it all comes to a head.",
        choices: [{ label: "Someone approaches", act: "scene", primary: true, hint: "Meet who is here" },
                  { label: "Look around", act: "scene", hint: "See what this place holds" },
                  { label: "Roll for something", href: "#/dice", hint: "You try something that could fail" }] };

    case "scene":
      // Every third scene at a Stop, the clock is the next thing to press: someone who only
      // ever presses the lit button must still reach the Countdown and the crisis.
      // A scene before any Stop has the road to go back to: without it, "Something happens here"
      // led from scene to scene with no way to ever arrive anywhere.
      return { id: "scene", heading: `Scene ${state.scenes}`, now: state.now,
        after: !stop ? "road" : state.scenes % 3 === 0 ? "pressure" : "scene",
        you: "Imagine what you do. If it could go badly, roll — one 6 is a success. If it could not, it just works.",
        choices: withCue(state, [
          { label: "Roll for it", href: "#/dice", primary: true, hint: "You try something that could fail" },
          { label: "Next thing that happens", act: "scene", hint: "Stay and see more" },
          ...(stop ? [{ label: "Time passes", act: "pressure", hint: "This scene is finished. The trouble grows" },
            { label: "We have solved it", act: "resolve", hint: stop.dry ? "You have fuel: half a tank" : "You can get past what is in the way" }]
            : [{ label: "Back on the road", act: "road", hint: "Drive on to somewhere new" }])]) };

    case "pressure":
      return { id: "pressure", heading: "It gets worse", now: state.now,
        you: "Things are worse now. Do something about it.",
        choices: [{ label: "What happens next", act: "scene", primary: true, hint: "A new scene, with this going on" },
                  { label: "Roll for it", href: "#/dice", hint: "You try something that could fail" },
                  { label: "More time passes", act: "pressure", hint: "Nothing left to do here. The trouble grows" }] };

    case "crisis":
      return { id: "crisis", heading: "This is the crisis", now: state.now,
        you: outOfFuel() ? "Settle it now, or get away from it." : "Settle it now, or drive away from it.",
        // Talking is lit, not fighting: the fight is the longest and riskiest way out, and a
        // newcomer presses whatever is lit.
        choices: [{ label: "Talk it down", href: "#/dice", attr: "empathy", primary: true, hint: "One Empathy roll to win the other side over" },
                  { label: "It comes to a fight", href: "#/combat", hint: "Risky, and it takes a while" },
                  { label: "We solved it", act: "resolve", hint: stop?.dry ? "You have fuel: half a tank" : "Once you have settled it" },
                  // With an empty tank nobody drives anywhere.
                  outOfFuel() ? { label: "We get away on foot", act: "leave", hint: "Leave it unfinished. The tank stays empty" }
                    : { label: "We drive out and leave it", act: "leave", hint: "Run, and leave it unfinished" }] };

    case "wrap":
      return { id: "wrap", heading: "That is the Stop", now: state.now,
        you: WRAP_LINE,
        choices: closing(state) };

    default:
      return beatFor({ ...state, beat: "idle" });
  }
}

/** The Tension a card just moved comes first; the scene's own choices go quiet until then. */
function withCue(state, choices) {
  const cue = tensionChoice(state);
  return cue ? [cue, ...choices.map((c) => ({ ...c, primary: false }))] : choices;
}

// ------------------------------------------------------------------ keeping in step
const STOP_BEATS = ["arrived", "scene", "pressure", "crisis"];
const WRAP_LINE = "This is a good moment to stop playing, if you like. Ending the session is where a Traveler gets better at something.";
const RESOLVED_LINE = "It is dealt with. Not tidily, probably, but the road ahead is open again.";

/**
 * The director keeps its own place in the story, but the story also moves on the other
 * screens: a Stop built on the GM screen or generated in solo, a Countdown fired there, a
 * Blocker resolved there. Before showing a beat, catch up with the real game — otherwise
 * Play says "ready when you are" while the GM screen is three Countdown steps into a Stop.
 */
export function reconcile() {
  const state = director();
  const stop = activeStop();

  // A Stop is in play that this screen did not open: arrive at it.
  if (stop && !stop.resolved && state.stopId !== stop.id) {
    const now = arrivalLine(stop);
    say(now, "arrive");
    write({ beat: "arrived", now, stopId: stop.id, scenes: 0, firedSeen: stop.countdownProgress || 0 });
    return;
  }
  if (!state.stopId || !STOP_BEATS.includes(state.beat)) return;

  // Filled up on the Journey screen: an empty tank was all that held you here.
  if (stop?.dry && stop.id === state.stopId && !stop.resolved && !outOfFuel()) resolveStop(stop.id);
  const mine = listStops().find((x) => x.id === state.stopId);
  if (!mine) { write({ beat: "idle", stopId: null, now: null }); return; }

  // Resolved somewhere else: the Stop is over here too.
  if (mine.resolved) {
    say(RESOLVED_LINE, "wrap");
    write({ beat: "wrap", now: RESOLVED_LINE });
    return;
  }

  // Its Countdown ran on somewhere else: say the newest step, as if it had fired here.
  const fired = mine.countdownProgress || 0;
  if (fired > (state.firedSeen ?? 0) && mine.countdown?.[fired - 1]) {
    const now = `${mine.countdown[fired - 1]} (${fired} of ${mine.countdown.length})`;
    say(now, "pressure");
    write({ beat: fired >= mine.countdown.length ? "crisis" : "pressure", now, firedSeen: fired });
  }
}

// --------------------------------------------------------------- the machinery
/** A new Stop becomes the one in play, and Play says so. */
function arriveAt(stop, now) {
  saveStop(stop, { makeActive: true });
  setActiveStop(stop.id);
  say(now, "arrive");
  // A new Stop, and something new to talk through after it.
  write({ beat: "arrived", now, stopId: stop.id, scenes: 0, firedSeen: 0, talked: false, roadPlace: null, roadside: null });
}

export function advance(act) {
  const state = director();
  const stop = activeStop();

  if (act === "open") {
    const now = openingLine();
    say(now, "open");
    write({ beat: "opening", now, scenes: 0 });
    return;
  }

  if (act === "road") {
    // An empty tank stops the car: getting fuel is the next problem, not the next stretch of road.
    if (outOfFuel()) { arriveAt(makeDryStop(), DRY_LINE()); return; }
    // A stretch of road is hours: the clock moves a Shift (driving, not resting; asleep on
    // the Night Shift), so the narration's Shift and the Time screen agree.
    const j = getJourney();
    if (j && state.beat !== "idle") {
      const night = (j.shift || SHIFT_NAMES[0]) === SHIFT_NAMES[SHIFT_NAMES.length - 1];
      advanceTime("shift", { resting: false, travelled: !!j.vehicle, slept: night, fed: true });
    }
    const line = roadLine();
    say(line.text, "road");
    recall();
    // What is on the road is kept, so stopping for it plays out that thing, not a new one.
    write({ beat: "road", now: line.text, roadside: line.who ? { text: line.text, who: line.who } : null, roadPlace: line.place || null });
    return;
  }

  if (act === "rest") {
    // The Time screen's own Shift, with everybody resting, asleep and fed.
    const notes = advanceTime("shift", { resting: true, slept: true, fed: true, travelled: false });
    const now = `You stop, eat and sleep. ${notes.filter((n) => n !== "Nothing changed.").join(" ")}`.trim();
    say(now, "rest");
    // After a Stop the session can still end here; on the road, the road is still there.
    write({ beat: state.beat === "wrap" ? "wrap" : "rested", now });
    return;
  }

  if (act === "encounter") {
    const enc = state.roadside;
    if (!enc) { advance("arrive"); return; }
    const now = encounterLine(enc);
    say(now, "scene");
    write({ beat: "encounter", now, roadside: null });
    return;
  }

  if (act === "arrive") {
    let fresh = makeStop("");
    // The table can say "Out of fuel" with fuel in the tank. Then this is where it ran out;
    // for something without a tank it means nothing, so the table is rolled again.
    for (let i = 0; i < 20 && fresh.blocker === OUT_OF_FUEL && !hasTank(); i++) fresh = makeStop("");
    if (fresh.blocker === OUT_OF_FUEL && hasTank()) {
      saveJourney({ ...getJourney(), fuel: 0 });
      arriveAt(makeDryStop(), DRY_LINE());
    } else arriveAt(fresh, arrivalLine(fresh, state.roadPlace));
    return;
  }

  if (act === "scene") {
    const scenes = (state.scenes || 0) + 1;
    // Every third scene turns on the Travelers themselves, which is what keeps a session
    // about these people rather than about the obstacle.
    const told = (scenes % 3 === 0 && travelerEventLine())
      || (stop ? sceneLine(stop) : openingLine());
    // What just got worse is still going on: say so, or the next scene reads as unrelated.
    const now = state.beat === "pressure" && state.now ? `${told} Still going on: ${state.now.replace(/ \(\d+ of \d+\)$/, "")}` : told;
    say(now, "scene");
    recall();
    // The card may already have moved the Tension; the scene's own event can too.
    write({ beat: "scene", now, scenes, about, tensionCue: cueFrom(now) });
    return;
  }

  if (act === "pressure") {
    if (!stop) { advance("scene"); return; }
    // Time passing at a Stop is a Stretch on the real clock, as well as a Countdown step.
    if (getJourney()) advanceTime("stretch", { resting: false, fed: true });
    const fired = advanceCountdown(stop.id);
    if (!fired) {
      const now = "It has all happened. Whatever this place was going to do to you, it has done.";
      say(now, "crisis");
      write({ beat: "crisis", now });
      return;
    }
    const now = `${fired.step} (${fired.index} of ${fired.of})`;
    say(now, "pressure");
    write({ beat: fired.index >= fired.of ? "crisis" : "pressure", now, firedSeen: fired.index });
    return;
  }

  if (act === "resolve") {
    if (stop) resolveStop(stop.id);
    const now = RESOLVED_LINE;
    say(now, "wrap");
    write({ beat: "wrap", now });
    return;
  }

  if (act === "leave") {
    if (stop) leaveStop(stop.id);
    const now = outOfFuel() ? "You get away on foot and leave it unresolved. There is still no fuel in the tank."
      : "You get back in the car and leave it unresolved. It will still be true tomorrow.";
    say(now, "wrap");
    write({ beat: "wrap", now });
  }
}

/**
 * Solo is played with a deck: every "what happens next" turns a card. A face card fires its
 * suit's event (the same one the Solo screen would), a number card is a Tilt on the scene.
 * The card goes on the beat, and anything it fired — a Countdown step above all — is the
 * same record the Solo and GM screens read.
 */
export async function soloCard() {
  if (!Settings.solo() || Settings.playMode() === "player") return;
  const { drawForStory, tiltSentence, degreeWord } = await import("./solo.js");
  const drawn = await drawForStory({ autoShuffle: true });
  if (!drawn) return;
  const line = drawn.event
    ? `${drawn.note}${drawn.extra ? ` — ${drawn.extra}` : ""}`
    : tiltSentence(drawn.tilt, "This scene");
  say(`Card: ${drawn.card.rank}${{ spades: "♠", hearts: "♥", diamonds: "♦", clubs: "♣" }[drawn.card.suit]}. ${line}`, "card");
  const card = { suit: drawn.card.suit, rank: drawn.card.rank, line, left: drawn.left, shuffled: drawn.shuffled,
    tilt: drawn.tilt ? { good: drawn.tilt.good, much: degreeWord(drawn.tilt) } : null };
  write({ card });
  return card;
}

/** "A conversation increases / lowers Tension" is something to do, not only to read. */
const cueFrom = (text) => (/increases Tension/.test(text || "") ? "up" : /lowers Tension/.test(text || "") ? "down" : null);

/** Whose move it is in group play (null with one Traveler): the beat names them. */
const canRoll = (c) => !c.state?.dead && (c.state?.health ?? 1) > 0 && (c.state?.hope ?? 1) > 0;
export function whoseTurn(state = director()) {
  // Nobody at 0 Health or 0 Hope can roll, so the move passes over them.
  if (listCharacters().filter((c) => !c.state?.dead).length < 2) return null;
  const cast = listCharacters().filter(canRoll);
  return cast.length ? cast[(state.turn || 0) % cast.length] : null;
}

/** Who the dice will open for, said only where there is something to roll. */
export function turnLine(choices) {
  const who = choices.some((c) => c.href === "#/dice") ? whoseTurn() : null;
  return who && !getJourney()?.ended ? `If you roll: ${(who.name || "Unnamed").split(" ")[0]}` : null;
}

/** A dice link on a beat rolls for whoever has the move, not for the first Traveler. */
export function rollForTurn(attr = null) {
  const who = whoseTurn() || listCharacters().find((c) => !c.state?.dead);
  if (!who) return;
  // Talking somebody round starts on Empathy; the other three are still one tap away.
  if (attr) rollAttr(who.id, attr); else rollFor(who.id);
}

/**
 * Press a choice. A new scene turns its card first, so the record reads in the order it
 * happened: the card, then what it brought about. (The beat's own line clears the card from
 * the glass, so it is put back on after.)
 */
export async function playAct(act) {
  // Tension is settled inside the moment: the beat, the move and the clock all stay put.
  if (act === "talk") { if (await talkItThrough()) write({ talked: true, tensionCue: null }); return; }
  if (act === "raise") { if (await raiseTension()) write({ tensionCue: null }); return; }
  // With two or more Travelers the move passes round the table, one beat each.
  const moves = (director().turn || 0) + 1;
  write({ turn: moves });
  if (act !== "scene") { advance(act); return; }
  const card = await soloCard();
  advance(act);
  if (card) write({ card, ...(cueFrom(card.line) ? { tensionCue: cueFrom(card.line) } : {}) });
}

// ==================================================================== screen
export function sessionScreen() {
  const host = el("div");
  const rerender = () => host.replaceChildren(build(rerender));
  host.append(build(rerender));
  return host;
}

/**
 * Which choice is lit right now. Back from the dice with a result, the roll was the thing to
 * do, so the next press is whatever happens because of it — not the same Roll again. Back
 * from the fight the crisis sent you to, settling it is the next thing, not another fight.
 */
export function settleChoices(state, beat, lastRoll, j) {
  const rolled = lastRoll && state.at && lastRoll.ts > state.at;
  let choices = beat.choices;
  const fought = state.at && (j?.fightEndedAt || 0) > state.at;
  // Back from a fight: a won fight settles it; a lost one leaves driving out as the way on.
  if (beat.id === "crisis" && fought) {
    const way = j?.fightWon === false ? "leave" : "resolve";
    choices = choices.map((c) => ({ ...c, primary: c.act === way }));
  }
  let rolledNow = false, said = null;
  // Somebody down at 0 Health comes before the road: see to the wounded first.
  const down = listCharacters().find((c) => !c.state?.dead && (c.state?.health ?? 1) === 0);
  if (down && ["opening", "road", "rested", "wrap", "encounter", "crisis"].includes(beat.id)) {
    // Dying: the death rolls are on the sheet. Stabilized: time lets ${down.name} rally alone.
    // …and if something stops a lone recovery (disease, hunger, cold), waiting does nothing:
    // the sheet, where someone else can rally the downed Traveler, is the way on.
    const dyingNow = (!down.state?.stabilized || !canRallyAlone(down)) && !isDronePilot(down);
    choices = [dyingNow ? { label: `See to ${down.name}`, href: `#/sheet/${down.id}`, primary: true }
      : { label: `Let time pass while ${down.name} comes round`, href: "#/time", primary: true },
      ...choices.map((c) => ({ ...c, primary: false }))];
    return { choices, rolledNow, you: dyingNow && !down.state?.stabilized ? `${down.name} is dying. See to ${obj(down)} first.` : `${down.name} is down, and will live.` };
  }
  if (!fought && rolled && choices.some((c) => c.primary && c.href === "#/dice") && choices.some((c) => c.act)) {
    const next = (beat.after && choices.find((c) => c.act === beat.after))
      || choices.find((c) => c.act && c.act !== "resolve" && c.act !== "leave") || choices.find((c) => c.act);
    // At the crisis the roll was the talk: a 6 settles it. Without one, cutting your losses is
    // the next thing to press; the fight and "We solved it" stay there for anyone who wants them.
    const atCrisis = beat.id === "crisis", won = (lastRoll.dice || []).includes(6);
    const lit = atCrisis ? choices.find((c) => c.act === (won ? "resolve" : "leave")) : next;
    if (atCrisis) said = won
      ? "It worked. Whoever is behind this gives way, and the trouble here is over."
      : `No 6: talking did not work. ${outOfFuel() ? "Get away on foot" : "Drive out and leave it"}, or fight.`;
    choices = choices.map((c) => ({ ...c, primary: c === lit }));
    // The roll now fills the card, so the way on comes first or it is under the fold.
    if (atCrisis) choices.sort((a, b) => Number(b.primary) - Number(a.primary));
    // A talk that failed is not offered again under a line that says it did not work.
    if (atCrisis && !won) choices = choices.filter((c) => c.href !== "#/dice");
    // Whether a success settles the whole Stop is the player's call: say so.
    if (beat.id === "scene" && won && choices.some((c) => c.act === "resolve")) {
      const first = (c) => (c.primary ? 0 : c.act === "resolve" ? 1 : 2);   // the two it names, side by side
      choices.sort((a, b) => first(a) - first(b));
      said = "It worked. If that gets you past what is in the way, press “We have solved it”. If not, see what happens next.";
    }
    rolledNow = true;
  }
  return { choices, rolledNow, said };
}

/** One choice on a beat: its name, and in a few plain words what pressing it does. */
export function choiceButton(c, beat, onclick) {
  const props = { class: "btn" + (c.primary ? " btn-primary" : "") + (c.hint ? " has-hint" : ""), onclick,
    "data-bot": "beat-choice", "data-bot-beat": beat.id, "data-bot-act": c.act || c.href, "data-bot-lit": c.primary ? "1" : null };
  const inside = [el("span", {}, c.label), c.hint ? " " : null, c.hint ? el("small", { class: "choice-hint" }, c.hint) : null];
  return c.href ? el("a", { ...props, href: c.href }, ...inside) : el("button", { ...props, type: "button" }, ...inside);
}

function build(rerender) {
  reconcile();
  const state = director();
  const beat = beatFor(state);
  const j = getJourney();
  // Solo play is a journal; a table with a GM keeps the dashboard.
  const journaling = journalMode() && listCharacters().length > 0;
  document.documentElement.toggleAttribute("data-journal", journaling);
  if (journaling) return buildJournal(rerender, state, beat, j);
  const wrap = el("div", { class: "dash" }, el("h1", {}, "Play"));
  wrap.append(explain("You are in the driver's seat. The road ahead tells you what is happening; press the lit button to see what happens next. Tap a gauge to open that Traveler. The lights on the dash open the tools for a fight, a hazard, the network or the wheel — a light glows when you need that tool."));

  // ------------------------------------------------------------- windshield
  const lastRoll = getRollLog()[0];
  const showCard = state.card && beat.id === "scene";
  // Anyone with the helmet on and the glass goes over to the network.
  const jacked = listCharacters().some((c) => c.state?.wearingCaster);
  wrap.append(el("section", { class: `windshield shield-${SCENE_FOR[beat.id] || "road"}${jacked ? " is-neuro" : ""}`, "aria-label": "The road ahead" },
    sceneBand(SCENE_FOR[beat.id] || "road"),
    windshieldFrame(),
    // The rear-view mirror shows the last roll; tapping it opens the whole log.
    el("a", { class: "mirror", href: "#/log", "aria-label": "Roll log" },
      lastRoll?.dice?.some((v) => v <= 6) ? diceRow({ base: lastRoll.dice.filter((v) => v <= 6).slice(0, 5) }, { mini: true }) : icon("book", { size: 16 })),
    showCard ? el("div", { class: "shield-card", title: `${state.card.left} cards left` }, playingCard(state.card, { flip: false })) : null,
    el("div", { class: "beat glass" },
      el("div", { class: "beat-heading" }, beat.heading),
      el("p", { class: "beat-now" }, tidy(beat.now) || "—"),
      showCard ? el("p", { class: "beat-card-line" }, state.card.line) : null)));

  // ------------------------------------------------------------- the dash
  const asks = meaningQuestion(state);
  const { choices, rolledNow, said, you = beat.you } = settleChoices(state, beat, lastRoll, j);
  const echo = rolledNow
    ? el("p", { class: "roll-echo" }, el("strong", {}, lastRoll.label || "Roll"), " ", lastRoll.outcome || "", said ? ` — ${said}` : " — say what it means, then press on.")
    : null;
  const actions = el("div", { class: "btn-grid dash-choices" });
  for (const c of choices) {
    actions.append(choiceButton(c, beat, c.href
      ? (c.href === "#/dice" ? () => rollForTurn(c.attr) : null)
      : async () => { await playAct(c.act); rerender(); }));
  }
  const goal = stopGoal(beat), dry = fuelNote(j, beat.id);
  const dash = el("section", { class: "dashboard", "aria-label": "Dashboard" },
    beat.step ? el("p", { class: "beat-step" }, beat.step) : null,
    goal ? el("p", { class: "beat-goal" }, goal) : null,
    dry ? el("p", { class: "beat-goal is-dry" }, dry, " ", el("a", { class: "tap-link", href: "#/journey" }, "Fill the tank")) : null,
    asks ? el("p", { class: "beat-ask" }, asks) : null,
    you ? el("p", { class: "beat-you" }, you) : null,
    turnLine(choices) ? el("p", { class: "beat-turn" }, turnLine(choices)) : null, echo, actions);

  // Instruments: one gauge per Traveler, then the fuel. Tapping a gauge opens the sheet.
  const cast = listCharacters();
  if (cast.length) {
    const cluster = el("div", { class: "cluster" });
    const driver = j?.vehicle ? atTheWheel(j, cast) : null;
    for (const c of cast) {
      const hMax = maxHealth(c), pMax = maxHope(c);
      const health = c.state?.health ?? hMax, hope = c.state?.hope ?? pMax;
      cluster.append(el("a", { class: "instrument" + (c.state?.dead ? " is-dead" : "") + (driver?.id === c.id ? " is-driver" : ""), href: `#/sheet/${c.id}`,
        "aria-label": `${c.name || "Unnamed"}: ${isDronePilot(c) ? "Hull" : "Health"} ${health} of ${hMax}, Hope ${hope} of ${pMax}${tracksBliss(c) ? `, Bliss ${c.state?.bliss ?? 0}` : ""}` },
        el("span", { class: "instrument-face" },
          gauge({ health, hMax, hope, pMax, bliss: tracksBliss(c) ? (c.state?.bliss ?? 0) : null }),
          portrait(c, { size: 40, frame: false }),
          driver?.id === c.id ? el("span", { class: "wheel-badge", title: "At the wheel" }, icon("wheel", { size: 14 })) : null),
        el("span", { class: "instrument-name" }, (c.name || "Unnamed").split(" ")[0])));
    }
    if (j?.vehicle) {
      cluster.append(el("a", { class: "instrument is-fuel", href: "#/journey", "aria-label": `Fuel ${j.fuel ?? 0} gallons` },
        el("span", { class: "instrument-face" }, fuelDial(j.fuel ?? 0, FUEL.tankGallons)),
        el("span", { class: "instrument-name" }, "Fuel")));
    }
    dash.append(cluster);
    // Swipe the windshield, or tap this, to hand the wheel to someone else.
    if (driver && cast.filter((c) => !c.state?.dead).length > 1) {
      dash.append(el("button", { class: "driver-swap", type: "button",
        "aria-label": `${driver.name || "Unnamed"} is at the wheel — tap to hand it on`,
        onclick: () => { const n = passTheWheel(1); if (n) showToast(`${n.name || "Unnamed"} takes the wheel.`); rerender(); } },
        icon("wheel", { size: 16 }), el("span", {}, `${(driver.name || "Unnamed").split(" ")[0]} at the wheel`), el("span", { class: "driver-swap-hint" }, "⇄")));
    }
  }

  // Warning lights: always there, lit only when the situation calls for that tool.
  const combat = getCombat();
  // A fight that has ended since this beat is not still "needed now".
  const settled = (getJourney()?.fightEndedAt || 0) > (director().at || 0);
  const crisis = ["pressure", "crisis", "fighting"].includes(beat.id) && !settled;
  const helmetOn = cast.some((c) => c.state?.wearingCaster);
  const hurtCar = j?.vehicle && ((j.hull ?? j.vehicle.hull) < j.vehicle.hull || j.chase || (j.maneuverability != null && j.maneuverability < j.vehicle.maneuverability));
  const lamp = (href, mark, label, lit, badge = null) => el("a", {
    class: "lamp" + (lit ? " is-lit" : ""), href, "aria-label": label + (lit ? " — needed now" : "")
  }, icon(mark, { size: 20 }), el("span", {}, label), badge ? el("span", { class: "lamp-badge" }, badge) : null);
  dash.append(el("div", { class: "lamps", role: "group", "aria-label": "Tools" },
    lamp("#/combat", "fight", "Fight", !!combat?.active || crisis, combat?.active ? `R${combat.round}` : null),
    lamp("#/hazards", "hazard", "Hazard", crisis && !combat?.active),
    lamp("#/neuro", "helmet", "Network", helmetOn),
    lamp("#/driving", "car", "Wheel", !!hurtCar)));

  // The rest of the dash: the controls you reach for between scenes.
  const radio = Settings.playMode() === "gm" && Settings.gmScreen() ? ["#/gm", "mask", "GM tools"]
    : Settings.solo() ? ["#/solo", "radio", "Solo deck"]
    : Settings.gmScreen() ? ["#/gm", "mask", "GM tools"] : null;
  const knob = (href, mark, label) => el("a", { class: "knob", href }, icon(mark, { size: 22 }), el("span", {}, label));
  const knobs = el("div", { class: "knobs" },
    knob("#/journey", "road", "Map"),
    knob("#/time", "clock", "Time"),
    cast.length > 1 ? knob("#/tension", "link", "Tension") : knob("#/home", "traveler", "Party"),
    radio ? knob(...radio) : knob("#/home", "traveler", "Party"));
  // The story so far is the trip log in the glovebox: there when you want it, not in the way.
  if (state.log.length) {
    knobs.append(el("button", { class: "knob", type: "button", onclick: () => storySoFar(state, rerender) },
      icon("book", { size: 22 }), el("span", {}, "Story")));
  }
  dash.append(knobs);
  wrap.append(dash);

  // A sideways swipe across the glass hands the wheel on, left or right.
  const shield = wrap.querySelector(".windshield");
  let x0 = null, y0 = null;
  shield.addEventListener("pointerdown", (e) => { x0 = e.clientX; y0 = e.clientY; });
  shield.addEventListener("pointerup", (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    x0 = null;
    if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx) || !j?.vehicle) return;
    const n = passTheWheel(dx < 0 ? 1 : -1);
    if (n) { haptic(); showToast(`${n.name || "Unnamed"} takes the wheel.`); rerender(); }
  });
  return wrap;
}

/** The session's narration, newest first, with the way to start the evening over. */
async function storySoFar(state, rerender) {
  const body = el("div", { class: "story-log" },
    ...state.log.slice(0, 30).map((entry) => el("p", { class: "narr" }, entry.text)));
  const go = await modal({
    title: "The story so far", body,
    actions: [{ label: "Close", value: false, class: "btn-primary" }, { label: "Start a fresh session", value: "fresh" }]
  });
  if (go !== "fresh") return;
  const ok = await modal({
    title: "Start a fresh session?",
    body: el("p", { class: "faint" }, "Clears what the road remembers of tonight. Your Travelers, the Journey and the Stop all stay exactly as before."),
    actions: [{ label: "Start fresh", value: true, class: "btn-primary" }, { label: "Cancel", value: false }]
  });
  if (ok) { resetDirector(); showToast("Ready when you are."); rerender(); }
}
