// 開いてすぐ使える・待たせない（2.34.0）の画面テスト
//   TODAY=2026-11-19 SETLOG=1 node dev/server.js 8773 を動かしてから:
//   NODE_PATH=... CHROME=... [ONLY=perf,start,cam,net,tap,sw] node dev/ui-test-speed.js [写真を出すフォルダ]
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
    const ph2 = await phone('岡本 蓮'); p = await ph2.open('', 2500); await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('kintoreTest.state2')); d.clips = d.clips.filter((c) => c.m !== d.me.id); localStorage.setItem('kintoreTest.state2', JSON.stringify(d)); }); await p.close();
    ph2.hook.state = slow(3500); p = await ph2.open('', 500); await p.tap('.nav .shoot'); await p.waitForTimeout(600); v = await camSee(p); const was = v.open; await p.waitForTimeout(4500); v = await camSee(p); ok(was && !v.open && /もう出しました/.test(v.toast), 'もう別の端末で出していたとき：返事が来たところで知らせて、カメラを閉じる', [was, v]); await p.close();
    // 日付が変わって最初の起動
    ph = await phone('藤井 翔'); p = await ph.open('', 2500); const c0 = await p.evaluate(() => JSON.parse(localStorage.getItem('kintoreTest.state2')).clipCode); await setDay(ph, p, 1); await p.close();
    const c1 = (await call({ op: 'state', token: T['藤井 翔'] })).clipCode; ph.hook.state = slow(5000); p = await ph.open('', 500); await p.tap('.nav .shoot'); await p.waitForTimeout(800); v = await camSee(p); ok(c0 !== c1 && v.open && !v.shoot && /今日の数字を受け取っています/.test(v.hint), '日付が変わって最初の起動：カメラは開くが、今日の数字が届くまで撮れない（前の日の数字で撮ると、断られて動画が消えるため）', [c0, c1, v]); await shot(p, 'cam-wait');
    await p.waitForTimeout(5500); v = await camSee(p); ok(v.open && v.shoot, '数字が届いたら、そのまま撮れるようになる', v); await shootIt(p); await p.tap('[data-act="cam-send"]'); await p.waitForTimeout(6000);
    const up = ph.ops.filter((o) => /^clip(Start|Draft|Upload)$/.test(o.op)); ok(up.length && up.every((o) => o.code === c1) && await myClips('藤井 翔') === 1, '新しい日の数字で送られ、サーバーに1本ある', up.map((o) => [o.op, o.code])); await p.close();
    // 数字を受け取れなかった → もう一度
    ph = await phone('中野 悠'); p = await ph.open('', 2500); await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('kintoreTest.state2')); d.today = '2026-11-01'; localStorage.setItem('kintoreTest.state2', JSON.stringify(d)); }); await p.close();
    ph.down = true; p = await ph.open('', 1500); await p.tap('.nav .shoot'); await p.waitForFunction(() => document.querySelector('[data-act="cam-wait"]'), null, { timeout: 60000 }).catch(() => {}); v = await camSee(p); ok(v.open && v.again && !v.shoot && /受け取れませんでした/.test(v.hint), '日付が変わって最初の起動で電波がない：撮れない理由と「もう一度」が出る', v); await shot(p, 'cam-again');
    ph.down = false; await p.tap('[data-act="cam-wait"]'); await p.waitForTimeout(2500); v = await camSee(p); ok(v.open && v.shoot, '「もう一度」で数字が届けば、撮れる', v); await p.tap('[data-act="cam-close"]'); await p.close();
    // 同じ日に一度開いていれば、電波がなくても撮れる。つながったら自動で送る
    ph = await phone('小川 陽向'); p = await ph.open('', 2500); await p.close(); ph.down = true; await ph.c.setOffline(false); p = await ph.open('', 1500); await p.tap('.nav .shoot'); await p.waitForTimeout(700); v = await camSee(p); ok(v.open && v.shoot, '電波がなくても、その日に一度開いていれば撮れる', v);
    await shootIt(p); await p.tap('[data-act="cam-send"]'); await p.waitForTimeout(3000); const q1 = await p.evaluate(() => (JSON.parse(localStorage.getItem('kintoreTest.clipQueue') || '[]')).length); ph.down = false; await p.close(); p = await ph.open('', 9000); ok(q1 === 1 && await myClips('小川 陽向') === 1, '電波がない所で撮った動画は端末に残り、次に開くと送られる', [q1, await myClips('小川 陽向')]); await p.close();
    // カメラを開いている間に、ログインが切れていたとわかる
    ph = await phone('坂本 大和'); p = await ph.open('', 2500); await p.close(); const gate = async (route) => { await wait(7000); await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: true, needLogin: true, loginAll: true, people: st0.people, today, version: st0.version, gasVersion: st0.gasVersion }) }); return true; };
    ph.hook.state = gate; ph.hook.clipDraft = async (route) => { await route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'login', message: 'ログインしてください' }) }); return true; }; p = await ph.open('', 500); await p.tap('.nav .shoot'); await p.waitForTimeout(500); await shootIt(p); await p.waitForTimeout(6000);
    v = await p.evaluate(() => ({ cam: !!document.querySelector('#cam-root .cam'), t: document.body.innerText.slice(0, 400), q: JSON.parse(localStorage.getItem('kintoreTest.clipQueue') || '[]') })); ok(!v.cam && /自分の名前を選んでください/.test(v.t) && v.q.length === 1 && v.q[0].m === id['坂本 大和'], '撮ったあとでログインが切れていたとわかったら、動画は撮った人の分として端末に残し、ログインの画面になる', v); await p.close();
  }

  if (want('net')) {
    console.log('■ 同じものを2回読まない・「送る」を待たせない');
    const cnt = (ph, op) => names(ph).filter((x) => x === op).length;
    // 動画を何本か出しておく（だれかの1本があると、一覧が出る）
    const wq = T['村上 樹']; const code = (await call({ op: 'state', token: wq })).clipCode, now = new Date((await get('__now')).now + 9 * 3600e3 - 60000).toISOString().replace('T', ' ').slice(0, 19);
    await must({ op: 'clipUpload', token: wq, mime: 'video/webm', data: 'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQRChYECGFOAZwEAAAAAAAHTEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHW', thumb: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==', recordedAt: now, code });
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
      await p.evaluate(() => { window.__n = 0; document.addEventListener('click', () => { window.__n++; }); }); await tap(A); await p.waitForTimeout(150); const n0 = await p.evaluate(() => window.__n); await tap(B); await p.waitForTimeout(480);
      const n1 = await p.evaluate(() => window.__n); for (const type of ['mousePressed', 'mouseReleased']) await cd.send('Input.dispatchMouseEvent', { type, x: B.x, y: B.y, button: 'left', clickCount: 1 }); await p.waitForTimeout(200); const n2 = await p.evaluate(() => window.__n);
      ok(n0 === 1 && n1 === 2 && n2 === 2 && await p.evaluate(() => location.hash) === '#members', '代わりに押したあとで本物のクリックが遅れて届いても、二重に押したことにならない', [n0, n1, n2]); await p.waitForTimeout(500);
      for (const type of ['mousePressed', 'mouseReleased']) await cd.send('Input.dispatchMouseEvent', { type, x: B.x, y: B.y, button: 'left', clickCount: 1 }); await p.waitForTimeout(100); ok(await p.evaluate(() => window.__n) === 3, 'そのあとの、ふつうのクリックは止めない'); await p.close();
    }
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
