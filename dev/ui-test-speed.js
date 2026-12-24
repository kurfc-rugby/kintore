// 開いてすぐ使える・待たせない（2.34.0）の画面テスト
//   TODAY=2026-11-19 SETLOG=1 node dev/server.js 8773 を動かしてから:
//   NODE_PATH=... CHROME=... [ONLY=perf,start,cam,short,home,type,net,login,tap,icon,sw] node dev/ui-test-speed.js [写真を出すフォルダ]
//   （まとめて動かすなら node dev/test-all.js speed）
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.BASE || 'http://localhost:8773/';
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
const wait = (ms) => new Promise((k) => setTimeout(k, ms));

(async () => {
  const ARGS = ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ARGS });
  await require('./ui-clock').fixClock(b, BASE);
  const st0 = await call({ op: 'state' }), id = {}; st0.people.forEach((p) => { id[p.name] = p.id; });
  const PIN = { '管理 太郎': 'test-admin-1', '前田 剛': 'test-lead-1', 'マネ 花子': 'test-mgr-01' };
  const P = ['石川 大地', '森 健太', '岡本 蓮', '藤井 翔', '中野 悠', '小川 陽向', '坂本 大和', '長谷川 湊', '西村 陸', '村上 樹', '近藤 蒼', '青木 律'];
  P.forEach((n, i) => { PIN[n] = 'spd-pin-0' + (10 + i); });
  for (const n of P) await must({ op: 'register', memberId: id[n], pin: PIN[n], deviceName: 'Android' });
  const T = {}; for (const n of Object.keys(PIN)) T[n] = (await must({ op: 'login', memberId: id[n], pin: PIN[n] })).token;
  const A = T['管理 太郎'], today = (await call({ op: 'state', token: A })).today;
  const shot = async (p, name) => { if (SHOT) { fs.mkdirSync(SHOT, { recursive: true }); await p.screenshot({ path: SHOT + '/speed-' + name + '.png' }); } };

  /** その人のスマホ。閉じて開き直せるように、ページは page() で作る。ops：送った通信・hook：操作ごとの横取り・down：電波なし */
  async function phone(name, o) {
    o = o || {};
    const c = await b.newContext(Object.assign({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'no-preference', locale: 'ja-JP', timezoneId: 'Asia/Tokyo', permissions: ['camera'], serviceWorkers: 'block' }, o.ctx || {}));
    await c.route(/fonts\.(googleapis|gstatic)\.com|youtube|instagram|accounts\.google|gvt1/, (r) => r.abort());
    await c.addInitScript(([tk]) => {
      if (localStorage.getItem('kintoreTest.guided')) return;
      const set = (k, v) => localStorage.setItem('kintoreTest.' + k, JSON.stringify(v));
      if (tk) set('token', tk); set('gateOff', 1); set('guided', 9); set('newsSeen', 99); set('iconAsk', 1); set('setupDone', 1); set('kcSeen', 1);
      ['manager', 'leader', 'admin', 'member', 'all'].forEach((x) => set('tourAsk:' + x, 1));
    }, [name ? T[name] : '']);
    await c.addInitScript(() => { // 時計を日単位で動かす（localStorage の __shift・ミリ秒）：日付が変わって最初に開いたときを試す
      const R = Date, sh = () => +localStorage.getItem('__shift') || 0;
      class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + sh()); } static now() { return R.now() + sh(); } } window.Date = D;
    });
    const ph = { c, ops: [], hook: {}, down: false, name };
    await c.route(BASE + 'exec', async (route) => {
      let q = {}; try { q = JSON.parse(route.request().postData() || '{}'); } catch (e) { /* noop */ }
      ph.ops.push(Object.assign({ _at: Date.now() }, q));
      try {
        if (ph.down) { await route.abort('internetdisconnected'); return; }
        const h = ph.hook[q.op];
        if (h && await h(route, q)) return;
        await route.continue();
      } catch (e) { /* 画面が通信をやめた */ }
    });
    /** 開く。hash：アドレス・ms：開いてから待つ長さ・init：開く前に画面の中で動かすもの */
    ph.open = async (hash, ms, init) => {
      const p = await c.newPage(); p.setDefaultTimeout(9000);
      p.on('pageerror', (e) => errors.push(name + '：' + e.message));
      p.asked = []; p.on('dialog', (d) => { p.asked.push(d.message()); d.accept(); });
      if (init) await p.addInitScript(init);
      ph.ops.length = 0; await p.goto(BASE + (hash || '')); if (ms !== 0) await p.waitForTimeout(ms || 1800);
      return p;
    };
    return ph;
  }
  const act = (p, a, d) => p.evaluate(([x, y]) => { const e = document.createElement('button'); e.dataset.act = x; Object.assign(e.dataset, y || {}); e.hidden = true; document.body.appendChild(e); e.click(); e.remove(); }, [a, d]);
  const text = (p, s) => p.evaluate((q) => { const e = document.querySelector(q); return e ? e.innerText : ''; }, s).then(flat);
  const names = (ph) => ph.ops.map((o) => o.op);
  const p0 = async (n) => new Date(Date.parse(today + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10); // 今日から n 日

  if (want('perf')) {
    console.log('■ 速さの記録：1日1回・だれの記録かわからない形で送る');
    const ph = await phone('石川 大地'); let p = await ph.open();
    ok(!names(ph).includes('perf'), '初めての起動（前に読んだ情報がない）は数えない'); await p.reload(); await p.waitForTimeout(1500); ok(!names(ph).includes('perf'), '読み込み直しは数えない'); await p.close();
    p = await ph.open(); const s = ph.ops.find((o) => o.op === 'perf');
    ok(s && Number.isInteger(s.s) && Number.isInteger(s.f) && s.f >= s.s && s.k === 'p' || (s && s.k === 'a'), '2回目からの起動で、時間の区切りの番号を送る', s);
    ok(s && Object.keys(s).filter((k) => k !== '_at').sort().join() === 'f,k,op,s,v', 'ログインの印・端末の印・名前は付けない', s); await p.close();
    p = await ph.open(); ok(!names(ph).includes('perf'), '同じ日の2回目は送らない'); await p.evaluate(() => localStorage.removeItem('kintoreTest.perfDay')); await p.close();
    p = await ph.open('', 0); await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(1800);
    ok(!names(ph).includes('perf'), '途中で裏に回った起動は数えない'); await p.close();
    ph.hook.state = async (route) => { await wait(2300); await route.continue(); return true; }; p = await ph.open('', 4200); const s2 = ph.ops.find((o) => o.op === 'perf'); ok(s2 && s2.f >= 4 && s2.f > s2.s, '最新の情報が遅ければ、その区切りになる', s2); delete ph.hook.state; await ph.c.close();
    const ad = await phone('管理 太郎'); p = await ad.open('#logs'); await act(p, 'perf-open'); await p.waitForTimeout(700); const t = await text(p, '#sheet-root .sheet'); ok(/中身が見えるまで/.test(t) && /[23]回・/.test(t) && /だれの記録かは残していません/.test(t), '管理者は、操作履歴から版と機種の種類ごとの時間を見られる', t); await shot(p, 'perf'); await ad.c.close();
  }

  // ---- 撮る ----
  const slow = (ms) => async () => { await wait(ms); return false; }; // その操作の返事を遅らせる
  const setDay = async (ph, p, days) => { await get('__shift?days=' + days); await p.evaluate((d) => localStorage.setItem('__shift', String((+localStorage.getItem('__shift') || 0) + d * 864e5)), days); };
  const camSee = (p) => p.evaluate(() => { const c = document.querySelector('#cam-root .cam'), b = c && c.querySelector('.cam-shoot'); return { open: !!c, shoot: !!(b && !b.disabled), hint: ((c && c.querySelector('.cam-hint')) || {}).innerText || '', again: !!(c && c.querySelector('[data-act="cam-wait"]')), toast: [...document.querySelectorAll('.toast')].map((e) => e.innerText).join(' ／ ') }; });
  const shootIt = async (p) => { await p.waitForTimeout(500); await p.tap('#cam-root .cam-shoot:not([disabled])'); await p.waitForSelector('[data-act="cam-send"]', { timeout: 15000 }); };
  const myClips = async (n) => { const r = await call({ op: 'state', token: T[n] }); return r.clips.filter((c) => c.m === id[n] && c.d === r.today && c.st !== 'canceled').length; };

  if (want('start')) {
    console.log('■ 開いてすぐ、前に読んだ中身が出る');
    let ph = await phone('石川 大地'); let p = await ph.open('', 300);
    ok(await p.evaluate(() => !!document.querySelector('.intro')), 'はじめて開いたとき（まだ何も読んでいない）は、これまでどおり起動の演出が出る'); await p.waitForTimeout(2500); await p.close();
    ph.hook.state = slow(5000); p = await ph.open('', 700);
    let v = await p.evaluate(() => { const e = document.querySelector('.home-clips'), r = e && e.getBoundingClientRect(), at = r && document.elementFromPoint(innerWidth / 2, r.top + 30); return { intro: !!document.querySelector('.intro'), seen: !!(at && e.contains(at)), shoot: !!document.querySelector('.nav .shoot'), mine: !!document.querySelector('.view-home') && /今日の動画/.test(document.querySelector('#main').innerText) }; });
    ok(!v.intro && v.seen && v.shoot, '2回目からは、返事を待たずに中身が見えていて「撮る」もある（返事が5秒かかるとき・開いて0.7秒後）', v); await shot(p, 'start');
    // あとから返事が来ても、画面がずれない
    const at = () => p.evaluate(() => [...document.querySelectorAll('#main h2, #main .card, #main .home-clips')].filter((e) => e.offsetParent).slice(0, 14).map((e) => (e.innerText || '').slice(0, 12).replace(/\s+/g, ' ') + '@' + Math.round(e.getBoundingClientRect().top + scrollY))); // 上から順の位置
    const y0 = await at(); await p.waitForTimeout(6500); const y1 = await at(); ok(JSON.stringify(y0) === JSON.stringify(y1), '返事が来ても、出ていたものの位置が変わらない', [y0, y1]);
    delete ph.hook.state; await p.close();
    // 前の版がしまった情報（だれのログインで読んだかの印がない）・ほかの人のログインで読んだ情報 → 「わたし」は使わない
    for (const [t, by] of [['前の版がしまった情報（だれのログインで読んだかの印がない）', null], ['ほかの人のログインで読んだ情報', 'xxxxxxxx']]) {
      ph.hook.state = slow(4000); p = await ph.open('', 700, by === null ? () => { const d = JSON.parse(localStorage.getItem('kintoreTest.state2') || 'null'); if (d) { delete d.savedBy; localStorage.setItem('kintoreTest.state2', JSON.stringify(d)); } } : () => { const d = JSON.parse(localStorage.getItem('kintoreTest.state2') || 'null'); if (d) { d.savedBy = 'xxxxxxxx'; localStorage.setItem('kintoreTest.state2', JSON.stringify(d)); } });
      await p.tap('.nav .shoot'); await p.waitForTimeout(500); v = await camSee(p); ok(!v.open && /読み込んでいます/.test(v.toast), t + '：だれかを確かめるまで撮れない（「選手だけです」とは言わない）', v);
      delete ph.hook.state; await p.waitForTimeout(4500); await p.close();
    }
    // ログインが切れていた
    ph = await phone('森 健太'); p = await ph.open('', 2500); await p.close(); ph.hook.state = async (route, q) => { await wait(2500); await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, needLogin: true, loginAll: true, people: st0.people, today, version: st0.version, gasVersion: st0.gasVersion }) }); return true; };
    p = await ph.open('', 600); ok(/今日の動画/.test(await text(p, '#main')), 'ログインが切れていても、返事が来るまでは前の中身が出る'); await p.waitForTimeout(4000);
    v = await p.evaluate(() => ({ t: document.body.innerText.slice(0, 200), st: !!localStorage.getItem('kintoreTest.state2') })); ok(/自分の名前を選んでください/.test(v.t) && !v.st, '返事が来たら、ログインの画面になり、しまっていた情報も消える', v); await p.close();
    // 幹部：前回の「わたし」で出る。保存はサーバーが確かめる
    ph = await phone('前田 剛'); p = await ph.open('#manage', 2500); await p.close(); ph.hook.state = slow(4000); p = await ph.open('#manage', 900);
    v = await text(p, '#main'); ok(v.length > 40 && !/ログイン/.test(v), '幹部：メニューの画面も、返事を待たずに出る', v.slice(0, 80)); await p.close(); delete ph.hook.state;
    // 字体の一覧（Google）がいつまでも返ってこない
    ph = await phone('石川 大地'); p = await ph.open('', 2500); await p.close(); await ph.c.route(/fonts\.googleapis/, () => new Promise(() => {})); p = await ph.c.newPage(); await p.goto(BASE, { waitUntil: 'commit' }); await p.waitForTimeout(2500);
    v = await p.evaluate(() => { const f = performance.getEntriesByName('first-contentful-paint')[0]; return { fcp: f ? Math.round(f.startTime) : 0, t: document.querySelector('#main') ? document.querySelector('#main').innerText.length : 0, pre: [...document.querySelectorAll('link[rel="preconnect"]')].map((e) => new URL(e.href).hostname + (e.crossOrigin === null ? '' : '+')).join(' ') }; });
    ok(v.fcp > 0 && v.fcp < 2000 && v.t > 40, '字体の一覧が届かなくても、画面が出る（前は、届くまで真っ白）', v); ok(/script\.google\.com\+ script\.googleusercontent\.com\+/.test(v.pre), 'サーバーへの接続を先に始める指定がある（本物の通信と同じ、ログイン情報を付けない形）', v.pre); await p.close();
    // 演出を出さない設定・2回目の演出の印
    ph = await phone('', {}); p = await ph.open('', 300); ok(await p.evaluate(() => !!document.querySelector('.intro')), 'ログインしていない人の1回目は、演出が出る'); await p.close();
  }
  if (want('cam')) {
    console.log('■ 開いてすぐ撮れる・日付が変わったら数字が届くまで待つ・電波がなくても撮れる');
    let ph = await phone('岡本 蓮'); let p = await ph.open('', 2500); await p.close();
    ph.hook.state = slow(6000); p = await ph.open('', 500); await p.tap('.nav .shoot'); await p.waitForTimeout(700); let v = await camSee(p); ok(v.open && v.shoot, '返事が来る前（6秒かかるとき）でも、カメラが開いて撮れる', v);
    await shootIt(p); await p.tap('[data-act="cam-send"]'); await p.waitForTimeout(9000); ok(await myClips('岡本 蓮') === 1, '撮って送った動画が、サーバーに1本ある', await myClips('岡本 蓮')); delete ph.hook.state; await p.close();
    // 送ったあとに、ほかの端末で開く：前の情報では「まだ」→ 返事で「もう出した」とわかる
    const ph2 = await phone('岡本 蓮'); p = await ph2.open('', 2500); await p.close(); // しまってある情報は、閉じるときにしまい直すので、次に開く直前に書きかえる
    ph2.hook.state = slow(3500); p = await ph2.open('', 500, () => { const d = JSON.parse(localStorage.getItem('kintoreTest.state2')); d.clips = d.clips.filter((c) => c.m !== d.me.id); localStorage.setItem('kintoreTest.state2', JSON.stringify(d)); }); await p.tap('.nav .shoot'); await p.waitForTimeout(600); v = await camSee(p); const was = v.open; await p.waitForTimeout(4500); v = await camSee(p); ok(was && !v.open && /もう出しました/.test(v.toast), 'もう別の端末で出していたとき：返事が来たところで知らせて、カメラを閉じる', [was, v]); await p.close();
    // 日付が変わって最初の起動
    ph = await phone('藤井 翔'); p = await ph.open('', 2500); const c0 = await p.evaluate(() => JSON.parse(localStorage.getItem('kintoreTest.state2')).clipCode); await setDay(ph, p, 1); await p.close();
    const c1 = (await call({ op: 'state', token: T['藤井 翔'] })).clipCode; ph.hook.state = slow(5000); p = await ph.open('', 500); await p.tap('.nav .shoot'); await p.waitForTimeout(800); v = await camSee(p); ok(c0 !== c1 && v.open && !v.shoot && /今日の数字を受け取っています/.test(v.hint), '日付が変わって最初の起動：カメラは開くが、今日の数字が届くまで撮れない（前の日の数字で撮ると、断られて動画が消えるため）', [c0, c1, v]); await shot(p, 'cam-wait');
    await p.waitForTimeout(5500); v = await camSee(p); ok(v.open && v.shoot, '数字が届いたら、そのまま撮れるようになる', v); await shootIt(p); await p.tap('[data-act="cam-send"]'); await p.waitForTimeout(6000);
    const up = ph.ops.filter((o) => /^clip(Start|Draft|Upload)$/.test(o.op)); ok(up.length && up.every((o) => o.code === c1) && await myClips('藤井 翔') === 1, '新しい日の数字で送られ、サーバーに1本ある', up.map((o) => [o.op, o.code])); await p.close(); await get('__shift?days=-1'); // サーバーの日付を元に戻す
    // 数字を受け取れなかった → もう一度
    ph = await phone('中野 悠'); p = await ph.open('', 2500); await p.close();
    ph.down = true; p = await ph.open('', 1500, () => { const d = JSON.parse(localStorage.getItem('kintoreTest.state2')); d.today = '2026-11-01'; localStorage.setItem('kintoreTest.state2', JSON.stringify(d)); }); await p.tap('.nav .shoot'); await p.waitForFunction(() => document.querySelector('[data-act="cam-wait"]'), null, { timeout: 60000 }).catch(() => {}); v = await camSee(p); ok(v.open && v.again && !v.shoot && /受け取れませんでした/.test(v.hint), '日付が変わって最初の起動で電波がない：撮れない理由と「もう一度」が出る', v); await shot(p, 'cam-again');
    ph.down = false; await p.tap('[data-act="cam-wait"]'); await p.waitForTimeout(2500); v = await camSee(p); ok(v.open && v.shoot, '「もう一度」で数字が届けば、撮れる', v); await p.tap('[data-act="cam-close"]'); await p.close();
    // 同じ日に一度開いていれば、電波がなくても撮れる。つながったら自動で送る
    ph = await phone('小川 陽向'); p = await ph.open('', 2500); await p.close(); ph.down = true; await ph.c.setOffline(false); p = await ph.open('', 1500); await p.tap('.nav .shoot'); await p.waitForTimeout(700); v = await camSee(p); ok(v.open && v.shoot, '電波がなくても、その日に一度開いていれば撮れる', v);
    await shootIt(p); await p.tap('[data-act="cam-send"]'); await p.waitForTimeout(3000); const q1 = await p.evaluate(() => (JSON.parse(localStorage.getItem('kintoreTest.clipQueue') || '[]')).length); ph.down = false; await p.close(); p = await ph.open('', 9000); ok(q1 === 1 && await myClips('小川 陽向') === 1, '電波がない所で撮った動画は端末に残り、次に開くと送られる', [q1, await myClips('小川 陽向')]); await p.close();
    // カメラを開いている間に、ログインが切れていたとわかる
    ph = await phone('坂本 大和'); p = await ph.open('', 2500); await p.close(); const gate = async (route) => { await wait(7000); await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, needLogin: true, loginAll: true, people: st0.people, today, version: st0.version, gasVersion: st0.gasVersion }) }); return true; };
    ph.hook.state = gate; ph.hook.clipDraft = async (route) => { await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'login', message: 'ログインしてください' }) }); return true; }; p = await ph.open('', 500); await p.tap('.nav .shoot'); await p.waitForTimeout(500); await shootIt(p); await p.waitForTimeout(6000);
    v = await p.evaluate(() => ({ cam: !!document.querySelector('#cam-root .cam'), t: document.body.innerText.slice(0, 400), q: JSON.parse(localStorage.getItem('kintoreTest.clipQueue') || '[]') })); ok(!v.cam && /自分の名前を選んでください/.test(v.t) && v.q.length === 1 && v.q[0].m === id['坂本 大和'], '撮ったあとでログインが切れていたとわかったら、動画は撮った人の分として端末に残し、ログインの画面になる', v); await p.close();
    // 撮っている2秒の途中で、ログインが切れていたとわかる：撮り終わるのを待ってから、しまう
    ph = await phone('村上 樹'); p = await ph.open('', 2500); await p.close(); let letGo; const held = new Promise((k) => { letGo = k; }); ph.hook.state = async (route) => { await held; await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, needLogin: true, loginAll: true, people: st0.people, today, version: st0.version, gasVersion: st0.gasVersion }) }); return true; };
    ph.hook.clipDraft = async (route) => { await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'login', message: 'ログインしてください' }) }); return true; }; p = await ph.open('', 500); await p.tap('.nav .shoot'); await p.waitForSelector('[data-act="cam-shoot"]', { timeout: 8000 }); await p.waitForTimeout(600);
    await p.tap('[data-act="cam-shoot"]'); await p.waitForSelector('.cam.rec'); await p.waitForTimeout(500); letGo(); await p.waitForTimeout(300); for (let i = 0; i < 4; i++) { await p.evaluate(() => window.dispatchEvent(new Event('online'))); await p.waitForTimeout(110); } // 「ログインが切れている」という返事が、続けて何回も届く
    const mid = await p.evaluate(() => !!document.querySelector('#cam-root .cam.rec')), nState = ph.ops.filter((o) => o.op === 'state').length; await p.waitForTimeout(2600);
    v = await p.evaluate(async () => ({ cam: !!document.querySelector('#cam-root .cam'), t: document.body.innerText.slice(0, 400), q: JSON.parse(localStorage.getItem('kintoreTest.clipQueue') || '[]'), size: await new Promise((k) => { const r = indexedDB.open('kintoreTest.clips', 1); r.onsuccess = () => { if (!r.result.objectStoreNames.contains('q')) { k([]); return; } const g = r.result.transaction('q').objectStore('q').getAll(); g.onsuccess = () => k(g.result.map((x) => x.buf.byteLength)); }; }) }));
    ok(mid && nState >= 3 && !v.cam && /自分の名前を選んでください/.test(v.t) && v.q.length === 1 && v.q[0].m === id['村上 樹'] && v.size.length === 1 && v.size[0] > 5000, '撮っている途中でログインが切れていたとわかっても、撮り終わるのを待って、動画を端末に残す', [mid, nState, v]); await p.close();
    // しまっている間（ふつうは一瞬。ここでは0.7秒に延ばす）に「送る」を押す：ログインが切れたあとなので、だれの動画かわからない形でしまい直さない
    ph = await phone('村上 樹'); p = await ph.open('', 2500); await p.close(); const held2 = new Promise((k) => { letGo = k; }); ph.hook.state = async (route) => { await held2; await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, needLogin: true, loginAll: true, people: st0.people, today, version: st0.version, gasVersion: st0.gasVersion }) }); return true; };
    ph.hook.clipDraft = async (route) => { await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'login', message: 'ログインしてください' }) }); return true; }; p = await ph.open('', 500); await p.evaluate(() => { const o = Blob.prototype.arrayBuffer; Blob.prototype.arrayBuffer = function () { return new Promise((k) => setTimeout(k, 700)).then(() => o.call(this)); }; });
    await p.tap('.nav .shoot'); await p.waitForSelector('[data-act="cam-shoot"]', { timeout: 8000 }); await p.waitForTimeout(600); await p.tap('[data-act="cam-shoot"]'); await p.waitForSelector('.cam.rec'); await p.waitForTimeout(500); letGo(); await p.waitForSelector('[data-act="cam-send"]', { timeout: 8000 }); await p.waitForTimeout(250); await p.evaluate(() => document.querySelector('[data-act="cam-send"]').click()); await p.waitForTimeout(2600);
    v = await p.evaluate(async () => ({ cam: !!document.querySelector('#cam-root .cam'), q: JSON.parse(localStorage.getItem('kintoreTest.clipQueue') || '[]'), m: await new Promise((k) => { const r = indexedDB.open('kintoreTest.clips', 1); r.onsuccess = () => { if (!r.result.objectStoreNames.contains('q')) { k([]); return; } const g = r.result.transaction('q').objectStore('q').getAll(); g.onsuccess = () => k(g.result.map((x) => x.m)); }; }) }));
    ok(!v.cam && v.q.length === 1 && v.q[0].m === id['村上 樹'] && v.m.length === 1 && v.m[0] === id['村上 樹'], 'しまっている間に「送る」を押しても、動画は撮った人の分のまま', v); await p.close();
    // 端末の保存が返ってこない：いつまでも待たず、カメラを閉じてログインの画面にする
    ph = await phone('村上 樹'); p = await ph.open('', 2500); await p.close(); const held3 = new Promise((k) => { letGo = k; }); ph.hook.state = async (route) => { await held3; await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, needLogin: true, loginAll: true, people: st0.people, today, version: st0.version, gasVersion: st0.gasVersion }) }); return true; };
    ph.hook.clipDraft = async (route) => { await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'login', message: 'ログインしてください' }) }); return true; }; p = await ph.open('', 500); await p.evaluate(() => { const T = IDBDatabase.prototype.transaction; IDBDatabase.prototype.transaction = function (...a) { if (a[1] === 'readwrite') { window.__put = 1; return { objectStore: () => ({ put: () => ({}) }) }; } return T.apply(this, a); }; });
    await p.tap('.nav .shoot'); await p.waitForSelector('[data-act="cam-shoot"]', { timeout: 8000 }); await p.waitForTimeout(600); await shootIt(p); letGo(); await p.waitForTimeout(4000); const at4 = await p.evaluate(() => [!!document.querySelector('#cam-root .cam'), window.__put]); await p.waitForTimeout(5500);
    v = await p.evaluate(() => ({ cam: !!document.querySelector('#cam-root .cam'), t: document.body.innerText.slice(0, 400), toast: (document.querySelector('#toast-root') || document.body).innerText.slice(-120) })); ok(at4[0] && at4[1] === 1 && !v.cam && /自分の名前を選んでください/.test(v.t), '端末の保存が返ってこなくても、8秒であきらめてカメラを閉じ、ログインの画面にする', [at4, v]); await p.close();
  }

  if (want('gate')) {
    console.log('■ 使っている途中で、ログインが切れていたとわかる：開いていた画面を閉じ、入れかけは残す');
    const need = JSON.stringify(await call({ op: 'state' })), gone = async (route) => { await route.fulfill({ contentType: 'application/json', body: need }); return true; }; ok(JSON.parse(need).needLogin === true, '（ログインが切れているときの、サーバーの返事）');
    const see = (p) => p.evaluate(() => ({ sheet: (document.querySelector('#sheet-root .sheet h2') || {}).textContent || '', login: !!document.querySelector('.login-gate'), toast: document.querySelector('#toast-root').innerText, lock: document.body.classList.contains('sheet-open') }));
    const late = async (nm) => { const ph = await phone(nm); let p = await ph.open('', 2500); await p.close(); let go; const held = new Promise((k) => { go = k; }); ph.hook.state = async (route) => { await held; return gone(route); }; p = await ph.open('', 700); return { ph, p, go }; };
    // やったメニューを入れている途中（返事が届く直前に打った分も残る）
    let { ph, p, go } = await late('中野 悠'), n0 = errors.length; await act(p, 'wk-open', {}); await p.waitForSelector('#sheet-root .wk-ex'); await p.locator('#sheet-root .wk-n').first().fill('ベンチプレス'); await p.locator('#sheet-root input[name="w"]').first().fill('60'); await p.waitForTimeout(500);
    ph.hook.state = gone; go(); await p.evaluate(() => { const r = document.querySelector('#sheet-root input[name="r"]'); r.value = '7'; r.dispatchEvent(new Event('input', { bubbles: true })); }); await p.waitForTimeout(1200);
    let v = await see(p); ok(!v.sheet && !v.lock && v.login && /入れかけの内容は残してあります/.test(v.toast) && !/15分/.test(v.toast) && errors.length === n0, 'やったメニューを入れている途中：画面が閉じてログインの画面になり、入れかけが残っていることを知らせる', [v, errors.slice(n0)]); await shot(p, 'gate-wk');
    // 本人がログインし直すと、続きから入れられる
    const login = async (nm) => { ph.hook = {}; await p.selectOption('.login-name select', id[nm]); await p.waitForTimeout(300); await p.fill('input[name="pin"]', PIN[nm]); await p.tap('.login-gate button[type="submit"]'); await p.waitForSelector('.view-home', { timeout: 9000 }); await p.waitForTimeout(800); }, vals = () => p.evaluate(() => [...document.querySelectorAll('#sheet-root .wk-ex')].map((e) => [e.querySelector('.wk-n').value, (e.querySelector('input[name="w"]') || {}).value, (e.querySelector('input[name="r"]') || {}).value]));
    await login('中野 悠'); await act(p, 'wk-open', {}); await p.waitForSelector('#sheet-root .wk-ex'); await p.waitForTimeout(400); v = await vals(); ok(v.length >= 1 && v[0][0] === 'ベンチプレス' && v[0][1] === '60' && v[0][2] === '7', 'ログインし直すと、続きから入れられる（届く直前に打った回数も残っている）', v); await p.close();
    // ほかの入力画面：15分のあいだは、ログインし直すと続きから入れられる
    ({ ph, p, go } = await late('前田 剛')); n0 = errors.length; await act(p, 'exreq-new', {}); await p.waitForTimeout(500); const T1 = await see(p), F = '#sheet-root form textarea, #sheet-root form input[type="text"]', has = await p.locator(F).count(); if (has) await p.locator(F).first().fill('膝の痛み'); go(); await p.waitForTimeout(1200); v = await see(p);
    ok(has && T1.sheet && !v.sheet && v.login && /入れかけの内容は残してあります/.test(v.toast) && /15分/.test(v.toast) && errors.length === n0, '入力画面（' + T1.sheet + '）：閉じてログインの画面になり、入れかけが残っていることを知らせる', [has, T1, v, errors.slice(n0)]);
    await login('前田 剛'); await act(p, 'exreq-new', {}); await p.waitForTimeout(600); v = has ? await p.locator(F).first().inputValue() : ''; ok(v === '膝の痛み', 'ログインし直して同じ画面を開くと、続きから入れられる', v); await p.close();
    // 見るだけの画面・何も入れていない画面
    for (const [nm, a, h] of [['小川 陽向', 'icon-edit', '自分のアイコン'], ['前田 剛', 'body-bulk', '']]) {
      const x = await late(nm); n0 = errors.length; await act(x.p, a, {}); await x.p.waitForTimeout(900); const b4 = await see(x.p); x.go(); await x.p.waitForTimeout(1200); v = await see(x.p); ok(b4.sheet && (!h || b4.sheet === h) && !v.sheet && !v.lock && v.login && /ログインが切れました。もう一度ログインしてください/.test(v.toast) && errors.length === n0, '開いていた画面（' + b4.sheet + '）を閉じて、ログインの画面にする', [b4, v, errors.slice(n0)]); await x.p.close();
    }
  }

  if (want('short')) {
    console.log('■ アイコンの長押し →「今日の1本を撮る」');
    const mf = await get('manifest.webmanifest'), sc = (mf.shortcuts || [])[0]; ok(sc && sc.url === './#home/shoot' && (await Promise.all(sc.icons.map((i) => fetch(BASE + i.src).then((r) => r.ok)))).every(Boolean), 'アイコンの近道の指定があり、絵もある', sc);
    let ph = await phone('長谷川 湊'), p = await ph.open('', 2500); await p.close(); ph.hook.state = slow(4000); p = await ph.open('#home/shoot', 700); let v = await camSee(p); ok(v.open && v.shoot && await p.evaluate(() => location.hash) === '#home', '返事を待たずにカメラが開く（アドレスはふつうのホームに戻す）', [v, await p.evaluate(() => location.hash)]);
    await p.waitForTimeout(4500); v = await camSee(p); ok(v.open && v.shoot, '最新の情報が届いても、カメラはそのまま', v); await p.tap('[data-act="cam-close"]'); await p.waitForTimeout(500); v = await p.evaluate(() => [!!document.querySelector('#cam-root .cam'), !!document.querySelector('.view-home')]); ok(!v[0] && v[1], '閉じるとホーム', v); delete ph.hook.state;
    await p.evaluate(() => { location.hash = '#members'; }); await p.waitForTimeout(600); await p.evaluate(() => { location.hash = '#home/shoot'; }); await p.waitForTimeout(900); v = await camSee(p); ok(v.open, 'アプリを開いているときに押しても、カメラが開く', v); await p.close();
    // もう出した・選手でない・ログインしていない
    ph = await phone('村上 樹'); p = await ph.open('', 2500); if (!(await myClips('村上 樹'))) { await p.tap('.nav .shoot'); await p.waitForTimeout(600); await shootIt(p); await p.tap('[data-act="cam-send"]'); await p.waitForTimeout(5000); } await p.close(); p = await ph.open('#home/shoot', 1500); v = await camSee(p); ok(!v.open && /もう出しました/.test(v.toast), 'もう出した日は、出したことを知らせる', v); await p.close();
    ph = await phone('マネ 花子'); p = await ph.open('#home/shoot', 2500); v = await camSee(p); ok(!v.open && /選手だけ/.test(v.toast), '選手でない人には、選手だけだと知らせる', v); await p.close();
    ph = await phone(''); p = await ph.open('#home/shoot', 2000); v = await camSee(p); ok(!v.open && /自分の名前を選んでください/.test(await text(p, 'body')), 'ログインしていなければ、ログインの画面'); await p.selectOption('.login-name select', id['長谷川 湊']); await p.waitForTimeout(300); await p.fill('input[name="pin"]', PIN['長谷川 湊']); await p.tap('.login-gate button[type="submit"]'); await p.waitForTimeout(2500); v = await camSee(p); ok(v.open, 'ログインしたら、カメラが開く', v); await p.close();
    // カメラを開いている間は、お知らせを上にかぶせない
    ph = await phone('長谷川 湊'); p = await ph.open('', 2500); await p.close(); p = await ph.open('#home/shoot', 3500, () => { localStorage.setItem('kintoreTest.newsSeen', '6'); }); v = await p.evaluate(() => [!!document.querySelector('#cam-root .cam'), document.querySelector('#guide-root').innerHTML.length, localStorage.getItem('kintoreTest.newsSeen')]); ok(v[0] && !v[1] && v[2] === '6', 'カメラを開いている間は、アップデート情報を上に出さない（次に開いたときに出す）', v); await p.close();
  }

  /** ホームの見出し・カードの位置（あとから中身が届いて、下の物がずれないか） */
  const places = (p) => p.evaluate(() => { const o = {}; document.querySelectorAll('#main h2, #main .wk-ask, #main .clip-strip, #main .board, #main .banner').forEach((e) => { const r = e.getBoundingClientRect(); if (r.height) o[(e.tagName === 'H2' ? e.innerText.replace(/\s+/g, ' ').slice(0, 14) : '.' + String(e.className).split(' ')[0])] = Math.round(r.top + scrollY); }); return o; });
  const moved = (x, y) => Object.keys(Object.assign({}, x, y)).filter((k) => x[k] !== y[k]).map((k) => k + ' ' + x[k] + '→' + y[k]);

  if (want('home')) {
    console.log('■ ホーム：あとからカードが出て、下の物がずれない');
    const hold = (ph, ms) => ['state', 'workouts', 'wkPRs', 'clips', 'clipThumbs'].forEach((o) => { ph.hook[o] = slow(ms); });
    let ph = await phone('西村 陸'), p = await ph.open('', 2500);
    // 1本目を出した直後
    await p.tap('.nav .shoot'); await p.waitForTimeout(600); ph.hook.workouts = slow(3000); await shootIt(p); await p.tap('[data-act="cam-send"]'); await p.waitForFunction(() => !document.querySelector('#cam-root .cam'), null, { timeout: 20000 }); await p.waitForTimeout(400);
    ok(/記録しますか/.test(await text(p, '.wk-ask')), '動画を出した直後：「今日のトレーニング」のカードが、読み込みを待たずに出る', await text(p, '.wk-ask')); let y0 = await places(p); await p.tap('.wk-ask [data-act="wk-open"]'); await p.waitForTimeout(400); ok(/読み込んでいます/.test(await text(p, '#sheet-root .sheet-b')), '読み込みの途中で「記録する」を押しても、エラーにならずに待つ', await text(p, '#sheet-root .sheet-b'));
    await p.waitForSelector('#sheet-root .wk-ex', { timeout: 8000 }); ok(names(ph).filter((x) => x === 'workouts').length === 1, '読み込みは1回だけ', names(ph)); delete ph.hook.workouts;
    await p.fill('#sheet-root .wk-n', 'スクワット'); await p.keyboard.press('Enter'); await p.locator('#sheet-root input[name="w"]').nth(0).fill('80'); await p.locator('#sheet-root input[name="r"]').nth(0).fill('5'); await p.waitForTimeout(400); ph.hook.saveWorkout = slow(2500); await p.evaluate(() => document.querySelector('#sheet-root form').requestSubmit()); await p.waitForTimeout(500);
    ok(/やったメニュー：1種目・1セット/.test(await text(p, '.wk-ask')), '「保存」を押したら、カードもすぐ入れた中身になる', await text(p, '.wk-ask')); const y1 = await places(p); await p.waitForTimeout(3200); ok(!moved(y1, await places(p)).length, '裏で保存できたとき、画面がずれない', moved(y1, await places(p))); delete ph.hook.saveWorkout; await p.close();
    // 次に開いたとき
    hold(ph, 3000); p = await ph.open('', 700); ok(/やったメニュー：1種目・1セット/.test(await text(p, '.wk-ask')), '次に開いたとき：返事が来る前から、今日のやったメニューが出ている', await text(p, '.wk-ask')); y0 = await places(p); await p.waitForTimeout(7500); ok(!moved(y0, await places(p)).length, '全部届いても、下の物がずれない（選手）', moved(y0, await places(p))); await shot(p, 'home');
    // 失敗したとき（保存できていないことが、カードと上のお知らせでわかる）
    ph.hook = {}; await p.evaluate(() => { localStorage.setItem('kintoreTest.wkSkip', '""'); }); ph.hook.saveWorkout = async (route) => { await route.abort('internetdisconnected'); return true; }; await act(p, 'wk-open', {}); await p.waitForSelector('#sheet-root .wk-ex'); await p.locator('#sheet-root input[name="r"]').nth(0).fill('6'); await p.waitForTimeout(400); await p.evaluate(() => document.querySelector('#sheet-root form').requestSubmit()); await p.waitForTimeout(5000); ok(/未保存/.test(await text(p, '.wk-wait')), '保存できなかったら、ホームに「未保存」と出る', await text(p, '.wk-wait')); ph.hook = {}; await p.close();
    // 幹部：「自己ベストを更新した人」
    await must({ op: 'saveWorkout', token: T['森 健太'], date: await p0(-3), items: [{ n: 'ベンチプレス', w: 70, r: 5, s: 1 }], note: '' }); await must({ op: 'saveWorkout', token: T['森 健太'], date: await p0(-1), items: [{ n: 'ベンチプレス', w: 75, r: 5, s: 1 }], note: '' });
    ph = await phone('前田 剛'); p = await ph.open('', 4000); ok(/自己ベストを更新した人/.test(await text(p, '#main')), '（幹部のホームに「自己ベストを更新した人」が出ている）'); await p.close(); hold(ph, 3000); p = await ph.open('', 700); ok(/自己ベストを更新した人/.test(await text(p, '#main')), '幹部：次に開いたとき、返事が来る前から出ている'); y0 = await places(p); await p.waitForTimeout(7500); ok(!moved(y0, await places(p)).length, '全部届いても、下の物がずれない（幹部）', moved(y0, await places(p)));
    ok(await p.evaluate(() => !!localStorage.getItem('kintoreTest.homeSeen')), '（端末に、前の内容がある）'); ph.hook = {}; await p.goto(BASE + '#settings'); await p.waitForTimeout(700); await act(p, 'logout', {}); await p.waitForTimeout(1500); ok(await p.evaluate(() => !localStorage.getItem('kintoreTest.homeSeen') && !localStorage.getItem('kintoreTest.state2')), 'ログアウトすると、端末から消える', p.asked); await p.close(); T['前田 剛'] = (await must({ op: 'login', memberId: id['前田 剛'], pin: PIN['前田 剛'] })).token; // ログアウトしたので、ログインし直しておく
    // ほかの人のログインの分は使わない
    ph = await phone('中野 悠'); p = await ph.open('', 2500); await p.close(); hold(ph, 4000); p = await ph.open('', 700, () => { localStorage.setItem('kintoreTest.homeSeen', JSON.stringify({ tk: 'xxxxxxxx', wk: { d: '2026-11-19', v: { ex: 9, sets: 9 } } })); }); ok(!/9種目/.test(await text(p, '#main')), 'ほかの人のログインで読んだ分は使わない'); await p.close();
  }
  if (want('type')) {
    console.log('■ 文字を打っている途中に、画面を作り直さない');
    let ph = await phone('前田 剛'), p = await ph.open('', 2500); await p.close(); ph.hook.state = slow(2500); p = await ph.open('#exlist', 900); const Q = '[data-act-input="exl2-q"]', cd = await ph.c.newCDPSession(p);
    await p.waitForSelector(Q); await p.tap(Q); await p.evaluate((q) => { window.__el = document.querySelector(q); }, Q); await p.keyboard.type('スク'); await p.waitForTimeout(3200); let v = await p.evaluate((q) => ({ same: document.querySelector(q) === window.__el, on: document.activeElement === window.__el, v: document.querySelector(q).value }), Q);
    ok(names(ph).includes('state') && v.same && v.on && v.v === 'スク', '検索の文字を打っている途中に最新の情報が届いても、欄がそのまま', v); await p.keyboard.type('ワット'); ok(await p.inputValue(Q) === 'スクワット', '続けて打てる', await p.inputValue(Q));
    await p.evaluate(() => document.activeElement.blur()); await p.waitForTimeout(900); v = await p.evaluate((q) => ({ same: document.querySelector(q) === window.__el, v: document.querySelector(q).value }), Q); ok(!v.same && v.v === 'スクワット', '欄から離れたら、待たせていた描き直しをする（打った文字はそのまま）', v); delete ph.hook.state;
    // 欄から離れるきっかけになったボタンが効く
    await p.tap(Q); await p.keyboard.type('x'); await p.evaluate(() => window.__lastLoadAgo(61000)); await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(1500); await p.tap('.nav a[href="#home"]'); await p.waitForTimeout(900); ok(await p.evaluate(() => location.hash) === '#home' && await p.evaluate(() => !!document.querySelector('.view-home')), '描き直しを待たせているときに押したボタンも、ふつうに効く');
    // 過去のメニュー：日本語の変換
    await must({ op: 'saveMenu', token: A, menu: { date: today, group: 'ALL', title: '胸の日', content: 'ベンチプレス', detail: '', note: '' } }); await must({ op: 'saveMenu', token: A, menu: { date: today, group: 'ALL', title: '脚の日', content: 'スクワット', detail: '', note: '' } });
    await p.evaluate(() => { location.hash = '#archive'; }); await p.waitForSelector('.search', { timeout: 9000 }); await p.waitForTimeout(500); await p.tap('.search'); await p.evaluate(() => { window.__el = document.querySelector('.search'); });
    await cd.send('Input.imeSetComposition', { text: 'む', selectionStart: 1, selectionEnd: 1 }); await p.waitForTimeout(500); v = await p.evaluate(() => document.querySelector('.search') === window.__el); await cd.send('Input.imeSetComposition', { text: 'むね', selectionStart: 2, selectionEnd: 2 }); await p.waitForTimeout(100); await cd.send('Input.insertText', { text: '胸' }); await p.waitForTimeout(600);
    ok(v && await p.inputValue('.search') === '胸' && await p.locator('#arch-list .arch li').count() === 1 && /胸の日/.test(await text(p, '#arch-list')), '過去のメニューの検索：変換の途中で切れない（前は「む胸」になった）。一覧も絞られる', [v, await p.inputValue('.search'), await text(p, '#arch-list')]);
    await p.fill('.search', 'ないもの'); await p.waitForTimeout(500); ok(/見つかりません/.test(await text(p, '#arch-list')), '見つからないとき'); await p.fill('.search', ''); await p.waitForTimeout(500); ok(await p.locator('#arch-list .arch li').count() >= 2, '消すと全部に戻る'); await p.close();
    // ログインの画面：入れかけの暗証番号
    ph = await phone(''); p = await ph.open('', 2000); await p.selectOption('.login-name select', id['森 健太']); await p.waitForTimeout(400); await p.fill('input[name="pin"]', 'abc'); await p.evaluate(() => { document.activeElement.blur(); window.__lastLoadAgo(61000); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(1800);
    ok(names(ph).filter((x) => x === 'state').length === 2 && await p.inputValue('input[name="pin"]') === 'abc', 'ログインの画面：ほかのアプリを見て戻っても、入れかけの暗証番号が消えない', [names(ph), await p.inputValue('input[name="pin"]')]); await p.close();
    // ログインが切れたときは、打っている途中でも待たない
    ph = await phone('前田 剛'); p = await ph.open('#exlist', 2500); await p.tap(Q); await p.keyboard.type('ベ'); ph.hook.state = async (route) => { await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, needLogin: true, loginAll: true, people: st0.people, today, version: st0.version, gasVersion: st0.gasVersion }) }); return true; }; await p.evaluate(() => { window.__lastLoadAgo(61000); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(1500);
    ok(/自分の名前を選んでください/.test(await text(p, 'body')), 'ログインが切れていたら、打っている途中でもログインの画面にする'); await p.close();
  }
  if (want('net')) {
    console.log('■ 同じものを2回読まない・「送る」を待たせない');
    const cnt = (ph, op) => names(ph).filter((x) => x === op).length;
    // 動画を何本か出しておく（だれかの1本があると、一覧が出る）
    const wq = T['村上 樹']; const code = (await call({ op: 'state', token: wq })).clipCode, now = new Date((await get('__now')).now + 9 * 3600e3 - 60000).toISOString().replace('T', ' ').slice(0, 19);
    if (!(await myClips('村上 樹'))) await must({ op: 'clipUpload', token: wq, mime: 'video/webm', data: 'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwEAAAAAAAHTEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHW', thumb: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==', recordedAt: now, code });
    let ph = await phone('近藤 蒼'), p = await ph.open('', 3000); await p.close(); p = await ph.open('', 2500);
    ok(cnt(ph, 'state') === 1 && cnt(ph, 'clips') === 0 && await p.locator('.clip-strip .clip-card').count() >= 1, '開いたとき：一覧は読み込み1回で届いた分を出し、同じ一覧をもう1回読みに行かない', names(ph));
    await p.tap('.home-clips .more'); await p.waitForTimeout(900); ok(cnt(ph, 'clips') === 0 && await p.locator('.clip-grid .clip-card').count() >= 1, 'すぐに「すべて見る」を開いたときも、読みに行かない', names(ph));
    ok(await p.locator('.clip-grid .clip-card .clip-th img').count() >= 1, '動画の絵も出ている', names(ph));
    await p.evaluate(() => window.__lastLoadAgo(11000)); await p.tap('.nav a[href="#home"]'); await p.waitForTimeout(700); await p.tap('.home-clips .more'); await p.waitForTimeout(900); ok(cnt(ph, 'clips') >= 1, '10秒より前に読んだ情報なら、裏で最新の一覧を読む', names(ph));
    await p.close();
    // 読んでいる途中の返事が遅いとき
    ph.hook.state = slow(3000); p = await ph.open('', 1500); ok(cnt(ph, 'clips') === 0, '読み込んでいる途中も、同じ一覧を読みに行かない', names(ph)); await p.waitForTimeout(2500); ok(cnt(ph, 'clips') === 0, '届いたあとも読みに行かない', names(ph)); delete ph.hook.state;
    // カメラを開いている間は、やったメニューの読み込みをしない。「送る」は、ほかの読み込みに待たされない
    await p.close(); ph = await phone('青木 律'); p = await ph.open('', 2500); await p.tap('.nav .shoot'); await p.waitForTimeout(600); await shootIt(p); await p.waitForTimeout(1500);
    ph.hook.memberHistory = slow(4000); await p.evaluate((i) => { window.__api('memberHistory', { memberId: i }).catch(() => {}); window.__api('memberHistory', { memberId: i, x: 2 }).catch(() => {}); }, id['青木 律']); await p.waitForTimeout(300); ph.ops.length = 0; const t0 = Date.now(); await p.tap('[data-act="cam-send"]'); await p.waitForTimeout(1500);
    const st = ph.ops.find((o) => o.op === 'clipStart'); ok(st && st._at - t0 < 700, '「送る」の知らせは、ほかの読み込みが2本たまっていても待たない', st && st._at - t0);
    await p.waitForFunction(() => !document.querySelector('#cam-root .cam'), null, { timeout: 20000 }).catch(() => {}); const closed = Date.now(); await p.waitForTimeout(4500);
    const wk0 = ph.ops.find((o) => o.op === 'workouts'); ok(wk0 && wk0._at > closed - 250, 'カメラの裏では、やったメニューを読みに行かない（閉じてから読む）', wk0 && wk0._at - closed);
    ok(cnt(ph, 'workouts') === 1 && /記録しますか/.test(await text(p, '#main')), 'カメラが閉じたら1回だけ読み、「今日のトレーニング」のカードが出る', [names(ph), (await text(p, '.wk-ask')).slice(0, 60)]); delete ph.hook.memberHistory; await p.close();
    // 書く操作の返事に付いてきた最新の情報は、ほかの読み込みが動いても使える
    ph = await phone('前田 剛'); p = await ph.open('', 2500); ph.hook.memberHistory = slow(1500); ph.hook.wkNames = slow(200); ph.ops.length = 0;
    await p.evaluate(async (i) => { const o = [window.__api('memberHistory', { memberId: i }).catch(() => {})]; const w = window.__api('saveTemplate', { template: { title: 'ためし', group: 'ALL', content: 'プランク', detail: '', note: '', video: '', repeat: [] } }); o.push(window.__api('wkNames').catch(() => {})); await w; await new Promise((k) => setTimeout(k, 100)); await window.__reload(); await Promise.all(o); }, id['青木 律']);
    ok(cnt(ph, 'saveTemplate') === 1 && cnt(ph, 'state') === 0, '保存の返事に付いてきた最新の情報を使い、もう1回読みに行かない（順番待ちの読み込みがあっても）', names(ph)); await p.close();
  }

  if (want('login')) {
    console.log('■ ログインの返事に、最新の情報が付いてくる');
    let ph = await phone(''), p = await ph.open('', 2000); await p.selectOption('.login-name select', id['森 健太']); await p.waitForTimeout(300); await p.fill('input[name="pin"]', PIN['森 健太']); ph.ops.length = 0; ph.hook.login = slow(1500); ph.hook.state = slow(1500);
    let t0 = Date.now(); await p.tap('.login-gate button[type="submit"]'); await p.waitForSelector('.nav', { timeout: 15000 }); t0 = Date.now() - t0; ok(t0 < 2900 && names(ph).filter((x) => x === 'state').length === 0, 'ログイン：1往復でホームが出る（1回の通信に1.5秒かかるとき。前は2往復で3秒以上）', [t0, names(ph)]);
    ok(await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('kintoreTest.state2')), k = JSON.parse(localStorage.getItem('kintoreTest.token')); return !!(d && d.me && d.savedBy === k.slice(-8)); }), '次に開いたときのために、新しいログインの印でしまってある'); await p.close(); ph.hook = {}; p = await ph.open('', 700); ok(/今日の動画/.test(await text(p, '#main')), '開き直しても、すぐ出る'); await p.close();
    // 暗証番号がちがう
    ph = await phone(''); p = await ph.open('', 2000); await p.selectOption('.login-name select', id['森 健太']); await p.waitForTimeout(300); await p.fill('input[name="pin"]', 'chigau-99'); await p.tap('.login-gate button[type="submit"]'); await p.waitForTimeout(1200); ok(/暗証番号が違います/.test(await text(p, 'body')) && !(await p.$('.nav')), '暗証番号がちがうときは、これまでどおり');
    // はじめての登録
    const nw = st0.people.find((x) => x.name === '遠藤 朝陽'); await p.selectOption('.login-name select', nw.id); await p.waitForTimeout(300); await p.fill('input[name="pin"]', 'spd-pin-099'); await p.fill('input[name="pin2"]', 'spd-pin-099'); ph.ops.length = 0; await p.tap('.login-gate button[type="submit"]'); await p.waitForSelector('.nav', { timeout: 15000 }); await p.waitForTimeout(500); ok(names(ph).filter((x) => x === 'state').length === 0 && /ようこそ/.test(await p.evaluate(() => document.body.innerText)), 'はじめての登録も、1往復でホームが出る', names(ph)); await p.close();
    // 小さい画面では、ログイン画面を下へ送ってから押す。次の画面は、いちばん上から
    ph = await phone('', { ctx: { viewport: { width: 640, height: 340 } } }); p = await ph.open('', 2000); await p.selectOption('.login-name select', id['森 健太']); await p.waitForTimeout(300); await p.fill('input[name="pin"]', PIN['森 健太']);
    await p.evaluate(() => window.scrollTo(0, 9999)); await p.waitForTimeout(100); const y0 = await p.evaluate(() => scrollY); await p.tap('.login-gate button[type="submit"]'); await p.waitForSelector('.nav', { timeout: 15000 }); await p.waitForTimeout(500);
    ok(y0 > 60 && await p.evaluate(() => scrollY) === 0, 'ログイン画面を下へ送って押しても、ホームはいちばん上から始まる', [y0, await p.evaluate(() => scrollY)]); await p.close();
  }

  if (want('tap')) {
    console.log('■ 画面が切りかわる動きの途中で押しても効く');
    const run = async (label, init) => {
      const ph = await phone('西村 陸'), p = await ph.open('', 2500, init), cd = await ph.c.newCDPSession(p);
      const pos = (h) => p.locator('.nav a[href="' + h + '"]').boundingBox().then((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 }));
      const tap = async (q) => { await cd.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [q] }); await cd.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
      const A = await pos('#rank'), B = await pos('#members'), H = await pos('#home'); const got = {};
      await p.evaluate(() => { window.__hash = []; window.addEventListener('hashchange', () => window.__hash.push(location.hash)); });
      for (const gap of [60, 200, 330]) { let k = 0; for (let i = 0; i < 3; i++) { await tap(H); await p.waitForTimeout(1300); await tap(A); await p.waitForTimeout(gap); await tap(B); await p.waitForTimeout(1300); if (await p.evaluate(() => location.hash) === '#members') k++; } got[gap] = k; }
      const n = await p.evaluate(() => window.__hash.length); // H・A・B で3回ずつ×9。代わりに押した分が二重になっていないか（はじめのHは、もうホームなので数えない）
      ok(Object.values(got).every((x) => x === 3) && n === 26, label, [got, n]); await p.close();
    };
    await run('続けて押した2つ目が効く（0.06・0.2・0.33秒後）');
    // iPhone のまね：動きの途中に触ったときの、クリックが届かない・動きの絵（html）に当たる
    const mark = "window.addEventListener('touchstart', () => { window.__in = !!document.documentElement.dataset.vt; }, true);";
    await run('クリックが届かない端末でも、2つ目が効く（1回だけ）', mark + "window.addEventListener('click', (e) => { if (e.isTrusted && window.__in) { window.__in = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);");
    await run('動きの絵に当たる端末でも、2つ目が効く（1回だけ）', mark + "window.addEventListener('click', (e) => { if (e.isTrusted && window.__in) { window.__in = false; Object.defineProperty(e, 'target', { value: document.documentElement }); e.preventDefault(); } }, true);");
{ // 代わりに押したあとで、本物のクリックが遅れて届いたとき
      const ph = await phone('西村 陸'), p = await ph.open('', 2500, mark + "window.addEventListener('click', (e) => { if (e.isTrusted && window.__in) { window.__in = false; e.stopImmediatePropagation(); e.preventDefault(); } }, true);"), cd = await ph.c.newCDPSession(p);
      const pos = (h) => p.locator('.nav a[href="' + h + '"]').boundingBox().then((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 })), A = await pos('#rank'), B = await pos('#members');
      const tap = async (q) => { await cd.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [q] }); await cd.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
      await p.evaluate(() => { window.__n = 0; document.addEventListener('click', () => { window.__n++; }); }); await tap(A); await p.waitForTimeout(150); const n0 = await p.evaluate(() => window.__n); await tap(B); await p.waitForTimeout(300);
      const n1 = await p.evaluate(() => window.__n); for (const type of ['mousePressed', 'mouseReleased']) await cd.send('Input.dispatchMouseEvent', { type, x: B.x, y: B.y, button: 'left', clickCount: 1 }); await p.waitForTimeout(200); const n2 = await p.evaluate(() => window.__n);
      ok(n0 === 1 && n1 === 2 && n2 === 2 && await p.evaluate(() => location.hash) === '#members', '代わりに押したあとで本物のクリックが遅れて届いても、二重に押したことにならない', [n0, n1, n2]); await p.waitForTimeout(500);
      for (const type of ['mousePressed', 'mouseReleased']) await cd.send('Input.dispatchMouseEvent', { type, x: B.x, y: B.y, button: 'left', clickCount: 1 }); await p.waitForTimeout(100); ok(await p.evaluate(() => window.__n) === 3, 'そのあとの、ふつうのクリックは止めない');
      // 代わりに押した直後（0.4秒以内）に、同じ所をもう一度さわる：2回目は本物なので、止めない。切りかわりの動きが重ならないよう、動きの無いボタンで試す
      await p.waitForTimeout(700); await p.evaluate(() => { const d = document.createElement('button'); d.id = 'zz'; d.type = 'button'; d.style.cssText = 'position:fixed;left:40px;top:300px;width:120px;height:60px;z-index:9999'; document.body.appendChild(d); window.__z = 0; d.addEventListener('click', () => { window.__z++; }); });
      const Z = { x: 100, y: 330 }; await tap(A); await p.waitForTimeout(120); await tap(Z); await p.waitForTimeout(190); const z1 = await p.evaluate(() => window.__z); await tap(Z); await p.waitForTimeout(250); const z2 = await p.evaluate(() => window.__z);
      ok(z1 === 1 && z2 === 2, '代わりに押したすぐあとに、もう一度さわった分も効く', [z1, z2]); await p.close();
    }
  }

  if (want('icon')) {
    console.log('■ アイコンの写真：保存が終わったあと・閉じたあとに動きが届いても、エラーにならない');
    const ph = await phone('長谷川 湊'), F = require('path').join(__dirname, 'fixtures-face.jpg'), cd = {};
    let p = await ph.open('', 2500, () => { const c0 = URL.createObjectURL, r0 = URL.revokeObjectURL; window.__url = { c: 0, r: 0 }; URL.createObjectURL = function (x) { if (x instanceof File) window.__url.c++; return c0.call(URL, x); }; URL.revokeObjectURL = function (u) { window.__url.r++; return r0.call(URL, u); }; });
    const edit = async () => { await act(p, 'icon-edit', {}); await p.waitForSelector('.ice', { timeout: 5000 }).catch(() => {}); if (!(await p.$('.ice'))) { await act(p, 'icon-ask-go', {}); await p.waitForSelector('.ice', { timeout: 5000 }); } await p.click('[data-act="ice-kind"][data-v="p"]'); await p.waitForTimeout(250); };
    await edit(); await p.setInputFiles('#ice-file', F); await p.waitForSelector('#ice-crop'); await p.waitForTimeout(300); const n0 = errors.length; cd.s = await ph.c.newCDPSession(p);
    ph.hook.setIcon = slow(900); const bx = await p.locator('#ice-crop').boundingBox(), cx = bx.x + bx.width / 2, cy = bx.y + bx.height / 2; await p.click('[data-act="ice-save"]'); await cd.s.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
    for (let i = 0; i < 45; i++) { await cd.s.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx + (i % 20) - 10, y: cy + (i % 10) }] }).catch(() => {}); await p.waitForTimeout(40); } await cd.s.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }).catch(() => {});
    ok(errors.length === n0 && !(await p.$('.ice')) && /アイコンを変えました/.test(await p.evaluate(() => document.querySelector('#toast-root').innerText)), '保存している間に写真を動かし続けても、エラーにならずに閉じる', errors.slice(n0)); delete ph.hook.setIcon;
    // 写真を読んでいる間に閉じて、別の画面を開いた
    await edit(); await p.evaluate(async () => { const c = document.createElement('canvas'); c.width = 2400; c.height = 1800; const g = c.getContext('2d'); for (let i = 0; i < 3000; i++) { g.fillStyle = 'hsl(' + (i * 7) % 360 + ',70%,50%)'; g.fillRect(Math.random() * 2400, Math.random() * 1800, 40, 40); } const b = await new Promise((k) => c.toBlob(k, 'image/png')); const f = document.querySelector('#ice-file'), dt = new DataTransfer(); dt.items.add(new File([b], 'a.png', { type: 'image/png' })); f.files = dt.files; f.dispatchEvent(new Event('change', { bubbles: true })); const x = document.createElement('button'); x.dataset.act = 'sheet-close'; x.hidden = true; document.body.appendChild(x); x.click(); x.dataset.act = 'feedback-new'; x.remove(); });
    await act(p, 'wk-open', {}); await p.waitForTimeout(1800); ok(errors.length === n0 && !(await p.$('.ice')) && !!(await p.$('#sheet-root .wk-ex')), '写真を読んでいる間に閉じて別の画面を開いても、その画面がアイコンの画面に変わらない', [errors.slice(n0), await text(p, '#sheet-root .sheet-h')]); await act(p, 'sheet-close', {}); await p.waitForTimeout(400);
    // 保存を待っている間に閉じた
    await edit(); await p.setInputFiles('#ice-file', F); await p.waitForSelector('#ice-crop'); await p.waitForTimeout(200); ph.hook.setIcon = slow(1200); await p.click('[data-act="ice-save"]'); await p.waitForTimeout(150); await act(p, 'sheet-close', {}); await act(p, 'wk-open', {}); await p.waitForTimeout(2200); ok(!!(await p.$('#sheet-root .wk-ex')) && errors.length === n0, '保存を待つ間に閉じて別の画面を開いたら、その画面は閉じない', await text(p, '#sheet-root .sheet-h')); delete ph.hook.setIcon;
    const u = await p.evaluate(() => window.__url); ok(u.c === 3 && u.r >= 3, '選んだ写真の置き場は、読み終わったら手放す', u); await p.close();
  }

  if (want('sw')) {
    console.log('■ しまってある画面を先に出す・新しい版への切りかわり');
    // 模擬サーバーの前に、GitHub Pages のまね（10分の控え・配信網に残った前のページ）をする中継を立てる
    const http = require('http'), PORT = +new URL(BASE).port, VP = PORT + 1000, URL2 = 'http://localhost:' + VP + '/';
    const cur = (await fetch(BASE).then((r) => r.text())).match(/app\.js\?v=([^"]+)/)[1], next = cur.replace(/(-t\d+)?$/, '-t99');
    const G = { ver: 'old', slow: 0, page: '', app: '', until: 0, log: [] }; // page・app：'plain'＝番号なしのページだけ前のまま・'all'＝until まで全部前のまま
    const px = http.createServer((q, s2) => {
      const u = q.url.split('?')[0];
      const r = http.request({ port: PORT, path: q.url, method: q.method, headers: Object.assign({}, q.headers, { host: 'localhost:' + PORT, 'accept-encoding': 'identity' }) }, (x) => {
        const bs = []; x.on('data', (d) => bs.push(d)); x.on('end', async () => {
          let buf = Buffer.concat(bs); const h = Object.assign({}, x.headers); delete h['content-length']; delete h['transfer-encoding'];
          if (!/^\/(exec|__)/.test(u)) { h['cache-control'] = 'max-age=600'; G.log.push(q.url); }
          if (/^\/$|\.js$/.test(u) && G.ver === 'new') {
            const stale = Date.now() < G.until && ((u === '/' && (G.page === 'all' || (G.page === 'plain' && !/\?v=/.test(q.url)))) || (u === '/app.js' && G.app === 'all'));
            if (!stale) { let t = buf.toString().split(cur).join(next); if (u === '/') t = t.replace('<body>', '<body><meta id="newpage">'); if (u === '/app.js') t += '\n;window.__newapp = 1;'; buf = Buffer.from(t); }
          }
          if (u === '/' && G.slow) await wait(G.slow);
          s2.writeHead(x.statusCode, h); s2.end(buf);
        });
      });
      r.on('error', () => { s2.writeHead(502); s2.end(); }); q.pipe(r);
    });
    await new Promise((k) => px.listen(VP, k));
    const off = (await get('__now')).now - Date.now();
    const user = async (name) => {
      Object.assign(G, { ver: 'old', slow: 0, page: '', app: '', until: 0 });
      const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', serviceWorkers: 'allow' });
      await c.addInitScript(([tk]) => { if (localStorage.getItem('kintoreTest.guided')) return; const set = (k, v) => localStorage.setItem('kintoreTest.' + k, JSON.stringify(v)); set('swdev', 1); set('token', tk); set('gateOff', 1); set('guided', 9); set('newsSeen', 99); set('iconAsk', 1); set('setupDone', 1); set('kcSeen', 1); ['manager', 'leader', 'admin', 'member', 'all'].forEach((x) => set('tourAsk:' + x, 1)); }, [T[name]]);
      const o = { c }; o.open = async (ms) => { if (o.p) await o.p.close(); o.p = await c.newPage(); o.p.on('pageerror', (e) => errors.push('sw：' + e.message)); const t0 = Date.now(); await o.p.goto(URL2); await o.p.waitForSelector('.nav', { timeout: 20000 }); o.ms = Date.now() - t0; await o.p.waitForTimeout(ms || 300); return o.p; };
      o.see = () => o.p.evaluate(async () => { const g = await navigator.serviceWorker.getRegistration(), o2 = { page: document.getElementById('newpage') ? '新' : '前', app: window.__newapp ? '新' : '前', bar: !!document.getElementById('update-bar'), wait: !!(g && g.waiting), kept: {} }; for (const k of await caches.keys()) { const h = await (await caches.open(k)).match('./'); o2.kept[k.replace(/^.*-(?=\d)/, '')] = h ? (/id="newpage"/.test(await h.text()) ? '新' : '前') : 'なし'; } return o2; });
      await o.open(2500); return o;
    };
    let u = await user('石川 大地'); G.slow = 6000; await u.open(200); ok(u.ms < 2500, '2回目からは、ページをネットに取りに行くのを待たずに出る（ページの返事が6秒かかるとき）', u.ms); G.slow = 0;
    // 新しい版を出した：何も触っていなければ、自分で切りかわる
    G.ver = 'new'; await u.open(300); let s = await u.see(); ok(s.page === '前' && s.app === '前', '新しい版を出した直後：まず今の画面がすぐ出る', s); await u.p.waitForTimeout(5000); s = await u.see(); ok(s.page === '新' && s.app === '新' && !s.bar && s.kept[next] === '新' && Object.keys(s.kept).length === 1, '何も触っていなければ、数秒で新しい版に切りかわる（前の版の控えは消える）', s); await u.c.close();
    // 番号のないページだけ、配信網に前のものが残っている
    u = await user('森 健太'); Object.assign(G, { ver: 'new', page: 'plain', until: Date.now() + 600000 }); await u.open(6000); s = await u.see(); ok(s.page === '新' && s.app === '新' && s.kept[next] === '新', '配信網に前のページが残っていても、新しい版の中に古いページをしまわない（前の案では、次の版まで古い画面のままになった）', s); await u.open(1500); s = await u.see(); ok(s.page === '新', '閉じて開き直しても、新しいまま', s); await u.c.close();
    // 全部まだ前のもの → あとで届く
    u = await user('岡本 蓮'); Object.assign(G, { ver: 'new', page: 'all', until: Date.now() + 7000 }); await u.open(3500); s = await u.see(); ok(s.page === '前' && s.app === '前' && !s.wait && !s.bar, '新しい版がまだそろっていないとき：今の版のまま使える', s); await u.p.waitForTimeout(4500); await u.open(6000); s = await u.see(); ok(s.page === '新' && s.app === '新', 'そろったあとに開くと、切りかわる', s); await u.c.close();
    u = await user('藤井 翔'); Object.assign(G, { ver: 'new', app: 'all', until: Date.now() + 6000 }); await u.open(3500); s = await u.see(); ok(s.page === '前' && !s.wait, 'app.js だけ前のものが残っているときも、混ざった版にしない', s); await u.c.close();
    // 使っている途中
    u = await user('中野 悠'); G.ver = 'new'; await u.open(100); await u.p.tap('.view-home h2, .home-clips h2'); await u.p.waitForTimeout(5000); s = await u.see(); ok(s.page === '前' && s.bar && s.wait, '触ったあとは、勝手に読み直さずに「更新する」を出す', s); await u.p.tap('[data-act="sw-update"]'); await u.p.waitForTimeout(3000); s = await u.see(); ok(s.page === '新' && s.app === '新', '「更新する」で切りかわる', s); await u.c.close();
    // アイコンの長押しからカメラを開いているとき
    u = await user('坂本 大和'); await u.c.grantPermissions(['camera'], { origin: 'http://localhost:' + VP }); G.ver = 'new'; if (u.p) await u.p.close(); u.p = await u.c.newPage(); await u.p.goto(URL2 + '#home/shoot'); await u.p.waitForTimeout(6500); s = await u.see(); ok(s.page === '前' && s.wait && await u.p.evaluate(() => !!document.querySelector('#cam-root .cam')), 'カメラを開いている間は、新しい版に切りかえない（切りかえると、カメラが閉じてしまう）', s); await u.c.close();
    // ファイルを直接開いたとき（アプリの画面ではない）
    u = await user('青木 律'); { const q = await u.c.newPage(), r = await q.goto(URL2 + 'manifest.webmanifest').catch(() => null), t = r ? await r.text().catch(() => '') : ''; ok(/start_url/.test(t) && !/<body>/.test(t), 'ファイルを直接開いたら、アプリの画面ではなく、そのファイルが出る', t.slice(0, 60)); await q.close(); } await u.open(600); s = await u.see(); ok(s.page === '前' && /今日の動画/.test(await text(u.p, '#main')), 'そのあとも、アプリはふつうに開く', s); await u.c.close();
    // 電波がない
    u = await user('小川 陽向'); await u.c.setOffline(true); await u.open(800); ok(u.ms < 2500 && /今日の動画/.test(await text(u.p, '#main')), '電波がなくても、すぐ中身が出る', u.ms); await u.c.close();
    px.close();
  }

  ok(!errors.length, '画面のエラーなし' + (errors.length ? '：' + errors.slice(0, 5).join(' / ') : ''));
  console.log('\n合格 ' + pass + ' / 不合格 ' + fail);
  if (fail) console.log('不合格：\n- ' + failed.join('\n- '));
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
