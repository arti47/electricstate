/* UI checks (npx play-bots ui) — every main screen opened through the screen, as approved pictures.
   setup makes the table once (two ready-made Travelers, a rolled Journey, starting Tension); its
   storage is loaded before every screen. The app's dice come from crypto, not the bots' seed, so
   anything drawn from them or from a fresh id is masked: portraits (seeded by the Traveler's id),
   the story text and roll lines on Play, the log's times, toasts. */
const settingsKey = "electricState.v1.settings";

// The app's theme is its own setting (the bots pin "dark"); each theme rewrites it on read.
const themeInit = (theme) => `(() => {
  const get = Storage.prototype.getItem;
  Storage.prototype.getItem = function (k) {
    const v = get.call(this, k);
    if (k !== ${JSON.stringify(settingsKey)}) return v;
    let s = {}; try { s = JSON.parse(v || "{}") || {}; } catch (_) {}
    s.theme = ${JSON.stringify(theme)};
    return JSON.stringify(s);
  };
})();`;

const MASK = [".portrait", ".toast", ".log-who", ".t-node"];
const PLAY_MASK = [".journal", ".beat", ".jnow", ".beat-now", ".solo-card", ".playing-card", ".mirror", ".rolled-list"];

async function lit(u, re) {
  const b = u.page.getByRole("button", { name: re }).first();
  if (await b.count()) { await b.click(); await u.wait(300); return true; }
  return false;
}
async function closeAll(u) {
  for (let i = 0; i < 6 && (await u.page.$(".modal-backdrop")); i++) {
    const acts = await u.all("dialog-action");
    const ok = acts.find((a) => /^(Understood|Later|Not now|Not yet|Close|Cancel|OK|Good|Pause|Done)$/.test(a.label));
    if (ok) await u.tap("dialog-action", { where: { label: ok.label } });
    else await u.page.keyboard.press("Escape");
    await u.wait(150);
  }
}
async function pregen(u) {
  await u.go("create");
  await u.tap("pregen-open");
  await u.waitFor("pregen-pick", null, 1500);
  const open = (await u.all("pregen-pick")).filter((p) => !p.disabled);
  await u.tap("pregen-pick", { where: { pregen: open[0].pregen, gender: open[0].gender } });
  await u.wait(400);
  await closeAll(u);
}
async function firstTraveler(u) {
  await u.go("home");
  await u.waitFor("traveler", null, 1500);
  return (await u.all("traveler"))[0].id;
}
const screen = (name, route, more = {}) => ({ name, async open(u) { await u.go(route); await u.wait(400); await closeAll(u); }, ...more });

module.exports = {
  format: "jpeg",
  themes: { dark: { colorScheme: "dark", init: themeInit("dark") }, light: { colorScheme: "light", init: themeInit("light") } },
  mask: MASK,

  async setup(u) {
    // The table is made with the dice pinned (every draw the lowest), so the rolled Journey,
    // vehicle and route come out the same on every run and the pictures stay comparable.
    await u.dice(Array(600).fill([6, 1]));
    await pregen(u);
    await pregen(u);
    await u.go("journey"); await u.wait(300);
    await lit(u, /^Roll the rest$/);
    await closeAll(u);
    await u.go("tension"); await u.wait(300);
    if (await u.has("tension-roll")) { await u.tap("tension-roll"); await u.wait(300); }
    await closeAll(u);
    await u.eval(() => { window.__esDice = []; });
    await u.go("session");
  },

  screens: [
    { name: "First run", storage: false, async open(u) { await u.go("home"); await u.wait(500); } },
    screen("Travelers", "home"),
    // Play scrolls itself to the newest line on arrival; let it settle, then read from the top.
    { name: "Play", mask: PLAY_MASK, async open(u) {
      await u.go("session"); await u.wait(900); await closeAll(u);
      await u.eval(() => scrollTo(0, 0)); await u.wait(200);
    } },
    { name: "Traveler sheet", async open(u) { await u.go(`sheet/${await firstTraveler(u)}`); await u.wait(400); } },
    { name: "Sheet, drawers open", async open(u) {
      await u.go(`sheet/${await firstTraveler(u)}`); await u.wait(300);
      await u.page.evaluate(() => document.querySelectorAll("#screen details:not(.explain)").forEach((d) => { d.open = true; }));
      await u.wait(300);
    } },
    { name: "Creation", async open(u) { await u.go("create"); await u.wait(400); } },
    { name: "Dice, before the roll", async open(u) { await u.go("dice"); await u.waitFor("attr-pick", null, 1500); await u.tap("attr-pick", { where: { attr: "wits" } }); await u.wait(300); } },
    { name: "Dice, after the roll", async open(u) {
      await u.go("dice"); await u.waitFor("attr-pick", null, 1500);
      await u.tap("attr-pick", { where: { attr: "wits" } }); await u.wait(200);
      const p = await u.read("dice-pool");
      const n = Number(p.base) + Number(p.gear || 0);
      await u.dice([[6, 6], [6, 1], ...Array(Math.max(0, n - 2)).fill([6, 3])]);
      await u.tap("roll-go"); await u.waitFor("roll-result", null, 1500); await u.wait(600);
    } },
    { name: "Combat", async open(u) {
      await u.go("combat"); await u.wait(300);
      await lit(u, /^Start combat$/);
      if (await u.has("dialog-action", { label: "The Travelers" })) await u.tap("dialog-action", { where: { label: "The Travelers" } });
      await u.wait(300);
      if (await lit(u, /^Add who you are fighting$/)) { await u.tap("dialog-action", { where: { label: "Add" } }); await u.wait(400); }
      await closeAll(u);
    } },
    screen("Neuroscape", "neuro"),
    screen("Hazards", "hazards"),
    screen("Driving", "driving"),
    screen("Roll log", "log"),
    screen("Journey", "journey", { mask: [".rolled-list", ".roadmap"] }),
    screen("Time", "time"),
    screen("Tension", "tension"),
    screen("Solo tools", "solo", { mask: [".playing-card", ".deck-stack"] }),
    { name: "GM tools", async open(u) {
      // The bots play solo, so the GM screen is switched off: switch it on the way a person would.
      await u.go("gm"); await u.wait(300);
      await lit(u, /^Turn it on$/);
      await u.go("gm"); await u.wait(400); await closeAll(u);
    } },
    screen("Rules", "rules"),
    screen("Running a session", "play"),
    screen("Tutorial", "tutorial"),
    screen("The book", "book", { mask: [".journal"] }),
    screen("Settings", "settings")
  ]
};
