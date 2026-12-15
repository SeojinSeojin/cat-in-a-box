# Cat in a Box

<!-- play -->
**▶ Play in your browser: [https://seojinseojin.github.io/cat-in-a-box/](https://seojinseojin.github.io/cat-in-a-box/)** (desktop or phone)

<p>
  <img src="docs/screenshots/desktop-03-packing.png" alt="Desktop gameplay" width="620">
  <img src="docs/screenshots/mobile-04-second-box.png" alt="Phone gameplay" width="200">
</p>


A cozy packing puzzle: fit sleepy cats — living polyominoes — into a cardboard box. A completely full box is taped shut and shipped, and a bigger box slides in. The round ends when none of the three waiting cats fits anywhere.

**Rule in one sentence:** pick a cat, rotate it or change its pose, and drop it in the box. Fill every square to ship the box.

## Controls
| Action | Mouse / keyboard | Touch |
|---|---|---|
| Pick a cat | click a cushion · keys 1–3 | tap a cushion |
| Rotate | Rotate button · right-click · mouse wheel · Q/E · click the picked cat again | Rotate button · tap the picked cat again |
| Change pose (stretch ↔ curl, loaf ↔ sprawl) | Pose button · Space | Pose button |
| Place | hover to preview, click · arrow keys + Enter | tap to preview, tap again to place · or drag the cat from its cushion |
| New game | restart button · R | restart button |

Cats: **Kitten** (2 squares), **Tabby** (3: stretch / curl), **Longcat** (4: stretch / curl), **Chonk** (4: loaf / sprawl). Lonely single squares can never be filled, so plan around them.

Scoring: 10 points per square of cat packed. A shipped box adds 10 points per box square, plus 50 for each box already shipped. Your best score is saved in the browser.

## Run, build, test
Requires Node ≥ 20.19 (developed on Node 22).
```bash
npm ci
npm run dev        # http://127.0.0.1:5303
npm test           # rules tests (vitest)
npm run build      # static site in dist/
npm run smoke      # builds must exist; serves dist on :4303 and plays it in Chromium (desktop + phone touch)
BALANCE=1 npx vitest run tests/balance.test.ts   # random vs heuristic bot report (slow, ~5 min)
```
Add `?seed=1234` to the URL for a fixed seed.

## Deploy
`npm run build` writes a relative-path static site to `dist/` that works on any static host (GitHub Pages, itch.io, Netlify). The included `.github/workflows/deploy.yml` deploys to GitHub Pages and runs **only when triggered by hand**. First enable Pages (Settings → Pages → Source: GitHub Actions), then run the workflow from the Actions tab. Live at https://seojinseojin.github.io/cat-in-a-box/.

## Credits
- Cute Kitten 3D model: Grab3D, CC0 (see `ASSET_CREDITS.md`).
- The cats in the box, the box, table and effects are built in code. Sounds are synthesised with Web Audio; the audio engine is adapted from the author's Autumn Pantry.
- Code: MIT (see `LICENSE`).
