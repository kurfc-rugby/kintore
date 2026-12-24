// 画面の速さを測る（B9・2.34.0）。遅くなる変更に、出す前に気づくための道具
//   node dev/perf/measure.js                    … 今のコードを測って、表を出す（約3分）
//   node dev/perf/measure.js 前.json             … 結果をしまう
//   node dev/perf/measure.js --compare 前.json   … 今のコードを測って、前の結果と並べる
// 数字は機械の忙しさで揺れる（1〜2割）ので、合格・不合格には使わない。同じ機械で続けて測って、見比べるだけにする。
// 模擬サーバーを自分で立てて（ポート 8781）、少し遅いスマホのまね（計算を4倍遅く・1往復2.4秒）で測る。playwright と Chrome が要る（NODE_PATH・CHROME）
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), PORT = 8781, BASE = 'http://localhost:' + PORT + '/', RT = 2400, CPU = 4, N = 5;
const args = process.argv.slice(2), cmp = args[0] === '--compare' ? JSON.parse(fs.readFileSync(args[1], 'utf8')) : null, save = cmp ? '' : args[0] || '';
const { chromium } = require('playwright');
const wait = (ms) => new Promise((k) => setTimeout(k, ms)), mid = (l) => l.slice().sort((a, b) => a - b)[l.length >> 1];
const call = (o) => fetch(BASE + 'exec', { method: 'POST', body: JSON.stringify(Object.assign({ device: 'abcdef0123456789abcd' }, o)) }).then((r) => r.json());
const OUT = [];
const put = (name, v, unit) => { OUT.push({ name, v, unit }); const o = cmp && cmp.rows.find((x) => x.name === name); console.log('  ' + name + '：' + v + unit + (o ? '（前 ' + o.v + unit + '）' : '')); };

(async () => {
  const srv = spawn(process.execPath, ['dev/server.js', String(PORT)], { cwd: ROOT, env: Object.assign({}, process.env, { TODAY: require('../ui-clock').TODAY, SETLOG: '1' }), stdio: 'ignore' });
  process.on('exit', () => srv.kill());
  for (let i = 0; i < 60 && !(await fetch(BASE + '__now').then(() => 1, () => 0)); i++) await wait(500);
  // データ：全員のやったメニュー（2人）・動画8本・メニュー10日分
  const st = await call({ op: 'state' }), who = st.people.filter((p) => !p.admin && !['前田 剛', 'マネ 花子'].includes(p.name)).slice(0, 10), T = {};
  for (let i = 0; i < who.length; i++) { const r = await call({ op: 'register', memberId: who[i].id, pin: 'perf-pin-' + (10 + i), deviceName: 'Android' }); if (r.ok) T[who[i].name] = r.token; }
  const L = (await call({ op: 'login', memberId: st.people.find((p) => p.name === '前田 剛').id, pin: 'test-lead-1' })).token, toks = Object.values(T), first = await call({ op: 'state', token: toks[0] }), day = (n) => new Date(Date.parse(first.today + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  for (let i = 0; i < 10; i++) await call({ op: 'saveMenu', token: L, menu: { date: day(i), group: 'ALL', title: 'メニュー ' + (i + 1), content: 'スクワット\nベンチプレス\nデッドリフト', detail: '5回×5セット', note: '' } });
  for (let i = 0; i < 8; i++) await call({ op: 'saveWorkout', token: toks[0], date: day(-i - 1), items: [{ n: 'ベンチプレス', w: 60 + i, r: 8, s: 3 }], note: '' });
  const now = (await fetch(BASE + '__now').then((r) => r.json())).now;
  for (let i = 1; i < Math.min(9, toks.length); i++) await call({ op: 'clipUpload', token: toks[i], mime: 'video/webm', data: Buffer.alloc(2000, i).toString('base64'), thumb: '', recordedAt: new Date(now + 9 * 3600e3 - i * 600e3).toISOString().replace('T', ' ').slice(0, 19), code: first.clipCode });

  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox'] });
  await require('../ui-clock').fixClock(b, BASE);
  async function phone(tk) {
    const c = await b.newContext({ viewport: { width: 393, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'no-preference', locale: 'ja-JP', timezoneId: 'Asia/Tokyo', serviceWorkers: 'allow' });
    await c.route(/fonts\.(googleapis|gstatic)\.com|youtube|instagram|accounts\.google|gvt1/, (r) => r.abort());
    await c.addInitScript(([k]) => {
      const set = (a, v) => localStorage.setItem('kintoreTest.' + a, JSON.stringify(v));
      if (!localStorage.getItem('kintoreTest.guided')) { set('swdev', 1); set('token', k); set('gateOff', 1); set('guided', 9); set('newsSeen', 99); set('iconAsk', 1); set('setupDone', 1); set('kcSeen', 1); ['manager', 'leader', 'admin', 'member', 'all'].forEach((x) => set('tourAsk:' + x, 1)); }
      const P = window.__P = { seen: 0, draws: 0, ops: [] }; const f0 = window.fetch; window.fetch = function (u, o) { if (/exec/.test(u)) { try { P.ops.push(JSON.parse(o.body).op); } catch (e) { /* noop */ } } return f0.apply(this, arguments); };
      // 中身が見えた：ホームの見出しが、何にもおおわれずに画面に出たとき（.intro：起動の演出が消えてから）
      const look = () => { if (!P.seen) { const h = document.querySelector('.home-clips h2'), it = document.querySelector('.intro'); if (h && !(it && +getComputedStyle(it).opacity > 0.2)) {  const r = h.getBoundingClientRect(), e = document.elementFromPoint(r.x + 5, r.y + r.height / 2); if (e && (e === h || h.contains(e) || e.contains(h))) P.seen = performance.now(); } requestAnimationFrame(look); } }; requestAnimationFrame(look);
      const pos = () => { const o = {}; document.querySelectorAll('#main h2').forEach((e) => { o[e.innerText.slice(0, 12)] = Math.round(e.getBoundingClientRect().top + scrollY); }); return o; };
      let prev = null; P.move = 0; new MutationObserver((ms) => { if (ms.some((m) => m.target.id === 'app')) { P.draws++; requestAnimationFrame(() => { const p = pos(); if (prev) Object.keys(p).forEach((k) => { if (prev[k] != null) P.move = Math.max(P.move, Math.abs(p[k] - prev[k])); }); prev = p; }); } }).observe(document, { childList: true, subtree: true });
    }, [tk]);
    return { c, open: async () => { const p = await c.newPage(), cd = await c.newCDPSession(p); await cd.send('Emulation.setCPUThrottlingRate', { rate: CPU }); return p; } };
  }
  const delay = (ms) => fetch(BASE + '__delay?all=' + ms);

  console.log('■ 起動（計算を' + CPU + '倍遅く・1往復' + RT / 1000 + '秒）');
  await delay(RT);
  { const l = []; for (let i = 0; i < 3; i++) { const ph = await phone(toks[2]), p = await ph.open(); await p.goto(BASE); await p.waitForFunction(() => window.__P && window.__P.seen, null, { timeout: 30000 }); l.push(Math.round(await p.evaluate(() => window.__P.seen))); await ph.c.close(); } put('初めての起動：中身が見えるまで', mid(l), 'ms'); }
  for (const [label, tk] of [['選手', toks[1]], ['幹部', L]]) {
    const ph = await phone(tk); let p = await ph.open(); await p.goto(BASE); await p.waitForTimeout(RT * 3 + 2500); await p.close();
    const l = []; for (let i = 0; i < N; i++) { p = await ph.open(); await p.goto(BASE); await p.waitForTimeout(RT * 3 + 1500); l.push(await p.evaluate(() => ({ seen: Math.round(window.__P.seen), ops: window.__P.ops.filter((o) => o !== 'perf').length, move: window.__P.move, draws: window.__P.draws }))); await p.close(); }
    put('2回目からの起動（' + label + '）：中身が見えるまで', mid(l.map((x) => x.seen)), 'ms'); put('2回目からの起動（' + label + '）：通信の本数', mid(l.map((x) => x.ops)), '本'); put('2回目からの起動（' + label + '）：あとから動く大きさ', mid(l.map((x) => x.move)), 'px');
    await ph.c.close();
  }
  await delay(0);

  console.log('■ 画面を移る（押してから、描き終わるまで）');
  { const ph = await phone(L), p = await ph.open(); await p.goto(BASE); await p.waitForTimeout(3500);
    for (const [h, n] of [['#rank', 'ランキング'], ['#cal', '記録'], ['#menus', 'メニュー'], ['#members', '部員'], ['#home', 'ホーム']]) {
      const l = []; for (let i = 0; i < N; i++) { await p.evaluate((x) => { location.hash = x === '#home' ? '#rank' : '#home'; }, h); await p.waitForTimeout(700); l.push(await p.evaluate((x) => new Promise((ok) => { const t = performance.now(); location.hash = x; requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => ok(Math.round(performance.now() - t)), 0))); }), h)); await p.waitForTimeout(600); } put(n, mid(l), 'ms'); }
    await ph.c.close(); }
  await b.close();

  console.log('■ 配るファイルの大きさ（圧縮後）'); require('../build').sizes().forEach((x) => put(x.f, x.kb, 'KB'));
  if (save) { fs.writeFileSync(save, JSON.stringify({ at: new Date().toISOString(), cpu: os.cpus().length, rows: OUT }, null, 1)); console.log('しまいました：' + save); }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
