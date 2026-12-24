/* Electric State flows — how a bot does each thing, through data-bot tags (taps and reads only;
   navigation is by the app's own #/ links). Every rules check goes through ctx.verify. */
const R = require("./referee");

const wait = (ctx, ms = 150) => ctx.page.waitForTimeout(ms);
const route = (ctx) => ctx.page.evaluate(() => location.hash.slice(2).split("/")[0] || "home");
async function go(ctx, hash) {
  await ctx.page.evaluate((h) => { if (location.hash !== h) location.hash = h; }, hash);
  await wait(ctx, 260);
}
const story = (ctx, text) => { (ctx.mem.story = ctx.mem.story || []).push({ kind: "play", text }); };

/** Close every open dialog: Escape where it may be dismissed, otherwise its first safe button. */
async function dismiss(ctx, max = 6) {
  for (let i = 0; i < max; i++) {
    if (!(await ctx.page.$(".modal-backdrop"))) return i;
    await ctx.page.keyboard.press("Escape");
    await wait(ctx, 90);
    if (await ctx.page.$(".modal-backdrop")) {
      const acts = await ctx.screen.all("dialog-action");
      const safe = acts.find((a) => /^(Understood|Close|Later|Not yet|Cancel|Good|Done)$/.test(a.label)) || acts.find((a) => a.primary);
      if (safe) await ctx.screen.tap("dialog-action", { where: { label: safe.label } });
      await wait(ctx, 90);
    }
  }
  return max;
}
/** Answer whatever dialog is up the way a player would: its lit button. */
async function confirm(ctx, max = 8) {
  for (let i = 0; i < max; i++) {
    const acts = await ctx.screen.all("dialog-action");
    if (!acts.length) return;
    const lit = acts.find((a) => a.primary) || acts[0];
    await ctx.screen.tap("dialog-action", { where: { label: lit.label } });
    await wait(ctx, 140);
  }
}

// ------------------------------------------------------------------ reading the table
async function travelers(ctx) {
  await go(ctx, "#/home");
  await ctx.screen.waitFor("traveler", null, 800);
  return (await ctx.screen.all("traveler")).filter((t) => t.dead !== "1");
}
async function sheet(ctx, id) {
  await go(ctx, `#/sheet/${id}`);
  await ctx.screen.waitFor("sheet-vitals", null, 1200);
  return ctx.screen.read("sheet-vitals");
}
async function tensionRows(ctx) {
  await go(ctx, "#/tension");
  await ctx.screen.waitFor("tension", null, 800);
  return (await ctx.screen.all("tension")).map((r) => ({ from: r.from, to: r.to, value: R.num(r.value) }));
}

// ------------------------------------------------------------------ setup
async function addPregen(ctx, bot) {
  await go(ctx, "#/create");
  if (!(await ctx.need(bot, "pregen-open", null, "Making a Traveler:"))) return null;
  await ctx.screen.waitFor("pregen-pick", null, 1200);
  const open = (await ctx.screen.all("pregen-pick")).filter((p) => !p.disabled);
  if (!open.length) { await ctx.find("stall", "No ready-made Traveler left to pick", "", bot); await dismiss(ctx); return null; }
  const pick = ctx.rng.pick ? ctx.rng.pick(open) : open[Math.floor(ctx.rng.next() * open.length)];
  await ctx.screen.tap("pregen-pick", { where: { pregen: pick.pregen, gender: pick.gender } });
  await wait(ctx, 300);
  const all = await travelers(ctx);
  const known = new Set(ctx.mem.charIds || []);
  const mine = all.find((t) => !known.has(t.id));
  if (!mine) { await ctx.find("stall", "A ready-made Traveler was picked but never joined the group", pick.pregen, bot); return null; }
  ctx.mem.charIds = [...known, mine.id];
  bot.mem.charId = mine.id;
  story(ctx, `${mine.name} (${mine.archetype}) joins the road.`);
  return mine;
}

/** Build a Traveler in the creation wizard by pressing only what it lights (every field rolls). */
async function addWizard(ctx, bot) {
  await go(ctx, "#/create");
  for (let i = 0; i < 60 && (await route(ctx)) === "create"; i++) {
    if (await ctx.page.$(".modal-backdrop")) { await confirm(ctx, 1); continue; }
    if (!(await ctx.screen.has("lit"))) { await ctx.find("stall", "The creation wizard lit nothing to press", "", bot); return null; }
    await ctx.screen.tap("lit"); await wait(ctx, 160);
  }
  if ((await route(ctx)) === "create") { await ctx.find("stall", "The creation wizard never finished", "", bot); return null; }
  const all = await travelers(ctx);
  const known = new Set(ctx.mem.charIds || []);
  const mine = all.find((t) => !known.has(t.id));
  if (!mine) { await ctx.find("stall", "The wizard finished but no new Traveler joined", "", bot); return null; }
  ctx.mem.charIds = [...known, mine.id];
  bot.mem.charId = mine.id;
  bot.mem.madeBy = "wizard";
  story(ctx, `${mine.name} (${mine.archetype}) is made from scratch and joins the road.`);
  await sheet(ctx, mine.id);   // the sheet's max Health / Hope are checked on arrival
  return mine;
}

async function startingTension(ctx, bot) {
  await go(ctx, "#/tension");
  if (!(await ctx.screen.has("tension-roll"))) return;
  await ctx.need(bot, "tension-roll", null, "Starting Tension:");
  await wait(ctx, 200);
  const rows = await tensionRows(ctx);
  await ctx.verify(bot, "tension-starting", R.startingTension(rows, [...new Set(rows.map((r) => r.from))]));
}

// ------------------------------------------------------------------ dice
/** Roll in the open dice screen / tray for whoever it shows, checking pool, dice and push. */
async function rollHere(ctx, bot, { push = 0.4, talents = 0.5, gear = 0.3 } = {}) {
  if (!(await ctx.screen.waitFor("dice-pool", null, 1500))) return ctx.find("stall", "The dice did not come out", "", bot);
  // Talents: tap some of the ones on offer.
  for (const t of await ctx.screen.all("talent-chip")) if (ctx.rng.chance(talents) && !t.checked) await ctx.screen.check("talent-chip", true, { where: { talent: t.talent } });
  // Gear: open the fold and pick an item with a bonus, sometimes.
  let gearBefore = null, gearValue = null;
  if (ctx.rng.chance(gear) && (await ctx.screen.has("dice-more"))) {
    await ctx.screen.tap("dice-more"); await wait(ctx, 80);
    const sel = await ctx.screen.read("gear-item");
    const opts = (sel?.options || []).filter((o) => o.value !== "" && R.num(o.bonus) > 0);
    if (opts.length) {
      const o = opts[Math.floor(ctx.rng.next() * opts.length)];
      await ctx.screen.choose("gear-item", o.value); await wait(ctx, 120);
      gearBefore = R.num(o.bonus); gearValue = o.value;
    }
  }
  const p = await ctx.screen.read("dice-pool");
  const attr = await ctx.screen.read("attr-pick", { picked: "1" });
  const chips = (await ctx.screen.all("talent-chip")).filter((t) => t.checked);
  const clean = R.num(p.extras) === 0 && R.num(p.modifiers) === 0;
  if (clean && attr) {
    const f = R.pool(p, { attrValue: R.num(attr.value), talentDice: chips.reduce((s, t) => s + R.num(t.dice), 0), gearBonus: gearBefore ?? 0 });
    await ctx.verify(bot, "pool-size", f.filter((x) => /base/.test(x.message)));
    await ctx.verify(bot, "gear-dice", f.filter((x) => /gear/.test(x.message)));
  }
  const hope0 = R.num((await ctx.screen.read("vitals"))?.hope);
  if (!(await ctx.need(bot, "roll-go", null, "Rolling:"))) return;
  await ctx.screen.waitFor("roll-result", null, 1500);
  const r = await ctx.screen.read("roll-result");
  if (!r) return ctx.find("stall", "Pressed Roll but no result appeared", "", bot);
  const c = R.roll(r, p);
  await ctx.verify(bot, "dice-faces", c.faces);
  await ctx.verify(bot, "roll-success", c.success);
  await ctx.verify(bot, "pool-size", c.count);
  story(ctx, `${(await ctx.screen.read("vitals"))?.name || "Someone"} rolls ${attr?.attr || ""}: ${r.base}${r.gear ? ` | gear ${r.gear}` : ""} — ${r.successes} success(es).`);
  if (!(await ctx.screen.has("roll-push")) || !ctx.rng.chance(R.num(r.successes) ? push / 3 : push)) return r;
  if (!(await ctx.need(bot, "roll-push", null, "Pushing:"))) return r;
  await wait(ctx, 200);
  const after = await ctx.screen.read("roll-result");
  const hope1 = R.num((await ctx.screen.read("vitals"))?.hope);
  let gearAfter = null;
  if (gearValue != null) {
    if (!(await ctx.screen.has("gear-item")) && (await ctx.screen.has("dice-more"))) { await ctx.screen.tap("dice-more"); await wait(ctx, 80); }
    const sel = await ctx.screen.read("gear-item");
    const o = (sel?.options || []).find((x) => x.value === gearValue);
    gearAfter = o ? R.num(o.bonus) : null;
  }
  const v = R.push(r, after, { hopeBefore: hope0, hopeAfter: hope1, gearBefore, gearAfter });
  await ctx.verify(bot, "push", v.keep);
  await ctx.verify(bot, "push-once", [...v.once, ...((await ctx.screen.has("roll-push")) ? [{ type: "rules", message: "A pushed roll still offers a push" }] : [])]);
  await ctx.verify(bot, "push-hope-cost", v.hope);
  if (gearValue != null) await ctx.verify(bot, "push-gear-wear", v.gear);
  const c2 = R.roll(after, p);
  await ctx.verify(bot, "roll-success", c2.success);
  story(ctx, `…pushes: ${after.base}${after.gear ? ` | gear ${after.gear}` : ""}${R.num(after.hopelost) ? ` (−${after.hopelost} Hope)` : ""}.`);
  return after;
}

/** A Traveler taps an attribute on the sheet and rolls it in the tray. */
async function rollFor(ctx, bot, id, attr, opts) {
  const v = await sheet(ctx, id);
  if (!v || v.dead === "1" || R.num(v.health) === 0 || R.num(v.hope) === 0) return;   // no attribute rolls when down or broken
  if (!(await ctx.need(bot, "sheet-attr", { where: { attr } }, "Rolling from the sheet:"))) return;
  await rollHere(ctx, bot, opts);
  await dismiss(ctx);
}

// ------------------------------------------------------------------ harm, rest, talk
async function takeDamage(ctx, bot, id, { lethal = false } = {}) {
  const v0 = await sheet(ctx, id);
  if (!v0 || v0.dead === "1" || R.num(v0.health) === 0) return;
  const cap = lethal ? R.num(v0.health) : R.num(v0.health) - 1;
  if (cap < 1) return;
  const amount = 1 + Math.floor(ctx.rng.next() * Math.min(3, cap));
  if (!(await ctx.need(bot, "take-damage", null, "Taking damage:"))) return;
  await ctx.screen.waitFor("damage-amount", null, 800);
  await ctx.screen.type("damage-amount", amount);
  await ctx.screen.choose("damage-armor", "0");
  if (!(await ctx.need(bot, "dialog-action", { where: { label: "Apply" } }, "Applying damage:"))) return;
  await wait(ctx, 200);
  await dismiss(ctx);
  const v1 = await sheet(ctx, id);
  await ctx.verify(bot, "damage-health", R.damage(v0, v1, amount));
  story(ctx, `${v0.name} takes ${amount} damage (${v0.health} → ${v1.health}).`);
}

async function rest(ctx, bot) {
  const ids = (await travelers(ctx)).map((t) => t.id);
  const before = {};
  for (const id of ids) before[id] = await sheet(ctx, id);
  await go(ctx, "#/time");
  for (const [key, on] of [["resting", true], ["slept", true], ["fed", true], ["travelled", false]]) await ctx.screen.check("time-option", on, { where: { key } });
  if (!(await ctx.need(bot, "time-shift", null, "A Shift of rest:"))) return;
  await wait(ctx, 250);
  await dismiss(ctx);
  for (const id of ids) {
    const after = await sheet(ctx, id);
    if (before[id] && after) await ctx.verify(bot, "recovery", R.rest(before[id], after));
  }
  story(ctx, "The group rests a Shift.");
}

async function talk(ctx, bot) {
  const rows = await tensionRows(ctx);
  const t = (a, b) => rows.find((r) => r.from === a && r.to === b)?.value ?? 0;
  const pairs = rows.filter((r) => r.value > 0);
  if (!pairs.length) return;
  const { from: a, to: b } = pairs[Math.floor(ctx.rng.next() * pairs.length)];
  const a0 = await sheet(ctx, a), b0 = await sheet(ctx, b);
  if (!a0 || !b0 || a0.dead === "1" || b0.dead === "1") return;
  await go(ctx, "#/time");
  if (!(await ctx.screen.has("talk-go"))) return;
  await ctx.screen.choose("talk-first", a); await ctx.screen.choose("talk-second", b);
  await ctx.need(bot, "talk-go", null, "Talking it through:");
  await wait(ctx, 200);
  const toasts = await ctx.screen.toasts().catch(() => []);
  await dismiss(ctx);
  const rows1 = await tensionRows(ctx);
  const t1 = (x, y) => rows1.find((r) => r.from === x && r.to === y)?.value ?? 0;
  const a1 = await sheet(ctx, a), b1 = await sheet(ctx, b);
  const refused = toasts.some((x) => /block|withdrawn|Neither/.test(x.text || ""));
  if (refused) {
    // The app refused: only right when the book blocks it (hunger or sleeplessness on either side).
    const why = [a0, b0].some((x) => x.hungry === "1" || x.sleepless === "1");
    await ctx.verify(bot, "tension-reducing", why ? [] : [{ type: "rules", message: `Talking it out was refused for ${a0.name} and ${b0.name} with Tension ${t(a, b)}/${t(b, a)}` }]);
    return;
  }
  await ctx.verify(bot, "tension-reducing", R.talk(a0, b0, a1, b1, { ab: t(a, b), ba: t(b, a) }, { ab: t1(a, b), ba: t1(b, a) }));
  story(ctx, `${a0.name} and ${b0.name} talk it through.`);
}

/** Neuronics: Bliss creeps up until it catches Hope; then the header must say so. */
async function blissStep(ctx, bot, id) {
  let v = await sheet(ctx, id);
  if (!v || v.tracksbliss !== "1") return;
  for (let i = 0; i < 8 && R.num(v.bliss) < R.num(v.hope); i++) {
    if (!(await ctx.screen.has("vital-step", { track: "Bliss", dir: "up" }))) break;
    await ctx.screen.tap("vital-step", { where: { track: "Bliss", dir: "up" } });
    await wait(ctx, 100);
    v = await ctx.screen.read("sheet-vitals");
  }
  // The tray borrows the header for this Traveler: its warning is checked on the way.
  if (await ctx.screen.has("sheet-attr", { attr: "wits" })) {
    await ctx.screen.tap("sheet-attr", { where: { attr: "wits" } });
    await ctx.screen.waitFor("vitals", null, 800);
    await wait(ctx, 120);
  }
  story(ctx, `${v.name}'s Bliss reaches ${v.bliss} against Hope ${v.hope}.`);
}

// ------------------------------------------------------------------ the session
/** Press the lit button until the screen hands back to Play (a fight, the Journey, the debrief…). */
async function litWalk(ctx, bot, budget = 30) {
  for (let i = 0; i < budget; i++) {
    if (await ctx.page.$(".modal-backdrop")) { await confirm(ctx, 1); continue; }
    if (await ctx.screen.has("roll-go")) {
      if (!(await ctx.screen.has("roll-result"))) { await rollHere(ctx, bot, { push: 0.2, gear: 0 }); continue; }
      // The dice have landed: a hit is applied (the lit Apply damage), otherwise the tray is done.
      // "Roll again" is lit too, but pressing it forever is a bot loop, not play.
      if (await ctx.screen.has("roll-apply", { lit: "1" })) { await ctx.screen.tap("roll-apply", { where: { lit: "1" } }); await wait(ctx, 200); await confirm(ctx, 4); continue; }
      if (await ctx.screen.has("tray-done")) { await ctx.screen.tap("tray-done"); await wait(ctx, 200); continue; }
    }
    const r = await route(ctx);
    if (r === "session" && i > 0) return true;
    if (!(await ctx.screen.has("lit"))) {
      if (r === "session") return true;
      await go(ctx, "#/session"); return true;
    }
    const lit = (await ctx.screen.all("lit")).pop();
    ctx.log(bot, `presses "${(lit?.text || "").slice(0, 40)}" on ${r}`);
    await ctx.screen.tap("lit"); await wait(ctx, 220);
    if (/^Attack/.test(lit?.text || "")) await ctx.screen.waitFor("roll-go", null, 1000);   // the tray opens a beat later
  }
  await go(ctx, "#/session");
  return false;
}

/** One beat in Play: pick from the choices on the glass (the lit one, or by style). */
async function beat(ctx, bot) {
  await go(ctx, "#/session");
  if (!(await ctx.screen.waitFor("beat-choice", null, 1500))) {
    if (await ctx.screen.has("lit")) return litWalk(ctx, bot);
    return ctx.find("stall", "Play offered no choice", "", bot);
  }
  const choices = await ctx.screen.all("beat-choice");
  const lit = choices.find((c) => c.lit === "1") || choices[0];
  // The Journey is over (or the table died out): Play offers a new Journey or a new Traveler.
  // The session script takes new Travelers and sets out again rather than walking the wizard.
  if (lit && /^#\/(settings\/new-journey|create)/.test(lit.act)) { ctx.mem.restart = true; if (/new-journey/.test(lit.act)) { await ctx.screen.tap("beat-choice", { where: { beat: lit.beat, act: lit.act } }); await wait(ctx, 400); await confirm(ctx, 4); await wait(ctx, 300); } return; }
  const style = ctx.style(bot);
  const pick = style === "chaos" && ctx.rng.chance(0.4) ? choices[Math.floor(ctx.rng.next() * choices.length)] : lit;
  ctx.log(bot, `chooses "${pick.text}"`);
  // A fight that is still on after many beats is a dead end, whoever is to blame.
  ctx.mem.fightBeats = pick.act === "#/combat" ? (ctx.mem.fightBeats || 0) + 1 : 0;
  if (ctx.mem.fightBeats === 12) await ctx.find("stall", "A fight has run through 12 beats without ending", "", bot);
  await ctx.screen.tap("beat-choice", { where: { beat: pick.beat, act: pick.act } });
  await wait(ctx, 260);
  if (await ctx.screen.has("roll-go")) { await rollHere(ctx, bot, { push: style === "cautious" ? 0.1 : 0.4 }); await dismiss(ctx); return; }
  if ((await route(ctx)) !== "session") await litWalk(ctx, bot);
  await dismiss(ctx);
}

/**
 * Setting out: walk Play's setup ladder (a second Traveler or carry on alone, the Journey,
 * Tension) until Play offers the story itself. Solo carries on with one Traveler.
 */
const STORY_BEATS = new Set(["idle", "opening", "road", "encounter", "arrived", "scene", "pressure", "crisis", "wrap", "journey-end"]);
async function setOut(ctx, bot) {
  for (let k = 0; k < 10; k++) {
    await go(ctx, "#/session");
    await ctx.screen.waitFor("beat-choice", null, 1200);
    const choices = await ctx.screen.all("beat-choice");
    if (choices.some((c) => STORY_BEATS.has(c.beat))) return true;
    const alone = choices.find((c) => /Carry on with one/.test(c.text));
    if (alone) { await ctx.screen.tap("beat-choice", { where: { beat: alone.beat, act: alone.act } }); await wait(ctx, 250); }
    else if (choices.length) {
      const lit = choices.find((c) => c.lit === "1") || choices[0];
      await ctx.screen.tap("beat-choice", { where: { beat: lit.beat, act: lit.act } }); await wait(ctx, 250);
    }
    await litWalk(ctx, bot, 20);
  }
  await ctx.find("stall", "Play never got past setting out", "", bot);
  return false;
}

/** The GM bot: keeps a Stop in play and turns the Countdown now and then. */
async function gmTurn(ctx, bot) {
  await go(ctx, "#/gm");
  if (await ctx.screen.has("lit")) { await ctx.screen.tap("lit"); await wait(ctx, 250); await dismiss(ctx); }
  story(ctx, "The GM moves the world on.");
}

async function debrief(ctx, bot) {
  await go(ctx, "#/time/debrief");
  await wait(ctx, 300);
  await confirm(ctx, 20);
  await go(ctx, "#/session");
}

module.exports = { wait, go, route, dismiss, confirm, travelers, sheet, tensionRows, addPregen, addWizard, startingTension,
  rollHere, rollFor, takeDamage, rest, talk, blissStep, litWalk, setOut, beat, gmTurn, debrief, story };
