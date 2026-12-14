/* UX bots (npx play-bots ux): tasks a person does, by visible label only, with budgets. Every task
   is repeatable — the newbie does each one three times on one device, the app reopened in between
   with its storage kept — so a task never assumes it is the first: `u.attempt` skips what happens
   once (the "How will you play?" question, making the first Traveler) and `u.sees()` branches on
   what is on screen. The rulebook words come from the book (docs/source/core-rulebook-transcript.md). */

/** Make sure a Traveler exists: on a first launch, answer the mode question and take a ready-made
    one. `sees` matches controls only, so it looks for the tiles and buttons, never a heading. */
async function haveTraveler(u) {
  if (await u.sees("On my own")) await u.tap("On my own");
  if (await u.sees("In a hurry? Use a ready-made Traveler")) {
    await u.tap("In a hurry? Use a ready-made Traveler");
    await u.tap("Play Cade");
  }
}
/** The Traveler's sheet, from wherever the app opened. */
async function toSheet(u) {
  await haveTraveler(u);
  await u.tap("Traveler");
}

module.exports = {
  firstLaunch: true,
  tasks: [
    { id: "make-traveler", goal: "Start the game and get a Traveler to play", budget: { taps: 5, seconds: 25 },
      async run(u) {
        if (await u.sees("On my own")) {
          await u.tap("On my own");
          await u.tap("In a hurry? Use a ready-made Traveler");
          await u.tap("Play Cade");
        } else {
          // Already playing (attempts 2 and 3): one more Traveler, the way Play offers it.
          if (await u.sees("Make another Traveler")) await u.tap("Make another Traveler");
          else { await u.tap("Travelers"); await u.tap("New Traveler"); }
          await u.tap("In a hurry? Use a ready-made Traveler");
          await u.tap(u.attempt === 2 ? "Play Nancy" : "Play Francis");
        }
        await u.expect("[data-bot=traveler], [data-bot=sheet-vitals], [data-bot=beat-choice]", "A Traveler is in the game");
      } },
    { id: "first-roll", goal: "Roll your Traveler's Wits and see what happened", budget: { taps: 8, seconds: 25 },
      async run(u) {
        await toSheet(u);
        await u.tap("Roll Wits", { result: true });
        await u.tap("Roll", { result: true });
        await u.expect("[data-bot=roll-result]", "The roll shows its result");
        await u.tap("Done");
      } },
    { id: "take-damage", goal: "Your Traveler is hit for 1 damage — mark it", budget: { taps: 8, seconds: 25 },
      async run(u) {
        await toSheet(u);
        await u.tap("Take damage");
        await u.wait(400);   // the damage dialog loads its module on first use
        await u.type("Damage", "1");
        await u.tap("Apply", { result: true });
        await u.expect("[data-bot=sheet-vitals]", "The sheet is back with the hit marked");
      } },
    { id: "play-a-beat", goal: "Let the app tell you what happens next, and go with it", budget: { taps: 9, seconds: 30 },
      async run(u) {
        await haveTraveler(u);
        await u.tap("Play");
        // Play's setup ladder first (a second Traveler, the Journey, Tension), then the story.
        if (await u.sees("Carry on with one")) await u.tap("Carry on with one");
        if (await u.sees("Roll the rest")) { await u.tap("Roll the rest"); await u.tap("Play"); }
        if (await u.sees("Start playing")) await u.tap("Start playing", { result: true });
        await u.expect("[data-bot=beat-choice]", "Play offers what to do next");
      } },
    { id: "rest-a-shift", goal: "The Travelers rest for a few hours — let the time pass", budget: { taps: 7, seconds: 25 },
      async run(u) {
        await haveTraveler(u);
        if (!(await u.sees("Time"))) await u.tap("Play");
        await u.tap("Time");
        await u.tap("Shift", { result: true });
        await u.expect("#screen", "The clock moved on");
      } },
    { id: "look-up-push", goal: "Find out what pushing a roll means", budget: { taps: 4, seconds: 25 },
      async run(u) {
        await u.tap("Reference");
        if (!(await u.sees("Rules"))) await u.tap("Rules");
        await u.type("Search rules", "push");
        await u.expect(".rule-entry, .rules-group", "A rule about pushing is on screen");
      } }
  ],
  interruptTasks: 2,
  jargon: [
    { word: "D66", plain: "two dice read as tens and ones (11–66)" },
    { word: "Bliss", plain: "how far the network has hooked a Traveler" },
    { word: "Tension", plain: "how much one Traveler grates on another" },
    { word: "Stop", plain: "a place on the road where a story happens" },
    { word: "Shift", plain: "a quarter of a day" }
  ],
  // The book's own words, and what the app must not call them instead. Only words the book never
  // uses are listed: it does say campaign, enemy, monster, adventure and scenario, so those stay legal.
  terms: [
    { use: "Traveler", not: ["player character", "adventurer"] },
    { use: "Health", not: ["hit points", "HP"] },
    { use: "neurocaster", not: ["headset", "VR helmet"] },
    { use: "Bliss", not: ["addiction meter"] }
  ],
  // Deliberate design, accepted with the owner (2026-12-14). Everything else stays a finding.
  accept: [
    // Choosing an archetype, a ready-made Traveler or a rules chapter is a choice among equals:
    // the cards are the content, and Deal me one / In a hurry are the shortcuts.
    { kind: "choice-overload", screen: "^create|^rules", why: "a picker of equals by design" },
    { kind: "no-primary", screen: "^create|^rules", why: "a picker of equals by design" },
    // The roster's one lit button heads the list it continues from; Play's lit choice sits under
    // the beat it answers, and the page scrolls to the present.
    { kind: "out-of-thumb", screen: "^home|^session", why: "the lit button follows what it answers" },
    // The journal is ruled paper drawn as a gradient image: the checker measures its ink against
    // the dark page behind the paper. On the paper itself every ink clears 4.5:1 (4.8 to 12.5, checked by hand).
    { kind: "low-contrast", screen: "^session|^book", why: "measured against the page behind the paper" },
    // Every game word is in the Rules glossary (52 words, pinned by a unit test) and each screen
    // explains itself behind its ⓘ; the words are the book's own.
    // With the dice tray open on a phone the sheet behind is inert (S43): its Roll dice button
    // is under the tray on purpose, and cannot be pressed.
    { kind: "blocked", screen: "^sheet", why: "the sheet is inert behind the open tray" },
    { kind: "jargon", why: "the book's own words, defined in the glossary and each screen's ⓘ" }
  ],
  result: "[data-bot=roll-result], .toast, #screen",
  screens: ["Play", "Travelers", "Dice", "Rules", "Time"]
};
