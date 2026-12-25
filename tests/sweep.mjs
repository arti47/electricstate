// The 2026-12-10 first-user sweep, pinned (docs/sweep-2026-12-10.md). Each test does what a
// person does — finds a control by what it says, taps it — and checks what that person sees.
// `node tests/sweep.mjs --only S1,S3` runs a subset (the red-proof uses it).
import { chromium } from "playwright-core";
import { serve, CHROMIUM, GAME_HELPERS, SEEDS, seedPage, SETTINGS_ALL_ON } from "./fixtures.js";

const only = (process.argv.find((a) => a.startsWith("--only=")) || process.argv[process.argv.indexOf("--only") + 1] || "")
  .replace("--only=", "").split(",").filter((x) => /^S\d+$/.test(x));
const { base, close } = await serve();
const browser = await chromium.launch({ executablePath: CHROMIUM });
const results = [];

async function t(id, title, opts, fn) {
  if (only.length && !only.includes(id)) return;
  const { seed = "mid", route = "home", w = 390, h = 844, scheme = "dark", settings = SETTINGS_ALL_ON } = opts;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, isMobile: w < 900, hasTouch: w < 900 });
  await ctx.addInitScript(GAME_HELPERS);
  await ctx.addInitScript(() => sessionStorage.setItem("es.splashed", "1"));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  if (seed === "cold") { await page.goto(`${base}/index.html#/home`); await page.waitForTimeout(500); }
  else await seedPage(page, base, typeof seed === "string" ? SEEDS[seed] : seed, route, settings);
  await page.waitForTimeout(300);
  const W = (ms = 400) => page.waitForTimeout(ms);
  /** Tap what a person can read: a button, link, checkbox or field named by the pattern. */
  const tap = async (name, { nth = 0, within = null } = {}) => {
    const root = (await page.locator(".modal-backdrop").count()) ? page.locator(".modal-backdrop").last() : within ? page.locator(within) : page;
    for (const role of ["button", "link", "checkbox", "combobox", "radio", "tab"]) {
      const l = root.getByRole(role, { name }).filter({ visible: true });
      if (await l.count()) { await l.nth(nth).click(); await W(); return; }
    }
    throw new Error(`nothing a person could tap is called ${name}`);
  };
  const go = async (hash) => { await page.evaluate((x) => { location.hash = x; }, hash); await W(600); };
  /** The labels of the lit (primary) buttons a person can see, in a part of the page. */
  const lit = (where = "body") => page.evaluate((sel) => [...document.querySelectorAll(`${sel} .btn-primary`)]
    .filter((e) => e.getClientRects().length && !e.disabled && !e.closest("[hidden]")).map((e) => e.innerText.replace(/\s+/g, " ").trim()), where);
  const visibleText = (sel = "body") => page.evaluate((s) => document.querySelector(s)?.innerText.replace(/\s+/g, " ") || "", sel);
  const named = (role, name) => page.getByRole(role, { name }).filter({ visible: true }).count();
  try { await fn({ page, tap, go, lit, visibleText, named, W }); if (errors.filter((e) => e !== "planted fault").length) throw new Error("page error: " + errors[0]); results.push(["ok", id, title]); }
  catch (e) { results.push(["FAIL", id, title, e.message.split("\n")[0]]); }
  await ctx.close();
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };

// ---------------------------------------------------------------- S1
await t("S1", "after a roll in the tray, Done is the lit way back — and it works twice", { route: "sheet/a1" }, async ({ page, tap, lit, named }) => {
  for (let round = 1; round <= 2; round++) {
    await tap(/^Roll Strength/);
    await tap(/^Roll$/);
    const l = await lit("#tray");
    expect(l.length === 1 && /^done$/i.test(l[0]), `round ${round}: lit in the tray after a result was [${l}]`);
    expect(!(await named("button", /^Roll again$/)), `round ${round}: a second roll button is still offered beside New roll`);
    await tap(/^Done$/, { within: "#tray .result-card, #tray" });
    expect(await page.locator("#tray").isHidden(), `round ${round}: Done did not close the tray`);
  }
});

// ---------------------------------------------------------------- S16
await t("S16", "the tray's Done is called Done, so 'tap Done' finds it", { route: "sheet/a1" }, async ({ page, tap }) => {
  await tap(/^Roll Strength/);
  const name = await page.locator("#tray .tray-close").evaluate((e) => e.getAttribute("aria-label") || e.innerText.trim());
  expect(/^done$/i.test(name), `the tray's close button is announced as "${name}" but reads "Done"`);
  await tap(/^Done$/);
  expect(await page.locator("#tray").isHidden(), "tapping the button named Done did not close the tray");
});

// ---------------------------------------------------------------- S2
await t("S2", "a half-made Traveler survives a reload, and a finished one leaves no draft behind", { seed: "fresh", route: "create" }, async ({ page, tap, visibleText, W }) => {
  await tap(/^Deal me one$/);
  const chosen = (await visibleText("#screen")).match(/([A-Z ]+) ✓ Chosen/)?.[1]?.trim();
  await tap(/^Next$/);
  await tap(/^Roll four dice$/);
  const dice = await page.locator("#screen .die").count();
  await page.reload(); await W(900);
  expect(/attributes/i.test(await visibleText("#hdrTitle")), `after a reload the wizard is on "${await visibleText("#hdrTitle")}", not Attributes`);
  expect((await page.locator("#screen .die").count()) === dice, "the rolled scores are gone after a reload");
  await tap(/^Back$/);
  expect((await visibleText("#screen")).includes(`${chosen} ✓ Chosen`), `the chosen archetype (${chosen}) was forgotten`);
  // finishing the quick way clears it: the next new Traveler starts on a blank first step
  await tap(/ready-made/);
  await tap(/^Play /);
  await page.evaluate(() => { location.hash = "#/create"; }); await W(700);
  expect(/archetype/i.test(await visibleText("#hdrTitle")) && !(await visibleText("#screen")).includes("✓ Chosen"), "a finished Traveler's draft came back for the next one");
});

await t("S2", "…including from a true cold start, before anything has been saved", { seed: "cold" }, async ({ page, tap, visibleText, W }) => {
  await tap(/^On my own/);
  await tap(/^Deal me one$/); await tap(/^Next$/); await tap(/^Roll four dice$/);
  await page.reload(); await W(900);
  expect(/attributes/i.test(await visibleText("#hdrTitle")), `after a cold-start reload the wizard is on "${await visibleText("#hdrTitle")}"`);
});

// ---------------------------------------------------------------- S3
const journeys = (page) => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem("electricState.v1")).campaigns).map((c) => c.name));
await t("S3", "Save with the name left blank still starts a Journey, and says so — twice over", { route: "settings" }, async ({ page, tap, go, visibleText }) => {
  const before = await journeys(page);
  for (let i = 1; i <= 2; i++) {
    await go("#/settings");
    await tap(/^Start another Journey$/);
    await tap(/^Save$/);
    const now = await journeys(page);
    expect(now.length === before.length + i, `blank Save #${i}: ${now.length} Journeys, expected ${before.length + i}`);
    expect(/started/i.test(await visibleText(".toast-host, #toasts, body")), `blank Save #${i}: nothing said it worked`);
  }
  const names = await journeys(page);
  expect(new Set(names).size === names.length, `the new Journeys share a name: ${names}`);
});

// ---------------------------------------------------------------- S4
await t("S4", "a finished Journey's Start another Journey starts one, not a trip to Settings", {
  seed: { ...SEEDS.mid, campaigns: { c1: { ...SEEDS.mid.campaigns.c1, journey: { ...SEEDS.mid.campaigns.c1.journey, ended: true } } } }, route: "session"
}, async ({ page, tap, visibleText }) => {
  await tap(/^Start another Journey$/);
  expect(/new journey/i.test(await visibleText(".modal-backdrop")), `the button led to ${await page.evaluate(() => location.hash)} without asking for the new Journey`);
  await tap(/^Save$/);
  expect((await journeys(page)).length === 2, "no second Journey was started");
  expect(await page.evaluate(() => location.hash) === "#/home", "the new Journey did not open on its first screen");
});

// ---------------------------------------------------------------- S5, S6
await t("S5", "a cold start asks one question; adverts never repeat it, never reach a player, never share a label", { seed: "cold" }, async ({ page, tap, go, visibleText, named }) => {
  const text = await visibleText("#screen");
  expect(!/Playing on your own\?|Running this for other people\?/.test(text), "the cold start still advertises the modes the tiles are asking about");
  const order = await page.evaluate(() => [...document.querySelectorAll("#screen a, #screen button")].filter((e) => e.getClientRects().length).map((e) => e.innerText.replace(/\s+/g, " ").trim()));
  const firstTile = order.findIndex((x) => /^On my own/.test(x));
  const guide = order.findIndex((x) => /first-session guide|Start here/i.test(x));
  expect(firstTile >= 0 && guide > firstTile, `the guide (${guide}) comes before the question (${firstTile})`);
  // twice over: a player who has said someone else runs the game is not sold solo or GM mode
  await tap(/someone else is the GM/);
  await tap(/ready-made/); await tap(/^Play /);
  await go("#/home");
  expect(!/Playing on your own\?|Running this for other people\?/.test(await visibleText("#screen")), "a player is still advertised solo and GM mode");
  // and where the adverts do appear, every button says which mode it is about
  await page.evaluate(() => { const k = "electricState.v1.settings"; const s = JSON.parse(localStorage.getItem(k) || "{}"); s.playMode = "solo"; s.solo = false; s.gmScreen = false; localStorage.setItem(k, JSON.stringify(s)); });
  await page.reload(); await page.waitForTimeout(700); await go("#/home");
  const labels = await page.evaluate(() => [...document.querySelectorAll("#screen button, #screen a.btn")].filter((e) => e.getClientRects().length).map((e) => e.innerText.trim()));
  const dupes = labels.filter((l, i) => labels.indexOf(l) !== i);
  expect(!dupes.length, `two controls share a label: ${dupes}`);
  expect(await named("button", /^Switch on solo mode$/) && await named("button", /^Switch on the GM screen$/), "the advert buttons do not name their mode");
});
await t("S6", "the first screen says what a GM and a Traveler are", { seed: "cold" }, async ({ visibleText }) => {
  const text = await visibleText("#screen");
  expect(/game master \(GM\)/i.test(text), "\"GM\" is used before it is explained");
  expect(/Travelers — the people you play/i.test(text), "\"Travelers\" is used before it is explained");
});

// ---------------------------------------------------------------- S7
await t("S7", "the header's back button is named for where it goes", { seed: "cold" }, async ({ page, tap }) => {
  await tap(/just create a Traveler$/);
  await tap(/^Back to the start$/);
  expect(await page.evaluate(() => location.hash) === "#/home", "Back to the start did not go to the start");
  await tap(/just create a Traveler$/);
  await tap(/ready-made/); await tap(/^Play /);
  await page.evaluate(() => { location.hash = "#/settings"; }); await page.waitForTimeout(600);
  await tap(/^Back to Play$/);
  expect(await page.evaluate(() => location.hash) === "#/session", "Back to Play did not go to Play");
});

// ---------------------------------------------------------------- S8
await t("S8", "on Attributes only the roll is lit; the other method says what it is", { seed: "fresh", route: "create" }, async ({ page, tap, lit }) => {
  await tap(/^Deal me one$/); await tap(/^Next$/);
  const litNow = async () => (await lit("#screen")).filter((x) => !/^next$/i.test(x));
  for (let round = 1; round <= 2; round++) {
    let l = await litNow();
    expect(l.length === 1 && /roll four dice/i.test(l[0]), `round ${round}, rolling: lit is [${l}]`);
    await tap(/^Share out 16 points$/);
    l = await litNow();
    expect(!l.length, `round ${round}, sharing out points: the method choice is lit [${l}]`);
    await tap(/^Roll the scores$/);
  }
  expect(await page.getByRole("button", { name: /^Roll the scores$/, pressed: true }).count() === 1, "the chosen method does not say it is chosen");
});

// ---------------------------------------------------------------- S9
await t("S9", "the creation step track names its steps and says where you are", { seed: "fresh", route: "create" }, async ({ page, tap }) => {
  for (const [n, title] of [[1, "Archetype"], [2, "Attributes"]]) {
    const track = page.getByRole("list", { name: new RegExp(`^Step ${n} of 7: ${title}$`) });
    expect(await track.count() === 1, `the step track does not say "Step ${n} of 7: ${title}"`);
    const items = await track.getByRole("listitem").allInnerTexts();
    expect(items.length === 7 && items.every((x) => /^\d\. \S/.test(x.trim())), `the seven steps are not named: ${JSON.stringify(items)}`);
    expect((await track.locator("[aria-current=step]").innerText()).includes(title), "the track does not mark the current step");
    if (n === 1) { await tap(/^Deal me one$/); await tap(/^Next$/); }
  }
});

// ---------------------------------------------------------------- S10
/** Walk a fresh creation to the talents step the way a person would. */
async function toTalents({ page, tap }) {
  await tap(/^Deal me one$/); await tap(/^Next$/); await tap(/^Roll four dice$/);
  for (const attr of ["Strength", "Agility", "Wits", "Empathy"]) {
    const sel = page.getByRole("combobox", { name: attr });
    const opt = await sel.evaluate((e) => [...e.options].find((o) => o.value)?.value);
    await sel.selectOption(opt); await page.waitForTimeout(150);
  }
  await tap(/^Next$/);
}
await t("S10", "the dice beside each talent read as a key, and the screen says so", { seed: "fresh", route: "create" }, async ({ page, tap, visibleText }) => {
  await toTalents({ page, tap });
  const faces = await page.locator("#screen .talent-face .die").evaluateAll((ds) => ds.map((d) => getComputedStyle(d).backgroundColor + getComputedStyle(d).backgroundImage));
  expect(faces.length === 6 && new Set(faces).size === 1, `the six key dice are not drawn alike: ${[...new Set(faces)].length} different looks`);
  expect(/Roll D6 picks one: 1–2 the first, 3–4 the second, 5–6 the third/.test(await visibleText("#screen")), "nothing says what the dice beside the talents mean");
});

// ---------------------------------------------------------------- S11
await t("S11", "suggested talents can be told apart by what they say", { seed: "fresh", route: "create" }, async ({ page, tap }) => {
  // the Doctor's three suggestions are all rule talents — the case that read identically
  await page.getByRole("button", { name: /^DOCTOR/i }).first().click(); await page.waitForTimeout(300);
  await tap(/^Next$/); await tap(/^Roll four dice$/);
  for (const attr of ["Strength", "Agility", "Wits", "Empathy"]) {
    const sel = page.getByRole("combobox", { name: attr });
    await sel.selectOption(await sel.evaluate((e) => [...e.options].find((o) => o.value)?.value)); await page.waitForTimeout(150);
  }
  await tap(/^Next$/);
  const lines = await page.locator("#screen .talent-tile .faint").allInnerTexts();
  expect(lines.length === 3, `expected three suggested talents, saw ${lines.length}`);
  expect(new Set(lines).size === 3, `two suggested talents say the same thing: ${JSON.stringify(lines)}`);
});

// ---------------------------------------------------------------- S12
/** Every visible text field on the screen, with the name a screen reader would say. */
const fieldNames = (page) => page.evaluate(() => [...document.querySelectorAll("#screen input:not([type=checkbox]):not([type=radio]):not([type=hidden]), #screen textarea")]
  .filter((e) => e.getClientRects().length)
  .map((e) => (e.getAttribute("aria-label") || (e.labels && e.labels[0]?.textContent) || "").trim()));
await t("S12", "every text field on creation and the Journey has a name", { seed: "fresh", route: "create" }, async ({ page, tap, go }) => {
  await toTalents({ page, tap });
  await page.locator("#screen .talent-tile").first().click(); await page.waitForTimeout(200);
  const two = page.locator("#screen .talent-tile:not(.is-on)");
  if (/2 talents/i.test(await page.locator(".actionbar").innerText())) { await two.first().click(); await page.waitForTimeout(200); }
  await tap(/^Next$/);
  for (const where of ["Who you are", "the Journey"]) {
    if (where === "the Journey") await go("#/journey");
    const names = await fieldNames(page);
    expect(names.length && names.every(Boolean), `${where}: ${names.filter((n) => !n).length} of ${names.length} text fields have no name`);
  }
});
await t("S12", "…and on a sheet", { route: "sheet/a1" }, async ({ page }) => {
  await page.evaluate(() => document.querySelectorAll("#screen details").forEach((d) => { d.open = true; })); await page.waitForTimeout(300);
  const names = await fieldNames(page);
  expect(names.length && names.every(Boolean), `sheet: ${names.filter((n) => !n).length} of ${names.length} text fields have no name`);
});

// ---------------------------------------------------------------- S14, S15
const downed = { ...SEEDS.mid, campaigns: { c1: { ...SEEDS.mid.campaigns.c1, characters: { ...SEEDS.mid.campaigns.c1.characters,
  a1: { ...SEEDS.mid.campaigns.c1.characters.a1, state: { health: 0, hope: 3, bliss: 0, permanentBliss: 0 } } } } } };
await t("S14", "a downed Traveler's sheet offers each way out once", { seed: downed, route: "sheet/a1" }, async ({ page }) => {
  const labels = await page.evaluate(() => [...document.querySelectorAll("#screen button")].filter((e) => e.getClientRects().length).map((e) => e.innerText.trim()));
  const death = labels.filter((l) => /death/i.test(l)), rally = labels.filter((l) => /rall/i.test(l));
  expect(death.length === 1, `death roll offered ${death.length} times: ${death}`);
  expect(rally.length === 1, `rally offered ${rally.length} times: ${rally}`);
});
/** Contrast of a control's text against its own fill, as a person sees it. */
const contrastOf = (page, name) => page.getByRole("button", { name }).first().evaluate((e) => {
  const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
  const L = (c) => { const v = rgb(c).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const s = getComputedStyle(e); const a = L(s.color), b = L(s.backgroundColor);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
});
await t("S15", "Roll for death is readable: its text clears 4.5:1 on its red", { seed: downed, route: "sheet/a1" }, async ({ page }) => {
  const r = await contrastOf(page, /^Roll for death$/);
  expect(r >= 4.5, `Roll for death text contrast is ${r.toFixed(2)}:1`);
});

// ---------------------------------------------------------------- S17
const rolls = Array.from({ length: 5 }, (_, i) => ({ id: `r${i}`, ts: 1000 + i, kind: "roll", session: 1, byId: "a1", by: "Audit One",
  label: "Strength", dice: [i + 1, 6, 3], outcome: i % 2 ? "Success" : "Failure" }));
const journalSeed = { ...SEEDS.mid, campaigns: { c1: { ...SEEDS.mid.campaigns.c1, sessionNo: 1, journal: rolls } } };
await t("S17", "only the newest unanswered roll asks what it looks like — and answering moves the question on", {
  seed: journalSeed, route: "session", settings: { ...SETTINGS_ALL_ON, playMode: "solo" }
}, async ({ page, W }) => {
  for (let round = 1; round <= 2; round++) {
    const boxes = page.getByRole("textbox", { name: "What does that look like?" });
    expect(await boxes.count() === 1, `round ${round}: ${await boxes.count()} rolls ask what they look like`);
    await boxes.first().fill(`It looks like round ${round}`);
    await page.getByRole("button", { name: /^Write/ }).first().click(); await W(500);
    expect((await page.locator("#screen").innerText()).includes(`It looks like round ${round}`), `round ${round}: the answer is not shown`);
  }
});

// ---------------------------------------------------------------- S18
await t("S18", "from the Reference tab a phone can reach the book, the session guide and the app guide — and back", { route: "session" }, async ({ page, tap }) => {
  await tap(/^Reference$/);
  for (const [name, hash] of [["The book", "#/book"], ["Running a session", "#/play"], ["The app", "#/tutorial"]]) {
    await tap(new RegExp(`^${name}$`));
    expect(await page.evaluate(() => location.hash) === hash, `${name} did not open ${hash}`);
    await tap(/^Rules$/);
    expect(await page.evaluate(() => location.hash) === "#/rules", `no way back to Rules from ${hash}`);
  }
});

// ---------------------------------------------------------------- S19, S20, S27, S29, S30 (wording)
const withJourney = (patch) => ({ ...SEEDS.mid, campaigns: { c1: { ...SEEDS.mid.campaigns.c1, journey: { ...SEEDS.mid.campaigns.c1.journey, ...patch } } } });
await t("S19", "the clock never reads \"Day / Day 1\", and leaves the title whole", { seed: withJourney({ shift: "Day", day: 1 }), route: "session" }, async ({ page, visibleText, go }) => {
  for (const where of ["#/session", "#/time"]) {
    await go(where);
    const text = (await visibleText("body")).toLowerCase();
    expect(!/\bday\s+day 1\b/.test(text), `${where}: the clock reads "Day … Day 1"`);
    expect(/day 1/.test(text), `${where}: the date is missing`);
  }
  // …and the header clock leaves the screen's own title whole
  await go("#/sheet/a1");
  const cut = await page.evaluate(() => { const t = document.querySelector("#hdrTitle"); return t && t.scrollWidth > t.clientWidth + 1 ? t.innerText : ""; });
  expect(!cut, `the header title is cut off beside the clock: "${cut}"`);
});
await t("S20", "Settings names the third way to play in full", { route: "settings" }, async ({ named }) => {
  expect(await named("button", /^Someone else is GM$/), "the third How you play option does not say what it means");
});
await t("S27", "fuel is shown in gallons, not \"g\"", { route: "session" }, async ({ page, tap }) => {
  await tap(/^Open the dice tray$/);   // over Play, the tray brings the vitals with it
  const tile = page.locator(".vital").filter({ hasText: /fuel/i }).filter({ visible: true }).first();
  await tile.waitFor({ timeout: 3000 });
  const text = (await tile.innerText()).replace(/\s+/g, " ");
  expect(/\bgal\b/i.test(text), `the fuel tile reads "${text}" — no unit a person can read`);
});
await t("S29", "a finished Journey does not say whose move it is", { seed: withJourney({ ended: true }), route: "session", settings: { ...SETTINGS_ALL_ON, playMode: "solo" } }, async ({ visibleText }) => {
  expect(!/'s move\./i.test(await visibleText("#screen")), "the finished Journey still names whose move it is");
});
await t("S30", "the tutorial's links say what each does", { seed: "fresh", route: "tutorial" }, async ({ page, named }) => {
  await page.getByText(/^1 · Make a Traveler$/i).first().click(); await page.waitForTimeout(300);
  expect(await named("link", /^Make a Traveler$/) && await named("link", /^See your Travelers$/), "the tutorial still offers New Traveler beside Travelers");
  const labels = await page.evaluate(() => [...document.querySelectorAll("#screen a.btn")].map((a) => a.innerText.trim()));
  expect(!labels.includes("Travelers") && !labels.includes("New Traveler"), `look-alike links remain: ${labels}`);
});

// ---------------------------------------------------------------- S21, S25 (sizes)
/** Every visible control on the page that runs past the right edge, or is under 44px. */
const sizeProblems = (page) => page.evaluate(() => {
  const vw = innerWidth, out = [];
  for (const e of document.querySelectorAll("button, a[href], summary")) {
    const r = e.getBoundingClientRect();
    if (!r.width || !r.height || e.closest("[hidden],.sr-only,.skip-link") || getComputedStyle(e).visibility === "hidden") continue;
    if (r.left < -1) continue;   // the skip link waits off screen until it is focused
    const name = (e.getAttribute("aria-label") || e.innerText || "").replace(/\s+/g, " ").trim().slice(0, 30);
    if (r.right > vw + 1) out.push(`off the right edge: ${name}`);
    if (e.closest("header, .slimdash, .tabbar") && (r.width < 44 || r.height < 44)) out.push(`under 44px: ${name} (${Math.round(r.width)}×${Math.round(r.height)})`);
  }
  return out;
});
for (const [w, h] of [[320, 568], [390, 844]]) {
  await t("S21", `at ${w}px nothing on Play or Time runs off the right edge`, { route: "session", w, h, settings: { ...SETTINGS_ALL_ON, playMode: "solo" } }, async ({ page, go }) => {
    for (const where of ["#/session", "#/time"]) {
      await go(where);
      const off = (await sizeProblems(page)).filter((x) => x.startsWith("off"));
      expect(!off.length, `${where} at ${w}px: ${off.join("; ")}`);
    }
  });
}
await t("S25", "header controls and the dash lamps are at least 44px to tap", { route: "session", settings: { ...SETTINGS_ALL_ON, playMode: "solo" } }, async ({ page, go }) => {
  for (const where of ["#/session", "#/time"]) {
    await go(where);
    const small = (await sizeProblems(page)).filter((x) => x.startsWith("under"));
    expect(!small.length, `${where}: ${small.join("; ")}`);
  }
});

// ---------------------------------------------------------------- S22
await t("S22", "in the light theme every tab label on Play is readable on its bar", { route: "session", scheme: "light", settings: { ...SETTINGS_ALL_ON, theme: "system", playMode: "solo" } }, async ({ page }) => {
  const ratios = await page.evaluate(() => {
    const rgb = (c) => c.match(/[\d.]+/g).slice(0, 3).map(Number);
    const L = (c) => { const v = rgb(c).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
    const bar = getComputedStyle(document.querySelector(".tabbar")).backgroundColor;
    return [...document.querySelectorAll(".tabbar > a")].filter((a) => a.getClientRects().length).map((a) => {
      const f = L(getComputedStyle(a).color), b = L(bar);
      return [a.innerText.trim(), (Math.max(f, b) + 0.05) / (Math.min(f, b) + 0.05)];
    });
  });
  const low = ratios.filter(([, r]) => r < 4.5);
  expect(ratios.length && !low.length, `tab labels below 4.5:1 — ${low.map(([n, r]) => `${n} ${r.toFixed(2)}`).join(", ")}`);
});

// ---------------------------------------------------------------- S23, S24
await t("S23", "the GM screen offers Roll up a Stop once, and says what adding a Traveler is for", { seed: "fresh", route: "gm" }, async ({ page, tap, visibleText }) => {
  for (let round = 1; round <= 2; round++) {
    const rollers = await page.getByRole("button", { name: /^Roll up (a|another) Stop$/ }).filter({ visible: true }).count();
    expect(rollers === 1, `round ${round}: ${rollers} buttons roll up a Stop`);
    if (round === 1) { await tap(/^Roll up a Stop$/); await tap(/^Save$/); await tap(/^Blocker resolved$/).catch(() => {}); }
  }
  expect(/Each player's Traveler lives on that player's own phone/i.test(await visibleText("#screen")), "the party card tells a GM to create Travelers without saying why");
});
await t("S24", "the GM's table buttons say what they do and are 44px tall", { seed: "fresh", route: "gm" }, async ({ page, visibleText }) => {
  expect(/Each button rolls one of the book's tables/.test(await visibleText("#screen")), "nothing says what the table buttons do");
  const small = await page.getByRole("button", { name: /^(Blocker|Need|Quirk|Kicker)$/ }).evaluateAll((bs) => bs.filter((b) => b.getBoundingClientRect().height < 44).map((b) => b.innerText.trim()));
  expect(!small.length, `table buttons under 44px: ${small}`);
});

// ---------------------------------------------------------------- S26
await t("S26", "the result stamp never sits on top of the result's own words", { route: "sheet/a1" }, async ({ page, tap }) => {
  for (let round = 1; round <= 3; round++) {
    await tap(/^Roll Strength/); await tap(/^Roll$/);
    await page.waitForTimeout(500);
    const hit = await page.evaluate(() => {
      const card = document.querySelector("#tray .result-card"); const st = card?.querySelector(".result-stamp");
      if (!st) return "no stamp";
      const a = st.getBoundingClientRect();
      const words = [...card.querySelectorAll(".result-head *, .result-head")].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
      const over = words.filter((e) => { const b = e.getBoundingClientRect(); return !(b.right <= a.left || b.left >= a.right || b.bottom <= a.top || b.top >= a.bottom); });
      return over.map((e) => e.innerText.trim()).join(", ");
    });
    expect(!hit, `round ${round}: the stamp covers "${hit}"`);
    await tap(/^Done$/, { within: "#tray .result-card" });
  }
});

// ---------------------------------------------------------------- S28
await t("S28", "the home scene has nothing drawn like a ⋯ menu button", { seed: "cold" }, async ({ page }) => {
  const dots = await page.evaluate(() => {
    const cs = [...document.querySelectorAll(".screen-band svg circle")].filter((c) => c.getClientRects().length)
      .map((c) => ({ x: +c.getAttribute("cx"), y: +c.getAttribute("cy"), r: +c.getAttribute("r") }));
    // three equal dots in a row, evenly spaced, is what a "more" button looks like
    for (const a of cs) for (const b of cs) for (const c of cs) {
      if (a === b || b === c || a === c) continue;
      if (a.y === b.y && b.y === c.y && a.r === b.r && b.r === c.r && b.x - a.x > 0 && Math.abs((b.x - a.x) - (c.x - b.x)) < 0.5) return true;
    }
    return false;
  });
  expect(!dots, "the scene still draws a row of three dots that reads as a menu button");
});

// ---------------------------------------------------------------- S31
await t("S31", "the sheet's ⋯ says what it holds, and opens it", { route: "sheet/a1" }, async ({ page, tap, visibleText }) => {
  const b = page.getByRole("button", { name: /actions/i }).filter({ visible: true }).first();
  expect(/actions/i.test(await b.innerText()), "the sheet's ⋯ shows no word saying what it is");
  await tap(/actions/i);
  expect(/delete traveler/i.test(await visibleText(".modal-backdrop")), "Actions did not open the Traveler's actions");
});

// ---------------------------------------------------------------- S32 (found by the novice probe during verification)
const sickDown = { ...SEEDS.mid, campaigns: { c1: { ...SEEDS.mid.campaigns.c1, characters: { ...SEEDS.mid.campaigns.c1.characters,
  a1: { ...SEEDS.mid.campaigns.c1.characters.a1, state: { health: 0, hope: 3, bliss: 0, permanentBliss: 0, stabilized: true },
    conditions: [{ id: "iw", name: "Infected wound", kind: "injury", heal: 5, healTotal: 5, effects: [{ rule: "disease" }] }] } } } } };
await t("S32", "a stabilized Traveler who cannot come round alone is sent to be rallied, not to wait", {
  seed: sickDown, route: "session", settings: { ...SETTINGS_ALL_ON, playMode: "solo" }
}, async ({ page, tap, lit, go, W }) => {
  await go("#/session");
  if ((await lit("#screen")).some((l) => /start playing/i.test(l))) await tap(/^Start playing$/);
  const playLit = await lit("#screen");
  expect(!playLit.some((l) => /let time pass/i.test(l)), `Play sends a Traveler who cannot recover alone to wait: [${playLit}]`);
  expect(playLit.some((l) => /see to audit one/i.test(l)), `Play does not point at the downed Traveler: [${playLit}]`);
  await tap(/^See to Audit One$/);
  for (let i = 0; i < 12; i++) {
    const l = await lit("#screen");
    expect(l.some((x) => /someone rallies/i.test(x)) && !l.some((x) => /let time pass/i.test(x)), `the sheet lights [${l}] instead of the rally`);
    await tap(/^Someone rallies/);
    for (let k = 0; k < 4 && await page.locator(".modal-backdrop").count(); k++) {
      const b = page.locator(".modal-backdrop").last().locator(".btn-primary, button").filter({ visible: true }).first();
      await b.click(); await W(400);
    }
    if (await page.evaluate(() => window.__game.read().characters.a1.state.health) > 0) return;
  }
  throw new Error("twelve rallies and the Traveler is still down");
});

// ---------------------------------------------------------------- S33 (reported by the owner from a phone)
await t("S33", "handing the wheel on changes who the opening says is driving, and the journal says so — both ways", {
  route: "session", settings: { ...SETTINGS_ALL_ON, playMode: "solo" }
}, async ({ page, tap, visibleText }) => {
  if (await page.getByRole("button", { name: /^Start playing$/ }).count()) await tap(/^Start playing$/);
  const present = () => visibleText(".jnow");
  const first = (await present()).match(/(Audit (?:One|Two)) is driving/)?.[1];
  expect(first, `the opening names no driver: ${(await present()).slice(0, 120)}`);
  for (const next of first === "Audit One" ? ["Audit Two", "Audit One"] : ["Audit One", "Audit Two"]) {
    await tap(/is at the wheel — tap to hand it on$/);
    const now = await present();
    expect(now.includes(`${next} is driving`), `after handing the wheel to ${next} the present still reads: ${now.slice(0, 120)}`);
    expect((await visibleText("#screen")).includes(`${next} takes the wheel.`), `the journal does not record ${next} taking the wheel`);
    const knob = await page.getByRole("button", { name: /is at the wheel/ }).first().innerText();
    expect(knob.includes("⇄"), `the wheel knob does not show it hands the wheel on: "${knob}"`);
  }
});

// ---------------------------------------------------------------- S34 (reported by the owner from a phone)
await t("S34", "Words shows its two words where you tapped it — every time", {
  route: "session", settings: { ...SETTINGS_ALL_ON, playMode: "solo" }
}, async ({ page, tap }) => {
  if (await page.getByRole("button", { name: /^Start playing$/ }).count()) await tap(/^Start playing$/);
  await tap(/^Stuck for ideas/);
  let last = "";
  for (let round = 1; round <= 2; round++) {
    await page.getByRole("button", { name: /^Words/ }).scrollIntoViewIfNeeded();
    await tap(/^Words/);
    const slip = page.getByRole("status").filter({ hasText: /^Words:/ });
    expect(await slip.count() === 1, `round ${round}: tapping Words showed nothing where it was tapped`);
    expect(await slip.isVisible() && await slip.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), `round ${round}: the words are off screen`);
    const words = await slip.locator(".tag").allInnerTexts();
    expect(words.length === 2, `round ${round}: expected two words, saw ${JSON.stringify(words)}`);
    last = words.join("|");
  }
});

// ---------------------------------------------------------------- S35 (found by the play-bots health soak)
const longBook = (() => {
  const j = [];
  for (let ch = 1; ch <= 20; ch++) {
    j.push({ id: `c${ch}`, kind: "chapter", n: ch, text: `Stop ${ch}`, session: ch });
    for (let i = 0; i < 40; i++) j.push({ id: `b${ch}-${i}`, kind: "beat", text: `Chapter ${ch} line ${i}`, session: ch });
  }
  return { ...SEEDS.mid, campaigns: { c1: { ...SEEDS.mid.campaigns.c1, sessionNo: 21, journal: j } } };
})();
await t("S35", "a twenty-chapter book stays light, and an old chapter opens to its lines", { seed: longBook, route: "book" }, async ({ page, W }) => {
  // lines drawn, not elements: each line is one small item, so the cost is the count
  const drawn = await page.locator("#screen ol.journal > li").count();
  expect(drawn <= 41, `the book draws ${drawn} lines up front for twenty chapters of 40 (only the newest should be drawn)`);
  expect(await page.getByText("Chapter 20 line 39").isVisible(), "the newest chapter is not open");
  for (const n of [3, 7]) {
    expect(!(await page.getByText(`Chapter ${n} line 0`).count()), `chapter ${n} is drawn before anyone opens it`);
    await page.getByText(`Chapter ${n}: Stop ${n}`).click(); await W(300);
    expect(await page.getByText(`Chapter ${n} line 0`).isVisible(), `opening chapter ${n} did not show its lines`);
  }
});

// ---------------------------------------------------------------- S36 (found by the play-bots rules checks)
await t("S36", "sharing out 16 points: a score left at 2 counts, so Next works once 16 are spent", { seed: "fresh", route: "create" }, async ({ page, tap, W }) => {
  await tap(/^Deal me one$/); await tap(/^Next$/);
  await tap(/^Share out 16 points$/);
  // 8 raises from four 2s make 16; Strength is never touched and stays at 2
  for (const [a, n] of [["Agility", 4], ["Wits", 2], ["Empathy", 2]])
    for (let i = 0; i < n; i++) { await page.getByRole("button", { name: `Raise ${a}` }).click(); await W(60); }
  const next = page.locator(".actionbar .btn-primary").last();
  expect(await next.isEnabled(), `16 points spent with Strength left at 2, but Next stays blocked: "${(await page.locator(".actionbar").innerText()).replace(/\s+/g, " ")}"`);
});

// ---------------------------------------------------------------- S37–S40 (found by the play-bots UI pictures)
await t("S37", "at 200% text no screen scrolls sideways, and a screen's lit button stays on screen", { route: "dice" }, async ({ page, W }) => {
  for (const r of ["dice", "hazards", "driving", "create", "session", "time", "solo", "sheet/a1"]) {
    // a stylesheet, as the browser's own text size does — container queries in em missed this way
    await page.evaluate((h) => { if (!document.getElementById("big")) document.head.append(Object.assign(document.createElement("style"), { id: "big", textContent: "html{font-size:200% !important}" })); location.hash = "#/" + h; }, r); await W(500);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(wide <= 0, `#/${r} at 200% text is ${wide}px wider than the screen`);
  }
  await page.evaluate(() => { location.hash = "#/dice"; }); await W(500);
  const bar = await page.locator("#screen .actionbar").boundingBox();
  expect(bar && bar.y + bar.height <= 844, `at 200% text the dice screen's Roll bar is off the bottom (top ${bar?.y})`);
});
await t("S41", "large text set by the browser from the first load: creation still fits", { seed: "cold" }, async ({ page, tap, W }) => {
  await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => document.head.append(Object.assign(document.createElement("style"), { textContent: "html{font-size:200% !important}" }))));
  await page.reload(); await W(900);
  await tap(/^On my own/); await W(500);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(wide <= 0, `at 200% text from the first load, creation is ${wide}px wider than the screen`);
});
await t("S38", "the header clock never runs under the ⓘ", { route: "dice" }, async ({ page, W }) => {
  for (const w of [390, 1280]) {
    await page.setViewportSize({ width: w, height: 844 }); await W(300);
    const [c, i] = await page.evaluate(() => [document.querySelector("#hclock"), document.querySelector(".explain.is-lead > summary")].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; }));
    expect(c[1] <= i[0], `at ${w}px the clock ends at ${Math.round(c[1])}px, under the ⓘ starting at ${Math.round(i[0])}px`);
  }
});
await t("S39", "in the light theme the helmet panel has dark glass behind its words", { route: "neuro", scheme: "light", settings: { ...SETTINGS_ALL_ON, theme: "light" } }, async ({ page }) => {
  const bg = await page.evaluate(() => getComputedStyle(document.querySelector(".neuro-glass"), "::before").backgroundColor);
  const a = Number((bg.match(/rgba?\(([^)]+)\)/)?.[1] || "").split(",")[3] ?? 1);
  const lum = (bg.match(/\d+/g) || [255, 255, 255]).slice(0, 3).reduce((s, n) => s + Number(n), 0) / 3;
  expect(lum < 60 && a >= 0.5, `the helmet panel's words sit on "${bg}" — pale sky shows through`);
});
await t("S40", "a phone on its side keeps most of the screen for the screen", { route: "dice", w: 844, h: 390 }, async ({ page }) => {
  // the bars a person cannot scroll away: the top block, the screen's action bar, the tabs
  const covered = () => page.evaluate(() => [".topbar", "#screen .actionbar", ".tabbar"].map((q) => document.querySelector(q)).filter(Boolean)
    .reduce((s, e) => { const r = e.getBoundingClientRect(); return s + Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)); }, 0));
  await page.evaluate(() => scrollBy(0, 300)); await page.waitForTimeout(300);
  const px = await covered();
  expect(px / 390 <= 0.5, `sideways, after scrolling a little the bars still cover ${Math.round(px / 3.9)}% of the screen`);
});

// ---------------------------------------------------------------- S42–S44 (found by the play-bots UX personas)
await t("S42", "from a Traveler's sheet a phone reaches the Travelers list and New Traveler", { route: "sheet/a1" }, async ({ page, tap, W }) => {
  await tap(/^All Travelers$/); await W(400);
  expect(await page.evaluate(() => location.hash) === "#/home", `All Travelers went to ${await page.evaluate(() => location.hash)}`);
  expect(await page.getByRole("link", { name: /^New Traveler$/ }).isVisible(), "the Travelers list has no New Traveler");
});
await t("S43", "with the dice tray open on a phone the screen behind takes no taps; docked on a desktop it does", { route: "sheet/a1" }, async ({ page, W }) => {
  await page.locator("#trayBtn").click(); await W(400);
  expect(await page.evaluate(() => document.querySelector("#screen").inert), "the sheet behind the open tray is still live");
  await page.locator("#tray [data-bot=tray-done]").click(); await W(300);
  expect(!(await page.evaluate(() => document.querySelector("#screen").inert)), "closing the tray left the sheet inert");
  await page.setViewportSize({ width: 1280, height: 800 }); await W(300);
  await page.locator("#trayBtn").click(); await W(400);
  expect(!(await page.evaluate(() => document.querySelector("#screen").inert)), "the docked tray made the screen beside it inert");
});
await t("S44", "the sheet's steppers and the first-session link are a fingertip wide", { route: "sheet/a1" }, async ({ page, W }) => {
  const small = await page.evaluate(() => [...document.querySelectorAll(".vital-grid .stepper-btn")].map((e) => e.getBoundingClientRect()).filter((r) => r.width < 44 || r.height < 44).length);
  expect(!small, `${small} sheet steppers are under 44px`);
  await page.evaluate(() => { localStorage.clear(); location.hash = "#/home"; location.reload(); }); await W(1200);
  const h = await page.getByRole("link", { name: /first-session guide/ }).boundingBox();
  expect(h && h.height >= 44, `the first-session guide link is ${h?.height}px tall`);
});

await t("S45", "a double-tap on Take damage leaves the damage dialog open; a later tap outside still closes it", { route: "sheet/a1" }, async ({ page, W }) => {
  const b = await page.getByRole("button", { name: /^Take damage$/ }).boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await page.waitForSelector(".modal-backdrop");
  await page.mouse.click(8, 120);   // the second tap of a double-tap, on the backdrop
  await W(300);
  expect(await page.locator(".modal-backdrop").count() === 1, "a double-tap opened the damage dialog and closed it again");
  await W(500); await page.mouse.click(8, 120); await W(400);
  expect(await page.locator(".modal-backdrop").count() === 0, "a tap outside the dialog no longer closes it");
});

// ---------------------------------------------------------------- S46–S51 (the coached game, 2026-12-22)
/** Mid-session, sitting on one beat of Play as a solo player. */
const onBeat = (beat, { j = {}, tension = [1, 2], hope } = {}) => {
  const s = structuredClone(SEEDS.mid), c = s.campaigns.c1;
  c.characters.a1.tension = { a2: tension[0] }; c.characters.a2.tension = { a1: tension[1] };
  if (hope != null) c.characters.a1.state.hope = hope;
  c.sessionLog = [{ id: "e1", ts: 2, kind: "scene", text: "Something happened." }];
  c.journey = { ...c.journey, stops: [], activeStopId: null, ...j, director: { log: [], scenes: 1, stopId: null, now: "Something is said.", at: 1, ...beat } };
  return s;
};
const SOLO = { ...SETTINGS_ALL_ON, playMode: "solo" };
await t("S46", "after a Stop, Play itself offers the talk, then the debrief", { route: "session", settings: SOLO, seed: onBeat({ beat: "wrap" }, { hope: 1 }) }, async ({ tap, lit, visibleText, named }) => {
  let l = await lit("#screen");
  expect(l.length === 1 && /talk it through/i.test(l[0]), `lit after a Stop: [${l}]`);
  await tap(/^Talk it through/); await tap(/^Good$/);
  expect(/talk it through\. .*Tension/.test(await visibleText("#screen")), "the talk is not in the story");
  l = await lit("#screen");
  expect(l.length === 1 && /end the session/i.test(l[0]), `lit after the talk: [${l}]`);
  expect(!(await named("button", /^Talk it through/)), "the talk is offered over and over");
});
await t("S47", "a one-Stop Journey offers the debrief before its ending", { route: "session", settings: SOLO,
  seed: onBeat({ beat: "wrap" }, { tension: [0, 0], j: { length: "oneShot", stops: [{ id: "s1", name: "A", setting: { terrain: "Fields" }, resolved: true, endedAt: 5, countdown: ["a"], countdownProgress: 1 }] } }) }, async ({ lit, visibleText }) => {
  const l = await lit("#screen"), text = await visibleText("#screen");
  expect(l.length === 1 && /end the session/i.test(l[0]), `lit with a debrief still owed: [${l}]`);
  expect(/End the Journey/i.test(text) && !/Nobody feels anything/.test(text), "with all Tension talked out, the ending is hidden behind setup");
});
await t("S48", "a card that raises Tension gives the button that does it", { route: "session", settings: SOLO, seed: onBeat({ beat: "scene", tensionCue: "up" }, { tension: [1, 1] }) }, async ({ page, tap, lit, named }) => {
  const l = await lit("#screen");
  expect(l.length === 1 && /raise the tension/i.test(l[0]), `lit on that card: [${l}]`);
  await tap(/^Raise the Tension/); await tap(/toward/);
  const [a, b] = await page.evaluate(() => ["a1", "a2"].map((id) => Object.values(window.__game.read().characters[id].tension)[0]));
  expect(a + b === 3, `Tension went to ${a} and ${b}, not one step up on one side`);
  expect(!(await named("button", /^Raise the Tension/)), "the card can raise Tension again and again");
});
await t("S49", "a scene before any Stop has a way back to the road", { route: "session", settings: SOLO, seed: onBeat({ beat: "scene" }) }, async ({ tap, visibleText }) => {
  await tap(/^Back on the road/);
  expect(/Stop here|Stop and deal with it/i.test(await visibleText("#screen")), "Back on the road did not get back on the road");
});
await t("S50", "at the crisis talking is lit and every choice says what it does", { route: "session", settings: SOLO, seed: onBeat({ beat: "crisis" }) }, async ({ page, lit }) => {
  const l = await lit("#screen");
  expect(l.length === 1 && /talk it down/i.test(l[0]), `lit at the crisis: [${l}]`);
  const bare = await page.evaluate(() => [...document.querySelectorAll("[data-bot=beat-choice]")].filter((b) => !b.querySelector(".choice-hint")).map((b) => b.innerText));
  expect(!bare.length, `no explanation on: ${bare}`);
});
await t("S51", "the scene asks its question, and the dice ask what the Traveler is doing", { route: "session", settings: SOLO,
  seed: onBeat({ beat: "scene", about: "Floyd Ibarra", card: { suit: "spades", rank: "3", line: "This scene goes against you, a little.", left: 40, tilt: { good: false, much: "a little" } } }) }, async ({ tap, visibleText }) => {
  expect((await visibleText("#screen")).includes("How does Floyd Ibarra make things worse, a little?"), "the scene does not ask what the card means");
  await tap(/^Roll for it/);
  const tray = await visibleText("#tray");
  expect(/What is \w+ doing\?/i.test(tray) && /With people/.test(tray) && /Using the head/.test(tray), "the dice do not say what each attribute is for");
});

// ---------------------------------------------------------------- S52–S54 (the coached game, round 2)
await t("S52", "before the story starts there is no writing box and nobody's move", { route: "session", settings: SOLO, seed: "mid" }, async ({ page, visibleText, named }) => {
  const text = await visibleText("#screen");
  expect(await named("button", /^Start playing/), "Start playing is not on this screen");
  expect(!(await page.locator("#screen textarea").filter({ visible: true }).count()) && !(await named("button", /Write a line|Stuck for ideas/)), "something to write in is offered before anything has happened");
  expect(!/'s move|rolls next/i.test(text), "somebody's turn is announced with nothing to roll");
});
await t("S53", "writing is optional, one box, and your line lands under the scene it belongs to — twice", { route: "session", settings: SOLO, seed: "mid" }, async ({ page, tap, visibleText, named, W }) => {
  await tap(/^Start playing/);
  expect(!(await page.locator("#screen textarea").filter({ visible: true }).count()), "the writing box is open before anyone asked for it");
  expect(!(await named("button", /^(Answer|Write freely)$/)), "the two tabs are back");
  for (const line of ["She hears all of it.", "He knows she hears."]) {
    await tap(/^Write a line \(optional\)$/);
    await page.getByRole("textbox", { name: "Your line" }).fill(line);
    await tap(/^Add to the journal$/); await W(300);
    const card = await visibleText(".jnow");
    expect(card.indexOf("is driving") >= 0 && card.indexOf(line) > card.indexOf("is driving"), `"${line}" is not under the scene: ${card.slice(-160)}`);
    expect(!(await page.locator("#screen textarea").count()), "the box stays open after writing");
  }
});
await t("S54", "a new scene starts at its first line, and earlier pages wait behind Read back", { route: "session", settings: SOLO, seed: "mid" }, async ({ page, tap, visibleText, W }) => {
  await tap(/^Start playing/);
  const opening = (await visibleText(".jnow .beat-now")).slice(0, 40);
  await tap(/^Drive on/); await W(400);
  expect(!(await visibleText("#screen")).includes(opening), "the last scene is still laid out above this one");
  const [head, bar, first, lastBtn] = await page.evaluate(() => [document.querySelector(".jnow .beat-heading").getBoundingClientRect().top, document.querySelector(".topbar").getBoundingClientRect().bottom,
    document.querySelector(".jnow .beat-heading").innerText, document.querySelector(".dash-choices .btn-primary").getBoundingClientRect().bottom]);
  expect(head >= bar, `the scene "${first}" starts under the top bar`);
  expect(lastBtn <= 730, "the lit button is off screen");
  await page.locator("summary", { hasText: "Read back" }).click(); await W(300);
  expect((await visibleText("#screen")).includes(opening), "Read back does not hold the last scene");
});

// ---------------------------------------------------------------- S55 (asked for by the owner)
await t("S55", "a problem report holds the player's words, the screen they came from, the story, the taps and a save that loads", { route: "session", settings: SOLO, seed: "mid" }, async ({ page, tap, visibleText, W }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await tap(/^Settings$/); await tap(/^Record my taps$/); await tap(/^Back to Play$/);
  await tap(/^Start playing/);
  await tap(/^Write a line \(optional\)$/);
  await page.getByRole("textbox", { name: "Your line" }).fill("She hears all of it.");
  await tap(/^Add to the journal$/); await W(300);
  await tap(/^Drive on/);
  const beat = (await visibleText(".jnow .beat-now")).slice(0, 30);
  await page.evaluate(() => { setTimeout(() => { throw new Error("planted fault"); }, 0); }).catch(() => {});
  await tap(/^Settings$/); await W(300);
  const open = async () => { await tap(/^Make a problem report$/); return page.getByRole("textbox", { name: /What is the problem/ }); };
  const check = (r, how) => {
    for (const [want, what] of [["I do not know what to press", "what the player typed"], ["She hears all of it.", "the line the player wrote"], ["PRESSED → Drive on", "the choice pressed"],
      ["Audit One", "a Traveler"], ["#/session", "the screen they came from"], ["[LIT]", "the lit button"], ["tap: Drive on", "the tap"], ["planted fault", "the error"]]) expect(r.toLowerCase().includes(want.toLowerCase()), `${how}: the report lacks ${what}`);
    const came = r.split("## The last screen before Settings")[1].split("## Errors")[0];
    expect(came.replace(/\s+/g, " ").includes(beat), `${how}: the report does not show the scene the player was on ("${beat}")`);
    const save = JSON.parse(r.split("## Raw save")[1].split("\n")[1]);
    expect(Object.keys(save.campaigns).length === 1 && Object.values(save.campaigns)[0].journal.length, `${how}: the save in the report is not this game`);
  };
  await (await open()).fill("I do not know what to press");
  const [file] = await Promise.all([page.waitForEvent("download"), tap(/^Save as a file$/)]);
  expect(/^electric-state-report-.*\.txt$/.test(file.suggestedFilename()), `the file is called ${file.suggestedFilename()}`);
  const { readFile } = await import("node:fs/promises");
  check(await readFile(await file.path(), "utf8"), "file");
  await (await open()).fill("I do not know what to press");
  await tap(/^Copy it all$/);
  check(await page.evaluate(() => navigator.clipboard.readText()), "copy");
  expect(await page.evaluate(() => localStorage.getItem("electricState.v1").includes("planted fault")) === false, "the recorder writes into the game's own save");
});
await t("S55", "…a refused copy keeps the words, and Erase all clears the recording", { route: "settings", settings: SOLO, seed: "mid" }, async ({ page, tap, visibleText, W }) => {
  const traced = () => page.evaluate(() => localStorage.getItem("electricState.v1.trace") || "");
  await tap(/^Make a problem report$/); await tap(/^Cancel$/);
  expect(!(await traced()), "something was recorded before the player said so");
  await tap(/^Record my taps$/);
  await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error("no")); document.execCommand = () => false; });
  await tap(/^Make a problem report$/);
  await page.getByRole("textbox", { name: /What is the problem/ }).fill("lost words?");
  await tap(/^Copy it all$/);
  expect(await page.getByRole("textbox", { name: /What is the problem/ }).inputValue() === "lost words?", "a refused copy threw away what the player typed");
  await tap(/^Cancel$/);
  expect((await traced()).includes("Make a problem report"), "taps are not recorded");
  await tap(/^Record my taps$/);
  const stopped = await traced();
  await tap(/^Check my data$/); await tap(/^Good$/);
  expect(await traced() === stopped, "it went on recording after being switched off");
  await tap(/^Erase all$/); await tap(/^Erase$/); await W(300);
  expect(!(await traced()).includes("Make a problem report"), "Erase all left the recording behind");
});

// ---------------------------------------------------------------- S56 (the coached game, round 2)
await t("S56", "a Stop's need is the Travelers' own (transcript :9394), in Play and in the solo tools", { route: "session", settings: SOLO, seed: "mid" }, async ({ tap, go, visibleText }) => {
  await tap(/^Start playing/);
  await tap(/^Drive on/);
  await tap(/^Stop (here|and)|^Pull over/);
  // The road is random: take the first place it offers, and drive on only when it offers none.
  for (let i = 0; i < 12 && !/you need here/i.test(await visibleText(".jnow")); i++) {
    await tap(/^Stay|^Stop here|^Stop and/).catch(() => tap(/^Back on the road|^Drive/).catch(() => {}));
  }
  const arrived = await visibleText(".jnow");
  expect(/what you need here:/i.test(arrived) && !/place needs/i.test(arrived), `the arrival says: ${arrived.slice(0, 240)}`);
  await go("#/gm");
  const card = await visibleText("#screen");
  expect(/what the travelers need here:/i.test(card) && !/stop also needs/i.test(card), "the Stop card still says the place has the need");
});

// ---------------------------------------------------------------- S57–S71 (two beginners, 2026-12-24)
/** Every die shows this face: the app draws one 32-bit word per die and takes the remainder. */
const face = (page, n) => page.evaluate((f) => { crypto.getRandomValues = (a) => a.fill(f - 1); }, n);
const down = (state, extra = {}) => { const s = onBeat({ beat: "wrap" }); Object.assign(s.campaigns.c1.characters.a1.state, state); Object.assign(s.campaigns.c1.journey, extra); return s; };
/** Whole, inside the screen, and not under anything: a person could press it. */
const pressable = (page, name) => page.getByRole("button", { name }).or(page.getByRole("link", { name })).filter({ visible: true }).first().evaluate((e) => {
  const r = e.getBoundingClientRect(), at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
  return r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1 && (e === at || e.contains(at));
});
for (const [n, want, unwanted, word] of [[6, /we solved it/i, /talk it down|leave it/i, /It worked/], [3, /leave it/i, /talk it down|solved/i, /did not work/]]) {
  await t("S57", `the talk at the crisis ${n === 6 ? "works" : "fails"}: the card says so, and lights what follows`, { route: "session", settings: SOLO, seed: onBeat({ beat: "crisis" }) }, async ({ page, tap, lit, visibleText }) => {
    await tap(/^Talk it down/);
    expect(await page.locator("#tray [data-bot=attr-pick][aria-pressed=true], #tray [data-bot=attr-pick].is-picked").first().innerText().then((x) => /empathy/i.test(x)), "the talk opened the dice on something other than Empathy");
    await face(page, n); await tap(/^Roll$/);
    await page.locator("#tray").getByRole("button", { name: /^Done$/ }).first().click(); await page.waitForTimeout(400);
    const l = await lit("#screen");
    expect(l.length === 1 && want.test(l[0]) && !unwanted.test(l[0]), `lit after the talk: [${l}]`);
    const [low, dash] = await page.evaluate(() => [document.querySelector(".dash-choices .btn-primary").getBoundingClientRect().bottom, document.querySelector(".slimdash").getBoundingClientRect().top]);
    expect(low <= dash, `the lit button ends ${Math.round(low - dash)}px under the dash`);
    expect(word.test(await visibleText("#screen")), "the card does not say how the talk went");
  });
}
for (const w of [320, 390]) await t("S58", `creation says what is missing without pushing Next off a ${w}px screen`, { seed: "fresh", route: "create", w, settings: SOLO }, async ({ page }) => {
  const seen = await page.evaluate(() => {
    const n = [...document.querySelectorAll(".actionbar .btn-primary")].pop().getBoundingClientRect(), note = document.querySelector(".actionbar-note")?.innerText || "";
    return { ok: n.right <= innerWidth && n.bottom <= innerHeight && n.width > 40, note };
  });
  expect(seen.ok, "Next is off the screen"); expect(seen.note.length > 5, "nothing says what is missing");
});
await t("S58", "creation names everything still needed at step 4, not only the name", { seed: "fresh", route: "create", settings: SOLO }, async ({ page, tap, visibleText }) => {
  await tap(/^Deal me one$/); await tap(/^Next$/); await tap(/^Roll four dice$/);
  for (const a of ["Strength", "Agility", "Wits", "Empathy"]) {
    const s = page.getByLabel(a, { exact: true });
    await s.selectOption({ index: await s.evaluate((e) => [...e.options].findIndex((o) => o.value && !o.disabled)) });
  }
  await tap(/^Next$/);
  for (let i = 1; await page.locator(".actionbar .btn-primary[disabled]").count() && i < 4; i++) { await page.getByLabel("All talents").selectOption({ index: i }); await page.waitForTimeout(150); }
  await tap(/^Next$/);
  const note = await visibleText(".actionbar-note");
  expect(/name/.test(note) && /Dream/.test(note) && /Flaw/.test(note), `the bar says only: ${note}`);
});
await t("S72", "nobody at 0 Health is asked to roll, and the card says who to see to", { route: "session", settings: SOLO, seed: (() => { const s = onBeat({ beat: "road", now: "Ahead of you: a bridge.", turn: 0 }); Object.values(s.campaigns.c1.characters)[0].state.health = 0; return s; })() }, async ({ visibleText, lit }) => {
  const text = await visibleText("#screen");
  expect(/is dying\. See to (him|her) first/i.test(text) && !/Neither is wrong/.test(text), "the card talks about the road while somebody is dying");
  expect(/^see to/i.test((await lit("#screen"))[0] || ""), "seeing to the downed is not lit");
});
for (const w of [320, 390]) await t("S59", `Time at ${w}px: three lengths on screen, then a whole Back to Play`, { route: "time", w, settings: SOLO }, async ({ page, tap }) => {
  for (const b of [/^Stretch/, /^Shift/, /^Day/]) expect(await pressable(page, b), `${b} is cut off`);
  await tap(/^Shift/); if (await page.locator(".modal-backdrop").count()) await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  expect(await pressable(page.locator(".actionbar"), /^Back to Play$/), "Back to Play is cut off or covered");
});
await t("S60", "a dead Traveler's sheet says so and leads on, with nothing about dying", { route: "sheet/a1", settings: SOLO, seed: down({ health: 0, dead: true }) }, async ({ lit, visibleText, named }) => {
  const text = await visibleText("#screen"), l = await lit("#screen");
  expect(/has died/.test(text) && !/is dying|Roll for death/i.test(text), "the sheet still talks about dying");
  expect(l.length === 1 && /back to play/i.test(l[0]) && await named("link", /^Make a new Traveler$/) + await named("button", /^Make a new Traveler$/), `lit on a dead sheet: [${l}]`);
});
await t("S61", "a dying Traveler: what to do comes first, and + on Health is not a way round it", { route: "sheet/a1", settings: SOLO, seed: down({ health: 0 }) }, async ({ page, tap, visibleText }) => {
  expect(await pressable(page, /^Roll for death$/), "Roll for death is not on the first screen");
await tap(/^Raise Health$/);
  await page.waitForTimeout(300);
  expect(/Skip the death rolls\?/i.test(await visibleText(".modal-backdrop")), "one tap on + undid the dying: " + (await visibleText(".modal-backdrop")));
});
await t("S62", "the Journey ends with an ending, and then the story to read", { route: "time/epilogue", settings: SOLO, seed: onBeat({ beat: "wrap" }) }, async ({ page, tap, visibleText }) => {
  await tap(/^Finish the Journey$/);
  expect(/The End/i.test(await visibleText(".modal-backdrop")), "no ending");
  await tap(/^Read your story$/);
  expect(await page.evaluate(() => location.hash) === "#/book", "the story did not open");
});
await t("S63", "an empty tank says so on the road and leads to filling it, with gas found in the story too", { route: "session", settings: SOLO, seed: onBeat({ beat: "road", now: "Ahead of you: a bridge." }, { j: { fuel: 0 } }) }, async ({ page, tap, visibleText }) => {
  expect(/tank is empty/i.test(await visibleText("#screen")), "nothing says the tank is empty");
  await tap(/^Fill the tank$/); await tap(/^Fill up$/);
  await page.getByLabel("Who pays").selectOption({ label: "Nobody — we found it in the story" });
  await tap(/^Fill up$/);
  expect(await page.evaluate(() => window.__game.read().journey.fuel) > 0, "the tank is still empty");
});
const dryAt = (beat, j = {}) => {
  const s = onBeat({ beat, stopId: "dry1", firedSeen: 0, now: "The engine dies." }, { j: { fuel: 0, ...j } });
  Object.assign(s.campaigns.c1.journey, { activeStopId: "dry1", stops: [{ id: "dry1", name: "", createdAt: 1, dry: true, blocker: "Out of fuel", need: "Fuel",
    setting: { terrain: "Desert", population: "None", communications: "None", size: "Tiny", prosperity: "Poor", weather: "Storm" },
    conflict: { a: "Farmer", b: "Mobster", over: "Money" }, locations: ["A barn", "A shed", "A well"], mood: ["Hum", "Tape"],
    countdown: ["One", "Two", "Three"], countdownProgress: beat === "crisis" ? 3 : 0, threat: null, resolved: false }] });
  if (beat === "crisis") s.campaigns.c1.journey.director.firedSeen = 3;
  return s;
};
const fuelNow = (page) => page.evaluate(() => window.__game.read().journey.fuel);
await t("S73", "driving on an empty tank stops the car, and getting fuel is the next problem", { route: "session", settings: SOLO, seed: onBeat({ beat: "road", now: "Ahead of you: a bridge." }, { j: { fuel: 0 } }) }, async ({ page, tap, lit, visibleText }) => {
  await tap(/^Drive past/);
  const text = await visibleText("#screen");
  expect(/engine dies/i.test(text) && /fuel/i.test(text), `the card says: ${text.slice(0, 200)}`);
  const j = await page.evaluate(() => window.__game.read().journey);
  expect(j.stops.length === 1 && j.stops[0].blocker === "Out of fuel" && j.activeStopId === j.stops[0].id, "no Stop about the fuel");
  expect((await lit("#screen")).length === 1, "nothing, or too much, is lit");
});
await t("S74", "getting past an empty tank puts fuel in it, and the road is open", { route: "session", settings: SOLO, seed: dryAt("scene") }, async ({ page, tap, visibleText }) => {
  await tap(/^We have solved it/);
  expect(await fuelNow(page) === 10, `fuel is ${await fuelNow(page)}`);
  expect(!/tank is empty/i.test(await visibleText("#screen")), "the card still says the tank is empty");
});
await t("S74", "filling the tank on the Journey screen also ends an empty-tank Stop", { route: "session", settings: SOLO, seed: dryAt("scene") }, async ({ page, tap, visibleText }) => {
  await tap(/^Fill the tank$/); await tap(/^Fill up$/);
  await page.getByLabel("Who pays").selectOption({ label: "Nobody — we found it in the story" });
  await tap(/^Fill up$/);
  await page.evaluate(() => { location.hash = "#/session"; }); await page.waitForTimeout(400);
  expect(/that is the stop/i.test(await visibleText("#screen")), "Play still says the way is blocked");
});
await t("S75", "with an empty tank nobody drives away from the crisis", { route: "session", settings: SOLO, seed: dryAt("crisis") }, async ({ page, tap, visibleText }) => {
  expect(!/drive (out|away)/i.test(await visibleText("#screen")), "the crisis offers to drive away on an empty tank");
  await tap(/^We get away on foot/);
  expect(/on foot/i.test(await visibleText("#screen")) && await fuelNow(page) === 0, "leaving on foot filled the tank");
});
await t("S64", "a passing message never lands on the buttons", { route: "sheet/a1", settings: SOLO }, async ({ page, tap }) => {
  await page.evaluate(async () => (await import("./src/ui.js")).showToast("Something happened that takes a line or two to say."));
  await page.waitForTimeout(250);
  const [top, bottom] = await page.locator(".toast").last().evaluate((e) => { const r = e.getBoundingClientRect(); return [r.top, r.bottom]; });
  expect(top >= 40 && bottom < 300, `the message covers ${Math.round(top)}–${Math.round(bottom)}`);
});
await t("S65", "sleep is a choice on the road: it passes one Shift and comes back to the road", { route: "session", settings: SOLO, seed: onBeat({ beat: "road", now: "Ahead of you: a bridge." }) }, async ({ page, tap, lit, visibleText }) => {
  const shift = () => page.evaluate(() => window.__game.read().journey.shift);
  const was = await shift();
  await tap(/^Rest and sleep/);
  expect(await shift() !== was, "no time passed");
  expect((await lit("#screen")).length === 1 && /drive|road/i.test(await visibleText(".dash-choices")), "no way back to the road");
});
await t("S66", "the damage window says who, and what it will do before you press", { route: "sheet/a1", settings: SOLO }, async ({ page, tap, visibleText }) => {
  await tap(/^Take damage$/);
  await page.locator(".modal-backdrop input[type=number]").first().fill("1");
  const text = await visibleText(".modal-backdrop");
  expect(/takes damage/i.test(text) && /Health \d+ → \d+/.test(text), `the window says: ${text.slice(0, 160)}`);
});
await t("S67", "a lit six can be read in daylight", { route: "sheet/a1", settings: { ...SOLO, theme: "light" }, scheme: "light" }, async ({ page, tap }) => {
  await tap(/^Roll Strength/); await face(page, 6); await tap(/^Roll$/);
  const c = await page.locator("#tray .die.is-six").first().evaluate((e) => getComputedStyle(e).color.match(/\d+/g).map(Number));
  expect(c[0] + c[1] + c[2] < 200, `the pips are ${c} on bone`);
});
await t("S68", "a fight with nobody in it suggests who, in one press", { route: "session", settings: SOLO, seed: onBeat({ beat: "crisis" }) }, async ({ page, tap, lit }) => {
  await tap(/^It comes to a fight/);
  await tap(/^Start combat$/).catch(() => {}); await tap(/^The Travelers$/);
  const l = await lit("#screen");
  expect(l.length === 1 && /^fight this one: ./i.test(l[0]), `lit with nobody to fight: [${l}]`);
  await tap(/^Fight this one/);
  expect(/attack/i.test((await lit("#screen")).join()), "the fight did not begin");
});
await t("S69", "Roll the rest picks a vehicle everybody fits in", { route: "journey", settings: SOLO, seed: "stress" }, async ({ page, tap }) => {
  const r = await page.evaluate(() => { const g = window.__game.read(); return Object.values(g.characters).filter((c) => !c.state?.dead).length; });
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => { const k = "electricState.v1", d = JSON.parse(localStorage.getItem(k)); d.campaigns[d.activeCampaignId].journey.vehicle = null; localStorage.setItem(k, JSON.stringify(d)); });
    await page.reload(); await page.waitForTimeout(500);
    await tap(/^Roll the rest$/);
    const v = await page.evaluate(() => window.__game.read().journey.vehicle);
    expect(v && v.passengers + 1 >= r, `${v?.name} for ${r} Travelers`);
  }
});
for (const route of ["neuro", "hazards", "driving"]) await t("S70", `${route} says when it is needed, with the way back`, { route, settings: SOLO }, async ({ page, visibleText }) => {
  expect(/Only when/.test(await visibleText("#screen")), "nothing says when this screen is needed");
  expect(await pressable(page, /^Back to Play$/), "no way back on the first screen");
});
await t("S71", "setting out counts its steps", { route: "session", settings: SOLO, seed: onBeat({}, { j: { destination: "", vehicle: null, director: null } }) }, async ({ visibleText }) => {
  expect(/step \d of 4/i.test(await visibleText("#screen")), "nothing says how far along setting out is");
});

// ---------------------------------------------------------------- report
await browser.close(); close();
for (const r of results) console.log(`${r[0] === "ok" ? "  ok " : "  FAIL"}  ${r[1]}  ${r[2]}${r[3] ? `\n         ${r[3]}` : ""}`);
const failed = results.filter((r) => r[0] === "FAIL");
console.log(`\nsweep: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
