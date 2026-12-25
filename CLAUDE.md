# CLAUDE.md

## What this repo is
Working repository for **Electric State Player** — an installable player-character PWA for
*The Electric State Roleplaying Game* (Free League / Fria Ligan AB, 2024; Simon Stålenhag;
Year Zero Engine variant) — plus the rulebook transcription it is built from.

Build is governed by `docs/app/RPG-APP-TEMPLATE.md` (v2 autonomous build instructions).
**Current stage: B — checkpoint and product Q&A. No application code yet.**
The checkpoint, System Profile, Data Extraction Ledger and phased roadmap live in
`docs/app/ROADMAP.md`; at Stage C start that file's content is promoted into this CLAUDE.md
as the project's canonical living spec.

## Layout
```
docs/source/core-rulebook-transcript.md   raw PDF transcription, 17.5k lines — PRIMARY source of truth
docs/source/secondary-summary.md          third-party digest of the same book — corroboration only, known errors
docs/rules/                               distilled reference, one file per subsystem (convenience index, not authority)
docs/TRANSCRIPT-ISSUES.md                 known extraction defects + chapter line offsets
docs/app/RPG-APP-TEMPLATE.md              build instructions template (v2) — LOCKED architecture
docs/app/ROADMAP.md                       Stage B checkpoint + ledger + phased roadmap
```

## System facts to keep straight
- d6 pool = attribute (2–6) + talent/gear/modifier dice; success = a 6; extra 6s add effect (+1 damage each).
- One push per roll: re-roll everything that isn't a 1 or a 6. Base-die 1s cost Hope; gear-die 1s degrade the gear (bonus 0 = Busted). NPCs never push.
- Attributes: Strength, Agility, Wits, Empathy. Health = (Str+Agi)/2 ↑, Hope = (Wit+Emp)/2 ↑.
- Three currencies to model separately: **Health** (damage), **Hope** (pushes and trauma), **Bliss** (neuronic addiction). Bliss ≥ current Hope = lost in the Electric State.
- **Tension** (0–2, asymmetric, per pair of PCs) is both a bonus-dice stat in PvP opposed rolls and the main Hope regeneration loop.
- Time units: Round (5–10 s) / Stretch (5–10 min) / Shift (5–10 h, 4 per day).
- Campaign = **Journey**; adventure = **Stop** (Setting, Blocker, Situation, Countdown, Locations, Threats).
- Advancement is per-session debrief: roll 1d6 against an attribute — higher raises it, equal-or-lower grants a talent.

## App-specific findings that shape the build
- **No skills, no encumbrance, no ammo tracking, no classic magic** — do not build those surfaces.
- **Tension is an asymmetric N×N matrix** between Travelers, not a character stat, and it is the Hope economy's only reliable valve.
- **Bliss ≥ current Hope** is the neuronic lose condition — a comparison of two tracked numbers, surfaced in the persistent header.
- **Neurocasting is the "powers" subsystem**: Difficulty 1–3 = N successful rolls, gear bonus drawn from the neurocaster attribute matching the task, Bliss on each pre-push failure.
- **Dual-realm turns**: a character acts either in the real world or the neuroscape each round and is inert in the other.
- **Drone Pilot takes damage as a drone**: Hull zero disconnects the operator and the drone needs
  repairing — no death rolls, no serious injuries, no healing by rest. Mental trauma still applies.
- Advancement is a **session-debrief** flow (1d6 vs attribute); overcoming the Flaw grants 3 rolls then permanently locks improvement.
- Blocked data: weapons, consumer drones and vehicle stat tables cannot be recovered from the transcript (see docs/TRANSCRIPT-ISSUES.md). No UI is built against them until the source pages arrive.

## House aids (not book content)
- `data-names.js` holds eight **d100 tables the book does not print**: paired first names, surnames,
  favourite '90s songs, three description tables (build / wear / manner), Goal seeds and Threat seeds. Flagged `HOUSE_AID = true`
  and labelled as such in the UI. Name pairs follow the book's own pregen convention
  (`Cade/Courtney`).
- Description rolls **one word from each of the three tables** rather than three from one, so a
  description always covers how they are built, what they wear and how they behave. The three
  tables are disjoint — a word appears in exactly one of them.
- Goal and Threat each roll three distinct words from their own table. All three sets are stored on
  the character as `descriptorWords` / `goalWords` / `threatWords` and shown on the sheet beside the
  field they seeded, so they stay useful in play rather than being consumed at creation.
- The Goal seeds also fill the hole left by ruling A17 — the book references a personal Goal table
  that was never printed.
- `data-journey.js` holds five more: places, purposes, route features, vehicle details and Kickers. The book
  gives Journey prep steps, the length table, a D6 destination table in Ch. 8, Kicker examples and
  the why-stick-together D6 — but nothing for the starting point, the route, or the vehicle
  questions it asks, and only four Kicker examples where a table would serve. Destination rolls a
  place **and** a purpose; the book's own D6 sits beside it. The Kicker is a content table — one
  roll returns a finished event, since the Goal seeds already supply the words to interpret.
- Place entries are described by what they are, never by named locations, so the house tables carry
  no setting text and stay inside the scope guard.
- **Two kinds of house table, and the distinction matters** (see `docs/app/TABLE-AUDIT.md`):
  *meaning tables* feed interpretation and must hold **single words** plus the ten Anything Words
  (Change, Continue, Decrease, Increase, Mundane, Mysterious, Start, Stop, Strange, Extra);
  *content tables* hand over a finished thing — a name, a place, a dashboard detail — and keep
  their phrases. `GOAL_SEEDS` and `THREAT_SEEDS` are meaning tables; everything else is content.
- Meaning rolls **keep doubles** and mark them amplified (`Decrease ×2`); content rolls draw
  distinct rows. Method comes from Mythic Magazine 38, kept at `docs/app/MYTHIC-CUSTOM-TABLES.md`.
- Any future invented content goes in its own file with the same flag — never mixed into the
  extracted data files.

## Conventions
- Cite the transcript by line number (`docs/source/core-rulebook-transcript.md:5150`), not by book page — book page numbers survive in the text but are unreliable anchors.
- When a rules file and the transcript disagree, the transcript wins; fix the rules file.
- **Source precedence**: page images (`docs/rules/09-stat-tables.md`) > transcript > secondary summary. The summary corroborates; it never decides. Where transcript and summary disagree, request the page image rather than picking one.
- Don't reconstruct the weapons, drone or vehicle stat tables from the transcript alone — the columns are de-interleaved and rows cannot be recovered reliably (see docs/TRANSCRIPT-ISSUES.md). Get those values from the PDF or the official character sheet.
- Rules files are terse reference, not prose retelling. Keep tables as tables.
- Content here is copyrighted material transcribed for personal use; keep it in this repo and don't publish it.

## Git
- Feature branch: `claude/document-study-review-cd12ud`, merged to `main` after each unit of work.
- Push with `git push -u origin <branch>`.

## Product decisions (Stage B)
- Usage mode: **local-first**, Firebase architected day one, built after First Session Playable.
- Dice input: **digital + manual entry** — every roll can be tapped or typed in from physical dice.
- Theme: follow system, in-app override. Layout: phone-first.
- Phase 6 order: solo tab before GM screen (default; reversible).

## Build status (Stage C)
- **Phase 0 — Foundations**, data layer first.
- Data files live at repo root per the LOCKED file structure: `data.js` (core), `data-tables.js`
  (injuries, traumas, shared items, gear, services), `data-gm.js` (Stop generators),
  `data-solo.js` (Chapter 8), `data-npcs.js` (Threats), `data-pregens.js`.
- Ledger: **51 of 51 extracted — data layer complete.** Files: data.js, data-tables.js, data-gm.js,
  data-solo.js, data-npcs.js, data-pregens.js, data-vehicles.js, data-library.js.
- Known book erratum: the Carbone pregen sheet prints Hope 4 where the formula gives 5. Rules
  outrank printed derived values; see `PREGEN_ERRATA` in data-pregens.js.
- **Phase 0 complete.** Shell built: index.html, styles.css, src/{core,ui,settings,store,rules,derived,router,screens,main}.js, PWA (manifest + service worker + icon), firebase-config placeholder, database.rules.json with player/GM roles.
- Theme: **dusk roadside** (since the twelfth pass) — slate sky over a sodium-amber horizon,
  dark-first, colour reserved for meaning (amber = the thing you press and Hope, rust =
  damage/loss, teal = anything touching the network). Light is a designed "overcast day".
- Verification: `npm test` runs 14 data/rules invariants plus a headless browser smoke test
  (every route renders, zero console errors, zero horizontal overflow at 360 and 390px).
- **Phase 1 complete.** Creation wizard (7 grouped screens over the book's 17 steps), Journey/vehicle
  group entity, Tension matrix, pregen instantiation. Attribute generation defaults to rolling
  (4d6 re-rolling 1s, assign freely) with the book's 16-point distribution as the alternative.
- **Phase 2 complete.** Live sheet with steppers clamped to true maxima, persistent vitals header
  (Health/Hull · Hope · Bliss with Permanent inline · Cash · Fuel), status notes for
  Incapacitated / Breakdown / lost in the Electric State, injury and trauma pickers writing
  machine-readable conditions, neurocaster attribute degradation with Busted state, inventory
  with gear bonuses, Tension summary, notes, delete.
- Header design note: Permanent Bliss renders inside the Bliss tile (`4 ⌊2⌋`) because by rule it is
  the irreducible floor of Bliss, not a parallel track. Tension is deliberately off the header —
  it is pairwise and needs names to mean anything.
- **Phase 3 complete — First Session Playable.** Dice engine: pool builder (attribute + tap-to-use
  talents + gear + modifiers + auto-applied condition dice), push economy with base-vs-gear die
  semantics, trauma push legality (cannotPush / mustPush enforced), Tension dice auto-injected in
  PvP, damage applier with armor and cover soak, instant kill, guided death rolls, roll log.
- Manual dice entry is two-stage: enter the initial dice, then only the re-rolled ones, so Hope
  loss and gear degradation stay accurate instead of being trusted from a total.
- Verification: `npm test` = 21 data/rules/engine invariants + browser smoke (wizard walk, sheet
  clamping, injury apply, dice roll, log write).
- **Phase 4 (partial).** Lifecycle engine at `#/time`: Stretch / Shift / Day / Session boundaries
  fire bundles, each reporting exactly what changed with single-step undo. Shift heals (1, or 2
  under a Nurse), rotates the Shift name, burns fuel, tracks sleep. Day runs Bliss decay with the
  permanence roll, the hunger Strength roll, and injury healing clocks (surgery-flagged injuries
  do not tick). Tension reduction pays a Hope to both sides, blocked by Reclusive. Hope from items
  is capped at 1 per Shift and blocked by hunger or sleep deprivation.
- Advancement debrief enforces the post-Flaw lock: overcoming the Flaw gives 3 rolls, clears the
  Flaw, then permanently disables improvement.
- Neurocasting at `#/neuro`: Difficulty-N progress, Processor/Network/Graphics as gear dice by task,
  Bliss on every pre-push failure, Busted-caster gate, lost-in-the-Electric-State warning.
- Combat tracker at `#/combat`: side-based initiative (d6 + best Wits, re-rolled on ties), zone
  movement, per-round acted flags, threat drop-in from the bestiary, and the **dual-realm toggle** —
  a Traveler acting in the neuroscape is marked inert in the real world until their next turn.
- Generic progress tracker shared by countdowns, neurocasting difficulties, healing clocks and
  diseases: N successes, optional failure allowance.
- Verification: `npm test` = 30 invariants + browser smoke.
- **Phase 6 complete.** Solo tab (`#/solo`, toggle-gated): 52-card deck as pacing timer with no
  reshuffle until spent, face-card events routed by suit, Tilts, 5-card NPC generation, Stop and
  Threat generators, Countdown events with the 61-66 re-roll. GM screen (`#/gm`, toggle-gated):
  party panel with Bliss watch, Stop builder rolling setting/blocker/conflict/locations/countdown,
  threat reference, and thirteen rollable tables.
- Verification: `npm test` = 35 invariants + browser smoke (wizard walk, sheet clamping, injury,
  dice roll, log, solo draw, GM table roll).
- **Hardening complete.** Rules-accuracy audit closed six engine findings — all six were behaviour,
  not data: traumatic events with freeze, rally, Medic stabilize, body-armor Agility penalty,
  surgery (Surgeon roll or $1,000), and the three traumas that rewrite trauma handling. Findings,
  fixes and the verified-clean list are in `docs/app/AUDIT.md`; each one carries a regression test.
- **Rules page is an accordion** grouped by subject in session order, everything collapsed until
  opened; searching auto-opens matches. Every screen carries a collapsed `explain()` note
  ("What this does") from `ui.js` — first-time players can learn a surface without leaving it.
- **Tutorial at `#/tutorial`**: seven table steps plus four solo steps, each saying what to tap and
  why the game asks for it. Linked from the home screen when no Traveler exists, and from Settings.
- **Audit follow-ups.** Drone Pilot damage model (`hull`, no death rolls, no rest healing), combat
  tracker wired to the dice engine, one shared Stop record in `src/stops.js` used by both the GM
  screen and solo play, and a roll log that knows who rolled.
- **Roll log is attributed and filterable.** `logRoll` resolves the caller's display name to a
  Traveler id at write time, so a rename never orphans past rolls; `#/log` shows filter chips
  (All · each Traveler · Table for rolls that belong to nobody), stamps each row with who and when,
  and can be cleared. Rolls with no person behind them — initiative, vehicle accidents, chase
  obstacles — group under Table by design.
- **Seventh audit pass (22 findings, all closed).** Method: two scripts — exports nothing
  imports, imports nothing uses — then the distilled rules files read section by section against
  the engine. Recurring defect confirmed once more: data extracted, never called. Closed full
  auto, ambush suppressing reactions, the neurocaster's worn penalty, reactions costing a turn,
  the taser, freezing, driving, the Spin cascade, Lone wolf alone, two desynced solo Countdown
  counters, four inert rule-talents, the animal bestiary, avatar combat damaging the user,
  scripted-experience Bliss, neuroscape helpers, cold exposure, death rolls restarting, the
  Nurse's disease assist, firearms at Engaged, and the solo spotlight rotation. See
  `docs/app/AUDIT.md`.
- Corrected `docs/rules/07-solo-play.md`: Tilt degrees are 7–9 high and 10–Ace extreme (data and
  secondary summary agree; the transcript's table is de-interleaved and cannot settle it).
- `tests/audit.js` polls for up to 1.5s after each click instead of waiting a fixed 220ms — the
  fixed wait manufactured a no-op finding that reproduced nowhere.
- **Eighth pass (4 findings).** Vehicle repairs (Wits roll, tools and a Reliable trait as gear
  dice, spare part required once wrecked), the chase movement roll itself, the book's safety
  tools in Settings, and time-unit durations on the Time screen.
- **`npm test` parses every source file first.** A missing paren in a screen module reaches the
  browser as a hang, not an error — the unit harness now `node --check`s all of `src/` and
  `data*.js` and fails by filename.
- **Ninth pass — gameplay flow and interface (11 findings).** Two-level navigation: a section
  nav on every screen in a tab group, because twelve of eighteen routes had no visible way in.
  Roll pinned above the tab bar with the pool size; vitals on the dice screen; a way back into
  a running fight. Sheet play actions moved under the vitals, with rally and death roll on the
  status notes themselves. Combat sorts by who acts next and names them. Time separates nightly
  boundaries from once-a-campaign ones. Solo folds prep and wrap-up. Home names the next
  creation step until the group has a destination, a vehicle and Tension.
- UI conventions added: `.subnav` (section row, scrolls inside itself so the page never scrolls
  sideways — since the twelfth pass it is also the screen's title), `.actionbar` (fixed above the tab bar, needs an `.actionbar-spacer` at the end of
  the screen), `.phase-fold` (a card that collapses).
- **Tenth pass — measured layout (8 findings).** A probe seeded a mid-session state and recorded,
  per route, where the primary action sits and how big every tap target is. Time, Neuroscape and
  the creation wizard all buried their primary action below the fold; all three now use the
  pinned `actionBar()`. Driving reordered so in-scene rolls precede between-scene repairs.
  Checkboxes were 13px because an inline style beat the stylesheet; Settings toggles were not
  wrapped in labels. The sheet folds Dream/Flaw/Goal/Threat and Notes. The section nav carries a
  round badge while a fight is running.
- **Eleventh pass — under load (8 findings).** Stress state (4 Travelers, 5 conditions and 8 items
  each, 10 combatants, 100 log entries) at 320/390/768px. The log now pages at 25; combatants who
  have acted collapse to a line; the solo record folds; the sheet gets a jump row. Flow: a
  stabilized Traveler is offered the D66 injury the rules require, ending a fight confirms before
  discarding Threat health, the talent picker describes what it offers and puts the archetype's
  three first, and a Traveler can **invent a talent** as p.65 allows — stored on the character and
  resolved through `talent(id, ch)`.
- Verification: `npm test` = 90 invariants + browser smoke; `npm run probe` = layout, flow and
  PWA probes; `npm run audit` clicks every control on every screen and flags errors, unclickable
  controls and silent no-ops. `npm run verify` runs all four.
- **Dice are cryptographic.** All randomness routes through `core.randomInt`, which draws from
  `crypto.getRandomValues` with rejection sampling — `value % max` is biased whenever max does
  not divide 2^32, which is exactly the accusation a dice roller must be able to answer.
  `Math.random()` appears nowhere in `src/`, and a test asserts that. `pick`, `shuffle` and
  every die build on it.
- **The roll log is the fairness record.** A collapsed panel counts every d6 face the app has
  rolled, with percentages against the even 16.7%, once there are 20+ dice to talk about.
  Values above 6 (D66, D100) are excluded rather than folded into a d6 histogram.
- **Store schema 2 — campaigns.** `data.campaigns[id]` holds characters, journey, rollLog and
  sessionLog; `activeCampaignId` says which is in play. A schema 1 save migrates into a single
  campaign with everything intact. Settings offers Play / Rename / Delete and "Start another
  Journey"; the last campaign can never be deleted out from under the player.
- **One-step undo covers every destructive action.** `snapshot(label)` before deleting a
  Traveler, deleting a campaign, clearing the log, erasing everything or crossing a time
  boundary; `undoLast()` restores and clears. Settings shows the pending label.
- **The session record feeds the debrief.** `noteEvent(kind, text)` writes what each boundary
  actually changed; the debrief shows the session's record before rolling advancement and
  clears it afterwards. Cap 200 entries.
- **The vitals header names who it is about.** With two or more Travelers it is a switcher —
  solo play runs 2–4 and every screen had its own select. On the dice screen it changes who the
  pool belongs to in place; elsewhere it opens that Traveler's sheet.
- **Steppers disable at their limits** rather than sitting there unpressable-but-pressable.
  Bliss's floor is Permanent Bliss, by rule.
- Settings also carries text scale (pinch-zoom is off, so the app gives it back), a screen wake
  lock, a plain-text sheet export, a data check, and **Hide GM content** — prepared Stops and
  unfired Countdown steps arrive blurred and unblur on a tap, via `ui.spoiler()`.
- **Tests go through one seam.** `tests/fixtures.js` owns the static server, the browser-side
  `__game` store helper and three seed states (fresh / mid-session / stress). No test reaches
  into the raw store shape — the day the store grew a campaign container, every one that did
  broke at once.
- **Three probes, committed.** `probe-layout` measures where each route's primary action sits
  and how big every target is, across all three seeds (it found five buried primaries on its
  first run); `probe-flow` counts the taps each session journey costs and asserts it still
  arrives; `probe-pwa` forces a real reinstall, proves the old build's cache is deleted, and
  boots the app with the network off.
- A unit test asserts the service-worker shell lists every file in `src/` and every `data*.js`,
  and that `core.CACHE_VERSION` matches the worker's — a bumped app with a stale worker leaves
  players on the old build.
- **Three things called Goal and Threat, kept distinct.** Creation writes `ch.goal` / `ch.threat`
  (free text, house-aid seed words alongside). Solo's archetype hooks are the book's printed
  p.207–208 suggestions for those same two fields, and now write to the sheet instead of only
  being displayed. Solo's **personal Threat is the clock**, not the description: a D6 kind plus a
  three-step countdown, stored **per Traveler** as `solo.personalThreats[charId] = {text, step}`.
  A one-counter save migrates onto the lead. A face card advances whoever holds the spotlight,
  because the card does not say whose; the button asks when more than one is running.
- **Never remove a `.modal-backdrop` by hand.** `ui.dismissModal(value)` closes the dialog on
  top through its real `close`, so the open-modal count stays honest. Four callers did it by
  hand and the count drifted, which left `overflow: hidden` on the body — the app stopped
  scrolling, and not until the *next* dialog closed. `ui.releaseScrollLock()` runs on every
  route render as the backstop.
- **Every person the app names has a gender, and no user-facing string uses a plural pronoun
  for one person.** `ch.gender` is `"male"` or `"female"`, chosen in creation above the name and
  switched on the sheet's identity line under the Traveler's name — never inside a fold; `normalize()` back-fills old saves. `src/pronouns.js` is the only source
  of the words — `subj/obj/poss/refl`, capitalised variants, `refer(who, fallback)` when the
  subject may not be picked yet, and `neuter` (it/its) for machines. Combatants carry a gender
  too: rolled for people, `neuter` for anything with a Hull. Generated solo NPCs get a name and
  a gender. The house first-name table is paired (`Cade/Courtney`) and the roller takes the
  matching half; pregens name both halves in `data-pregens.js` because the book's pairs are not
  consistently male-first.
- `tests/pronoun-scan.mjs` fails the build on `they/them/their` inside any string literal in
  `src/` or `data*.js` — comments and `${expressions}` excluded. `npm run pronouns` runs it
  alone. Where no specific person is in scope, name the thing ("the target", "the other
  driver"); the `data-journey.js` Kicker and destination tables are second person.
- **Three shared control shapes, and when to use which.** `.seg` — two or three exclusive
  options as one pill switch (gender, realm this round); deliberately quiet, because accent is
  reserved for the thing you press. `.stepper` — one bordered group of − value + (or ← zone →),
  never three loose boxes with gaps. `.btn-grid` — actions of equal standing in equal cells,
  with an odd last child spanning the row; a wrapped `.btn-row` leaves an orphan that wraps its
  own label. `.vitals` is flex, not grid: auto-fit left a blank slab whenever the tile count
  did not divide the column count. A control shares a line only with fixed-length content:
  the gender switch sat beside the archetype and the song and therefore moved sheet to sheet.
- **The app assumes the player has read nothing.** A 52-word **glossary** in `data-library.js`
  renders as the first group on the Rules screen and is searchable with the rules; every word
  the app puts on screen before a player could have learned it is in there, pinned by a unit
  test. Every screen introduces itself with `explain()`, every empty state carries the action
  that fills it, every roll result says what happened in a sentence, and abbreviations are
  spelled out where they appear. Solo mode and the GM screen are advertised on the home screen
  by what they are, switchable in one tap, rather than named in a line of small print.
- `tests/probe-onboarding.mjs` is the guard: every route in the empty state must introduce
  itself and offer something to press, every book word must be defined, and the first five
  minutes — cold start to tutorial, to a ready-made Traveler, to a first roll — must still work.
  `npm run probe:onboarding` runs it alone.
- **Two committed specs that fail on opposite mistakes.** `npm run coverage` walks *source
  document → code*: `docs/coverage.json` maps 136 requirements read out of the transcript
  (chapters 3, 4, 5, 6, 8, the sheet and the pregens) to the code artefact that implements
  each, and the spec fails if a marker vanishes, a citation is missing, or a `partial` /
  `deliberately-omitted` / `unknown` entry has no note. `npm run reachability` walks *code →
  user*: orphan functions, orphan tables, unrevealed markup, inert controls, broken `#/route`
  targets, dangling rule references, files the service worker ships but does not have, and
  dialogs closed by hand. Both run inside `npm test`.
- **The coverage list must never be derived from the code.** A checklist built by scanning
  `src/` maps onto `src/` by construction and passes forever while proving nothing. Every
  entry cites a transcript line so a reader can go and check it. Anything unchecked is
  `unknown`, never `partial`.
- A green coverage run proves a *mapping* exists, not that the implementation is right — a
  constant can exist and hold the wrong number. Behavioural correctness is `tests/run.js` and
  the passes in `docs/app/AUDIT.md`.
- **False-positive traps the reachability spec has already hit**, kept so nobody re-derives
  them: a table composed into another table *in the same file* looks orphaned unless you
  count mentions beyond the declaration and the `export default` list; and an "is it ever
  revealed" check written as a bare `/hidden = false/` over the whole corpus matches some
  other element's reveal and can therefore never fire — tie it to the id.
- **`src/play.js` answers "what do we do now", all session long.** Every other screen says what
  a control does; this says what happens at the table. `whatNow(state)` is a pure function over
  the saved game returning one of nine steps across six phases — setup → open → play → crisis →
  close → done — and the home screen renders it as the only accent-edged card there. The old
  `nextStepFor` named the next *setup* step and returned null the moment setup finished, which
  is precisely when a table needs telling what to do; that silence was the gap.
- `#/play` is the procedure itself, in three folds that open on the act you are in: getting
  started, keeping it going, stopping well — plus the five ways a session stalls and what to do
  about each. It is not a feature tour; `#/tutorial` is the feature tour.
- **Ending is a first-class act.** A session ends with the debrief (that is where advancement
  happens at all), a Stop ends resolved *or* driven out of, and the Journey ends with an
  epilogue that closes the campaign as a record. All three were implemented and folded away
  under "Bigger boundaries" on the Time screen, which is why nobody found them.
- **`src/session.js` is the front door: the app runs the session.** `#/session` shows one beat —
  what is happening, one line on what to do about it, two to four big buttons — and pressing one
  produces the next beat. It composes the book's own generators into sentences rather than
  handing over a table. **It is not a second game**: arriving creates a real Stop, the Countdown
  it fires is the same one the GM screen fires, and what it narrates goes into the same session
  log the debrief reads back, so you can drop out to the manual screens mid-session and the game
  is where you left it.
- Narration must never inline a table entry into a sentence — entries are fragments with no
  consistent part of speech, which is how "a greenhouses" and "he wants trauma and will get it
  power" happen. Use labels and colons; they survive any row of any table.
- The three layers, and which question each answers: `#/session` runs it, `#/play` explains the
  procedure, `#/tutorial` tours the app. The home screen leads with the first.
- Phase 5 multiplayer remains the only unbuilt phase, gated behind the local-first decision.
- **Twelfth pass — dusk roadside overhaul (UI only, no copy changed).** Audit and decisions in
  `docs/app/UX-OVERHAUL.md`.
  - **Four tabs: Play · Traveler · Dice · Reference.** Solo and GM are modes inside Play's section
    nav (shown when switched on), not tabs. Settings is a header icon. The Traveler tab opens the
    last sheet viewed (`electricState.v1.lastSheet`), or creation when nobody exists.
  - **The section nav is the title.** The current item is set large; the H1 under it gets
    `.sr-only` (it stays in the DOM — tests and probes read `#screen h1`). Applied by a
    `MutationObserver` in `router.js` because screens re-render themselves in place.
  - **`explain()` is an ⓘ on the title line** (`.explain.is-lead`), opening as a bottom sheet.
    On a screen's first visit it opens in place once (`.is-intro`, `electricState.v1.seenIntro`).
    Only the first explain on a screen is the lead; the rest stay inline folds.
  - **Dice tray** (`#tray`, header dice icon, the sheet's Roll button via `rollFor(id)`): the
    dice screen rendered as a bottom sheet over any screen, docked as a right pane at ≥1100px.
    Navigating away closes it. It borrows the vitals bar and gives it back on close.
  - **Combat strip** (`#strip`): round and who is up, on every screen but the tracker, from
    `turnOrder()` in `combat.js`.
  - **Vitals are gauges**: pips for Health/Hope, a Bliss bar on the Hope scale with a hatched
    Permanent floor and a tick at current Hope. Tiles for the three tracks are buttons that
    open a quick stepper (`vitalSteppers()` is shared with the sheet). Drops flash the tile and
    vibrate; the bar pulses when Health or Hope is 0 or Bliss has caught Hope.
  - **Dice are faces** (`ui.dieFace` / `ui.diceRow`): bone base dice, amber-rimmed gear dice,
    sixes lit, ones rusted, a tumble on roll, and on a push the kept 1s and 6s stay put. The
    roll log uses mini faces. `ui.haptic()` for ticks, rolls and losses.
  - **Destructive actions sit behind ⋯** (`ui.moreMenu`): Delete Traveler, Clear log, End
    combat. Where a store snapshot exists the action runs at once and the toast carries Undo
    (`showToast(msg, kind, { label, run })`); End combat keeps its confirm (no snapshot).
  - Every checkbox renders as a switch (still a real checkbox). Every dialog is a bottom sheet
    at ≤640px, drag-down to dismiss. `label.card-row` needs no inline style any more.
  - Fonts are self-hosted WOFF2 in `fonts/` (Barlow Condensed, IBM Plex Mono, OFL licences
    alongside) and listed in the service-worker shell. Icons are one inline-SVG set,
    `src/icons.js`; `index.html` names them with `data-icon` and `main.js` draws them.
  - Never animate `transform` on `#screen` or an ancestor of `.actionbar`: it turns the fixed
    bar into one positioned against the screen for the length of the animation, and the
    above-the-fold tests catch it as a 400px drop.
  - Tablet: the sheet flows into two columns (`.sheet-cols`), GM keeps the party in a side
    column (`.gm-layout`). Every text token clears AA 4.5:1 in both themes.
- **Thirteenth pass — graphics and layout (no copy changed).** See `docs/app/UX-OVERHAUL.md`.
  - `src/scene.js`: the silhouette landscape behind every screen (`.sky`), a sky per Shift via
    `html[data-shift]` from `syncSky(journey.shift)` (no Journey = evening), fog drift, parallax
    and night lights (all off under reduced motion), `sceneBand(kind)` for the session beat and
    empty states, and the once-per-launch `splash()` (pointer-events none, so tests are unaffected).
  - `src/graphics.js`: `ringDial`, `shiftDial`, `tensionGraph`, `routeStrip`, `fuelDial`,
    `playingCard`, `deckStack`, `archetypeGlyph`, `helmetGraphic`, `vehicleArt`, `dieIcon`,
    `successSeal`, `failureStatic`. Pure SVG strings coloured by tokens; no text beyond numbers.
  - `src/sound.js`: WebAudio-synthesised sounds behind `Settings.sound()` (off by default);
    `ui.haptic(kind)` also plays the matching sound, so callers need one call.
  - Router decorate pass also prepends die icons to buttons reading `D6`/`D66`/`D100`/`Roll D66`
    and a scene band to every `.empty`. Both are marked so the observer never loops.
  - Section rows with more than 6 items fold into **More** (`PRIORITY` in `router.js` decides
    what stays: Play, Time, Solo, GM first — the flow probe taps Time and Solo from home).
  - `.manual` on Rules, the tutorial and `#/play` puts their cards on paper by redefining the
    tokens inside — any component reads correctly there without its own paper variant.
  - Secondary buttons are sentence-case ghosts; only `.btn-primary` is condensed uppercase.
  - Conditions now store `healTotal` beside `heal` so the healing ring can show progress.
  - Phone art must not push primaries below the fold: the scene band is 96px under 640px and
    the zone map renders below the card of whoever is up. `probe-layout` caught both.
- **Fourteenth pass — the world reacts (no copy changed).** See `docs/app/UX-OVERHAUL.md`.
  - `scene.syncScene({journey, stop, combat, chars, route})` (called by the router as
    `sceneNow`) sets `html[data-shift|weather|crisis|vehicle|neuro]`; CSS does the rest.
    `syncVignette(kind)` from `renderVitals` sets `html[data-state]` for the Traveler in view.
  - Narrative text uses `--serif` (self-hosted Source Serif 4): `.beat-now`, `.narr`,
    `.rule-entry p`, `.def-value`, `.countdown-steps`, explain bodies. Controls never use it.
  - Desktop (≥1100px): `.tabbar` becomes a left rail; `buildRail()` adds `.rail-sub` links per
    tab from `SUBNAV`. The section row hides and the H1 shows again at that width.
  - Tab changes use `document.startViewTransition` (directional via `html[data-dir]`), never a
    transform on the live screen. Skipped when `navigator.webdriver` is true — a transition
    swallows the next click, and every test clicks straight after navigating.
  - The dice action bar carries `poolPreview()`; its spacer grows only via
    `.actionbar-spacer:has(+ .actionbar .pool-strip)`.
  - A selected picker tile is `disabled` rather than a button that does nothing, which the
    click audit would rightly flag as a no-op.
  - Every new token scope (dossier, paper) was checked to AA: re-check when touching them.
- **Fifteenth pass — faces and one thing at a time (no copy changed).** See `docs/app/UX-OVERHAUL.md`.
  - `graphics.portrait(ch, {size, frame})` and `portraitMarkup(ch)` draw a seeded bust from
    the Traveler's id (a stable hash, not dice — `Math.random` is still banned). Gender picks
    the hair styles, archetype adds gear, `state.wearingCaster` adds the helmet.
  - The router's decorate pass now also: wraps every `<select>` with `ui.enhanceSelect` (a
    face button over a `pointer-events: none` select; the select stays visible, so
    Playwright's `selectOption` still works) and every number input with `ui.enhanceNumber`
    (its buttons set the `value` attribute too, so the click audit sees the change), and
    prepends `CARD_ICON` marks to card headings.
  - Section chrome is `.section-head` = `.section-title` (visual, aria-hidden) + `.subnav`
    pills with icons. The H1 stays `.sr-only` beneath; tests still find `.subnav-item`.
  - Solo phases carry `data-phase`; the build removes all but one and puts `.proc-rail` above
    it. Tests reach phase 5 with `.proc-step[aria-label^="5"]`.
  - Driving and Hazards share the picker pattern: tiles, the open one `disabled`, one card.
  - `html[data-route]` is set on every render; the Neuroscape skin keys off it.
  - Text nodes between a number and its `<small>` label need a real space (`" "`): tests and
    screen readers read `textContent`, where `52` + `cards left` ran together as `52cards left`.
- **Play is in step with the rest of the game.** The session director kept a private `beat`
  and only moved when its own buttons were pressed, so a Stop built on the GM screen or in
  solo, a Countdown fired there, or a Blocker resolved there left Play saying "Ready when
  you are". `session.reconcile()` runs before every render: it arrives at a Stop it did not
  open, says a Countdown step fired elsewhere (`director.firedSeen`), and wraps a Stop
  resolved elsewhere. `beatFor()` also runs the same setup ladder as the home card
  (`play.currentStep()`), so Play, Home and Running a session always agree on what is
  missing. Two unit tests pin both directions.
- The bottom **Play** tab opens `#/session` once a Traveler exists (`syncTabs`), and `#/home`
  before that so creation is the first thing seen. The app still launches on `#/home`.
- **Links between the parts stay whole (see `docs/app/LINKS.md`).** The rule: a screen never
  keeps its own copy of game state — it derives from the store each render; anything it must
  remember registers `core.onReset`; any saved id or copied name that points at another
  record is listed in `src/integrity.js` with its repair. Three guards hold it:
  - `tests/links.mjs` (in `npm test`, also `npm run links`): fails on a state field that is
    read and never written, and on a module `let` that neither resets nor is listed view-only.
    A key that only forwards the same field (`gearRef: pending.gearRef`) is not a write.
  - `store.persist()` runs `repairLinks()` on every campaign: deleted Travelers leave no
    Tension, fighter or solo lead; renames reach the fight; removed Stops are not active; Hull
    belongs to the current vehicle. Test fixtures must therefore be valid data — a traveler
    combatant needs a real Traveler.
  - Runtime tests for each repair, Play's sync, and a browser push that must Bust the Handgun.
  - Fixed with it: push gear damage reaches the item (it never did), Network weapons roll the
    Network rating, neurocasting can push and wear the caster, ending the Journey sets
    `ended`, solo arrival sets the Shift.
- **Round 1 of six (links between tabs).** `ui.related(links)` puts chips under a card for the
  screens it affects (vehicle → Driving/Time, neurocaster → Neuroscape, healing → Time, Talk
  it through ↔ Tension, Driving → Journey, Busted caster → sheet). Any `a[href="#/dice"]`
  outside the Dice tab, tab bar and section rows opens the tray over the current screen;
  combat's Attack opens the tray instead of leaving the fight. GM party rows open sheets. The
  session shows the party (portraits + mini vitals) and the route, each linking out.
- **Round 2 (audit cycle).** Wizard: rolled attributes render as dice, assigned ones dimmed
  (`.is-spent`); each attribute shows its die beside the picker (dashed `.die-slot` when empty);
  point-buy uses `.stepper`; Total/Health/Hope as ring dials. Suggested talents are
  `.talent-tile`s carrying the D6 pair that picks them (1–2, 3–4, 5–6), neutral dice — a key,
  not a result. Roll log rows link to the roller's sheet with a portrait; Settings backup
  actions are a `.btn-grid`.

- **Round 3.** GM party rows carry portraits; sheet Tension rows link to the other Traveler's
  sheet with a portrait and a 0–2 meter per side. Buttons inside a `.card-row` never wrap their
  own label (`Roll 3` broke onto two lines on the Journey vehicle card).
- **Round 4.** Each rules group whose subject has a screen ends with a `related()` chip to it
  (`GROUP_ROUTE` in `screens.js`); the Rules search carries a search glyph. The Hazards
  cold/hunger card links to Time with a chip instead of a bare button.
- **Round 5.** Tension screen cards open with the Traveler's portrait, linking to the sheet
  (`.face-head` — kept outside `h3:first-child` so the card-icon pass leaves it alone).
  `gearIcon()` moved to `icons.js` (a sheet ↔ wizard import would be circular); the Journey's
  shared items wear the same icons as the sheet's inventory.
- **Round 6.** Combat cards lead with a face: the Traveler's portrait, or a rust-ringed mark for
  a Threat (person, animal, or bolt for machines). Every sentence that sends the player to
  another screen ("on the sheet", "on the Time screen") now carries a `related()` chip to it —
  Neuroscape → sheet, solo procedure → Journey and Time. Not inside modals: a link under an
  open dialog navigates behind it.
- **Novice pass (six rounds) — round 1.** Empty home asks **How will you play?** (on my own /
  I am the GM / someone else is the GM); each tile switches on the right mode and opens
  creation. `whatNow` gains `solo-party`: solo with one Traveler and no destination is told to
  make a second (skippable via "Carry on with one"). Solo shows the setup step card while
  setup is incomplete. Dice shows the chosen attribute's blurb under the four tiles.
- **Stop hook.** `.claude/settings.json` runs `.claude/hooks/verify-on-stop.sh`: a session
  cannot end its turn while `npm run verify` fails (exit 2 feeds failures back). It skips when
  HEAD + working tree are unchanged since the last clean run (`.claude/.verified`, ignored).
- **Round 2 — the lit-button walk.** `tests/probe-novice.mjs` (in `npm run probe`, alone as
  `npm run probe:novice`): cold start, presses only the lit button, must reach Travelers →
  destination → Tension → a scene → the Countdown → a fight → a hit applied, with no screen
  lacking a lit button. Its first run found seven dead ends, all fixed: the empty home's lit
  button skipped the mode question (the tiles now lead); a greyed wizard Next gave no reason
  (the bar now names what is missing) and the ready-made Traveler sat under the archetypes;
  the pregen picker let you tap a taken archetype; Journey's only lit button was Done (now
  **Roll the rest**); Tension had nothing to press (**Roll starting Tension**, the book's rule);
  a session scene offered the same Roll forever (after a roll the next beat is lit, and every
  third scene lights **Time passes**); the tray reopened on a stale result (`clearResult()`)
  and closed only by an ✕ (now **Done**); a fight could start with nobody on the other side,
  and the up card's lit button was Turn spent. Now: **Add who you are fighting**, a Traveler's
  lit button is **Attack <nearest Threat>** (`attackWith`), a Threat's is **Roll its attack**
  (best of Strength/Agility, never pushes, `takeHit` → damage dialog), an aimed roll marks the
  attacker acted (`markActed`), **Apply damage** is lit on a hit and cannot apply twice
  (`result.applied`), **End the fight** lights when the other side is down and returns to Play.
- **Round 3 — to the end of the session.** The lit-button probe now continues through the
  debrief to the next session's first beat. Three more dead ends closed: after a fight the
  crisis kept lighting **It comes to a fight** (combat writes `journey.fightEndedAt`; Play
  lights **We solved it** once a fight has ended since the beat); an injury rolled mid-fight
  left you on the sheet whose lit button was Roll dice (the injury returns to `#/combat`, and
  the sheet lights **Back to the fight** while one runs); **End the session** opened Time,
  whose debrief sat folded away (it now goes to `#/time/debrief`, which runs the debrief at
  once, then resets the director and returns to Play).
- **Round 4 — one lit button per screen.** `tests/probe-lit.mjs` (in `npm run probe`,
  alone as `npm run probe:lit`): across fresh / mid / stress, every working route has at
  least one and at most two enabled `.btn-primary`. Excused by name: the empty home (mode
  tiles lead), creation (Next names what it waits for), a full log (a record). Fixed with it:
  GM had nothing lit (**Roll up a Stop** pinned while no Stop is in play), solo lit Draw a card
  with nobody to draw for, the dice screen lit the chosen attribute as well as Roll (it is now
  `.is-picked`), a missing Traveler's Back was unlit, and solo's lead toast read
  "<name> lead this one" with a "They" fallback.
- **Round 5 — the other two ways to play.** `Settings.playMode()` (`solo` / `gm` / `player`)
  is set by the empty-home tiles and switchable in Settings ("How you play"). **Player** (someone
  else is the GM): home lights **Open <Traveler>**, `whatNow` returns `player-ready` ("Your GM runs
  the story" → sheet, dice) instead of the Journey ladder, and Play shows the same. **GM**: the
  tile goes straight to `#/gm`, where **Roll up a Stop** is lit. The novice probe also checks both
  tiles land somewhere with a lit button that does that job.
- **Round 6 — the deck answers in words.** A Tilt (and a number card drawn with no event)
  now says what it means — "goes your way / against you — a little / clearly / a lot /
  completely" — beside an eight-step meter (`tiltMeaning()` in `solo.js`), instead of only
  "Medium — bad for the Travelers".
- **Six novice rounds closed.** The guards that keep it closed: `probe-novice` (the lit-button
  walk from cold start to the next session, plus the GM and player tiles), `probe-lit` (one or
  two lit buttons on every working screen), and the Stop hook that will not let a session end
  its turn on a red `npm run verify`.
- **Solo pass 2, round 1 — one deck for both solo screens.** Play in solo mode used to never
  touch the deck: you could play the whole session without a card, and the Solo screen's
  deck sat untouched. Every "what happens next" in Play now turns a card through
  `solo.drawForStory({ autoShuffle: true })` — the same function as the Solo screen's Draw
  button, writing the same deck, history, events and Countdown. A face card fires its suit's
  event; a number card is a Tilt on the scene ("This scene goes your way — a lot."). The card
  sits face up on the beat with the count left, and a spent deck reshuffles in Play (the
  Solo button still refuses, as the book's pacing wants). Not in `player` mode.
- **Round 2 — the Solo screen on its own.** A lit-only walk of `#/solo` fired the whole
  Countdown before a scene (Fire the next step was lit; it is pressure, not a next step, so
  it is plain now), then drew forever after the Blocker was resolved (Solo now shows the
  shared step card for `setup` / `close` / `done` and unlights Draw while it does — so a
  resolved Stop lights **End the session**; `whatNowCard(step, { here })` drops links to the
  screen you are on). A Spades face card with no personal Threat set said one "has already
  caught up with you"; it now says nobody has one running. **Blocker resolved** lights once
  the Countdown is spent. `probe-novice` gained this walk: seeded mid-session, `#/solo`,
  lit-only, must reach the debrief within 260 presses.
- **Round 3 — physical dice for people who have never typed "3 6 1".** Manual entry was a
  text box per pool and a wrong count threw the whole entry away with a toast. `dicePad()`
  in `roller.js` shows a face per die as you go, six tappable die faces and ⌫, the text box
  kept underneath for typists; a short or long entry keeps the dialog open and says how many
  more it needs. Death rolls and pushes use the same pad. The browser smoke taps a pool in,
  short first. Its gear test once read the pool size off `.pool` — the lead number and the
  small label concatenate in `textContent` ("31 base"), so read `.pool small`.
- **Round 4 — lit-only walks of every other screen.** GM: **Roll up a Stop** did nothing with
  the name left blank (now named after its Blocker), and with a Stop in play nothing was lit
  (the GM's Countdown is lit via `stopCard({ litCountdown })` — the GM is the deck at a
  table; solo keeps it plain), and a resolved Stop left nothing lit and a new one inactive.
  Neuroscape lit Roll on a finished task (now **New task**). Time pre-ticks **Slept** on the
  Night Shift, so pressing Shift all day no longer sleep-deprives everyone. Hazards no longer
  offers a dodge to someone already down.
  `tests/probe-screens.mjs` (in `npm run probe`, alone as `npm run probe:screens`) keeps
  them closed: fourteen screens, a dozen lit-only presses each, from mid-session.
- **Round 5 — the Journey can end without anyone finding a fold.** `whatNow` returns
  `journey-end` ("The road has run out") between Stops once as many are resolved as the
  Journey's length planned (its minimum), never mid-fight; Home, Play (as a beat from idle or
  wrap, with Keep driving → road) and Solo all show it. **End the Journey** opens
  `#/time/epilogue`, which runs the epilogue at once. **Roll the rest** sets a missing length
  to `short` (two to four Stops), so a rolled Journey has an end to reach.
- **Round 6 — the whole campaign, lit-only.** `probe-novice` now walks from a cold start to the
  Journey's epilogue (`journey.ended`) — Travelers, Journey, Tension, scenes, Countdown, a
  fight, the debrief, the next session, the second Stop, **End the Journey** — budget 800,
  observed 190–290 presses.
- **Solo pass 2 closed (six rounds).** Guards: `probe-novice` (cold start → epilogue, GM and
  player tiles, the Solo screen alone to the debrief), `probe-lit`, `probe-screens`, and the
  Stop hook on `npm run verify`.
- `tests/audit.js` counts toasts **shown** (a MutationObserver tally), not toasts on screen: an
  old toast expiring while a new one appeared left the count flat and once flagged Journey's
  working **Add** as a no-op.
- **Rules-fidelity check after the UX/novice passes** (table in `docs/app/AUDIT.md`). One
  deviation, fixed: a Threat's **Roll its attack** now follows `03-combat-hazards.md` — Strength
  at Engaged, Agility beyond, weapon gear dice and range penalty (`rules.rangePenalty`), weapon
  Damage + extra 6s, and the target's take-it / fight back / dodge opposed reaction that
  forfeits the next turn. Everything else added since the twelfth pass checked faithful or
  rules-neutral.
- **One front door.** Three screens used to answer "what now" (Travelers' card and Play
  button, Play, Solo's step card and numbered phases), plus Reference's procedure page. Now:
  **Play** (`#/session`) is the only place that says what to do next — first in the section
  row, and where the app opens once a Traveler exists. **Travelers** is the roster with one lit
  **Continue in Play**. **Solo tools** / **GM tools** (renamed in the section row, listed last)
  are toolboxes: Solo's groups are named (Setting out, On the road, Stops, Scenes, Pressure,
  Wrapping up — keys stay "1"–"6" internally), no numbered procedure, and a single
  **Continue in Play** that lights when Play holds the next step. Play links back with
  **Do it by hand: Solo/GM tools**. Reference's *Running a session* names the act you are in
  ("Right now: …", `.whatnow-ref`) and hands you to Play. `whatNowCard` is gone; `whatNow`
  still feeds Play's setup beats.
  With it: Play picks up a Stop resolved in the tools ("That is the Stop" → **End the session**),
  and a finished debrief clears a resolved active Stop so the next session starts on the road
  instead of offering the same debrief again (the walk found that loop). `describeTalent`
  tolerates an unknown id — the debrief's picker could hand it `undefined`.
- **Rolled Journey details are used, not just shown.** The route's **Roll 3** results
  (`journey.routeFeatures`) are what Play's road beats pass, in order (`director.routeSeen`,
  kept across sessions by `resetDirector`, reset when the route is re-rolled), before the table
  supplies more; **Route notes** and a rolled vehicle detail (`journey.vehicleDetails`) go into
  each session's opening line. Both rolls list their results in a `.rolled-list` on the Journey
  screen saying where they are used, and the button becomes **Roll again**.
- Death frees the archetype: `takenArchetypes()` counts only living Travelers, and **Killed
  outright** now sets `state.dead` like three failed death rolls did. The walk found it — after a
  few deaths every ready-made Traveler read "Already in the group" and creation dead-ended.
- **Play would not open after re-rolling the route.** The Journey screen wrote
  `director: { routeSeen: 0 }` into a save with no director, and Play read `state.log.length` off
  it. `director()` now always merges onto `blank()`, so a partial record from any screen is whole
  when Play reads it (this also repairs saves already in that state), and the Journey screen only
  touches a director that exists. Unit test pins it.
- **Redundancy and linking pass.** `d66Pick` / `d6Pick` live once in `core.js` (four modules
  each had a copy); unused imports removed across `src/`. Seven rule tables that the engine
  had re-typed as literals are now read from data: `HAZARD_RULES` (falling, cold, sleep),
  `RAMMING` (a ram is now an Agility + Maneuverability roll — miss on no 6, +1 damage per
  extra 6), `INITIATIVE` (`bestWitsBySide()` — the other side's best Wits comes from the
  bestiary instead of a hardcoded 3), `NEURO_TASKS` (neurocasting's task list derives
  attribute/gear/talent from it), `STOP_COUNTDOWN_UNASSIGNED` (the 61–66 re-roll),
  `ACTION_ECONOMY` (free actions in the combat note), `OPPOSED` (Tension in PvP).
  `state.disconnected` was written and never read — Hull 0 on a Drone Pilot already says it.
- **Cross-tab rules pass.** Every loss of Health goes through `derived.harm(next, amount)`
  ("hurt" / "down" / "restarted" / "killed" / "disconnected") and its UI follow-up
  `roller.afterHarm()`: hazards, falls, disease, cold, hunger, a Threat's hit, a lost
  fight-back and component damage now reach the same death rolls, instant kill and Drone
  Pilot disconnection a gunshot did — before, they set Health to 0 and stopped. The damage
  dialog starts in the victim's worn body armor (sheet) or a machine Threat's own armor.
- **Vehicles follow p.104–108.** `j.maneuverability` (null = stock) and `j.componentHits`
  beside `j.hull`; `inoperable(j)` at Hull 0 or Maneuverability 0 blocks stunts, rams and
  chase rolls. `damageVehicle()` rolls vehicle armor as dice (it subtracted flat), triggers
  component damage at ≥ half Hull and wrecks on the second; component results apply
  (driver/passenger damage, spin, engine, fuel explosion). Accidents apply by name
  (Blowout, Engine loss, Collision, Tumble, Sinking); Broach is a spin. Driving rolls use
  Maneuverability as **gear** dice (chase rolled it as base) and can be pushed — base 1s
  cost Hope, gear 1s wear Maneuverability. Repairs choose Hull or Maneuverability, and
  tools / spare part default from what the group carries.
- **Money and fuel connect.** Sheet gear has **Buy** (list price from cash) beside Add
  (found); a service picker pays from cash via `rules.service()`. The Journey vehicle card
  can **Fill up** (gasoline price, chosen payer) or **Pour in the jerrycan** — fuel used to
  only go down. Combat's realm switch needs the helmet on and links to Neuroscape.
- **Sixteenth pass — the dashboard (radical UI rethink, rules untouched).** Diagnosis: five
  chrome layers before content, a sentence on every card, a dice *form*, eight Time questions
  per Shift, and an app organised by the book's subsystems. Decided with the user: **the app is
  the car**.
  - `#/session` is the cockpit: the **windshield** (the scene band, the Shift sky, an SVG frame
    from `graphics.windshieldFrame()`, the beat written on the glass as `.beat.glass`, the solo
    card tucked in the corner) and the **dash** under it (the lit choice, one `graphics.gauge()`
    per Traveler — Health outer arc, Hope inner, Bliss a teal needle on the Hope scale — plus
    fuel; four **warning lamps** Fight / Hazard / Network / Wheel that glow only when needed,
    the Fight lamp carrying the round; and knobs Map / Time / Tension / Solo deck or GM tools /
    Story). The **rear-view mirror** shows the last roll and opens the log. The cockpit keeps
    dark tokens in both themes, scoped on `.windshield, .dashboard`.
  - **No section pills.** `subnav()` is gone; the dashboard is the hub. Every other screen is a
    panel with one header line: `#hdrBack` (to `#/session`, or `#/home` when nobody exists),
    `#hdrTitle` (copied from the screen's H1, which is always `.sr-only`), the ⓘ (fixed in the
    header), dice, settings. The theme toggle left the header (Settings has it). The desktop
    rail still lists every section.
  - `explain()` never opens by itself any more: a new screen's ⓘ glows (`.is-new`) until opened.
  - **Sheet:** four big attribute tiles you **tap to roll** (`roller.rollAttr(id, attr)` opens
    the tray on that attribute); Health/Hope/Bliss steppers in one compact grid (the vitals bar
    hides on the sheet — it said the same thing); everything else in one-line **drawers**
    (`drawer()` in sheet.js) showing what they hold, opening by themselves when they need you
    (injuries at Health 0, the caster while worn). No jump bar.
  - **Dice:** attributes, talent **chips** (`.chip-toggle`), a "Helmet on −N" chip, the weapon,
    then one fold `.dice-more` for gear, helpers, modifiers, circumstances and opposed rolls
    (opens by itself when any is in use). Pool extras show as tags; the base/gear paragraph is
    in the ⓘ.
  - **Time:** a big clock, four chips (Rested / Slept / Ate / Drove), a fold for Nurse / Cold /
    Extreme cold / Neurocast today. The per-option blurbs live in the ⓘ.
  - Tests follow the hub: `probe-flow` starts on the dashboard (fight 3→2 taps, Threat 4→3 — since "Who started it?", 3 and 4,
    log 2→1); the browser smoke checks the lamps, the R badge, the header back/title, and picks
    the theme in Settings.
- **Seventeenth pass — the rest of the car.**
  - **Journey is a road map** (`roadMap(j)` in wizard.js): an `ol.roadmap` read bottom to top —
    the start, Stops behind you, the one you are at (the car sits there), Stops the length
    still promises, the rolled route sights between them (struck through once Play has passed
    them, via `director.routeSeen`), and the destination flag. The plan (start, destination,
    length, route) folds away as **Plan the road** once start, destination and length are set.
  - **Creation is a ritual:** each step opens on one large question (`.ritual-q`); "Step N of 7"
    and the problems card are gone (the action bar names what is missing). Archetypes are dealt
    as cards (`.arch-card`, a deal-in animation, one of the book's printed Dreams on each);
    taken ones lie face down; **Deal me one** picks a random free archetype.
  - **The fight is on the glass:** the zone map renders inside a windshield (`.fight-shield`,
    crisis scene behind) above the round card; the move/action paragraph went to the ⓘ.
  - **The network takes the glass:** `.windshield.is-neuro` lays a drifting teal grid over the
    road — on the dashboard whenever anyone wears a helmet, and as the Neuroscape screen's
    header, which carries the helmet and its three ratings; **Plugged in** is a chip.
  - **Night driving:** `html[data-shift="night"]` darkens the dash, makes the gauges and knobs
    glow and throws headlights on the road.
  - **One driver:** `journey.driverId`, read through `session.atTheWheel()` (the first living
    Traveler when unset) and changed by `passTheWheel(±1)`. The dashboard marks the driver's
    gauge with a wheel, has an "X at the wheel ⇄" chip, and a sideways swipe on the windshield
    hands it on. The Driving screen's driver select reads and writes the same field (its module
    `driveWho` is gone) and the session's opening line names the same person. `integrity.js`
    clears a `driverId` whose Traveler is gone.
- **Ready-made Traveler picker.** Each pregen is a plain card (name, blurb, ♥Health ✦Hope) with
  two buttons, **Play Cade · he** / **Play Courtney · she**, in the order the book names the
  pair. The card used to be a third button that silently picked the male half. Dialogs no longer
  focus their first button on open (a text field still gets the cursor; otherwise the dialog
  box takes focus) — on a phone that drew a focus ring that read as "already chosen".
- **The journal (solo Play is a diary you play in).** Diagnosis with the user: the game and the
  journalling were not linked — the app narrated, you pressed, and nothing you imagined or wrote
  went back in. Now, whenever `journal.journalMode()` (play mode `solo`, or unset with Solo on)
  and a Traveler exists, `#/session` renders `journal-view.buildJournal()`; GM and player modes
  keep the dashboard until this is proven.
  - **Storage is campaign-level** (`store.getJournal/addJournal/updateJournal/removeJournal`,
    `sessionNo/nextSession`, `getMemory/keepMemory/forgetMemory/touchMemory`,
    `getMilestones/markMilestone`, `getSeen/setSeen`), beside the roll log, **not on the
    Journey**: screens hold copies of the Journey across a roll, and a later `saveJourney` would
    write the older copy back over a new line. Cap 3000 entries.
  - **Entry kinds:** beat (every `say()`), choice (the button you pressed), mine / answer (your
    words, free or answering the beat's question), roll (written by `store.onRoll` for any roll
    with a Traveler behind it; asks "What does that look like?" and stores `meaning`),
    consequence (`syncConsequences()`: Health/Hope/Bliss/Countdown changes since Play last
    looked, wherever they happened; the slim dash jolts the gauge), chapter / chapter-end (one
    per Stop, `syncChapters()`), milestone (nine firsts, `syncMilestones()`, one toast),
    oracle, meaning-words, reading, session (the debrief's summary card, then `nextSession()`).
  - **Three ways in** under every beat: tap a choice (written as `→ Choice`), **Answer** the
    beat's question (`questionFor(beat, n)`, ↻ for another), or **Write freely**.
  - **Memory:** the star on any line you wrote opens Keep (capitalised names and quoted phrases
    offered as chips, `candidates()`), as Person / Place / Thread. `callback()` brings one back
    after one road or scene beat in three, least-revisited first, as a labelled line.
  - **Helpers:** **Ask the deck** (`solo.askTheDeck(q)` — one card off the same solo deck, read
    as the book's Tilt; red = yes, black = no, rank = how firmly — the yes/no is a **house
    reading**, labelled so), **Words** (one word each from the house Goal and Threat seed
    tables), **Readings** (three of four labelled lines from the book's Chapter 8 NPC and
    conversation tables).
  - **Layout:** a 168px windshield strip (mirror, and a **visor** of knobs: Map, Time, Tension,
    Deck, Book, Kept, Driver), the session's journal, the present beat (`.beat.jnow`, its text
    never repeated in the list above), the choices, the composer and helpers, and a **slim
    dash** pinned above the tabs (gauges, the Countdown ring, lamps). The page arrives scrolled
    to the present; after 45s untouched the lit button pulses. `data-journal` on `<html>` gives
    the header back its background on this screen. The knobs sit in the visor rather than a
    pull-up drawer so every one stays one tap away.
  - **The book** (`#/book`, Reference): chapters per Stop from `journal.chapters()`, read-only
    entries, **Save the book as a file** (`bookMarkdown()` → `electric-state-journal.md`).
  - `tidy()` reads "?." / "!." left by table entries that end in their own punctuation as clean
    text at display time (stored text is untouched, so comparisons still match).
  - **Sound is on by default** now (`Settings.sound()` is on unless switched off).
  - Tests: six unit tests (roll hook only in solo and only for Travelers, chapters once, firsts
    once, consequences once, memory and candidates, the deck answer, the book). The run.js
    `failed` count must stay **after** every test — tests appended after it pass silently.
- **Found-objects pass (UI only, no copy or rules changed).** Every screen is an object from
  the car.
  - `ui.odometer(value, key)` draws numbers as rolling drums (sheet vitals, attributes,
    steppers); the real number stays in an `.sr-only` span, so `textContent` still reads it.
  - `scene.screenBand(route)` puts a short original SVG scene (`ROUTE_BAND`: motel, map, cork,
    cards, desk, tray, receipt, hazard, garage, library, glovebox, tent) above each panel; the
    router prepends it. 92px on phones so primaries stay above the fold.
  - `graphics.ARCH_COLOR` / `archColor(ch)`: one colour per archetype, on portrait rings and
    journal roll snapshots (`--arch`).
  - Dice look 3D; a result card carries a rubber stamp (Success / Failure / Pushed, aria-hidden
    — the result sentence still says it). Journal: notebook paper, beats typed, your lines in
    handwriting (system font stacks `--type` / `--hand`; no new font files).
  - Route-scoped objects in `styles.css` ("round 4"): manila dossier sheet with file tabs,
    wanted-poster Threats (combat `.is-enemy`, GM `.threat-art`), red string on cork (Tension),
    receipt roll (log), index cards (rules), glovebox (Settings), chalk on asphalt (combat
    zones), CRT scanlines (Neuroscape). Paper scopes redefine tokens with the `.manual` palette,
    already AA-checked. Time's clock is `graphics.skyArc()` — sun along an arc, moon at Night.
  - Splash: two headlights come on. ⓘ is a calm dot until opened.
- **Play bots.** The play bots come from `arti47/play-bots` (engine changes go there, never
  here); only `bots/adapters/electricstate/` lives in this repo. Pinned `v1.8.0` in
  devDependencies; `bots/package.json` makes the adapter CommonJS (the app is ESM).
  - `npm run bots:quick` (solo, p2-gm, p3-co, fixed seeds) · `npm run bots` (all seven modes:
    solo, p2–p4 with a GM bot, p2–p4 GM-less) · `npx play-bots mutate` (12 planted bugs, all
    caught) · report at `bots/reports/latest/index.html`.
  - Bots touch the app only through invisible `data-bot` tags: dice (`attr-pick`, `talent-chip`,
    `dice-more`, `gear-item`, `dice-pool`, `roll-go`, `roll-result`, `roll-push`), damage
    (`take-damage`, `damage-amount`, `damage-armor`), vitals readings (`vitals`, `sheet-vitals` via
    `botReadings()` in sheet.js), `sheet-attr`, `vital-step`, `status-note`, Time (`time-option`,
    `time-shift`/`-stretch`/`-day`, `talk-*`), Tension (`tension`, `tension-set`, `tension-roll`),
    creation (`pregen-open`, `pregen-pick`), roster (`traveler`), Play (`beat-choice`), and every
    dialog button (`dialog-action`). **Renaming or removing a tag breaks the bots**; tags never
    change what is shown.
  - The referee (`referee.js`) is written from the transcript, cited by line. Inventory =
    `docs/coverage.json` + eight finer rules: 18 checked (pool, dice faces, successes, push keeps
    1s/6s, push once, push Hope cost, Health/Hope formulas, Bliss ≥ Hope, Breakdown, Incapacitated,
    damage, rest recovery, Tension range / starting / talking it down, vitals bounds). Gaps
    include the creation wizard (needs a choice per field; bots use the pre-mades) and gear wear
    on a push (pre-mades carry no gear with a bonus).
  - Found on the first run and fixed by the book: at Hope 0 the sheet omitted "Lost in the
    Electric State" while the header showed it — Bliss ≥ current Hope holds at 0 ≥ 0.
  - Container note: the cloud environment allows package managers, but `registry.npmjs.org` is on
    `no_proxy`, so npm tries it directly and fails DNS. Run npm with
    `no_proxy=localhost NO_PROXY=localhost npm_config_noproxy=localhost` to go through the proxy.
  - **First full campaign (7 modes × 3 sessions) found four app bugs, all fixed:** tapping an
    attribute on the sheet kept talents chosen for another attribute as invisible dice
    (`rollAttr` clears them on an attribute change); the sheet's **Take damage** hit whatever an
    attack in the tray was aimed at (`damageDialog(ch, …, { self: true })`); **Turn spent** stayed
    lit with nobody standing on the other side, so the round loop spun (rounds reached 293); an
    open drawer's `.btn-block` overflowed the page by 15px. Bot fix with it: in the tray the walk
    presses the lit **Apply damage** (`roll-apply`) or **Done** (`tray-done`), never Roll again
    forever, and 12 beats of one fight is reported as a stall.
- **AI playtest (solo, ~95 presses) — every finding fixed.**
  - **Debrief is once per session per Traveler.** `ch.state.debriefedSession = sessionNo()` is set
    the moment an advancement choice is made (roll, Flaw, Skip), so End the session pressed again
    or a page dying mid-debrief never grants a second roll. The session closes (log cleared,
    `nextSession()` now in every mode, resolved Stop cleared, director reset) *before* the final
    card. The talent pick after a low roll cannot be dismissed. "This session" reads oldest
    first, labelled, with your own journal lines. The Flaw button says it ends improvement.
  - **A rolled outcome cannot be closed away.** The Threat's take-it/react dialog and a rolled
    hit's damage dialog (`damageDialog(…, { forced: true })`) are not dismissible; a hit rolled
    in a fight and never applied is applied when the tray closes (`roller.unappliedHit()`).
  - **Play:** a roadside encounter is kept on the director (`roadside`) and *Stop and deal with it*
    plays it as an `encounter` beat; a route sight becomes the arrival's place (`roadPlace`).
    Driving on spends a Shift on the real clock (`advanceTime("shift", …)`), *Time passes* a
    Stretch. A scene turns its card first (`playAct()`), so the record reads card → beat. In
    group play the move rotates (`director.turn`, `whoseTurn()`, shown as "X's move") and a roll
    from Play opens the dice for that Traveler (`rollForTurn()`). Setup links and dice links are
    not written to the diary as choices. Lone Travelers get one-person questions.
  - **Combat:** downed Threats are never "up"; the round line says who is acting now; *Attack this*
    only on the other side's cards; a Threat's range comes from the zones; the lamps go out once
    a fight has ended since the beat.
  - **Dice:** carried weapons listed first; in a fight range follows the zones; a roll with no
    target and no weapon shows no damage / fight-back buttons; after a result **New roll** (or
    **Apply damage** on a hit) is lit, never Roll again. Ask the deck says red = yes, black = no.
  - Roll the rest only hands out road vehicles; narration uses labels for table entries;
    plurals ("1 die", "1 Stop", "One of the Threats is").
  - Bots: `setOut()` walks Play's setup ladder (carrying on alone in solo) until a story beat.
- **AI playtest 2 — every new finding fixed.**
  - **A Stop you drive out of is over:** `stops.leaveStop(id)` sets `left: true` and clears the
    active Stop; `left` counts as played everywhere `resolved` does (Journey length, road map,
    route strip, chapter-end "unresolved"). It used to come back every session with a new place.
  - **No empty debrief:** the debrief needs a session log entry, a roll since
    `journey.lastDebriefAt`, or a journal line this session; otherwise "Nothing to debrief yet".
  - **Rules:** `derived.isSick(ch)` (a disease, or an injury carrying a `disease` effect such as
    Infected wound) blocks healing. Rallying alone (1 Health at 0) happens at any boundary, not
    only a Stretch, is that boundary's recovery, and is blocked by disease, hunger or cold
    (transcript :5449). In a fight, one death roll per round (`state.death.round`). A reaction
    covers every attack until the reactor's next turn — a later attack that round is opposed
    automatically, no further turn spent. **Start combat** asks who started it (:4876); the
    default side is `travelers` (it was the meaningless `attackers`).
  - **Play:** a fight ended with a foe standing sets `journey.fightWon = false`, so the crisis
    lights *We drive out and leave it*; anyone at 0 Health comes first — *See to X* (dying, the
    sheet, where *Roll for death* is now lit) or *Let time pass while X comes round*. A sight on
    the road says *Stop here*; a person says *Stop and deal with it*.
  - **Journal and record:** consequences are written the moment a character is saved
    (`store.onCharacterSaved`), so a hit reads before its death rolls; Threat attacks, damage
    with no armor dice, new injuries and every time boundary are written too; the chapter
    heading precedes the arrival line. The debrief shows the whole session, scrolling.
  - **Dice:** a miss offers no Apply damage; the push note counts 1s already on the table; the
    weapon is remembered per Traveler (`lastWeapon`); carried weapons match by whole word
    ("Combat knife" → Knife); away from a fight with no weapon the weapon card sits in the
    fold; *Back to the fight* closes the tray when already on the tracker.
  - A lone Traveler re-rolls Traveler events 4–6 within 1–3 (`solo.travelerEvent()`, house
    ruling — those need a second Traveler). Journey and Tension *Done* go to Play. Plurals.
- **Walkthrough round (scripted solo playthrough).** Found while scripting every rule once:
  a Threat whose weapon is out of reach now closes one zone and attacks if that brings it in
  range (move + action, :4885) instead of dead-ending; a hunger roll that holds up still says
  so (and that the Traveler is hungry); the debrief counts only story play (beats, choices,
  your lines, rolls other than Improvement, a Stop ended since the last debrief —
  `stop.endedAt`), so it never re-offers a roll right after one.
  - **A Day is four Shifts.** The Shift that rolls past Night runs the day's effects (healing
    clocks, hunger, Bliss decay); the Day button now advances the date as well. Before, a
    player who only pressed Shift never healed an injury.
  - **A downed sheet lights the way on, not Roll dice** (attribute rolls are forbidden at 0
    Health or 0 Hope): dying → Roll for death; stabilized or broken → **Let time pass**
    (`#/time`); dead → **Back to Play**. Time lights **Back to Play** once a boundary has been
    crossed on this visit (`crossedHere`, view-only, cleared on hashchange). The novice walk
    looped on both screens.
- **play-bots 1.7.0 — every check on (2026-12-14).** Adapter files: `index.js` (modes, inventory,
  referee calls), `rulebook.js`, `pages.js`, `ui.js`, `ux.js`. Committed state: `bots/saves/`,
  `bots/history/` (explore, health, rules, ui, ux — one line per chosen run), `bots/approved/ui/`
  (92 JPEG pictures). No network modes, so no `--tabs --chaos` and no `regressions.json`.
  - **Functionality** (`bots:explore`, `bots:health`): 36 screens, no app problems. The soak found
    the Book drawing every chapter at once (S35, now folded) and the bots playing nothing once a
    Journey ended (they now take new Travelers and set out again). Its "page keeps growing"
    warning stays: the heap is flat (5–6 MB over 20 sessions) and a heap snapshot after GC holds
    ~200 detached nodes, all retained by Blink internals (SVG animation timeline, shadow roots),
    not by app code.
  - **Rules** (`bots:rules`): every rule cites "Rulebook — <chapter>, p. N (transcript :line)".
    `pages.js` reads each page's footer number out of the transcript (isolated numbers only — D66
    rows are numbers too), then lets the book's own index overrule it: footers alone agree with
    the index four times in five, a page or two off across page breaks, so every heading the
    index names is an anchor. The character sheet is cited as p. 220 (it follows p. 219,
    unnumbered); the pre-made Travelers as the unnumbered pages after it. Dice hook = `crypto.getRandomValues`
    (the app's only source): `setDice` queues faces, each one-word draw returns face − 1.
    3 dice checks through the real Roll button (d6 faces, success odds, creation dice 2–6), 18
    worked examples and edge values (sixes, pushes, Hope cost, push once, damage to 0, instant
    kill and one short of it, death rolls, point-buy 16, the 15/16 talent threshold), 40 random
    Travelers made through the wizard by visible labels (rolled or point-bought), 8 planted
    number changes in `data.js`, all caught. `BONUS_TALENT_THRESHOLD` is not planted: only a
    sentence reads it (derived.js decides with its own 15). Found: point-buy blocked Next for an
    attribute left at 2 (S36). No rules mismatch with the book.
  - **UI** (`bots:ui`): 23 screens × light/dark × phone/desktop + small, sideways, tablet, 200%
    text, longer text. Setup pins every die to the lowest face so the rolled Journey is the same
    each run; portraits (seeded by a random id), toasts, Play's story text and the log's times
    are masked. Found and fixed: sideways scroll at 200% text (S37, S41), the header clock under
    the ⓘ (S38), the light-theme helmet panel (S39), bars covering a sideways phone (S40).
  - **UX** (`bots:ux`, `bots:ux:all`): six repeatable tasks by visible label (`sees()` matches
    controls, never headings), `terms` list only words the book never uses (it does say
    campaign, enemy, monster, adventure, scenario). Found and fixed: a nameless header link before
    a Journey (`#hclock` beat `[hidden]`), no way to the roster from a sheet (S42), the screen live
    under the tray (S43), 34px steppers and a 19px link (S44), double-tap closing a dialog (S45).
    `ux.accept` holds the deliberate design with reasons.
  - **Large text is a class, not a container query.** `settings.watchTextRoom()` measures the
    screen in rem (a 1rem probe under a ResizeObserver) and sets `html.is-tight` (< 18.5rem) and
    `html.is-tighter` (< 14rem). `@container` in em did not fire when the font size came from a
    stylesheet, and containment on `body` stops its overflow reaching the viewport, which breaks
    every sticky bar — never put `container-type` on body.
  - The dice tray makes `#screen` inert on phones (not when docked at ≥ 1100px). A dialog's
    backdrop ignores taps for its first 450ms.
- **First-user sweep 2026-12-10 (`docs/sweep-2026-12-10.md`, 33 fixed, 2 rule questions open).**
  A label-only driver (controls found by visible label or accessible name, never by selector)
  walked every journey twice at 390×844, then the key screens at 320, tablet, desktop, light
  and forced colours. Each fix is pinned in `tests/sweep.mjs` (in `npm test`, alone as
  `npm run sweep`, `--only S3,S4` for a subset), and every test was proven red with its fix
  reverted. What changed, and the conventions it leaves:
  - **The tray's way out is Done.** After a result in the tray the result card lights **Done**
    (closes the tray); New roll is plain; the bar no longer offers a second "Roll again". The
    header's close button is named "Done", like its label (WCAG 2.5.3).
  - **Creation survives a reload:** the draft is kept at `electricState.v1.draft`, keyed to the
    campaign, and dropped when a Traveler is made or a ready-made is chosen.
  - **One way to start a Journey:** `startAnotherJourney()` in `screens.js`; Play's finished
    Journey links to `#/settings/new-journey`, which runs it. A blank name becomes "Journey N".
  - **The router names every field** (decorate pass): an unnamed input/textarea/select takes
    its `.field > label` text or its placeholder as `aria-label`. Write fields with a label.
  - **The reference pages link to each other** on phones (`.ref-row`, built from
    `SUBNAV.rules`, hidden at ≥1100px where the rail has them).
  - Header back button: "Back to Play" / "Back to the start", never "Back to the road".
    The header clock calls the "Day" Shift "Daytime" (it read "Day / Day 1"); Time's own
    clock says "Journey day N". `moreMenu(items, label, { text })` puts a word beside the ⋯.
  - Paper scopes (`.manual`, dossier) set `--on-danger: #fff` with their dark rust.
  - Under 360px: the slim dash puts its lamps on a second row (spacer 128px), the visor
    starts left with no gaps, Time's bar drops its shift label, the helper row drops icons.
  - Rule talents describe what they touch (`describeTalent`, `RULE_LINE`), in the app's own
    words; the numbers stay in the rules library.
  - **`derived.canRallyAlone(ch)`** (no disease, hunger or cold) is the one test Time, Play and
    the sheet use: when it is false a stabilized Traveler is sent to be rallied (Play lights
    *See to X*, the sheet lights *Someone rallies…*), never to wait — `probe-novice` found
    the Play ↔ Time loop while this sweep was being verified.
  - **The present beat follows the wheel** (S33, reported from a phone): `passTheWheel()` — the
    one path for the visor knob, the dashboard chip and the swipe — rewrites "X is driving" in
    `director.now` (what the card shows), its log entry and its journal line (matched by text),
    and writes "Y takes the wheel." The knob reads "Name ⇄".
  - **A helper answers where it was asked** (S34): Words writes its pair to the journal above,
    off screen, so the newest pair is also shown under the helper row (derived from the last
    journal entry, no state kept). Ask the deck and Readings already open dialogs.
  - Settled with the owner (2026-12-14; the transcript is accurate): Q1 — the pre-made pages
    print no cash, $0 stays. Q2 — solo is two to four (Ch. 8 p. 206); *Carry on with one (house
    rule)* stays, labelled on the button, the step and the glossary. The Stop Countdown table
    ends at 56, so the 61–66 re-roll stays a house ruling.
- **Coached game 2026-12-22 (`docs/PLAY-CARD.md`, `docs/PLAY-SESSION-NOTES.md`) — Play brings the
  steps to you.** A first-time player never found the Time and Tension screens, because nothing in
  Play pointed at them. Pinned in `tests/sweep.mjs` S46–S51. No rule changed.
  - `closing()` in `session.js` orders what a Stop leaves to do, exactly one lit: **Talk it
    through** (lit while it would give somebody Hope back, once per Stop, `director.talked`) →
    **End the session** (while `lifecycle.debriefDue()`) → **End the Journey** → the road. A
    one-Stop Journey used to skip the debrief.
  - A Traveler event that raises or lowers Tension sets `director.tensionCue`; the scene then lights
    **Raise the Tension** / **Talk it through** (`raiseTension()`, `talkItThrough()`), which run
    in a dialog and leave the beat and the turn alone. A talk after the debrief writes no session
    log entry: it would earn a second improvement roll.
  - `whatNow`'s `no-tension` step is setup only: never once the road has begun.
  - A scene with no Stop offers **Back on the road** instead of Time passes.
  - Every choice carries a `hint` (`choiceButton()`), "Deal with it" is **Play it out**, and the
    crisis lights **Talk it down**. After a talk with no 6, **We drive out and leave it** is lit.
    `probe-novice` therefore picks the fight on purpose until a hit has landed.
  - `meaningQuestion()` asks what the card means ("How does Floyd make things worse, a little?")
    from `director.about` and `card.tilt`. The dice ask **What is <name> doing?** with `DOING`
    under each attribute.
- **Coached game, round 2 (es-v103) — Play has one place to look.** Pinned in S52–S54. The journal
  page above the beat, the beat, and an always-open writing box were three; a line you wrote landed
  above the scene it answered. Now `buildJournal()` draws the strip, **Read back** (a fold, drawn
  when opened, holding everything before the present), one card (`.jnow`: the beat and, on paper
  inside it, whatever was rolled or written since it began), the choices, then two quiet buttons:
  **Write a line (optional)** and **Stuck for ideas?** (Words, Ask the deck, Readings).
  - The Answer / Write freely tabs are gone. One box; lines save as `mine` (old `answer` entries
    still render). Neither extra shows before the story starts (`NOT_YET`).
  - `writing` / `helping` hold the beat key they are open for, so a new beat closes them. A new beat
    scrolls to the top of its card; anything within a beat keeps the reader's place.
  - "X's move" is `turnLine()`: "Willy rolls next", only where the beat offers a roll.
  - Loose ends live in `docs/PLAY-SESSION-NOTES.md`.
- **Problem report (es-v104).** Settings → Backup → **Make a problem report**, above Erase all: an
  optional "What is the problem?", then **Save as a file** or **Copy it all**. When the owner sends
  one, read it top down: the problem, app version, errors, the screen left for Settings (words and
  buttons, `[LIT]` marked), Travelers, Journey, story, rolls, taps, and a raw save of that game only
  (one line of JSON, loads with Import JSON). Built in `src/report.js`.
  - `src/trace.js` is the recorder: **off until the owner switches on "Record my taps"** (red dot
    on the gear while on); then screens, taps, dialogs, toasts and errors, last 1000, at
    `electricState.v1.trace`. Outside the save and its backup, never records typed text, starts
    first in `main.js`, drops its own entries rather than block a save, cleared by Erase all.
  - The roll log keeps 1000 rolls (was 100). Pinned in S55.
- **A Stop's Need belongs to the Travelers** (transcript :9394), never to the place: "What you need
  here" in Play, "What the Travelers need here" on the Stop card. Pinned in S56 (es-v105).
- **Beginner test 2026-12-24 (play-bots 1.8.0; `docs/understand-2026-12-24.md`) — 31 findings, all fixed in es-v106.**
  Pinned in `tests/sweep.mjs` S57–S72, each red on es-v105. No rule changed.
  - `bots/adapters/electricstate/understand.js` is the `understand` block: every screen and the
    moments of a real game, each with its `truth`, its `ask`, and `was` / `said` for screens the owner once
    found confusing. Add a screen there whenever the app gains one. `understand pack` packs the **last drawn**
    pictures: run `npx play-bots understand --screens …` first or the readers judge the old app.
  - After fixing, two fresh beginners retry every changed screen before release. Never tell them
    what changed.
  - `settleChoices()` returns `said` (what the roll decided, in words; the lit button moves first) and `you`
    (replaces the beat's advice while somebody is down). At the crisis a 6 lights *We solved it*, a miss *We drive out
    and leave it*. `whoseTurn()` skips anyone at 0 Health or 0 Hope. `rollForTurn(attr)` opens the talk on Empathy.
  - Beat `rested` / act `rest`: **Rest and sleep** on the road and after a Stop passes one Shift, slept and fed.
  - `actionBar({ note, wide })`: a reason or a whole-width button gets its own line, so nothing pushes Next off.
    Creation lists everything still needed. `onlyIf()` heads Neuroscape, Hazards and Driving with when they are for.
  - `fuelNote()` speaks only on the road, on arrival and after a Stop. **Fill up** can be paid by "Nobody — we found it".
  - `sinceView()` folds more than four automatic lines. Countdown moves and firsts are only in Read back.
  - Toasts show under the header, never over the bottom buttons.
  - A dead sheet offers the way on, never a rescue. + on Health at 0 asks first. A fight with nobody in it suggests
    a Threat (`suggestThreat()`). Roll the rest picks a vehicle with room for everybody.
  - The Journey ends on **The End** (an optional last line, then *Read your story*). Solo tools always light
    *Continue in Play*, so `probe-novice` walks that screen by hand. `NOVICE_TRACE=1` prints a walk as it goes.
  - `flows.js` answers the name dialog of **Start another Journey**; skipping it read as "Play never
    got past setting out".
- **An empty tank stops the car (es-v107, the owner's choice).** The book lists "Out of fuel" as a Blocker
  (transcript :9225) and leaves when fuel runs out to the GM (:7279). `outOfFuel()` / `hasTank()` in `stops.js`
  are the one test (horse, wagon, bicycle, rowboat and sailing boat have no tank). Pressing Drive while dry passes
  no time and arrives at `makeDryStop()` (`dry: true`, Blocker "Out of fuel", need Fuel). Solving it on any
  screen puts in half a tank (house amount, `FUEL.startingFraction`); filling up on the Journey screen
  resolves it (`reconcile()`). The drive that empties the tank still arrives, with a warning. At a crisis with
  no fuel, leaving is *We get away on foot*. A rolled "Out of fuel" Blocker empties the tank. Driving rolls are
  refused while dry. Pinned: unit test, S73–S75. Tests that drive a long road need plenty of `fuel`.
- Read every exit code before a release, not the last lines of the output: es-v106 went out with two red
  `bots:rules` cases (the bot looked for "Stabilized"; the title now says "will live"). A full `bots:rules`
  takes about 15 minutes; one that ends in three is failing early.
