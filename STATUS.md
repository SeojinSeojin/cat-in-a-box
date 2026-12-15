# Status — Cat in a Box

**State: VERIFIED** (automated gate). Human playtesting not done.

| Gate item | Result | Evidence |
|---|---|---|
| `npm ci` | PASS | lockfile committed |
| `npm test` | PASS: 16 tests (+1 opt-in balance report) | `tests/rules.test.ts` |
| `npm run build` | PASS | `dist/` (≈684 kB JS, 177 kB gzip, mostly three.js) |
| `npm run smoke` | PASS on desktop 1280×800 (mouse) and 390×844 (touch) | `artifacts/smoke-report.json` (not committed), `docs/screenshots/` |
| Full scoring run | Ships box 1 (4×4 → 5×4) using real clicks/taps on the buttons and box | `*-04-second-box.png` |
| Loss + retry | Careless play reaches game over; result card; "Same cats" restarts seed 4242 at 0; restart button | `*-06-result.png` |
| Console/page/request errors | none | smoke report |
| Local record | best stored in localStorage and shown | smoke check |
| Balance | random vs heuristic on 20 seeds | `docs/BALANCE.md` |

Known issues / unverified:
- Fun and session length with real players are unverified.
- Only Chromium was tested (Playwright, Metal GPU); no real phone.
- There is no "flip" (mirror) move, only rotate plus the alternate pose. This is by design to keep the rules simple.
- The front and back box flaps read as flat panels from the top camera angle.
