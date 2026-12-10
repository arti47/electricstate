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
  try { await fn({ page, tap, go, lit, visibleText, named, W }); if (errors.length) throw new Error("page error: " + errors[0]); results.push(["ok", id, title]); }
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

// ---------------------------------------------------------------- report
await browser.close(); close();
for (const r of results) console.log(`${r[0] === "ok" ? "  ok " : "  FAIL"}  ${r[1]}  ${r[2]}${r[3] ? `\n         ${r[3]}` : ""}`);
const failed = results.filter((r) => r[0] === "FAIL");
console.log(`\nsweep: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
