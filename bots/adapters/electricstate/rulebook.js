/* Rules checks (npx play-bots rules) — written from the rulebook (docs/source/core-rulebook-transcript.md,
   cited by chapter, page and line), never from the app's code. Everything goes through the screen:
   the ready-made Traveler picker, the dice screen's Roll / Push / New roll, the sheet's Take damage
   and Roll for death, and the creation wizard by its visible labels. The one hook is the dice.

   The dice hook: the app draws every die from crypto.getRandomValues (one 32-bit value per die,
   value % sides). setDice queues faces; the next one-word draws return face − 1, so value % 6 is
   that face. Anything else that asks for random bytes (sound noise, ids) is left alone. */
const P = require("./pages");
const R = require("./referee");

const T = (line) => P.cite(line);
const faces = (s) => String(s || "").split(/\s+/).filter(Boolean).map(Number);
const sixes = (a) => a.filter((d) => d === 6).length;

const SET_DICE = `(list) => {
  window.__esDice = (window.__esDice || []).concat(list.map(([sides, v]) => v));
  if (window.__esDiceHook) return;
  window.__esDiceHook = true;
  const real = crypto.getRandomValues.bind(crypto);
  crypto.getRandomValues = (a) => {
    if (window.__esDice.length && a instanceof Uint32Array && a.length === 1) { a[0] = window.__esDice.shift() - 1; return a; }
    return real(a);
  };
}`;
const d6s = (...v) => v.map((x) => [6, x]);

// ------------------------------------------------------------------ through the screen
async function closeAll(u) {
  for (let i = 0; i < 6 && (await u.page.$(".modal-backdrop")); i++) {
    const acts = await u.all("dialog-action");
    const safe = acts.find((a) => /^(Understood|Later|Not now|Not yet|Close|Cancel|OK|Good|Pause)$/.test(a.label));
    if (safe) await u.tap("dialog-action", { where: { label: safe.label } });
    else await u.page.keyboard.press("Escape");
    await u.wait(150);
  }
}
/** One of the book's ready-made Travelers, from the picker. Returns its id. */
async function pregen(u, which = null) {
  await u.go("create");
  await u.tap("pregen-open");
  await u.waitFor("pregen-pick", null, 1500);
  const open = (await u.all("pregen-pick")).filter((p) => !p.disabled && (!which || p.pregen === which));
  await u.tap("pregen-pick", { where: { pregen: open[0].pregen, gender: open[0].gender } });
  await u.wait(400);
  await closeAll(u);
  await u.go("home");
  await u.waitFor("traveler", null, 1500);
  const all = await u.all("traveler");
  return all[all.length - 1].id;
}
async function sheetVitals(u, id) {
  await u.go(`sheet/${id}`);
  await u.waitFor("sheet-vitals", null, 1500);
  return u.read("sheet-vitals");
}
/** The dice screen on one attribute, nothing else in the pool. */
async function diceOn(u, attr = "wits") {
  await u.go("dice");
  await u.waitFor("attr-pick", null, 1500);
  if (!(await u.has("attr-pick", { attr, picked: "1" }))) await u.tap("attr-pick", { where: { attr } });
  await u.wait(120);
  for (const t of await u.all("talent-chip")) if (t.checked) await u.check("talent-chip", false, { where: { talent: t.talent } });
  return u.read("dice-pool");
}
async function rollOnce(u) {
  if (await u.has("roll-new")) { await u.tap("roll-new"); await u.wait(80); }
  const pool = await u.read("dice-pool");
  await u.tap("roll-go");
  await u.waitFor("roll-result", null, 1500);
  return { pool, result: await u.read("roll-result") };
}
async function hope(u) { return R.num((await u.read("vitals"))?.hope); }
/** Damage from the sheet's own Take damage, no armor. */
async function damage(u, id, amount) {
  await u.go(`sheet/${id}`);
  await u.tap("take-damage");
  await u.waitFor("damage-amount", null, 1000);
  await u.type("damage-amount", String(amount));
  if (await u.has("damage-armor")) await u.choose("damage-armor", "0");
  await u.tap("dialog-action", { where: { label: "Apply" } });
  await u.wait(300);
  await closeAll(u);   // "Killed outright" and the like: the sheet is read after them
}
/** Press Roll for death once, with the dice set; returns the dialog title that follows. */
async function deathRoll(u, dice) {
  await u.dice(d6s(...dice));
  if (!(await u.has("dialog-action", { label: "Roll" }))) {
    await u.page.getByRole("button", { name: /^Roll for death$/ }).first().click();
    await u.waitFor("dialog-action", { label: "Roll" }, 1500);
  }
  await u.tap("dialog-action", { where: { label: "Roll" } });
  await u.wait(300);
  return u.page.evaluate(() => document.querySelector("#modalRoot .modal:last-of-type .modal-title")?.textContent?.trim() || "");
}


// ------------------------------------------------------------------ creation, one step at a time
async function toAttributes(u) {
  await u.go("create"); await u.wait(250);
  await u.page.getByRole("button", { name: /^Deal me one$/ }).click();
  await u.page.locator(".actionbar .btn-primary:not([disabled])").last().click();
  await u.wait(250);
}
const nextOpen = async (u) => (await u.page.locator(".actionbar .btn-primary:not([disabled])").count()) > 0;
const barText = (u) => u.page.evaluate(() => [...document.querySelectorAll(".actionbar")].map((x) => x.innerText.replace(/\s+/g, " ")).join(" "));
/** Roll the four creation dice as given, assign them in order (Str, Agi, Wits, Emp), go to Talents. */
async function rolledTo(u, dice) {
  await toAttributes(u);
  await u.dice(d6s(...dice));
  await u.page.getByRole("button", { name: /^Roll four dice$/ }).click(); await u.wait(200);
  for (const [i, a] of ["Strength", "Agility", "Wits", "Empathy"].entries()) { await u.page.getByLabel(a, { exact: true }).selectOption(String(dice[i])); await u.wait(100); }
  await u.page.locator(".actionbar .btn-primary:not([disabled])").last().click(); await u.wait(250);
  return barText(u);
}
const talentsAsked = (bar) => { const m = bar.match(/CHOOSE (\d+|A) TALENT/i); return m ? (/a/i.test(m[1]) ? 1 : Number(m[1])) : null; };

// ------------------------------------------------------------------ creation through the wizard
const pickOf = (list, r) => list[Math.floor(r() * list.length)];
async function wizardTraveler(u, r = Math.random) {
  await u.go("create");
  await u.wait(300);
  const bar = () => u.page.evaluate(() => [...document.querySelectorAll(".actionbar")].map((x) => x.innerText.replace(/\s+/g, " ")).join(" "));
  const title = () => u.page.evaluate(() => document.querySelector("#hdrTitle")?.textContent || "");
  const out = { method: r() < 0.5 ? "roll" : "buy", rolled: null };
  for (let step = 0; step < 9; step++) {
    const t = await title();
    if (/archetype/i.test(t)) {
      await u.page.getByRole("button", { name: /^Deal me one$/ }).click();
      await u.wait(200);
    } else if (/attribute/i.test(t)) {
      if (out.method === "roll") {
        await u.page.getByRole("button", { name: /^Roll four dice$/ }).click();
        await u.wait(250);
        out.rolled = await u.page.evaluate(() => [...document.querySelectorAll(".rolled-card .die")].map((d) => parseInt(d.getAttribute("aria-label"), 10)));
        for (const a of ["Strength", "Agility", "Wits", "Empathy"]) {
          const sel = u.page.getByLabel(a, { exact: true });
          const opts = await sel.evaluate((s) => [...s.options].map((o) => o.value).filter(Boolean));
          await sel.selectOption(pickOf(opts, r));
          await u.wait(120);
        }
      } else {
        await u.page.getByRole("button", { name: /^Share out 16 points$/ }).click();
        await u.wait(150);
        // Spend the 16 at random within 2–6: start at 2 each (8), raise one at a time.
        for (let k = 0; k < 8; k++) {
          const raise = (await u.page.locator("#screen button[aria-label^='Raise']:not([disabled])").all());
          if (!raise.length) break;
          await pickOf(raise, r).click();
          await u.wait(60);
        }
      }
    } else if (/talent/i.test(t)) {
      for (let k = 0; k < 3 && /CHOOSE/i.test(await bar()); k++) {
        const sel = u.page.getByLabel("All talents");
        const opts = await sel.evaluate((s) => [...s.options].filter((o) => o.value && !o.disabled).map((o) => o.value));
        await sel.selectOption(pickOf(opts, r));
        await u.wait(150);
      }
    } else if (/who|identity/i.test(t)) {
      for (const b of await u.page.locator("#screen button[aria-label^='Roll']").all()) { await b.click(); await u.wait(100); }
    }
    const next = u.page.locator(".actionbar .btn-primary:not([disabled])");
    if (!(await next.count())) { out.stuck = `${t}: ${await bar()}`; break; }
    const label = (await next.last().innerText()).trim();
    await next.last().click();
    await u.wait(350);
    if (/create/i.test(label)) break;
  }
  await closeAll(u);
  await u.go("home");
  await u.waitFor("traveler", null, 1500);
  const all = await u.all("traveler");
  out.count = all.length;
  out.archetypes = all.map((x) => x.archetype);
  const id = all[all.length - 1]?.id;
  out.v = id ? await sheetVitals(u, id) : null;
  return out;
}

// ------------------------------------------------------------------ the block
module.exports = {
  setDice: SET_DICE,

  // Every check starts with one ready-made Traveler (no checks need two).
  async setup(u) { await pregen(u); },

  dice: [
    { id: "d6-fair", rule: "dice-faces", rolls: 200,
      async prepare(u) { await diceOn(u, "wits"); },
      async roll(u) { return rollOnce(u); },
      value: (x) => [...faces(x.result.base), ...faces(x.result.gear)],
      expect: { faces: 6 } },
    { id: "success-rate", rule: "roll-success", from: "d6-fair",
      expect: {
        p: (x) => 1 - (5 / 6) ** (faces(x.result.base).length + faces(x.result.gear).length),
        hit: (x) => R.num(x.result.successes) > 0
      } },
    // Creation: four dice, 1s re-rolled until every die shows 2+ — so 2 to 6, evenly.
    { id: "creation-dice", rule: "attributes-roll", rolls: 120,
      async prepare(u) {
        await u.go("create");
        await u.page.getByRole("button", { name: /^Deal me one$/ }).click();
        await u.page.locator(".actionbar .btn-primary:not([disabled])").last().click();
        await u.wait(250);
      },
      async roll(u) {
        const again = u.page.getByRole("button", { name: /^Re-roll$/ });
        if (await again.count()) { await again.click(); await u.wait(80); }
        await u.page.getByRole("button", { name: /^Roll four dice$/ }).click();
        await u.wait(80);
        return u.page.evaluate(() => [...document.querySelectorAll(".rolled-card .die")].map((d) => parseInt(d.getAttribute("aria-label"), 10)));
      },
      value: (dice) => dice,
      expect: { dist: { 2: 0.2, 3: 0.2, 4: 0.2, 5: 0.2, 6: 0.2 } } }
  ],

  cases: [
    // Rolling (p.53): a 6 on any die is a success, one is enough; more 6s, more success.
    { id: "all-sixes", kind: "edge", rule: "roll-success", cite: T(2660),
      async setup(u) { await diceOn(u, "wits"); },
      async run(u) {
        const pool = await u.read("dice-pool");
        await u.dice(d6s(...Array(R.num(pool.base) + R.num(pool.gear)).fill(6)));
        return rollOnce(u);
      },
      expect: (x) => { const n = R.num(x.pool.base) + R.num(x.pool.gear); return R.num(x.result.successes) === n ? [] : [`${n} dice all showing 6 should be ${n} successes; the app says ${x.result.successes}`]; } },
    { id: "no-six", kind: "edge", rule: "roll-success", cite: T(2660),
      async setup(u) { await diceOn(u, "wits"); },
      async run(u) {
        const pool = await u.read("dice-pool");
        await u.dice(d6s(...Array(R.num(pool.base) + R.num(pool.gear)).fill(5)));
        return rollOnce(u);
      },
      expect: (x) => (R.num(x.result.successes) === 0 ? [] : [`Dice showing only 5s should be no success; the app says ${x.result.successes}`]) },
    { id: "one-six", kind: "edge", rule: "roll-success", cite: T(2660),
      async setup(u) { await diceOn(u, "wits"); },
      async run(u) {
        const pool = await u.read("dice-pool");
        const n = R.num(pool.base) + R.num(pool.gear);
        await u.dice(d6s(6, ...Array(n - 1).fill(2)));
        return rollOnce(u);
      },
      expect: (x) => (R.num(x.result.successes) === 1 ? [] : [`One 6 among 2s is one success; the app says ${x.result.successes}`]) },
    // Pushing (p.53): every die not showing 1 or 6 is re-rolled; each base 1 afterwards costs a Hope.
    { id: "push-keeps-ones-and-sixes", kind: "example", rule: "push", cite: T(2676),
      async setup(u) { await diceOn(u, "wits"); },
      async run(u) {
        const pool = await u.read("dice-pool");
        const n = R.num(pool.base);
        if (n < 3 || R.num(pool.gear)) throw new Error(`needs 3+ base dice and no gear, pool is ${pool.base}+${pool.gear}`);
        const first = [6, 1, ...Array(n - 2).fill(3)];
        await u.dice(d6s(...first));
        const a = await rollOnce(u);
        const h0 = await hope(u);
        await u.dice(d6s(...Array(n - 2).fill(4)));
        await u.tap("roll-push");
        await u.wait(300);
        return { first, after: await u.read("roll-result"), h0, h1: await hope(u), before: a.result };
      },
      expect: (x) => {
        const got = faces(x.after.base);
        const want = [6, 1, ...Array(got.length - 2).fill(4)];
        const p = [];
        if (got.join(" ") !== want.join(" ")) p.push(`${x.first.join(" ")} pushed with 4s should read ${want.join(" ")}; the app shows ${got.join(" ")}`);
        if (R.num(x.after.successes) !== 1) p.push(`One 6 after the push is one success; the app says ${x.after.successes}`);
        if (x.h0 != null && x.h1 !== Math.max(0, x.h0 - 1)) p.push(`One base 1 after a push costs one Hope: ${x.h0} → ${x.h1}`);
        return p;
      } },
    { id: "push-new-ones-cost-hope", kind: "example", rule: "push-hope-cost", cite: T(2676),
      async setup(u) { await diceOn(u, "wits"); },
      async run(u) {
        const pool = await u.read("dice-pool");
        const n = R.num(pool.base);
        if (n < 3 || R.num(pool.gear)) throw new Error(`needs 3+ base dice and no gear, pool is ${pool.base}+${pool.gear}`);
        await u.dice(d6s(...Array(n).fill(3)));
        await rollOnce(u);
        const h0 = await hope(u);
        await u.dice(d6s(1, 1, ...Array(n - 2).fill(6)));
        await u.tap("roll-push");
        await u.wait(300);
        return { n, after: await u.read("roll-result"), h0, h1: await hope(u) };
      },
      expect: (x) => {
        const p = [];
        if (R.num(x.after.successes) !== x.n - 2) p.push(`${x.n - 2} sixes after the push; the app says ${x.after.successes} successes`);
        if (R.num(x.after.hopelost) !== 2) p.push(`Two base 1s after a push cost two Hope; the app says ${x.after.hopelost}`);
        if (x.h0 != null && x.h1 !== Math.max(0, x.h0 - 2)) p.push(`Hope ${x.h0} → ${x.h1} after two 1s; expected ${Math.max(0, x.h0 - 2)}`);
        return p;
      } },
    { id: "push-only-once", kind: "edge", rule: "push-once", cite: T(2676),
      async setup(u) { await diceOn(u, "wits"); },
      async run(u) {
        const pool = await u.read("dice-pool");
        await u.dice(d6s(...Array(R.num(pool.base) + R.num(pool.gear)).fill(3)));
        await rollOnce(u);
        await u.dice(d6s(...Array(R.num(pool.base) + R.num(pool.gear)).fill(4)));
        await u.tap("roll-push");
        await u.wait(300);
        return { again: await u.has("roll-push"), pushed: (await u.read("roll-result"))?.pushed };
      },
      expect: (x) => [x.again ? "A pushed roll still offers Push" : null, x.pushed !== "1" ? "The pushed roll is not marked pushed" : null] },
    { id: "all-ones-no-push-cost", kind: "edge", rule: "push-hope-cost", cite: T(2676),
      async setup(u) { await diceOn(u, "wits"); },
      async run(u) {
        const pool = await u.read("dice-pool");
        await u.dice(d6s(...Array(R.num(pool.base) + R.num(pool.gear)).fill(1)));
        const h0 = await hope(u);
        const r = await rollOnce(u);
        return { r: r.result, h0, h1: await hope(u) };
      },
      // Hope is lost only for 1s after a push — an unpushed roll of 1s costs nothing.
      expect: (x) => (x.h0 === x.h1 ? [] : [`An unpushed roll of 1s cost Hope: ${x.h0} → ${x.h1}`]) },
    // Damage (p.82): Health drops one for one and stops at 0; at 0 you are Incapacitated.
    { id: "damage-to-zero", kind: "edge", rule: "damage-health", cite: T(5410),
      async run(u) {
        await u.go("home"); const t = (await u.all("traveler"))[0];
        const v0 = await sheetVitals(u, t.id);
        await damage(u, t.id, R.num(v0.health) + 1);
        const v1 = await sheetVitals(u, t.id);
        return { v0, v1, notes: (await u.all("status-note")).map((n) => n.kind) };
      },
      expect: (x) => {
        const p = [];
        if (R.num(x.v1.health) !== 0) p.push(`${x.v0.health} Health − ${R.num(x.v0.health) + 1} should stop at 0; the sheet shows ${x.v1.health}`);
        if (x.v1.dead === "1") p.push(`Damage of Health + 1 is below twice max Health (${2 * R.num(x.v0.healthmax)}) and must not kill outright`);
        if (!x.notes.includes("deathRoll")) p.push("At 0 Health the sheet does not say Incapacitated");
        return p;
      } },
    { id: "instant-kill", kind: "edge", rule: "instant-kill", cite: T(5431),
      async run(u) {
        await u.go("home"); const t = (await u.all("traveler"))[0];
        const v0 = await sheetVitals(u, t.id);
        await damage(u, t.id, 2 * R.num(v0.healthmax));
        return { v0, v1: await sheetVitals(u, t.id) };
      },
      expect: (x) => (x.v1.dead === "1" ? [] : [`${2 * R.num(x.v0.healthmax)} damage in one hit is twice max Health ${x.v0.healthmax}: dead at once, the sheet says alive`]) },
    { id: "just-below-instant-kill", kind: "edge", rule: "instant-kill", cite: T(5431),
      async run(u) {
        await u.go("home"); const t = (await u.all("traveler"))[0];
        const v0 = await sheetVitals(u, t.id);
        await damage(u, t.id, 2 * R.num(v0.healthmax) - 1);
        return { v0, v1: await sheetVitals(u, t.id) };
      },
      expect: (x) => (x.v1.dead !== "1" ? [] : [`${2 * R.num(x.v0.healthmax) - 1} damage is one short of twice max Health ${x.v0.healthmax}; the sheet says dead`]) },
    // Death rolls (p.82): four dice each turn; three 6s in total stabilize, three failed rolls kill.
    // Creation (p.52): sixteen points, 2–6 each; a total of 15 or less earns a second talent.
    { id: "point-buy-sixteen", kind: "edge", rule: "attributes-point-buy", cite: T(2583),
      async run(u) {
        await toAttributes(u);
        await u.page.getByRole("button", { name: /^Share out 16 points$/ }).click(); await u.wait(150);
        const raise = async (a) => { await u.page.getByRole("button", { name: `Raise ${a}` }).click(); await u.wait(60); };
        for (const a of ["Strength", "Agility", "Wits", "Empathy", "Strength", "Agility", "Wits"]) await raise(a);
        const at15 = await nextOpen(u);
        await raise("Empathy");
        const at16 = await nextOpen(u);
        await raise("Strength");
        const at17 = await nextOpen(u);
        return { at15, at16, at17 };
      },
      expect: (x) => [x.at15 ? "Point-buy lets you go on with 15 points spent; the book says 16" : null,
        x.at16 ? null : "Point-buy will not go on with exactly 16 points spent",
        x.at17 ? "Point-buy lets you go on with 17 points spent; the book says 16" : null] },
    { id: "total-fifteen-two-talents", kind: "edge", rule: "attributes-bonus-talent", cite: T(2579),
      async run(u) { return rolledTo(u, [3, 4, 4, 4]); },
      expect: (bar) => (talentsAsked(bar) === 2 ? [] : [`Attributes totalling 15 earn a second talent; the wizard asks for ${talentsAsked(bar)} ("${bar}")`]) },
    { id: "total-sixteen-one-talent", kind: "edge", rule: "attributes-bonus-talent", cite: T(2579),
      async run(u) { return rolledTo(u, [4, 4, 4, 4]); },
      expect: (bar) => (talentsAsked(bar) === 1 ? [] : [`Attributes totalling 16 earn one talent; the wizard asks for ${talentsAsked(bar)} ("${bar}")`]) },
    { id: "death-roll-four-dice", kind: "edge", rule: "incapacitated-death-rolls", cite: T(5420),
      async run(u) {
        await u.go("home"); const t = (await u.all("traveler"))[0];
        const v0 = await sheetVitals(u, t.id);
        await damage(u, t.id, R.num(v0.health));
        await u.go(`sheet/${t.id}`);
        await deathRoll(u, [2, 3, 4, 5, 2, 3]);
        await closeAll(u);
        await u.go("log"); await u.wait(300);
        return u.page.evaluate(() => { const row = [...document.querySelectorAll("#screen li.tl")].find((li) => /death roll/i.test(li.textContent)); return row ? row.querySelectorAll(".die, .die-num").length : -1; });
      },
      expect: (n) => (n === 4 ? [] : [`A death roll is four dice; the log shows ${n}`]) },
    { id: "death-three-sixes-at-once", kind: "example", rule: "incapacitated-death-rolls", cite: T(5420),
      async run(u) {
        await u.go("home"); const t = (await u.all("traveler"))[0];
        const v0 = await sheetVitals(u, t.id);
        await damage(u, t.id, R.num(v0.health));
        await u.go(`sheet/${t.id}`);
        return { title: await deathRoll(u, [6, 6, 6, 2]) };
      },
      expect: (x) => (/stabilized|will live/i.test(x.title) ? [] : [`A death roll of 6 6 6 2 is three successes: stabilized. The app shows "${x.title}"`]) },
    { id: "death-sixes-add-up", kind: "example", rule: "incapacitated-death-rolls", cite: T(5426),
      async run(u) {
        await u.go("home"); const t = (await u.all("traveler"))[0];
        const v0 = await sheetVitals(u, t.id);
        await damage(u, t.id, R.num(v0.health));
        await u.go(`sheet/${t.id}`);
        const a = await deathRoll(u, [6, 2, 3, 4]);
        const b = await deathRoll(u, [6, 3, 4, 5]);
        const c = await deathRoll(u, [6, 2, 2, 2]);
        return { a, b, c };
      },
      expect: (x) => [/stabilized|dead/i.test(x.a + x.b) ? `One 6, then another: two in total, not yet stable — the app shows "${x.a}" / "${x.b}"` : null,
        /stabilized|will live/i.test(x.c) ? null : `A third 6 over three rolls is three in total: stabilized. The app shows "${x.c}"`] },
    { id: "death-three-failures", kind: "edge", rule: "incapacitated-death-rolls", cite: T(5426),
      async run(u) {
        await u.go("home"); const t = (await u.all("traveler"))[0];
        const v0 = await sheetVitals(u, t.id);
        await damage(u, t.id, R.num(v0.health));
        await u.go(`sheet/${t.id}`);
        const titles = [];
        for (let i = 0; i < 3; i++) titles.push(await deathRoll(u, [2, 3, 4, 5]));
        await closeAll(u);
        return { titles, v: await sheetVitals(u, t.id) };
      },
      expect: (x) => [/dead/i.test(x.titles[0] + x.titles[1]) ? "Dead before the third failed death roll" : null,
        x.v.dead === "1" ? null : `Three death rolls without a 6 kill; the sheet says alive (${x.titles.join(" / ")})`] },
    // Health and Hope (p.55): (Str + Agi) / 2 and (Wits + Emp) / 2, rounded up — every ready-made Traveler.
    { id: "pregen-maxima", kind: "example", rule: "health-formula", cite: T(2795),
      async run(u) {
        await u.go("home");
        const out = [];
        for (const t of await u.all("traveler")) out.push(await sheetVitals(u, t.id));
        return out;
      },
      expect: (list) => list.flatMap((v) => { const f = R.formulas(v); return [...f.health, ...f.hope].map((x) => x.message); }) }
  ],

  random: [
    // Creation (p.52, p.56): made through the wizard with random choices, rolled or point-bought.
    { id: "random-travelers", rule: "attributes-range", rules: ["attributes-range", "attributes-roll", "attributes-point-buy", "attributes-bonus-talent", "talents-starting", "health-formula", "hope-formula", "archetype-one-per-group"],
      count: 40,
      async make(u) {
        // Ten archetypes, one each per group: a full group starts another Journey.
        await u.go("home");
        if ((await u.all("traveler")).length >= 10) {
          await u.go("settings/new-journey");
          await u.waitFor("dialog-action", null, 1500);
          const ok = (await u.all("dialog-action")).find((a) => a.primary);
          await u.tap("dialog-action", { where: { label: ok.label } });
          await u.wait(400);
        }
        return wizardTraveler(u);
      },
      check(x) {
        if (x.stuck) return [`The wizard would not go on: ${x.stuck}`];
        if (!x.v) return ["No Traveler was made"];
        const v = x.v, a = [v.str, v.agi, v.wit, v.emp].map(Number), total = a.reduce((s, n) => s + n, 0);
        const p = [];
        if (a.some((n) => !(n >= 2 && n <= 6))) p.push(`Attributes ${a.join("/")} — each must be 2 to 6`);
        if (x.method === "roll" && x.rolled && x.rolled.some((d) => d < 2 || d > 6)) p.push(`Rolled creation dice ${x.rolled.join(" ")} — 1s are re-rolled`);
        if (x.method === "roll" && x.rolled && x.rolled.slice().sort().join() !== a.slice().sort().join()) p.push(`Assigned ${a.join("/")} from rolled ${x.rolled.join(" ")}`);
        if (x.method === "buy" && total !== 16) p.push(`Point-buy totals ${total}, the book says 16`);
        const talents = String(v.talents || "").split(/\s+/).filter(Boolean).length;
        const want = total <= 15 ? 2 : 1;
        if (talents !== want) p.push(`Attribute total ${total} gives ${want} starting talent(s); the Traveler has ${talents}`);
        const f = R.formulas(v);
        p.push(...f.health.map((m) => m.message), ...f.hope.map((m) => m.message));
        const arch = x.archetypes.filter(Boolean);
        if (new Set(arch).size !== arch.length) p.push(`Two Travelers of one archetype in the group: ${arch.join(", ")}`);
        return p;
      } }
  ],

  // Planted number changes: each must be noticed by a case or a random check.
  data: [
    { file: "data.js", pattern: "export const ATTRIBUTE_MIN = (\\d+);" },
    { file: "data.js", pattern: "export const ATTRIBUTE_MAX = (\\d+);" },
    { file: "data.js", pattern: "export const POINT_BUY_TOTAL = (\\d+);" },
    // BONUS_TALENT_THRESHOLD is not planted: only a sentence on the Attributes step reads it
    // (derived.js decides with its own 15), so changing it changes words, not the rule.
    { file: "data.js", pattern: "  rollDice: (\\d+)," },
    { file: "data.js", pattern: "  successesToStabilize: (\\d+)," },
    { file: "data.js", pattern: "  failuresToDie: (\\d+)," },
    { file: "data.js", pattern: "  instantKillMultiplier: (\\d+)," },
    { file: "data.js", pattern: "  rerollExcludes: \\[1, (\\d+)\\]," }
  ]
};
