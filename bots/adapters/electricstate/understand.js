/* Understanding (npx play-bots understand): does somebody who has never played know what to do?
   Every screen of the app, then the moments of a real game: each kind of result, things going wrong,
   a scene ending, coming back another day, the ending. `truth` is what a player should do there;
   it is only for marking and is never shown to a reader. The story moments are reached the way a
   player reaches them, by pressing Play's own buttons; only wounds are written into the save. */
const ui = require("./ui");

const base = (name, truth, ask) => {
  const s = ui.screens.find((x) => x.name === name);
  if (!s) throw new Error(`understand: ui.screens has no "${name}"`);
  return { name, open: s.open, storage: s.storage, truth, ask };
};
const pins = (u, face = 1, n = 400) => u.dice(Array(n).fill([6, face]));
const top = async (u) => { await u.eval(() => scrollTo(0, 0)); await u.wait(200); };

async function press(u, text) {
  const b = u.page.locator("#screen a:visible, #screen button:visible, .modal button:visible, #tray button:visible").filter({ hasText: text }).first();
  await b.click({ timeout: 4000 }); await u.wait(450);
}
/** One of the buttons under the story, by its words. */
async function choose(u, text) {
  await u.page.locator("[data-bot=beat-choice]").filter({ hasText: text }).first().click({ timeout: 4000 });
  await u.wait(500);
}
const offers = async (u, text) => (await u.page.locator("[data-bot=beat-choice]").filter({ hasText: text }).count()) > 0;
async function settleDialogs(u) {
  for (let i = 0; i < 5 && (await u.page.$(".modal-backdrop")); i++) { await u.wait(500); await u.page.keyboard.press("Escape"); await u.wait(200); }
}

async function play(u) { await u.go("session"); await u.wait(500); }
/** Drive on until the road offers the kind of thing asked for: a place, or somebody. */
const fuel = (u, n) => edit(u, (c, _chars, gallons) => { c.journey.fuel = gallons; }, n);
async function road(u, want = "Stop here") {
  // Looking for one sort of meeting can take many drives: enough fuel for all of them, then
  // the tank a Journey really starts with, so an empty one never shows up by accident.
  await fuel(u, 200);
  await play(u); await choose(u, "Start playing"); await choose(u, "Drive on");
  for (let i = 0; i < 14 && !(await offers(u, want)); i++) await choose(u, "Drive past");
  await fuel(u, 10);
}
async function arrive(u) {
  await road(u);
  await choose(u, "Stop here");
}
async function scene(u) { await arrive(u); await choose(u, "Someone approaches"); }
/** Roll in the tray with the faces given (rest are 3s: neither a success nor a cost). */
async function roll(u, faces) {
  await u.waitFor("attr-pick", null, 2000);
  await u.eval(() => { window.__esDice = []; });
  await u.dice([...faces.map((f) => [6, f]), ...Array(12).fill([6, 3])]);
  await u.tap("roll-go"); await u.waitFor("roll-result", null, 2000); await u.wait(700);
}
async function doneRolling(u) { await u.tap("tray-done"); await u.wait(500); }
async function crisis(u) {
  await scene(u);
  await choose(u, "Time passes");
  for (let i = 0; i < 6 && (await offers(u, "More time passes")); i++) await choose(u, "More time passes");
}
/** Write something into the save the way the app would have, then open it again. */
async function edit(u, fn, arg, route = "session") {
  await u.page.evaluate(([src, a]) => {
    const K = "electricState.v1", d = JSON.parse(localStorage.getItem(K)), c = d.campaigns[d.activeCampaignId];
    (0, eval)(`(${src})`)(c, Object.values(c.characters), a);
    localStorage.setItem(K, JSON.stringify(d));
  }, [String(fn), arg]);
  await u.eval((r) => { location.hash = "#/" + r; }, route);
  await u.page.reload({ waitUntil: "load" }); await u.wait(900);
}
const firstId = (u) => u.eval(() => { const d = JSON.parse(localStorage.getItem("electricState.v1")); return Object.keys(d.campaigns[d.activeCampaignId].characters)[0]; });
const toSheet = async (u) => { await u.go(`sheet/${await firstId(u)}`); await u.wait(500); };

async function firstLaunch(u) { await u.go("home"); await u.wait(600); }
async function rollFour(u) { await u.dice([[6, 4], [6, 3], [6, 5], [6, 3]]); await press(u, "Roll four dice"); await u.wait(300); }
const optionsLeft = (u, a) => u.page.getByLabel(a, { exact: true }).evaluate((e) => [...e.options].map((o, i) => (o.value && !o.disabled ? i : -1)).filter((i) => i >= 0));
async function wizardTo(u, n) {
  await firstLaunch(u); await press(u, /On my own/i);
  const at = () => u.eval(() => Number((document.querySelector("#screen .pool")?.textContent.match(/^(\d)\/7/) || [])[1] || 0));
  await press(u, "Deal me one"); await settleDialogs(u);
  const next = async () => { await u.page.locator(".actionbar .btn-primary:not([disabled])").last().click({ timeout: 3000 }); await u.wait(350); };
  if (n > 1) await next();
  if (n > 2) { await rollFour(u);
    for (const [i, a] of ["Strength", "Agility", "Wits", "Empathy"].entries()) { await u.page.getByLabel(a, { exact: true }).selectOption({ index: (await optionsLeft(u, a))[0] }); await u.wait(120); }
    await next(); }
  if (n > 3) { for (let k = 0; k < 3 && (await u.page.locator(".actionbar .btn-primary[disabled]").count()); k++) { await u.page.getByLabel("All talents").selectOption({ index: 1 + k }); await u.wait(200); } await next(); }
  for (let i = 4; i < n; i++) {
    for (const x of await u.page.locator("#screen button[aria-label^='Roll']").all()) { await x.click(); await u.wait(120); await settleDialogs(u); }
    await next();
  }
  if ((await at()) !== n) throw new Error("creation never reached step " + n);
  await settleDialogs(u); await top(u);
}
async function readyMade(u, n = 1) {
  await firstLaunch(u); await press(u, /On my own/i);
  for (let i = 0; i < n; i++) {
    if (i) await u.go("create");
    await u.tap("pregen-open"); await u.waitFor("pregen-pick", null, 2000);
    const p = (await u.all("pregen-pick")).filter((x) => !x.disabled)[0];
    await u.tap("pregen-pick", { where: { pregen: p.pregen, gender: p.gender } }); await u.wait(500); await settleDialogs(u);
  }
}
async function fight(u) {
  await crisis(u); await choose(u, "It comes to a fight");
}
async function fightOn(u) {
  await fight(u);
  if (await u.has("dialog-action", { label: "The Travelers" })) await u.tap("dialog-action", { where: { label: "The Travelers" } });
  else { await press(u, /^Start combat$/i); await u.tap("dialog-action", { where: { label: "The Travelers" } }); }
  await u.wait(400);
  await press(u, /Fight this one/i); await u.wait(500);
}

/** The little notes at the bottom go by themselves; read the screen as it is once they have. */
const quiet = async (u) => { for (let i = 0; i < 24 && (await u.page.$(".toast")); i++) await u.wait(500); };

module.exports = {
  hint: "It's a story game about a road trip. You can play it alone, on your phone.",
  sel: { dialog: "[role=dialog]", card: ".card,.jnow,.panel,form,section,li", reason: "small,.choice-hint,.hint,.faint", nav: "nav, header, .tabbar, .topbar",
    tabs: ["Play", "Traveler", "Dice", "Reference"] },
  accept: [],
  // was / said: screens that confused the owner in the coached games, on the version played then.
  screens: [
    // ---- the first minutes
    base("First run", "Pick how the game will be played. Alone: tap 'On my own'. That switches on solo play and goes to making a character."),
    { name: "Creation, first step", storage: false, truth: "Pick one kind of character: tap a card, or 'Deal me one'. Or take a finished character with 'In a hurry? Use a ready-made Traveler'. Next stays grey until a card is chosen.",
      async open(u) { await firstLaunch(u); await press(u, /On my own/i); await top(u); } },
    { name: "Creation, second step", storage: false, truth: "Fill in what this step asks for (rolling it is fine), then press Next. Next is grey until the step is complete, and the bar says what is missing.", async open(u) { await wizardTo(u, 2); } },
    { name: "Creation, the four numbers rolled", storage: false, truth: "Give each of the four numbers to one ability: pick a number in each of the four boxes. A higher number is better. Then Next lights up.", async open(u) { await wizardTo(u, 2); await rollFour(u); await top(u); } },
    { name: "Creation, third step", storage: false, truth: "Pick the talent (or two) the bar asks for, by tapping it or rolling, then press Next.", async open(u) { await wizardTo(u, 3); } },
    { name: "Creation, fourth step", storage: false, truth: "Give the character a name, a Dream and a Flaw (all three are needed); every one has a roll button. The song is optional. Then press Next.", async open(u) { await wizardTo(u, 4); } },
    { name: "Creation, fifth step", storage: false, truth: "Choose or roll what the character carries, then press Next.", async open(u) { await wizardTo(u, 5); } },
    { name: "Creation, sixth step", storage: false, truth: "Choose or roll a goal and a threat for the trip, then press Next.", async open(u) { await wizardTo(u, 6); } },
    { name: "Creation, last step", storage: false, truth: "Check the character and press 'Create Traveler'. Back changes something.", async open(u) { await wizardTo(u, 7); } },
    { name: "Ready-made Travelers", storage: false, truth: "Pick a finished character: tap one of the 'Play <name>' buttons. The two names on a card are the same character as a man or a woman.",
      async open(u) { await firstLaunch(u); await press(u, /On my own/i); await u.tap("pregen-open"); await u.wait(700); } },
    { name: "Play, one Traveler made", storage: false, truth: "Make a second character (the lit button), because the game alone is meant for two to four; or carry on with one.", async open(u) { await readyMade(u); await play(u); await top(u); } },
    { name: "Play, no trip yet", storage: false, truth: "Plan the trip: press the lit button, which opens the Journey screen.", async open(u) { await readyMade(u, 2); await play(u); await top(u); } },
    { name: "Journey, nothing planned", storage: false, truth: "Press 'Roll the rest' and the app fills in the whole trip: start, destination, route, vehicle. Or fill in each by hand.", async open(u) { await readyMade(u, 2); await u.go("journey"); await u.wait(400); await top(u); } },
    { name: "Tension, nothing set", storage: false, truth: "Press 'Roll starting Tension'. It decides who gets on whose nerves at the start.", async open(u) { await readyMade(u, 2); await u.go("tension"); await u.wait(400); await top(u); } },
    // ---- the story
    base("Play", "Press 'Start playing'. The app begins the story."),
    { name: "The story opens", truth: "Read what is happening, then press 'Drive on' (lit) to see what the road brings, or play a small scene first.", async open(u) { await play(u); await choose(u, "Start playing"); } },
    { name: "On the road", truth: "Choose: stop at this place and the story happens here (lit), drive past it to see the next thing, roll dice for something you try, or rest: 5 to 10 hours pass and wounds start to heal.", async open(u) { await road(u); }, ask: "What is the difference between the buttons, and which would you press if you did not like this place?" },
    { name: "On the road, a meeting", truth: "Somebody or something is in the road. Stop and play it out (lit), or drive past; neither is wrong.", async open(u) { await road(u, "Stop and deal with it"); } },
    { name: "By the road", truth: "Play out this short meeting: say what you do, roll if it could fail, then go back on the road.", async open(u) { await road(u, "Stop and deal with it"); await choose(u, "Stop and deal with it"); } },
    { name: "On the road, the tank empty", truth: "The tank is empty. Stop here (lit) is fine; fill the tank with the link if you have gas or money. Driving past means getting stuck without fuel.", async open(u) { await road(u); await fuel(u, 0); }, ask: "What happens if you press Drive past here?" },
    { name: "Out of fuel", truth: "The vehicle has stopped because the tank is empty. This is the next problem: meet who is here (lit) and get fuel from the story. If you have bought or found fuel, press Fill the tank.", async open(u) { await road(u); await fuel(u, 0); await choose(u, "Drive past"); }, ask: "What is the problem here, and what are the ways to get past it?" },
    { name: "After a night's rest", truth: "A Shift (5 to 10 hours) has passed and the card says what changed. Go on: drive on, the lit button.", async open(u) { await road(u); await choose(u, "Rest and sleep"); } },
    { name: "Arrived", was: "7e9efda", said: "What this place needs: a place to sleep?", truth: "You are at the place where the story happens. Press 'Someone approaches' to meet somebody, or 'Look around'. The ring marked Trouble is a countdown: it fills as time passes, it is bad, and when it is full everything comes to a head.", async open(u) { await arrive(u); }, ask: "What is the ring that says 0/3, and is it good or bad when it goes up?" },
    { name: "A scene", was: "c83a1dd", said: "Sometimes I have to look at the top and even type things, sometimes at the bottom.", truth: "Say in your own head (or write) what your character does; if it could fail, press 'Roll for it'. Otherwise see the next thing or let time pass. When the characters can get past what is in the way, press 'We have solved it'.", async open(u) { await scene(u); }, ask: "Who decides what your character does here, and how do you tell the app?" },
    { name: "A scene, ideas open", truth: "Optional help: tap Words, Ask the deck or Readings for something to imagine with. Nothing here must be done.", async open(u) { await scene(u); await press(u, /Stuck for ideas/i); } },
    { name: "A scene, writing a line", truth: "Optional: write one line about what happened and save it. It can be skipped.", async open(u) { await scene(u); await press(u, /Write a line/i); } },
    { name: "Dice, choosing", truth: "Pick the kind of thing your character is doing (Strength, Agility, Wits or Empathy), then press Roll.", async open(u) { await scene(u); await choose(u, "Roll for it"); }, ask: "Your character wants to sneak past a guard. Exactly what do you tap, in order?" },
    { name: "Dice, a success", truth: "It worked: a 6 came up. Press Done and say how it worked. No need to push.", async open(u) { await scene(u); await choose(u, "Roll for it"); await roll(u, [6]); }, ask: "Did it work? How do you know?" },
    { name: "Dice, a failure", truth: "It did not work: no 6. Press Done and accept it, or push once to roll again at the risk of losing Hope for every 1.", async open(u) { await scene(u); await choose(u, "Roll for it"); await roll(u, []); }, ask: "Did it work? What is pushing, and what could it cost you?" },
    { name: "Dice, a failure with a 1", truth: "It did not work. Press Done, or push: the 1 already showing will cost 1 Hope if you push. Not pushing costs nothing.", async open(u) { await scene(u); await choose(u, "Roll for it"); await roll(u, [1]); }, ask: "Have you already lost anything? What happens if you press Done?" },
    { name: "Dice, after a push", truth: "The second roll is final. Each 1 cost a Hope. Press Done and go on.", async open(u) { await scene(u); await choose(u, "Roll for it"); await roll(u, [1]); await u.eval(() => { window.__esDice = []; }); await u.dice([[6, 1], ...Array(10).fill([6, 3])]); await u.tap("roll-push"); await u.wait(800); }, ask: "Did it work in the end, and what did it cost?" },
    { name: "Back in the scene after a roll", truth: "The roll is written on the card. Go on: press the lit button for the next thing.", async open(u) { await scene(u); await choose(u, "Roll for it"); await roll(u, [6]); await doneRolling(u); } },
    { name: "It gets worse", truth: "Time passed and the trouble at this place grew one step. Play one more scene about it (lit), or let more time pass and it grows again.", async open(u) { await scene(u); await choose(u, "Time passes"); } },
    { name: "The crisis", truth: "The trouble has come to a head. Choose how to end it: talk it down with one roll (lit), fight, say it is solved once you have settled it, or run.", async open(u) { await crisis(u); }, ask: "Which button is safest, and which one is risky?" },
    { name: "The crisis, the tank empty", truth: "The trouble has come to a head and there is no fuel to drive away with. Talk it down (lit), fight, say it is solved, or get away on foot and leave it unfinished.", async open(u) { await crisis(u); await fuel(u, 0); } },
    { name: "The crisis, talking failed", truth: "The talk did not work. Fight, or drive out and leave it unfinished.", async open(u) { await crisis(u); await choose(u, "Talk it down"); await roll(u, []); await doneRolling(u); } },
    { name: "The crisis, talking worked", truth: "The talk worked and the trouble is over. Press 'We solved it' (lit).", async open(u) { await crisis(u); await choose(u, "Talk it down"); await roll(u, [6]); await doneRolling(u); } },
    // ---- things going wrong
    { name: "A fight, before it starts", truth: "Start the fight: press the lit button and say who started it.", async open(u) { await fight(u); } },
    { name: "A fight, nobody to fight yet", truth: "Choose who the fight is against: press the lit button for the one the app suggests, or pick another.", async open(u) { await fight(u); if (!(await u.has("dialog-action", { label: "The Travelers" }))) await press(u, /^Start combat$/i); await u.tap("dialog-action", { where: { label: "The Travelers" } }); await u.wait(400); await top(u); } },
    { name: "A fight, your turn", truth: "It is your character's turn. Press the lit Attack button, or choose something else; then the turn is spent.", async open(u) { await fightOn(u); await top(u); }, ask: "Whose turn is it and what can that person do?" },
    { name: "Taking damage", truth: "Your character is hurt. Type how many points of damage, then press Apply. Health goes down by that much.", async open(u) { await toSheet(u); await press(u, /Take damage/i); await u.wait(700); } },
    { name: "Play, a Traveler is down", truth: "A character is at 0 Health and dying. Press the lit 'See to …' button and roll for death on the sheet.", async open(u) { await road(u); await edit(u, (c, t) => { t[0].state.health = 0; }); } },
    { name: "Sheet, a Traveler is dying", truth: "Press 'Roll for death'. Three 6s in all and the character lives, three rolls without a 6 and the character dies. Somebody else can rally them, which gives Health back, but the death rolls go on.", async open(u) { await edit(u, (c, t) => { t[0].state.health = 0; }, null, "home"); await toSheet(u); }, ask: "How bad is this, and can this person still be saved?" },
    { name: "Sheet, no Hope left", truth: "The character has broken down: no rolls until Hope comes back. Let time pass.", async open(u) { await edit(u, (c, t) => { t[0].state.hope = 0; }, null, "home"); await toSheet(u); } },
    { name: "Sheet, a Traveler has died", truth: "This character is dead. Go back to Play and carry on with the others, or make a new one.", async open(u) { await edit(u, (c, t) => { t[0].state.health = 0; t[0].state.dead = true; }, null, "home"); await toSheet(u); } },
    // ---- scenes, days and endings
    { name: "The place is finished", was: "51b91df", said: "I didn't know I had to use the top buttons, like Time, Talk it through or Tension.", truth: "The story at this place is over. Do the lit thing first (settle a quarrel, or end the session), then the others.", async open(u) { await crisis(u); await choose(u, "We solved it"); }, ask: "Is anything still waiting to be done here before you drive on?" },
    { name: "The debrief", truth: "The session is over. Read what happened, then try to improve one character at a time: press the lit button and follow it.", async open(u) { await crisis(u); await choose(u, "We solved it"); if (await offers(u, "Talk it through")) { await choose(u, "Talk it through"); await settleDialogs(u); } await choose(u, "End the session"); await u.wait(800); } },
    { name: "The debrief, getting better", truth: "Pick one thing to improve for this character and follow the lit button; each character does this once.", async open(u) { await crisis(u); await choose(u, "We solved it"); await choose(u, "End the session"); await u.wait(800); await u.page.locator(".modal .btn-primary").first().click(); await u.wait(900); } },
    { name: "Coming back another day", truth: "You are in the middle of a scene. Read the card (Read back shows what came before) and go on with the lit button.", async open(u) { await scene(u); await edit(u, () => {}); }, ask: "You closed this app yesterday. What was going on, and how do you find out what happened before?" },
    { name: "The trip is nearly over", truth: "The planned number of places is done. Press 'End the Journey' for each character's ending, or keep driving.", async open(u) { await edit(u, (c) => { const j = c.journey; j.length = "short"; j.stops = [1, 2].map((n) => ({ id: "s" + n, name: "Place " + n, setting: { terrain: "Desert" }, blocker: "Broken bridge", need: "Fuel", conflict: { a: "Locals", b: "Drifters", over: "Water" }, locations: ["Diner"], mood: [], countdown: ["A storm", "A theft", "A fire"], countdownProgress: 3, threat: null, resolved: true, endedAt: 5 })); j.activeStopId = null; j.lastDebriefAt = Date.now() + 1e6; }); } },
    { name: "The ending", truth: "The trip is over and each character gets an ending. Read it, imagine how each one goes, then press 'Finish the Journey'.", async open(u) { await u.go("time/epilogue"); await u.wait(1200); } },
    { name: "The ending, last page", truth: "The story is over. Write a last line if you like, then read the story or press Done.", async open(u) { await u.go("time/epilogue"); await u.wait(1200); await press(u, /^Finish the Journey$/i); await u.wait(600); } },
    { name: "Play, after the ending", truth: "The story is finished. Start another trip with the lit button, or read the book of this one.", async open(u) { await edit(u, (c) => { c.journey.ended = Date.now(); }); } },
    // ---- every other screen
    base("Travelers", "The list of characters. Press 'Continue in Play' to go on, or tap a name to see a character."),
    base("Traveler sheet", "Everything about one character. Tap an ability to roll it. Nothing must be done here; the back arrow or Play goes on.", "What do Health, Hope and Bliss mean?"),
    base("Sheet, drawers open", "The same character with every section open. Look things up; nothing must be done."),
    base("Dice, before the roll", "Pick what the character is doing and press Roll."),
    base("Combat", "A fight. The one whose turn it is acts: press the lit button."),
    base("Neuroscape", "Only for when a character plugs into the network. Choose who and what they try, then Roll. Otherwise leave it alone."),
    base("Hazards", "Only for when something dangerous happens (a fall, an explosion). Pick the kind of danger and press its button. Otherwise leave it alone."),
    base("Driving", "Only for a stunt, a chase or a crash. Pick one and roll. Otherwise leave it alone."),
    base("Roll log", "A record of every roll so far. Nothing to do."),
    base("Journey", "The map of the trip. Nothing must be done once it is planned; go back to Play."),
    base("Time", "Tick what is true (rested, slept, ate, drove), then press how much time passes: Stretch is minutes, Shift is hours.", "Your characters sleep for the night. Exactly what do you tap?"),
    { name: "Time, after resting", truth: "It lists what changed. Press 'Back to Play'.", async open(u) { await u.go("time"); await u.wait(300); await u.tap("time-shift"); await u.wait(600); await settleDialogs(u); await top(u); } },
    base("Tension", "How much each character gets on the others' nerves, 0 to 2. Already set; go back to Play. It is changed when they quarrel or make up.", "Is a high number here good or bad?"),
    base("Solo tools", "A toolbox for doing things by hand. Press 'Continue in Play' to let the app run it."),
    base("GM tools", "For the person who runs the game for friends. Press the lit button to make up a place where a story happens."),
    base("Rules", "Look a rule up: type a word, or open a heading. Nothing must be done."),
    base("Running a session", "An explanation of how a session goes. Read it, then go to Play."),
    base("Tutorial", "A tour of the app. Follow the steps or go to Play."),
    base("The book", "The story so far, to read. It can be saved as a file. Nothing must be done."),
    base("Settings", "Options. Change one if you like. Be careful with 'Erase all'."),
  ].map((s) => ({ ...s, async open(u) { await s.open(u); await quiet(u); } }))
};
