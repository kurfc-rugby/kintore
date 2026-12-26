// 操作のしやすさ（2.33.0）の画面テスト：「戻る」・見ていた場所・入れかけを残す・やったメニュー・動画を続けて見る・幹部と部員の画面
//   TODAY=2026-11-19 SETLOG=1 node dev/server.js 8772 を動かしてから:
//   NODE_PATH=... CHROME=... [ONLY=back,scroll,keep,wk,clips,staff,own,look] node dev/ui-test-nav.js [写真を出すフォルダ]
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.BASE || 'http://localhost:8772/';
const SHOT = process.argv[2] || '';
const only = (process.env.ONLY || '').split(',').filter(Boolean);
const want = (k) => !only.length || only.includes(k);
let pass = 0, fail = 0;
const failed = [], errors = [];
function ok(cond, label, more) { if (cond) { pass++; console.log('  ✓ ' + label); } else { fail++; failed.push(label); console.log('  ✗ ' + label + (more === undefined ? '' : '　→ ' + JSON.stringify(more))); } }
const call = (o) => fetch(BASE + 'exec', { method: 'POST', body: JSON.stringify(Object.assign({ device: 'abcdef0123456789abcd' }, o)) }).then((r) => r.json());
const must = async (o) => { const r = await call(o); if (!r.ok) throw new Error(o.op + ' ' + JSON.stringify(r).slice(0, 300)); return r; };
const get = (u) => fetch(BASE + u).then((r) => r.json());
const flat = (t) => String(t || '').replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();
const jst = (ms) => new Date(ms + 9 * 3600000).toISOString().replace('T', ' ').slice(0, 19);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');

(async () => {
  const ARGS = ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ARGS });
  await require('./ui-clock').fixClock(b, BASE);
  const st0 = await call({ op: 'state' }), id = {}; st0.people.forEach((p) => { id[p.name] = p.id; });
  const PIN = { '管理 太郎': 'test-admin-1', '前田 剛': 'test-lead-1', 'マネ 花子': 'test-mgr-01' };
  const P = ['石川 大地', '森 健太', '岡本 蓮', '藤井 翔', '中野 悠', '小川 陽向', '坂本 大和', '長谷川 湊', '西村 陸', '村上 樹', '近藤 蒼', '青木 律'];
  P.forEach((n, i) => { PIN[n] = 'nav-pin-0' + (10 + i); });
  for (const n of P) await must({ op: 'register', memberId: id[n], pin: PIN[n], deviceName: 'Android' });
  const T = {}; for (const n of Object.keys(PIN)) T[n] = (await must({ op: 'login', memberId: id[n], pin: PIN[n] })).token;
  const A = T['管理 太郎'], today = (await call({ op: 'state', token: A })).today, day = (n) => new Date(Date.parse(today + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const upload = async (n, minAgo, daysAgo) => {
    if (daysAgo) await get('__shift?days=' + -daysAgo);
    const now = (await get('__now')).now, s = await call({ op: 'state', token: T[n] });
    const r = await call({ op: 'clipUpload', token: T[n], mime: 'video/mp4', data: Buffer.from('video-' + n + '-' + 'x'.repeat(900)).toString('base64'), thumb: JPG, recordedAt: jst(now - (minAgo || 5) * 60000), code: s.clipCode });
    if (daysAgo) await get('__shift?days=' + daysAgo);
    if (!r.ok) throw new Error('clipUpload ' + n + ' ' + JSON.stringify(r)); return r.clip;
  };
  const shot = async (p, name) => { if (SHOT) { fs.mkdirSync(SHOT, { recursive: true }); await p.screenshot({ path: SHOT + '/nav-' + name + '.png' }); } };

  /** その人で開く。motion：動きを減らす設定にしない（ふだんの動き）・hash：開くアドレス */
  async function open(name, o) {
    o = o || {};
    const ctx = await b.newContext({ viewport: o.vp || { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: !o.pc, hasTouch: !o.pc, reducedMotion: o.motion ? 'no-preference' : 'reduce', locale: 'ja-JP', timezoneId: 'Asia/Tokyo', permissions: ['camera'], serviceWorkers: 'block' });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com|youtube|instagram|accounts\.google|gvt1/, (r) => r.abort());
    await ctx.addInitScript(([tk, keep]) => {
      if (localStorage.getItem('kintoreTest.guided')) return;
      const set = (k, v) => localStorage.setItem('kintoreTest.' + k, JSON.stringify(v));
      set('token', tk); set('gateOff', 1); set('guided', 9); set('newsSeen', 99); set('iconAsk', 1); set('setupDone', 1); set('kcSeen', 1);
      ['manager', 'leader', 'admin', 'member', 'all'].forEach((x) => set('tourAsk:' + x, 1));
      (keep || []).forEach((k) => localStorage.removeItem('kintoreTest.' + k));
    }, [T[name], o.unseen]);
    const p = await ctx.newPage(); p.setDefaultTimeout(9000);
    p.on('pageerror', (e) => errors.push(name + '：' + e.message));
    p.asked = []; p.say = true; p.on('dialog', (d) => { p.asked.push(d.message()); if (p.say) d.accept(); else d.dismiss(); });
    p.ops = []; p.hook = {}; p.down = false;
    await p.route(BASE + 'exec', async (route) => {
      let q = {}; try { q = JSON.parse(route.request().postData() || '{}'); } catch (e) { /* noop */ }
      p.ops.push(q);
      try {
        if (p.down) { await route.abort('internetdisconnected'); return; }
        const h = p.hook[q.op];
        if (h && await h(route, q)) return;
        await route.continue();
      } catch (e) { /* 画面が通信をやめた */ }
    });
    await p.goto(BASE + (o.hash || '')); await p.waitForSelector('.nav', { timeout: 20000 }); await p.waitForTimeout(o.ms || 1400);
    return p;
  }
  const act = (p, a, d) => p.evaluate(([x, y]) => { const e = document.createElement('button'); e.dataset.act = x; Object.assign(e.dataset, y || {}); e.hidden = true; document.body.appendChild(e); e.click(); e.remove(); }, [a, d]);
  const go = async (p, h, ms) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(ms || 700); };
  const title = (p) => p.evaluate(() => { const h = document.querySelector('#sheet-root .sheet-h h2'); return h ? h.innerText : ''; });
  const at = (p) => p.evaluate(() => ({ h: location.hash || '#home', i: (history.state || {}).i, ov: (history.state || {}).ov, y: Math.round(scrollY) }));
  const back = async (p, ms) => { await p.goBack().catch(() => {}); await p.waitForTimeout(ms || 500); };
  const val = (p, s) => p.evaluate((q) => { const e = document.querySelector(q); return e ? (e.type === 'checkbox' || e.type === 'radio' ? e.checked : e.value) : null; }, s);
  const toastText = (p) => p.evaluate(() => document.querySelector('#toast-root').innerText);
  const text = (p, s) => p.evaluate((q) => { const e = document.querySelector(q); return e ? e.innerText : ''; }, s).then(flat);
  const closeX = async (p) => { await p.click('#sheet-root .xbtn'); await p.waitForTimeout(350); };
  /** 指で払う（CDP の本物のタッチ） */
  async function swipe(p, sel, dx, dy) {
    const c = p.cdp || (p.cdp = await p.context().newCDPSession(p)), r = await p.locator(sel).first().boundingBox();
    const x = r.x + r.width / 2, y = r.y + r.height / 2, pt = (k) => [{ x: x + dx * k, y: y + (dy || 0) * k }];
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(0) });
    for (let k = 1; k <= 6; k++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(k / 6) }); await p.waitForTimeout(16); }
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await p.waitForTimeout(450);
  }

  // 動画：今日5本・昨日2本
  const clipA = {};
  for (const [n, m] of [['石川 大地', 50], ['森 健太', 40], ['岡本 蓮', 30], ['藤井 翔', 20], ['中野 悠', 10]]) clipA[n] = await upload(n, m);
  await upload('石川 大地', 30, 1); await upload('森 健太', 20, 1);
  // メニュー：今日の FW と BK（作る順は BK が先）
  await must({ op: 'saveMenu', token: A, menu: { date: today, group: 'BK', title: 'BKの日', content: 'ランジ', detail: '', note: '' } });
  await must({ op: 'saveMenu', token: A, menu: { date: today, group: 'FW', title: 'FWの日', content: 'スクワット\nデッドリフト', detail: '5回×5セット', note: '' } });
  for (let k = 1; k <= 9; k++) await must({ op: 'saveMenu', token: A, menu: { date: day(k), group: 'ALL', title: '全体 ' + k, content: 'ベンチプレス', detail: '', note: '' } });

  if (want('back')) {
    console.log('■ 1 「戻る」は、開いているものだけを閉じる');
    let p = await open('石川 大地', { motion: 1 });
    await p.click('.nav a[href="#members"]'); await p.waitForTimeout(700); await p.click('.nav a[href="#home"]'); await p.waitForTimeout(800);
    await act(p, 'wk-open', {}); await p.waitForTimeout(700);
    ok(/やったメニュー/.test(await title(p)), 'やったメニューを開いた');
    await back(p); let s = await at(p);
    ok(!(await title(p)) && s.h === '#home' && await p.evaluate(() => !!document.querySelector('.view-home')), '「戻る」で、入力画面だけが閉じて、うしろの画面はそのまま', s);
    await act(p, 'exreq-new', {}); await p.waitForTimeout(400); await closeX(p); s = await at(p);
    ok(s.ov === 0 && s.h === '#home', '×で閉じると、足した1歩も戻しておく', s);
    await back(p, 900); s = await at(p);
    ok(s.h === '#members', 'そのあとの「戻る」は、1回で前の画面へ', s);
    await go(p, '#home'); await p.click('.home-clips .clip-card'); await p.waitForTimeout(600);
    await p.click('.clip-who a'); await p.waitForTimeout(1000); s = await at(p);
    ok(/^#member\//.test(s.h) && !(await title(p)), 'シートの中のリンクで、部員のページへ', s);
    await back(p, 1000); s = await at(p);
    ok(s.h === '#home' && s.ov === 0 && !(await title(p)), '「戻る」で元の画面へ（閉じたシートの分は飛ばす）', s);
    await back(p, 900); s = await at(p);
    ok(s.h === '#members', 'もう一度の「戻る」で、その前の画面へ', s);
    // 閉じてすぐ、ほかの画面へ移る
    await act(p, 'fb-open', {}); await p.waitForTimeout(400);
    await p.evaluate(() => { document.querySelector('#sheet-root .xbtn').click(); setTimeout(() => { document.querySelector('.nav a[href="#rank"]').click(); }, 95); }); await p.waitForTimeout(1300); s = await at(p);
    ok(s.h === '#rank' && await p.evaluate(() => !!document.querySelector('.view-rank')), '閉じた直後にほかの画面へ移っても、引き戻されない', s);
    // 同じタブ
    await p.evaluate(() => window.scrollTo(0, 400)); await p.waitForTimeout(150); const i0 = (await at(p)).i; await p.click('.nav a[href="#rank"]'); await p.waitForTimeout(900); s = await at(p);
    ok(s.y < 3 && s.i === i0, '今いるタブをもう一度押すと、いちばん上へ（履歴は増えない）', s);
    // 全画面の動画
    await go(p, '#help'); await p.click('[data-act="video-open"]'); await p.waitForTimeout(500);
    await back(p); s = await at(p);
    ok(!(await p.$('.vplayer')) && s.h === '#help', '使い方の動画：「戻る」で動画だけ閉じる', s);
    await p.click('[data-act="video-open"]'); await p.waitForTimeout(400); await p.click('.vp-x'); await p.waitForTimeout(700); s = await at(p);
    ok(!(await p.$('.vplayer')) && s.ov === 0, '使い方の動画：×で閉じても、履歴は元どおり', s);
    // 種目の候補
    await go(p, '#home'); await act(p, 'wk-open', {}); await p.waitForTimeout(700); await p.click('#sheet-root .wk-n'); await p.waitForTimeout(400);
    ok(await p.evaluate(() => !document.querySelector('#sheet-root .exs').hidden), '種目の候補が出た');
    await back(p); ok(/やったメニュー/.test(await title(p)) && await p.evaluate(() => document.querySelector('#sheet-root .exs').hidden), '種目の候補が出ているときは、候補だけ閉じる');
    await closeX(p);
    // カメラ
    const q = await open('近藤 蒼'); await q.click('.home-clips .cam-cta'); await q.waitForSelector('.cam'); await q.waitForTimeout(900);
    await back(q); s = await at(q); ok(!(await q.$('.cam')) && s.h === '#home', 'カメラ：「戻る」でカメラだけ閉じる', s);
    await q.click('.home-clips .cam-cta'); await q.waitForSelector('.cam'); await q.waitForTimeout(1000); await q.click('[data-act="cam-shoot"]'); await q.waitForSelector('[data-act="cam-send"]', { timeout: 12000 }); await q.waitForTimeout(300);
    q.say = false; q.asked.length = 0; await back(q); ok(!!(await q.$('.cam')) && /送らずに閉じますか/.test(q.asked.join()), 'カメラ：撮った動画があるときは聞く（「キャンセル」なら閉じない）', q.asked);
    q.say = true; await q.click('.cam-stage'); await back(q); ok(!(await q.$('.cam')), 'カメラ：「OK」なら閉じる'); await q.context().close();
    // 紹介・お知らせ
    await p.evaluate(() => window.__guideOpen(0)); await p.waitForTimeout(300); await p.click('#guide-root .guide h2');
    const g0 = await text(p, '#guide-root h2'); if (await p.$('#guide-root [data-act="guide-next"]') && !(await p.evaluate(() => /画面で案内/.test(document.querySelector('#guide-root [data-act="guide-next"]').innerText)))) {
      await p.click('#guide-root [data-act="guide-next"]'); await p.waitForTimeout(300); await back(p); ok(await text(p, '#guide-root h2') === g0, '紹介：「戻る」で前の1枚へ', [g0, await text(p, '#guide-root h2')]);
    }
    await p.click('#guide-root .guide h2'); await back(p); ok(!(await p.$('#guide-root .guide')), '紹介：1枚目では閉じる');
    await p.evaluate(() => window.__news()); await p.waitForTimeout(300); await p.click('#guide-root .guide h2'); await back(p); ok(!(await p.$('#guide-root .guide')) && (await at(p)).h === '#home', 'アップデート情報：「戻る」で閉じる');
    // 前の画面がないとき（通知から開いた）
    const r = await open('石川 大地', { hash: '#member/' + id['森 健太'] }); await act(r, 'fb-open', {}); await r.waitForTimeout(400); await closeX(r); await r.waitForTimeout(400);
    await r.click('.profile .back'); await r.waitForTimeout(900); ok((await at(r)).h === '#members', '通知から開いて前の画面がないとき、「＜」は部員の一覧へ（押しても動かない、にならない）', await at(r)); await r.context().close();
    // 開いたまま再読み込み
    await act(p, 'exreq-new', {}); await p.waitForTimeout(400); await p.reload(); await p.waitForSelector('.nav'); await p.waitForTimeout(1600); s = await at(p);
    ok(s.ov === 0, '開いたまま読み込み直しても、履歴に余りが残らない', s); await p.context().close();
    // 記録の画面（保存していない）
    const m = await open('管理 太郎', { hash: '#home' }); await m.click('.nav a[href="#record"]'); await m.waitForTimeout(700); await m.click('[data-act="rec-toggle"]'); await m.waitForTimeout(200); m.say = false; await back(m, 700); s = await at(m);
    ok(s.h === '#record' && m.asked.length === 1 && await m.evaluate(() => !!document.querySelector('.rec-row.changed')), '記録の途中の「戻る」：やめると、そのまま続けられる', [s, m.asked]);
    m.say = true; await m.context().close();
  }

  if (want('ai')) {
    console.log('■ 1 AI の画面の「戻る」');
    await must({ op: 'aiSettings', token: A, save: true, on: true, key: 'AIzaUITESTKEY0000000000000000demo', perDay: '', staffPerDay: '', files: true });
    const p = await open('石川 大地');
    if (await p.$('.top-ai')) {
      await p.click('.top-ai'); await p.waitForTimeout(500); await p.click('[data-act="ai-hist"]'); await p.waitForTimeout(800);
      await back(p); ok(/AI/.test(await title(p)) && !!(await p.$('[data-act="ai-hist"]')), 'AI：「これまでの会話」から「戻る」で会話へ');
      await back(p); ok(!(await title(p)) && (await at(p)).h === '#home', 'AI：もう一度で閉じる');
      await p.click('.top-ai'); await p.waitForTimeout(500); await p.fill('#sheet-root textarea', '途中まで書いた質問'); await back(p); await p.click('.top-ai'); await p.waitForTimeout(500); ok(await val(p, '#sheet-root textarea') === '途中まで書いた質問', 'AI：書きかけの質問は、「戻る」で閉じても残っている', await val(p, '#sheet-root textarea')); await back(p);
    } else ok(false, 'AI がオン（この確かめの準備）');
    await p.context().close();
  }

  if (want('scroll')) {
    console.log('■ 2 一覧に戻ったら、見ていた場所');
    const p = await open('マネ 花子', { motion: 1 });
    for (const [h, y, link] of [['#members', 700, 'a[href^="#member/"]'], ['#rank', 420, '.rlist a[href^="#member/"]'], ['#cal', 300, '.matrix a[href^="#member/"]'], ['#home', 1200, 'a[href^="#member/"]'], ['#clips', 60, '']]) {
      await go(p, h, 900); if (h === '#clips') { await p.click('[data-act="clip-unit"][data-v="week"]'); await p.waitForTimeout(700); } await p.evaluate((v) => window.scrollTo(0, v), y); await p.waitForTimeout(200);
      const y0 = (await at(p)).y;
      if (link) await p.evaluate((q) => { const a = [...document.querySelectorAll('#main ' + q)].find((e) => { const r = e.getBoundingClientRect(); return r.height && r.top > 90 && r.bottom < innerHeight - 70; }); a.click(); }, link); else await p.click('.nav a[href="#members"]');
      await p.waitForTimeout(900); ok((await at(p)).y === 0, h + ' から進んだ先は上から', await at(p));
      await p.evaluate(() => window.scrollTo(0, 250)); await p.waitForTimeout(100);
      if (h === '#members' || h === '#rank') { await p.click('.profile .back', { force: true }).catch(() => {}); if ((await at(p)).h !== h) { await p.evaluate(() => document.querySelector('.profile .back').click()); } await p.waitForTimeout(1000); } else await back(p, 1000);
      const s = await at(p); ok(s.h === h && Math.abs(s.y - y0) < 3 && y0 > 20, h + ' に戻ると、見ていた場所（' + y0 + '）', s);
    }
    await p.click('.nav a[href="#members"]'); await p.waitForTimeout(800); ok((await at(p)).y === 0, 'タブを押して開いたときは、いつも上から');
    await p.context().close();
  }

  if (want('keep')) {
    console.log('■ 3 入れかけを15分残す');
    const p = await open('石川 大地');
    const exreq = async () => { await act(p, 'exreq-new', {}); await p.waitForTimeout(350); };
    const fill = async (t) => { await p.fill('#sheet-root input[name="note"]', t); await p.selectOption('#sheet-root select[name="reason"]', '試験'); };
    const kept = async (t) => (await val(p, '#sheet-root input[name="note"]')) === t && (await val(p, '#sheet-root select[name="reason"]')) === '試験' && !!(await p.$('#sheet-root .wk-restored'));
    const ways = { '外側を押す': async () => { await p.touchscreen.tap(195, 20); }, '「戻る」': async () => { await p.goBack(); }, '×': async () => { await p.click('#sheet-root .xbtn'); }, '「やめる」': async () => { await p.click('#sheet-root .actions [data-act="sheet-close"]'); },
      '下に引く': async () => { const r = await p.locator('#sheet-root .sheet-h').boundingBox(); await p.mouse.move(r.x + 120, r.y + 20); await p.mouse.down(); await p.mouse.move(r.x + 120, r.y + 120, { steps: 4 }); await p.mouse.move(r.x + 120, r.y + 320, { steps: 6 }); await p.mouse.up(); } };
    for (const k of Object.keys(ways)) {
      await exreq(); if (await p.$('#sheet-root .wk-restored')) await p.click('[data-act="form-reset"]');
      await fill('捻挫：' + k); await ways[k](); await p.waitForTimeout(450);
      const closed = !(await title(p)), told = /15分残しておきます/.test(await toastText(p)); await exreq();
      ok(closed && told && await kept('捻挫：' + k), k + 'で閉じても、開き直すと続きから', [closed, told, await val(p, '#sheet-root input[name="note"]')]); await closeX(p);
    }
    await exreq(); await p.click('[data-act="form-reset"]'); await p.waitForTimeout(200);
    ok(await val(p, '#sheet-root input[name="note"]') === '' && await val(p, '#sheet-root select[name="reason"]') === 'けが' && !(await p.$('#sheet-root .wk-restored')), '「捨てる」で、初めの中身に戻る'); await closeX(p); await exreq();
    ok(!(await p.$('#sheet-root .wk-restored')), '捨てたあとは、もう出ない'); await fill('古い'); await closeX(p);
    await p.evaluate(() => { const k = 'kintoreTest.formKeep', o = JSON.parse(sessionStorage.getItem(k)); Object.keys(o).forEach((x) => { o[x].t -= 16 * 60000; }); sessionStorage.setItem(k, JSON.stringify(o)); });
    await exreq(); ok(!(await p.$('#sheet-root .wk-restored')) && await val(p, '#sheet-root input[name="note"]') === '', '15分たったら戻さない');
    // 保存できたら残さない
    await fill('保存する'); await p.click('#sheet-root button[type="submit"]'); await p.waitForTimeout(1500); await exreq();
    ok(!(await p.$('#sheet-root .wk-restored')), '申し込めたら、残っていない'); await closeX(p);
    // 送っている途中で閉じた：できたら消す・できなかったら残す
    p.hook.feedback = async (route) => { await new Promise((k) => setTimeout(k, 900)); await route.continue(); return true; };
    await act(p, 'fb-open', {}); await p.waitForTimeout(350); await p.fill('#sheet-root textarea[name="text"]', '途中で閉じる'); await p.click('#sheet-root button[type="submit"]'); await p.waitForTimeout(150); await p.touchscreen.tap(195, 20); await p.waitForTimeout(1600);
    await act(p, 'fb-open', {}); await p.waitForTimeout(350); ok(await val(p, '#sheet-root textarea[name="text"]') === '', '送っている途中で閉じて、送れたときは、残さない');
    p.hook.feedback = async (route) => { await new Promise((k) => setTimeout(k, 500)); await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'too_many', message: '今日はもう送れません。' }) }); return true; };
    await p.fill('#sheet-root textarea[name="text"]', '送れない'); await p.click('#sheet-root button[type="submit"]'); await p.waitForTimeout(100); await p.touchscreen.tap(195, 20); await p.waitForTimeout(1200);
    await act(p, 'fb-open', {}); await p.waitForTimeout(350); ok(await val(p, '#sheet-root textarea[name="text"]') === '送れない', '送れなかったときは、残っている'); await closeX(p); delete p.hook.feedback;
    // 暗証番号は残さない
    await act(p, 'pin-change', {}); await p.waitForTimeout(350); await p.fill('#sheet-root input[name="oldPin"]', 'himitsu-111'); await p.fill('#sheet-root input[name="newPin"]', 'himitsu-222'); await closeX(p);
    ok(!/himitsu/.test(await p.evaluate(() => JSON.stringify(sessionStorage) + JSON.stringify(localStorage))), '暗証番号は、端末に残さない'); await act(p, 'pin-change', {}); await p.waitForTimeout(300); ok(await val(p, '#sheet-root input[name="oldPin"]') === '', '暗証番号の画面は、いつも空から'); await closeX(p);
    // ログアウトしたら消す
    await exreq(); await fill('ログアウト'); await closeX(p); await act(p, 'logout', {}); await p.waitForTimeout(1500); ok(!(await p.evaluate(() => sessionStorage.getItem('kintoreTest.formKeep'))), 'ログアウトすると消える'); await p.context().close(); T['石川 大地'] = (await must({ op: 'login', memberId: id['石川 大地'], pin: PIN['石川 大地'] })).token;
    // 幹部の入力画面
    const q = await open('管理 太郎', { hash: '#members' });
    const forms = [
      ['体重をまとめて', 'body-bulk', {}, '#sheet-root .bulk-r:nth-child(4) input', '88.5'], ['マックスをまとめて', 'max-bulk', {}, '#sheet-root .bulk-r:nth-child(3) input', '100'],
      ['メニューを作成', 'menu-new', {}, '#sheet-root textarea[name="content"]', 'スクワット 5×5'], ['型を作る', 'tpl-new', {}, '#sheet-root input[name="title"]', '月曜の型'], ['種目を登録', 'ex-new', {}, '#sheet-root input[name="name"]', '部のスレッド'],
      ['免除を追加', 'exempt-new', { id: id['岡本 蓮'] }, '#sheet-root input[name="note"]', '全治1週間'], ['ポジションをまとめて', 'bulk-open', {}, '#sheet-root .bulk-r:nth-child(3) input[type="text"]', 'LO'], ['マックス', 'max-new', { id: id['岡本 蓮'] }, '#sheet-root input[name="sq"]', '150'],
      ['体重（1人）', 'body-new', { id: id['岡本 蓮'] }, '#sheet-root input[name="weight"]', '91.2'], ['部員を編集', 'member-edit', { id: id['岡本 蓮'] }, '#sheet-root input[name="start"]', '2026-04-01'], ['重さの目安', 'lifts-open', {}, '#sheet-root input[name="ln"]', 'パワークリーン'], ['一覧を貼り付け', 'member-import', {}, '#sheet-root textarea[name="rows"]', '山田 太郎, PR']];
    for (const [n, a, d, s, v] of forms) {
      await act(q, a, d); await q.waitForTimeout(450); if (a === 'member-edit') await q.evaluate(() => { document.querySelector('#sheet-root details.adv').open = true; });
      await q.fill(s, v); await q.keyboard.press('Escape'); await q.waitForTimeout(300); if (await title(q)) await closeX(q);
      await act(q, a, d); await q.waitForTimeout(450); ok(await val(q, s) === v && !!(await q.$('#sheet-root .wk-restored')), n + '：続きから入れられる', await val(q, s)); await closeX(q);
    }
    await act(q, 'body-new', { id: id['藤井 翔'] }); await q.waitForTimeout(350); ok(!(await q.$('#sheet-root .wk-restored')), 'ほかの人の画面には出ない'); await closeX(q);
    // 開いている間に、ほかの人が先に直したら、古い入れかけで上書きしない
    await must({ op: 'saveMax', token: T['マネ 花子'], rows: [{ memberId: id['岡本 蓮'], date: today, bp: '95', sq: '', dl: '', note: '' }] }); await act(q, 'reload', {}); await q.waitForTimeout(1200);
    await act(q, 'max-new', { id: id['岡本 蓮'] }); await q.waitForTimeout(400); ok(!(await q.$('#sheet-root .wk-restored')) && await val(q, '#sheet-root input[name="bp"]') === '95', 'ほかの人が先に入れていたら、今の値を出す（古い入れかけは戻さない）', await val(q, '#sheet-root input[name="bp"]')); await closeX(q);
    await q.context().close();
  }

  if (want('wk')) {
    console.log('■ 4・5・12・17 入力のしやすさ');
    let p = await open('岡本 蓮');
    const wk = async (d) => { await act(p, 'wk-open', d ? { d: d } : {}); await p.waitForSelector('#sheet-root .wk-ex'); await p.waitForTimeout(300); };
    const rows = () => p.evaluate(() => [...document.querySelectorAll('#sheet-root .wk-ex')].map((c) => c.querySelector('.wk-n').value + ':' + [...c.querySelectorAll('.wk-set')].map((r) => r.querySelector('[name=w]').value + 'x' + r.querySelector('[name=r]').value).join(',')).join(' / '));
    await wk(); await p.fill('#sheet-root .wk-n', 'ベンチプレス'); await p.keyboard.press('Enter'); await p.waitForTimeout(150);
    const W = p.locator('#sheet-root input[name="w"]'), R = p.locator('#sheet-root input[name="r"]');
    for (let i = 0; i < 3; i++) { await W.nth(i).fill(String(60 + i * 5)); await R.nth(i).fill('8'); }
    await W.nth(1).tap(); await p.waitForTimeout(120); await p.keyboard.type('70'); ok(await W.nth(1).inputValue() === '70', '数字の欄：押してそのまま打つと、打ち直せる（前は 6570 になった）', await W.nth(1).inputValue());
    // 元に戻す
    await p.click('#sheet-root [data-act="wk-ex-del"]'); await p.waitForTimeout(250); ok(/ベンチプレス（3セット）を消しました/.test(await text(p, '.wk-undo')), '種目の×：消したことと「元に戻す」が出る', await text(p, '.wk-undo')); await shot(p, 'undo');
    await p.click('[data-act="wk-undo"]'); await p.waitForTimeout(250); ok(await rows() === 'ベンチプレス:60x8,70x8,70x8', '「元に戻す」で、入れた数ごと戻る', await rows());
    await p.click('#sheet-root .wk-set:nth-child(2) .wk-sdel'); await p.waitForTimeout(200); ok(await rows() === 'ベンチプレス:60x8,70x8' && /2セット目を消しました/.test(await text(p, '.wk-undo')), 'セットのゴミ箱にも「元に戻す」', await rows());
    await p.click('[data-act="wk-undo"]'); await p.waitForTimeout(200); ok(await rows() === 'ベンチプレス:60x8,70x8,70x8', 'セットも元の場所に戻る', await rows());
    await p.click('[data-act="wk-add"]'); await p.waitForTimeout(250); await p.click('#sheet-root .wk-ex:nth-child(2) [data-act="wk-ex-del"]'); await p.waitForTimeout(200); ok(!(await p.$('.wk-undo')) && await rows() === 'ベンチプレス:60x8,70x8,70x8', '何も入れていないカードを消すときは、聞かない・出さない');
    // 保存ボタン
    const seen = (q2) => q2.evaluate(() => { const b2 = document.querySelector('#sheet-root .actions button[type="submit"]'), r = b2.getBoundingClientRect(), sb = document.querySelector('#sheet-root .sheet-b'); const e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return { top: sb.scrollTop, long: sb.scrollHeight - sb.clientHeight, ok: r.bottom <= innerHeight + 1 && r.top > 0 && (e === b2 || b2.contains(e)) }; });
    await p.evaluate(() => { document.querySelector('#sheet-root .sheet-b').scrollTop = 0; }); let sv = await seen(p); ok(sv.ok && sv.long > 100, 'やったメニュー：下まで動かさなくても「保存」が押せる', sv); await shot(p, 'wk');
    // Enter
    await W.nth(0).focus(); p.ops.length = 0; await p.keyboard.press('Enter'); await p.waitForTimeout(100); ok(await p.evaluate(() => document.activeElement.name) === 'r' && !!(await title(p)), 'Enter は次の欄へ（保存されて閉じない）', await p.evaluate(() => document.activeElement.name));
    for (let i = 0; i < 6; i++) await p.keyboard.press('Enter'); await p.waitForTimeout(200); ok(!!(await title(p)) && !p.ops.some((o) => o.op === 'saveWorkout'), '続けて Enter を押しても、入力の途中で保存されない');
    // 2.34.0：「保存」は、押したらすぐ閉じて、裏で送る
    const srv = async (n) => (await call({ op: 'workouts', token: T[n], memberId: id[n] })).workouts, ME = '岡本 蓮';
    const late = (ms) => async (route) => { await new Promise((k) => setTimeout(k, ms)); await route.continue(); return true; };
    const row = async (d) => (await srv(ME)).find((x) => x.d === d), rec = async (d) => ((await row(d)) || { items: [] }).items.map((i) => i.w + 'x' + i.r).join(',');
    const press = () => p.evaluate(() => document.querySelector('#sheet-root form').requestSubmit());
    const put1 = async (d, n, w, r) => { await wk(d); await p.fill('#sheet-root .wk-n', n); await p.keyboard.press('Enter'); await W.nth(0).fill(String(w)); await R.nth(0).fill(String(r)); await p.waitForTimeout(400); };
    const drafts = () => p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('kintoreTest.wkDraft') || '{}')).length);
    const sent = () => p.ops.filter((o) => o.op === 'saveWorkout').length, lost = async (route, o) => { await call(Object.assign({}, o)); await route.abort('internetdisconnected'); return true; };
    const wait1 = (d) => p.$('.wk-wait [data-d="' + d + '"]'), noNet = async (route) => { await route.abort('internetdisconnected'); return true; };
    // 電波なし
    await p.evaluate(() => { Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => !window.__off }); window.__off = true; }); p.down = true;
    await p.click('#sheet-root button[type="submit"]'); await p.waitForTimeout(500);
    ok(!(await title(p)) && /電波がないので、まだ保存できていません。つながったら自動で保存します/.test(await toastText(p)), '電波なしで保存：待たずに閉じて、つながったら自動で保存することを伝える', [await title(p), await toastText(p)]); await shot(p, 'wk-off');
    await go(p, '#home'); ok(/のやったメニューが未保存です/.test(await text(p, '.wk-wait')), 'ホームに、まだ保存できていないことが出る', await text(p, '.wk-wait')); ok(/入れてあります（未保存）/.test(await text(p, '.wk-ask')) && !/記録しますか/.test(await text(p, '.wk-ask')), '「今日やったメニューも記録しますか？」と、もう一度は聞かない', await text(p, '.wk-ask')); await shot(p, 'wk-wait');
    p.down = false; p.ops.length = 0; await p.evaluate(() => { window.__off = false; window.dispatchEvent(new Event('online')); }); await p.waitForTimeout(2500);
    let w1 = await srv(ME); ok(w1.length === 1 && w1[0].items.length === 3 && w1[0].items[1].w === 70 && !(await p.$('.wk-wait')) && /やったメニューを保存しました/.test(await toastText(p)), '電波がもどると、自分で保存する', [w1.length, await toastText(p)]);
    ok(await drafts() === 0, '保存できたら、端末の控えは消える');
    // 返事が遅いとき：待たせない・保存できたら知らせる
    const y0 = day(-8); await put1(y0, 'ベンチプレス', 50, 8); p.hook.saveWorkout = late(2500); p.ops.length = 0; let t0 = Date.now(); await press(); await p.waitForFunction(() => !document.querySelector('#sheet-root .sheet'), null, { timeout: 5000 }); t0 = Date.now() - t0;
    ok(t0 < 500 && /保存しています/.test(await toastText(p)), '「保存」を押すと、返事を待たずに閉じる（返事が2.5秒かかるとき）', [t0, await toastText(p)]); await shot(p, 'wk-saving');
    ok(!(await p.$('.wk-wait')), '送っている間は、ホームに「未保存」と出さない'); await p.waitForTimeout(3200); ok(await rec(y0) === '50x8' && /やったメニューを残しました（1種目/.test(await toastText(p)) && await drafts() === 0 && sent() === 1, '保存できたら、知らせが「残しました」にかわる', [await rec(y0), await toastText(p), sent()]);
    // 自己ベスト：返事を待たずにお祝い
    await put1(day(0), 'ベンチプレス', 90, 3); await press(); await p.waitForTimeout(500); ok(/自己ベスト更新/.test(await title(p)), '自己ベストのお祝いは、押してすぐ出る', await title(p)); await closeX(p); await p.waitForTimeout(2700); delete p.hook.saveWorkout; ok(await rec(day(0)) === '90x3,70x8,70x8', '（裏で保存できている）', await rec(day(0)));
    // 実は届いていた（返事だけ来なかった）
    const y1 = day(-1); await put1(y1, 'スクワット', 100, 5); p.hook.saveWorkout = lost; await press(); await p.waitForFunction(() => /電波が弱くて、まだ保存できていません/.test(document.querySelector('#toast-root').innerText), null, { timeout: 15000 }); delete p.hook.saveWorkout;
    const at1 = (await row(y1)).at; await go(p, '#home'); ok(!!(await wait1(y1)), '返事が来なかったら、「未保存」と出す'); await p.waitForTimeout(1100); await p.click('.wk-wait [data-act="wk-flush"]'); await p.waitForTimeout(1500);
    ok(!(await p.$('.wk-wait')) && (await srv(ME)).filter((x) => x.d === y1).length === 1 && (await row(y1)).at === at1, '前の「保存」が届いていたときは、送り直しても書き直さずに片づける', [at1, (await row(y1)).at]);
    // 返事だけ来なかったあとで直して、もう一度「保存」：自分の前の分なので、確かめを求めずに置きかえる
    const y9 = day(-9); await put1(y9, 'ランジ', 20, 10); p.hook.saveWorkout = lost; await press(); await p.waitForFunction(() => /電波が弱くて/.test(document.querySelector('#toast-root').innerText), null, { timeout: 15000 }); delete p.hook.saveWorkout;
    await wk(y9); await W.nth(0).fill('25'); await p.waitForTimeout(400); await press(); await p.waitForTimeout(2200); await go(p, '#home'); ok(await rec(y9) === '25x10' && !(await wait1(y9)), '返事だけ来なかったあとで直しても、そのまま保存できる（「ほかの端末で変わった」と言わない）', [await rec(y9), await text(p, '.wk-wait')]);
    // ほかの端末で変わっていた
    const y2 = day(-2); await put1(y2, 'デッドリフト', 120, 3); p.hook.saveWorkout = noNet; await press(); await p.waitForFunction(() => /電波が弱くて/.test(document.querySelector('#toast-root').innerText), null, { timeout: 15000 }); delete p.hook.saveWorkout;
    await must({ op: 'saveWorkout', token: T[ME], date: y2, items: [{ n: 'ルーマニアンデッドリフト', w: 80, r: 8, s: 1 }], note: '' }); await go(p, '#home'); await p.click('[data-act="wk-flush"]'); await p.waitForTimeout(1600);
    ok(/ほかの端末で変わっています/.test(await text(p, '.wk-wait')) && (await row(y2)).items[0].n === 'ルーマニアンデッドリフト', 'そのあいだにほかの端末で同じ日が変わっていたら、上書きせずに確かめてもらう', await text(p, '.wk-wait'));
    await p.click('.wk-wait [data-act="wk-open"]'); await p.waitForSelector('#sheet-root .wk-ex'); await p.waitForTimeout(300); ok(/前に保存できなかった内容です/.test(await text(p, '.wk-restored')) && /デッドリフト:120x3/.test(await rows()), '開くと、保存できなかった内容が入っている', await rows());
    await press(); await p.waitForTimeout(1500); if (await title(p)) await closeX(p);
    ok((await row(y2)).items[0].n === 'デッドリフト', '確かめて「保存」を押せば、保存できる', await rec(y2)); await go(p, '#home'); ok(!(await p.$('.wk-wait')), 'お知らせも消える', await text(p, '.wk-wait'));
    // ログインが切れていた
    const y3 = day(-3); await put1(y3, '懸垂', '', 10);
    p.hook.saveWorkout = async (route) => { await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'auth', message: 'ログインが必要です。' }) }); return true; };
    await press(); await p.waitForTimeout(700); ok(!(await title(p)) && /ログインし直すと、自動で保存します/.test(await toastText(p)), 'ログインが切れていたとき：ログインし直すと保存することを伝える', await toastText(p)); delete p.hook.saveWorkout;
    await p.reload(); await p.waitForSelector('.nav'); await p.waitForTimeout(3500); ok(!!(await row(y3)), '開き直したときに、自動で保存する');
    // 送っている途中でアプリを閉じた
    const y10 = day(-10); await put1(y10, 'ディップス', '', 12); p.hook.saveWorkout = async () => { await new Promise((k) => setTimeout(k, 30000)); return true; }; await press(); await p.waitForTimeout(200); await p.reload(); delete p.hook.saveWorkout; await p.waitForSelector('.nav'); await p.waitForTimeout(3500);
    ok(await rec(y10) === 'nullx12' && await drafts() === 0, '「保存」を押してすぐアプリを閉じても、次に開いたときに保存する', [await rec(y10), await drafts()]);
    // 保存待ちの分を直しかけてやめた：直しかけは自動で保存しない。お知らせは残る
    const y4 = day(-4); await put1(y4, 'ランジ', '', 10); p.hook.saveWorkout = noNet; await press(); await p.waitForFunction(() => /電波が弱くて/.test(document.querySelector('#toast-root').innerText), null, { timeout: 15000 }); delete p.hook.saveWorkout;
    await wk(y4); await R.nth(0).fill('99'); await closeX(p); await go(p, '#home'); await p.evaluate(() => window.dispatchEvent(new Event('online'))); await p.waitForTimeout(1500);
    ok(!(await row(y4)) && /開いて確かめてから/.test(await text(p, '.wk-wait')), '保存待ちの分を直しかけてやめたら、勝手に保存しない（お知らせは残る）', await text(p, '.wk-wait'));
    // 送っている間に、もう一度開いて直した
    const y5 = day(-5); await put1(y5, 'ベンチプレス', 60, 8); p.hook.saveWorkout = late(1800); p.ops.length = 0; await press(); await p.waitForTimeout(300); await wk(y5); ok(/いま保存しています/.test(await text(p, '.wk-restored')) && await W.nth(0).inputValue() === '60', '送っている途中の日を開くと、入れた中身と「いま保存しています」が出る', await text(p, '.wk-restored'));
    await p.waitForTimeout(2200); ok(!(await p.$('.wk-restored')) && await rec(y5) === '60x8', '開いている間に保存できたら、その文が消える', await text(p, '.wk-restored')); await W.nth(0).fill('65'); await p.waitForTimeout(400); await press(); await p.waitForTimeout(2600); ok(await rec(y5) === '65x8' && !(await wait1(y5)), 'そのまま直して、もう一度保存できる', [await rec(y5), await text(p, '.wk-wait')]);
    await wk(y5); await W.nth(0).fill('70'); await p.waitForTimeout(400); p.ops.length = 0; await press(); await p.waitForTimeout(300); await wk(y5); await W.nth(0).fill('75'); await p.waitForTimeout(400); await press(); await p.waitForTimeout(300); ok(!/^やったメニュー/.test(await title(p)), '送っている間に、直してもう一度「保存」を押せる', await title(p)); await p.waitForTimeout(4600);
    ok(await rec(y5) === '75x8' && sent() === 2 && !(await wait1(y5)) && await p.evaluate((d) => !Object.keys(JSON.parse(localStorage.getItem('kintoreTest.wkDraft') || '{}')).some((k) => k.endsWith(d)), y5), '続けて送り、あとの中身が残る', [await rec(y5), sent(), await text(p, '.wk-wait')]);
    await wk(y5); await W.nth(0).fill('80'); await p.waitForTimeout(400); await press(); await p.waitForTimeout(300); await wk(y5); await W.nth(0).fill('85'); await p.waitForTimeout(400); await closeX(p); await wk(day(-6)); await p.waitForTimeout(2600);
    ok(/やったメニュー/.test(await title(p)) && await rec(y5) === '80x8', '送っている間に別の日を開いても、返事が来たときに勝手に閉じない', await title(p)); delete p.hook.saveWorkout; await closeX(p); await go(p, '#home');
    ok(!!(await wait1(y5)), '直しかけて閉じた分は残っていて、ホームに出る', await text(p, '.wk-wait')); await p.click('.wk-wait [data-act="wk-open"][data-d="' + y5 + '"]'); await p.waitForSelector('#sheet-root .wk-ex'); await p.waitForTimeout(300); ok(await W.nth(0).inputValue() === '85', '開くと、直した分が入っている', await W.nth(0).inputValue()); await press(); await p.waitForTimeout(1200); ok(await rec(y5) === '85x8', '「保存」で、直した分が残る', await rec(y5));
    // ほかの端末で同じ日を直したあとに、古い画面から保存する
    const y7 = day(-7); await must({ op: 'saveWorkout', token: T[ME], date: y7, items: [{ n: 'スクワット', w: 105, r: 5, s: 1 }], note: '' }); await p.reload(); await p.waitForSelector('.nav'); await p.waitForTimeout(2500); await wk(y7); await new Promise((k) => setTimeout(k, 1100)); await must({ op: 'saveWorkout', token: T[ME], date: y7, items: [{ n: 'スクワット', w: 120, r: 3, s: 1 }], note: '' }); await W.nth(0).fill('110'); await p.waitForTimeout(400); await press(); await p.waitForTimeout(1200);
    ok(/ほかの端末で変わっています/.test(await toastText(p)) && await rec(y7) === '120x3', 'ほかの端末で直したあとの古い画面からは、だまって上書きしない', await toastText(p)); await go(p, '#home'); ok(!!(await wait1(y7)), '入れた分は残っていて、ホームに出る'); await p.click('.wk-wait [data-act="wk-open"][data-d="' + y7 + '"]'); await p.waitForSelector('#sheet-root .wk-ex'); await p.waitForTimeout(300); ok(await W.nth(0).inputValue() === '110', '開くと、入れた数が入っている', await W.nth(0).inputValue()); await press(); await p.waitForTimeout(1500); ok(await rec(y7) === '110x5', '知らせたあとに、もう一度「保存」を押せば置きかえる', await rec(y7));
    // スマホに空きがなくて控えを残せないとき：これまでどおり、返事を待ってから閉じる
    await p.evaluate(() => { const f = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (/wkDraft$/.test(k)) throw new Error('full'); return f.call(this, k, v); }; }); const y6 = day(-6); await wk(y6); await p.fill('#sheet-root .wk-n', 'ベンチプレス'); await p.keyboard.press('Enter'); await W.nth(0).fill('60'); await R.nth(0).fill('8'); await p.waitForTimeout(400); p.hook.saveWorkout = late(1500); await press(); await p.waitForTimeout(600); ok(!!(await title(p)), '控えを残せないときは、返事が来るまで閉じない'); await W.nth(0).fill('65'); await p.waitForTimeout(2200);
    ok(!!(await title(p)) && await W.nth(0).inputValue() === '65' && /ここまでの内容は保存しました/.test(await text(p, '#sheet-root .form-err')) && await rec(y6) === '60x8', '返事を待つ間に直したら、閉じずに残る', [await title(p), await rec(y6)]); delete p.hook.saveWorkout; await press(); await p.waitForTimeout(1200); ok(!/^やったメニュー/.test(await title(p)) && await rec(y6) === '65x8', 'もう一度「保存」を押すと、直した分も保存できる', [await title(p), await rec(y6)]);
    await p.context().close();
    // 保存ボタン：長い入力画面
    const q = await open('管理 太郎', { vp: { width: 360, height: 640 } });
    for (const [n, a, d] of [['メニューを作成', 'menu-new', {}], ['型を作る', 'tpl-new', {}], ['種目を登録', 'ex-new', {}], ['部員を編集', 'member-edit', { id: id['岡本 蓮'] }], ['進級', 'promote-open', {}], ['重さの目安', 'lifts-open', {}], ['免除を追加', 'exempt-new', { id: id['岡本 蓮'] }], ['週の目標回数', 'goal-open', {}], ['体重をまとめて', 'body-bulk', {}]]) {
      await act(q, a, d); await q.waitForTimeout(450); await q.evaluate(() => { document.querySelector('#sheet-root .sheet-b').scrollTop = 0; }); await q.waitForTimeout(80); const s1 = await seen(q); ok(s1.ok, n + '：開いてすぐ、決定のボタンが見える（小さいスマホ）', s1);
      const endOk = await q.evaluate(() => { const sb = document.querySelector('#sheet-root .sheet-b'); sb.scrollTop = 99999; const a2 = document.querySelector('#sheet-root form > .actions'), nx = a2.nextElementSibling || (a2.parentElement.nextElementSibling); const r = a2.getBoundingClientRect(); return (!nx || nx.getBoundingClientRect().top >= r.bottom - 1) && (nx || Math.abs(r.bottom - sb.getBoundingClientRect().bottom) < 2); }); ok(endOk, n + '：下まで動かしても、重ならない'); await closeX(q);
    }
    // エラーの文が見える
    await act(q, 'exempt-new', { id: id['岡本 蓮'] }); await q.waitForTimeout(350); await q.evaluate(() => { const f = document.querySelector('#sheet-root form'); f.to.value = '2026-11-01'; document.querySelector('#sheet-root .sheet-b').scrollTop = 0; }); await q.click('#sheet-root button[type="submit"]'); await q.waitForTimeout(250);
    ok(await q.evaluate(() => { const e = document.querySelector('#sheet-root .form-err'), r = e.getBoundingClientRect(); return !e.hidden && /終了日/.test(e.textContent) && r.top > 0 && r.bottom <= innerHeight; }), '上のほうを見たまま押しても、うまくいかない理由が見える'); await closeX(q);
    // Enter で移った欄が、下の帯に隠れない
    for (const [n, a, sel] of [['体重をまとめて', 'body-bulk', '.bulk-r input'], ['マックスをまとめて', 'max-bulk', '.bulk-r input']]) {
      await act(q, a, {}); await q.waitForTimeout(400); await q.focus('#sheet-root ' + sel); let hid = 0, cnt = 0;
      for (let i = 0; i < 18; i++) { await q.keyboard.press('Enter'); await q.waitForTimeout(40); cnt++; if (await q.evaluate(() => { const e = document.activeElement.getBoundingClientRect(), x = document.querySelector('#sheet-root .actions.sticky').getBoundingClientRect(), h = document.querySelector('#sheet-root .sheet-h').getBoundingClientRect(); return e.bottom > x.top + 1 || e.top < h.bottom - 1; })) hid++; }
      ok(!hid, n + '：Enter で次々に移っても、欄が保存ボタンの下に隠れない（' + cnt + '回）', hid); await closeX(q);
    }
    // Enter：体重を続けて入れる
    await act(q, 'body-bulk', {}); await q.waitForTimeout(400); await q.click('#sheet-root .bulk-r input'); await q.keyboard.type('80'); await q.keyboard.press('Enter'); await q.keyboard.type('90'); await q.keyboard.press('Enter');
    ok(await q.evaluate(() => [...document.querySelectorAll('#sheet-root .bulk-r input')].slice(0, 2).map((x) => x.value).join()) === '80,90' && !!(await title(q)), 'パソコン：Enter で次の人へ、続けて入れられる'); await closeX(q); await q.context().close();
  }

  if (want('clips')) {
    console.log('■ 7・8 動画を続けて見る・確認');
    const p = await open('近藤 蒼');
    const who = () => p.evaluate(() => { const h = document.querySelector('#sheet-root .sheet-h h2'); return h ? h.innerText.split('・')[0] : ''; }), pos = () => text(p, '.clip-pos');
    await p.click('.home-clips .clip-card'); await p.waitForTimeout(700); const first = await who(); ok(first === '中野 悠' && await pos() === '1 / 5', 'ホームの「今日の動画」から：何本目かが出る', [first, await pos()]); await shot(p, 'clip');
    await swipe(p, '.clip-player', -160); ok(await who() === '藤井 翔' && await pos() === '2 / 5', '左に払うと、次の動画', [await who(), await pos()]);
    await swipe(p, '.clip-player', 160); ok(await who() === '中野 悠', '右に払うと、前の動画', await who());
    await swipe(p, '.clip-player', 160); ok(await who() === '中野 悠' && await p.evaluate(() => document.querySelector('.clip-nav.prev').disabled), '1本目より前には行かない');
    await swipe(p, '.clip-player', -20, 200); ok(await who() === '中野 悠', '縦の動きでは変わらない');
    await p.click('.clip-nav.next'); await p.waitForTimeout(400); await p.click('.clip-nav.next'); await p.waitForTimeout(400); ok(await who() === '岡本 蓮', '「＞」でも進む', await who());
    await p.keyboard.press('ArrowRight'); await p.waitForTimeout(400); ok(await who() === '森 健太', '→キーでも進む', await who());
    await back(p); ok(!(await title(p)) && (await at(p)).h === '#home', '何本見たあとでも、「戻る」1回で一覧へ', await at(p));
    // 遅れて届いた返事が、ほかの動画に入らない
    const cs = p.ops.filter((o) => o.op === 'clipVideo').map((o) => o.id); await p.evaluate(() => { const s = document.querySelector('#main'); return !!s; });
    const q = await open('西村 陸'); let slowId = ''; q.hook.clipVideo = async (route, o) => { if (!slowId) { slowId = o.id; await new Promise((k) => setTimeout(k, 1500)); } await route.continue(); return true; };
    await q.click('.home-clips .clip-card'); await q.waitForTimeout(200); await q.click('.clip-nav.next'); await q.waitForTimeout(2300); const v = await q.evaluate(async () => { const e = document.querySelector('#clip-v'); return { id: e.dataset.id, t: await fetch(e.src).then((r) => r.text()).then((t) => t.slice(0, 16)) }; });
    ok(v.id !== slowId && /藤井/.test(v.t), '待っている間に次へ進んでも、前の動画の中身が入らない', v);
    // 次の1本を先に取る（続けて見ているとき）
    q.ops.length = 0; await q.click('.clip-nav.next'); await q.waitForTimeout(900); const n1 = q.ops.filter((o) => o.op === 'clipVideo').length; ok(n1 >= 1 && n1 <= 2, '続けて見ているときは、次の1本だけ先に取る', n1); q.ops.length = 0; await q.click('.clip-nav.next'); await q.waitForTimeout(150); const nx = await q.evaluate(() => { const e = document.querySelector('#clip-v'); return { id: e.dataset.id, src: !!e.src }; }); ok(nx.src && !q.ops.some((o) => o.op === 'clipVideo' && o.id === nx.id), '次へ進むと、先に取ってあったものがすぐ始まる', [nx, q.ops.map((o) => o.op + ':' + o.id)]); await q.context().close();
    // 週の表示：日をまたいで続く
    await go(p, '#clips'); await p.click('[data-act="clip-unit"][data-v="week"]'); await p.waitForTimeout(700); await p.evaluate(() => { const c = document.querySelectorAll('#main .clip-card'); c[4].click(); }); await p.waitForTimeout(500); ok(await pos() === '5 / 7', '週の表示では、その週の全部が並びになる', await pos()); await p.click('.clip-nav.next'); await p.waitForTimeout(400); ok(/11\/18/.test(await title(p)), '今日の最後の次は、前の日の動画', await title(p)); await closeX(p); await p.context().close();
    // 切りかえても、動画の場所が上下に動かない・後ろの画面がすけない（2.34.1）。自分の動画とほかの人の動画では、下の説明の長さがちがう
    for (const [n, o, size] of [['藤井 翔', { vp: { width: 412, height: 892 } }], ['藤井 翔', { vp: { width: 360, height: 640 } }], ['森 健太', { vp: { width: 390, height: 844 } }, 'xl'], ['前田 剛', { vp: { width: 375, height: 667 } }, 'l'], ['管理 太郎', { pc: 1, vp: { width: 1280, height: 860 } }]]) {
      const m = await open(n, Object.assign({ motion: 1 }, o)), lab = n + '・' + o.vp.width + 'x' + o.vp.height + (size ? '・文字' + size : ''); if (size) await m.evaluate((z) => { document.documentElement.dataset.size = z; }, size);
      await m.click('.home-clips .clip-card'); await m.waitForTimeout(900); await m.evaluate(() => { document.querySelector('#sheet-root .sheet').same = 1; });
      const look = () => m.evaluate(() => { const sh = document.querySelector('#sheet-root .sheet'), q = sh.querySelector('.clip-player').getBoundingClientRect(), sb = sh.querySelector('.sheet-b'); return { y: Math.round(q.top), x: Math.round(q.left), w: Math.round(q.width), top: Math.round(sh.getBoundingClientRect().top), side: sb.scrollWidth - sb.clientWidth, h2: sh.querySelector('.sheet-h').offsetHeight, same: sh.same === 1, n: sh.querySelectorAll('.clip-player').length }; });
      // 押してから 0.45秒のあいだ、1コマごとに見る
      const press = (q) => m.evaluate((x) => new Promise((done) => { const out = { op: 1, y: {}, top: {}, max: 0 }, t0 = performance.now(); document.querySelector(x).click(); (function f() { const sh = document.querySelector('#sheet-root .sheet'), ps = [...sh.querySelectorAll('.clip-player')]; out.op = Math.min(out.op, +getComputedStyle(sh).opacity); out.top[Math.round(sh.getBoundingClientRect().top)] = 1; ps.forEach((e) => { out.y[Math.round(e.getBoundingClientRect().top)] = 1; }); out.max = Math.max(out.max, ps.length); if (performance.now() - t0 < 450) requestAnimationFrame(f); else done({ op: out.op, y: Object.keys(out.y), top: Object.keys(out.top), max: out.max }); })(); }), q);
      const v0 = await look(), seen = [v0], mv = []; for (let k = 0; k < 4; k++) { mv.push(await press('.clip-nav.next')); seen.push(await look()); } mv.push(await press('.clip-nav.prev')); seen.push(await look());
      if (!o.pc) { await swipe(m, '.clip-player', 150); seen.push(await look()); }
      ok(seen.every((v) => v.y === v0.y && v.x === v0.x && v.w === v0.w && v.top === v0.top && v.h2 === v0.h2), lab + '：どの動画でも、動画の場所と大きさが同じ', seen.map((v) => [v.y, v.x, v.w, v.top, v.h2]));
      ok(mv.every((v) => v.op === 1 && v.y.length === 1 && v.top.length === 1 && v.max === 2), lab + '：切りかえる途中も、上下に動かず、後ろの画面がすけない', mv);
      ok(seen.every((v) => v.same && v.n === 1 && v.side <= 0), lab + '：シートはそのまま・出ていった動画は残らない・横にはみ出さない', seen.map((v) => [v.same, v.n, v.side])); const nm = await m.evaluate(() => { const h = document.querySelector('#sheet-root .sheet-h h2'), t = h.textContent; const r = ['森 健・11/19(木) 9:05', '長谷川 龍之介・12/25(金) 16:22'].map((x) => { h.textContent = x; return [Math.round(document.querySelector('#sheet-root .clip-player').getBoundingClientRect().top), h.scrollWidth <= h.clientWidth + 1]; }); h.textContent = t; return r; });
      ok(nm[0][0] === nm[1][0] && nm[1][1], lab + '：名前が長い人でも、見出しは1行で、動画の場所は同じ', nm);
      if (!o.pc) { // 指で払ったとき：離した所から続けて動く（いったん真ん中に戻ったり、飛んだりしない）
        const c = m.cdp, r = await m.locator('.clip-player').first().boundingBox(), y = r.y + 60, x0 = r.x + r.width * .7; await m.evaluate(() => { window.tr = []; const t0 = performance.now(); (function f() { const a = [...document.querySelectorAll('#sheet-root .clip-player')].map((e) => [e.querySelector('video').dataset.id, Math.round(e.getBoundingClientRect().left)]); window.tr.push(a); if (performance.now() - t0 < 1100) requestAnimationFrame(f); })(); });
        const pt = (dx) => [{ x: x0 + dx, y: y }]; await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(0) }); for (let k = 1; k <= 8; k++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(-15 * k) }); await m.waitForTimeout(20); } await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await m.waitForTimeout(1100);
        const tr = await m.evaluate(() => window.tr), oldId = tr[0][0][0], xo = tr.map((f) => (f.find((e) => e[0] === oldId) || [])[1]).filter((v) => v !== undefined), xn = tr.map((f) => (f.find((e) => e[0] !== oldId) || [])[1]).filter((v) => v !== undefined);
        ok(xo.length > 6 && xo.every((v, i) => !i || v <= xo[i - 1] + 2) && xn.length > 3 && xn.every((v, i) => !i || v <= xn[i - 1] + 2) && Math.abs(xn[xn.length - 1] - v0.x) <= 1, lab + '：払うと、見ていた動画は出ていき、次の動画がとなりから入ってくる（行ったり来たりしない）', { xo: xo.filter((v, i) => i % 4 === 0), xn: xn.filter((v, i) => i % 3 === 0) });
      } if (o.vp.width === 412) await shot(m, 'clip-next'); await m.context().close();
    }
    // パソコンの、いつも見えるスクロールの棒：棒が出る動画と出ない動画で、横にずれない（2.34.2。ふだんのテストのブラウザは棒を隠すので、隠さないものを別に開く）
    {
      const b2 = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox'], ignoreDefaultArgs: ['--hide-scrollbars'] }); await require('./ui-clock').fixClock(b2, BASE);
      const c2 = await b2.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
      await c2.addInitScript((t) => { const set = (k, v) => localStorage.setItem('kintoreTest.' + k, JSON.stringify(v)); set('token', t); set('gateOff', 1); set('guided', 9); set('newsSeen', 99); set('iconAsk', 1); set('setupDone', 1); set('kcSeen', 1); ['member', 'all'].forEach((x) => set('tourAsk:' + x, 1)); }, T['藤井 翔']);
      await c2.route(/fonts\.(googleapis|gstatic)\.com|youtube|instagram|accounts\.google|gvt1/, (r) => r.abort());
      const m = await c2.newPage(); await m.goto(BASE); await m.waitForSelector('.home-clips .clip-card', { timeout: 20000 }); await m.waitForTimeout(1200); await m.click('.home-clips .clip-card'); await m.waitForTimeout(700);
      const at = () => m.evaluate(() => { const sb = document.querySelector('#sheet-root .sheet-b'), q = document.querySelector('#sheet-root .clip-player').getBoundingClientRect(), sh = document.querySelector('#sheet-root .sheet').getBoundingClientRect(); return { x: Math.round(q.left), mid: Math.round(q.left + q.width / 2 - sh.left - sh.width / 2), over: sb.scrollHeight > sb.clientHeight, bar: sb.offsetWidth - sb.clientWidth }; });
      const g = [await at()]; for (let k = 0; k < 4; k++) { await m.click('.clip-nav.next'); await m.waitForTimeout(250); g.push(await at()); }
      ok(g.some((v) => v.over) && g.some((v) => !v.over) && g.some((v) => v.bar > 0) && new Set(g.map((v) => v.x)).size === 1 && g.every((v) => Math.abs(v.mid) <= 1), 'パソコン：スクロールの棒が出る動画と出ない動画で、横にずれない（真ん中のまま）', g); await b2.close();
    }
    // 確認
    for (const n of ['石川 大地', '森 健太', '藤井 翔']) await must({ op: 'clipFlag', token: T['近藤 蒼'], id: clipA[n].id, on: true, reason: '' });
    const m = await open('マネ 花子'); await m.click('a[href="#clips/queue"]'); await m.waitForTimeout(1100); await m.click('.clip-grid .clip-card'); await m.waitForTimeout(600);
    const w2 = () => m.evaluate(() => { const h = document.querySelector('#sheet-root .sheet-h h2'); return h ? h.innerText.split('・')[0] : ''; }), a1 = await w2(); ok(await text(m, '.clip-pos') === '1 / 3', '確認：3本のうちの1本目', await text(m, '.clip-pos')); let taps = 0;
    await m.click('[data-act="clip-approve"]'); taps++; await m.waitForTimeout(1100); const a2 = await w2(); ok(a2 && a2 !== a1 && await text(m, '.clip-pos') === '1 / 2', '「問題なし」を押すと、そのまま次の動画', [a1, a2, await text(m, '.clip-pos')]); await shot(m, 'queue');
    ok(await m.evaluate(() => { const e = document.querySelector('#clip-v'); return document.querySelectorAll('#clip-v').length === 1 && document.querySelector('#clip-cancel input[name="id"]').value === e.dataset.id && document.querySelector('[data-act="clip-approve"]').dataset.id === e.dataset.id; }), '動画と、下のボタンの相手が同じ');
    await m.setViewportSize({ width: 360, height: 520 }); await m.waitForTimeout(200); await m.evaluate(() => { document.querySelector('#sheet-root .sheet-b').scrollTop = 200; }); const sc1 = await m.evaluate(() => document.querySelector('#sheet-root .sheet-b').scrollTop);
    await m.click('[data-act="clip-cancel-open"]'); await m.waitForTimeout(150); await m.fill('#clip-cancel input[name="reason"]', 'テスト'); await m.click('#clip-cancel button[type="submit"]'); await m.waitForTimeout(1500); const a3 = await w2(); ok(a3 && a3 !== a2, '「取り消す」のあとも、次の動画', [a2, a3]);
    ok(sc1 > 50 && await m.evaluate(() => document.querySelector('#sheet-root .sheet-b').scrollTop) === 0, '下のボタンを押しても、次の動画は頭から見える', sc1); await m.setViewportSize({ width: 390, height: 844 }); await m.waitForTimeout(200);
    await m.click('[data-act="clip-approve"]'); await m.waitForTimeout(1200); ok(!(await title(m)) && /確認が要る動画はありません/.test(await text(m, '#main')), '最後の1本が終わると、閉じて一覧へ', [await title(m), (await text(m, '#main')).slice(0, 80)]);
    const st = await call({ op: 'state', token: A }); ok(!st.clipQueue, 'サーバーでも、確認が要る動画は0本', st.clipQueue); await m.context().close();
  }

  if (want('staff')) {
    console.log('■ 9・10・11 幹部の画面');
    await must({ op: 'exemptRequest', token: T['村上 樹'], from: today, to: day(6), reason: '試験', note: '定期試験' }); await must({ op: 'exemptRequest', token: T['青木 律'], from: today, to: day(3), reason: 'けが', note: '' });
    let p = await open('前田 剛', { hash: '#home/exreq', ms: 2000 }); ok(await title(p) === '免除の申し込み' && !!(await p.$('[data-act="exreq-ok"]')) && (await at(p)).h === '#home', '通知から開くと、認める画面が直接出る', [await title(p), await at(p)]);
    const box = await p.evaluate(() => { const e = document.querySelector('.exreqs input'), s = getComputedStyle(e), r = e.getBoundingClientRect(); return { f: parseFloat(s.fontSize), h: Math.round(r.height), w: Math.round(r.width) }; }); ok(box.f >= 16 && box.h >= 44 && box.w > 250, '理由の欄は、ほかの入力欄と同じ大きさ（iPhone で拡大されない）', box); await shot(p, 'exreq');
    const n0 = (await p.$$('.exreqs > li')).length; p.ops.length = 0; await p.click('[data-act="exreq-ok"]'); await p.waitForTimeout(350); ok(!p.ops.some((o) => o.op === 'exemptDecide') && /もう一度押すと認める/.test(await text(p, '[data-act="exreq-ok"]')), '「認める」は1回では決まらない', await text(p, '[data-act="exreq-ok"]')); await shot(p, 'exreq2');
    const fits = await p.evaluate(() => [...document.querySelectorAll('.exreqs .actions button')].every((e) => e.scrollWidth <= e.clientWidth + 1)); ok(fits, 'ボタンの文字がはみ出さない');
    await p.click('[data-act="exreq-ok"]'); await p.waitForTimeout(1500); ok(p.ops.filter((o) => o.op === 'exemptDecide').length === 1 && (await p.$$('.exreqs > li')).length === n0 - 1, '2回目で決まり、残りの申し込みが出る');
    for (let k = n0 - 1; k > 0; k--) { await p.fill('.exreqs input', '期間を短くして'); await p.click('[data-act="exreq-no"]'); await p.click('[data-act="exreq-no"]'); await p.waitForTimeout(1500); } ok(!(await title(p)), '全部終わると閉じる');
    // 開いているときに通知を押した
    await must({ op: 'exemptRequest', token: T['長谷川 湊'], from: today, to: day(2), reason: '試験', note: '' }); await p.waitForTimeout(5200); await go(p, '#home/exreq', 1500); ok(await title(p) === '免除の申し込み' && /長谷川 湊/.test(await text(p, '.exreqs')), '開いたままでも、いま届いた申し込みが出る', await text(p, '.exreqs')); await closeX(p); await go(p, '#home/exreq', 1200); ok(await title(p) === '免除の申し込み', '同じ通知をもう一度押しても開く'); await p.context().close();
    // ログインが切れているときに、通知から開いた：ログインしたら、その画面が開く
    { await must({ op: 'exemptRequest', token: T['西村 陸'], from: today, to: day(1), reason: '試験', note: '' });
      const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'ja-JP', timezoneId: 'Asia/Tokyo', serviceWorkers: 'block' }); await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      await c.addInitScript(() => { const set = (k, v) => localStorage.setItem('kintoreTest.' + k, JSON.stringify(v)); set('gateOff', 1); set('guided', 9); set('newsSeen', 99); set('iconAsk', 1); set('setupDone', 1); ['manager', 'leader', 'admin', 'member', 'all'].forEach((x) => set('tourAsk:' + x, 1)); });
      const l = await c.newPage(); l.setDefaultTimeout(12000); await l.goto(BASE + '#home/exreq'); await l.waitForSelector('select[data-act-change="login-pick"]'); const v = await l.evaluate(() => [...document.querySelectorAll('select[data-act-change="login-pick"] option')].find((x) => x.textContent.startsWith('前田 剛')).value);
      await l.selectOption('select[data-act-change="login-pick"]', v); await l.waitForTimeout(300); await l.fill('form[data-form="mlogin"] input[name="pin"]', PIN['前田 剛']); await l.click('form[data-form="mlogin"] button[type="submit"]'); await l.waitForSelector('.nav'); await l.waitForTimeout(1800);
      ok(await title(l) === '免除の申し込み' && (await at(l)).h === '#home', '通知から開いたときにログインが切れていても、ログインすると認める画面が開く', [await title(l), await at(l)]); await c.close(); }
    // 申し込んだ人への通知
    const dn = (await call({ op: 'state', token: T['青木 律'] })).exReqs || [], no = dn.find((r) => r.st === 'no') ? '青木 律' : '村上 樹';
    p = await open(no, { hash: '#member/' + id[no] + '/exempt', ms: 2200 }); ok((await at(p)).h === '#member/' + id[no] && await p.evaluate(() => { const r = document.querySelector('.exempt-sec').getBoundingClientRect(); return r.top >= 40 && r.top < innerHeight - 80; }) && /期間を短くして/.test(await text(p, '.exempt-sec')), '結果の通知から開くと、自分の「免除」が見えている（理由も）', await text(p, '.exempt-sec')); await p.context().close();
    // 体重をまとめて
    p = await open('マネ 花子'); await p.click('.nav a[href="#members"]'); await p.waitForTimeout(700); const y = await p.evaluate(() => { const e = document.querySelector('[data-act="body-bulk"]'); return { n: document.querySelectorAll('[data-act="body-bulk"]').length, y: Math.round(e.getBoundingClientRect().top) }; }); ok(y.n === 1 && y.y < 200, '「体重をまとめて入れる」は、部員の画面のいちばん上', y);
    await p.click('[data-act="body-bulk"]'); await p.waitForTimeout(350); await p.fill('#sheet-root .bulk-r[data-id="' + id['岡本 蓮'] + '"] input', '88.5'); await p.click('#sheet-root button[type="submit"]'); await p.waitForTimeout(1300);
    await p.click('[data-act="body-bulk"]'); await p.waitForTimeout(350); const pl = await p.evaluate((x) => { const r = document.querySelector('#sheet-root .bulk-r[data-id="' + x + '"]'); return { v: r.querySelector('input').value, p: r.querySelector('input').placeholder, has: r.classList.contains('has'), n: document.querySelector('.bb-n').innerText }; }, id['岡本 蓮']); const hn = await p.evaluate(() => document.querySelectorAll('#sheet-root .bulk-r.has').length); ok(pl.v === '' && pl.p === '88.5' && pl.has && pl.n.indexOf('もう ' + hn + '人分') > 0, 'その日にもう入れた体重が、うすく出る', [pl, hn]); await shot(p, 'body');
    const none = await call({ op: 'state', token: A }).then((s) => { let k = -1; while (s.body.some((r) => r[2] === day(k))) k--; return day(k); }); await p.fill('#sheet-root input[name="date"]', none); await p.dispatchEvent('#sheet-root input[name="date"]', 'change'); await p.waitForTimeout(150); ok(await p.evaluate((x) => document.querySelector('#sheet-root .bulk-r[data-id="' + x + '"] input').placeholder, id['岡本 蓮']) === '' && await p.evaluate(() => document.querySelector('.bb-n').hidden), '日付を変えると、その日の分にかわる');
    p.ops.length = 0; await p.click('#sheet-root button[type="submit"]'); await p.waitForTimeout(300); ok(!p.ops.some((o) => o.op === 'saveBody') && /1人以上入れてください/.test(await text(p, '#sheet-root .form-err')), 'うすい数字は、入れたことにならない'); await p.context().close();
    // 設定
    p = await open('管理 太郎', { hash: '#settings' }); await must({ op: 'feedback', token: T['近藤 蒼'], kind: 'idea', text: 'テストの要望' }); await act(p, 'reload', {}); await p.waitForTimeout(1200); const hs = await p.evaluate(() => [...document.querySelectorAll('#main h2')].map((x) => x.innerText)); ok(hs.filter((x) => !/依頼/.test(x))[0] === '管理者メニュー', '管理者の設定：「管理者メニュー」がいちばん上', hs);
    const fy = await p.evaluate(() => Math.round(document.querySelector('a[href="#feedback"]').getBoundingClientRect().bottom)); ok(fy < 500, '「要望・不具合」が、開いてすぐ見える', fy); await shot(p, 'settings');
    await go(p, '#feedback', 1200); await p.click('[data-act="fb-done"]'); await p.waitForTimeout(700); await p.context().close();
  }

  if (want('own')) {
    console.log('■ 13・14・15・16 部員の画面');
    if (!want('staff')) { await must({ op: 'feedback', token: T['近藤 蒼'], kind: 'idea', text: 'テストの要望' }); const f = (await call({ op: 'feedbackList', token: A })).feedback.find((x) => x.text === 'テストの要望'); await must({ op: 'feedbackDone', token: A, id: f.id, done: true }); }
    await must({ op: 'feedback', token: T['近藤 蒼'], kind: 'bug', text: 'まだの不具合' }); await must({ op: 'feedback', token: T['西村 陸'], kind: 'bug', text: 'ほかの人の不具合' });
    let p = await open('近藤 蒼', { hash: '#member/' + id['近藤 蒼'] }); const ey = await p.evaluate(() => Math.round(document.querySelector('[data-act="exreq-new"]').getBoundingClientRect().bottom)); ok(ey < 400, '「免除を申し込む」が、自分のページの上にある', ey); await shot(p, 'own');
    await p.click('[data-act="exreq-new"]'); await p.waitForTimeout(350); ok(await title(p) === '免除を申し込む', '押すと申し込みの画面'); await closeX(p);
    await go(p, '#member/' + id['森 健太'], 800); ok(!(await p.$('[data-act="exreq-new"]')), 'ほかの人のページには出ない');
    // 要望
    await act(p, 'fb-open', {}); await p.waitForTimeout(1200); const fm = await text(p, '#fb-mine'); ok(/テストの要望/.test(fm) && /対応済み/.test(fm) && /まだの不具合/.test(fm) && !/ほかの人/.test(fm), '前に送った要望と、対応済みかどうかが見られる（自分の分だけ）', fm); await shot(p, 'feedback'); await closeX(p);
    ok(!(await call({ op: 'feedbackMine' })).ok && ((await call({ op: 'feedbackMine', token: T['西村 陸'] })).items || []).every((x) => x.text === 'ほかの人の不具合'), 'サーバー：ログインしていないと見られない・ほかの人の分は返さない');
    // 自分の行
    for (const [h, s] of [['#rank', '.rrank.is-me'], ['#cal', '.matrix tr.is-me']]) { await go(p, h, 900); const r = await p.evaluate((q) => { const l = [...document.querySelectorAll(q)]; return { n: l.length, t: l.length ? l[0].innerText.replace(/\s+/g, ' ') : '', bg: l.length ? getComputedStyle(l[0].querySelector('a, td')).backgroundColor : '' }; }, s); ok(r.n === 1 && /近藤 蒼/.test(r.t), h + '：自分の行だけに印', r); await shot(p, 'me' + h.slice(1)); }
    await must({ op: 'saveMax', token: T['近藤 蒼'], rows: [{ memberId: id['近藤 蒼'], date: today, bp: '80', sq: '', dl: '', note: '' }] }); await act(p, 'reload', {}); await go(p, '#rank', 700); await p.click('[data-act="rank-tab"][data-v="max"]'); await p.waitForTimeout(400); ok(/近藤 蒼/.test(await text(p, '.rrank.is-me')), 'マックスのランキングにも印'); await p.click('[data-act="rank-tab"][data-v="list"]');
    // メニュー
    const order = (q) => q.evaluate(() => { const d = document.querySelector('.dayhead.today'); return [...d.nextElementSibling.querySelectorAll('.menu-card')].map((x) => x.querySelector('b').innerText + (x.querySelector('.me-tag') ? '★' : '')); });
    await go(p, '#menus', 700); const o1 = await order(p); const f = await open('中野 悠', { hash: '#menus' }); const o2 = await order(f); const mine = (o, g) => { const n = o.filter((x) => /★$/.test(x)).length; return n > 0 && o.every((x, i) => (i < n) === /★$/.test(x) && (i < n) === x.startsWith(g)); }; ok(mine(o1, 'BK') && mine(o2, 'FW'), 'メニュー：BKの人にはBK、FWの人にはFWが先（印つき）', [o1, o2]); await shot(f, 'menus'); await go(f, '#home'); const tc = await f.evaluate(() => [...document.querySelectorAll('.today-menus b')].map((x) => x.innerText)); ok(tc.length > 1 && tc[0].startsWith('FW') && !tc[tc.length - 1].startsWith('FW'), 'ホームの「今日」も同じ', tc); await f.context().close(); await p.context().close();
    // ダークの文字
    p = await open('石川 大地'); await p.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await p.waitForTimeout(300);
    const low = await p.evaluate(() => { const L = (c) => { const m = c.match(/[\d.]+/g).map(Number), f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]); }; const R = (a, z) => (Math.max(a, z) + .05) / (Math.min(a, z) + .05); const o = {}; const paper = getComputedStyle(document.querySelector('.home-clips')).backgroundColor; const d = document.querySelector('.clip-done'); if (d) o.done = R(L(getComputedStyle(d).color), L(paper)); const t = document.createElement('span'); t.className = 'ttag'; t.textContent = '週5回'; document.querySelector('#main').appendChild(t); const s = getComputedStyle(t); o.tag = R(L(s.color), L(s.backgroundColor)); t.remove(); const w = document.createElement('p'); w.className = 'clip-done wait'; document.querySelector('.home-clips').appendChild(w); o.wait = R(L(getComputedStyle(w).color), L(paper)); w.remove(); return o; });
    ok(low.done >= 4.5 && low.tag >= 4.5 && low.wait >= 4.5, 'ダーク：称号・「今日の1本は出しました」が読みやすい（4.5以上）', low); await p.context().close();
  }

  if (want('look')) {
    console.log('■ 幅のせまいスマホで、切れて見えない所がない（2.33.0-t2）');
    const L = require('../logic.js'), keys = L.badgeList(3).map((x) => x.key); let shift = 0;
    const p = await open('近藤 蒼', { vp: { width: 360, height: 760 } });
    // 称号を全部ためす：state の返事の称号を、順に入れかえる
    p.hook.state = async (route) => { const r = await route.fetch(), j = await r.json(); j.titles = {}; (j.members || []).forEach((m, i) => { j.titles[m.id] = keys[(i + shift) % keys.length]; }); await route.fulfill({ response: r, body: JSON.stringify(j) }); return true; };
    const cut = [], over = [];
    for (shift = 0; shift < keys.length; shift += 18) {
      await go(p, '#rank'); await p.reload(); await p.waitForSelector('.rrank .ttag'); await p.waitForTimeout(1500);
      for (const tab of ['list', 'max']) {
        await p.click('[data-act="rank-tab"][data-v="' + tab + '"]'); await p.waitForTimeout(250);
        for (const w of [320, 360, 375, 390, 412]) for (const z of ['m', 'xl']) {
          await p.setViewportSize({ width: w, height: 760 }); await p.evaluate((x) => { document.documentElement.dataset.size = x; }, z); await p.waitForTimeout(60);
          (await p.evaluate(() => [...document.querySelectorAll('.rrank .ttag')].filter((e) => { const r = e.closest('.rname').getBoundingClientRect(), b2 = e.getBoundingClientRect(); return b2.width < 20 || b2.right > r.right + 1 || e.scrollWidth > e.clientWidth + 1 || document.elementFromPoint && e.offsetParent === null; }).map((e) => e.textContent))).forEach((t) => cut.push(tab + w + z + ' ' + t));
        }
      }
      await p.evaluate(() => { document.documentElement.dataset.size = 'm'; });
    }
    ok(!cut.length, 'ランキング・マックス：どの称号も、切れずに見える（幅320〜412px・文字「標準」「特大」）', cut.slice(0, 6));
    await go(p, '#cal', 900);
    for (const w of [320, 360, 375, 390, 412]) for (const z of ['s', 'm', 'l', 'xl']) {
      await p.setViewportSize({ width: w, height: 760 }); await p.evaluate((x) => { document.documentElement.dataset.size = x; }, z); await p.waitForTimeout(60);
      const r = await p.evaluate(() => { const e = document.querySelector('.matrix-wrap.week'), t = e.querySelector('td.msum').getBoundingClientRect(); return { over: e.scrollWidth - e.clientWidth, sum: t.right <= e.getBoundingClientRect().right + 1, name: [...e.querySelectorAll('.mname a')].filter((a2) => a2.scrollWidth > a2.clientWidth + 1).length }; });
      if (r.over > 0 || !r.sum || r.name) over.push([w, z, r]);
    }
    ok(!over.length, '週のカレンダー：横に動かさなくても、右はしの「回」まで見える・名前も切れない', over.slice(0, 4)); await p.context().close();
    // 金色の上の字（通算○回 達成）と、グラフの「目標」
    const q = await open('近藤 蒼'); const con = {};
    for (const t of ['light', 'dark']) con[t] = await q.evaluate((th) => {
      document.documentElement.dataset.theme = th; const box = document.createElement('div'); box.innerHTML = '<span class="self-m">通算</span><span class="mile-n">50</span><div style="background:var(--paper)"><svg class="bchart"><text class="goal-t">目標</text></svg></div>'; document.querySelector('#main').appendChild(box);
      const L2 = (c) => { const m = c.match(/[\d.]+/g).map(Number), f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(m[0]) + .7152 * f(m[1]) + .0722 * f(m[2]); }, R = (x, z) => +((Math.max(x, z) + .05) / (Math.min(x, z) + .05)).toFixed(2);
      const g = (e) => getComputedStyle(box.querySelector(e)), o = { self: R(L2(g('.self-m').color), L2(g('.self-m').backgroundColor)), mile: R(L2(g('.mile-n').color), L2(g('.mile-n').backgroundColor)), goal: R(L2(g('.goal-t').fill), L2(getComputedStyle(box.querySelector('div')).backgroundColor)) }; box.remove(); return o; }, t);
    ok(Object.values(con).every((o) => Object.values(o).every((v) => v >= 4.5)), '「通算○回 達成」とグラフの「目標」の字が読みやすい（明るい画面・ダークとも 4.5以上）', con); await q.context().close();
  }

  ok(!errors.length, '画面のエラーなし' + (errors.length ? '：' + errors.slice(0, 5).join(' / ') : ''));
  console.log('\n合格 ' + pass + ' / 不合格 ' + fail);
  if (fail) console.log('不合格：\n- ' + failed.join('\n- '));
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
