/* Electric State referee — every expected value is worked out from the rulebook
   (docs/source/core-rulebook-transcript.md, cited by line) and the numbers on screen, never from
   the app's code. Each function returns findings: [{ type?, message, detail? }]. */
const T = "docs/source/core-rulebook-transcript.md";
const num = (v) => (v === undefined || v === null || v === "" ? null : Number(v));
const dice = (s) => String(s || "").split(/\s+/).filter(Boolean).map(Number);
const sixes = (a) => a.filter((d) => d === 6).length;
const ones = (a) => a.filter((d) => d === 1).length;
const half = (n) => Math.ceil(n / 2);
const has = (list, id) => String(list || "").split(/\s+/).includes(id);
const bad = (message, detail = "") => [{ type: "rules", message, detail }];

// The rules this referee checks, with where the book says so.
const CITE = {
  "roll-success": `${T}:2660`, "pool-size": `${T}:2660`, "gear-dice": `${T}:2686`, "dice-faces": `${T}:2660`,
  push: `${T}:2676`, "push-once": `${T}:2676`, "push-hope-cost": `${T}:2676`, "push-gear-wear": `${T}:2676`,
  "health-formula": `${T}:2795`, "hope-formula": `${T}:2806`, "bliss-lose-condition": `${T}:2812`,
  "tension-range": `${T}:3672`, "tension-starting": `${T}:3680`, "tension-reducing": `${T}:3747`,
  "damage-health": `${T}:5410`, "incapacitated-death-rolls": `${T}:5414`, recovery: `${T}:5651`,
  breakdown: `${T}:5766`, "vitals-bounds": `${T}:2795`
};

/** Base dice = the attribute + talent dice (no other modifier in play); gear dice = the item's bonus. */
function pool(p, { attrValue, talentDice, gearBonus }) {
  const wantBase = Math.max(1, attrValue + talentDice);
  const out = [];
  if (num(p.base) !== wantBase) out.push(...bad(`Pool shows ${p.base} base dice; attribute ${attrValue} + talent dice ${talentDice} = ${wantBase}`));
  if (num(p.gear) !== gearBonus) out.push(...bad(`Pool shows ${p.gear} gear dice; the gear's bonus is ${gearBonus}`));
  return out;
}

/** The dice on the table match the pool, show 1–6, and a success is each 6. */
function roll(r, p) {
  const b = dice(r.base), g = dice(r.gear), all = [...b, ...g];
  const out = { faces: [], success: [], count: [] };
  if (all.some((d) => !(d >= 1 && d <= 6) || !Number.isInteger(d))) out.faces.push(...bad(`A d6 showed ${all.join(" ")}`));
  if (p && (b.length !== num(p.base) || g.length !== num(p.gear)))
    out.count.push(...bad(`Rolled ${b.length} base + ${g.length} gear dice for a pool of ${p.base} + ${p.gear}`));
  if (num(r.successes) !== sixes(all)) out.success.push(...bad(`Dice ${all.join(" ")} hold ${sixes(all)} sixes; the app says ${r.successes} successes`));
  return out;
}

/** A push re-rolls every die not showing 1 or 6; 1s on base dice cost Hope, on gear dice wear the gear. */
function push(before, after, { hopeBefore, hopeAfter, gearBefore, gearAfter }) {
  const b0 = dice(before.base), g0 = dice(before.gear), b1 = dice(after.base), g1 = dice(after.gear);
  const out = { keep: [], once: [], hope: [], gear: [] };
  const kept = (x, y, kind) => x.forEach((d, i) => {
    if ((d === 1 || d === 6) && y[i] !== d) out.keep.push(...bad(`A pushed ${kind} die showing ${d} changed to ${y[i]} — 1s and 6s stay`, `${x.join(" ")} → ${y.join(" ")}`));
  });
  if (b1.length !== b0.length || g1.length !== g0.length) out.keep.push(...bad(`The push changed the number of dice: ${b0.length}+${g0.length} → ${b1.length}+${g1.length}`));
  kept(b0, b1, "base"); kept(g0, g1, "gear");
  if (after.pushed !== "1") out.once.push(...bad("The roll was pushed but is not marked pushed"));
  const lost = ones(b1);
  if (num(after.hopelost) !== lost) out.hope.push(...bad(`The pushed base dice show ${lost} ones; the app says ${after.hopelost} Hope lost`));
  if (hopeBefore != null && hopeAfter != null && hopeAfter !== Math.max(0, hopeBefore - lost))
    out.hope.push(...bad(`Hope went ${hopeBefore} → ${hopeAfter} after a push with ${lost} base ones; expected ${Math.max(0, hopeBefore - lost)}`));
  const worn = ones(g1);
  if (num(after.geardamage) !== worn) out.gear.push(...bad(`The pushed gear dice show ${worn} ones; the app says gear −${after.geardamage}`));
  if (gearBefore != null && gearAfter != null && gearAfter !== Math.max(0, gearBefore - worn))
    out.gear.push(...bad(`Gear bonus went ${gearBefore} → ${gearAfter} after ${worn} gear ones; expected ${Math.max(0, gearBefore - worn)}`));
  return out;
}

/** Health = (Str + Agi) / 2 up, +2 Tough; Hope = (Wits + Emp) / 2 up, +2 Dreamer. */
function formulas(v) {
  const out = { health: [], hope: [] };
  if (v.drone !== "1") {
    const h = half(num(v.str) + num(v.agi)) + (has(v.talents, "tough") ? 2 : 0);
    if (num(v.healthmax) !== h) out.health.push(...bad(`${v.name}: max Health ${v.healthmax}, the formula gives ${h}`, `Str ${v.str} Agi ${v.agi}`));
  }
  const p = half(num(v.wit) + num(v.emp)) + (has(v.talents, "dreamer") ? 2 : 0);
  if (num(v.hopemax) !== p) out.hope.push(...bad(`${v.name}: max Hope ${v.hopemax}, the formula gives ${p}`, `Wits ${v.wit} Emp ${v.emp}`));
  return out;
}

/** Bliss ≥ current Hope means lost in the Electric State (for anyone who tracks Bliss). */
const isLost = (v) => v.tracksbliss === "1" && num(v.bliss) >= num(v.hope);

function bounds(v) {
  const out = [];
  if (!(num(v.health) >= 0 && num(v.health) <= num(v.healthmax))) out.push({ type: "invariant", message: `${v.name}: Health ${v.health}/${v.healthmax} is out of range` });
  if (!(num(v.hope) >= 0 && num(v.hope) <= num(v.hopemax))) out.push({ type: "invariant", message: `${v.name}: Hope ${v.hope}/${v.hopemax} is out of range` });
  if (v.tracksbliss === "1" && num(v.bliss) < num(v.perm)) out.push({ type: "invariant", message: `${v.name}: Bliss ${v.bliss} is below Permanent Bliss ${v.perm}` });
  return out;
}

/** Damage lowers Health one for one, never below 0 (no armor chosen). */
function damage(before, after, amount) {
  const want = Math.max(0, num(before.health) - amount);
  return num(after.health) === want ? [] : bad(`${before.name}: Health ${before.health} − ${amount} damage should be ${want}; the sheet shows ${after.health}`);
}

/**
 * A Shift of rest heals 1 Health; not a drone's Hull, not while sick, starving or cold.
 * Someone at 0 rallies alone to 1 after a Stretch unless recovery is blocked, and a Shift
 * holds Stretches (:5449).
 */
function rest(before, after) {
  const h0 = num(before.health), max = num(before.healthmax);
  const noRecovery = has(before.conditions, "disease") || before.sick === "1" || before.hungry === "1" || before.cold === "1";
  if (h0 === 0 && before.drone !== "1" && before.dead !== "1" && !noRecovery)
    return num(after.health) === 1 ? [] : bad(`${before.name}: at 0 Health a Shift should rally ${before.name} alone to 1; the sheet shows ${after.health}`);
  const blocked = before.drone === "1" || h0 === 0 || has(before.conditions, "disease") || before.sick === "1" || before.hungry === "1" || before.cold === "1";
  const want = blocked ? h0 : Math.min(max, h0 + 1);
  return num(after.health) === want ? [] : bad(`${before.name}: a rested Shift took Health ${h0} → ${after.health}; the rules give ${want}`,
    blocked ? "no natural healing applies" : "1 Health per Shift of rest");
}

/** Talking Tension down: both lower it by 1, each regains a Hope (not while starving or sleepless). */
function talk(a0, b0, a1, b1, t0, t1) {
  const out = [];
  for (const [x0, x1, k] of [[a0, a1, "ab"], [b0, b1, "ba"]]) {
    const want = Math.max(0, t0[k] - 1);
    if (t1[k] !== want) out.push(...bad(`${x0.name}'s Tension went ${t0[k]} → ${t1[k]}; talking it out gives ${want}`));
    const noHope = x0.hungry === "1" || x0.sleepless === "1" || x0.nohopetension === "1";
    const h = num(x0.hope), max = num(x0.hopemax);
    const wantHope = noHope ? h : Math.min(max, h + 1);
    if (num(x1.hope) !== wantHope) out.push(...bad(`${x0.name}'s Hope went ${h} → ${x1.hope}; expected ${wantHope}`, noHope ? "Hope recovery blocked" : "+1 Hope each"));
  }
  return out;
}

/** Starting Tension: 1 toward one or two others, 0 toward the rest. */
function startingTension(rows, ids) {
  const out = [];
  for (const from of ids) {
    const mine = rows.filter((r) => r.from === from).map((r) => num(r.value));
    const lit = mine.filter((v) => v === 1).length;
    const maxLit = Math.min(2, mine.length);
    if (mine.some((v) => v !== 0 && v !== 1) || lit < 1 || lit > maxLit)
      out.push(...bad(`Starting Tension from one Traveler reads ${mine.join(", ")}; the rule is 1 toward one or two others, 0 toward the rest`));
  }
  return out;
}

module.exports = { CITE, num, dice, isLost, pool, roll, push, formulas, bounds, damage, rest, talk, startingTension };
