// 予定の画面：追加・日付またぎ・重なり・選択・端のドラッグ・空きのタップ・スワイプ・日付の列・ほかのタブ
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { IPHONE, PC, clockPoint, closeSheet, dayKey, dragClock, launch, serve, tapClock } from '../helpers.mjs';

let server, app, page, today, tomorrow;

/** この端末に保存された予定（日付ごと、「層:予定名:開始-終了」） */
function entries() {
  return page.evaluate(() => {
    const days = JSON.parse(localStorage.getItem('ds.days.v1') || '{}');
    const meta = JSON.parse(localStorage.getItem('ds.meta.v1') || '{}');
    const out = {};
    for (const [d, doc] of Object.entries(days)) {
      out[d] = Object.values(doc.entries || {})
        .sort((a, b) => a.layer.localeCompare(b.layer) || a.start - b.start)
        .map((e) => `${e.layer}:${meta.items[e.itemId]?.name}:${e.start}-${e.end}`);
    }
    return out;
  });
}

async function save(chip) {
  await page.waitForSelector('.sheet');
  if (chip) await page.locator('.sheet .history .chip', { hasText: chip }).click();
  await page.locator('.sheet .btn-primary', { hasText: '保存' }).click();
}

const title = async () => (await page.locator('.topbar').innerText()).split('\n')[0];

before(async () => {
  server = await serve('offline');
  app = await launch();
  page = await app.newPage(IPHONE);
  await page.goto(server.url);
  await page.waitForSelector('svg.clock');
  today = await dayKey(page);
  tomorrow = await dayKey(page, 1);
});

after(async () => {
  await app?.close();
  await server?.close();
});

test('履歴チップ・なぞって追加・日付またぎ・重なりの上書き', async () => {
  await page.locator('.chips-row .chip', { hasText: '学校' }).click();
  await save();
  await page.waitForSelector('.sheet', { state: 'detached' });
  assert.deepEqual((await entries())[today], ['plan:学校:0-60']);

  await dragClock(page, 142, 7 * 60, 9 * 60);
  await save('勉強');
  await page.waitForSelector('.sheet', { state: 'detached' });
  assert.ok((await entries())[today].includes('plan:勉強:420-540'));

  await dragClock(page, 142, 23 * 60, 25 * 60);
  await save('睡眠');
  await page.locator('.dialog button', { hasText: '翌日までの予定として登録' }).click();
  await page.waitForSelector('.sheet', { state: 'detached' });
  let e = await entries();
  assert.ok(e[today].includes('plan:睡眠:1380-1440'));
  assert.ok(e[tomorrow].includes('plan:睡眠:0-60'));

  await dragClock(page, 142, 8 * 60, 10 * 60);
  await save('移動');
  await page.locator('.dialog button', { hasText: '上書きして保存' }).click();
  await page.waitForSelector('.sheet', { state: 'detached' });
  e = await entries();
  assert.ok(e[today].includes('plan:勉強:420-480') && e[today].includes('plan:移動:480-600'), JSON.stringify(e[today]));
});

test('選んで「予定どおりできた」・端をドラッグ・内側に直接追加・長さボタン', async () => {
  await tapClock(page, 142, 7 * 60 + 30);
  await page.locator('.sel-bar button', { hasText: '予定どおりできた' }).click();
  assert.ok((await entries())[today].includes('actual:勉強:420-480'));

  await tapClock(page, 84, 7 * 60 + 30);
  await page.waitForSelector('.sel-bar');
  const h = await clockPoint(page, 84, 8 * 60);
  await page.mouse.move(h.x, h.y);
  await page.mouse.down();
  for (let i = 1; i <= 6; i++) {
    const p = await clockPoint(page, 84, 8 * 60 + i * 5);
    await page.mouse.move(p.x, p.y);
  }
  await page.mouse.up();
  assert.ok((await entries())[today].includes('actual:勉強:420-510'));

  await page.locator('.sel-bar button[aria-label="選択を解除"]').click();
  await dragClock(page, 84, 12 * 60, 13 * 60);
  await page.waitForSelector('.sheet');
  assert.match(await page.locator('.sheet .segmented button.on').innerText(), /実際/);
  await save('食事');
  await page.waitForSelector('.sheet', { state: 'detached' });
  assert.ok((await entries())[today].includes('actual:食事:720-780'));

  await page.locator('.fab').click();
  await page.locator('.sheet input.input').first().fill('読書');
  await page.locator('.len-btn', { hasText: '30分' }).click();
  assert.match(await page.locator('.time-summary').innerText(), /（30m）/);
  await page.locator('.sheet .btn-primary', { hasText: '保存' }).click();
  await page.waitForSelector('.sheet', { state: 'detached' }).catch(() => {});
  if (await page.locator('.dialog').count()) await page.locator('.dialog button').first().click();
  assert.ok((await entries())[today].some((x) => x.startsWith('actual:読書:')));
});

test('合計・目標・推移・日記・ToDo・テンプレート・ダークモード', async () => {
  await page.locator('.tabbar button', { hasText: '合計' }).click();
  await page.waitForSelector('.totals');
  await page.locator('.tabbar button', { hasText: '目標' }).click();
  await page.locator('button', { hasText: '目標を追加' }).click();
  await page.locator('.sheet input[type=number]').fill('5');
  await page.locator('.sheet .btn-primary', { hasText: '保存' }).click();
  await page.waitForSelector('.goal-card');
  await page.locator('.tabbar button', { hasText: '推移' }).click();
  await page.waitForSelector('svg.chart');

  await page.locator('.tabbar button', { hasText: '日記' }).click();
  await page.locator('.diary-input').fill('テスト日記です');
  await page.waitForFunction((d) => JSON.parse(localStorage.getItem('ds.days.v1'))[d]?.diary === 'テスト日記です', today);

  await page.locator('.tabbar button', { hasText: 'ToDo' }).click();
  await page.locator('.todo-form input.input').first().fill('英単語');
  await page.locator('.todo-form button[type=submit]').click();
  await page.locator('.todo-check').first().click();

  await page.locator('.tabbar button', { hasText: '予定' }).click();
  await page.locator('.tool-btn', { hasText: 'テンプレート' }).click();
  await page.locator('.sheet button', { hasText: 'テンプレートとして保存' }).click();
  await closeSheet(page);

  await page.locator('.topbar button[aria-label="設定"]').click();
  await page.locator('.sheet .segmented button', { hasText: 'ダーク' }).click();
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await closeSheet(page);

  await page.reload();
  await page.waitForSelector('svg.clock');
  assert.ok((await entries())[today].length >= 6, 'data persists after reload');
});

test('空きをタップするとその隙間の時間で入力が開く', async () => {
  await page.evaluate((date) => {
    const meta = JSON.parse(localStorage.getItem('ds.meta.v1'));
    const items = Object.values(meta.items);
    const id = (n) => items.find((i) => i.name === n)?.id;
    const e = (k, s, t, item, layer = 'plan') => [k, { id: k, layer, start: s, end: t, itemId: item, memo: '' }];
    const list = [e('a', 0, 450, id('睡眠')), e('b', 480, 580, id('勉強')), e('c', 1020, 1200, id('仕事')), e('d', 480, 540, id('勉強'), 'actual')];
    localStorage.setItem('ds.days.v1', JSON.stringify({ [date]: { date, entries: Object.fromEntries(list) } }));
  }, today);
  await page.reload();
  await page.waitForSelector('svg.clock');
  const summary = async () => {
    await page.waitForSelector('.sheet');
    return page.locator('.time-summary').innerText();
  };

  await tapClock(page, 142, 465);
  let t = await summary();
  assert.ok(t.includes('07:30 → 08:00') && t.includes('（30m）'), t);
  await save('移動');
  await page.waitForSelector('.sheet', { state: 'detached' });
  assert.equal(await page.locator('.dialog').count(), 0, 'no overlap dialog when filling a gap');

  await tapClock(page, 142, 13 * 60);
  t = await summary();
  assert.ok(t.includes('09:40 → 17:00') && t.includes('（7h20m）'), t);
  await closeSheet(page);

  await tapClock(page, 142, 22 * 60);
  t = await summary();
  assert.ok(t.includes('20:00 → 24:00') && t.includes('（4h）'), t);
  await closeSheet(page);

  await tapClock(page, 84, 3 * 60);
  t = await summary();
  assert.ok(t.includes('00:00 → 08:00') && t.includes('（8h）'), t);
  assert.match(await page.locator('.sheet .segmented button.on').innerText(), /実際/);
  await closeSheet(page);
  assert.ok(!(await page.evaluate(() => document.body.innerText.includes('実績'))), 'no 実績 on the screen');
});

test('選んだ予定のメモが枠に出る', async () => {
  await page.evaluate((date) => {
    const days = JSON.parse(localStorage.getItem('ds.days.v1'));
    days[date].entries.b.memo = '化学の問題集 p.40〜52\n終わったら答え合わせ';
    localStorage.setItem('ds.days.v1', JSON.stringify(days));
  }, today);
  await page.reload();
  await page.waitForSelector('svg.clock');
  await tapClock(page, 142, 560);
  const memo = await page.locator('.sel-memo').innerText();
  assert.ok(memo.includes('化学の問題集 p.40〜52') && memo.includes('答え合わせ'), memo);
  await page.locator('.sel-bar button[aria-label="選択を解除"]').click();
});

test('円の外側を左右にスワイプすると前後の日に移る', async () => {
  const swipe = async (x0, y0, dx, dy = 0) => {
    for (const [type, x, y] of [
      ['pointerdown', x0, y0],
      ['pointermove', x0 + dx / 2, y0 + dy / 2],
      ['pointerup', x0 + dx, y0 + dy],
    ]) {
      await page.evaluate(
        ([type, x, y]) => {
          const t = type === 'pointerdown' ? (window.__t = document.elementFromPoint(x, y)) : window.__t;
          t.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true }));
        },
        [type, x, y],
      );
    }
    await page.waitForTimeout(150);
  };
  const box = await page.locator('svg.clock').boundingBox();
  const s = box.width / 400;
  const cx = box.x + 8 * s;
  const cy = box.y + 8 * s;
  const t0 = await title();
  await swipe(cx + 120, cy, -100);
  const t1 = await title();
  assert.notEqual(t1, t0, 'swipe left → next day');
  await swipe(cx, cy, 100);
  assert.equal(await title(), t0, 'swipe right → back');
  await swipe(cx, cy, 30, 100);
  assert.equal(await title(), t0, 'vertical drag does nothing');
  await swipe(box.x + 200 * s, box.y + 40 * s, -80);
  assert.equal(await title(), t0, 'horizontal drag on the ring does not change day');
});

test('日付の列：横スクロールで週を移り、「今日へ」で戻る', async () => {
  assert.equal(await page.locator('.wday-marks, .sync-dot').count(), 0, 'no dots');
  const visible = () =>
    page.$$eval('.week-strip .wday', (els) => {
      const box = els[0].parentElement.getBoundingClientRect();
      return els
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return r.left >= box.left - 1 && r.right <= box.right + 1;
        })
        .map((e) => e.innerText.replace(/\n/g, ' '));
    });
  let v = await visible();
  assert.ok(v.length === 7 && v[0].startsWith('日') && v[6].startsWith('土'), v.join(' | '));
  const thisWeek = v.join('|');
  const strip = page.locator('.week-strip');
  const w = await strip.evaluate((el) => el.clientWidth);
  await strip.evaluate((el, w) => el.scrollBy({ left: w, behavior: 'instant' }), w);
  await page.waitForTimeout(400);
  v = await visible();
  assert.ok(v.join('|') !== thisWeek && v[0].startsWith('日'));
  const plus7 = await page.evaluate(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return `${d.getMonth() + 1}/${d.getDate()}(`;
  });
  assert.ok((await page.locator('.topbar .date-label span').innerText()).includes(plus7));
  await page.locator('.today-btn').click();
  await page.waitForTimeout(800);
  assert.equal((await visible()).join('|'), thisWeek);
});

test('ボタンを押した時に縮む（タップでも）', async () => {
  const fab = page.locator('.fab');
  const style = () => fab.evaluate((el) => `${getComputedStyle(el).transform} / ${getComputedStyle(el).opacity}`);
  const rest = await style();
  const box = await fab.boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(40);
  const pressed = await style();
  assert.ok(pressed !== rest && pressed.includes('0.9'), `${rest} → ${pressed}`);
  await page.waitForSelector('.sheet');
  await closeSheet(page);
});

test('PC 幅では横に合計が出る', async () => {
  const pc = await app.newPage(PC, 'pc');
  await pc.goto(server.url);
  await pc.waitForSelector('.side-panel');
  assert.equal(await pc.locator('svg.clock').isVisible(), true);
});

test('画面のエラーが出ていない', () => {
  assert.deepEqual(app.errors, []);
});
