// 開いてすぐ使える・待たせない（2.34.0）の画面テスト
//   TODAY=2026-11-19 SETLOG=1 node dev/server.js 8773 を動かしてから:
//   NODE_PATH=... CHROME=... [ONLY=perf] node dev/ui-test-speed.js [写真を出すフォルダ]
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

  ok(!errors.length, '画面のエラーなし' + (errors.length ? '：' + errors.slice(0, 5).join(' / ') : ''));
  console.log('\n合格 ' + pass + ' / 不合格 ' + fail);
  if (fail) console.log('不合格：\n- ' + failed.join('\n- '));
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
