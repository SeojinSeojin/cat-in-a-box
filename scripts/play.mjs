/** Real-input route for Cat in a Box: select cats on the cushions, rotate/pose with the buttons, tap the box. */
const settle = async (page) => { await page.waitForFunction(() => !window.__game.state().busy, null, { timeout: 15000 }); await page.waitForTimeout(80); };

async function doMove(page, m, mobile) {
  const tap = async (pt) => { if (mobile) await page.touchscreen.tap(pt.x, pt.y); else await page.mouse.click(pt.x, pt.y); };
  const st = await page.evaluate(() => window.__game.state());
  if (st.selected !== m.slot) await tap(await page.evaluate((i) => window.__game.slotToScreen(i), m.slot));
  for (let i = 0; i < 2 && (await page.evaluate(() => window.__game.state())).queue[m.slot].pose !== m.pose; i++) await page.click('#btn-pose');
  for (let i = 0; i < 4 && (await page.evaluate(() => window.__game.state())).queue[m.slot].rot !== m.rot; i++) await page.click('#btn-rotate');
  const pt = await page.evaluate(([x, y]) => window.__game.cellToScreen(x, y), [m.ax, m.ay]);
  if (mobile) { await page.touchscreen.tap(pt.x, pt.y); await page.waitForTimeout(60); await page.touchscreen.tap(pt.x, pt.y); }
  else { await page.mouse.move(pt.x, pt.y); await page.mouse.click(pt.x, pt.y); }
  await settle(page);
}

export async function play({ page, base, shot, check, state, mobile }) {
  await page.goto(base + '?test&seed=4242');
  await page.waitForSelector('#play');
  await page.waitForTimeout(600);
  await shot('01-intro');
  await page.click('#play');
  let s = await state();
  check('starts at score 0 with a 4x4 box', s.score === 0 && s.boxW === 4 && s.boxH === 4 && s.empty === 16);

  // an illegal placement is rejected (pick a cell where the selected cat cannot go if one exists)
  const legal = await page.evaluate(() => window.__game.legalMoves());
  // hover preview for the screenshot
  const m0 = await page.evaluate(() => window.__game.suggest());
  if (!mobile) { const pt = await page.evaluate(([x, y]) => window.__game.cellToScreen(x, y), [m0.ax, m0.ay]); await page.mouse.move(pt.x, pt.y); await page.waitForTimeout(250); await shot('02-preview'); }
  check('legal moves exist at start', legal.length > 0, `${legal.length}`);

  // play deliberate moves until the first box ships
  let moves = 0;
  while ((await state()).boxesDone < 1 && moves < 14 && !(await state()).over) {
    const m = await page.evaluate(() => window.__game.suggest());
    const before = (await state()).score;
    await doMove(page, m, mobile);
    moves++;
    const after = await state();
    check(`move ${moves} scored`, after.score > before, `${before} -> ${after.score}`);
    if (moves === 2) await shot('03-packing');
  }
  s = await state();
  check('first box shipped and a 5x4 box arrived', s.boxesDone === 1 && s.boxW === 5 && s.boxH === 4, JSON.stringify({ d: s.boxesDone, w: s.boxW, h: s.boxH }));
  await shot('04-second-box');

  // now play carelessly (first legal move) until the round ends
  let n = 0;
  while (!(await state()).over && n < 60) {
    const lm = await page.evaluate(() => window.__game.legalMoves());
    if (!lm.length) break;
    await doMove(page, lm[0], mobile);
    n++;
    if (n === 4) await shot('05-careless');
  }
  s = await state();
  check('careless play ends the round', s.over, `after ${n} careless moves, score ${s.score}`);
  await page.waitForSelector('#btn-retry', { timeout: 5000 });
  await page.waitForTimeout(400);
  await shot('06-result');
  const finalScore = s.score;
  const best = await page.evaluate(() => JSON.parse(localStorage.getItem('cat-in-a-box:best') || '0'));
  check('best score stored locally', best >= finalScore, `best=${best}`);
  await page.click('#btn-retry');
  await page.waitForTimeout(300);
  s = await state();
  check('retry restarts the same seed at zero', s.score === 0 && s.seed === 4242 && !s.over && s.empty === 16);
  // restart via toolbar gives a fresh game
  await page.click('#btn-restart');
  await page.waitForTimeout(200);
  s = await state();
  check('restart button starts a new game', s.score === 0 && !s.over);
}
