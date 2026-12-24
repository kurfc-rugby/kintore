// ログインの切りかえ（ログアウト・ログイン切れ・同じ端末で別の人）と、取り消された動画のお知らせ（2.32.0-t20）の画面テスト
//   TODAY=2026-11-19 SETLOG=1 node dev/server.js 8771 を動かしてから:
//   NODE_PATH=... CHROME=... node dev/ui-test-login.js [写真を出すフォルダ]
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.BASE || 'http://localhost:8771/';
const SHOT = process.argv[2] || '';
const only = (process.env.ONLY || '').split(',').filter(Boolean);
const want = (k) => !only.length || only.includes(k);
let pass = 0, fail = 0;
const failed = [], errors = [];
function ok(cond, label) { if (cond) { pass++; console.log('  ✓ ' + label); } else { fail++; failed.push(label); console.log('  ✗ ' + label); } }
const call = (o) => fetch(BASE + 'exec', { method: 'POST', body: JSON.stringify(o) }).then((r) => r.json());
const get = (u) => fetch(BASE + u).then((r) => r.json());
const wait = (ms) => new Promise((k) => setTimeout(k, ms));
const flat = (t) => String(t || '').replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();
const jst = (ms) => new Date(ms + 9 * 3600000).toISOString().replace('T', ' ').slice(0, 19);

(async () => {
  const ARGS = ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
  const launch = async () => { const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ARGS }); await require('./ui-clock').fixClock(b, BASE); return b; };
  let b = await launch();
  const st0 = await call({ op: 'state' }), idOf = (n) => st0.people.find((p) => p.name === n).id, nameOf = (i) => (st0.people.find((p) => p.id === i) || {}).name;
  const PIN = { '管理 太郎': 'test-admin-1', '前田 剛': 'test-lead-1', 'マネ 花子': 'test-mgr-01' };
  ['石川 大地', '森 健太', '岡本 蓮', '藤井 翔', '中野 悠', '小川 陽向', '坂本 大和', '長谷川 湊', '西村 陸', '村上 樹', '近藤 蒼', '青木 律'].forEach((n, i) => { PIN[n] = 'login-pin-' + i; });
  let A = (await call({ op: 'login', memberId: idOf('管理 太郎'), pin: PIN['管理 太郎'] })).token;
  const reg = (n) => call({ op: 'register', memberId: idOf(n), pin: PIN[n], deviceName: 'Android' });
  const tok = async (n) => (await call({ op: 'login', memberId: idOf(n), pin: PIN[n] })).token;
  const drop = async (n) => { const r = await call({ op: 'unregister', token: A, memberId: idOf(n) }); if (!r.ok) throw new Error('unregister ' + JSON.stringify(r)); };
  const clipsOf = async (n) => ((await call({ op: 'state', token: A })).clips || []).filter((c) => c.m === idOf(n));
  const doneToday = async (n) => { const s = await call({ op: 'state', token: A }); return s.records.some((r) => r[0] === idOf(n) && r[1] === s.today && r[2] === 1); };
  const shot = async (p, name) => { if (SHOT) { fs.mkdirSync(SHOT, { recursive: true }); await p.screenshot({ path: SHOT + '/' + name + '.png' }); } };

  async function login(p, name) {
    await p.waitForSelector('select[data-act-change="login-pick"]', { timeout: 15000 });
    const v = await p.evaluate((nm) => { const o = [...document.querySelectorAll('select[data-act-change="login-pick"] option')].find((x) => x.textContent.startsWith(nm)); return o ? o.value : ''; }, name);
    await p.selectOption('select[data-act-change="login-pick"]', v); await p.waitForTimeout(300);
    await p.fill('form[data-form="mlogin"] input[name="pin"]', PIN[name]); await p.click('form[data-form="mlogin"] button[type="submit"]');
  }
  const inside = (p) => p.waitForSelector('.nav', { timeout: 15000 }).then(() => p.waitForTimeout(900));
  /** 新しい端末で開いて、ログインする。sw：裏の係（Service Worker）も動かす */
  async function open(name, opt) {
    opt = opt || {};
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce', locale: 'ja-JP', timezoneId: 'Asia/Tokyo', permissions: ['camera', 'background-sync'], serviceWorkers: opt.sw ? 'allow' : 'block' });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    if (opt.sw) await ctx.addInitScript(() => localStorage.setItem('kintoreTest.swdev', '1')); // 開発用サーバーでも Service Worker を使う
    await ctx.addInitScript(() => {
      const set = (k, v) => localStorage.setItem('kintoreTest.' + k, JSON.stringify(v));
      set('guided', 9); set('newsSeen', 99); set('iconAsk', 1); set('setupDone', 1); set('kcSeen', 1);
      ['manager', 'leader', 'admin', 'member', 'all'].forEach((x) => set('tourAsk:' + x, 1));
    });
    const p = await ctx.newPage(); p.setDefaultTimeout(12000);
    p.on('pageerror', (e) => errors.push((name || '') + '：' + e.message));
    p.asked = []; p.on('dialog', (d) => { p.asked.push(d.message()); d.accept(); });
    p.ops = []; p.hook = {}; p.down = false; // down：電波がない　hook：{ 操作の名前: async (route, o) => true なら自分で返した }
    await p.route(BASE + 'exec', async (route) => {
      let o = {}; try { o = JSON.parse(route.request().postData() || '{}'); } catch (e) { /* noop */ }
      p.ops.push(o);
      try {
        if (p.down) { await route.abort('internetdisconnected'); return; }
        const h = p.hook[o.op];
        if (h && await h(route, o)) return;
        await route.continue();
      } catch (e) { /* 画面が通信をやめた */ }
    });
    await p.goto(BASE); await p.waitForSelector('.login-gate');
    if (name) { await login(p, name); await inside(p); }
    return p;
  }
  const act = (p, a) => p.evaluate((x) => { const e = document.createElement('button'); e.dataset.act = x; e.hidden = true; document.body.appendChild(e); e.click(); e.remove(); }, a);
  const text = (p, s) => p.locator(s).first().innerText({ timeout: 1500 }).then(flat, () => '');
  const queue = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('kintoreTest.clipQueue') || '[]'));
  const kept = (p) => p.evaluate(() => new Promise((k) => { const r = indexedDB.open('kintoreTest.clips', 1); r.onerror = () => k(-1); r.onupgradeneeded = () => r.result.createObjectStore('q', { keyPath: 'at' }); r.onsuccess = () => { const g = r.result.transaction('q').objectStore('q').getAll(); g.onsuccess = () => { r.result.close(); k(g.result.map((x) => x.m || '')); }; }; }));
  const home = async (p) => { await p.evaluate(() => { location.hash = '#home'; }); await p.waitForTimeout(500); };
  const shoot = async (p) => { await home(p); await p.click('.home-clips .cam-cta'); await p.waitForSelector('.cam'); await p.waitForTimeout(1200); await p.click('[data-act="cam-shoot"]'); await p.waitForSelector('[data-act="cam-send"]', { timeout: 12000 }); await p.click('[data-act="cam-send"]'); };
  const camOut = async (p) => { await p.waitForFunction(() => !document.querySelector('.cam') || document.querySelector('[data-act="cam-meter-close"]'), null, { timeout: 20000 }).catch(() => {}); await p.evaluate(() => { const x = document.querySelector('[data-act="cam-meter-close"]'); if (x) x.click(); }); await p.waitForTimeout(400); };
  /** 管理者が登録を消した（ログインが切れた）あと、同じ画面で読み直す */
  const expire = async (p, n) => { await drop(n); await act(p, 'reload'); await p.waitForSelector('.login-gate', { timeout: 15000 }); await p.waitForTimeout(400); };
  const logout = async (p) => { await p.evaluate(() => { location.hash = '#settings'; }); await p.waitForSelector('[data-act="logout"]'); await p.waitForTimeout(200); await p.click('[data-act="logout"]'); };
  const upload = async (n, daysAgo) => { // 画面を通さずに1本出す
    if (daysAgo) await get('__shift?days=' + -daysAgo);
    const T = await tok(n), now = (await get('__now')).now, s = await call({ op: 'state', token: T });
    const r = await call({ op: 'clipUpload', token: T, mime: 'video/mp4', data: Buffer.from('video-' + 'x'.repeat(900)).toString('base64'), thumb: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64'), recordedAt: jst(now - 5 * 60000), code: s.clipCode });
    if (!r.ok) throw new Error('clipUpload ' + JSON.stringify(r));
    return r.clip;
  };
  for (const n of ['石川 大地', '森 健太', '岡本 蓮', '藤井 翔', '中野 悠', '小川 陽向', '坂本 大和', '長谷川 湊', '西村 陸', '村上 樹', '近藤 蒼', '青木 律']) { const r = await reg(n); if (!r.ok) throw new Error(n + JSON.stringify(r)); }

  if (want('queue')) {
    console.log('■ 送る前の動画は、撮った人ごとに分ける');
    const p = await open('森 健太');
    p.down = true; await shoot(p); await camOut(p);
    let q = await queue(p);
    ok(q.length === 1 && q[0].m === idOf('森 健太') && (await kept(p)).join() === idOf('森 健太'), '電波がないときに撮ると、だれの動画かを付けて端末に残す');
    p.down = false; await expire(p, '森 健太');
    ok((await queue(p)).length === 1 && (await kept(p)).length === 1, 'ログインが切れても、送る前の動画は残っている');
    await login(p, '石川 大地'); await inside(p); await wait(1500);
    const ban = await text(p, '.clip-other');
    ok(/前にログインしていた人の動画が残っています/.test(ban) && /その人がこの端末でログインすると送れます（撮ってから24時間まで）/.test(ban) && !/送れていない動画が/.test(await text(p, '#app')), '別の人がログインすると「前にログインしていた人の動画が残っています」と出る');
    await shot(p, 'l1-other');
    ok(await p.locator('.home-clips .cam-cta').count() === 1, '今ログインしている人は、いつもどおり自分の1本を撮れる');
    await shoot(p); await camOut(p); await wait(1500);
    const c1 = await clipsOf('石川 大地'), c0 = await clipsOf('森 健太');
    ok(c1.length === 1 && c0.length === 0 && (await queue(p)).map((x) => x.m).join() === idOf('森 健太'), '送られるのは、今ログインしている人が撮った分だけ（' + c1.length + '本・残り ' + (await queue(p)).length + '本）');
    await p.reload(); await inside(p); await wait(1500);
    ok((await clipsOf('石川 大地')).length === 1 && (await queue(p)).length === 1 && await p.locator('.clip-other').count() === 1, '開き直しても同じ');
    await reg('森 健太'); p.asked = []; await logout(p); await p.waitForSelector('.login-gate'); await wait(500);
    ok(p.asked.join() === 'ログアウトしますか？' && (await kept(p)).join() === idOf('森 健太'), 'ログアウトしても、前の人の分は残っている（自分の送り残しはないので、そのことは聞かれない）');
    await login(p, '森 健太'); await inside(p);
    await p.waitForFunction(() => !localStorage.getItem('kintoreTest.clipQueue'), null, { timeout: 15000 }).catch(() => {}); await wait(800);
    const c2 = await clipsOf('森 健太');
    ok(c2.length === 1 && c2[0].at === q[0].at && (await kept(p)).length === 0 && await doneToday('森 健太') && await p.locator('.clip-other').count() === 0, '撮った人がログインし直すと、自動で送られて、その人の「実施した」になる');
    // 自分の送り残しがあるまま、自分でログアウト
    p.down = false; await logout(p); await p.waitForSelector('.login-gate');
    await login(p, '長谷川 湊'); await inside(p); p.down = true; await shoot(p); await camOut(p); p.down = false;
    p.hook.clipStart = async (r) => { await r.abort(); return true; }; p.asked = [];
    await logout(p); await p.waitForSelector('.login-gate'); await wait(500); p.hook = {};
    ok(/まだ送れていない動画（1本）があります。/.test(p.asked.join()) && (await queue(p)).length === 0 && (await kept(p)).length === 0, '自分の送り残しがあるときは、消えることを聞いてからログアウトする（' + flat(p.asked.join()).slice(0, 60) + '・残り ' + (await queue(p)).length + '／' + (await kept(p)).join() + '）');
    // 捨てる
    await login(p, '岡本 蓮'); await inside(p); p.down = true; await shoot(p); await camOut(p); p.down = false; await expire(p, '岡本 蓮');
    await login(p, '石川 大地'); await inside(p); await wait(500); p.asked = [];
    await p.click('[data-act="clip-drop-other"]'); await wait(700);
    ok(/前にログインしていた人の/.test(p.asked.join()) && (await queue(p)).length === 0 && (await kept(p)).length === 0 && await p.locator('.clip-other').count() === 0, '「捨てる」で、前の人の分を消せる');
    await logout(p); await p.waitForSelector('.login-gate');
    // 24時間たったら消える
    await login(p, '藤井 翔'); await inside(p); p.down = true; await shoot(p); await camOut(p); p.down = false; await expire(p, '藤井 翔');
    await get('__shift?days=0.9'); await login(p, '石川 大地'); await inside(p); await wait(1200);
    ok((await queue(p)).length === 1 && await p.locator('.clip-other').count() === 1, '24時間たつまでは残っている');
    await get('__shift?days=0.2'); await p.reload(); await inside(p); await wait(1800);
    ok((await queue(p)).length === 0 && (await kept(p)).length === 0 && await p.locator('.clip-other').count() === 0, '撮ってから24時間をすぎると、端末から自動で消える');
    await get('__shift?days=-1.1');
    await p.context().close();
    for (const n of ['岡本 蓮', '藤井 翔']) await reg(n);
  }

  if (want('sw')) {
    console.log('■ 裏の係（Service Worker）が送るとき');
    const p = await open('小川 陽向', { sw: true });
    await p.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
    // 前にログインしていた人の動画が、先に並んでいる（その人のログインは切れている）
    await p.evaluate((o) => new Promise((k) => {
      const at = o.at; localStorage.setItem('kintoreTest.clipQueue', JSON.stringify([{ at: at, m: o.m }]));
      const r = indexedDB.open('kintoreTest.clips', 1); r.onupgradeneeded = () => r.result.createObjectStore('q', { keyPath: 'at' });
      r.onsuccess = () => { const t = r.result.transaction('q', 'readwrite'); t.objectStore('q').put({ at: at, m: o.m, mime: 'video/webm', buf: new ArrayBuffer(900), thumb: '', code: 'x', token: 'x'.repeat(40), device: 'd' }); t.oncomplete = () => { r.result.close(); k(); }; };
    }), { at: jst((await get('__now')).now - 3600000), m: idOf('中野 悠') });
    await p.reload(); await inside(p);
    await shoot(p); await camOut(p);
    for (let i = 0; i < 30 && !(await clipsOf('小川 陽向')).some((c) => c.nv === 0 || !c.nv); i++) await wait(500);
    await wait(1500); await home(p);
    const c = await clipsOf('小川 陽向'), q = await queue(p), by = await p.evaluate(() => (JSON.parse(localStorage.getItem('kintoreTest.clipTimes') || '[]')[0] || {}).by || '');
    ok(/Service Worker/.test(by) && c.length === 1 && !(await clipsOf('中野 悠')).length, '前の人の分のログインが切れていても、今の人の分は裏で送れる（' + (by || '画面から送った') + '）');
    ok(q.length === 1 && q[0].m === idOf('中野 悠') && (await kept(p)).join() === idOf('中野 悠') && /今日の1本は出しました/.test(await text(p, '.home-clips')) && !/送っています|まだ送れていません/.test(await text(p, '.home-clips')), '前の人の分は残り、今の人の画面は「出しました」になる');
    await p.context().close();
  }

  if (want('switch')) {
    console.log('■ 通信の途中でログインが変わったとき');
    // 動画の1つ目の通信が返ってこない間に、ログアウトして別の人がログイン
    const p = await open('坂本 大和'), was = await doneToday('西村 陸');
    let n = 0; p.hook.clipStart = async () => { n++; return n === 1; }; // 1回目だけ、返事が来ない
    await shoot(p); await wait(700);
    const t1 = (p.ops.find((o) => o.op === 'clipStart') || {}).token;
    await p.evaluate(() => { const x = document.querySelector('[data-act="cam-close"], [data-act="cam-bg"]'); if (x) x.click(); }); await wait(300);
    await p.evaluate(() => { const r = document.querySelector('#cam-root'); if (r) r.innerHTML = ''; });
    await logout(p); await p.waitForSelector('.login-gate'); await login(p, '西村 陸'); await inside(p);
    await wait(15000);
    const sent = p.ops.filter((o) => /^clip(Start|Upload)$/.test(o.op));
    ok(t1 && sent.every((o) => o.token === t1) && !(await clipsOf('西村 陸')).length && (await doneToday('西村 陸')) === was, '前の人が送りかけていた通信は、次の人のログインでは送り直さない（送った回数 ' + sent.length + '）');
    ok(!/送っています/.test(await text(p, '#app')), '次の人の画面に「送っています」は残らない');
    await home(p); await shoot(p); await camOut(p); await wait(1500);
    ok((await clipsOf('西村 陸')).length === 1 && !(await queue(p)).length, 'そのあと、次の人は自分の1本を送れる');
    await p.context().close();

    // ログインの画面の読み込みが遅いとき、先にログインできたら、そのまま使える
    const y = await open('');
    let held = null; y.hook.state = async (route, o) => { if (o.token || held) return false; held = route; return true; };
    await act(y, 'reload'); await wait(400);
    await login(y, '村上 樹'); await inside(y);
    if (held) await held.continue().catch(() => {}); await wait(1500);
    ok(!!held && await y.locator('.nav').count() === 1 && await y.locator('.login-gate').count() === 0 && !!(await y.evaluate(() => localStorage.getItem('kintoreTest.token'))), 'ログインの前に始まった読み込みがあとから届いても、ログインしたまま');
    // 前の人の読み込みが、次の人のログインのあとに届く
    y.hook = {}; let old = null; y.hook.memberHistory = async (route) => { if (old) return false; old = route; return true; };
    await y.evaluate((i) => { location.hash = '#member/' + i; }, idOf('石川 大地')); await wait(900);
    await logout(y); await y.waitForSelector('.login-gate'); await login(y, '近藤 蒼'); await inside(y);
    await y.evaluate((i) => { location.hash = '#member/' + i; }, idOf('石川 大地')); await wait(1500);
    if (old) await old.continue().catch(() => {}); await wait(1200);
    ok(!!old && y.ops.filter((o) => o.op === 'memberHistory').length >= 2 && !/ログインが変わりました/.test(await text(y, 'body')) && /石川 大地/.test(await text(y, '.profile')), '前の人の読み込みがあとから届いても、次の人の画面は自分で読み直したもの（エラーも出ない）');
    await y.context().close();
  }

  if (want('logout')) {
    console.log('■ ログアウト・ログイン切れのあとは、画面と端末が空になる');
    const p = await open('管理 太郎');
    await p.evaluate((i) => { location.hash = '#member/' + i; }, idOf('石川 大地')); await wait(1200);
    p.hook.logout = async () => { await wait(2500); return false; };
    const seen = () => p.evaluate(() => ({ nav: !!document.querySelector('.nav'), txt: document.querySelector('#app').innerText.replace(/\s+/g, ' ').trim().slice(0, 60), keep: ['token', 'state2', 'navHint', 'wkDraft', 'clipQueue'].filter((k) => localStorage.getItem('kintoreTest.' + k) != null) }));
    await logout(p); await wait(600);
    let s = await seen();
    ok(!s.nav && /読み込み中/.test(s.txt) && !s.keep.length, 'ログアウトを押したら、サーバーの返事を待たずに画面と端末を空にする（' + s.txt + (s.keep.length ? '・残り ' + s.keep.join() : '') + '）');
    await shot(p, 'l2-logout');
    await p.waitForSelector('.login-gate', { timeout: 15000 }); await wait(300);
    ok(/ログアウトしました/.test(await text(p, '#toast-root')) && p.ops.some((o) => o.op === 'logout' && o.token && o.token.length > 20), '終わったら、ログインの画面になる（サーバーのログインも消える）');
    p.hook = {};
    // 電波がないとき
    await login(p, '管理 太郎'); await inside(p); await p.evaluate(() => { location.hash = '#members'; }); await wait(600);
    p.down = true; await logout(p);
    await p.waitForSelector('#app [data-act="reload"]', { timeout: 30000 }).catch(() => {});
    s = await seen(); await shot(p, 'l3-logout-offline');
    ok(!s.nav && /もう一度読み込む/.test(await text(p, '#app')) && !s.keep.length, '電波がないときも同じ。「もう一度読み込む」だけが出る');
    await p.evaluate(() => { location.hash = '#rank'; }); await wait(400); s = await seen();
    ok(!s.nav && !/石川|森 健太/.test(await text(p, '#app')), 'ほかの画面を開こうとしても、中身は出ない');
    p.down = false; await p.evaluate(() => window.dispatchEvent(new Event('online'))); await p.waitForSelector('.login-gate', { timeout: 12000 }).catch(() => {});
    ok(await p.locator('.login-gate').count() === 1, '電波がもどると、自分で読み込んでログインの画面になる');
    // 表示に戻ったときも、自分で読み込む
    await login(p, '管理 太郎'); await inside(p); p.down = true; await logout(p); await p.waitForSelector('#app [data-act="reload"]', { timeout: 30000 }).catch(() => {});
    p.down = false; await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForSelector('.login-gate', { timeout: 12000 }).catch(() => {});
    ok(await p.locator('.login-gate').count() === 1, 'アプリにもどってきたときも、自分で読み込む');

    // 幹部が開いた一覧は、ログインが切れても残らない
    const why = '9日前の理由', c9 = await upload('石川 大地', 9);
    ok((await call({ op: 'clipCancel', token: A, id: c9.id, reason: why })).ok, '（9日前の動画を、理由をつけて取り消した）');
    await get('__shift?days=9'); A = await tok('管理 太郎');
    const page = async () => { await p.evaluate((i) => { location.hash = '#member/' + i; }, idOf('石川 大地')); await wait(1600); };
    const cards = () => p.evaluate(() => [...document.querySelectorAll('#app .clip-card')].map((x) => x.dataset.id));
    await login(p, 'マネ 花子'); await inside(p); await page();
    ok((await cards()).indexOf(c9.id) >= 0, '（マネージャーの画面には、取り消された動画が出ている）');
    await expire(p, 'マネ 花子'); await login(p, '森 健太'); await inside(p); await page();
    ok((await cards()).indexOf(c9.id) < 0, 'ログインが切れて次の人がログインすると、一覧はその人が見られる分だけになる');
    await reg('マネ 花子');
    await p.context().close();
  }

  if (want('cancel')) {
    console.log('■ 取り消された動画のお知らせ（ホーム）');
    const p = await open('青木 律'), B = '.clip-canceled';
    ok(await p.locator(B).count() === 0, 'ふだんは出ない');
    const c1 = await upload('青木 律');
    await call({ op: 'clipCancel', token: A, id: c1.id, reason: 'バーが写っていない' });
    await act(p, 'reload'); await p.waitForSelector(B).catch(() => {});
    ok(await text(p, B) === '今日の動画は取り消されました 理由：バーが写っていない 今日のうちに撮り直すと、確認待ちになります。 撮り直す', '取り消されたことと理由が、ホームに出る（' + await text(p, B) + '）');
    await shot(p, 'l4-canceled-today');
    ok(await p.evaluate(() => { const x = document.querySelector('.clip-canceled'), y = document.querySelector('.selfcard, .self'); return !!x && (!y || x.getBoundingClientRect().top < y.getBoundingClientRect().top) && document.documentElement.scrollWidth <= innerWidth; }), 'ホームの上のほうに、はみ出さずに出る');
    const o = await open('石川 大地'); ok(await o.locator(B).count() === 0, 'ほかの部員のホームには出ない'); await o.context().close();
    await p.click(B + ' [data-act="cam-open"]'); await p.waitForSelector('.cam'); await p.waitForTimeout(1200); await p.click('[data-act="cam-shoot"]'); await p.waitForSelector('[data-act="cam-send"]', { timeout: 12000 }); await p.click('[data-act="cam-send"]'); await camOut(p); await wait(1200);
    ok(await p.locator(B).count() === 0 && /確認待ちです/.test(await text(p, '.home-clips')), '「撮り直す」で撮って送ると、お知らせは消えて「確認待ち」になる');
    const c2 = (await clipsOf('青木 律')).find((c) => c.st === 'pending');
    await call({ op: 'clipCancel', token: A, id: c2.id, reason: '' });
    await act(p, 'reload'); await p.waitForSelector(B).catch(() => {});
    ok(/^今日の動画は取り消されました 今日のうちに/.test(await text(p, B)), 'もう一度取り消されたら、また出る（理由がなければ、理由は出さない）');
    // 手で「実施した」を付けてもらった
    const day = (await call({ op: 'state', token: A })).today;
    await call({ op: 'saveRecords', token: A, date: day, items: [{ memberId: idOf('青木 律'), done: true }] }); await act(p, 'reload'); await wait(1500);
    ok(await doneToday('青木 律') && await p.locator(B).count() === 0, '管理者が手で「実施した」を付けたら、出さない');
    await p.context().close();

    // 夜中・次の日・その次の日
    const c3 = await upload('近藤 蒼'); await call({ op: 'clipCancel', token: A, id: c3.id, reason: '後ろ姿だけ' });
    for (const [h, label, re, btn] of [
      [13, '夜中（0〜3時台）は日付で出し、「朝4時までに」と書く', /^11\/19\(木\)の動画は取り消されました 理由：後ろ姿だけ 朝4時までに撮り直すと、確認待ちになります。 撮り直す$/, 1],
      [11, '次の日は、撮り直せないことと、だれに言えばよいかを出す（ボタンは出さない）', /^11\/19\(木\)の動画は取り消されました 理由：後ろ姿だけ その日の分はもう撮り直せないので、筋トレしていたら管理者に伝えてください。$/, 0],
      [24, 'その次の日には出ない', /^$/, 0]]) {
      await get('__shift?days=' + h / 24); await b.close(); b = await launch();
      const y = await open('近藤 蒼'), t = await text(y, B);
      ok(re.test(t) && await y.locator(B + ' [data-act="cam-open"]').count() === btn, label + '（' + (t || 'なし') + '）');
      if (t) await shot(y, 'l5-canceled-' + h);
      await y.context().close();
    }
    await get('__shift?days=-2'); await b.close(); b = await launch();
  }

  if (want('words')) {
    console.log('■ 使い方ガイドの文');
    const p = await open('管理 太郎');
    await p.evaluate(() => { location.hash = '#help'; }); await p.waitForSelector('.help .hsec'); await wait(400);
    let all = '', card = ''; // ガイドは「だれ向け」ごとに分かれている：全部開いて集める
    for (const v of await p.evaluate(() => [...document.querySelectorAll('[data-act="help-role"]')].map((x) => x.dataset.v))) {
      await p.click('[data-act="help-role"][data-v="' + v + '"]'); await wait(250);
      all += await p.evaluate(() => document.querySelector('.help').textContent.replace(/\s+/g, ' '));
      card += await p.evaluate(() => [...document.querySelectorAll('.tourcard')].map((x) => x.textContent.replace(/\s+/g, ' ')).join('｜')) + '｜';
    }
    ok(/称号のメダル（全43種。/.test(all) && !/全20種/.test(all), '称号の数は、今の数（43種）');
    ok(!/筋トレアプリの権限を「主将」「副主将」にした人/.test(all) && (all.match(/会計アプリの名簿の役割が「主将」「副主将」の人/g) || []).length >= 2, '主将・副主将は、会計アプリの名簿の役割で決まると書いてある');
    ok(!/記録のつけ方|1週間まとめて/.test(card) && /動画の確認・LINEで知らせる・免除/.test(card), 'マネージャーの案内の説明は、案内に出るものと同じ');
    await p.evaluate((i) => { location.hash = '#member/' + i; }, idOf('マネ 花子')); await p.waitForSelector('[data-act="member-edit"]'); await p.click('[data-act="member-edit"]'); await p.waitForSelector('form[data-form="member"]');
    const f = await text(p, 'form[data-form="member"]');
    ok(/マネージャーは動画の確認・免除・体重、主将・副主将はメニュー作りと免除の申し込みの確認/.test(f) && !/マネージャーは実施記録/.test(f), '部員の編集の説明も、実際にできることと同じ');
    await p.context().close();
  }

  ok(errors.length === 0, '画面のエラーなし' + (errors.length ? '：' + errors.join(' / ') : ''));
  console.log('\n合格 ' + pass + ' / 不合格 ' + fail);
  if (fail) console.log('不合格：\n- ' + failed.join('\n- '));
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
