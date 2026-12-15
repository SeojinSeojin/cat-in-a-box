# Balance notes

Bots live in `src/game/bots.ts`. **random** picks any legal move. **heuristic** greedily prefers completing the box, avoids leaving isolated single squares, avoids leaving a space that can't be exactly tiled, and hugs walls.

## Change made from measurements
- **v0 (refill only after all three cats are used):** over seeds 101–120, heuristic play shipped 1.25 boxes on average and most runs ended within 4–10 cats. Too punishing.
- **v1 (current; the used slot refills immediately):** a new cat is drawn against the current box. With probability `fairBias(box) = max(0.45, 0.8 − 0.06·box)` it comes from the cat types that can still finish the box exactly, found by an exact-cover search (`tilingTypes`). Otherwise it is a weighted random cat.

## v1 results, seeds 101–120, 600-move cap
| Strategy | Mean score | Mean boxes shipped | Mean cats packed |
|---|---|---|---|
| random | 185 | 0.15 | 5.2 |
| heuristic | 8376 | 8.45 | 89.5 |

All runs ended by game over (none hit the cap). The gap between the strategies shows that placement choices matter a lot. Boxes grow from 4×4 to 6×6, and the fair bias falls, so pressure rises over a run.

## Limitations
Bots are not humans. About 90 placements at a few seconds each would be roughly 4–6 minutes, but real session length and fun are **unverified** until people play it. The unit test `heuristic play clearly beats random play` guards the gap with a short run on 4 seeds.
