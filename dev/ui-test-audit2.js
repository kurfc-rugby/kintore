// 2回目の監査（2026-12-05〜06）で直した画面の所のテスト。
//   SETLOG=1 TODAY=2026-11-19 node dev/server.js 8768 を動かしてから:
//   NODE_PATH=... CHROME=... node dev/ui-test-audit2.js
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8768/';
let pass = 0, fail = 0;
const failed = [], errors = [];
function ok(cond, label) { if (cond) { pass++; console.log('  ✓ ' + label); } else { fail++; failed.push(label); console.log('  ✗ ' + label); } }
const post = (b) => fetch(BASE + 'exec', { method: 'POST', body: JSON.stringify(b) }).then((r) => r.json());

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
  await require('./ui-clock').fixClock(browser, BASE);
  const st0 = await post({ op: 'state' });
  const pid = (name) => st0.people.find((p) => p.name === name).id;
  const today = st0.today;
  const admin = (await post({ op: 'login', memberId: pid('管理 太郎'), pin: 'test-admin-1' })).token;
  /** 選手は API で登録してから、トークンを入れた画面を開く（ログインの画面は ui-test-setlog で確かめている） */
  const token = async (name, pin) => {
    const r = await post({ op: 'register', memberId: pid(name), pin, deviceName: 'test' });
    return r.token || (await post({ op: 'login', memberId: pid(name), pin })).token;
  };
  /** o.vp：画面の大きさ・o.size：文字の大きさ・o.dialog：確認のダイアログの扱い（既定は「はい」） */
  const open = async (tok, o) => {
    o = o || {};
    const c = await browser.newContext({ viewport: o.vp || { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await c.addInitScript((a) => {
      if (sessionStorage.getItem('__i')) return;
      sessionStorage.setItem('__i', '1');
      const P = 'kintoreTest.';
      if (a.t) localStorage.setItem(P + 'token', JSON.stringify(a.t));
      ['iconAsk', 'setupDone'].forEach((k) => localStorage.setItem(P + k, '1'));
      localStorage.setItem(P + 'guided', '2'); localStorage.setItem(P + 'newsSeen', '99');
      ['member', 'manager', 'leader', 'admin'].forEach((k) => localStorage.setItem(P + 'tourAsk:' + k, '1'));
      if (a.size) localStorage.setItem(P + 'size', JSON.stringify(a.size));
    }, { t: tok, size: o.size || '' });
    const p = await c.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.dialogs = [];
    p.on('dialog', (d) => { p.dialogs.push(d.message()); if (p.dismissNext) { p.dismissNext = false; d.dismiss(); } else d.accept(); });
    await p.goto(BASE + (o.hash || '')); await p.waitForSelector('#main, .boot.pin-gate', { timeout: 15000 }); await p.waitForTimeout(1200);
    return { c, p };
  };
  const go = async (p, hash, ms) => { await p.evaluate((h) => { location.hash = h; }, hash); await p.waitForTimeout(ms || 700); };

  console.log('■ B-002：ログアウトの前に確かめる（送れていない動画・入れかけのやったメニューがあるときは、消えることを知らせる）');
  {
    const t = await token('石川 大地', 'ishi-pin-1');
    const { c, p } = await open(t);
    await go(p, '#settings');
    await p.evaluate(() => { localStorage.setItem('kintoreTest.wkDraft', JSON.stringify({ d: '2026-11-19', items: [{ n: 'ベンチプレス' }] })); });
    p.dismissNext = true;
    await p.click('[data-act="logout"]'); await p.waitForTimeout(600);
    const m1 = p.dialogs.pop() || '';
    ok(/入れかけのやったメニューがあります/.test(m1) && /消え/.test(m1) && await p.locator('.login-gate').count() === 0, '入れかけのやったメニューがあると、消えることを知らせる。「キャンセル」ならログアウトしない（' + m1.replace(/\s+/g, ' ').slice(0, 60) + '）');
    await p.evaluate(() => { localStorage.removeItem('kintoreTest.wkDraft'); });
    await p.click('[data-act="logout"]'); await p.waitForSelector('.login-gate', { timeout: 8000 }).catch(() => {});
    const m2 = p.dialogs.pop() || '';
    ok(m2 === 'ログアウトしますか？' && await p.locator('.login-gate').count() === 1, '何も残っていないときは「ログアウトしますか？」だけ。「OK」でログアウトする');
    await c.close();
  }

  console.log('■ F-010：種目辞典が読めないとき、「読み込んでいます…」のまま止まらず［もう一度］が出る');
  {
    const t = await token('森 健太', 'mori-pin-1');
    const { c, p } = await open(t);
    let block = true;
    await c.route(/media\/exdict\.json/, (r) => (block ? r.abort() : r.continue()));
    await go(p, '#exlist', 1500);
    const txt = await p.locator('#main').innerText().catch(() => '');
    ok(/種目辞典を読み込めませんでした/.test(txt) && await p.locator('[data-act="dict-retry"]').count() === 1, '読めなかったと出て、［もう一度］がある');
    block = false;
    await p.click('[data-act="dict-retry"]'); await p.waitForTimeout(1800);
    ok(await p.locator('#main .exlib li').count() > 10 && !/読み込めませんでした/.test(await p.locator('#main').innerText()), '［もう一度］で読み直して、一覧が出る');
    await c.close();
  }

  console.log('■ B-009：ランキングの「順位／マックス／分析」はどの表示でもいちばん上');
  {
    const t = await token('森 健太', 'mori-pin-1');
    const { c, p } = await open(t, { hash: '#rank' });
    const y = async () => p.evaluate(() => { const s = document.querySelector('[data-act="rank-tab"]'); return s ? Math.round(s.getBoundingClientRect().top + scrollY) : -1; });
    const y1 = await y();
    const pbarBelow = await p.evaluate(() => { const s = document.querySelector('[data-act="rank-tab"]'), b = document.querySelector('#main .pbar'); return !!(s && b && b.getBoundingClientRect().top > s.getBoundingClientRect().top); });
    await p.click('[data-act="rank-tab"][data-v="max"]'); await p.waitForTimeout(600);
    const y2 = await y();
    ok(y1 > 0 && y1 === y2 && pbarBelow, '切り替えは期間のバーより上で、「マックス」にしても位置が変わらない（' + y1 + '→' + y2 + '）');
    ok(await p.locator('#main .seg.small[aria-label="グループ"] [data-act="max-grp"]').count() === 3, 'マックスの「全体・FW・BK」は、順位と同じ小さい切り替え');
    await c.close();
  }

  console.log('■ B-015：設定の「画面の明るさ」「文字の大きさ」は、どちらも見出しの下に同じ形で');
  {
    const t = await token('森 健太', 'mori-pin-1');
    const { c, p } = await open(t, { hash: '#settings' });
    const r = await p.evaluate(() => Array.from(document.querySelectorAll('.prefrow.stack')).map((x) => { const s = x.querySelector('.seg').getBoundingClientRect(), h = x.querySelector('span').getBoundingClientRect(); return { left: Math.round(s.left), below: s.top >= h.bottom - 1, w: Math.round(s.width) }; }));
    ok(r.length === 2 && r.every((x) => x.below) && r[0].left === r[1].left && r[0].w === r[1].w, '2つとも見出しの下・左端と幅がそろう（' + JSON.stringify(r) + '）');
    await c.close();
  }

  console.log('■ B-013・B-005：幅320px・文字「特大」でも、画面が横にずれない');
  {
    const t = await token('森 健太', 'mori-pin-1');
    const ad = await open(admin, { vp: { width: 320, height: 640 }, size: 'xl' });
    const pl = await open(t, { vp: { width: 320, height: 640 }, size: 'xl' });
    const wide = async (p) => p.evaluate(() => Math.round(document.documentElement.scrollWidth - window.innerWidth));
    const bad = [];
    for (const [who, x, hash, prep] of [['管理者', ad, '#home'], ['管理者', ad, '#menus'], ['管理者', ad, '#clips'], ['管理者', ad, '#exlist'], ['管理者', ad, '#settings'], ['管理者', ad, '#archive'],
      ['管理者', ad, '#rank', async (p) => { await p.click('[data-act="rank-tab"][data-v="max"]'); }], ['選手', pl, '#home'], ['選手', pl, '#settings'], ['選手', pl, '#help']]) {
      await go(x.p, hash, 1200);
      if (prep) { await prep(x.p); await x.p.waitForTimeout(700); }
      const w = await wide(x.p);
      if (w > 1) bad.push(who + hash + '（' + w + 'px）');
    }
    ok(!bad.length, '横にはみ出す画面がない' + (bad.length ? '：' + bad.join('・') : ''));
    await ad.c.close(); await pl.c.close();
  }

  console.log('■ D-002：最初の暗証番号のままだと、変更の画面だけが出る');
  {
    const tp = await post({ op: 'resetPin', token: admin, id: pid('マネ 花子') });
    const lg = await post({ op: 'login', memberId: pid('マネ 花子'), pin: tp.tempPin });
    const { c, p } = await open(lg.token);
    await p.waitForTimeout(800);
    const txt = await p.locator('#app').innerText().catch(() => '');
    ok(await p.locator('.boot.pin-gate').count() === 1 && await p.locator('.board, .nav').count() === 0 && !/前田 剛|森 健太/.test(txt), 'ほかの画面（ランキング・部員の名前）は出ない');
    ok(await p.locator('#sheet-root form[data-form="pin"]').count() === 1, '暗証番号を変える画面が開いている');
    await p.fill('#sheet-root form[data-form="pin"] input[name="oldPin"]', tp.tempPin).catch(() => {});
    await p.fill('#sheet-root form[data-form="pin"] input[name="newPin"]', 'test-mgr-09');
    await p.fill('#sheet-root form[data-form="pin"] input[name="newPin2"]', 'test-mgr-09').catch(() => {});
    await p.click('#sheet-root form[data-form="pin"] button[type="submit"]'); await p.waitForTimeout(2500);
    ok(await p.locator('.boot.pin-gate').count() === 0 && await p.locator('.nav').count() === 1, '変えると、ふつうに使える');
    await c.close();
  }

  console.log('■ A-004：マックスは、その日の記録があれば今の値を出して直す（空にした種目は消える）');
  {
    const t = await token('石川 大地', 'ishi-pin-1');
    const me = pid('石川 大地'), d = '2026-11-18';
    await post({ op: 'saveMax', token: t, rows: [{ memberId: me, date: d, sq: '150', note: 'ベルト' }] });
    const { c, p } = await open(t, { hash: '#member/' + me });
    await p.click('[data-act="member-tab"][data-v="body"]').catch(() => {}); await p.waitForTimeout(500);
    await p.click('#main [data-act="max-new"]'); await p.waitForSelector('form[data-form="max1"]');
    const f = 'form[data-form="max1"] ';
    ok(await p.inputValue(f + 'input[name="sq"]') === '' && await p.inputValue(f + 'input[name="replace"]') === '', '今日（記録なし）は空で開く');
    await p.fill(f + 'input[name="date"]', d); await p.dispatchEvent(f + 'input[name="date"]', 'change'); await p.waitForTimeout(300);
    ok(await p.inputValue(f + 'input[name="sq"]') === '150' && await p.inputValue(f + 'input[name="note"]') === 'ベルト' && await p.inputValue(f + 'input[name="replace"]') === '1', '記録のある日にすると、その日の値とメモが出る');
    await p.fill(f + 'input[name="bp"]', '100');
    await p.click(f + 'button[type="submit"]'); await p.waitForTimeout(1500);
    let x = (await post({ op: 'state', token: t })).maxes.find((y) => y[1] === me && y[2] === d);
    ok(x && x[3] === 100 && x[4] === 150 && x[6] === 'ベルト', 'ベンチを足して保存：スクワットとメモは残る（' + JSON.stringify(x && x.slice(3, 7)) + '）');
    await p.click('#main [data-act="max-new"]'); await p.waitForSelector('form[data-form="max1"]');
    await p.fill(f + 'input[name="date"]', d); await p.dispatchEvent(f + 'input[name="date"]', 'change'); await p.waitForTimeout(300);
    await p.fill(f + 'input[name="sq"]', '');
    await p.click(f + 'button[type="submit"]'); await p.waitForTimeout(1500);
    x = (await post({ op: 'state', token: t })).maxes.find((y) => y[1] === me && y[2] === d);
    ok(x && x[3] === 100 && x[4] === null, '画面で空にした種目は消える（' + JSON.stringify(x && x.slice(3, 7)) + '）');
    await c.close();
  }

  console.log('■ F-002：7日より前の「動画でついた記録」も、記録の画面で外せない（state の動画は7日分）');
  {
    const who = '小川 陽向', t = await token(who, 'ogawa-pin-1'), mid = pid(who);
    const shift = (n) => fetch(BASE + '__shift?days=' + n).then((r) => r.json());
    const s1 = await shift(-9);
    const now = (await fetch(BASE + '__now').then((r) => r.json())).now;
    const at = new Date(now + 9 * 3600000 - 60000).toISOString().replace('T', ' ').slice(0, 19);
    const code = (await post({ op: 'state', token: t })).clipCode;
    const up = await post({ op: 'clipUpload', token: t, mime: 'video/mp4', data: Buffer.from('fake-video-' + 'x'.repeat(2000)).toString('base64'), thumb: Buffer.from('fake-jpeg').toString('base64'), recordedAt: at, code });
    await post({ op: 'state', token: admin });
    const s2 = await shift(9);
    ok(s1.today === '2026-11-10' && s2.today === '2026-11-19' && up.ok, '9日前（11/10）に動画を出した（' + s1.today + '・' + (up.error || 'ok') + '）');
    const st = await post({ op: 'state', token: admin });
    ok(!(st.clips || []).some((c) => c.d === '2026-11-10') && (st.clipDays || []).indexOf(mid + '|2026-11-10') >= 0, 'state に 11/10 の動画は入らず、印（clipDays）で届く');
    const { c, p } = await open(admin, { hash: '#record' });
    await p.click('[data-act="rec-more"]'); await p.click('[data-act="week-open"]'); await p.waitForSelector('.wkbox');
    await p.click('[data-act="week-move"][data-v="-1"]'); await p.waitForTimeout(500);
    const cell = await p.evaluate((name) => {
      const tr = Array.from(document.querySelectorAll('.wkbox tr')).find((x) => (x.querySelector('th b') || {}).textContent === name);
      if (!tr) return 'no-row';
      const ths = Array.from(document.querySelectorAll('.wkbox thead th')).map((x) => x.textContent);
      const i = ths.findIndex((x) => /10$/.test(x.trim())); // 見出しは「火10」の形（前の週は 11/9〜11/15）
      const td = tr.querySelectorAll('td')[i - 1];
      return td ? (td.querySelector('.locked') ? td.querySelector('.locked').getAttribute('title') : td.innerHTML.slice(0, 60)) : 'no-cell ' + i;
    }, who);
    ok(cell === '動画でついた記録', '1週間まとめて記録の 11/10：動画でついた記録で外せない（' + cell + '）');
    await c.close();
  }

  await browser.close();
  console.log('\n画面のエラー：' + (errors.length ? errors.join(' / ') : 'なし'));
  ok(!errors.length, '画面のエラー（pageerror）が出ない');
  console.log('\n==============================');
  console.log('合格 ' + pass + ' / 不合格 ' + fail);
  if (fail) { console.log('不合格：\n- ' + failed.join('\n- ')); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
