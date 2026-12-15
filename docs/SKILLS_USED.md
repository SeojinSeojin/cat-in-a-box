# Skills used

All skills were copied unmodified from upstream into the batch-level project folder `~/game-batch/.claude/skills/` (project-local, not global) and pinned to the upstream commit cloned on 2026-12-16. No third-party install scripts or hooks were run.

| Skill | Source (commit) | Used for | Evidence |
|---|---|---|---|
| `puzzle` | gamedev-skills/awesome-gamedev-agent-skills (b673603) | Rules as plain data with a pure apply → events function (`Game.place` returns `GameEvent[]`; the view only animates events). Input is locked during animation (`busy`). A solver (exact-cover `tilingTypes`) was written early and used to validate starts and bias refills. Soft-lock detection ends the round (`fitsAnywhere`). | `src/game/rules.ts`, `tests/rules.test.ts` |
| `procedural-gen` | same | Seeded generation (`Rng` mulberry32, `?seed=`). "Generate then validate" for queues; seed shown on the result card for retry. | `src/engine/rng.ts`, test "first box of every tested seed is exactly fillable" |
| `game-feel` | same | Small/medium/large feedback tiers: tap/swish on select/rotate; squash-and-stretch plus dust puff and thud on landing; box-close sequence with confetti, chime, mascot spin and toast. Reduced-motion toggle shortens tweens and particles. | `src/main.ts` `playEvents` |
| `web-game-playtest` | same | The before → input → after route with real pointer/touch input, captures, and console/page/request error capture. Our `scripts/smoke.mjs` is a project-specific adaptation of its runner workflow (the bundled `playtest.mjs` was reviewed; we use the same Playwright approach with a game hook). | `scripts/play.mjs`, `artifacts/smoke-report.json`, `docs/screenshots/` |
| `test-playable-web-games` | MengTo/Skills (f83641b) | Deterministic fixtures (seed 4242, `?test` read-only hook), loss/retry path, local-record check. | `scripts/play.mjs` |
| `build-mobile-threejs-games` | MengTo/Skills (f83641b) | Portrait layout with the tray below the box, two-tap placement plus drag with the ghost lifted above the finger, 46 px+ touch targets, safe-area insets. | `docs/screenshots/mobile-*.png` |
| `build-game-audio-feedback` | MengTo/Skills (f83641b) | A distinct cue per event (select, rotate, invalid, land, refill, box packed, game over). Audio unlocks on first gesture; persistent mute. | `src/engine/audio.ts` |
| `threejs-qa-release` | majidmanzarpour/threejs-game-skills (def2d5b) | Release pass: relative base path, debug hook gated behind `?test`, production preview tested on two viewports. The canvas-inspector script was not run (our smoke screenshots cover non-blank rendering). | `vite.config.ts`, `src/engine/loop.ts` |
| `balance-check` | Donchitos/Claude-Code-Game-Studios (abc0de7) | Random-vs-heuristic comparison across seeds, which drove the refill change. | `docs/BALANCE.md` |

Reviewed but not used: openai/skills (deprecated repo, no `develop-web-game` skill), xikhar/papercraft (paper style didn't fit), threejs-game-director's scaffold script (we used our own smaller starter).
