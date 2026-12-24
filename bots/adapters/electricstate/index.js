/* Electric State Player adapter for play-bots (engine: arti47/play-bots — engine changes go there).
   Modes: solo (the journal), 2–4 Travelers with a GM bot, 2–4 Travelers GM-less (the solo deck is
   the oracle). One shared device: the app is local-first, so there are no phone-each modes.
   Characters are the book's ready-made Travelers (one archetype each, so at most four seats). */
const fs = require("fs");
const path = require("path");
const F = require("./flows");
const R = require("./referee");
const P = require("./pages");

const MODES = ["solo", "p2-gm", "p3-gm", "p4-gm", "p2-co", "p3-co", "p4-co"];   // append only: seeds follow the index

// ---------------------------------------------------------------- rules inventory
// One entry per requirement read out of the rulebook (docs/coverage.json, each citing a
// transcript line), plus the finer rules the referee checks separately. Status here is about
// the bots, not the app: `checked` = a ctx.verify check exists.
const CHECKED_EXTRA = [
  { id: "pool-size", rule: "A roll's pool is the attribute plus talent dice (minimum one die)", cite: R.CITE["pool-size"] },
  { id: "dice-faces", rule: "Every die is a d6 showing 1–6", cite: R.CITE["dice-faces"] },
  { id: "push-once", rule: "A roll can be pushed only once", cite: R.CITE["push-once"] },
  { id: "push-hope-cost", rule: "After a push, each 1 on a base die costs one Hope", cite: R.CITE["push-hope-cost"] },
  { id: "tension-range", rule: "Tension toward another Traveler runs 0–2", cite: R.CITE["tension-range"] },
  { id: "damage-health", rule: "Damage lowers Health one for one, never below 0", cite: R.CITE["damage-health"] },
  { id: "vitals-bounds", rule: "Health and Hope stay between 0 and their maximum; Bliss never below Permanent Bliss", cite: R.CITE["vitals-bounds"] }
];
const CHECKED = new Set(["roll-success", "push", "gear-dice", "health-formula", "hope-formula", "bliss-lose-condition",
  "tension-starting", "tension-reducing", "incapacitated-death-rolls", "recovery", "breakdown",
  // checked by the rules checks (rulebook.js): creation through the wizard, death rolls with set dice
  "attributes-roll", "attributes-range", "attributes-bonus-talent", "attributes-point-buy", "talents-starting", "archetype-one-per-group"]);
const MANUAL = /^(setting-|scenario-|solo-npc-|threat-|stop-|preparing-stops|improvising|playing-|starting-a-session|description|name|dream|flaw|talent-invent|personal-|journey-(starting|route)|solo-(core|preparations|goals|playing|encounters|start|journey))/;

function inventory() {
  let entries = [];
  try { entries = JSON.parse(fs.readFileSync(path.join(__dirname, "../../../docs/coverage.json"), "utf8")).entries; } catch (_) { entries = []; }
  const rules = entries.map((e) => {
    const base = { id: e.id, rule: e.summary, cite: P.fromSource(e.source) };
    if (CHECKED.has(e.id)) return { ...base, status: "checked" };
    if (e.status === "deliberately-omitted") return { ...base, status: "manual", why: "Not built in the app (deliberately omitted — see docs/coverage.json)" };
    if (MANUAL.test(e.id)) return { ...base, status: "manual", why: "Table content, narration or GM judgement: no number on screen to re-work" };
    return { ...base, status: "gap", why: "No bot flow or referee check yet" };
  });
  return [...rules, ...CHECKED_EXTRA.map((r) => ({ ...r, cite: P.fromSource(r.cite), status: "checked" })),
    { id: "instant-kill", rule: "Damage of twice maximum Health or more in one hit kills outright", cite: P.cite(5431), status: "checked" },
    // The check exists in flows.rollHere, but the ready-made Travelers carry no gear with a bonus,
    // so no bot reaches it until a flow buys or finds such gear.
    { id: "push-gear-wear", rule: "After a push, each 1 on a gear die lowers that gear's bonus by one", cite: P.fromSource(R.CITE["push-gear-wear"]), status: "gap", why: "Ready-made Travelers hold no gear with a bonus; needs a Buy-gear flow" }];
}

const players = (ctx) => ctx.bots.filter((b) => b.role === "player");
const gmOf = (ctx) => ctx.bots.find((b) => b.role === "gm");
const size = (m) => (m === "solo" ? 1 : Number(m[1]));

module.exports = {
  name: "Electric State Player",
  appRoot: ".",
  entry: "/index.html",
  viewport: { width: 390, height: 844 },
  blockRoutes: ["**/firebasejs/**", "**/firebase-config.js"],
  modes: MODES,
  quickModes: ["solo", "p2-gm", "p3-co"],
  quick: { sessions: 1, scenes: 2, beats: 4 },
  full: { sessions: 3, scenes: 3, beats: 6 },
  modeLabel: (m) => (m === "solo" ? "Solo · the journal" : `${size(m)} Travelers · ${m.endsWith("-gm") ? "a GM bot" : "GM-less, the deck as oracle"}`),
  seats: (m) => [
    ...(m.endsWith("-gm") ? [{ role: "gm", seat: 0 }] : []),
    ...Array.from({ length: size(m) }, (_, i) => ({ role: "player", seat: i + 1 }))
  ],
  network: () => null,

  initScript(m) {
    const playMode = m.endsWith("-gm") ? "gm" : "solo";
    const settings = { playMode, solo: playMode === "solo", gmScreen: playMode === "gm", sound: false, theme: "dark", manualDice: false };
    return `(() => { try {
      if (localStorage.getItem("bots.init")) return;
      localStorage.setItem("bots.init", "1");
      localStorage.setItem("electricState.v1.settings", ${JSON.stringify(JSON.stringify(settings))});
      sessionStorage.setItem("es.splashed", "1");
    } catch (_) {} })();`;
  },

  rules: inventory(),

  // Rules checks (npx play-bots rules): dice fairness, the book's examples and edge values with set
  // dice, random Travelers made through the wizard, planted number changes. See rulebook.js.
  rulebook: require("./rulebook"),

  // UI checks (npx play-bots ui): every main screen as approved pictures. See ui.js.
  ui: require("./ui"),

  // UX bots (npx play-bots ux): repeatable tasks by visible label, the book's own words. See ux.js.
  ux: require("./ux"),

  // Understanding (npx play-bots understand): does a beginner know what to do? See understand.js.
  understand: require("./understand"),

  // Planted bugs: each must be caught by its rule's check (npx play-bots mutate).
  mutants: [
    { id: "success-counts-fives", rule: "roll-success", file: "src/roller.js", find: "export const successes = (r) => countSixes(r.base) + countSixes(r.gear);", replace: "export const successes = (r) => countSixes(r.base) + countSixes(r.gear) + (r.base.includes(5) ? 1 : 0);" },
    { id: "push-rerolls-ones", rule: "push", file: "src/roller.js", find: "const keep = (d) => PUSH.rerollExcludes.includes(d);", replace: "const keep = (d) => d === 6;" },
    { id: "push-hope-discount", rule: "push-hope-cost", file: "src/roller.js", find: "next.hopeLost = countOnes(next.base);", replace: "next.hopeLost = Math.max(0, countOnes(next.base) - 1);" },
    { id: "push-hope-unpaid", rule: "push-hope-cost", file: "src/roller.js", find: "if (hopeLost) next.state.hope = clamp(next.state.hope - hopeLost, 0, maxHope(next));", replace: "if (hopeLost > 1) next.state.hope = clamp(next.state.hope - hopeLost + 1, 0, maxHope(next));" },
    { id: "pool-extra-die", rule: "pool-size", file: "src/rules.js", find: "base: Math.max(1, attributeValue + talentBonus + modifier)", replace: "base: Math.max(1, attributeValue + talentBonus + modifier + (talentBonus ? 1 : 0))" },
    { id: "health-wrong-attribute", rule: "health-formula", file: "src/derived.js", find: "const base = ceilHalf((ch.attributes?.strength || 0) + (ch.attributes?.agility || 0));", replace: "const base = ceilHalf((ch.attributes?.strength || 0) + (ch.attributes?.wits || 0));" },
    { id: "hope-wrong-attribute", rule: "hope-formula", file: "src/derived.js", find: "const base = ceilHalf((ch.attributes?.wits || 0) + (ch.attributes?.empathy || 0));", replace: "const base = ceilHalf((ch.attributes?.wits || 0) + (ch.attributes?.strength || 0));" },
    { id: "damage-off-by-one", rule: "damage-health", file: "src/derived.js", find: "next.state.health = clamp((next.state.health ?? hMax) - Math.max(0, amount), 0, hMax);", replace: "next.state.health = clamp((next.state.health ?? hMax) - Math.max(0, amount - 1), 0, hMax);" },
    { id: "rest-heals-two", rule: "recovery", file: "src/lifecycle.js", find: "const rate = options.nurse ? RECOVERY.healthPerShiftWithNurse : RECOVERY.healthPerShift;", replace: "const rate = RECOVERY.healthPerShiftWithNurse;" },
    { id: "talk-no-hope", rule: "tension-reducing", file: "src/lifecycle.js", find: "next.state.hope += TENSION.reduce.hopeGain;", replace: "next.state.hope += 0;" },
    { id: "bliss-strict", rule: "bliss-lose-condition", file: "src/sheet.js", find: "const lost = tracksBliss(ch) && bliss >= hope;", replace: "const lost = tracksBliss(ch) && bliss > hope;" },
    { id: "tension-start-all", rule: "tension-starting", file: "src/wizard.js", find: "const count = Math.min(others.length, d6() <= 3 ? 1 : 2);", replace: "const count = others.length;", modes: ["p4-co"] }
  ],

  screenMap: {
    "dialog-close": { css: '[data-bot="dialog-action"][data-bot-label="Cancel"], [data-bot="dialog-action"][data-bot-label="Close"], [data-bot="dialog-action"][data-bot-label="Understood"]' },
    // "The lit button" is the app's own convention for what to press next (one or two per screen).
    lit: { css: "#tray:not([hidden]) .btn-primary:not([disabled]), #screen .btn-primary:not([disabled])" },
    toast: { css: ".toast" }
  },

  styleHints: {
    fighter: { attrs: ["strength", "agility"], push: 0.6 },
    caster: { attrs: ["wits", "empathy"], push: 0.5 },
    cautious: { attrs: ["wits", "agility"], push: 0.1 },
    chaos: { attrs: ["strength", "agility", "wits", "empathy"], push: 0.5 }
  },

  async setup(ctx) {
    const ps = players(ctx);
    // The creation wizard needs a choice per field and is not covered yet (see the inventory gaps):
    // every seat takes one of the book's ready-made Travelers.
    for (const p of ps) await ctx.act(p, "takes a ready-made Traveler", () => F.addPregen(ctx, p));
    if (ps.length > 1) await ctx.act(ps[0], "rolls starting Tension", () => F.startingTension(ctx, ps[0]));
    // Seat one: past the setup ladder (destination, Journey) by pressing what Play lights.
    await ctx.act(ps[0], "sets out", () => F.setOut(ctx, ps[0]));
  },

  async playSession(ctx, si) {
    const ps = players(ctx), gm = gmOf(ctx);
    // A Journey that ended starts a fresh campaign with nobody in it (and a table can die out):
    // take new Travelers and set out again, or the rest of a long run plays nothing.
    if (!(await F.travelers(ctx)).length) await module.exports.setup(ctx);
    let k = 0;
    for (let scene = 0; scene < ctx.opts.scenes; scene++) {
      if (gm) await ctx.act(gm, "runs the world", () => F.gmTurn(ctx, gm));
      for (let b = 0; b < ctx.opts.beats; b++) {
        const bot = ps[k++ % ps.length];
        await ctx.act(bot, "plays a beat", () => F.beat(ctx, bot));
        if (ctx.mem.restart) { ctx.mem.restart = false; if (!(await F.travelers(ctx)).length) await module.exports.setup(ctx); else await ctx.act(ps[0], "sets out", () => F.setOut(ctx, ps[0])); }
        await module.exports.sideAction(ctx, bot);
      }
      // Once a session someone spends a while plugged in: Bliss climbs to meet Hope.
      if (scene === 0) { const n = ps[ps.length - 1]; await ctx.act(n, "spends a while in the network", () => F.blissStep(ctx, n, n.mem.charId)); }
      if (ps.length > 1) await ctx.act(ps[0], "talks it through", () => F.talk(ctx, ps[0]));
      await ctx.act(ps[scene % ps.length], "rests", () => F.rest(ctx, ps[scene % ps.length]));
    }
    await ctx.act(ps[0], "ends the session", () => F.debrief(ctx, ps[0]));
  },

  // What each play style does between beats, on its own Traveler.
  async sideAction(ctx, bot) {
    const id = bot.mem.charId;
    if (!id) return;
    const style = ctx.style(bot);
    const hint = module.exports.styleHints[style] || module.exports.styleHints.chaos;
    const attr = hint.attrs[Math.floor(ctx.rng.next() * hint.attrs.length)];
    const r = ctx.rng.next();
    if (r < 0.45) await ctx.act(bot, `rolls ${attr}`, () => F.rollFor(ctx, bot, id, attr, { push: hint.push, gear: 0.5 }));
    else if (r < 0.6) await ctx.act(bot, "gets hurt", () => F.takeDamage(ctx, bot, id, { lethal: style === "chaos" }));
    else if (r < 0.7) await ctx.act(bot, "feels the Bliss", () => F.blissStep(ctx, bot, id));
  },

  async finish(ctx) {},

  async story(ctx) { return ctx.mem.story || []; },

  // After every action, on whatever is on screen: bounds, the max formulas, the Bliss warning,
  // the Health 0 / Hope 0 states, and Tension's range.
  async invariants(ctx) {
    const out = [];
    for (const name of ["vitals", "sheet-vitals"]) {
      const v = await ctx.screen.read(name);
      if (!v || !v.who) continue;
      const b = R.bounds(v);
      await ctx.verify(null, "vitals-bounds", b);
      const f = R.formulas(v);
      await ctx.verify(null, "health-formula", f.health);
      await ctx.verify(null, "hope-formula", f.hope);
      const want = R.isLost(v);
      if (name === "vitals") {
        await ctx.verify(null, "bliss-lose-condition", (v.lost === "1") === want ? [] : [{ type: "rules", message: `${v.name}: Bliss ${v.bliss}, Hope ${v.hope} — the header ${v.lost === "1" ? "says" : "does not say"} lost in the Electric State` }]);
      } else if (v.dead !== "1") {
        const notes = (await ctx.screen.all("status-note")).map((n) => n.kind);
        await ctx.verify(null, "bliss-lose-condition", notes.includes("bliss") === want ? [] : [{ type: "rules", message: `${v.name}: Bliss ${v.bliss}, Hope ${v.hope} — the sheet ${want ? "does not say" : "says"} lost in the Electric State` }]);
        await ctx.verify(null, "breakdown", notes.includes("breakdown") === (R.num(v.hope) === 0) ? [] : [{ type: "rules", message: `${v.name}: Hope ${v.hope} but the Breakdown note is ${R.num(v.hope) === 0 ? "missing" : "showing"}` }]);
        const down = R.num(v.health) === 0;
        const shown = notes.includes("deathRoll") || notes.includes("drones");
        await ctx.verify(null, "incapacitated-death-rolls", shown === down ? [] : [{ type: "rules", message: `${v.name}: Health ${v.health} but the Incapacitated note is ${down ? "missing" : "showing"}` }]);
      }
    }
    const rows = await ctx.screen.all("tension");
    if (rows.length) await ctx.verify(null, "tension-range", rows.filter((r) => !(R.num(r.value) >= 0 && R.num(r.value) <= 2)).map((r) => ({ type: "rules", message: `Tension ${r.value} is outside 0–2` })));
    const wide = await ctx.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth).catch(() => 0);
    if (wide > 2) out.push({ message: `The page scrolls sideways (${wide}px)` });
    return out;
  },

  drive: {
    route: "() => location.hash.slice(2) || 'home'",
    goRoute: "(r) => { location.hash = '#/' + (r || 'session'); }",
    stateLines: `() => {
      const v = document.querySelector('[data-bot=vitals]:not([hidden]), [data-bot=sheet-vitals]');
      const d = v ? v.dataset : null;
      const lines = d ? ['Traveler: ' + d.botName + ' · Health ' + d.botHealth + '/' + d.botHealthmax + ' · Hope ' + d.botHope + '/' + d.botHopemax + (d.botTracksbliss === '1' ? ' · Bliss ' + d.botBliss : '')] : [];
      const r = document.querySelector('[data-bot=roll-result]');
      if (r) lines.push('Last roll: base ' + r.dataset.botBase + (r.dataset.botGear ? ' · gear ' + r.dataset.botGear : '') + ' → ' + r.dataset.botSuccesses + ' successes' + (r.dataset.botPushed === '1' ? ' (pushed)' : ''));
      return lines;
    }`
  }
};
