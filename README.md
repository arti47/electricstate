# Electric State Player

A player-character companion for *The Electric State Roleplaying Game* (Free League, 2024) —
character creation, an in-play tracker, a native dice engine, and the game's own generator
tables. Installable, offline-capable, and local-first.

## Running it

No build step. Serve the folder and open it:

```bash
npm run serve      # or any static server
# → http://localhost:8080
```

Opening `index.html` from the filesystem mostly works, but service-worker install and PWA
install need a real origin (`http://` or `https://`).

## Storage

Everything lives in `localStorage` by default — no account, no network. Use
**Settings → Export JSON** for backups; there is no cloud copy until sync ships.

### Optional cloud sync

Cloud sync is off until you supply your own Firebase project. Put its values in
`firebase-config.js` and set `FIREBASE_ENABLED = true`. `database.rules.json` holds the
matching security rules (players read and write their own sheet plus shared combat; the GM
reads and writes everything). Never commit real keys.

## Tests

```bash
npm install        # dev-only: playwright-core
npm test           # data invariants + headless browser smoke test
```

The harness asserts the rules invariants that matter: D66 tables are complete, pregens
re-derive against the Health and Hope formulas, archetypes reference real talents, weapons
declare damage or an explicit exception, the solo decks are 13 cards, and every screen renders
at 360px with no console errors and no horizontal overflow.

## Play bots

The app is checked by [play-bots](https://github.com/arti47/play-bots) (v1.7.0) through an adapter
in `bots/adapters/electricstate/`. The bots touch the app only through invisible `data-bot` tags
and visible labels.

| Command | Checks |
|---|---|
| `npm run bots:quick` / `npm run bots` | Seven table set-ups play full sessions; a referee written from the rulebook checks every roll, push, hit and rest |
| `npm run bots:explore` | Random taps map every screen: page errors, dead ends, sideways scroll |
| `npm run bots:health` | Old saves, a new version mid-game, 20 sessions in a row, slow first load, offline |
| `npm run bots:rules` | Dice fairness through the Roll button, the book's examples and edge values with set dice, random Travelers from the wizard, planted number changes |
| `npm run bots:ui` | Approved pictures of 23 screens in both themes and five odd sizes (`bots/approved/ui/`) |
| `npm run bots:ux` / `bots:ux:all` | Six everyday tasks played by 4 / 23 personas, three times each |
| `npm run bots:trends` | What got worse since the last chosen run (`bots/history/`) |

### Changelog

| Date | Change |
|---|---|
| 2026-12-14 | play-bots 1.7.0 with every check on. Fixed from the findings: point-buy, large text, header clock, light-theme Neuroscape, sideways phones, roster from the sheet, the tray as a modal on phones, 44px targets, double-tap on dialogs, the Book folding its chapters. |

## Scope and licensing

Built as a personal play aid from the owner's own copy of the rules. It carries game
mechanics — numbers, formulas and tables — with all descriptive text rewritten; it contains no
setting material, no scenario content, and no artwork. If you publish or distribute a copy,
the licensing is your responsibility; openly licensed material is the safe basis for anything
public. Not affiliated with or endorsed by Free League Publishing or Skybound Entertainment.
