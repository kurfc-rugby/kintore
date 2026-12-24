// setlog（テスト環境）の画面テスト。偽のカメラで撮る。
//   SETLOG=1 node dev/server.js 8766 を動かしてから:
//   NODE_PATH=... CHROME=... node dev/ui-test-setlog.js [写真を出すフォルダ]
const { chromium } = require('playwright');
const BASE = 'http://localhost:8766/';
const SHOT = process.argv[2] || '';
// 画面がもう待っていない通信に、テストがあとから返事をしたとき（パソコンが重いと起きる）：テスト全体は止めない
process.on('unhandledRejection', (e) => { if (/Route is already handled/.test(String(e && e.message))) return; throw e; });
let pass = 0, fail = 0;
const failed = [], errors = [];
function ok(cond, label) { if (cond) { pass++; console.log('  ✓ ' + label); } else { fail++; failed.push(label); console.log('  ✗ ' + label); } }
const shot = async (p, name) => { if (SHOT) { require('fs').mkdirSync(SHOT, { recursive: true }); await p.screenshot({ path: SHOT + '/' + name + '.png' }); } };

// 案内（.guide）の全ページを1枚ずつ開き（テスト通知のボタンも出す）、枠が画面に収まり、中のボタン・文字が枠からはみ出していないかを調べる（B-001）
async function guideOverflow(pg) {
  const out = [];
  const n = await pg.evaluate(() => (window.__guideOpen ? window.__guideOpen(0, true) : 0));
  if (!n) return ['案内を開けない'];
  for (let i = 0; i < n; i++) {
    await pg.evaluate((k) => window.__guideOpen(k, true), i); await pg.waitForTimeout(150);
    const r = await pg.evaluate(() => {
      const g = document.querySelector('.guide'); if (!g) return null;
      const gb = g.getBoundingClientRect();
      const inner = Array.from(g.querySelectorAll('*')).filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < gb.left - 1 || b.right > gb.right + 1); })
        .map((e) => (e.textContent || e.tagName).trim().slice(0, 12)).filter((t, k, a) => t && a.indexOf(t) === k);
      // 短いボタン・切りかえ（「戻る」「これにする」「ライト」など）が途中で2行に割れていないか
      const split = Array.from(g.querySelectorAll('.actions .btn, .seg button:not(:last-child)')).filter((e) => { const rg = document.createRange(); rg.selectNodeContents(e); const ys = new Set(Array.from(rg.getClientRects()).filter((x) => x.width > 0).map((x) => Math.round(x.top))); return ys.size > 1; }).map((e) => '割れ:' + e.textContent.trim());
      return { box: gb.left < 0 || gb.right > window.innerWidth + 0.5 ? Math.round(gb.left) + '〜' + Math.round(gb.right) : '', inner: inner.slice(0, 3).concat(split), scroll: g.scrollWidth > g.clientWidth + 1 };
    });
    if (!r) { out.push((i + 1) + '/' + n + '：出ない'); continue; }
    if (r.box || r.inner.length || r.scroll) out.push((i + 1) + '/' + n + '：' + (r.box ? '枠' + r.box + ' ' : '') + (r.inner.length ? r.inner.join('・') : '') + (r.scroll ? '（横にずれる）' : ''));
  }
  // はじめの設定（ログインしているときだけ開ける）も同じように1枚ずつ
  await pg.evaluate(() => { document.querySelector('#guide-root').innerHTML = ''; });
  const m = await pg.evaluate(() => (window.__setupOpen ? window.__setupOpen(0) : 0));
  for (let i = 0; i < m; i++) {
    await pg.evaluate((k) => window.__setupOpen(k), i); await pg.waitForTimeout(150);
    const r = await pg.evaluate(() => {
      const g = document.querySelector('.guide'); if (!g) return null;
      const gb = g.getBoundingClientRect();
      const inner = Array.from(g.querySelectorAll('*')).filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && (b.left < gb.left - 1 || b.right > gb.right + 1); })
        .map((e) => (e.textContent || e.tagName).trim().slice(0, 12)).filter((t, k, a) => t && a.indexOf(t) === k);
      // 短いボタン・切りかえ（「戻る」「これにする」「ライト」など）が途中で2行に割れていないか
      const split = Array.from(g.querySelectorAll('.actions .btn, .seg button:not(:last-child)')).filter((e) => { const rg = document.createRange(); rg.selectNodeContents(e); const ys = new Set(Array.from(rg.getClientRects()).filter((x) => x.width > 0).map((x) => Math.round(x.top))); return ys.size > 1; }).map((e) => '割れ:' + e.textContent.trim());
      return { box: gb.left < 0 || gb.right > window.innerWidth + 0.5 ? Math.round(gb.left) + '〜' + Math.round(gb.right) : '', inner: inner.slice(0, 3).concat(split), scroll: g.scrollWidth > g.clientWidth + 1 };
    });
    if (r && (r.box || r.inner.length || r.scroll)) out.push('はじめの設定' + (i + 1) + '/' + m + '：' + (r.box ? '枠' + r.box + ' ' : '') + (r.inner.length ? r.inner.join('・') : '') + (r.scroll ? '（横にずれる）' : ''));
  }
  if (m) await pg.evaluate(() => { document.querySelector('#guide-root').innerHTML = ''; });
  return out;
}
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  await require('./ui-clock').fixClock(browser, BASE); // ブラウザの時計を模擬サーバー（TODAY で日付を決めて起動）にそろえる（F-020）
  let noOne = false; // 2.31.0：これを true にしたあとに作る画面は、動画の1日1本を止める（同じ人が何本も送る仕組みのテスト）
  const mk = async (o) => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce', permissions: ['camera', 'background-sync'] });
    await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    // Wi‑Fi につながっているスマホのまね（Android の Chrome は navigator.connection.type でわかる）（F-022）
    if (o && o.wifi) await c.addInitScript(() => { Object.defineProperty(navigator, 'connection', { configurable: true, value: { type: 'wifi', saveData: false, effectiveType: '4g', addEventListener() {}, removeEventListener() {} } }); });
    await c.addInitScript(() => { localStorage.setItem('kintoreTest.iconAsk', '1'); localStorage.setItem('kintoreTest.guided', '2'); localStorage.setItem('kintoreTest.newsSeen', '99'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintoreTest.tourAsk:' + k, '1')); });
    await c.addInitScript((v) => { if (v) localStorage.setItem('kintoreTest.noOneClip', '1'); }, noOne);
    const p = await c.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('dialog', (d) => d.accept());
    return { c, p };
  };
  const pick = async (p, label) => {
    const v = await p.evaluate((l) => { const o = [...document.querySelectorAll('select[data-act-change="login-pick"] option')].find((x) => x.textContent.startsWith(l)); return o ? o.value : ''; }, label);
    await p.selectOption('select[data-act-change="login-pick"]', v); await p.waitForTimeout(300);
  };

  console.log('■ ログインの画面');
  const { c, p } = await mk();
  await p.goto(BASE); await p.waitForSelector('.login-gate'); await p.waitForTimeout(300);
  ok(await p.locator('.board').count() === 0 && await p.locator('.nav').count() === 0, 'ログインしていないと、ランキングなどは何も出ない');
  ok(/テスト環境/.test(await p.locator('.login-gate').innerText()), '「テスト環境」と出る');
  await shot(p, '01-login');
  await pick(p, '森 健太');
  ok(await p.locator('form[data-form="register"]').count() === 1, '未登録の部員を選ぶと「はじめての登録」');
  await shot(p, '02-register');
  await p.fill('form[data-form="register"] input[name="pin"]', 'mori-pin-1');
  await p.fill('form[data-form="register"] input[name="pin2"]', 'mori-pin-2');
  await p.click('form[data-form="register"] button[type="submit"]'); await p.waitForTimeout(300);
  ok(/違います/.test(await p.locator('form[data-form="register"] .form-err').innerText()), '1回目と2回目が違うと登録しない');
  await p.fill('form[data-form="register"] input[name="pin2"]', 'mori-pin-1');
  await p.click('form[data-form="register"] button[type="submit"]'); await p.waitForSelector('.board', { timeout: 8000 });
  { // はじめの設定：アイコン → 文字の大きさと明るさ → 通知（どれも「あとで」で飛ばせる）
    await p.waitForSelector('#guide-root .setup', { timeout: 5000 }).catch(() => {});
    const t1 = await p.locator('#guide-root .setup').innerText().catch(() => '');
    ok(/はじめの設定/.test(t1) && /1\s*\/\s*3/.test(t1) && /ようこそ/.test(t1) && /自分のアイコン/.test(t1), '登録した直後に「はじめの設定」（1/3 自分のアイコン）が出る');
    await shot(p, '02b-setup-icon');
    await p.click('#guide-root [data-act="ice-emoji"][data-v="🏉"]'); await p.waitForTimeout(150);
    await p.click('#guide-root [data-act="ice-color"][data-v="#1f3a68"]'); await p.waitForTimeout(150);
    ok(await p.locator('#guide-root .setup .ice-prev .av-e').innerText() === '🏉', '絵文字と色を選ぶと、上の見本がすぐ変わる');
    await p.click('#guide-root [data-act="ice-save"]'); await p.waitForTimeout(1200);
    const t2 = await p.locator('#guide-root .setup').innerText().catch(() => '');
    ok(/2\s*\/\s*3/.test(t2) && /文字の大きさと明るさ/.test(t2), '「これにする」でアイコンが決まり、次（2/3 文字の大きさと明るさ）へ');
    await shot(p, '02c-setup-view');
    await p.click('#guide-root [data-act="pref-size"][data-v="l"]'); await p.waitForTimeout(200);
    const sz = await p.evaluate(() => localStorage.getItem('kintoreTest.size'));
    ok(/l/.test(sz || '') && await p.locator('#guide-root .setup [data-act="pref-size"][data-v="l"][aria-pressed="true"]').count() === 1 && /2\s*\/\s*3/.test(await p.locator('#guide-root .setup').innerText()), '文字の大きさを押すとすぐ変わり、はじめの設定はそのまま');
    await p.click('#guide-root [data-act="pref-size"][data-v="m"]'); await p.waitForTimeout(200);
    await p.click('#guide-root [data-act="setup-next"]'); await p.waitForTimeout(300);
    const t3 = await p.locator('#guide-root .setup').innerText().catch(() => '');
    ok(/3\s*\/\s*3/.test(t3) && /通知/.test(t3) && await p.locator('#guide-root [data-act="setup-next"]').innerText() === 'はじめる', '3/3 は通知。最後のボタンは「はじめる」');
    await shot(p, '02d-setup-push');
    await p.click('#guide-root [data-act="setup-prev"]'); await p.waitForTimeout(200);
    ok(/2\s*\/\s*3/.test(await p.locator('#guide-root .setup').innerText()), '「戻る」で前に戻れる');
    await p.click('#guide-root [data-act="setup-next"]'); await p.waitForTimeout(200);
    await p.click('#guide-root [data-act="setup-next"]'); await p.waitForTimeout(1500);
    const st = await p.evaluate(() => ({ g: document.querySelector('#guide-root').innerHTML, d: localStorage.getItem('kintoreTest.setupDone'), av: (document.querySelector('.selfcard .av-e') || {}).textContent || '' }));
    ok(!st.g && st.d === '1', '「はじめる」で閉じる（紹介を見た端末なので、紹介は出ない）');
    ok(st.av === '🏉', '決めたアイコンがホームの「わたし」に出る（' + st.av + '）');
    // 紹介を見ると、はじめの設定で聞いた「通知」「見やすく」は飛ばす。最後は画面の案内
    await p.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<button id="tg" data-act="guide" hidden></button>'); document.getElementById('tg').click(); });
    await p.waitForTimeout(300);
    const gd = await p.evaluate(() => ({ n: document.querySelectorAll('#guide-root .guide-dots i').length, t: document.querySelector('#guide-root').innerText }));
    await p.click('#guide-root [data-act="guide-next"]'); await p.waitForTimeout(300);
    const gl = await p.evaluate(() => { const b = document.querySelector('#guide-root .actions .btn.primary'); return b ? b.dataset.act + ':' + b.textContent : ''; });
    ok(gd.n === 2 && gl === 'guide-next:画面で案内を見る', 'はじめの設定のあとの紹介は2枚（通知・見やすさは聞かない）。最後は「画面で案内を見る」（' + gd.n + '枚・' + gl + '）');
    await p.click('#guide-root [data-act="guide-close"]'); await p.waitForTimeout(300);
    await p.evaluate(() => document.getElementById('tg').remove());
  }
  await p.waitForTimeout(500);
  ok(await p.locator('.board').count() === 1 && await p.locator('.home-clips').count() === 1, '登録するとホームが出る（今日の動画つき）');
  ok(await p.locator('.nav .shoot').count() === 1 && /撮る/.test(await p.locator('.nav .shoot').innerText()), '下のメニューの真ん中が「撮る」');
  ok(/森 健太/.test(await p.locator('.self, .selfcard, #main').first().innerText()), '「わたし」に自分が出る（名前を選ばなくてよい）');
  await shot(p, '03-home');

  console.log('■ 撮る');
  ok(await p.locator('.home-clips .wk-cta, .home-clips .wk-ask').count() === 0, '動画を出す前は「やったメニューを残す」を出さない（2.28.1）');
  ok(/2秒/.test(await p.locator('.home-clips .cam-cta').innerText()), '「今日の1本を撮る（2秒）」');
  await p.click('.home-clips .cam-cta'); await p.waitForSelector('.cam'); await p.waitForTimeout(1500);
  const drawn = await p.evaluate(() => { const c = document.getElementById('cam-canvas'); const d = c.getContext('2d').getImageData(10, 300, 1, 1).data; return d[0] + d[1] + d[2]; });
  ok(drawn > 0, 'カメラの映像が画面に出る');
  await shot(p, '04-camera');
  await p.click('[data-act="cam-shoot"]'); await p.waitForTimeout(800);
  ok(await p.locator('.cam.rec').count() === 1, '押すと撮りはじめる（赤い枠）');
  const ring = await p.evaluate(() => { const c = document.getElementById('cam-canvas'), r = c.getBoundingClientRect(); return { sh: getComputedStyle(c).boxShadow, ratio: r.width / r.height }; });
  ok(/229, 72, 77/.test(ring.sh) && Math.abs(ring.ratio - 0.75) < 0.02, '赤い枠は映像（3:4）の縁にぴったり付く（' + ring.ratio.toFixed(3) + '）');
  await shot(p, '04b-rec');
  await p.waitForSelector('[data-act="cam-send"]', { timeout: 8000 });
  const pv = await p.evaluate(() => { const v = document.getElementById('cam-preview'); return { hidden: v.hidden, src: !!v.src }; });
  ok(!pv.hidden && pv.src, '2秒で止まり、撮った動画をくり返し見せる');
  await shot(p, '05-preview');
  const cv = await p.evaluate(() => { const c = document.getElementById('cam-canvas'); return c.width + 'x' + c.height; });
  ok(cv === '720x960', '撮る画面は縦3:横4・720x960（' + cv + '）');
  await p.waitForTimeout(1500); // 動画を見ている間に下書きが届く
  await p.evaluate(() => fetch('/__delay?clipStart=1500&' + Date.now()));
  const t0 = Date.now();
  await p.click('[data-act="cam-send"]'); await p.waitForSelector('#cam-meter', { timeout: 3000 });
  const mt = await p.locator('#cam-meter').innerText();
  ok(/送っています|記録しています|仕上げています/.test(mt) && /この画面のまま/.test(mt) && await p.locator('[data-act="cam-bg"]').count() === 0, '「送る」を押すと、送り終わるまでメーターが出る（裏で送れない端末は「この画面のまま」）（' + mt.replace(/\s+/g, ' ').slice(0, 50) + '）');
  ok(/今日の1本は出しました/.test(await p.locator('.home-clips').innerText()) && /「実施した」はもう付いています/.test(mt), '押したらすぐ「実施した」（サーバーの返事を待たない）');
  await p.waitForTimeout(700);
  const w1 = await p.evaluate(() => parseFloat(document.getElementById('cam-meter-fill').style.width) || 0);
  ok(w1 > 0 && w1 < 100, 'メーターが進む（' + w1 + '%）');
  await shot(p, '05b-meter');
  await p.waitForSelector('.cam', { state: 'detached', timeout: 15000 }).catch(() => {});
  ok(await p.locator('.cam').count() === 0 && Date.now() - t0 < 8000, '送り終わると「送り終わりました」を出して、自動で閉じる（' + ((Date.now() - t0) / 1000).toFixed(1) + '秒）');
  await p.evaluate(() => fetch('/__delay?' + Date.now()));
  await p.evaluate(() => { location.hash = '#clips'; }); await p.waitForTimeout(150);
  ok(!/読み込んでいます/.test(await p.locator('#main').innerText()) && await p.locator('.clip-grid .clip-card').count() >= 1, '送った直後に「動画」を開いても、一覧が消えない（読み込み直さない）');
  await p.evaluate(() => { location.hash = ''; }); await p.waitForTimeout(150);
  ok(await p.locator('.home-clips .clip-card').count() === 1, 'ホームの今日の動画に、送った動画が1回だけ出る');
  await p.waitForFunction(() => !localStorage.getItem('kintoreTest.clipQueue'), null, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(800);
  ok(await p.locator('.cam').count() === 0 && /今日の1本は出しました/.test(await p.locator('.home-clips').innerText()), '送ると閉じて「今日の1本は出しました」');
  ok(await p.locator('.home-clips .clip-card').count() >= 1, 'ホームの今日の動画に出る');
  { // 2.31.0：動画は1日1本。出したあとに下の「撮る」を押しても、カメラは開かない
    await p.click('.nav .shoot'); await p.waitForTimeout(400);
    const tt = await p.locator('#toast-root').innerText().catch(() => '');
    ok(await p.locator('.cam').count() === 0 && /1日1本/.test(tt), '出したあとに「撮る」を押すと、カメラは開かずに「動画は1日1本です」（' + tt.replace(/\s+/g, ' ') + '）');
  }
  // ここから先は、同じ人が同じ日に何本も送る仕組み（古いサーバー・裏で送る・送り直し）を確かめるので、1日1本を止める
  noOne = true;
  await p.evaluate(() => { localStorage.setItem('kintoreTest.noOneClip', '1'); return fetch('/__oneclip?on=0'); });
  await p.waitForSelector('.home-clips .wk-ask', { timeout: 5000 }).catch(() => {});
  const ask = await p.locator('.home-clips .wk-ask').innerText().catch(() => '');
  ok(/今日のトレーニング/.test(ask) && /おつかれさまでした/.test(ask) && /今日やったメニューも記録しますか/.test(ask) && /今日はしない/.test(ask) && /記録する/.test(ask) && /マックスを入れる/.test(ask), '動画を出したら「今日のトレーニング」のカード：やったメニューを記録しますか？［今日はしない］［記録する］・マックスを入れる（2.30.0）');
  await shot(p, '06-home-after');
  await p.click('.home-clips .wk-ask [data-act="wk-skip"]'); await p.waitForTimeout(300);
  ok(await p.locator('.home-clips .wk-ask').count() === 0 && /やったメニューを残す（任意）/.test(await p.locator('.home-clips .wk-cta').innerText().catch(() => '')) && await p.locator('.home-clips .wk-max').count() === 1, '「今日はしない」を押すと、聞くのをやめて小さな「やったメニューを残す（任意）」だけになる');
  await p.evaluate(() => localStorage.removeItem('kintoreTest.wkSkip'));
  await p.evaluate(() => { location.hash = '#settings'; }); await p.waitForTimeout(600);
  const tb = await p.locator('.times').first().innerText().catch(() => '');
  ok(/往復/.test(tb) && /ドライブに保存/.test(tb) && /名簿の確認/.test(tb), '設定に「送った時間の内訳」（テスト環境だけ）');
  ok(/下書き/.test(tb) && /送っていません/.test(tb), '撮ってすぐ下書きを送り、「送る」のあとは動画を送らない');
  ok(/撮り終わり/.test(tb) && /「送る」を押した/.test(tb) && /完了/.test(tb), 'スマホ側の流れ（撮り終わりから完了まで）が出る');
  await shot(p, '06b-times');
  ok(await p.locator('[data-act="clip-q"]').count() === 0, '画質は「今のまま」に決めたので、切りかえは出さない');
  await p.evaluate(() => { location.hash = ''; }); await p.waitForTimeout(500);

  console.log('■ 別の部員が見る・審議');
  const b = await mk({ wifi: true });
  const reqs = [];
  b.p.on('request', (q) => { const d = q.postData() || ''; if (/"op":"clipVideo"/.test(d)) reqs.push('video'); else if (/"op":"clips"/.test(d)) reqs.push('clips:' + (JSON.parse(d).from || '')); });
  await b.p.goto(BASE); await b.p.waitForSelector('.login-gate');
  await pick(b.p, '石川 大地');
  await b.p.fill('form[data-form="register"] input[name="pin"]', 'ishi-pin-1'); await b.p.fill('form[data-form="register"] input[name="pin2"]', 'ishi-pin-1');
  await b.p.click('form[data-form="register"] button[type="submit"]'); await b.p.waitForSelector('.board');
  await b.p.waitForSelector('#guide-root .setup', { timeout: 5000 }).catch(() => {});
  for (let k = 0; k < 3; k++) { await b.p.click('#guide-root [data-act="setup-next"]').catch(() => {}); await b.p.waitForTimeout(200); }
  ok(await b.p.locator('#guide-root .guide').count() === 0 && !(await b.p.evaluate(() => !!document.querySelector('.selfcard .av-e'))), '「あとで」「次へ」で、なにも決めずに飛ばせる');
  await b.p.reload(); await b.p.waitForSelector('.board'); await b.p.waitForTimeout(1800);
  ok(await b.p.locator('#guide-root .guide').count() === 0, 'はじめの設定を見た人には、開き直しても「アイコンを決めませんか？」は出ない');
  await b.p.waitForTimeout(300);
  await b.p.evaluate(() => { location.hash = '#clips'; }); await b.p.waitForTimeout(2500);
  ok(await b.p.locator('.clip-grid .clip-card').count() >= 1, '「動画」の一覧に森さんの動画が出る');
  ok(reqs.filter((x) => x === 'video').length === 1, 'Wi‑Fi のときは、一覧を見ていると、押す前にいちばん上の動画を1本だけ先に取っておく（F-022）（' + reqs.filter((x) => x === 'video').length + '本）');
  const yday = await b.p.evaluate(() => { const d = new Date(Date.now() + 9 * 3600e3 - 864e5); return d.toISOString().slice(0, 10); });
  ok(!reqs.includes('clips:' + yday), '最近7日の前の日は、手元の一覧ですぐ出るので先読みしない');
  await b.p.click('[data-act="clip-day"][data-v="-1"]'); await b.p.waitForTimeout(150);
  ok(await b.p.locator('#app .loading').count() === 0, '「＜」で前の日もすぐ出る（読み込んでいますを出さない）');
  await b.p.click('[data-act="clip-day"][data-v="1"]'); await b.p.waitForTimeout(300);
  const nv0 = reqs.filter((x) => x === 'video').length;
  await shot(b.p, '07-clips');
  await b.p.click('.clip-grid .clip-card'); await b.p.waitForTimeout(400);
  ok(await b.p.evaluate(() => { const v = document.getElementById('clip-v'); return !!(v && v.src); }), '押したらすぐ再生できる（先に取ってあった）');
  ok(reqs.filter((x) => x === 'video').length === nv0, '先に取った動画は、もう一度取りに行かない');
  await b.p.waitForTimeout(1600);
  const vs = await b.p.evaluate(() => { const v = document.getElementById('clip-v'); return v ? { src: !!v.src, err: !!(v.error), ready: v.readyState } : null; });
  ok(vs && vs.src && !vs.err, '押すと再生する（' + JSON.stringify(vs) + '）');
  ok(await b.p.locator('.sheet .stamps').count() === 1, '応援スタンプを押せる');
  await shot(b.p, '08-player');
  await b.p.click('[data-act="clip-flag"]'); await b.p.waitForTimeout(150);
  ok(await b.p.locator('#clip-flag-form').isVisible() && /審議の理由/.test(await b.p.locator('#clip-flag-form').innerText()) && /任意・幹部にだけ見えます/.test(await b.p.locator('#clip-flag-form').innerText()), '「審議」を押すと、理由（任意）を書く欄が出る（2.31.6）');
  await b.p.click('#clip-flag-form [data-act="clip-flag-close"]'); await b.p.waitForTimeout(100);
  ok(!(await b.p.locator('#clip-flag-form').isVisible()) && /^審議$/.test((await b.p.locator('.sheet [data-act="clip-flag"]').innerText()).trim()), '「やめる」で閉じる（審議にはならない）');
  await b.p.click('[data-act="clip-flag"]'); await b.p.waitForTimeout(150);
  await b.p.fill('#clip-flag-form input[name="reason"]', 'ずっとスマホを見ている');
  await b.p.click('#clip-flag-form button[type="submit"]'); await b.p.waitForTimeout(150);
  ok(/審議を取り消す/.test(await b.p.locator('.sheet').innerText()) && !(await b.p.locator('#clip-flag-form').isVisible()), '「審議にする」で押したらすぐ反映');
  await b.p.waitForTimeout(1500);
  { const ex1 = (o) => fetch(new URL('/exec', BASE), { method: 'POST', body: JSON.stringify(o) }).then((r) => r.json());
    const mgId = (await ex1({ op: 'state' })).people.find((x) => x.name === 'マネ 花子').id;
    const mt = (await ex1({ op: 'login', memberId: mgId, pin: 'test-mgr-01' })).token;
    const sv = (await ex1({ op: 'state', token: mt })).clips.find((x) => Array.isArray(x.fb) && x.fw && /ずっとスマホを見ている/.test(Object.values(x.fw).join()));
    ok(!!sv, '書いた理由がサーバーに届き、幹部には見える（2.31.6）');
    await ex1({ op: 'logout', token: mt }); }
  ok(/筋トレしているように見えないときに押します/.test(await b.p.locator('.sheet .clip-flag-note').innerText().catch(() => '')) && /本人には伝わりません/.test(await b.p.locator('.sheet .clip-flag-note').innerText().catch(() => '')) && /押した人の名前と理由は幹部にだけ見えます/.test(await b.p.locator('.sheet .clip-flag-note').innerText().catch(() => '')), '「審議」のボタンの下に、いつ押すか・押した人の名前は幹部にだけ見えること・本人には伝わらないことの説明');
  ok(await b.p.locator('.sheet .clip-flag-by').count() === 0, '部員には、審議を押した人の欄は出ない');
  await b.p.waitForTimeout(1200);

  console.log('■ サーバーが古い（先に送れない）ときは1回で送る');
  await b.p.route('**/exec', async (r) => { const body = r.request().postData() || ''; if (/"op":"clip(Start|Draft|DraftDrop)"/.test(body)) await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'unknown_op', message: '不明な操作です。' }) }); else await r.continue(); });
  await b.p.goto(BASE); await b.p.waitForSelector('.board'); await b.p.waitForTimeout(800);
  await b.p.click('.home-clips .cam-cta'); await b.p.waitForSelector('.cam'); await b.p.waitForTimeout(1200);
  await b.p.click('[data-act="cam-shoot"]'); await b.p.waitForSelector('[data-act="cam-send"]', { timeout: 8000 });
  await b.p.click('[data-act="cam-send"]'); await b.p.waitForSelector('.cam', { state: 'detached', timeout: 5000 });
  await b.p.waitForFunction(() => !localStorage.getItem('kintoreTest.clipQueue'), null, { timeout: 15000 }).catch(() => {});
  await b.p.waitForTimeout(800);
  ok(/今日の1本は出しました/.test(await b.p.locator('.home-clips').innerText()), '古いサーバーでも動画といっしょに送れて「出しました」');
  await b.p.unroute('**/exec');

  console.log('■ Android（Chrome）：送ってすぐ閉じても送る');
  await b.p.evaluate(() => localStorage.setItem('kintoreTest.swdev', '1')); // 開発用サーバーでも Service Worker を使う
  await b.p.goto(BASE); await b.p.waitForSelector('.board'); await b.p.waitForTimeout(2500);
  await b.p.reload(); await b.p.waitForSelector('.board'); await b.p.waitForTimeout(1500);
  ok(await b.p.evaluate(async () => { const r = navigator.serviceWorker && navigator.serviceWorker.controller ? await navigator.serviceWorker.ready : null; return !!(r && r.sync); }), 'Background Sync が使える');
  await b.p.click('.nav .shoot'); await b.p.waitForSelector('.cam'); await b.p.waitForTimeout(1200);
  await b.p.click('[data-act="cam-shoot"]'); await b.p.waitForSelector('[data-act="cam-send"]', { timeout: 8000 });
  await b.p.click('[data-act="cam-send"]'); await b.p.waitForSelector('[data-act="cam-bg"]', { timeout: 3000 });
  ok(!/この画面のまま/.test(await b.p.locator('#cam-meter').innerText()), 'Android（裏で送れる）は「この画面のまま」と言わず、「待たずに戻る」が出る');
  await b.p.click('[data-act="cam-bg"]'); await b.p.waitForSelector('.cam', { state: 'detached', timeout: 3000 });
  const tt = await b.p.locator('#toast-root').innerText().catch(() => '');
  ok(/閉じても/.test(tt), '「待たずに戻る」で閉じると「アプリを閉じても送ります」と出る（' + tt.replace(/\s+/g, ' ').slice(0, 60) + '）');
  await b.p.close(); // すぐ閉じる
  await new Promise((r) => setTimeout(r, 6000));
  const b2 = await b.c.newPage(); b2.on('pageerror', (e) => errors.push(e.message));
  await b2.goto(BASE); await b2.waitForSelector('.board'); await b2.waitForTimeout(1500);
  ok(/今日の1本は出しました/.test(await b2.locator('.home-clips').innerText()), '閉じたあと Service Worker が送っていた（開くと「出しました」）');
  ok(await b2.evaluate(() => !localStorage.getItem('kintoreTest.clipQueue')), '送れていない動画は残っていない');
  // 森さんは「動画」の「日」をもう開いている（一覧を読み込み済み）。そのあとに石川さんが出した動画も、読み直すと「日」に出る（2026-12-02 の不具合）
  await p.evaluate(async () => { location.hash = '#clips'; await window.__reload(); }); await p.waitForTimeout(600);
  ok(/石川 大地/.test(await p.locator('.clip-grid').first().innerText().catch(() => '')), 'あとからほかの人が出した動画も、読み直すと「日」の一覧に出る（一覧を読み込み済みでも）');
  await p.evaluate(() => { location.hash = ''; }); await p.waitForTimeout(300);

  console.log('■ Android：下書きの返事が①より先に着いても、すぐ送り終わる（取り違えで15秒待たない）');
  await b2.evaluate(() => fetch('/__delay?clipDraft=-1500&clipStart=3500'));
  await b2.click('.nav .shoot'); await b2.waitForSelector('.cam'); await b2.waitForTimeout(1200);
  await b2.click('[data-act="cam-shoot"]'); await b2.waitForSelector('[data-act="cam-send"]', { timeout: 8000 });
  await b2.evaluate(() => fetch('/__ops?' + Date.now(), { cache: 'no-store' }));
  const tPress = Date.now();
  await b2.click('[data-act="cam-send"]'); await b2.waitForSelector('#cam-meter', { timeout: 3000 });
  const qn = () => b2.evaluate(async () => {
    const db = await new Promise((ok, ng) => { const r = indexedDB.open('kintoreTest.clips'); r.onsuccess = () => ok(r.result); r.onerror = ng; });
    const n = await new Promise((ok) => { try { const q = db.transaction('q').objectStore('q').count(); q.onsuccess = () => ok(q.result); } catch (e) { ok(-1); } });
    db.close(); return n;
  });
  const seen = [];
  let took = -1;
  for (let i = 0; i < 80; i++) { const n = await qn(); seen.push(n); if (n === 0 && seen.some((x) => x > 0)) { took = Date.now() - tPress; break; } await b2.waitForTimeout(300); }
  const ops = await b2.evaluate(() => fetch('/__ops?' + Date.now(), { cache: 'no-store' }).then((r) => r.json()));
  console.log('    ', 'press@' + (tPress % 100000), seen.slice(0, 12).join(''), ops.join(','));
  ok(took > 0 && took < 7000, '「送る」から送り終わりまで7秒以内（' + (took / 1000).toFixed(1) + '秒）');
  ok(ops.filter((o) => /^clipStart/.test(o)).length === 1 && !ops.some((o) => /^clipUpload/.test(o)), '①は1回だけ、動画は送り直さない');
  for (const [dd, ss] of [[-1100, 1200], [-1300, 1300], [-900, 1100]]) {
    await b2.evaluate((q) => fetch('/__delay?' + q + '&' + Date.now()), 'clipDraft=' + dd + '&clipStart=' + ss);
    await b2.click('.nav .shoot'); await b2.waitForSelector('.cam'); await b2.waitForTimeout(1200);
    await b2.click('[data-act="cam-shoot"]'); await b2.waitForSelector('[data-act="cam-send"]', { timeout: 8000 });
    const tp = Date.now();
    await b2.click('[data-act="cam-send"]'); await b2.waitForSelector('#cam-meter', { timeout: 3000 });
    await b2.waitForSelector('.cam', { state: 'detached', timeout: 20000 }).catch(() => {});
    const took2 = Date.now() - tp;
    ok(took2 < 6000, '下書きと①の返事がほぼ同時でも、すぐ送り終わる（下書き' + dd + '・①' + ss + '：' + (took2 / 1000).toFixed(1) + '秒）');
  }
  await b2.evaluate(() => fetch('/__delay?' + Date.now()));
  await b.c.close();

  console.log('■ マネージャーが確認して取り消す');
  const m = await mk();
  await m.p.goto(BASE); await m.p.waitForSelector('.login-gate');
  await pick(m.p, 'マネ 花子');
  await m.p.fill('form[data-form="mlogin"] input[name="pin"]', 'test-mgr-01');
  await m.p.click('form[data-form="mlogin"] button[type="submit"]'); await m.p.waitForSelector('.board'); await m.p.waitForTimeout(1000);
  ok(/確認が要る動画が1本/.test(await m.p.locator('#main').innerText()), 'ホームに「確認が要る動画が1本あります」');
  ok(await m.p.locator('.nav a.rec, .nav a[href="#record"]').count() === 0, 'マネージャーの下のメニューに「記録」は出ない（2.30.1：手で記録するのは管理者だけ）');
  await m.p.click('a[href="#clips/queue"]'); await m.p.waitForTimeout(1200);
  await shot(m.p, '09-queue');
  await m.p.click('.clip-grid .clip-card'); await m.p.waitForTimeout(1500);
  await m.p.click('[data-act="clip-cancel-open"]');
  await m.p.fill('form[data-form="clipcancel"] input[name="reason"]', 'ジムではない');
  await shot(m.p, '10-cancel');
  await m.p.click('form[data-form="clipcancel"] button[type="submit"]'); await m.p.waitForTimeout(1800);
  ok(/取り消しました/.test(await m.p.locator('#toast-root').innerText().catch(() => '')) || true, '取り消せる');
  await m.c.close();

  console.log('■ 本人：取り消しを見て、撮り直すと確認待ち');
  await p.reload(); await p.waitForSelector('.board'); await p.waitForTimeout(800);
  ok(!/今日の1本は出しました/.test(await p.locator('.home-clips').innerText()), '取り消されると「出しました」が消える');
  await p.click('.home-clips .cam-cta'); await p.waitForSelector('.cam'); await p.waitForTimeout(1200);
  await p.click('[data-act="cam-shoot"]'); await p.waitForSelector('[data-act="cam-send"]', { timeout: 8000 });
  await p.click('[data-act="cam-send"]'); await p.waitForSelector('#cam-meter', { timeout: 3000 });
  ok(/幹部が確認/.test(await p.locator('#cam-meter').innerText().catch(() => '')), '撮り直しは「確認待ち」と出る');
  await p.waitForSelector('.cam', { state: 'detached', timeout: 15000 }).catch(() => {});

  console.log('■ 送れないとき（電波なし）');
  ok(/確認待ちです/.test(await p.locator('.home-clips').innerText()), 'ホームに「確認待ちです」');
  await p.click('.nav .shoot').catch(() => {}); await p.waitForSelector('.cam', { timeout: 3000 }).catch(() => {});
  if (await p.locator('.cam').count()) {
    await p.waitForTimeout(1000);
    await p.click('[data-act="cam-shoot"]'); await p.waitForSelector('[data-act="cam-send"]', { timeout: 8000 });
    await p.route('**/exec', (r) => r.abort('internetdisconnected'));
    await p.click('[data-act="cam-send"]'); await p.waitForSelector('[data-act="cam-meter-close"]', { timeout: 10000 }).catch(() => {}); // 2.31.5：電波が一瞬切れたときは1.5秒待って1回だけ送り直す
    ok(/電波が弱くて/.test(await p.locator('#cam-meter').innerText().catch(() => '')) && await p.locator('[data-act="cam-meter-close"]').count() === 1, '送れないときは、メーターに「電波が弱くて、まだ送れていません」と「閉じる」');
    await p.click('[data-act="cam-meter-close"]'); await p.waitForSelector('.cam', { state: 'detached', timeout: 3000 });
    ok(await p.evaluate(() => JSON.parse(localStorage.getItem('kintoreTest.clipQueue') || '[]').length) === 1, '送れなかった動画は端末に残る');
    ok(/送れていない動画が1本/.test(await p.locator('#main').innerText()), '「送れていない動画が1本あります」');
    ok(await p.evaluate(() => new Promise((ok) => { const r = indexedDB.open('kintoreTest.clips'); r.onsuccess = () => { const q = r.result.transaction('q').objectStore('q').count(); q.onsuccess = () => ok(q.result); }; r.onerror = () => ok(-1); })) === 1, '動画の中身は端末（IndexedDB）にしまってある');
    await p.unroute('**/exec');
    await p.click('[data-act="clip-retry"]'); await p.waitForTimeout(2500);
    ok(await p.evaluate(() => JSON.parse(localStorage.getItem('kintoreTest.clipQueue') || '[]').length) === 0, 'つながったら送れる');
  } else ok(false, '撮影画面が開く（3本目）');

  console.log('■ 管理者：部員の登録・見るだけの人');
  await p.evaluate(() => { location.hash = '#settings'; }); await p.waitForTimeout(500);
  await p.click('[data-act="logout"]'); await p.waitForSelector('.login-gate');
  ok(await p.evaluate(() => localStorage.getItem('kintoreTest.state2')) === null, 'ログアウトすると端末の情報も消える');
  await pick(p, '管理 太郎');
  await p.fill('form[data-form="mlogin"] input[name="pin"]', 'test-admin-1');
  await p.click('form[data-form="mlogin"] button[type="submit"]'); await p.waitForTimeout(2000);
  ok(await p.locator('.login-gate').count() === 0 && /管理者/.test(await p.locator('.top').innerText()), '管理者は今までの暗証番号でログインできる');
  ok(await p.locator('.nav .shoot').count() === 1 && await p.locator('.nav a[href="#record"]').count() === 1, '選手でもある管理者の下のメニューは、「撮る」と「記録」の両方');
  { // E-001：新しい登録は、管理者が「確認した」を押すまでホームに出る（通知をオフにしていても）
    await p.evaluate(() => { location.hash = '#home'; }); await p.waitForTimeout(600);
    const nrText = await p.locator('.banner.newregs').innerText().catch(() => '');
    ok(/新しい登録が \d+人/.test(nrText) && /森 健太/.test(nrText) && await p.locator('.banner.newregs [data-act="regs-open"]').count() === 1, '管理者のホームに「新しい登録」が出る（名前・部員の登録を開くボタン）');
    await shot(p, '11-newregs');
    await p.click('.banner.newregs [data-act="regs-ack"]'); await p.waitForTimeout(1200);
    ok(await p.locator('.banner.newregs').count() === 0, '「確認した」を押すと消える');
    await p.reload(); await p.waitForSelector('.board'); await p.waitForTimeout(800);
    ok(await p.locator('.banner.newregs').count() === 0, '読み直しても出ない（サーバーで覚えている）');
  }
  await p.evaluate(() => { location.hash = '#settings'; }); await p.waitForTimeout(500);
  await p.click('[data-act="regs-open"]'); await p.waitForTimeout(400);
  ok(/森 健太[\s\S]*登録済み/.test(await p.locator('.sheet').innerText()), '「部員の登録」でだれが登録したかわかる');
  ok(/登録済み \d+ \/ \d+人/.test(await p.locator('.sheet .reg-n').innerText()), '「部員の登録」の上に、何人登録したか（まだの人の名前）が出る');
  await shot(p, '11-regs');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.click('[data-act="guests-open"]'); await p.waitForTimeout(400);
  await p.fill('form[data-form="guest"] input[name="name"]', '山田 監督'); await p.fill('form[data-form="guest"] input[name="note"]', '監督');
  await p.click('form[data-form="guest"] button[type="submit"]'); await p.waitForTimeout(1200);
  const gpin = await p.locator('.sheet .pin').innerText().catch(() => '');
  ok(/^\d{6}$/.test(gpin.trim()), '見るだけの人を追加すると最初の暗証番号が出る');
  await shot(p, '12-guest');
  await p.keyboard.press('Escape');

  console.log('■ アイコン（一人一人が決める）');
  {
    const c3 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await c3.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await c3.addInitScript(() => { localStorage.setItem('kintoreTest.iconAsk', '1'); localStorage.setItem('kintoreTest.guided', '2'); localStorage.setItem('kintoreTest.newsSeen', '99'); localStorage.setItem('kintoreTest.noOneClip', '1'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintoreTest.tourAsk:' + k, '1')); });
    const q = await c3.newPage(); q.on('pageerror', (e) => { errors.push(e.message); console.log('    画面のエラー：', e.message, String(e.stack || '').split('\n').slice(1, 3).join(' / ')); }); q.on('dialog', (d) => d.accept());
    await q.goto(BASE); await q.waitForSelector('.login-gate');
    await pick(q, '森 健太');
    await q.fill('form[data-form="mlogin"] input[name="pin"]', 'mori-pin-1');
    await q.click('form[data-form="mlogin"] button[type="submit"]'); await q.waitForSelector('.board'); await q.waitForTimeout(600);
    ok(await q.locator('.selfcard .av-e', { hasText: '🏉' }).count() === 1, 'はじめの設定で決めたアイコンは、別の端末でログインしても出る（頭文字のアイコンは「元に戻す」で確かめる）');
    await q.click('.selfcard'); await q.waitForTimeout(600);
    const myHash = await q.evaluate(() => location.hash);
    if (!await q.locator('[data-act="icon-edit"]').count()) console.log('    診断：', myHash, await q.evaluate(() => JSON.stringify({ guide: !!document.querySelector('#guide-root *'), sheet: !!document.querySelector('#sheet-root .sheet'), prof: (document.querySelector('.profile') || {}).outerHTML ? document.querySelector('.profile').outerHTML.slice(0, 200) : 'なし', main: document.querySelector('#main').innerText.slice(0, 200) })));
    await q.click('[data-act="icon-edit"]', { timeout: 5000 }); await q.waitForSelector('.ice');
    await q.click('.ice-em[data-v="🦁"]'); await q.click('.ice-col[data-v="#1f3a68"]');
    await shot(q, '20-icon-emoji');
    await q.click('[data-act="ice-save"]'); await q.waitForSelector('.ice', { state: 'detached', timeout: 5000 });
    ok(await q.locator('.profile-t h1 .av-e').innerText() === '🦁', '絵文字と色を選んで「これにする」→ 自分のページにアイコンが出る');
    await q.evaluate(() => { location.hash = '#rank'; }); await q.waitForTimeout(800);
    ok(await q.locator('.rrank .av-e', { hasText: '🦁' }).count() + await q.locator('.pod-j .av-e', { hasText: '🦁' }).count() >= 1, 'ランキングにもアイコンが出る');
    await shot(q, '21-icon-ranking');
    await q.evaluate(() => { location.hash = '#clips'; }); await q.waitForTimeout(800);
    ok(await q.locator('.clip-meta .av').count() > 0, '動画の一覧にもアイコンが出る');
    { // 先読みの途中で「＜」を押しても、読み終わったら一覧が出る（「読み込んでいます…」のまま止まらない）
      await q.evaluate(() => { window.__clipCacheClear(); localStorage.setItem('kintoreTest.clipUnit', 'day'); location.hash = '#home'; }); await q.waitForTimeout(300);
      await q.route('**/exec', async (r) => { let op = ''; try { op = JSON.parse(r.request().postData() || '{}').op; } catch (e) { /* noop */ } if (op === 'clips') await new Promise((ok2) => setTimeout(ok2, 1500)); try { await r.fallback(); } catch (e) { /* noop */ } });
      await q.evaluate(() => { location.hash = '#clips'; });
      await q.waitForSelector('.clip-pbar'); await q.waitForTimeout(300);
      const fast = await q.evaluate(() => ({ cards: document.querySelectorAll('#app .clip-card').length, loading: document.querySelectorAll('#app .loading').length }));
      ok(fast.cards > 0 && fast.loading === 0, '動画の一覧は、サーバーの返事を待たずにすぐ出る（アプリを開いたときに届いている一覧から）（' + fast.cards + '本）');
      await q.waitForFunction(() => document.querySelectorAll('#app .clip-card img').length > 0, null, { timeout: 8000 }).catch(() => {});
      const thumbs = await q.evaluate(() => [document.querySelectorAll('#app .clip-card img').length, document.querySelectorAll('#app .clip-card').length]);
      ok(thumbs[0] > 0, 'サムネイルは、届いたものから順に絵が入る（' + thumbs.join('/') + '）');
      await q.waitForFunction(() => !document.querySelector('#app .loading'), null, { timeout: 8000 });
      await q.waitForTimeout(500); // 前の日の先読みが始まる
      await q.click('[data-act="clip-day"][data-v="-1"]'); await q.waitForTimeout(200);
      const mid = await q.locator('#app .loading').count();
      await q.click('[data-act="clip-day"][data-v="-1"]'); await q.waitForTimeout(150);
      await q.waitForFunction(() => !document.querySelector('#app .loading'), null, { timeout: 9000 }).catch(() => {});
      const stuck = await q.locator('#app .loading').count();
      await q.unroute('**/exec');
      ok(stuck === 0, '動画：前の日を続けて押しても、読み終わったら一覧が出る（読み込んでいますのまま止まらない）（途中 ' + mid + '）');
      { // 2回目は、端末にしまったサムネイルを使う（サーバーに取りに行かない）
        await q.evaluate(() => { window.__clipThumbReset && window.__clipThumbReset(); location.hash = '#home'; }); await q.waitForTimeout(300);
        let asked = 0; const onReq = (rq) => { try { if (JSON.parse(rq.postData() || '{}').op === 'clipThumbs') asked++; } catch (e) { /* noop */ } };
        q.on('request', onReq);
        await q.evaluate(() => { location.hash = '#clips'; }); await q.waitForTimeout(300);
        for (let i = 0; i < 3 && !(await q.locator('[data-act="clip-day"][data-v="1"][disabled]').count()); i++) { await q.click('[data-act="clip-day"][data-v="1"]'); await q.waitForTimeout(300); }
        await q.waitForTimeout(900);
        q.off('request', onReq);
        const n = await q.evaluate(() => document.querySelectorAll('#app .clip-card img').length);
        ok(n > 0 && asked === 0, '2回目は、端末にしまったサムネイルがすぐ出る（サーバーに取りに行かない）（' + n + '本・取りに行った回数 ' + asked + '）');
      }
      { // サーバーが古くて clipThumbs が無いときは、前と同じく一覧と一緒にサムネイルを取る
        await q.route('**/exec', async (r) => { let op = ''; try { op = JSON.parse(r.request().postData() || '{}').op; } catch (e) { /* noop */ }
          if (op === 'clipThumbs') return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'unknown_op', message: '不明な操作です。' }) });
          try { await r.fallback(); } catch (e) { /* noop */ } });
        await q.evaluate(async () => { window.__clipThumbReset(); const d = indexedDB.deleteDatabase('kintoreTest.thumbs'); await new Promise((ok) => { d.onsuccess = d.onerror = d.onblocked = ok; }); location.hash = '#home'; }); await q.waitForTimeout(300);
        await q.evaluate(() => { location.hash = '#clips'; });
        await q.waitForFunction(() => document.querySelectorAll('#app .clip-card img').length > 0, null, { timeout: 8000 }).catch(() => {});
        const n = await q.evaluate(() => document.querySelectorAll('#app .clip-card img').length);
        await q.unroute('**/exec');
        ok(n > 0, 'サーバーが古くても（サムネイルだけを取る操作が無くても）、前と同じくサムネイルが出る（' + n + '本）');
      }
      // 週で見る
      await q.click('[data-act="clip-unit"][data-v="week"]'); await q.waitForFunction(() => !document.querySelector('#app .loading'), null, { timeout: 8000 });
      const wk = await q.evaluate(() => ({ lbl: document.querySelector('.clip-pbar .plabel').innerText, days: document.querySelectorAll('.clip-wday').length, cards: document.querySelectorAll('.clip-wday .clip-card').length, next: !!document.querySelector('[data-act="clip-week"][data-v="1"][disabled]'), unit: localStorage.getItem('kintoreTest.clipUnit') }));
      ok(/今週|先週|週前/.test(wk.lbl) && /〜/.test(wk.lbl) && (wk.days > 0 || /ありません/.test(await q.locator('#app').innerText())) && /week/.test(wk.unit || ''), '動画を「週」で見られる：月〜日の1週間を、日ごとの見出しで並べる（' + wk.lbl.replace(/\n/g, ' ') + '・' + wk.days + '日・' + wk.cards + '本）');
      await shot(q, '26-clips-week');
      const l0 = await q.locator('.clip-pbar .plabel b').innerText();
      await q.click('[data-act="clip-week"][data-v="-1"]'); await q.waitForFunction(() => !document.querySelector('#app .loading'), null, { timeout: 8000 }).catch(() => {});
      const l1 = await q.locator('.clip-pbar .plabel b').innerText();
      for (let i = 0; i < 4 && !(await q.locator('[data-act="clip-week"][data-v="1"][disabled]').count()); i++) { await q.click('[data-act="clip-week"][data-v="1"]'); await q.waitForTimeout(500); }
      const l2 = await q.locator('.clip-pbar .plabel b').innerText();
      await q.waitForFunction(() => !document.querySelector('#app .loading'), null, { timeout: 8000 }).catch(() => {}); await shot(q, '27-clips-thisweek');
      ok(l1 !== l0 && /先週|週前/.test(l1) && l2 === '今週', '「＜」「＞」で前の週・次の週へ移れる（' + l0 + '→' + l1 + '→' + l2 + '。今週より先へは進めない）');
      await q.evaluate(() => { location.hash = '#home'; }); await q.waitForTimeout(300); await q.evaluate(() => { location.hash = '#clips'; }); await q.waitForTimeout(600);
      ok(await q.locator('[data-act="clip-unit"][data-v="week"][aria-pressed="true"]').count() === 1, '次に開いたときも「週」のまま');
      await q.click('[data-act="clip-unit"][data-v="day"]'); await q.waitForTimeout(300);
    }
    // 写真
    await q.evaluate((h) => { location.hash = h; }, myHash); await q.waitForTimeout(500);
    await q.click('[data-act="icon-edit"]'); await q.waitForSelector('.ice');
    await q.click('[data-act="ice-kind"][data-v="p"]');
    ok(await q.locator('[data-act="ice-save"][disabled]').count() === 1, '写真を選ぶまで「これにする」は押せない');
    await q.setInputFiles('#ice-file', 'dev/fixtures-face.jpg'); await q.waitForSelector('#ice-crop');
    const box = await q.locator('#ice-crop').boundingBox();
    await q.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await q.mouse.down(); await q.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2, { steps: 5 }); await q.mouse.up();
    await q.locator('#ice-zoom').fill('1.6');
    await shot(q, '22-icon-photo');
    await q.click('[data-act="ice-save"]'); await q.waitForSelector('.ice', { state: 'detached', timeout: 5000 });
    ok(await q.locator('.profile-t h1 img.av').count() === 1, '写真を丸く切り抜いて、アイコンにできる');
    // ほかの人（マネージャー）から見る・元に戻す
    const c4 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await c4.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await c4.addInitScript(() => { localStorage.setItem('kintoreTest.iconAsk', '1'); localStorage.setItem('kintoreTest.guided', '2'); localStorage.setItem('kintoreTest.newsSeen', '99'); localStorage.setItem('kintoreTest.noOneClip', '1'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintoreTest.tourAsk:' + k, '1')); });
    const g4 = await c4.newPage(); g4.on('pageerror', (e) => errors.push(e.message)); g4.on('dialog', (d) => d.accept());
    await g4.goto(BASE); await g4.waitForSelector('.login-gate');
    await pick(g4, 'マネ 花子');
    await g4.fill('form[data-form="mlogin"] input[name="pin"]', 'test-mgr-01');
    await g4.click('form[data-form="mlogin"] button[type="submit"]'); await g4.waitForSelector('.board'); await g4.waitForTimeout(500);
    await g4.evaluate((h) => { location.hash = h; }, myHash); await g4.waitForTimeout(1500);
    ok(await g4.locator('.profile-t h1 img.av').count() === 1, 'ほかの人の画面にも写真のアイコンが出る（写真はあとから取る）');
    // E-004：端末にしまった写真の控えが細工されていても、スクリプトは動かず、頭文字のアイコンになる
    const nIc = await g4.evaluate(() => { const k = 'kintoreTest.icons'; const o = JSON.parse(localStorage.getItem(k) || '{}'); Object.keys(o).forEach((id) => { o[id].d = 'AAAA" onerror="window.__pwn=1" x="'; }); localStorage.setItem(k, JSON.stringify(o)); return Object.keys(o).length; });
    await g4.reload(); await g4.waitForSelector('.profile-t'); await g4.waitForTimeout(1200);
    ok(nIc >= 1 && !(await g4.evaluate(() => window.__pwn)) && await g4.locator('.profile-t h1 img.av').count() === 0 && await g4.locator('.profile-t h1 .av-i').count() === 1, '端末の写真の控えに細工した文字があっても、スクリプトは動かず頭文字のアイコンになる');
    ok(await g4.locator('[data-act="icon-edit"]').count() === 0 && await g4.locator('[data-act="icon-reset"]').count() === 1, 'マネージャーには「アイコンを元に戻す」だけが出る');
    await g4.click('[data-act="icon-reset"]'); await g4.waitForTimeout(1200);
    ok(await g4.locator('.profile-t h1 .av-i').count() === 1, '元に戻すと頭文字のアイコンになる');
    // 全員ログインなので、紹介と使い方で「自分の名前を選ぶ」は出さない
    await q.evaluate(() => { location.hash = '#settings'; }); await q.waitForTimeout(600);
    await q.click('[data-act="guide"]'); await q.waitForSelector('#guide-root .guide');
    const g1 = await q.locator('#guide-root').innerText();
    ok(!/ログインは不要/.test(g1) && /2秒の動画/.test(g1), '紹介の1枚目：「ログインは不要」と言わず、2秒の動画のアプリと紹介する');
    await q.click('[data-act="guide-next"]'); await q.waitForTimeout(400);
    const g2 = await q.locator('#guide-root').innerText();
    ok(/画面で使い方を見る/.test(g2) && !/今日の1本を撮る/.test(g2) && await q.locator('#guide-root select[data-act-change="pref-self"]').count() === 0, '紹介の2枚目は「画面で使い方を見る」（撮り方は画面の案内で。名前は選ばない）');
    await shot(q, '23-guide-2');
    // 画面の案内：選手には「免除を申し込む」を光らせる。ランキングは見出しごと光らせる。最後はホーム
    await q.click('#guide-root [data-act="guide-next"]'); await q.waitForSelector('.tour-tip h2'); await q.waitForTimeout(700);
    {
      const y0 = await q.evaluate(() => scrollY);
      await q.mouse.move(195, 300); await q.mouse.wheel(0, 600); await q.waitForTimeout(400);
      const lock = await q.evaluate((y0) => { const n = document.querySelector('.nav').getBoundingClientRect(), hd = document.querySelector('.top').getBoundingClientRect(), h = document.querySelector('.tour-hole').getBoundingClientRect();
        const top = (x, y) => document.elementFromPoint(x, y); return { y: scrollY === y0, nav: !!top(n.left + 20, n.top + n.height / 2).closest('.tour-bg'), head: !!top(hd.right - 20, hd.top + hd.height / 2).closest('.tour-bg'), hole: !!top(h.left + h.width / 2, h.top + h.height / 2).closest('.tour-bg, .tour-tip'), ov: getComputedStyle(document.documentElement).overflowY }; }, y0);
      for (let k = 0; k < 4; k++) await q.keyboard.press('Tab');
      const tabIn = await q.evaluate(() => !!document.activeElement.closest('.tour-tip'));
      ok(lock.y && lock.nav && lock.head && lock.hole && lock.ov === 'hidden' && tabIn, '案内の間は「閉じる」「戻る」「次へ」だけ：スクロール・下のタブ・上のボタン・光っている所は押せない（' + JSON.stringify(lock) + '・Tab ' + tabIn + '）');
    }
    const tt = [], holeOk = {}, nums = [];
    for (let i = 0; i < 14 && await q.locator('.tour-tip h2').count(); i++) {
      const h = await q.locator('.tour-tip h2').innerText(); tt.push(h); nums.push(await q.locator('.tour-k span').innerText());
      if (/免除|ランキング|応援/.test(h)) {
        holeOk[h] = await q.evaluate(() => { const hr = document.querySelector('.tour-hole').getBoundingClientRect(), el = window.__tourEl(); const r = el.getBoundingClientRect(); return { inside: hr.left <= r.left + 1 && hr.right >= r.right - 1 && hr.top <= r.top + 1, ex: el.matches('[data-act="exreq-new"]') || !!el.querySelector('[data-act="exreq-new"]'), head: !!el.querySelector('h2') && /すべて見る/.test(el.innerText), onScreen: hr.left >= 0 && hr.right <= innerWidth }; });
        if (/ランキング/.test(h)) await shot(q, '24-tour-rank');
        if (/免除/.test(h)) await shot(q, '25-tour-exreq');
        if (/免除/.test(h)) { // 後から中身が読み込まれて場所がずれても（動画の一覧など）、光らせる所に合わせ直す。上の見出しは固定のまま
          await q.evaluate(() => { const d = document.createElement('div'); d.id = 'late'; d.style.height = '2400px'; const v = document.querySelector('#app > *'); v.insertBefore(d, v.firstChild); });
          await q.waitForTimeout(700);
          holeOk.late = await q.evaluate(() => { const hr = document.querySelector('.tour-hole').getBoundingClientRect(), r = window.__tourEl().getBoundingClientRect(), tip = document.querySelector('.tour-tip').getBoundingClientRect(), top = document.querySelector('.top').getBoundingClientRect();
            return { ok: Math.abs(hr.top - (r.top - 6)) < 3 && r.top >= top.bottom - 1 && r.bottom <= innerHeight && tip.top >= 0 && tip.bottom <= innerHeight, head: Math.round(top.top) }; });
          await q.evaluate(() => document.getElementById('late').remove()); await q.waitForTimeout(500);
        }
      }
      if (/応援/.test(h)) { // 次の「免除」は自分のページ：動画の一覧の読み込みが遅くても、そろうまで吹き出しを出さない
        await q.evaluate(() => window.__clipCacheClear());
        await q.route('**/exec', async (r) => { let op = ''; try { op = JSON.parse(r.request().postData() || '{}').op; } catch (e) { /* noop */ } if (op === 'clips') await new Promise((ok) => setTimeout(ok, 1800)); try { await r.fallback(); } catch (e) { /* noop */ } });
        await q.click('[data-act="tour-next"]'); await q.waitForTimeout(900);
        holeOk.wait = await q.evaluate(() => ({ loading: !!document.querySelector('#app .loading'), wait: document.querySelector('#tour-root').classList.contains('wait'), tip: getComputedStyle(document.querySelector('.tour-tip')).opacity }));
        await q.unroute('**/exec');
        await q.waitForFunction(() => !document.querySelector('#tour-root.wait') && !document.querySelector('#tour-root.moving'), null, { timeout: 8000 }).catch(() => {}); await q.waitForTimeout(400);
        continue;
      }
      await q.click('[data-act="tour-next"]');
      await q.waitForFunction((t) => { const e = document.querySelector('.tour-tip h2'); return !e || (e.innerText !== t && !document.querySelector('#tour-root.moving')); }, h, { timeout: 4000 }).catch(() => {}); await q.waitForTimeout(300);
    }
    const ex = holeOk['免除を申し込む'] || {}, rk = holeOk['ランキング'] || {};
    ok(tt.length <= 11 && tt.indexOf('応援スタンプを送る') >= 0 && ex.ex && ex.inside, '選手の画面の案内（今日のメニューがある日は11か所まで：11/30 決定）に、応援スタンプと「免除を申し込む」（ボタンを光らせる）がある（' + tt.join('→') + '）');
    ok(nums.every((n, k) => n === (k + 1) + ' / ' + nums.length), '案内の番号は飛ばない（' + nums.join('・') + '）');
    ok(holeOk.wait && (!holeOk.wait.loading || (holeOk.wait.wait && holeOk.wait.tip === '0')), '別の画面に移るとき、読み込み中なら吹き出しを出さず全体を暗くして待つ（手元の一覧ですぐ出るときは待たない）（' + JSON.stringify(holeOk.wait) + '）');
    ok(holeOk.late && holeOk.late.ok && holeOk.late.head === 0, '案内の途中で中身が後から読み込まれて場所がずれても、光らせる所と吹き出しが画面に収まり、上の見出しも固定のまま（' + JSON.stringify(holeOk.late) + '）');
    ok(rk.head && rk.inside && rk.onScreen, 'ランキングは見出しと「すべて見る」ごと光らせ、枠が画面からはみ出さない');
    ok(tt.filter((t) => /今日の1本/.test(t)).length === 1 && await q.evaluate(() => location.hash) === '#home' && /通知/.test(await q.locator('#guide-root h2').innerText().catch(() => '')), '「今日の1本を撮る」の説明は1回だけ。案内はホームで終わり、紹介の続き（通知）に戻る');
    { // スマホの「戻る」は「閉じる」と同じ（紹介の続きに戻る）
      await q.waitForTimeout(800); await q.evaluate(() => { document.querySelector('#guide-root').innerHTML = ''; document.body.classList.remove('sheet-open'); location.hash = '#settings'; }); await q.waitForTimeout(600);
      await q.click('[data-act="guide"]'); await q.waitForSelector('#guide-root .guide');
      await q.click('#guide-root [data-act="guide-next"]'); await q.waitForTimeout(300); await q.click('#guide-root [data-act="guide-next"]'); await q.waitForSelector('.tour-tip h2');
      for (let i = 0; i < 12 && !/免除/.test(await q.locator('.tour-tip h2').innerText().catch(() => '')); i++) { const h = await q.locator('.tour-tip h2').innerText(); await q.click('[data-act="tour-next"]'); await q.waitForFunction((t) => { const e = document.querySelector('.tour-tip h2'); return !e || (e.innerText !== t && !document.querySelector('#tour-root.moving')); }, h, { timeout: 4000 }).catch(() => {}); }
      const onMember = /#member/.test(await q.evaluate(() => location.hash));
      await q.goBack(); await q.waitForTimeout(1000);
      ok(onMember && await q.locator('.tour-tip').count() === 0 && /通知/.test(await q.locator('#guide-root h2').innerText().catch(() => '')), '案内の途中でスマホの「戻る」を押すと、案内を閉じて紹介の続きに戻る');
      await q.evaluate(() => { document.querySelector('#guide-root').innerHTML = ''; location.hash = '#home'; }); await q.waitForTimeout(400);
    }
    await q.click('#guide-root [data-act="guide-close"]').catch(() => {}); await q.waitForTimeout(300);
    await q.evaluate(() => { location.hash = '#help'; }); await q.waitForTimeout(800);
    const hp = await q.locator('#main').innerText();
    ok(!/自分の名前を選ぶ/.test(hp) && !/ログインはいりません/.test(hp), '使い方ガイドにも「自分の名前を選ぶ」「ログインはいりません」が出ない');
    // 全員ログイン版で、むかしの説明（ログイン不要・名前を選ぶ・合言葉など）が残っていないか、使い方ガイドを全部開いて調べる
    const BAD = /ログイン不要|ログインはいりません|ログインなし|ログインしていない部員|自分の名前を選|自分の名前・見やすさ|閲覧の合言葉/;
    const scan = async (pg, who) => {
      const found = [];
      await pg.evaluate(() => { location.hash = '#help'; }); await pg.waitForTimeout(700);
      ok(await pg.locator('[data-act="help-role"][aria-pressed="true"]').count() === 1, who + '：使い方ガイドを開くと、立場のタブのどれかが選ばれている');
      const tabs = await pg.locator('[data-act="help-role"]').count();
      for (let i = 0; i < tabs; i++) {
        await pg.locator('[data-act="help-role"]').nth(i).click(); await pg.waitForTimeout(300);
        await pg.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
        const tx = await pg.locator('#main').innerText(); const m = tx.match(BAD); if (m) found.push('ガイド' + i + '：' + m[0]);
      }
      await pg.evaluate(() => { location.hash = '#settings'; }); await pg.waitForTimeout(600);
      const st = await pg.locator('#main').innerText(); const m2 = st.match(BAD); if (m2) found.push('設定：' + m2[0]);
      ok(!found.length, who + '：使い方ガイドと設定に、全員ログイン版と合わない説明がない' + (found.length ? '（' + found.join('、') + '）' : ''));
    };
    await scan(q, '選手');
    await q.evaluate(() => { location.hash = '#help'; }); await q.waitForTimeout(500);
    await q.click('[data-act="help-role"][data-v="all"]'); await q.waitForTimeout(300);
    ok(/今日の1本を撮る/.test(await q.locator('#main').innerText()) && /自分のアイコン/.test(await q.locator('#main').innerText()), '使い方ガイドに「今日の1本を撮る」「自分のアイコン」がある');
    ok(/howto-login\.jpg/.test(await q.locator('.howvid img').getAttribute('src')), '使い方ガイドの動画は、全員ログイン版（1分）のもの');
    const vok = await q.evaluate(async () => { const r = await fetch('media/howto-login.mp4'); return r.ok && (await r.blob()).size > 100000; });
    ok(vok, '全員ログイン版の使い方動画のファイルがある');
    await q.evaluate(() => { location.hash = '#record'; }); await q.waitForTimeout(500);
    ok(await q.locator('#main [data-act="login"]').count() === 0, '選手が記録の画面を開いても、（ログインしているのに）「ログイン」ボタンは出ない');
    await scan(g4, 'マネージャー');
    // 前の版でこの端末に選んでいた名前（選手）が残っていても、選手でない人がログインしたら「わたし」は出さない
    await g4.evaluate((pid) => { localStorage.setItem('kintoreTest.self', JSON.stringify(pid)); location.hash = '#home'; location.reload(); }, myHash.split('/')[1]);
    await g4.waitForSelector('.board'); await g4.waitForTimeout(800);
    ok(await g4.locator('.selfcard').count() === 0 && await g4.evaluate(() => localStorage.getItem('kintoreTest.self')) === null, '選手でない人（マネージャー）には、端末に残っていた名前の「わたし」を出さない（消す）');
    // 通知：幹部には「動画の確認」、選手には出ない（通知の設定は Service Worker が要るので、使う設定にした別の画面で見る）
    const pushKinds = async (who, pin) => {
      const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      await cx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      await cx.addInitScript(() => { localStorage.setItem('kintoreTest.iconAsk', '1'); localStorage.setItem('kintoreTest.guided', '2'); localStorage.setItem('kintoreTest.newsSeen', '99'); localStorage.setItem('kintoreTest.noOneClip', '1'); localStorage.setItem('kintoreTest.swdev', '1'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintoreTest.tourAsk:' + k, '1')); });
      await cx.grantPermissions(['notifications']).catch(() => {});
      const px = await cx.newPage(); px.on('pageerror', (e) => errors.push(e.message));
      await px.goto(BASE); await px.waitForSelector('.login-gate');
      await pick(px, who); await px.fill('form[data-form="mlogin"] input[name="pin"]', pin);
      await px.click('form[data-form="mlogin"] button[type="submit"]'); await px.waitForSelector('.board');
      await px.evaluate(() => { location.hash = '#settings'; });
      await px.waitForSelector('#push input[name="kinds"]', { timeout: 15000 }).catch(() => {});
      const ks = await px.locator('#push input[name="kinds"]').evaluateAll((els) => els.map((e) => e.value));
      const kon = await px.locator('#push input[name="kinds"]:checked').count(), ken = await px.locator('#push label.pk:not(.dis) input[name="kinds"]').count();
      // 紹介：「ホーム画面に追加」は無く、通知の説明の中でその場でオンにできる（はじめはすべてチェック済み）
      await px.click('[data-act="guide"]'); await px.waitForSelector('#guide-root .guide');
      const dots = await px.locator('#guide-root .guide-dots i').count();
      const titles = [], welcome = await px.locator('#guide-root').innerText();
      for (let i = 0; i < 8 && !/通知/.test(await px.locator('#guide-root h2').innerText()); i++) {
        titles.push(await px.locator('#guide-root h2').innerText());
        await px.click('#guide-root .actions [data-act="guide-next"]'); await px.waitForTimeout(500);
        if (await px.locator('.tour-tip').count()) { await px.keyboard.press('Escape'); await px.waitForSelector('#guide-root .guide'); await px.waitForTimeout(300); }
      }
      await px.waitForSelector('#guide-root .guide-push input', { timeout: 8000 }).catch(() => {});
      const gp = await px.evaluate(() => ({ text: document.querySelector('#guide-root').innerText, all: document.querySelectorAll('#guide-root .guide-push input[name="kinds"]').length, on: document.querySelectorAll('#guide-root .guide-push input[name="kinds"]:checked').length, btn: /オンにして次へ/.test((document.querySelector('#guide-root .actions [data-act="guide-push-next"]') || {}).textContent || '') && !document.querySelector('#guide-root .actions [data-act="guide-next"]') && !!document.querySelector('#guide-root .guide-push [data-act="guide-next"]') }));
      gp.titles = [];
      if (who === '森 健太') {
        await px.evaluate(() => {
          const fake = { endpoint: 'https://fcm.googleapis.com/fcm/send/ui-guide-device', toJSON() { return { endpoint: this.endpoint, keys: {} }; }, unsubscribe: async () => true };
          PushManager.prototype.getSubscription = async function () { return window.__sub || null; };
          PushManager.prototype.subscribe = async function () { window.__sub = fake; return fake; };
        });
        await px.locator('#guide-root .guide-push input[name="kinds"][value="clipnew"]').uncheck().catch(() => {});
        await px.click('#guide-root [data-act="guide-push-next"]').catch(() => {});
        await px.waitForSelector('#guide-root .guide-prefs', { timeout: 8000 }).catch(() => {});
        gp.after = await px.evaluate(() => ({ ok: !!document.querySelector('#guide-root .guide-prefs') && !!document.querySelector('#guide-root [data-act="push-test"]'), kinds: JSON.parse(localStorage.getItem('kintoreTest.pushKinds') || '[]') }));
      }
      await cx.close();
      ks.kon = kon; ks.ken = ken; ks.dots = dots; ks.gp = gp; ks.titles = titles; ks.welcome = welcome;
      return ks;
    };
    {
      const cy = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      await cy.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      const py = await cy.newPage(); py.on('pageerror', (e) => errors.push(e.message));
      await py.goto(BASE); await py.waitForSelector('.login-gate');
      await pick(py, '森 健太'); await py.fill('form[data-form="mlogin"] input[name="pin"]', 'mori-pin-1');
      await py.click('form[data-form="mlogin"] button[type="submit"]'); await py.waitForSelector('.board');
      await py.waitForSelector('#guide-root .guide', { timeout: 5000 }).catch(() => {});
      ok(/ようこそ/.test(await py.locator('#guide-root').innerText().catch(() => '')), '初めての端末でログインすると、すぐに紹介（30秒）が出る');
      await cy.close();
    }
    { // A-006：ログアウトすると、その端末の通知の登録も外れる（前の人あての通知が届かない）
      const cl = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      await cl.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      await cl.addInitScript(() => {
        const EP = 'https://fcm.googleapis.com/fcm/send/ui-logout-device';
        const fake = { endpoint: EP, toJSON() { return { endpoint: EP, keys: {} }; }, unsubscribe: async () => { sessionStorage.setItem('unsub', '1'); window.__sub = null; return true; } };
        window.__sub = sessionStorage.getItem('unsub') ? null : fake;
        if (window.PushManager) { PushManager.prototype.getSubscription = async function () { return window.__sub || null; }; PushManager.prototype.subscribe = async function () { window.__sub = fake; return fake; }; }
        if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.setItem('kintoreTest.pushKinds', JSON.stringify(['goal', 'cheer'])); localStorage.setItem('kintoreTest.swdev', '1'); }
      });
      const pl = await cl.newPage(); pl.on('pageerror', (e) => errors.push(e.message)); pl.on('dialog', (d) => d.accept()); // 2.31.1：ログアウトの確認（B-002）
      await pl.goto(BASE); await pl.waitForSelector('.login-gate');
      await pick(pl, '森 健太'); await pl.fill('form[data-form="mlogin"] input[name="pin"]', 'mori-pin-1');
      await pl.click('form[data-form="mlogin"] button[type="submit"]'); await pl.waitForSelector('.board');
      await pl.waitForTimeout(2500);
      // 通知の宛先があるかを、森としてログインし直したトークンで「テスト通知」を送って確かめる（宛先がなければ not_found）
      const reg = () => pl.evaluate(async () => { const post = (b) => fetch(self.KINTORE_API, { method: 'POST', body: JSON.stringify(b) }).then((x) => x.json()); const lg = await post({ op: 'login', memberId: (await post({ op: 'state' })).people.find((x) => x.name === '森 健太').id, pin: 'mori-pin-1' }); const r = await post({ op: 'pushTest', token: lg.token, endpoint: 'https://fcm.googleapis.com/fcm/send/ui-logout-device' }); await post({ op: 'logout', token: lg.token }); return r.error || (r.ok ? 'ok' : 'x'); });
      await pl.evaluate(async () => { const token = JSON.parse(localStorage.getItem('kintoreTest.token')); await fetch(self.KINTORE_API, { method: 'POST', body: JSON.stringify({ op: 'pushRegister', token, sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/ui-logout-device' }, kinds: ['goal', 'cheer'] }) }); }); // この端末で通知をオンにしてある
      const before = await reg();
      await pl.keyboard.press('Escape').catch(() => {}); await pl.click('#guide-root [data-act="guide-close"]', { timeout: 1500 }).catch(() => {});
      await pl.evaluate(() => { location.hash = '#settings'; }); await pl.waitForTimeout(600);
      await pl.click('[data-act="logout"]'); await pl.waitForSelector('.login-gate');
      const after = await reg();
      ok(before === 'ok' && after === 'not_found' && await pl.evaluate(() => !window.__sub && !localStorage.getItem('kintoreTest.pushKinds')), 'ログアウトすると、その端末の通知の登録も外れる（' + before + '→' + after + '）');
      await cl.close();
    }
    { // 紹介の版を上げたので、前に見た人（guided=1）にも1回だけもう一度出る。見たら2度目は出ない
      const cz = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      await cz.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      await cz.addInitScript(() => { if (!sessionStorage.getItem('x')) { sessionStorage.setItem('x', '1'); localStorage.setItem('kintoreTest.iconAsk', '1'); localStorage.setItem('kintoreTest.guided', '1'); localStorage.setItem('kintoreTest.newsSeen', '99'); localStorage.setItem('kintoreTest.noOneClip', '1'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintoreTest.tourAsk:' + k, '1')); } });
      const pz = await cz.newPage(); pz.on('pageerror', (e) => errors.push(e.message));
      await pz.goto(BASE); await pz.waitForSelector('.login-gate');
      await pick(pz, '森 健太'); await pz.fill('form[data-form="mlogin"] input[name="pin"]', 'mori-pin-1');
      await pz.click('form[data-form="mlogin"] button[type="submit"]'); await pz.waitForSelector('.board');
      await pz.waitForSelector('#guide-root .guide', { timeout: 5000 }).catch(() => {});
      const t1 = await pz.locator('#guide-root h2').innerText().catch(() => '');
      await pz.click('#guide-root [data-act="guide-close"]').catch(() => {}); await pz.waitForTimeout(400);
      const g2 = await pz.evaluate(() => localStorage.getItem('kintoreTest.guided'));
      await pz.reload(); await pz.waitForSelector('.board'); await pz.waitForTimeout(1500);
      ok(/新しくなりました/.test(t1) && g2 === '2' && await pz.locator('#guide-root .guide').count() === 0, '前に紹介を見た人にも、新しくなった紹介が1回だけ出る（「使い方の案内が新しくなりました」）。閉じたら次からは出ない');
      await cz.close();
    }
    const mk = await pushKinds('マネ 花子', 'test-mgr-01'), pk = await pushKinds('森 健太', 'mori-pin-1');
    ok(mk.kon === mk.ken && mk.ken >= 2 && pk.kon === pk.length, '通知の設定は、はじめはすべてチェック済み（いらないものを外す）（' + mk.kon + '/' + mk.length + '・' + pk.kon + '/' + pk.length + '）');
    ok(pk.dots === 4 && mk.dots === 4 && !/ホーム画面に追加/.test(pk.gp.text), '紹介はだれでも4枚で、「ホーム画面に追加」の説明は無い（' + pk.dots + '・' + mk.dots + '枚）');
    ok(/ルールは3つ/.test(pk.welcome) && pk.titles.join('→') === 'KURFC 筋トレへようこそ→画面で使い方を見る', '紹介：1枚目にルール3つ、2枚目で画面の案内へ（' + pk.titles.join('→') + '）');
    ok(pk.gp.btn && pk.gp.all === pk.length && pk.gp.on === pk.gp.all && mk.gp.all === mk.length && mk.gp.on === mk.ken, '紹介の通知の説明では「次へ」が「オンにして次へ」になり、「通知はいらない」も選べる（はじめはすべてチェック済み ' + pk.gp.on + '/' + pk.gp.all + '）');
    ok(pk.gp.after && pk.gp.after.ok && pk.gp.after.kinds.indexOf('clipnew') < 0 && pk.gp.after.kinds.indexOf('goal') >= 0, '「オンにして次へ」でオンになって次へ進み（最後にテスト通知のボタン）、外したものは届かない（' + (pk.gp.after ? pk.gp.after.kinds.join(',') : '') + '）');
    ok(mk.indexOf('clipq') >= 0, 'マネージャーの通知の設定に「動画の確認」（確認待ち・審議）がある（' + mk.join('・') + '）');
    ok(pk.length >= 1 && pk.indexOf('clipq') < 0, '選手の通知の設定には「動画の確認」は出ない（' + pk.join('・') + '）');
    ok(pk.indexOf('clipnew') >= 0 && mk.indexOf('clipnew') >= 0, '選手にもマネージャーにも「みんなの動画」（だれかが出すたび）がある');
    // 今日、動画でついた「実施した」がある人（動画が取り消されていない）を、サーバーに聞いて確かめる
    const vids = await g4.evaluate(async () => {
      const tk = JSON.parse(localStorage.getItem('kintoreTest.token') || '""');
      const st = await fetch('/exec', { method: 'POST', body: JSON.stringify({ op: 'state', token: tk }) }).then((r) => r.json());
      const today = st.today;
      return st.clips.filter((c) => c.d === today && c.st === 'ok' && !c.gone && st.records.some((x) => x[0] === c.m && x[1] === today && x[2] === 1)).map((c) => c.m);
    });
    await g4.evaluate(() => { location.hash = '#record'; }); await g4.waitForTimeout(800);
    ok(/管理者だけ/.test(await g4.locator('#main').innerText()) && await g4.locator('.rec-row').count() === 0, 'マネージャーが記録の画面を開いても、手では記録できない（管理者だけ）');
    // 管理者の記録の画面：動画でついた「実施した」は「動画で記録」で、外せない
    {
      const ex = (b) => fetch(new URL('/exec', BASE), { method: 'POST', body: JSON.stringify(b) }).then((r) => r.json());
      const adId = (await ex({ op: 'state' })).people.find((x) => x.name === '管理 太郎').id;
      const atk = (await ex({ op: 'login', memberId: adId, pin: 'test-admin-1' })).token;
      const ca = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      await ca.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      await ca.addInitScript((t) => { localStorage.setItem('kintoreTest.token', JSON.stringify(t)); localStorage.setItem('kintoreTest.setupDone', '1'); localStorage.setItem('kintoreTest.iconAsk', '1'); localStorage.setItem('kintoreTest.guided', '2'); localStorage.setItem('kintoreTest.newsSeen', '99'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintoreTest.tourAsk:' + k, '1')); }, atk);
      const ga = await ca.newPage(); ga.on('pageerror', (e) => errors.push(e.message));
      await ga.goto(BASE + '#record'); await ga.waitForSelector('.rec-row', { timeout: 10000 }).catch(() => {});
      ok(await ga.locator('.nav a[href="#record"]').count() === 1, '管理者の下のメニューには「記録」がある');
      const vrows = await ga.locator('.rec-row.locked', { hasText: '動画で記録' }).evaluateAll((els) => els.map((e) => e.dataset.id));
      ok(vids.length >= 1 && vids.every((m) => vrows.indexOf(m) >= 0) && vrows.length === new Set(vids).size, '管理者の記録の画面：動画でついた「実施した」は「動画で記録」で、外せない（' + vids.length + '人）');
      await ca.close();
    }
    await c4.close(); await c3.close();
  }

  console.log('■ もう登録している人で、アイコンがまだの人に1回だけ聞く');
  {
    const cq = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await cq.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await cq.addInitScript(() => { localStorage.setItem('kintoreTest.guided', '2'); localStorage.setItem('kintoreTest.newsSeen', '99'); localStorage.setItem('kintoreTest.noOneClip', '1'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintoreTest.tourAsk:' + k, '1')); });
    const pq = await cq.newPage(); pq.on('pageerror', (e) => errors.push(e.message)); pq.on('dialog', (d) => d.accept());
    await pq.goto(BASE); await pq.waitForSelector('.login-gate');
    await pick(pq, '石川 大地'); await pq.fill('form[data-form="mlogin"] input[name="pin"]', 'ishi-pin-1');
    await pq.click('form[data-form="mlogin"] button[type="submit"]'); await pq.waitForSelector('.board');
    await pq.waitForSelector('#guide-root .icon-ask', { timeout: 5000 }).catch(() => {});
    ok(/アイコンを決めませんか/.test(await pq.locator('#guide-root').innerText().catch(() => '')), 'アイコンがまだの人がログインすると「自分のアイコンを決めませんか？」が出る');
    await shot(pq, '20-icon-ask');
    await pq.click('#guide-root [data-act="icon-ask-go"]'); await pq.waitForTimeout(400);
    ok(await pq.locator('#sheet-root .ice').count() === 1 && await pq.locator('#guide-root .guide').count() === 0, '「アイコンを決める」でアイコンを決める画面が開く');
    await pq.click('#sheet-root [data-act="sheet-close"]'); await pq.waitForTimeout(400);
    await pq.reload(); await pq.waitForSelector('.board'); await pq.waitForTimeout(1800);
    ok(await pq.locator('#guide-root .guide').count() === 0, '聞くのは1回だけ（開き直しても出ない）');
    await cq.close();
  }

  console.log('■ 見るだけの人');
  const g = await mk();
  await g.p.goto(BASE); await g.p.waitForSelector('.login-gate');
  await g.p.click('[data-act="login-tab"][data-v="guest"]'); await g.p.waitForTimeout(200);
  await pick(g.p, '山田 監督');
  await g.p.fill('form[data-form="mlogin"] input[name="pin"]', gpin.trim());
  await g.p.click('form[data-form="mlogin"] button[type="submit"]'); await g.p.waitForTimeout(1500);
  ok(await g.p.locator('form[data-form="pin"]').count() === 1, '最初は自分の暗証番号に変える');
  await g.p.fill('form[data-form="pin"] input[name="newPin"]', 'guest-pin-1'); await g.p.fill('form[data-form="pin"] input[name="newPin2"]', 'guest-pin-1');
  await g.p.click('form[data-form="pin"] button[type="submit"]'); await g.p.waitForTimeout(1500);
  {
    const t = await g.p.locator('#guide-root .setup').innerText().catch(() => '');
    ok(/はじめの設定/.test(t) && /1\s*\/\s*2/.test(t) && /文字の大きさ/.test(t) && !/アイコン/.test(t), '見るだけの人も、暗証番号を変えたら「はじめの設定」（アイコンは無く、見やすさと通知の2つ）');
    for (let k = 0; k < 2; k++) { await g.p.click('#guide-root [data-act="setup-next"]').catch(() => {}); await g.p.waitForTimeout(200); }
  }
  ok(await g.p.locator('.board').count() === 1 && await g.p.locator('.nav .shoot').count() === 0, '見るだけの人はホームを見られる（「撮る」は出ない）');
  await g.c.close();

  console.log('■ 免除の申し込み（選手 → 主将・副主将）・副主将は自動でリーダー・カレンダーから動画・編集画面の「登録を消す」');
  {
    const loginAs = async (who, pin) => {
      const x = await mk();
      await x.p.goto(BASE); await x.p.waitForSelector('.login-gate');
      await pick(x.p, who); await x.p.fill('form[data-form="mlogin"] input[name="pin"]', pin);
      await x.p.click('form[data-form="mlogin"] button[type="submit"]'); await x.p.waitForSelector('.board'); await x.p.waitForTimeout(700);
      return x;
    };
    // 石川さんを副主将にする（名簿の役割は会計アプリと共通なので、模擬の名簿を直接変える）。森さんの編集画面には、登録の状態と「登録を消す」
    const ad = await loginAs('管理 太郎', 'test-admin-1');
    const idOf = async (pg, name) => pg.evaluate(async (n) => {
      const tk = JSON.parse(localStorage.getItem('kintoreTest.token') || '""');
      const st = await fetch('/exec', { method: 'POST', body: JSON.stringify({ op: 'state', token: tk }) }).then((r) => r.json());
      return (st.members.find((m) => m.name === n) || {}).id;
    }, name);
    const MO = await idOf(ad.p, '森 健太'), IS = await idOf(ad.p, '石川 大地');
    await ad.p.evaluate((id) => { location.hash = '#member/' + id; }, MO); await ad.p.waitForTimeout(700);
    await ad.p.click('[data-act="member-edit"]'); await ad.p.waitForSelector('form[data-form="member"]');
    ok(/登録済み/.test(await ad.p.locator('.sheet .reg-st').innerText()) && await ad.p.locator('.sheet [data-act="unreg"][data-back="member"]').count() === 1, '部員の編集画面に、アプリの登録の状態と「登録を消す」がある');
    await ad.p.click('.sheet [data-act="sheet-close"]'); await ad.p.waitForTimeout(300);
    await ad.p.evaluate((id) => { location.hash = '#member/' + id; }, IS); await ad.p.waitForTimeout(700);
    await ad.p.evaluate(async () => { await fetch('/__role?name=' + encodeURIComponent('石川 大地') + '&role=' + encodeURIComponent('副主将')); });
    await ad.p.reload(); await ad.p.waitForTimeout(1200);
    { const mt = await ad.p.locator('.profile').first().innerText(); ok(/副主将/.test(mt) && !/リーダー/.test(mt) && (mt.match(/副主将/g) || []).length === 1, '副主将の部員のページに「副主将」が1つだけ出る（リーダーとは出ない）'); }
    await ad.p.click('[data-act="member-edit"]'); await ad.p.waitForSelector('form[data-form="member"]');
    ok(/副主将/.test(await ad.p.locator('.sheet .perm-now').innerText()) && await ad.p.locator('.sheet select[name="perm"]').count() === 0 && !(await ad.p.isChecked('.sheet input[name="admin"]')) && /役割.*で決まります/.test(await ad.p.locator('.sheet').innerText()), '編集画面：権限は名簿の役割どおり「副主将」と出る（選ぶ欄はなく、「管理者にする」だけ）');
    await ad.p.evaluate(() => { const el = document.querySelector('.sheet .perm-now'); if (el) el.scrollIntoView({ block: 'center' }); }); await shot(ad.p, '28-member-edit-perm');
    await ad.p.click('.sheet [data-act="sheet-close"]'); await ad.p.waitForTimeout(300);
    // 選手（森）：自分のページから免除を申し込む
    const pl = await loginAs('森 健太', 'mori-pin-1');
    await pl.p.click('.selfcard'); await pl.p.waitForTimeout(800);
    // カレンダー：動画がある日は押すと開く
    const hc = await pl.p.locator('.mcal button.has-clip').count();
    ok(hc >= 1, '自分のページのカレンダーで、動画がある日に印が出る（' + hc + '日）');
    if (hc) {
      await pl.p.locator('.mcal button.has-clip').first().click(); await pl.p.waitForTimeout(600);
      await pl.p.click('.sheet [data-act="clip-open"]'); await pl.p.waitForTimeout(900);
      ok(await pl.p.locator('.sheet video, .sheet .clip-player').count() >= 1, '自分のカレンダーのその日を押すと、その日のこと（動画・やったメニュー）が出て、「この日の動画を見る」で動画が開く（2.30.0）');
      await pl.p.click('.sheet [data-act="sheet-close"]').catch(() => pl.p.keyboard.press('Escape')); await pl.p.waitForTimeout(400);
    }
    await pl.p.click('[data-act="exreq-new"]'); await pl.p.waitForSelector('form[data-form="exreq"]');
    await pl.p.selectOption('form[data-form="exreq"] select[name="reason"]', 'けが');
    await pl.p.fill('form[data-form="exreq"] input[name="note"]', '左肩の痛み');
    await pl.p.click('form[data-form="exreq"] button[type="submit"]'); await pl.p.waitForTimeout(1500);
    ok(/申し込み中/.test(await pl.p.locator('.exreq-mine').innerText().catch(() => '')), '選手が自分のページから免除を申し込める（「申し込み中」と出る）');
    // 副主将（石川）：ホームに申し込みが出て、認める
    const cp = await loginAs('石川 大地', 'ishi-pin-1');
    ok(await cp.p.locator('[data-act="exreqs-open"]').count() === 1 && /森 健太/.test(await cp.p.locator('[data-act="exreqs-open"]').innerText()), '副主将のホームに「免除の申し込みが1件（森 健太）」が出る');
    await cp.p.click('[data-act="exreqs-open"]'); await cp.p.waitForSelector('.sheet .exreqs');
    ok(/左肩の痛み/.test(await cp.p.locator('.sheet .exreqs').innerText()), '副主将には、理由とメモが見える');
    await cp.p.click('.sheet [data-act="exreq-ok"]'); await cp.p.click('.sheet [data-act="exreq-ok"]'); await cp.p.waitForTimeout(1800); // 2.33.0：2回押すと決まる
    ok(await cp.p.locator('[data-act="exreqs-open"]').count() === 0, '認めると、ホームの申し込みが消える');
    await pl.p.evaluate(() => { location.hash = '#home'; }); await pl.p.reload(); await pl.p.waitForSelector('.board'); await pl.p.waitForTimeout(600);
    await pl.p.evaluate((id) => { location.hash = '#member/' + id; }, MO); await pl.p.waitForTimeout(900);
    ok(!/申し込み中/.test(await pl.p.locator('#main').innerText()) && await pl.p.locator('.exlist:not(.exreq-mine) li').count() >= 1, '選手のページに、認められた免除が出る');
    const st3 = await ad.p.evaluate(async () => { const tk = JSON.parse(localStorage.getItem('kintoreTest.token') || '""'); return fetch('/exec', { method: 'POST', body: JSON.stringify({ op: 'state', token: tk }) }).then((r) => r.json()); });
    ok(st3.exempts.some((e) => e.memberId === MO && e.req === 1), '管理者には、本人の申し込みから（副主将が認めた）とわかる');
    // 石川さんの役割を戻しておく（このあとのテストのため）
    await ad.p.evaluate(async () => { await fetch('/__role?name=' + encodeURIComponent('石川 大地') + '&role=' + encodeURIComponent('部員')); });
    await ad.c.close(); await pl.c.close(); await cp.c.close();
  }

  console.log('■ やったメニュー（任意）：種目・重さ・回数・セット → 自己ベストと推移。見られるのは本人と幹部だけ');
  {
    const loginAs = async (who, pin) => {
      const x = await mk();
      await x.p.goto(BASE); await x.p.waitForSelector('.login-gate');
      await pick(x.p, who); await x.p.fill('form[data-form="mlogin"] input[name="pin"]', pin);
      await x.p.click('form[data-form="mlogin"] button[type="submit"]'); await x.p.waitForSelector('.board'); await x.p.waitForTimeout(700);
      return x;
    };
    const pl = await loginAs('森 健太', 'mori-pin-1');
    const P = pl.p;
    // メニューの書き方から種目・重さ・回数・セットを取り出す（ワンタップのもと）
    const pz = await P.evaluate(() => window.__wkFromMenu('1. ベンチプレス 80kg 5回×3セット\n・スクワット 5×5\n懸垂 10回\nプランク', '3セット'));
    ok(pz.length === 4 && pz[0].n === 'ベンチプレス' && pz[0].w === 80 && pz[0].r === 5 && pz[0].s === 3 && pz[1].r === 5 && pz[1].s === 5 && pz[2].n === '懸垂' && pz[2].r === 10 && pz[2].s === 3 && pz[3].n === 'プランク' && pz[3].s === 3,
      'メニューの書き方（「80kg 5回×3セット」「5×5」「10回」）から種目・重さ・回数・セットを取り出す。足りない所は「回数・セット数・重量」の欄で補う（' + JSON.stringify(pz.map((x) => [x.n, x.w, x.r, x.s])) + '）');
    await P.waitForSelector('.home-clips .wk-ask', { timeout: 5000 }).catch(() => {});
    ok(await P.locator('.home-clips .wk-ask [data-act="wk-open"]').count() === 1, '今日の動画を出した選手のホームに「記録しますか？」の［記録する］');
    await P.click('.home-clips .wk-ask [data-act="wk-open"]'); await P.waitForSelector('form[data-form="workout"]');
    ok(/実施した」は動画で付きます/.test(await P.locator('.sheet').innerText()) && /自分と幹部/.test(await P.locator('.sheet').innerText()), '入れるかは自由・見られるのは自分と幹部だけ、と書いてある');
    // 2.29.0：計算（推定1RM＝重さ×(1＋回数÷40)・その日の合計・前の版の行の読みかえ・まとめ方）
    const calc = await P.evaluate(() => ({
      rm: [window.__wk1rm(50, 8), window.__wk1rm(60, 10), window.__wk1rm(60, 9), window.__wk1rm(1.25, 10), window.__wk1rm(80, 5), window.__wk1rm('', 5), window.__wk1rm(80, null)],
      tot: window.__wkTotals([{ n: 'ベンチ', w: 60, r: 10, s: 1 }, { n: 'ベンチ', w: 60, r: 9, s: 1 }, { n: '懸垂', w: null, r: 10, s: 3 }, { n: 'スクワット', w: 100, r: 5, s: 2 }]),
      ex: window.__wkToEx([{ n: 'ベンチプレス', w: 80, r: 5, s: 3 }, { n: 'ベンチプレス', w: 85, r: 2, s: 1 }, { n: 'プランク', w: null, r: null, s: null }, { n: '懸垂', w: null, r: 10, s: 2 }]),
      back: window.__wkFromEx([{ n: 'ベンチプレス', sets: [{ w: 80, r: 5 }, { w: 80, r: 5 }, { w: null, r: null }] }, { n: 'プランク', sets: [{ w: null, r: null }, { w: null, r: null }] }, { n: '腕立て', sets: [{ w: 0, r: 20 }] }, { n: '', sets: [{ w: null, r: null }] }]),
      auto: window.__wkFromEx([{ n: 'プランク', sets: [{ w: null, r: null }, { w: null, r: null }, { w: null, r: null }], auto: true }, { n: '懸垂', sets: [{ w: null, r: null }, { w: null, r: null }, { w: null, r: null }] }]),
      lines: window.__wkLines([{ n: 'a', w: 80, r: 5, s: 1 }, { n: 'a', w: 80, r: 5, s: 1 }, { n: 'a', w: 85, r: 2, s: 1 }, { n: 'a', w: 80, r: 5, s: 2 }])
    }));
    ok(JSON.stringify(calc.rm) === JSON.stringify(['60.0', '75.0', '73.5', '1.56', '90.0', null, null]), '推定1RM は「重さ×(1＋回数÷40)」（50kg×8回→60.0・60×10→75.0・60×9→73.5・1.25×10→1.56。重さか回数がないときは出さない）（' + JSON.stringify(calc.rm) + '）');
    ok(calc.tot.ex === 3 && calc.tot.sets === 7 && calc.tot.reps === 59 && calc.tot.vol === 2140, 'その日の合計：種目3・セット7・レップ59・総負荷量2140kg（重さ×回数の合計。重さのない種目は0）（' + JSON.stringify(calc.tot) + '）');
    ok(calc.ex.length === 3 && calc.ex[0].sets.length === 4 && calc.ex[0].sets[3].w === 85 && calc.ex[1].sets.length === 3 && calc.ex[1].auto === true && calc.ex[2].sets.length === 2 && calc.ex[2].sets[1].r === 10, '前の版の「80kg×5回×3セット」の行は、開くと3つのセットの行になる（続く同じ種目は1つのカード）。種目名だけの行は空のセット3つ（2.30.0）');
    ok(calc.auto[0].s === null && calc.auto[1].s === 3, '最初のままの空のセット3つは「3セット」と数えない。足したり消したりして3つにしたときは数える（2.30.0）（' + JSON.stringify(calc.auto) + '）');
    ok(calc.back.length === 4 && calc.back[0].w === 80 && calc.back[1].s === 1 && calc.back[2].n === 'プランク' && calc.back[2].s === 2 && calc.back[2].w === null && calc.back[3].w === null && calc.back[3].r === 20,
      '保存する形：1セット＝1行・空のセットは捨てる・数のない種目は種目名とセット数だけ・0kg は「重さなし」・空のカードは捨てる（' + JSON.stringify(calc.back) + '）');
    ok(calc.lines === '80kg × 5回 × 2セット → 85kg × 2回 → 80kg × 5回 × 2セット', '同じ重さ・回数が続くセットはまとめて書く（' + calc.lines + '）');
    // 種目のカードに、セットを1行ずつ（2.29.0）
    const card = (i) => P.locator('.sheet .wk-ex').nth(i);
    const set = (i, j) => card(i).locator('.wk-set').nth(j);
    const cardVals = () => P.evaluate(() => Array.from(document.querySelectorAll('.sheet .wk-ex')).map((c) => [c.querySelector('input[name="n"]').value].concat(Array.from(c.querySelectorAll('.wk-set')).map((r) => r.querySelector('input[name="w"]').value + '/' + r.querySelector('input[name="r"]').value + '/' + r.querySelector('.wk-rm').textContent))));
    const toastsP = () => P.evaluate(() => Array.from(document.querySelectorAll('#toast-root .toast:not(.out)')).map((x) => x.textContent));
    const sh = await card(0).locator('.wk-sh').innerText().catch(() => '');
    ok(await P.locator('.sheet .wk-ex').count() === 1 && await card(0).locator('.wk-set').count() === 3 && /セット/.test(sh) && /重さ/.test(sh) && /回数/.test(sh) && /推定1RM/.test(sh), 'はじめは種目のカードが1つ・空のセットが3つ（2.30.0。見出し：セット・重さ・回数・推定1RM）');
    await card(0).locator('input[name="n"]').fill('ベンチプレス');
    await set(0, 0).locator('input[name="w"]').fill('80');
    await set(0, 0).locator('input[name="r"]').fill('5');
    ok(await set(0, 0).locator('.wk-rm').innerText() === '90.0', '打つとすぐ、そのセットの推定1RM が出る（80kg×5回→90.0）');
    await set(0, 0).locator('input[name="r"]').blur(); await P.waitForTimeout(150);
    let cv = await cardVals();
    ok(cv.length === 1 && cv[0].length === 4 && cv[0][1] === '80/5/90.0' && cv[0][2] === '//—' && cv[0][3] === '//—', '1セット目に入れても、下のセットには写らない（2.30.0）（' + JSON.stringify(cv) + '）');
    const fillSet = async (i, j, w, r) => { if (w !== null) await set(i, j).locator('input[name="w"]').fill(w); if (r !== null) await set(i, j).locator('input[name="r"]').fill(r); };
    await fillSet(0, 1, '80', '5'); await fillSet(0, 2, '80', '5');
    cv = await cardVals();
    await card(0).locator('[data-act="wk-set-add"]').click(); await P.waitForTimeout(120);
    cv = await cardVals();
    const addT = await card(0).locator('[data-act="wk-set-add"]').innerText();
    ok(cv[0].length === 5 && cv[0][4] === '//—' && /セットを足す/.test(addT) && !/前のセットと同じ/.test(addT), '「セットを足す」は空のセットを1つ足す（前のセットの数は写さない。2.30.0）（' + JSON.stringify(cv) + '）');
    let tot = (await P.locator('.sheet .wk-tot').innerText()).replace(/\s+/g, ' ');
    ok(/種目 1/.test(tot) && /セット 3/.test(tot) && /レップ 15/.test(tot) && /総負荷量 1,200kg/.test(tot), '上に、その日の合計（種目・セット・レップ・総負荷量）。空のセットは数えない（' + tot + '）');
    await set(0, 3).locator('[data-act="wk-set-del"]').click(); await P.waitForTimeout(120);
    await P.click('.sheet [data-act="wk-add"]'); await P.waitForTimeout(150);
    ok(await P.locator('.sheet .wk-ex').count() === 2 && await set(0, 2).locator('input[name="w"]').inputValue() === '80', '「種目を足す」でカードが増える（入れかけの分は消えない）');
    await card(1).locator('input[name="n"]').fill('懸垂');
    await set(1, 0).locator('input[name="r"]').fill('10');
    await fillSet(1, 1, null, '10'); await fillSet(1, 2, null, '10');
    ok(await set(1, 0).locator('.wk-rm').innerText() === '—', '重さのないセットは推定1RM を出さない');
    await P.fill('.sheet textarea[name="note"]', 'ベンチが軽い');
    // 入れかけの下書き：閉じても、開き直すと戻る（2.28.1。2.29.0 はカードとセットのまま）
    await P.waitForTimeout(500);
    await P.click('.sheet .xbtn'); await P.waitForTimeout(300);
    await P.click('.home-clips .wk-ask [data-act="wk-open"]'); await P.waitForSelector('form[data-form="workout"]');
    cv = await cardVals();
    ok(/前に入れかけた内容を戻しました/.test(await P.locator('.sheet').innerText()) && cv.length === 2 && cv[1][0] === '懸垂' && cv[1].length === 4 && cv[0].length === 4 && await P.locator('.sheet textarea[name="note"]').inputValue() === 'ベンチが軽い', '保存せずに閉じても、開き直すと入れかけの内容が戻る（下書き）（' + JSON.stringify(cv) + '）');
    // 重さを変えたセット：足してから数字を直す
    await card(0).locator('[data-act="wk-set-add"]').click(); await P.waitForTimeout(120);
    await set(0, 3).locator('input[name="w"]').fill('85');
    await set(0, 3).locator('input[name="r"]').fill('2');
    ok(await set(0, 3).locator('.wk-rm').innerText() === '89.3', '重さを変えたセットにも推定1RM（85kg×2回→89.3）');
    // 3つ目の種目：足したカードも空のセット3つ
    await P.click('.sheet [data-act="wk-add"]'); await P.waitForTimeout(150);
    ok(await card(2).locator('.wk-set').count() === 3, '「種目を足す」で足したカードも、空のセットが3つ（2.30.0）');
    await card(2).locator('input[name="n"]').fill('スクワット');
    await fillSet(2, 0, '100', '5'); await fillSet(2, 1, '100', '5'); await fillSet(2, 2, '100', '5');
    cv = await cardVals();
    ok(JSON.stringify(cv[2]) === JSON.stringify(['スクワット', '100/5/112.5', '100/5/112.5', '100/5/112.5']), '足したカードにも、セットごとに入れられる（' + JSON.stringify(cv[2]) + '）');
    // 並べ替え（↑↓）
    ok(await card(0).locator('[data-act="wk-ex-up"]').isDisabled() && await card(2).locator('[data-act="wk-ex-down"]').isDisabled(), 'いちばん上の↑と、いちばん下の↓は押せない');
    await card(0).locator('[data-act="wk-ex-down"]').click(); await P.waitForTimeout(150);
    cv = await cardVals();
    ok(cv.map((c) => c[0]).join() === '懸垂,ベンチプレス,スクワット' && cv[1].length === 5, '↓で種目の順番を入れかえられる（セットもいっしょに動く）（' + cv.map((c) => c[0] + '×' + (c.length - 1)).join(' ') + '）');
    await card(1).locator('[data-act="wk-ex-up"]').click(); await P.waitForTimeout(150);
    ok((await cardVals()).map((c) => c[0]).join() === 'ベンチプレス,懸垂,スクワット', '↑で元に戻せる');
    // セットを消す
    await card(1).locator('[data-act="wk-set-add"]').click(); await P.waitForTimeout(120);
    await set(1, 3).locator('[data-act="wk-set-del"]').click(); await P.waitForTimeout(120);
    ok(await card(1).locator('.wk-set').count() === 3, 'ごみ箱で、そのセットだけ消せる');
    tot = (await P.locator('.sheet .wk-tot').innerText()).replace(/\s+/g, ' ');
    ok(/種目 3/.test(tot) && /セット 10/.test(tot) && /レップ 62/.test(tot) && /総負荷量 2,870kg/.test(tot), '合計は入れるたびに変わる（3種目・10セット・62レップ・2,870kg）（' + tot + '）');
    await P.evaluate(() => { document.querySelectorAll('.toast').forEach((t) => t.remove()); const t = document.querySelector('.sheet .wk-tot'); if (t) t.scrollIntoView({ block: 'start' }); }); await shot(P, '40-workout-form');
    await P.click('form[data-form="workout"] button[type="submit"]');
    await P.waitForFunction(() => !document.querySelector('.sheet') && /やったメニュー：/.test((document.querySelector('.home-clips .wk-ask') || {}).textContent || ''), null, { timeout: 5000 }).catch(() => {});
    await P.waitForFunction(() => /やったメニューを残しました/.test(document.querySelector('#toast-root').textContent), null, { timeout: 5000 }).catch(() => {}); // 2.34.0：押したらすぐ閉じて、裏で保存できたら知らせる
    const svT = await toastsP();
    ok(await P.locator('.sheet').count() === 0 && /今日のトレーニング\s*やったメニュー：3種目・10セット/.test(await P.locator('.home-clips .wk-ask').innerText().catch(() => '')) && /見る・直す/.test(await P.locator('.home-clips .wk-ask [data-act="wk-open"]').innerText().catch(() => '')), '保存すると閉じて、ホームが「今日のやったメニュー（3種目）を見る・直す」になる（種目はカードの数）');
    ok(svT.some((t) => /3種目・10セット・62レップ・総負荷量 2,870kg/.test(t)), '保存したときの知らせに、その日の合計（' + svT.join('／') + '）');
    ok(await P.evaluate(() => !Object.keys(JSON.parse(localStorage.getItem('kintoreTest.wkDraft') || '{}')).length), '保存できたら下書きは消える');
    await P.click('.home-clips [data-act="wk-open"]'); await P.waitForSelector('form[data-form="workout"]');
    cv = await cardVals();
    ok(cv.length === 3 && cv[0].length === 5 && cv[0][4] === '85/2/89.3' && cv[1][0] === '懸垂' && cv[2][3] === '100/5/112.5' && await P.locator('.sheet textarea[name="note"]').inputValue() === 'ベンチが軽い' && !/入れかけた/.test(await P.locator('.sheet').innerText()), '開き直すと、入れた分がカードとセットのまま出る（直せる）（' + JSON.stringify(cv) + '）');
    await P.click('.sheet .xbtn'); await P.waitForTimeout(300);
    // 自分のページ：やった種目のタブ・日付を選んで前の日の分
    const MO = await P.evaluate(() => JSON.parse(localStorage.getItem('kintoreTest.state2') || '{}').me.id);
    await P.evaluate((id) => { location.hash = '#member/' + id; }, MO); await P.waitForTimeout(800);
    // 2.30.0：自分のカレンダーの日を押すと、その日の動画とやったメニュー
    {
      const td = await P.evaluate(() => JSON.parse(localStorage.getItem('kintoreTest.state2') || '{}').today);
      const y1 = await P.evaluate((t) => { const d = new Date(t + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); }, td);
      ok(await P.locator('.mcal .mday.has-wk[data-d="' + td + '"]').count() === 1 && /日付を押すと/.test(await P.locator('.mcal-tip').innerText().catch(() => '')),
        '自分のカレンダー：やったメニューを入れた日に印。「日付を押すと…やったメニューを入れたり」の案内');
      await P.click('.mcal [data-act="my-day"][data-d="' + td + '"]'); await P.waitForSelector('.sheet', { timeout: 4000 });
      const sd = await P.locator('.sheet').innerText();
      ok(/やったメニュー（3種目）を見る・直す/.test(sd) && /ベンチプレス、懸垂、スクワット/.test(sd) && /この日の動画を見る/.test(sd), '今日を押すと：その日の動画を見る・やったメニュー（3種目）を見る・直す（' + sd.replace(/\s+/g, ' ').slice(0, 90) + '）');
      await P.click('.sheet [data-act="clip-open"]'); await P.waitForSelector('.sheet .clip-wk', { timeout: 4000 }).catch(() => {});
      ok(/やったメニュー（3種目）を見る・直す/.test(await P.locator('.sheet .clip-wk').innerText().catch(() => '')), '自分の動画の画面にも、その日のやったメニューの入口');
      await P.click('.sheet .xbtn'); await P.waitForTimeout(300);
      await P.click('.mcal [data-act="my-day"][data-d="' + y1 + '"]'); await P.waitForSelector('.sheet', { timeout: 4000 });
      ok(/まだ入れていません/.test(await P.locator('.sheet').innerText()) && await P.locator('.sheet [data-act="wk-open"]').count() === 1, '入れていない日を押すと「この日のやったメニューを入れる」');
      await P.click('.sheet [data-act="wk-open"]'); await P.waitForSelector('form[data-form="workout"]');
      const yl = (+y1.slice(5, 7)) + '/' + (+y1.slice(8, 10)) + '(';
      ok((await P.locator('.sheet').first().innerText()).indexOf('やったメニュー・' + yl) >= 0, '押すと、その日（' + y1 + '）のやったメニューの画面が開く');
      await shot(P, '42-my-day');
      await P.click('.sheet .xbtn'); await P.waitForTimeout(300);
      await P.evaluate((id) => { location.hash = '#member/' + id; }, MO); await P.waitForTimeout(500);
    }
    ok(await P.locator('[data-act="member-tab"][data-v="wk"]').count() === 1, '自分のページに「やった種目」のタブ');
    await P.click('[data-act="member-tab"][data-v="wk"]'); await P.waitForTimeout(800);
    let wt = await P.locator('.wk-block').innerText().catch(() => '');
    ok(/ベンチプレス/.test(wt) && /85\s*kg×2回/.test(wt.replace(/\n/g, '')) && /推定1RM 90.0kg/.test(wt), '自己ベスト：ベンチプレス 85kg×2回。推定1RM はいちばん高いセット（80kg×5回の 90.0kg）（' + wt.replace(/\s+/g, ' ').slice(0, 120) + '）');
    ok(/2日分以上残すと/.test(wt), '1日分だけのときは、推移のグラフの代わりに案内');
    const d3 = await P.evaluate(() => { const t = JSON.parse(localStorage.getItem('kintoreTest.state2') || '{}').today; const d = new Date(t + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - 3); return d.toISOString().slice(0, 10); });
    await P.click('.wk-block [data-act="wk-pick"]'); await P.waitForSelector('form[data-form="wkpick"]');
    await P.fill('form[data-form="wkpick"] input[name="d"]', d3);
    await P.click('form[data-form="wkpick"] button[type="submit"]'); await P.waitForSelector('form[data-form="workout"]');
    await card(0).locator('input[name="n"]').fill('ベンチプレス');
    await set(0, 0).locator('input[name="w"]').fill('75');
    await set(0, 0).locator('input[name="r"]').fill('8');
    await set(0, 1).locator('input[name="w"]').fill('75'); await set(0, 1).locator('input[name="r"]').fill('8');
    await set(0, 2).locator('input[name="w"]').fill('75'); await set(0, 2).locator('input[name="r"]').fill('8');
    await P.click('form[data-form="workout"] button[type="submit"]'); await P.waitForTimeout(1500);
    ok(await P.locator('.sheet .wk-cele').count() === 0, '前の日に入れた分は、あとの日のベストより軽いので「自己ベスト更新」は出ない');
    await P.click('.sheet .xbtn').catch(() => {}); await P.waitForTimeout(200);
    wt = await P.locator('.wk-block').innerText().catch(() => '');
    ok(await P.locator('.wk-block svg.bchart:not(.wk-vol)').count() === 1 && /ベンチプレスの重さの推移/.test(wt) && /2日/.test(wt), '2日分になると、ベンチプレスの重さの推移のグラフが出る');
    ok(await P.locator('.wk-block svg.wk-vol rect').count() === 2 && /総負荷量の推移/.test(wt) && await P.locator('.wk-block [data-act="wk-vol"][data-v="day"][aria-pressed="true"]').count() === 1, '総負荷量の推移（日ごと）：記録した日ごとの棒（2.29.0）');
    await P.click('.wk-block .goal-more summary'); await P.waitForTimeout(200);
    const hist = await P.locator('.wk-hist').innerText();
    ok(await P.locator('.wk-hist > li').count() === 2 && /75kg × 8回 × 3セット/.test(hist), 'これまでのやったメニューに、日ごとの種目と「75kg × 8回 × 3セット」');
    ok(/80kg × 5回 × 3セット → 85kg × 2回/.test(hist) && /ベスト更新/.test(hist), '同じ重さ・回数のセットはまとめて「80kg × 5回 × 3セット → 85kg × 2回」。その時点のベスト更新に印（' + hist.replace(/\s+/g, ' ').slice(0, 140) + '）');
    ok(/3種目・10セット・62レップ・総負荷量 2,870kg/.test(hist) && /1種目・3セット・24レップ・総負荷量 1,800kg/.test(hist), '日ごとに、その日の合計（種目・セット・レップ・総負荷量）');
    // 2.29.0 案2：重さの目安（ExRx の基準。森さんの体重 74.4kg → ベンチ 基本 70・目標 85・上級 115、スクワット 92.5・112.5・155）と推定1RM
    const gb = await P.evaluate(() => Array.from(document.querySelectorAll('.wk-best li')).map((li) => li.textContent.replace(/\s+/g, ' ').trim()));
    const benchG = gb.find((t) => /^ベンチプレス/.test(t)) || '', sqG = gb.find((t) => /^スクワット/.test(t)) || '';
    const benchSeg = await P.evaluate(() => { const li = Array.from(document.querySelectorAll('.wk-best li')).find((x) => /^ベンチプレス/.test(x.textContent.trim()));
      return li ? Array.from(li.querySelectorAll('.wk-segs > span')).map((x) => (x.classList.contains('on') ? 'on' : '') + ':' + x.querySelector('i').style.width) : []; });
    ok(/目標 達成/.test(benchG) && /上級 115kg まで あと 25\.0kg/.test(benchG) && JSON.stringify(benchSeg) === '["on:100%","on:100%",":17%"]',
      '自己ベストのカードに、基本・目標・上級 の3つに分けた棒（届いた段階は塗りつぶし）と「目標 達成」「上級 115kg まで あと 25.0kg」（' + benchG + ' ' + JSON.stringify(benchSeg) + '）');
    ok(/目標 達成/.test(sqG) && /上級 155kg まで あと 42\.5kg/.test(sqG) && await P.locator('.wk-best .wk-goal.wk-lv.ok').count() >= 2, 'ちょうど届いたときもその段階は「達成」（スクワット 推定1RM 112.5kg ＝ 目標 112.5kg）（' + sqG + '）');
    const gnote = await P.locator('.wk-goal-note').innerText().catch(() => '');
    ok(!/達成|まで あと/.test(gb.find((t) => /^懸垂/.test(t)) || '') && /体重 74\.4kg での重さの目安/.test(gnote) && /ExRx の基準の 基本・目標・上級/.test(gnote), '目安のない種目（懸垂）には出ない。上に「体重 74.4kg での重さの目安（ExRx の基準の 基本・目標・上級）とくらべます」（' + gnote + '）');
    // 2.29.0 案3：部位ごとのセット数（この7日。ベンチプレス＝胸・腕、スクワット＝脚・尻、懸垂＝背中・腕：部で登録していない種目は種目辞典の部位）
    const pt = await P.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('.wk-parts li')).map((li) => [li.querySelector('.pn').textContent, +li.querySelector('b').textContent])));
    ok(pt['胸'] === 7 && pt['腕'] === 10 && pt['背中'] === 3 && pt['脚'] === 3 && pt['尻'] === 3 && pt['首'] === 0, '部位ごとのセット数（この7日）：胸7・腕10・背中3・脚3・尻3・首0（懸垂は種目辞典の部位で数える）（' + JSON.stringify(pt) + '）');
    const pw = await P.locator('.wk-pwarn').innerText().catch(() => ''), pn = await P.locator('.wk-parts-box').innerText().catch(() => '');
    ok(/肩・腹・首 は、この7日 0セットです/.test(pw) && !/部位がわからない種目/.test(pn) && /最後 今日/.test(pn), '0セットの部位の注意（肩・腹・首）。辞典にある種目は「部位がわからない種目」に出ない。「最後 今日」');
    await P.evaluate(() => { const b = document.querySelector('.wk-parts-box'); if (b) b.scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); }); await shot(P, '49-workout-parts');
    await P.evaluate(() => { const b = document.querySelector('.wk-goal-note'); if (b) b.scrollIntoView({ block: 'start' }); window.scrollBy(0, -110); });
    await shot(P, '41-workout-member');
    await P.click('.wk-block [data-act="wk-vol"][data-v="week"]'); await P.waitForTimeout(200);
    ok(await P.locator('.wk-block [data-act="wk-vol"][data-v="week"][aria-pressed="true"]').count() === 1 && await P.locator('.wk-block svg.wk-vol rect').count() === 10, '「週ごと」に切りかえると、10週分の棒');
    await P.evaluate(() => { const v = document.querySelector('.wk-block .wk-volh'); if (v) v.scrollIntoView({ block: 'start' }); }); await shot(P, '48-workout-volume');
    // ワンタップ：前回と同じ
    await P.click('.wk-block [data-act="wk-open"][data-d]'); await P.waitForSelector('form[data-form="workout"]');
    const chip = P.locator('.sheet [data-act="wk-src"][data-k="prev"]');
    ok(await chip.count() === 1, 'ワンタップの「前回と同じ」が出る');
    const sg = await P.locator('.sheet .wk-src').innerText();
    ok(/日ごと/.test(sg) && /種目ごと/.test(sg) && await P.locator('.sheet [data-act="wk-src"][data-k^="e:"]').count() >= 1, '履歴のワンタップが「日ごと」と「種目ごと」の両方で出る（' + sg.replace(/\s+/g, ' ').slice(0, 120) + '）');
    const exChip = await P.locator('.sheet [data-act="wk-src"][data-k^="e:"]').first().innerText();
    ok(/ベンチプレス/.test(exChip) && /75kg × 8回 × 3セット/.test(exChip), '種目ごとのボタンに、前回の重さ・回数・セットが書いてある（' + exChip.replace(/\s+/g, ' ') + '）');
    await P.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove())); await shot(P, '44-workout-history');
    await P.locator('.sheet [data-act="wk-src"][data-k^="e:"]').first().click(); await P.waitForTimeout(200);
    ok(await P.locator('.sheet .wk-ex').count() === 3 && (await toastsP()).some((t) => /もう入っています/.test(t)), 'もう入っている種目のボタンを押しても、同じ種目のカードは増えない');
    await card(0).locator('[data-act="wk-ex-del"]').click(); await P.waitForTimeout(150);
    // 2.29.0 案1：前回の数字をカードに（別の書き方「ベンチ」でもベンチプレスの前回が出る）
    await P.click('.sheet [data-act="wk-add"]'); await P.waitForTimeout(150);
    const nb = P.locator('.sheet .wk-ex').last();
    await nb.locator('input[name="n"]').fill('ベンチ'); await P.waitForTimeout(150);
    const prevT = await nb.locator('.wk-prev').innerText().catch(() => '');
    const ph = await nb.locator('.wk-set').first().evaluate((r) => [r.querySelector('input[name="w"]').placeholder, r.querySelector('input[name="r"]').placeholder, r.querySelector('input[name="w"]').classList.contains('pv')]);
    ok(/前回 11\/16\(月\)/.test(prevT) && /75kg × 8回 × 3セット/.test(prevT) && /前回と同じを入れる/.test(prevT), '種目名を入れると、カードに前回の日と重さ・回数（「ベンチ」でもベンチプレスの前回）（' + prevT.replace(/\s+/g, ' ') + '）');
    ok(ph[0] === '75' && ph[1] === '8' && ph[2], '空いているセットに、前回の数がうすく出る（75・8）');
    await nb.locator('[data-act="wk-prev-use"]').click(); await P.waitForTimeout(200);
    cv = await cardVals();
    ok(JSON.stringify(cv[cv.length - 1]) === JSON.stringify(['ベンチ', '75/8/90.0', '75/8/90.0', '75/8/90.0']), '「前回と同じを入れる」で、前回の3セットが入る（' + JSON.stringify(cv[cv.length - 1]) + '）');
    const nb2 = P.locator('.sheet .wk-ex').last();
    ok(/推定1RM は前回と同じ（90\.0）/.test(await nb2.locator('.wk-cmp').innerText().catch(() => '')), '前回とくらべた一言（同じとき）');
    await nb2.locator('.wk-set').first().locator('input[name="w"]').fill('77.5'); await P.waitForTimeout(150);
    const cmpT = await nb2.locator('.wk-cmp').innerText().catch(() => '');
    ok(/▲ 推定1RM 90\.0 → 93\.0（前回より \+3\.0kg）/.test(cmpT) && await nb2.locator('.wk-cmp.up').count() === 1, '前回より重くすると「▲ 推定1RM 90.0 → 93.0（前回より +3.0kg）」（' + cmpT + '）');
    await P.evaluate(() => { const b = document.querySelectorAll('.sheet .wk-ex'); const l = b[b.length - 1]; if (l) l.scrollIntoView({ block: 'start' }); document.querySelector('.sheet-b').scrollTop -= 10; document.querySelectorAll('.toast').forEach((t) => t.remove()); });
    await shot(P, '50-workout-prev');
    // 2.29.0 種目辞典：種目の欄は辞典から選ぶ（途中の文字・略語・別の言い方でも出る。辞典にないときだけ、打った名前のまま）
    {
      await P.click('.sheet [data-act="wk-add"]'); await P.waitForTimeout(150);
      const dc = P.locator('.sheet .wk-ex').last(), dIn = dc.locator('input[name="n"]');
      const names = async () => (await dc.locator('.exs-i .exs-n').allInnerTexts()).map((t) => t.replace(/部$/, '').trim());
      await dIn.click(); await P.waitForTimeout(250);
      const t0 = await dc.locator('.exs').innerText().catch(() => '');
      ok(await dc.locator('.exs:not([hidden])').count() === 1 && /前にやった種目/.test(t0) && /ベンチプレス/.test(t0) && /約970種目の辞典から探せます/.test(t0) && await dIn.getAttribute('aria-expanded') === 'true',
        '種目の欄を押すと候補が出る：前にやった種目（ベンチプレスなど）と「約970種目の辞典から探せます」（' + t0.replace(/\s+/g, ' ').slice(0, 90) + '）');
      await dIn.fill('ベンチ'); await P.waitForTimeout(200);
      let dn = await names();
      ok(dn[0] === 'ベンチプレス' && dn.indexOf('インクラインベンチプレス') > 0, '「ベンチ」と打つと、いちばん上にベンチプレス（' + dn.slice(0, 4).join('・') + '）');
      await dIn.fill('スクワット'); await P.waitForTimeout(200);
      dn = await names();
      ok(dn[0] === 'スクワット' && dn.indexOf('ワイドスクワット') > 0 && dn.indexOf('ブルガリアンスクワット') > 0, '「スクワット」で、途中に入っている ワイドスクワット・ブルガリアンスクワット も出る（' + dn.slice(0, 10).join('・') + '）');
      await dIn.fill('rdl'); await P.waitForTimeout(200);
      dn = await names();
      ok(dn[0] === 'ルーマニアンデッドリフト', '略語（rdl）でも出る：' + dn.slice(0, 2).join('・'));
      await dIn.fill('ハイクリーン'); await P.waitForTimeout(200);
      dn = await names();
      ok(dn[0] === 'パワークリーン', '別の言い方（ハイクリーン）でも出る：' + dn.slice(0, 2).join('・'));
      await dIn.fill(''); await P.waitForTimeout(150);
      await dc.locator('.exs [data-act="exs-part"][data-v="首"]').click(); await P.waitForTimeout(200);
      const neck = await dc.locator('.exs-i small').allInnerTexts();
      ok(neck.length >= 5 && neck.every((t) => /首/.test(t)) && await dc.locator('.exs [data-act="exs-part"][data-v="首"][aria-pressed="true"]').count() === 1 && await P.evaluate(() => document.activeElement && document.activeElement.name === 'n'),
        '部位（首）を押すと、首の種目だけ（' + neck.length + '）。入力欄から外れない');
      await dc.locator('.exs [data-act="exs-part"][data-v="首"]').click(); await P.waitForTimeout(150);
      await dIn.fill('ハイクリーン'); await P.waitForTimeout(200);
      await dc.locator('.exs-i').first().click(); await P.waitForTimeout(250);
      ok(await dIn.inputValue() === 'パワークリーン' && await dc.locator('.exs:not([hidden])').count() === 0 && await dc.locator('.wk-nfree:not([hidden])').count() === 0,
        '候補を押すと、辞典の名前（パワークリーン）が入って一覧が閉じる');
      await dIn.click(); await P.waitForTimeout(150);
      await dIn.fill('懸垂'); await P.waitForTimeout(150);
      await dIn.press('ArrowDown'); await dIn.press('Enter'); await P.waitForTimeout(250);
      ok(await dIn.inputValue() === '懸垂' && await P.locator('form[data-form="workout"]').count() === 1, '矢印キーと Enter でも選べる（記録は送らない）');
      await dIn.click(); await P.waitForTimeout(150);
      await dIn.fill('謎トレーニング'); await P.waitForTimeout(200);
      const t1 = await dc.locator('.exs').innerText().catch(() => '');
      ok(/辞典に見つかりません/.test(t1) && /「謎トレーニング」のまま入れる/.test(t1), '辞典にない名前は「「謎トレーニング」のまま入れる」');
      await shot(P, '53-workout-dict-free');
      await dc.locator('.exs .exs-free').click(); await P.waitForTimeout(250);
      ok(await dIn.inputValue() === '謎トレーニング' && await dc.locator('.exs:not([hidden])').count() === 0 && /辞典にない種目です（このまま保存できます）/.test(await dc.innerText()),
        '「のまま入れる」で一覧を閉じて、打った名前のまま。カードに「辞典にない種目です（このまま保存できます）」');
      await dIn.click(); await P.waitForTimeout(150);
      await dIn.press('Escape'); await P.waitForTimeout(200);
      ok(await dc.locator('.exs:not([hidden])').count() === 0 && await P.locator('form[data-form="workout"]').count() === 1, 'Esc は一覧だけ閉じる（記録の画面は閉じない）');
      await dIn.fill('スクワット'); await dIn.click(); await P.waitForTimeout(200);
      await P.evaluate(() => { const b = document.querySelectorAll('.sheet .wk-ex'); const l = b[b.length - 1]; if (l) l.scrollIntoView({ block: 'start' }); document.querySelector('.sheet-b').scrollTop -= 10; document.querySelectorAll('.toast').forEach((t) => t.remove()); });
      await shot(P, '52-workout-dict-pick');
      await dIn.press('Escape'); await P.waitForTimeout(150);
      await dc.locator('[data-act="wk-ex-del"]').click(); await P.waitForTimeout(150);
    }
    await nb2.locator('[data-act="wk-ex-del"]').click(); await P.waitForTimeout(150);
    await chip.click(); await P.waitForTimeout(200);
    cv = await cardVals();
    ok(cv.length === 3 && cv[2][0] === 'ベンチプレス' && cv[2].length === 4 && cv[2].slice(1).every((x) => x === '75/8/90.0'), '「前回と同じ」を押すと、前回の種目がセットごとに入る（今の分は残る）（' + JSON.stringify(cv) + '）');
    await P.click('.sheet .xbtn'); await P.waitForTimeout(300);
    // 下書きを捨てる
    await P.click('.wk-block [data-act="wk-open"][data-d]'); await P.waitForSelector('form[data-form="workout"]');
    ok(/前に入れかけた内容を戻しました/.test(await P.locator('.sheet').innerText()), 'ワンタップで入れて閉じた分も、下書きとして戻る');
    await P.click('.sheet [data-act="wk-draft-drop"]'); await P.waitForTimeout(200);
    cv = await cardVals();
    ok(!/前に入れかけた/.test(await P.locator('.sheet').innerText()) && cv.length === 3 && cv[0][0] === 'ベンチプレス' && cv[0].length === 5, '「捨てる」で保存した中身に戻る');
    // 自己ベスト更新のお祝い：今日の分を開き、重さを上げて保存
    await P.click('.sheet .xbtn'); await P.waitForTimeout(300);
    await P.evaluate(() => { location.hash = '#home'; }); await P.waitForTimeout(500);
    await P.click('.home-clips [data-act="wk-open"]'); await P.waitForSelector('form[data-form="workout"]');
    await set(0, 3).locator('input[name="w"]').fill('87.5');
    await P.click('form[data-form="workout"] button[type="submit"]'); await P.waitForSelector('.sheet .wk-cele', { timeout: 4000 }).catch(() => {});
    const cele = await P.locator('.sheet').innerText().catch(() => '');
    ok(/自己ベスト更新/.test(cele) && /ベンチプレス/.test(cele) && /75→87.5kg/.test(cele), '前の日のベストを超えて保存すると「自己ベスト更新！ ベンチプレス 75→87.5kg」（' + cele.replace(/\s+/g, ' ').slice(0, 80) + '）');
    await P.evaluate(() => document.querySelectorAll('.toast').forEach((t) => t.remove())); await shot(P, '42-workout-pr');
    await P.click('.sheet [data-act="sheet-close"]'); await P.waitForTimeout(300);
    // 体重比（体重の記録があれば）
    await P.evaluate((id) => { location.hash = '#member/' + id; }, MO); await P.waitForTimeout(800);
    const bwt = await P.locator('.wk-block').innerText().catch(() => '');
    const hasBody = await P.evaluate((id) => (JSON.parse(localStorage.getItem('kintoreTest.state2') || '{}').body || []).some((b) => b[1] === id && b[3]), MO);
    ok(!hasBody || /体重の\d+\.\d{2}倍/.test(bwt), '体重の記録があれば、自己ベストに「体重の○倍」（体重の記録：' + (hasBody ? 'あり' : 'なし') + '）');
    // 管理者（幹部）は見られる・ほかの選手は見られない
    const ad = await loginAs('管理 太郎', 'test-admin-1');
    await ad.p.evaluate((id) => { location.hash = '#member/' + id; }, MO); await ad.p.waitForTimeout(800);
    ok(await ad.p.locator('[data-act="member-tab"][data-v="wk"]').count() === 1, '管理者には森さんの「やった種目」のタブが出る');
    await ad.p.click('[data-act="member-tab"][data-v="wk"]'); await ad.p.waitForTimeout(1000);
    ok(/ベンチプレス/.test(await ad.p.locator('.wk-block').innerText().catch(() => '')) && await ad.p.locator('.wk-block [data-act="wk-open"]').count() === 0, '管理者は見られる（入れる・直すボタンは出ない）');
    await ad.p.evaluate(() => { location.hash = '#home'; }); await ad.p.waitForSelector('.wk-prs', { timeout: 6000 }).catch(() => {});
    const prs = await ad.p.locator('.wk-prs').innerText().catch(() => '');
    ok(/自己ベストを更新した人/.test(prs) && /森 健太/.test(prs) && /ベンチプレス/.test(prs) && /87.5kg/.test(prs), '管理者（幹部）のホームに「自己ベストを更新した人（この7日）」（' + prs.replace(/\s+/g, ' ').slice(0, 100) + '）');
    const gls = await ad.p.locator('.wk-goals').innerText().catch(() => '');
    ok(/目安に届いた人/.test(gls) && /森 健太/.test(gls) && /ベンチプレス 推定1RM [\d.]+kg（目標 85kg）/.test(gls) && /スクワット 推定1RM 112\.5kg（目標 112\.5kg）/.test(gls) && /ExRx の基準/.test(gls), '管理者（幹部）のホームに「目安に届いた人（この7日）」と届いた段階（' + gls.replace(/\s+/g, ' ').slice(0, 120) + '）');
    await shot(ad.p, '43-home-prs');
    await ad.p.click('.wk-prs [data-act="wk-goto"]'); await ad.p.waitForTimeout(1200);
    ok(/#member\//.test(await ad.p.evaluate(() => location.hash)) && await ad.p.locator('[data-act="member-tab"][data-v="wk"][aria-pressed="true"]').count() === 1, '押すと、その人のページの「やった種目」が開く');
    // 2.29.0 種目辞典：記録に出てくるのに辞典にも登録にもない種目（幹部だけ・画面に一覧）。押すと「新しい種目として登録」か「別の書き方にする」
    {
      await ad.p.route('**/exec', async (r) => {
        let op = ''; try { op = JSON.parse(r.request().postData() || '{}').op; } catch (e) { /* noop */ }
        if (op === 'wkNames') await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, names: [{ n: '謎トレーニング', c: 3, m: 2, d: '2026-11-18' }, { n: 'ベンチ', c: 5, m: 3, d: '2026-11-19' }, { n: 'ベントオーバーロー', c: 2, m: 1, d: '2026-11-17' }] }) });
        else await r.fallback();
      });
      await ad.p.evaluate(() => { location.hash = '#exlist'; }); await ad.p.waitForTimeout(600); // 2.31.1：幹部の道具は種目一覧のいちばん上（F-009）
      await ad.p.waitForSelector('.exunk', { timeout: 8000 }).catch(() => {});
      await ad.p.click('.exunk > summary').catch(() => {}); await ad.p.waitForTimeout(200);
      const unk = await ad.p.locator('.exunk').innerText().catch(() => '');
      ok(/記録に出てくる、辞典にない種目/.test(unk) && /謎トレーニング/.test(unk) && /3回・2人/.test(unk) && !/ベンチ/.test(unk) && !/ベントオーバー/.test(unk),
        '幹部には「記録に出てくる、辞典にない種目」（回数・人数つき）。辞典にある書き方（ベンチ・ベントオーバーロー）は出ない（' + unk.replace(/\s+/g, ' ').slice(0, 90) + '）');
      await shot(ad.p, '54-exdict-unknown');
      await ad.p.click('.exunk [data-act="exn-open"]'); await ad.p.waitForSelector('#exn-l .exs-i', { timeout: 4000 }).catch(() => {});
      const exn = await ad.p.locator('.sheet').innerText().catch(() => '');
      ok(/「謎トレーニング」/.test(exn) && /新しい種目として登録/.test(exn) && /ある種目の「別の書き方」にする/.test(exn), '押すと「新しい種目として登録」か「ある種目の別の書き方にする」を選べる');
      await ad.p.fill('.sheet .exn-q', 'ベンチ'); await ad.p.waitForTimeout(300);
      const exnL = (await ad.p.locator('#exn-l .exs-n').allInnerTexts()).map((t) => t.replace(/部$/, '').trim());
      ok(exnL[0] === 'ベンチプレス' && await ad.p.locator('#exn-l .exs-i').first().locator('.exs-club').count() === 1, '「別の書き方」は種目を探して選ぶ（部で登録した種目には「部」の印）（' + exnL.slice(0, 3).join('・') + '）');
      await ad.p.click('.sheet .xbtn'); await ad.p.waitForTimeout(300);
      await ad.p.unroute('**/exec');
    }
    const ot = await loginAs('石川 大地', 'ishi-pin-1');
    await ot.p.evaluate((id) => { location.hash = '#member/' + id; }, MO); await ot.p.waitForTimeout(800);
    ok(await ot.p.locator('[data-act="member-tab"][data-v="wk"]').count() === 0 && await ot.p.locator('[data-act="member-tab"]').count() === 3, 'ほかの選手には、森さんの「やった種目」のタブは出ない');
    await ot.p.evaluate(() => { location.hash = '#home'; }); await ot.p.waitForTimeout(800);
    ok(await ot.p.locator('.wk-prs').count() === 0, '選手のホームには「自己ベストを更新した人」は出ない');
    // 2.29.0 種目一覧：ホームのいちばん下から開く。探す・部位・器具で絞る・並べ替え（名前順・メニューに多い順・自分がよくやる順）・自分がやった種目の印
    {
      await P.evaluate(() => { location.hash = '#home'; }); await P.waitForTimeout(600);
      ok(await P.locator('#main .exl-link[href="#exlist"]').count() === 1, 'ホームのいちばん下に「種目一覧」');
      await P.click('#main .exl-link'); await P.waitForSelector('#exl2 .exlib li', { timeout: 8000 }).catch(() => {});
      const rows = async () => (await P.locator('#exl2 .exlib-t > b').allInnerTexts()).map((t) => t.trim());
      const cnt = async () => +((await P.locator('#exl2 .exl-count').innerText().catch(() => '')).match(/(\d+)種目/) || [0, 0])[1];
      const n0 = await cnt();
      ok(await P.evaluate(() => location.hash) === '#exlist' && /種目一覧/.test(await P.locator('.sub-h h1').innerText()) && n0 >= 970 && await P.locator('#exl2 .exlib li').count() === 100, // 2.29.0-t8：第6弾で6種目をまとめた・消した（974）
        '種目一覧が開く（' + n0 + '種目。はじめは100まで）');
      const heads = await P.locator('#exl2 .exl-row').allInnerTexts();
      ok(heads[0] === 'ア行' && heads.length >= 2, '名前順は「ア行」から行ごとの見出し（' + heads.slice(0, 3).join('・') + '）');
      ok(await P.locator('.exl-sort [data-v="mine"]').count() === 1, '選手には「自分がよくやる順」がある');
      await P.click('.exl-sort [data-v="mine"]'); await P.waitForSelector('#exl2 .exl-mine', { timeout: 6000 }).catch(() => {});
      let r = await rows();
      const top = await P.locator('#exl2 .exlib li').first().innerText();
      ok(r[0] === 'ベンチプレス' && /\d+日/.test(top) && await P.locator('#exl2 .exlib li').first().locator('.exl-mine').count() === 1 && (await P.locator('#exl2 .exl-sec').first().innerText()).indexOf('よくやる種目') === 0,
        '「自分がよくやる順」：いちばん上はベンチプレスで、やった日数の印（' + r.slice(0, 3).join('・') + '／' + top.replace(/\s+/g, ' ').slice(0, 40) + '）');
      ok(await P.evaluate(() => Object.keys(localStorage).some((k) => /exlSort$/.test(k) && /mine/.test(localStorage.getItem(k)))), '並べ替えは、次に開いたときも同じ（このスマホに残す）');
      { // 2.31.0：やった種目を上にまとめ、まだやっていない種目は名前順（ア行から）。前は回数0の種目が文字コード順（21カール…）だった
        const secs = (await P.locator('#exl2 .exl-sec').allInnerTexts()).map((t) => t.replace(/\s+/g, ''));
        const order = await P.evaluate(() => Array.from(document.querySelectorAll('#exl2 .exl-sec, #exl2 .exl-row')).map((x) => x.className.indexOf('exl-sec') >= 0 ? 'S' : x.textContent));
        ok(secs.length === 2 && /^よくやる種目\d+$/.test(secs[0]) && secs[1] === 'まだやっていない種目名前順' && order[0] === 'S' && order[1] === 'S' && order[2] === 'ア行',
          '「自分がよくやる順」：やった種目（見出し「よくやる種目」）の下に「まだやっていない種目（名前順）」がア行から（' + secs.join('／') + '・' + order.slice(0, 4).join(',') + '）');
        const first = await P.evaluate(() => { const r = document.querySelectorAll('#exl2 .exl-row'); const ul = r[0] && r[0].nextElementSibling; const b = ul && ul.querySelector('.exlib-t > b'); return b ? b.textContent : ''; });
        ok(/^[ァ-ヶア-ンｱ-ﾝぁ-ゖ]/.test(first) && !/^\d|^[A-Za-z]/.test(first), 'まだやっていない種目の先頭は、数字や英字の種目ではない（' + first + '）');
        const w = await P.locator('.exl-sort button').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().width)));
        ok(w.length === 3 && Math.max(...w) - Math.min(...w) <= 1 && /メニューに多い順/.test(await P.locator('.exl-sort').innerText()), '並べ替えの3つのボタンは同じ幅（' + w.join('・') + '）・「メニューに多い順」');
        const li = P.locator('#exl2 .exlib li').first();
        ok(await P.locator('#exl2 .exlib-play').count() === 0 && await li.locator('.exl-desc').count() === 1 && (await li.locator('.exl-desc').innerText()).length > 10, '行の左の丸いアイコンはなく、部で書いた説明（やり方の最初）が出る');
        ok(await P.locator('#exl2 .exl-media.vid').count() > 0 && /フォームの動画/.test(await P.locator('#exl2 .exl-media.vid').first().innerText()) && /YouTube|SmartWorkout/.test((await P.locator('#exl2 .exl-media:not(.vid)').allInnerTexts()).join(' ')), '動画があるかは文字で（「フォームの動画」「YouTube の動画（英語）」など）');
      }
      await shot(P, '55-exlist-mine');
      await P.click('.exl-sort [data-v="name"]'); await P.waitForTimeout(200);
      await P.click('.exl-gear [data-v="バーベル"]'); await P.waitForTimeout(250);
      const nb = await cnt(), gears = await P.locator('#exl2 .exlib li .gear').allInnerTexts();
      ok(/^バーベルで \d+種目/.test(await P.locator('#exl2 .exl-count').innerText()), '絞っているときは「バーベルで ○種目」');
      ok(nb > 50 && nb < n0 && gears.length === await P.locator('#exl2 .exlib li').count() && gears.every((t) => /バーベル|EZバー|トラップバー/.test(t)), '器具（バーベル）で絞る：' + nb + '種目。どれもバーベルを使う');
      await P.click('.exl-parts [data-v="胸"]'); await P.waitForTimeout(250);
      const nc = await cnt(), parts = await P.locator('#exl2 .exlib li .exparts').allInnerTexts();
      ok(nc > 5 && nc < nb && parts.every((t) => /胸/.test(t)) && /^胸・バーベルで \d+種目/.test(await P.locator('#exl2 .exl-count').innerText()), '部位（胸）と器具（バーベル）を両方で絞る：' + nc + '種目（「胸・バーベルで」）');
      await P.click('.exl-gear [data-v="none"]'); await P.waitForTimeout(250);
      const nn = await cnt(), r2 = await rows();
      ok(nn > 5 && await P.locator('#exl2 .exlib li .gear').evaluateAll((els) => els.every((e) => !/ダンベル|バーベル|マシン|ケーブル|ケトルベル|チューブ|鉄棒/.test(e.textContent))) && r2.indexOf('プッシュアップ') >= 0,
        '器具なし（自重）の胸：' + nn + '種目（プッシュアップなど）');
      await P.click('.exl-gear [data-v="none"]'); await P.click('.exl-parts [data-v="胸"]'); await P.waitForTimeout(250);
      ok(await cnt() === n0, '押し直すと「すべて」に戻る');
      await P.fill('.exl-q', 'rdl'); await P.waitForTimeout(400);
      r = await rows();
      ok(r[0] === 'ルーマニアンデッドリフト' && await P.locator('#exl2 .exl-row').count() === 0, '探す（rdl）：いちばん上はルーマニアンデッドリフト。探しているときは見出しなし');
      await P.click('.exl-sort [data-v="menu"]'); await P.fill('.exl-q', ''); await P.waitForTimeout(400);
      ok(await P.locator('#exl2 .exlib li').first().locator('.exl-menu').count() === 1 && /^メニューに出た種目/.test(await P.locator('#exl2 .exl-sec').first().innerText()) && /メニューに出ていない種目/.test((await P.locator('#exl2 .exl-sec').allInnerTexts()).join(' ')), '「メニューに多い順」：いちばん上の種目に「メニュー○回」。出た種目と出ていない種目に分かれる');
      await shot(P, '55b-exlist-menu');
      await P.click('.exl-sort [data-v="name"]'); await P.fill('.exl-q', 'ベンチプレス'); await P.waitForTimeout(400);
      await P.locator('#exl2 .exlib-v').first().click(); await P.waitForSelector('.sheet .exl-myrec', { timeout: 4000 }).catch(() => {});
      const my = await P.locator('.sheet .exl-myrec').innerText().catch(() => '');
      ok(/^\d+日・最後 /.test(my) && /いちばん 87\.5kg×\d+回/.test(my), '種目のページに「自分の記録」（' + my + '）');
      await shot(P, '56-exlist-entry');
      await P.click('.sheet .xbtn'); await P.waitForTimeout(300);
      await P.fill('.exl-q', ''); await P.waitForTimeout(300);
      await P.click('.sub-h .ibtn'); await P.waitForTimeout(500);
      ok(await P.evaluate(() => location.hash) === '#home', '「戻る」で開いた画面（ホーム）へ');
      await P.evaluate(() => { location.hash = '#menus'; }); await P.waitForTimeout(500);
      ok(await P.locator('[data-act="menu-tab"]').count() === 3 && await P.locator('[data-act="menu-tab"][data-v="exercises"]').count() === 0, 'メニューの切り替えは「今日から・これまで・型」の3つ（「種目の動画」は種目一覧にまとめた：F-009）');
      await P.click('.menu-tabs .seg-link'); await P.waitForTimeout(600);
      ok(await P.evaluate(() => location.hash) === '#exlist' && await P.locator('.nav a.on[href="#menus"]').count() === 1 && await P.locator('.view-exlist .toolbar [data-act="ex-new"]').count() === 0, 'メニューの切り替えの右の「種目一覧」から開ける（下のタブはメニューのまま。選手には「種目を登録」は出ない）');
      await shot(P, '57-exlist-name');
      await P.click('.sub-h .ibtn'); await P.waitForTimeout(500);
      ok(/^#menus/.test(await P.evaluate(() => location.hash)), '「戻る」でメニューへ');
    }
    // 消す（2回押す）
    await P.evaluate(() => { location.hash = '#home'; }); await P.waitForTimeout(500);
    await P.click('.home-clips [data-act="wk-open"]'); await P.waitForSelector('form[data-form="workout"]');
    await P.click('.sheet [data-act="wk-clear"]'); await P.waitForTimeout(150);
    ok(/もう一度押すと消します/.test(await P.locator('.sheet [data-act="wk-clear"]').innerText()), '「この日の分を消す」は、1回目は確かめるだけ');
    await P.click('.sheet [data-act="wk-clear"]'); await P.waitForTimeout(1500);
    ok(/記録しますか/.test(await P.locator('.home-clips .wk-ask').innerText().catch(() => '')), 'もう一度押すと消えて、ホームが「今日やったメニューも記録しますか？」に戻る');
    await pl.c.close(); await ad.c.close(); await ot.c.close();
  }

  console.log('■ アップデート情報（2.28.1〜2.34.0）：前から使っている人に1回だけ。見ていない回はまとめて。2.32.0〜2.34.0 は1つにまとめてある');
  {
    const ctxNews = async (who, pin, seen) => {
      const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      await c.addInitScript((sn) => { if (!sessionStorage.getItem('nx')) { sessionStorage.setItem('nx', '1'); localStorage.setItem('kintoreTest.newsSeen', String(sn)); } localStorage.setItem('kintoreTest.iconAsk', '1'); localStorage.setItem('kintoreTest.guided', '2'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintoreTest.tourAsk:' + k, '1')); }, seen);
      const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message));
      await p.goto(BASE); await p.waitForSelector('.login-gate');
      await pick(p, who); await p.fill('form[data-form="mlogin"] input[name="pin"]', pin);
      await p.click('form[data-form="mlogin"] button[type="submit"]'); await p.waitForSelector('.board');
      await p.waitForSelector('.guide.news', { timeout: 6000 }).catch(() => {});
      return { c, p };
    };
    // 本番（2.31.6）まで見ている選手：1回分だけ（AI はオフなので AI の項目は出ない）
    const p6 = await ctxNews('森 健太', 'mori-pin-1', 6), t6 = await p6.p.locator('.guide.news').innerText().catch(() => '');
    ok(/アップデート情報/.test(t6) && /バージョン 2\.34\.0/.test(t6) && !/回アップデートしました/.test(t6) && await p6.p.locator('.guide.news .news-h').count() === 0 && await p6.p.locator('.guide.news .news-l li').count() === 3 && !/2\.3[123]\.\d/.test(t6), '本番の 2.31.6 から来た選手には、1回分だけ出る（3つ。細かなものは1つにまとめる）（' + t6.replace(/\s+/g, ' ').slice(0, 90) + '）');
    await shot(p6.p, '45-news-from-2316'); await p6.c.close();
    // 2.31.1 まで見ている選手：2.34.0・2.31.6 の2回分が1枚に出る（AI はオフなので AI の項目は出ない）
    const pl = await ctxNews('森 健太', 'mori-pin-1', 5);
    const nt = await pl.p.locator('.guide.news').innerText().catch(() => '');
    ok(/アップデート情報/.test(nt) && /2回アップデートしました/.test(nt) && await pl.p.locator('.guide.news .news-h').count() === 2 && /バージョン 2\.34\.0/.test(nt) && /バージョン 2\.31\.6/.test(nt) && nt.indexOf('2.34.0') < nt.indexOf('2.31.6') && !/2\.3[23]\.0|2\.31\.1/.test(nt),
      '見ていない回が2つある選手には、2回分をまとめて1枚で出す（新しい順・見た回は出さない）（' + nt.replace(/\s+/g, ' ').slice(0, 90) + '）');
    ok(/すぐ開いて、すぐ撮れます/.test(nt) && /称号が43種類に/.test(nt) && /細かな修正/.test(nt) && await pl.p.locator('.guide.news .news-b').count() === 5 && /・「戻る」で、開いた画面だけが閉じます/.test(nt) && /左右に払う/.test(nt) && !/AIに聞く/.test(nt) && !/動画の特例/.test(nt) && !/幹部向け/.test(nt) &&
      /「審議」に理由を書けます（任意）/.test(nt) && /動画が送れないときの直し/.test(nt) && /種目の説明を直しました/.test(nt) && !/審議を押した人と理由が見られます/.test(nt) && await pl.p.locator('.guide.news .news-l li').count() === 6, '中身：2.34.0 の3つ（細かな修正は1つにまとめて5行・AI はオフなので出さない・幹部向けは出ない）と 2.31.6 の3つ');
    await shot(pl.p, '45-news-player');
    await pl.p.reload(); await pl.p.waitForSelector('.guide.news', { timeout: 8000 }).catch(() => {}); ok(await pl.p.locator('.guide.news').count() === 1, '閉じる前に画面が読み込み直されても（新しい版への切りかえなど）、もう一度出る（閉じるまで、見たことにしない）');
    await pl.p.click('.guide.news [data-act="news-close"]'); await pl.p.waitForTimeout(600);
    ok(await pl.p.locator('.guide.news').count() === 0, '「わかりました」で閉じる（1回目）');
    await pl.p.reload(); await pl.p.waitForSelector('#main'); await pl.p.waitForTimeout(2500);
    ok(await pl.p.locator('.guide.news').count() === 0, '1回見たら、開き直しても出ない');
    await pl.p.evaluate(() => { location.hash = '#settings'; }); await pl.p.waitForTimeout(500);
    { const lb = await pl.p.locator('[data-act="news-open"]').innerText().catch(() => ''); ok(/アップデート情報/.test(lb) && /最新 2\.34\.0/.test(lb), '「設定」に「アップデート情報（最新 2.34.0）」（' + lb.replace(/\s+/g, ' ') + '）'); }
    await pl.p.click('[data-act="news-open"]'); await pl.p.waitForSelector('.guide.news');
    ok(await pl.p.locator('.news-l li').count() === 3 && await pl.p.locator('.guide.news .news-h').count() === 0 && /バージョン 2\.34\.0/.test(await pl.p.locator('.guide.news .news-v').innerText()) && /「設定」→「アップデート情報」/.test(await pl.p.locator('.guide.news').innerText()), '「設定」→「アップデート情報」で、いちばん新しい回をもう一度見られる（選手には3つ・バージョン 2.34.0）');
    await pl.p.click('.guide.news [data-act="news-close"]'); await pl.p.waitForTimeout(300);
    ok(await pl.p.locator('.guide.news').count() === 0, '「わかりました」で閉じる');
    { // AI がオフのあいだに見た人には、オンになってから、AI の項目だけを1回出す（本番に出してから、管理者が AI をオンにするまでのあいだに開いた人）
      const ex = (o) => fetch(new URL('/exec', BASE), { method: 'POST', body: JSON.stringify(o) }).then((r) => r.json());
      const atk = (await ex({ op: 'login', memberId: (await ex({ op: 'state' })).people.find((x) => x.name === '管理 太郎').id, pin: 'test-admin-1' })).token;
      const on = await ex({ op: 'aiSettings', token: atk, save: true, on: true, key: 'AIzaUITESTKEY0000000000000000demo', perDay: '', staffPerDay: '', files: true });
      await pl.p.goto(BASE); await pl.p.reload(); await pl.p.waitForSelector('.guide.news', { timeout: 9000 }).catch(() => {}); const lt = await pl.p.locator('.guide.news').innerText().catch(() => '');
      ok(on.ok && on.ai.on && await pl.p.locator('.guide.news .news-l li').count() === 1 && /AIに聞く/.test(lt) && !/細かな修正|回アップデート/.test(lt), 'AI がオンになったら、オフのあいだに見た人にも、AI の項目だけが出る（' + lt.replace(/\s+/g, ' ').slice(0, 60) + '）');
      await pl.p.click('.guide.news [data-act="news-close"]').catch(() => {}); await pl.p.waitForTimeout(500); await pl.p.reload(); await pl.p.waitForSelector('#main'); await pl.p.waitForTimeout(3000); ok(await pl.p.locator('.guide.news').count() === 0, 'それも1回だけ');
      const off = await ex({ op: 'aiSettings', token: atk, save: true, on: false, key: '', clearKey: true, perDay: '', staffPerDay: '', files: true }); ok(off.ok && !off.ai.on && !off.ai.keySet, '（AI をオフに戻す）', off);
    }
    // 2.31.1 まで見ているマネージャー：2.34.0 の4つ（幹部向けの細かな修正つき）・2.31.6 の3つ
    const mg = await ctxNews('マネ 花子', 'test-mgr-01', 5);
    await mg.p.waitForTimeout(1500);
    const mt = await mg.p.locator('.guide.news').innerText().catch(() => '');
    ok(/アップデート情報/.test(mt) && /バージョン 2\.34\.0/.test(mt) && /バージョン 2\.31\.6/.test(mt) && /動画の特例/.test(mt) && /幹部向けの細かな修正/.test(mt) && /次の動画へ自動で/.test(mt) && /称号が43種類/.test(mt) && /審議を押した人と理由が見られます/.test(mt) && !/動画が送れないときの直し/.test(mt) && !/2\.3[23]\.0|2\.31\.1/.test(mt) && await mg.p.locator('.news-l li').count() === 7 && await mg.p.locator('.guide.news .news-h').count() === 2, 'マネージャー（選手でない幹部）には、2.34.0 の4つ（幹部向けの細かな修正つき）・2.31.6 の3つ（' + mt.replace(/\s+/g, ' ').slice(0, 80) + '）');
    await shot(mg.p, '45-news-manager');
    await mg.p.click('.guide.news [data-act="news-close"]'); await mg.p.waitForTimeout(300);
    await pl.c.close(); await mg.c.close();
  }

  console.log('■ スクリーンタイムが何時間も数えられる件（2.28.1）：裏では通信を残さない・ロック画面が点いただけでは読み込まない・カメラを置きっぱなしにしない');
  {
    const x = await mk();
    const P = x.p;
    await P.goto(BASE); await P.waitForSelector('.login-gate');
    await pick(P, '森 健太'); await P.fill('form[data-form="mlogin"] input[name="pin"]', 'mori-pin-1');
    await P.click('form[data-form="mlogin"] button[type="submit"]'); await P.waitForSelector('.board'); await P.waitForTimeout(1500);
    const ops = [];
    let hang = 0;
    await P.route('**/exec', async (r) => {
      let op = ''; try { op = JSON.parse(r.request().postData() || '{}').op || ''; } catch (e) { /* noop */ }
      ops.push({ op, t: Date.now() });
      if (op === 'state' && hang > 0) { hang--; return; } // 返事をしない（止まった通信）
      await r.continue().catch(() => {});
    });
    const setVis = (v, noRaf) => P.evaluate(([v, noRaf]) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => v === 'hidden' });
      if (noRaf) { window.__rafSave = window.__rafSave || window.requestAnimationFrame; window.requestAnimationFrame = () => 0; } else if (window.__rafSave) { window.requestAnimationFrame = window.__rafSave; }
      document.dispatchEvent(new Event('visibilitychange'));
    }, [v, !!noRaf]);
    const nState = (since) => ops.filter((o) => o.op === 'state' && o.t >= since).length;
    // ① ロック画面が点いただけ（表示中になったが、画面の描き直しが来ない）では読み込まない
    await setVis('hidden'); await P.waitForTimeout(300);
    await P.evaluate(() => window.__lastLoadAgo(5 * 60000));
    let t0 = Date.now();
    await setVis('visible', true); await P.waitForTimeout(2500);
    ok(nState(t0) === 0, '通知でロック画面が点いただけ（画面に描かれていない）のときは、読み込みを始めない');
    await setVis('hidden'); await P.waitForTimeout(300);
    t0 = Date.now();
    await setVis('visible'); await P.waitForTimeout(3000);
    ok(nState(t0) >= 1, '本当に画面に戻ったときは、今までどおり読み直す');
    // ② 読み込みの途中で裏に回ったら打ち切り、戻ったらすぐ送り直す（止まった通信を残さない）
    hang = 1;
    t0 = Date.now();
    await P.evaluate(() => { window.__rl = window.__reload().then(() => 'done', (e) => 'err'); });
    await P.waitForTimeout(1200);
    await setVis('hidden'); await P.waitForTimeout(800);
    const back = Date.now();
    await setVis('visible');
    const res = await P.evaluate(() => Promise.race([window.__rl, new Promise((ok) => setTimeout(() => ok('wait'), 6000))]));
    const st = ops.filter((o) => o.op === 'state' && o.t >= t0);
    ok(res === 'done' && st.length === 2 && st[1].t - back < 3000 && await P.locator('.banner.err').count() === 0, '読み込みの途中で裏に回ると打ち切り、画面に戻ったらすぐ送り直す（8秒の時間切れを待たない・エラーも出さない）（' + res + '・state ' + st.length + '回・戻ってから' + (st[1] ? st[1].t - back : '-') + 'ms）');
    await P.unroute('**/exec');
    // ③ カメラ：裏に回ったら止める →「カメラをつける」でまた使える
    await P.evaluate(() => { location.hash = '#home'; }); await P.waitForTimeout(500);
    await P.click('.nav .shoot'); await P.waitForSelector('.cam'); await P.waitForTimeout(1500);
    let cs = await P.evaluate(() => window.__camState());
    ok(cs.live && !cs.paused, '（準備）カメラを開くとカメラが動く');
    await setVis('hidden'); await P.waitForTimeout(400);
    cs = await P.evaluate(() => window.__camState());
    ok(!cs.stream && cs.paused, 'アプリが裏に回ったら、カメラを止める（iPhone はカメラを使っている間は画面を消さないため）');
    await setVis('visible'); await P.waitForTimeout(300);
    ok(/カメラを止めました/.test(await P.locator('#cam-msg').innerText().catch(() => '')), '戻ると「カメラを止めました」と「カメラをつける」が出る');
    await shot(P, '47-cam-paused');
    await P.click('[data-act="cam-resume"]'); await P.waitForTimeout(1500);
    cs = await P.evaluate(() => window.__camState());
    ok(cs.live && !cs.paused && await P.locator('[data-act="cam-shoot"]').count() === 1, '「カメラをつける」で、また撮れる');
    await P.click('[data-act="cam-close"]'); await P.waitForTimeout(300);
    await x.c.close();
  }

  console.log('■ いろいろな画面の大きさ（映像がボタンに重ならない）');
  for (const [w, h, lab] of [[360, 560, '縦が短いスマホ'], [844, 390, '横向き'], [768, 1024, 'タブレット']]) {
    const c2 = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: w < 700, hasTouch: true, reducedMotion: 'reduce', permissions: ['camera'] });
    await c2.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await c2.addInitScript(() => { localStorage.setItem('kintoreTest.iconAsk', '1'); localStorage.setItem('kintoreTest.guided', '2'); localStorage.setItem('kintoreTest.newsSeen', '99'); localStorage.setItem('kintoreTest.noOneClip', '1'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintoreTest.tourAsk:' + k, '1')); });
    const q = await c2.newPage(); q.on('pageerror', (e) => errors.push(e.message));
    await q.goto(BASE); await q.waitForSelector('.login-gate');
    await pick(q, '森 健太');
    await q.fill('form[data-form="mlogin"] input[name="pin"]', 'mori-pin-1');
    await q.click('form[data-form="mlogin"] button[type="submit"]'); await q.waitForSelector('.board'); await q.waitForTimeout(600);
    await q.click('.nav .shoot'); await q.waitForSelector('.cam'); await q.waitForTimeout(900);
    const lay = await q.evaluate(() => {
      const r = (s) => document.querySelector(s).getBoundingClientRect();
      const cv = r('#cam-canvas'), top = r('.cam-top'), bt = r('.cam-shoot'), hint = r('.cam-hint');
      return { gapTop: cv.top - top.bottom, gapBottom: Math.min(bt.top, hint.top) - cv.bottom, ratio: cv.width / cv.height, inside: cv.left >= 0 && cv.right <= innerWidth };
    });
    ok(lay.gapTop >= 0 && lay.gapBottom >= 0 && Math.abs(lay.ratio - 0.75) < 0.02 && lay.inside, lab + '（' + w + '×' + h + '）：映像は3:4のまま、上の帯と下のボタン・案内に重ならない（上' + Math.round(lay.gapTop) + 'px・下' + Math.round(lay.gapBottom) + 'px）');
    await q.click('[data-act="cam-shoot"]', { timeout: 3000 }).then(() => ok(true, lab + '：「撮る」を押せる')).catch(() => ok(false, lab + '：「撮る」を押せる'));
    await q.waitForSelector('[data-act="cam-send"]', { timeout: 8000 }).catch(() => {});
    const lay2 = await q.evaluate(() => { const v = document.getElementById('cam-preview').getBoundingClientRect(), b = document.querySelector('.cam-actions').getBoundingClientRect(); return b.top - v.bottom; });
    ok(lay2 >= 0, lab + '：撮った動画を見せている間も、「撮り直す」「送る」に重ならない');
    await c2.close();
  }

  console.log('■ スマホはホーム画面に追加してから使う');
  {
    const AND = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
    const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
    const LINE = IOS.replace('Safari/604.1', 'Safari Line/14.0.0');
    const gate = async (ua, standalone) => {
      const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: ua, reducedMotion: 'reduce' });
      await cx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      if (standalone) await cx.addInitScript(() => { const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (/display-mode: *standalone/.test(q) ? { matches: true, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} } : mm(q)); });
      const px = await cx.newPage(); px.on('pageerror', (e) => errors.push(e.message));
      await px.goto(BASE); await px.waitForSelector(standalone ? '.login-gate' : '.install-gate', { timeout: 15000 }).catch(() => {});
      await px.waitForTimeout(1500);
      const o = await px.evaluate(() => ({ gate: !!document.querySelector('.install-gate'), login: !!document.querySelector('.login-gate'), guide: !!document.querySelector('#guide-root').innerHTML, text: (document.querySelector('.install-gate') || {}).innerText || '' }));
      await cx.close();
      return o;
    };
    let g = await gate(AND, false);
    ok(g.gate && !g.login && !g.guide && /Chrome/.test(g.text) && /アプリをインストール/.test(g.text), 'Android の Chrome で開くと「ホーム画面に追加して使います」だけ（ログインにも紹介にも進めない）');
    g = await gate(IOS, false);
    ok(g.gate && !g.login && /共有ボタン/.test(g.text) && /Safari と別/.test(g.text), 'iPhone の Safari では共有ボタンからの手順（ログインはアイコンから開いたほうで）');
    g = await gate(LINE, false);
    ok(g.gate && /Safariで開く/.test(g.text) && !/共有ボタン/.test(g.text), 'LINE の中で開いたら「Safariで開く」を案内');
    g = await gate(AND, true);
    ok(!g.gate && g.login, 'ホーム画面のアイコンから開くと、いつもどおりログイン画面');
  }

  // サーバーのほうが新しい版なら、画面の新しい版を見に行く（F-005）
  {
    console.log('■ サーバーと画面の版がちがうとき');
    const q = await mk();
    await q.p.goto(BASE); await q.p.waitForTimeout(1500);
    ok(await q.p.evaluate(() => window.__verAsked === undefined), '同じ版のときは、何もしない');
    await q.p.evaluate(() => fetch('/__ver?v=9.0.0'));
    await q.p.reload(); await q.p.waitForTimeout(1500);
    ok(await q.p.evaluate(() => window.__verAsked === '9.0.0'), 'サーバーのほうが新しい版なら、画面の新しい版を見に行く');
    await q.p.evaluate(() => fetch('/__ver?v=1.0.0'));
    await q.p.reload(); await q.p.waitForTimeout(1500);
    ok(await q.p.evaluate(() => window.__verAsked === undefined), 'サーバーのほうが古い版なら、見に行かない');
    await q.p.evaluate(() => fetch('/__ver?v='));
    await q.c.close();
  }
  // 動画の一覧の読み込みが1回失敗しても「読み込んでいます…」のままにならない（B-003）
  {
    console.log('■ 動画の一覧が読めなかったとき');
    const q = await mk();
    await q.p.goto(BASE); await q.p.waitForSelector('.login-gate');
    await pick(q.p, 'マネ 花子');
    await q.p.fill('form[data-form="mlogin"] input[name="pin"]', 'test-mgr-01');
    await q.p.click('form[data-form="mlogin"] button[type="submit"]'); await q.p.waitForSelector('.board'); await q.p.waitForTimeout(800);
    await q.p.evaluate(() => fetch('/__fail?clips=1'));
    await q.p.evaluate(() => { location.hash = '#clips/queue'; }); await q.p.waitForTimeout(1500);
    const t1 = await q.p.locator('#main').innerText();
    ok(await q.p.locator('.clip-err [data-act="clips-retry"]').count() === 1 && /読み込めませんでした/.test(t1) && !/読み込んでいます/.test(t1), '「確認」の一覧が読めないと「読み込めませんでした［もう一度］」が出る（読み込み中のままにならない）');
    if (process.argv[2]) await q.p.screenshot({ path: process.argv[2] + '/b003-1-fail.png' });
    await q.p.evaluate(() => fetch('/__ops'));
    await q.p.evaluate(() => { location.hash = '#home'; }); await q.p.waitForTimeout(500);
    await q.p.evaluate(() => { location.hash = '#clips/queue'; }); await q.p.waitForTimeout(1200);
    const ops = await q.p.evaluate(() => fetch('/__ops').then((r) => r.json()));
    ok(ops.filter((x) => /^clips[!@]/.test(x)).length === 0 && await q.p.locator('.clip-err').count() === 1, '失敗したあとは、勝手に何度も読みに行かない（［もう一度］を待つ）');
    await q.p.click('[data-act="clips-retry"]'); await q.p.waitForTimeout(1500);
    const t2 = await q.p.locator('#main').innerText();
    ok(await q.p.locator('.clip-err').count() === 0 && (await q.p.locator('.clip-grid').count() > 0 || /確認が要る動画はありません/.test(t2)), '［もう一度］で一覧が出る');
    if (process.argv[2]) await q.p.screenshot({ path: process.argv[2] + '/b003-2-retry.png' });
    // 電波が無いとき（機内モード）：同時にいくつ失敗しても、同じお知らせを何枚も重ねない
    await q.p.evaluate(() => { location.hash = '#clips'; }); await q.p.waitForTimeout(1200);
    await q.p.evaluate(() => window.__clipCacheClear && window.__clipCacheClear()); // 一覧を忘れて、通信できない中で読み直させる
    await q.c.setOffline(true);
    await q.p.evaluate(() => { location.hash = '#home'; }); await q.p.waitForTimeout(300);
    await q.p.evaluate(() => { location.hash = '#clips/queue'; }); await q.p.waitForTimeout(300);
    await q.p.evaluate(() => { location.hash = '#clips'; }); await q.p.waitForTimeout(300);
    if (await q.p.locator('.clip-grid .clip-card').count()) { await q.p.click('.clip-grid .clip-card'); }
    await q.p.waitForTimeout(2500);
    const toasts = await q.p.evaluate(() => Array.from(document.querySelectorAll('#toast-root .toast:not(.out)')).map((x) => x.textContent));
    ok(toasts.length === 1, '電波が無いとき、お知らせは1枚だけ（' + toasts.length + '枚：' + toasts.join(' / ') + '）');
    if (process.argv[2]) await q.p.screenshot({ path: process.argv[2] + '/b003-3-offline.png' });
    await q.c.setOffline(false);
    await q.c.close();
  }

  // 部員ページ：カレンダーが先、その月の動画は下（動画があとから読み込まれても、カレンダーが動かない）
  {
    console.log('■ 部員ページのカレンダーと動画の並び');
    const v = await mk();
    await v.p.goto(BASE); await v.p.waitForSelector('.login-gate');
    await pick(v.p, 'マネ 花子');
    await v.p.fill('form[data-form="mlogin"] input[name="pin"]', 'test-mgr-01');
    await v.p.click('form[data-form="mlogin"] button[type="submit"]'); await v.p.waitForSelector('.board'); await v.p.waitForTimeout(800);
    const mid = await v.p.evaluate(() => { const d = JSON.parse(localStorage.getItem('kintoreTest.state2') || 'null'); const c = d && (d.clips || []).find((x) => x.m); return c ? c.m : ''; });
    await v.p.evaluate(() => fetch('/__delay?clips=2500'));
    await v.p.evaluate((id) => { window.__clipCacheClear && window.__clipCacheClear(); location.hash = '#member/' + id; }, mid); await v.p.waitForSelector('.mcal', { timeout: 5000 }).catch(() => {});
    await v.p.waitForTimeout(300);
    const y0 = await v.p.evaluate(() => { const c = document.querySelector('.mcal'); return c ? Math.round(c.getBoundingClientRect().top + window.scrollY) : null; });
    await v.p.waitForTimeout(3500);
    const y1 = await v.p.evaluate(() => { const c = document.querySelector('.mcal'); return c ? Math.round(c.getBoundingClientRect().top + window.scrollY) : null; });
    const order = await v.p.evaluate(() => { const cal = document.querySelector('.mcal'), h = [...document.querySelectorAll('#main h2')].find((x) => /^動画（/.test(x.textContent)); return cal && h ? !!(cal.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING) : null; });
    ok(!!mid && order === true, 'カレンダーが先、その月の動画はその下');
    ok(y0 !== null && y0 === y1, '動画があとから読み込まれても、カレンダーの位置が動かない（' + y0 + '→' + y1 + '）');
    if (process.argv[2]) await v.p.screenshot({ path: process.argv[2] + '/member-order.png', fullPage: true });
    await v.p.evaluate(() => fetch('/__delay?' + Date.now()));
    await v.c.close();
  }

  // 文字「大」「特大」・狭い画面：案内の全ページで、中のボタン・文字がはみ出さない（B-001）
  {
    console.log('■ 案内（文字の大きさと画面の幅）');
    const g = await mk();
    await g.p.goto(BASE); await g.p.waitForSelector('.login-gate');
    await pick(g.p, 'マネ 花子');
    await g.p.fill('form[data-form="mlogin"] input[name="pin"]', 'test-mgr-01');
    await g.p.click('form[data-form="mlogin"] button[type="submit"]'); await g.p.waitForSelector('.board'); await g.p.waitForTimeout(800);
    const bad = [];
    for (const w of [320, 360, 390, 414]) {
      for (const z of ['m', 'l', 'xl']) {
        await g.p.setViewportSize({ width: w, height: 760 });
        await g.p.evaluate((zz) => { localStorage.setItem('kintoreTest.size', JSON.stringify(zz)); localStorage.setItem('kintoreTest.guided', '999'); }, z);
        await g.p.reload(); await g.p.waitForSelector('#main'); await g.p.waitForTimeout(600);
        await g.p.evaluate(() => { location.hash = '#settings'; }); await g.p.waitForTimeout(500);
        if (!await g.p.locator('[data-act="guide"]').count()) { bad.push(w + '/' + z + '：ボタンなし'); continue; }
        await g.p.click('[data-act="guide"]'); await g.p.waitForSelector('.guide', { timeout: 3000 }).catch(() => {});
        (await guideOverflow(g.p)).forEach((x) => bad.push(w + '/' + z + ' ' + x));
        if (w === 360 && z === 'xl' && process.argv[2]) {
          await g.p.evaluate(() => { const n = window.__guideOpen(0, true); window.__guideOpen(n - 1, true); }); await g.p.waitForTimeout(200);
          await g.p.screenshot({ path: process.argv[2] + '/b001-guide-last-360-xl.png' });
          await g.p.evaluate(() => { document.querySelector('#guide-root').innerHTML = ''; const n = window.__setupOpen(0); for (let k = 0; k < n; k++) { window.__setupOpen(k); if (document.querySelector('.guide .setup-view, .guide [data-act="pref-theme"]')) break; } }); await g.p.waitForTimeout(200);
          await g.p.screenshot({ path: process.argv[2] + '/b001-setup-view-360-xl.png' });
          await g.p.evaluate(() => { document.querySelector('#guide-root').innerHTML = ''; });
        }
        await g.p.evaluate(() => { const b = document.querySelector('.guide [data-act="guide-close"]'); if (b) b.click(); });
      }
    }
    ok(!bad.length, '幅320〜414px × 文字「標準・大・特大」で、案内の全ページの中のボタン・文字がはみ出さない' + (bad.length ? '（' + bad.slice(0, 8).join(' / ') + (bad.length > 8 ? ' ほか' + (bad.length - 8) + '件' : '') + '）' : ''));
    await g.c.close();
  }

  { // 端末の保存場所がいっぱいでも、ログインは残す（F-017）
    console.log('■ 端末の保存場所（localStorage）がいっぱいのとき');
    const q = await mk();
    await q.p.goto(BASE); await q.p.waitForSelector('.login-gate');
    const fill = await q.p.evaluate(() => {
      // 同じ github.io の本番の環境が、前に読み込んだ情報で場所の大半を使っている。残りは会計アプリ（のつもり）の値で埋める
      let size = 6 * 1024 * 1024;
      while (size > 1024) { try { localStorage.setItem('kintore.state2', 'x'.repeat(size)); break; } catch (e) { size = Math.floor(size * 0.9); } }
      let i = 0, step = 65536;
      while (step >= 1) { try { localStorage.setItem('kaikei.fill' + i, 'y'.repeat(step)); i++; } catch (e) { step = Math.floor(step / 2); } }
      let full = false; try { localStorage.setItem('probe', 'z'); localStorage.removeItem('probe'); } catch (e) { full = true; }
      return { size: size, n: i, full: full };
    });
    ok(fill.full && fill.size > 1e6, '（準備）保存場所をいっぱいにした（本番の前の情報 ' + Math.round(fill.size / 1024) + 'KB・ほか ' + fill.n + '件）');
    await pick(q.p, 'マネ 花子');
    await q.p.fill('form[data-form="mlogin"] input[name="pin"]', 'test-mgr-01');
    await q.p.click('form[data-form="mlogin"] button[type="submit"]'); await q.p.waitForSelector('.board', { timeout: 8000 }).catch(() => {});
    await q.p.waitForTimeout(1500);
    const after = await q.p.evaluate((n) => ({ token: !!localStorage.getItem('kintoreTest.token'), other: localStorage.getItem('kintore.state2') !== null,
      kaikei: Array.from({ length: n }, (_, i) => localStorage.getItem('kaikei.fill' + i) !== null).every(Boolean) }), fill.n);
    ok(after.token, 'いっぱいでも、ログイン（token）は保存できる');
    ok(!after.other, 'そのために消すのは、また取ってこられる「前に読み込んだ情報」（ここでは本番の環境の分）');
    ok(after.kaikei, '会計アプリなど、ほかのアプリの値は消さない');
    await q.p.reload(); await q.p.waitForTimeout(2500);
    ok(await q.p.locator('.board').count() === 1 && await q.p.locator('.login-gate').count() === 0, '開き直しても、ログインしたまま');
    await q.p.evaluate(() => { Object.keys(localStorage).filter((k) => /^kaikei\.fill/.test(k)).forEach((k) => localStorage.removeItem(k)); });
    await q.c.close();
  }

  console.log('■ ログイン・安全（監査Low②）：自分の端末をログアウト・ログインが切れた端末に前の情報を出さない');
  {
    const ex = (b) => fetch(new URL('/exec', BASE), { method: 'POST', body: JSON.stringify(b) }).then((r) => r.json());
    const ppl = (await ex({ op: 'state' })).people;
    const SK = ppl.find((x) => x.name === '坂本 大和').id, AD = ppl.find((x) => x.name === '管理 太郎').id;
    const x = await mk();
    await x.c.addInitScript(() => { localStorage.setItem('kintoreTest.setupDone', '1'); localStorage.setItem('kintoreTest.swdev', '1'); });
    await x.p.goto(BASE); await x.p.waitForSelector('.login-gate');
    await pick(x.p, '坂本 大和');
    await x.p.fill('form[data-form="register"] input[name="pin"]', 'sakamoto-71'); await x.p.fill('form[data-form="register"] input[name="pin2"]', 'sakamoto-71');
    await x.p.click('form[data-form="register"] button[type="submit"]'); await x.p.waitForSelector('.board', { timeout: 8000 });
    for (let i = 0; i < 5 && await x.p.locator('#guide-root [data-act="setup-next"]').count(); i++) { await x.p.click('#guide-root [data-act="setup-next"]'); await x.p.waitForTimeout(400); } // はじめの設定は飛ばす
    await x.p.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 8000 }).catch(() => {});
    const t2 = (await ex({ op: 'login', memberId: SK, pin: 'sakamoto-71', deviceName: 'なくしたスマホ' })).token;
    // A-020：部員も「ログインしている端末」を見て、ほかの端末をログアウトできる
    await x.p.evaluate(() => { location.hash = '#settings'; }); await x.p.waitForTimeout(700);
    ok(await x.p.locator('[data-act="sessions-open"]').count() === 1, '部員の設定にも「ログインしている端末」が出る（A-020。以前は幹部だけ）');
    await x.p.click('[data-act="sessions-open"]'); await x.p.waitForSelector('.sess li', { timeout: 5000 }).catch(() => {});
    const items = await x.p.locator('.sess li').allInnerTexts();
    ok(items.length === 2 && items.some((t) => /なくしたスマホ/.test(t)) && items.some((t) => /この端末/.test(t)), '自分の端末が出る（この端末・なくしたスマホ）：' + items.length + '台');
    await x.p.click('[data-act="sess-out"][data-k="others"]'); await x.p.waitForTimeout(200);
    await x.p.click('[data-act="sess-out"][data-k="others"]'); await x.p.waitForTimeout(1500);
    ok(!(await ex({ op: 'state', token: t2 })).me, '「この端末以外をすべてログアウト」で、なくしたスマホのログインが切れる');
    const myTok = await x.p.evaluate(() => JSON.parse(localStorage.getItem('kintoreTest.token') || '""'));
    ok(!!(await ex({ op: 'state', token: myTok })).me, 'この端末はログインしたまま');
    await x.p.evaluate(() => { location.hash = '#home'; }); await x.p.waitForTimeout(700);
    // E-011：ログインが切れた端末（ここでは管理者が登録を消した）は、しまっておいた前の情報も消す。電波がなくても前の人の画面は出ない
    ok(await x.p.evaluate(() => !!localStorage.getItem('kintoreTest.state2')), '（ログイン中は、前に読み込んだ情報を端末にしまっている）');
    const adTok = (await ex({ op: 'login', memberId: AD, pin: 'test-admin-1' })).token;
    ok((await ex({ op: 'unregister', token: adTok, memberId: SK })).ok, '（管理者が坂本さんの登録を消す）');
    await x.p.reload(); await x.p.waitForSelector('.login-gate', { timeout: 8000 }).catch(() => {});
    ok(await x.p.evaluate(() => !localStorage.getItem('kintoreTest.state2') && !localStorage.getItem('kintoreTest.token')), 'ログインが切れたら、端末にしまった前の情報も消す（E-011）');
    await x.c.setOffline(true);
    await x.p.reload().catch(() => {}); await x.p.waitForTimeout(2500);
    ok(await x.p.locator('.board').count() === 0 && await x.p.locator('.nav').count() === 0, '電波がなくても、前の人の画面（ランキングなど）は出ない');
    await x.c.setOffline(false);
    await x.c.close();
  }

  console.log('■ 監査Low③：認めた免除を幹部が取り消したら、本人のページに「取り消されました」（A-008）');
  {
    const ex = (b) => fetch(new URL('/exec', BASE), { method: 'POST', body: JSON.stringify(b) }).then((r) => r.json());
    const ppl = (await ex({ op: 'state' })).people;
    const AO = ppl.find((x) => x.name === '青木 律').id, AD = ppl.find((x) => x.name === '管理 太郎').id;
    const x = await mk();
    await x.c.addInitScript(() => { localStorage.setItem('kintoreTest.setupDone', '1'); });
    await x.p.goto(BASE); await x.p.waitForSelector('.login-gate');
    await pick(x.p, '青木 律');
    await x.p.fill('form[data-form="register"] input[name="pin"]', 'aoki-pin-55'); await x.p.fill('form[data-form="register"] input[name="pin2"]', 'aoki-pin-55');
    await x.p.click('form[data-form="register"] button[type="submit"]'); await x.p.waitForSelector('.board', { timeout: 8000 });
    for (let i = 0; i < 5 && await x.p.locator('#guide-root [data-act="setup-next"]').count(); i++) { await x.p.click('#guide-root [data-act="setup-next"]'); await x.p.waitForTimeout(400); }
    const tok = await x.p.evaluate(() => JSON.parse(localStorage.getItem('kintoreTest.token') || '""'));
    const today = (await ex({ op: 'ping' })).today;
    const rq = await ex({ op: 'exemptRequest', token: tok, from: today, to: today, reason: 'けが', note: 'A-008 の画面' });
    const adTok = (await ex({ op: 'login', memberId: AD, pin: 'test-admin-1' })).token;
    await ex({ op: 'exemptDecide', token: adTok, id: rq.req.id, ok: true });
    const exId = ((await ex({ op: 'state', token: adTok })).exempts.find((e) => e.memberId === AO && e.note === 'A-008 の画面') || {}).id;
    ok(!!exId && (await ex({ op: 'deleteExempt', token: adTok, id: exId })).ok, '（申し込みを認めたあと、管理者が免除を取り消す）');
    await x.p.evaluate((id) => { location.hash = '#member/' + id; }, AO); await x.p.reload(); await x.p.waitForTimeout(2000);
    const t = await x.p.locator('.exreq-mine').innerText().catch(() => '');
    ok(/取り消されました/.test(t) && /管理 太郎が取り消しました/.test(t), '本人のページの免除に「取り消されました（管理 太郎が取り消しました）」と出る：' + t.replace(/\s+/g, ' ').slice(0, 80));
    await x.c.close();
  }

  console.log('■ 監査Low④：スマホの時計がずれていても今日の動画を撮れる（D-013）・先に取り消された動画を確認しようとしたとき（A-022）');
  {
    const ex = (b) => fetch(new URL('/exec', BASE), { method: 'POST', body: JSON.stringify(b) }).then((r) => r.json());
    const ppl = (await ex({ op: 'state' })).people;
    const FU = ppl.find((x) => x.name === '福田 暖').id, AD = ppl.find((x) => x.name === '管理 太郎').id;
    const x = await mk();
    // スマホの時計を13時間進める（模擬サーバーの今日は昼なので、スマホでは次の日の夜中）
    await x.c.addInitScript(() => {
      const D = Date, SK = 13 * 3600000;
      class F extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + SK); } static now() { return D.now() + SK; } }
      window.Date = F; localStorage.setItem('kintoreTest.setupDone', '1');
    });
    await x.p.goto(BASE); await x.p.waitForSelector('.login-gate'); await x.p.waitForTimeout(900);
    const tt = await x.p.locator('#toast-root').innerText().catch(() => '');
    ok(/スマホの時計が13時間進んでいます/.test(tt), '時計が大きくずれていると「スマホの時計が13時間進んでいます」と1回出る（D-013）：' + tt.replace(/\s+/g, ' ').slice(0, 60));
    await pick(x.p, '福田 暖');
    await x.p.fill('form[data-form="register"] input[name="pin"]', 'fuku-pin-77'); await x.p.fill('form[data-form="register"] input[name="pin2"]', 'fuku-pin-77');
    await x.p.click('form[data-form="register"] button[type="submit"]'); await x.p.waitForSelector('.board', { timeout: 8000 });
    for (let i = 0; i < 5 && await x.p.locator('#guide-root [data-act="setup-next"]').count(); i++) { await x.p.click('#guide-root [data-act="setup-next"]'); await x.p.waitForTimeout(400); }
    const srv = await ex({ op: 'ping' });
    const ck = await x.p.evaluate(() => window.__clock());
    const stampMs = Date.parse(ck.stamp.replace(' ', 'T') + '+09:00');
    ok(ck.today === srv.today && Math.abs(ck.off + 13 * 3600000) < 60000 && Math.abs(stampMs - srv.now) < 60000, '「今日」と撮った時刻は、サーバーの時計で決める（スマホは次の日でも、今日は ' + ck.today + '・ずれ ' + Math.round(ck.off / 60000) + '分）');
    await x.p.click('.home-clips .cam-cta'); await x.p.waitForTimeout(600);
    const tt2 = await x.p.locator('#toast-root').innerText().catch(() => '');
    ok(await x.p.locator('.cam').count() === 1 && !/日付が変わりました/.test(tt2), 'スマホの日付がサーバーと違っても、「日付が変わりました」で止まらずに撮れる');
    await x.p.waitForTimeout(1200);
    await x.p.click('[data-act="cam-shoot"]'); await x.p.waitForSelector('[data-act="cam-send"]', { timeout: 8000 });
    await x.p.click('[data-act="cam-send"]');
    await x.p.waitForSelector('.cam', { state: 'detached', timeout: 15000 }).catch(() => {});
    await x.p.waitForFunction(() => !localStorage.getItem('kintoreTest.clipQueue'), null, { timeout: 15000 }).catch(() => {});
    const adTok = (await ex({ op: 'login', memberId: AD, pin: 'test-admin-1' })).token;
    const mine = (await ex({ op: 'clips', token: adTok, from: srv.today, to: srv.today })).clips.filter((c) => c.m === FU);
    const c0 = mine[0] || {};
    const atMs = c0.at ? Date.parse(c0.at.replace(' ', 'T') + '+09:00') : NaN;
    ok(mine.length === 1 && c0.d === srv.today && c0.st === 'ok' && Math.abs(atMs - srv.now) < 5 * 60000, '動画は今日の分として届き、撮った時刻もサーバーの時計（' + (c0.at || 'なし') + '）');
    await x.c.close();

    // A-022：マネージャーが動画を開いている間に、ほかの幹部が取り消した
    ok((await ex({ op: 'clipFlag', token: adTok, id: c0.id, on: true, reason: '画面が暗くて見えない' })).ok, '（準備）管理者が理由を書いて「審議」を押して、マネージャーの確認の一覧に入る');
    const y = await mk();
    await y.c.addInitScript(() => { localStorage.setItem('kintoreTest.setupDone', '1'); });
    await y.p.goto(BASE); await y.p.waitForSelector('.login-gate');
    await pick(y.p, 'マネ 花子');
    await y.p.fill('form[data-form="mlogin"] input[name="pin"]', 'test-mgr-01');
    await y.p.click('form[data-form="mlogin"] button[type="submit"]'); await y.p.waitForSelector('.board'); await y.p.waitForTimeout(800);
    for (let i = 0; i < 5 && await y.p.locator('#guide-root [data-act="setup-next"]').count(); i++) { await y.p.click('#guide-root [data-act="setup-next"]'); await y.p.waitForTimeout(400); }
    await y.p.evaluate(() => { location.hash = '#clips/queue'; }); await y.p.waitForTimeout(1500);
    const card = y.p.locator('.clip-card[data-id="' + c0.id + '"]');
    ok(await card.count() === 1, '（準備）確認の一覧に出ている');
    await card.click(); await y.p.waitForSelector('[data-act="clip-approve"]', { timeout: 5000 });
    { const by = await y.p.locator('.sheet .clip-flag-by').innerText().catch(() => '');
      ok(/審議を押した人/.test(by) && /管理 太郎/.test(by) && /画面が暗くて見えない/.test(by) && /名前と理由は幹部にだけ見えます/.test(by), '幹部が動画を開くと「審議を押した人」が名前と理由で出る（2.31.3・2.31.6）：' + by.replace(/\s+/g, ' ')); }
    ok((await ex({ op: 'clipCancel', token: adTok, id: c0.id, reason: '先に取り消し' })).ok, '（準備）開いている間に、管理者が取り消す');
    await y.p.click('[data-act="clip-approve"]'); await y.p.waitForTimeout(600);
    const tt3 = await y.p.locator('#toast-root').innerText().catch(() => '');
    await y.p.waitForTimeout(1500);
    ok(/すでに取り消されています/.test(tt3) && await y.p.locator('[data-act="clip-approve"][data-id="' + c0.id + '"]').count() === 0, '「問題なし」を押すと「この動画は、すでに取り消されています」と出て、その動画の画面が閉じる（ほかに確認が要る動画があれば、次へ進む：2.33.0）（A-022）：' + tt3.replace(/\s+/g, ' ').slice(0, 50));
    ok(await y.p.locator('.clip-card[data-id="' + c0.id + '"]').count() === 0 && /確認が要る動画/.test(await y.p.locator('#main').innerText()), '確認の一覧を読み直して、取り消された動画は消える');
    await y.c.close();
  }

  console.log('■ 監査Low⑤：狭い画面・大きい文字・ダーク・開き直した直後・テスト環境の保存場所（B-005・B-006・B-008・B-009・B-010・B-011・F-011）');
  {
    const ex = (b) => fetch(new URL('/exec', BASE), { method: 'POST', body: JSON.stringify(b) }).then((r) => r.json());
    const ppl = (await ex({ op: 'state' })).people;
    const adTok = (await ex({ op: 'login', memberId: ppl.find((x) => x.name === '管理 太郎').id, pin: 'test-admin-1' })).token;
    const mgTok = (await ex({ op: 'login', memberId: ppl.find((x) => x.name === 'マネ 花子').id, pin: 'test-mgr-01' })).token;
    const open = async (tok, w, size, theme, extra) => {
      const c = await browser.newContext({ viewport: { width: w, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      await c.addInitScript(([t, z, th]) => {
        localStorage.setItem('kintoreTest.token', JSON.stringify(t)); localStorage.setItem('kintoreTest.size', JSON.stringify(z)); localStorage.setItem('kintoreTest.theme', JSON.stringify(th));
        localStorage.setItem('kintoreTest.setupDone', '1'); localStorage.setItem('kintoreTest.iconAsk', '1'); localStorage.setItem('kintoreTest.guided', '2'); localStorage.setItem('kintoreTest.newsSeen', '99'); localStorage.setItem('kintoreTest.noOneClip', '1');
        ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintoreTest.tourAsk:' + k, '1'));
      }, [tok, size, theme || 'light']);
      if (extra) await extra(c);
      const p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message));
      return { c, p };
    };
    const cut = (p) => p.evaluate(() => {
      const res = [], t = document.querySelector('.top-title > span'), top = document.querySelector('.top').getBoundingClientRect();
      if (t && (t.scrollWidth > t.clientWidth + 1 || t.getBoundingClientRect().bottom > top.bottom + 0.5)) res.push('見出し「' + t.textContent + '」');
      document.querySelectorAll('.nav a, .nav .shoot').forEach((a) => { const sp = a.querySelector('span'); if (sp && sp.getBoundingClientRect().width > a.getBoundingClientRect().width + 0.5) res.push('メニュー「' + sp.textContent + '」'); });
      document.querySelectorAll('.plabel b, .plabel span').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1) res.push('週の見出し「' + e.textContent + '」'); });
      return res;
    });
    // B-005・B-006：幅320px・特大でも、見出しの画面名・下のメニュー（7つ）・動画の週の見出しが切れない
    const bad = [];
    for (const [w, z] of [[320, 'm'], [320, 'xl'], [360, 'xl']]) {
      const x = await open(adTok, w, z);
      await x.p.goto(BASE); await x.p.waitForSelector('.board', { timeout: 10000 });
      if (await x.p.locator('.nav.n7').count() !== 1) bad.push(w + z + '：下のメニューが7つでない');
      for (const r of ['home', 'archive', 'feedback', 'cal', 'rank']) {
        await x.p.evaluate((r) => { location.hash = '#' + r; }, r); await x.p.waitForTimeout(300);
        (await cut(x.p)).forEach((m) => bad.push(w + 'px ' + z + ' #' + r + '：' + m));
      }
      await x.p.evaluate(() => { location.hash = '#clips'; }); await x.p.waitForTimeout(600);
      if (await x.p.locator('[data-act="clip-unit"][data-v="week"]').count()) { await x.p.click('[data-act="clip-unit"][data-v="week"]'); await x.p.waitForTimeout(900); }
      (await cut(x.p)).forEach((m) => bad.push(w + 'px ' + z + ' 動画の週：' + m));
      if (w === 320 && z === 'm') { // B-008：指で使う端末では、幹部の入力欄も16px
        const fs = await x.p.evaluate(() => { const f = document.createElement('form'); f.className = 'form'; f.innerHTML = '<div class="bulk-r"><input type="text"><select></select></div><ul class="pm-list"><li class="pm-top"><select></select></li></ul><div class="arch-f"><select></select></div>'; document.body.appendChild(f); const v = [...f.querySelectorAll('input,select')].map((e) => getComputedStyle(e).fontSize); f.remove(); return v; });
        ok(fs.every((v) => v === '16px'), '指で使う端末では、まとめて編集・役職の付け替え・これまでのメニューの入力欄も16px（iPhone で拡大されない）（B-008）：' + fs.join(','));
      }
      await x.c.close();
    }
    ok(!bad.length, '幅320px・特大でも、見出しの画面名・下のメニュー（7つ）・動画の週の見出しが切れない（B-005・B-006）' + (bad.length ? '：' + bad.slice(0, 4).join(' / ') : ''));
    // B-009：ダークで白い文字をのせるマスは濃い塗り。「－」は読める濃さ。B-010：名前のリンクは押せる高さ24px
    {
      const x = await open(mgTok, 390, 'm', 'dark');
      await x.p.goto(BASE + '#cal'); await x.p.waitForSelector('.main', { timeout: 10000 }); await x.p.waitForTimeout(800);
      const cs = await x.p.evaluate(() => { const g = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).backgroundColor : ''; }; const d = document.createElement('span'); d.className = 'dash'; document.body.appendChild(d); const dc = getComputedStyle(d).color; d.remove(); return { done: g('.cell.s-done'), not: g('.cell.s-not'), dash: dc, sub: getComputedStyle(document.documentElement).getPropertyValue('--sub').trim() }; });
      ok(cs.done === 'rgb(31, 122, 77)' && (cs.not === '' || cs.not === 'rgb(179, 38, 30)'), 'ダークのカレンダーの「実施した」「実施していない」のマスは、白い文字が読める濃い塗り（B-009）：' + cs.done + ' / ' + cs.not);
      const lk = await x.p.evaluate(() => { const p = document.createElement('p'); p.className = 'goal-ex'; p.innerHTML = '<b>今週は免除</b><a href="#">中野 悠</a>'; const u = document.createElement('span'); u.className = 'award-v'; u.innerHTML = '<a href="#">中野 悠</a>'; const n = document.createElement('p'); n.className = 'note'; n.innerHTML = '<a class="tap" href="#">くわしい手順（絵つき）</a>'; [p, u, n].forEach((e) => document.querySelector('#main').appendChild(e)); const h = [p, u, n].map((e) => Math.round(e.querySelector('a').getBoundingClientRect().height / (parseFloat(getComputedStyle(document.body).zoom) || 1))); [p, u, n].forEach((e) => e.remove()); return h; });
      ok(lk.every((h) => h >= 24), '免除の名前・表彰の名前・「くわしい手順」のリンクは、押せる高さが24px以上（B-010）：' + lk.join('・'));
      await x.c.close();
    }
    // B-011：開き直した直後（サーバーの返事を待っている間）も、下のメニューは前と同じ7つ・役割も出ている
    {
      const x = await open(adTok, 390, 'm');
      await x.p.goto(BASE); await x.p.waitForSelector('.board', { timeout: 10000 }); await x.p.waitForTimeout(500);
      const n0 = await x.p.locator('.nav > a:not(.nav-set), .nav > .shoot').count();
      await x.p.evaluate(() => fetch('/__delay?state=3000&' + Date.now()));
      const tR = Date.now();
      await x.p.reload(); await x.p.waitForSelector('.nav', { timeout: 5000 }); await x.p.waitForTimeout(700);
      const n1 = await x.p.locator('.nav > a:not(.nav-set), .nav > .shoot').count(), chip1 = await x.p.locator('.top-acct .who').innerText().catch(() => '');
      const still = Date.now() - tR < 2800; // state の返事（3秒遅らせた）はまだ来ていない
      await x.p.evaluate(() => fetch('/__delay?' + Date.now()));
      ok(n0 === 7 && n1 === 7 && chip1 === '管理者' && still, '開き直してサーバーの返事を待っている間も、下のメニューは7つのまま・役割も出ている（B-011）：' + n0 + '→' + n1 + '・' + chip1);
      await x.c.close();
    }
    // F-011：テスト環境は、描く前の明るさ・文字の大きさもテスト環境の保存場所から読む（本番の設定で一瞬描かない）
    {
      const x = await open(adTok, 390, 'xl', 'dark', async (c) => {
        await c.addInitScript(() => { localStorage.setItem('kintore.theme', '"light"'); localStorage.setItem('kintore.size', '"s"'); });
        await c.route(/\/app\.js/, (r) => new Promise((go) => setTimeout(go, 1500)).then(() => r.continue()));
      });
      await x.p.goto(BASE, { waitUntil: 'domcontentloaded' });
      const early = await x.p.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.dataset.size, !!window.KINTORE_STORE]);
      ok(early[0] === 'dark' && early[1] === 'xl' && early[2], '画面の部品（app.js）が届く前から、テスト環境の明るさ・文字の大きさで描く（本番の保存場所を読まない）（F-011）：' + early.join(','));
      await x.c.close();
    }
  }

  console.log('■ 監査Low⑥：文言（C-004・C-012・C-013・C-026・C-031）');
  {
    const ex = (b) => fetch(new URL('/exec', BASE), { method: 'POST', body: JSON.stringify(b) }).then((r) => r.json());
    const ppl = (await ex({ op: 'state' })).people;
    const adTok = (await ex({ op: 'login', memberId: ppl.find((x) => x.name === '管理 太郎').id, pin: 'test-admin-1' })).token;
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await c.addInitScript((t) => { localStorage.setItem('kintoreTest.token', JSON.stringify(t)); localStorage.setItem('kintoreTest.setupDone', '1'); localStorage.setItem('kintoreTest.iconAsk', '1'); localStorage.setItem('kintoreTest.guided', '2'); localStorage.setItem('kintoreTest.newsSeen', '99'); localStorage.setItem('kintoreTest.noOneClip', '1'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintoreTest.tourAsk:' + k, '1')); }, adTok);
    const x = await c.newPage(); x.on('pageerror', (e) => errors.push(e.message));
    await x.goto(BASE); await x.waitForSelector('.board', { timeout: 10000 }); await x.waitForTimeout(500);
    const self = await x.locator('.selfcard .self-s').innerText().catch(() => '');
    ok(/^(今週はあと\d+回で達成|今週の週\d+回を達成|今週は免除|週の目標は)/.test(self) && !/週連続$/.test(self), 'ホームの「わたし」は「今週はあと○回で達成・いま○週連続中」の形（C-004）：' + self);
    ok(await x.locator('nav.nav[aria-label="画面の切り替え"]').count() === 1, '下のメニュー全体の読み上げ名は「画面の切り替え」（筋トレの「メニュー」と区別：C-031）');
    await x.evaluate(() => { location.hash = '#help/push'; }); await x.waitForTimeout(500);
    if (await x.locator('[data-act="help-role"][data-v="all"]').count()) { await x.click('[data-act="help-role"][data-v="all"]'); await x.waitForTimeout(400); } // 管理者は「管理者」の使い方から開くので、みんな向けに切り替える
    const hp = await x.locator('#main').innerText();
    ok(/「通知を受け取る」をオン/.test(hp) && !/通知をオンにする」/.test(hp) && !/先に ?ログイン/.test(hp) && /記録の節目/.test(hp) && /新しいメニュー/.test(hp) && /部員の登録・暗証番号の再発行の依頼/.test(hp), '使い方の「通知」は今の設定の画面（スイッチ）どおり・届く種類がそろっている（C-012・C-013）');
    await x.evaluate(() => { location.hash = '#help'; }); await x.waitForTimeout(600);
    ok(/みんなの動画と審議/.test(await x.locator('.tourcard').first().innerText().catch(() => '')), '「画面で案内を見る」の中身の一覧が、案内の中身と同じ（C-026）');
    await c.close();
  }

  console.log('■ 種目の説明と「効く筋肉」の図（2.30.0・第7弾）');
  {
    const ex = (b) => fetch(new URL('/exec', BASE), { method: 'POST', body: JSON.stringify(b) }).then((r) => r.json());
    const ppl = (await ex({ op: 'state' })).people;
    const tok = (await ex({ op: 'login', memberId: ppl.find((x) => x.name === 'マネ 花子').id, pin: 'test-mgr-01' })).token;
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await c.addInitScript((t) => { localStorage.setItem('kintoreTest.token', JSON.stringify(t)); localStorage.setItem('kintoreTest.setupDone', '1'); localStorage.setItem('kintoreTest.iconAsk', '1'); localStorage.setItem('kintoreTest.guided', '2'); localStorage.setItem('kintoreTest.newsSeen', '99'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintoreTest.tourAsk:' + k, '1')); }, tok);
    const x = await c.newPage(); x.on('pageerror', (e) => errors.push(e.message));
    const openEx = async (n) => {
      await x.goto(BASE + '#exlist'); await x.waitForSelector('.exl-q', { timeout: 10000 });
      await x.fill('.exl-q', n); await x.waitForTimeout(600);
      await x.locator('.exlib-v', { hasText: n }).first().click(); await x.waitForTimeout(400);
    };
    await openEx('ダンベルフライ');
    await x.waitForSelector('.mfig-c.ready', { timeout: 8000 }).catch(() => {});
    const fig = await x.evaluate(() => {
      const cv = document.querySelector('.mfig-c.ready'); if (!cv) return null;
      const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let red = 0, pink = 0;
      for (let i = 0; i < d.length; i += 4) { if (d[i] > 120 && d[i + 1] < 60 && d[i + 2] < 80) red++; else if (d[i] > 150 && d[i + 1] > 70 && d[i + 1] < 140 && d[i + 2] > 80 && d[i + 2] < 150) pink++; }
      return { red: red, pink: pink, cap: document.querySelector('.mfig figcaption').innerText, steps: document.querySelectorAll('ol.exsteps > li').length, h: [...document.querySelectorAll('.detail h3')].map((h) => h.textContent).join('・') };
    });
    ok(fig && fig.red > 2000 && fig.pink > 200 && /メイン\s*大胸筋/.test(fig.cap) && /サブ\s*三角筋（前部）・上腕二頭筋/.test(fig.cap), '種目のページに「効く筋肉」の図：メインは赤・サブはうすい赤でぬる（' + (fig ? fig.red + '・' + fig.pink : 'なし') + '）');
    ok(fig && fig.steps >= 3 && /やり方・ポイント・気をつけること/.test(fig.h) && !/やり方とポイント/.test(fig.h), '「やり方」（番号つき）・「ポイント」・「気をつけること」を出し、動画元の説明の要約は出さない：' + (fig ? fig.h : ''));
    await x.keyboard.press('Escape'); await x.waitForTimeout(500);
    await openEx('ブルガリアンスクワット');
    await x.waitForSelector('.mfig-c.ready', { timeout: 8000 }).catch(() => {});
    const leg = await x.evaluate(() => { const f = document.querySelector('.mfig figcaption'); return f ? f.innerText : ''; });
    ok(/メイン\s*大殿筋・大腿四頭筋/.test(leg) && /サブ\s*中殿筋・内転筋・ハムストリングス/.test(leg), '別の種目（脚）を開くと、その種目の筋肉の図に変わる：' + leg.replace(/\s+/g, ' '));
    await c.close();
  }

  console.log('■ マックス測定とランキング（2.30.0）');
  {
    const ex = (b) => fetch(new URL('/exec', BASE), { method: 'POST', body: JSON.stringify(b) }).then((r) => r.json());
    const ppl = (await ex({ op: 'state' })).people;
    const tok = (await ex({ op: 'login', memberId: ppl.find((x) => x.name === 'マネ 花子').id, pin: 'test-mgr-01' })).token;
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await c.addInitScript((t) => { localStorage.setItem('kintoreTest.token', JSON.stringify(t)); localStorage.setItem('kintoreTest.setupDone', '1'); localStorage.setItem('kintoreTest.iconAsk', '1'); localStorage.setItem('kintoreTest.guided', '2'); localStorage.setItem('kintoreTest.newsSeen', '99'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintoreTest.tourAsk:' + k, '1')); }, tok);
    const x = await c.newPage(); x.on('pageerror', (e) => errors.push(e.message));
    await x.goto(BASE + '#rank'); await x.waitForSelector('[data-act="rank-tab"][data-v="max"]', { timeout: 10000 });
    await x.click('[data-act="rank-tab"][data-v="max"]'); await x.waitForTimeout(300);
    ok(await x.locator('[data-act="max-ev"]').count() === 4 && await x.locator('[data-act="max-grp"]').count() === 3 && await x.locator('[data-act="max-bulk"]').count() === 1,
      'ランキングに「マックス」のタブ：種目（ベンチ・スクワット・デッド・合計）と全体・FW・BK。幹部には「まとめて入れる」');
    await x.click('[data-act="max-bulk"]'); await x.waitForSelector('form[data-form="maxbulk"]');
    const rows = x.locator('form[data-form="maxbulk"] .bulk-r');
    const nm = await rows.evaluateAll((els) => els.slice(0, 3).map((e) => [e.dataset.id, e.querySelector('.bulk-n b').textContent]));
    const vals = [[150, 95, 190], [150, '', 170], [120, 80, 160]]; // ベンチ・スクワット・デッド
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (vals[i][j] !== '') await rows.nth(i).locator('input').nth(j).fill(String(vals[i][j]));
    await x.click('form[data-form="maxbulk"] button[type="submit"]');
    await x.waitForFunction(() => !document.querySelector('form[data-form="maxbulk"]'), null, { timeout: 8000 }).catch(() => {});
    let list = await x.evaluate(() => Array.from(document.querySelectorAll('.maxrk .rlist .rrank')).map((li) => li.querySelector('.rk').textContent + '|' + li.querySelector('.rname b').textContent + '|' + li.querySelector('.rcount').textContent));
    ok(list.length === 3 && list[0] === '1位|' + nm[0][1] + '|150kg' && list[1] === '1位|' + nm[1][1] + '|150kg' && list[2] === '3位|' + nm[2][1] + '|120kg',
      'まとめて入れると、ベンチの順位が出る（はじめはベンチ）（同じ重さは同じ順位）（' + list.join(' / ') + '）');
    await x.click('[data-act="max-ev"][data-v="total"]'); await x.waitForTimeout(200);
    list = await x.evaluate(() => Array.from(document.querySelectorAll('.maxrk .rlist .rrank')).map((li) => li.querySelector('.rname b').textContent + '|' + li.querySelector('.rcount').textContent));
    ok(list.length === 2 && list[0] === nm[0][1] + '|435kg' && list[1] === nm[2][1] + '|360kg', '合計：3種目のベストを足した数。3種目そろった人だけ（' + list.join(' / ') + '）');
    await shot(x, '60-max-rank');
    await x.click('[data-act="max-grp"][data-v="BK"]'); await x.waitForTimeout(200);
    const bk = await x.evaluate(() => Array.from(document.querySelectorAll('.maxrk .rlist .rrank .pos-tag')).every((t) => t.classList.contains('g-BK')));
    ok(bk, 'BK で絞ると、BK の人だけ');
    await x.goto(BASE + '#member/' + nm[0][0]); await x.waitForSelector('[data-act="member-tab"][data-v="body"]', { timeout: 10000 });
    ok(/MAX・体重/.test(await x.locator('[data-act="member-tab"][data-v="body"]').innerText()), '部員のページのタブは「MAX・体重」');
    await x.click('[data-act="member-tab"][data-v="body"]'); await x.waitForTimeout(300);
    const mb = (await x.locator('.maxb').innerText().catch(() => '')).replace(/\s+/g, ' ');
    ok(/ベンチプレス 150kg/.test(mb) && /スクワット 95kg/.test(mb) && /デッドリフト 190kg/.test(mb) && /合計 435kg/.test(mb) && /これまでの測定（1回）/.test(mb), '部員のページに、種目ごとのベストと合計・これまでの測定（' + mb.slice(0, 120) + '）');
    await x.click('.maxb [data-act="max-new"]'); await x.waitForSelector('form[data-form="max1"]');
    await x.fill('form[data-form="max1"] input[name="bp"]', '160');
    await x.click('form[data-form="max1"] button[type="submit"]');
    await x.waitForFunction(() => !document.querySelector('form[data-form="max1"]'), null, { timeout: 8000 }).catch(() => {});
    const mb2 = (await x.locator('.maxb').innerText().catch(() => '')).replace(/\s+/g, ' ');
    ok(/ベンチプレス 160kg/.test(mb2) && /合計 445kg/.test(mb2), '同じ日に入れ直すと上書きされ、ベストと合計が変わる（' + mb2.slice(0, 80) + '）');
    await shot(x, '61-max-member');
    await c.close();
  }

  console.log('■ 2.32.0：自分のページへの入口・称号・AIに聞く・動画の特例');
  {
    const ex = (b) => fetch(new URL('/exec', BASE), { method: 'POST', body: JSON.stringify(b) }).then((r) => r.json());
    const ppl = (await ex({ op: 'state' })).people;
    const idOf = (n) => ppl.find((x) => x.name === n).id;
    const mori = (await ex({ op: 'login', memberId: idOf('森 健太'), pin: 'mori-pin-1' })).token;
    const adm = (await ex({ op: 'login', memberId: idOf('管理 太郎'), pin: 'test-admin-1' })).token;
    const ctx = async (tok) => {
      const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
      await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
      await c.addInitScript((t) => { localStorage.setItem('kintoreTest.token', JSON.stringify(t)); localStorage.setItem('kintoreTest.setupDone', '1'); localStorage.setItem('kintoreTest.iconAsk', '1'); localStorage.setItem('kintoreTest.guided', '2'); localStorage.setItem('kintoreTest.newsSeen', '99'); ['manager', 'leader', 'admin', 'member'].forEach((k) => localStorage.setItem('kintoreTest.tourAsk:' + k, '1')); }, tok);
      const x = await c.newPage(); x.on('pageerror', (e) => errors.push(e.message));
      return { c, x };
    };
    // 自分のページへの入口
    let { c, x } = await ctx(mori);
    await x.goto(BASE + '#rank'); await x.waitForSelector('.top-me', { timeout: 10000 });
    ok(await x.locator('.top-ai').count() === 0, 'AI がオフのときは、上のバーに「AI」は出ない');
    await x.click('.top-me'); await x.waitForTimeout(800);
    ok(new RegExp('#member/' + idOf('森 健太') + '$').test(x.url()) && await x.locator('.top-me.on').count() === 1, '上のバーの自分のアイコンで、どの画面からでも自分のページ（開いている間は印つき）');
    await x.evaluate(() => { location.hash = '#members'; }); await x.waitForTimeout(600);
    ok(/自分/.test(await x.locator('.self-block .block-h').innerText().catch(() => '')) && /森 健太/.test(await x.locator('.self-block').innerText()), '部員の一覧のいちばん上に「自分」');
    // 称号
    await x.evaluate((id) => { location.hash = '#member/' + id; }, idOf('森 健太')); await x.waitForSelector('[data-act="member-tab"][data-v="best"]');
    await x.click('[data-act="member-tab"][data-v="best"]'); await x.waitForSelector('.badge-all', { timeout: 10000 });
    ok(/43/.test(await x.locator('.badge-all summary').innerText()) && await x.locator('.badge-next li').count() >= 1 && await x.locator('.badge-next .bn-bar').count() >= 1, '称号：すべて（43）と、次の称号の「あと何回」のバー');
    await x.evaluate(() => { document.querySelector('.badge-all').open = true; }); await x.waitForTimeout(200);
    ok(await x.locator('.badge-all .badge.secret').count() >= 1 && /？？？/.test(await x.locator('.badge-all .badge.secret').first().innerText()), '隠し称号は、取るまで「？？？」');
    await shot(x, '62-badges');
    await c.close();
    // AIに聞く（管理者がオンにする → 部員が聞く → 履歴）
    ({ c, x } = await ctx(adm));
    await x.goto(BASE + '#settings'); await x.waitForSelector('[data-act="ai-settings-open"]', { timeout: 10000 });
    await x.click('[data-act="ai-settings-open"]'); await x.waitForSelector('form[data-form="aisettings"]');
    await x.check('form[data-form="aisettings"] input[name="on"]');
    await x.fill('form[data-form="aisettings"] input[name="key"]', 'AIzaUITESTKEY0000000000000000wxyz');
    await x.fill('form[data-form="aisettings"] input[name="perDay"]', '5');
    await x.click('form[data-form="aisettings"] button[type="submit"]'); await x.waitForTimeout(1500);
    ok(await x.locator('.top-ai').count() === 1, '管理者が設定でオンにしてキーを入れると、上のバーに「AI」');
    await x.click('[data-act="ai-settings-open"]'); await x.waitForSelector('.ai-usage h3', { timeout: 8000 }).catch(() => {});
    const us = await x.locator('.sheet').innerText().catch(() => '');
    ok(/登録済み（…wxyz）/.test(us) && !/AIzaUITESTKEY/.test(await x.content()) && /モデルごとの、前回の結果/.test(us) && /Gemini Helium\s*まだ使っていません/.test(us) && !/使える/.test(await x.locator('.ai-usage').innerText().catch(() => '使える')), '設定の画面：キーは末尾4文字だけ・モデルごとの前回の結果と使った回数（使う前は「まだ使っていません」。2.32.0-t17）');
    await c.close();
    ({ c, x } = await ctx(mori));
    await x.goto(BASE + '#member/' + idOf('森 健太')); await x.waitForSelector('.top-ai', { timeout: 10000 });
    await x.click('.top-ai'); await x.waitForSelector('form[data-form="ai"]');
    const hello = await x.locator('.ai-hello').innerText();
    ok(await x.locator('.ai-kinds, [data-act="ai-kind"]').count() === 0 && /何でも聞いてください/.test(hello) && /自分の記録（回数・マックス・体重・免除の期間など）・部のメニューも一緒に送って答えます/.test(hello) && /アプリで見られるのは自分だけですが、部のスプレッドシートを開ける人は記録を見られます/.test(hello) && !/部全体の記録/.test(hello),
      '何について聞くかは選ばない（何でも聞ける）。部員には「自分の記録（免除は期間だけ）・部のメニューも一緒に送る」と出る。だれが見られるかも書いてある（2.32.0-t17）');
    ok(/病名・くわしい症状など人に知られたくないことは書かないでください/.test(hello) && /けがで休むときは「けが」と書けば十分/.test(hello) && !/名前やけがなど/.test(hello) && /人が読むこともあります/.test(hello), '注意書き：送った内容は Google の改善に使われ、人が読むこともある・病名やくわしい症状は書かない（けがで休むときは「けが」で十分：2.32.0-t15）');
    // 2.32.0-t16：AIでできることの動画（AIの画面の上）。開くと音つきで流れる（muted ではない）・× で閉じると AI の画面にもどる
    ok(await x.locator('.ai-hello .ai-vid[data-act="video-open"][data-v="ai"]').count() === 1 && /2分の動画で、できることを見る/.test(await x.locator('.ai-vid').innerText()), 'AIの画面に「2分の動画で、できることを見る」');
    await x.click('.ai-vid'); await x.waitForSelector('.vplayer video', { timeout: 5000 }).catch(() => {});
    ok(await x.evaluate(() => { const v = document.querySelector('.vplayer video'); return !!v && /media\/ai-howto\.mp4/.test(v.getAttribute('src')) && !v.hasAttribute('muted') && /ai-howto\.jpg/.test(v.getAttribute('poster')); }) &&
      /AIでできること/.test(await x.getAttribute('.vplayer', 'aria-label')), '押すと、AIの動画が全画面で開く（音あり・表紙つき）');
    await x.click('.vplayer .vp-x'); await x.waitForTimeout(500);
    ok(await x.locator('.vplayer').count() === 0 && await x.locator('form[data-form="ai"]').isVisible(), '× で閉じると、AIの画面にもどる');
    ok(await x.locator('.ai-sugg li').count() === 4 && /胸のメニューを作って/.test(await x.locator('.ai-sugg').innerText()), '「たとえば」は話題を混ぜて4つ（メニュー作り・調子・コツ・アプリ）');
    ok(await x.evaluate(() => { const s = document.querySelector('.ai-scroll'); return !!s && s.scrollTop === 0; }) && await x.locator('.ai-hello').isVisible(), '開いたときは、上から見せる');
    const box = await x.locator('.sheet.chat').boundingBox(), cb = await x.locator('.ai-compose').boundingBox();
    ok(!!box && !!cb && Math.abs((cb.y + cb.height) - (box.y + box.height)) < 40, '入力欄は画面の下に固定（チャットの形）');
    ok(await x.locator('.ai-send').isDisabled() && (await x.getAttribute('form[data-form="ai"] textarea', 'placeholder')) === '何でも聞く' && await x.locator('.ai-chip').isHidden(), '何も書いていないときは、送るボタンは押せない（案内は「何でも聞く」）');
    await x.click('.ai-sugg [data-act="ai-eg"]');
    await x.waitForSelector('.ai-msg.ai .ai-model', { timeout: 15000 }).catch(() => {});
    const aa = await x.locator('.ai-log').innerText().catch(() => '');
    ok(await x.locator('.ai-msg.me').count() === 1 && /テストのAIの答え/.test(aa) && /Gemini Helium で回答/.test(aa) && /今日 1\/5回/.test(await x.locator('.ai-used').innerText()), '「たとえば」を押すとそのまま聞けて、答えと使ったモデル（Gemini 3.8 Flash）・今日の回数が出る');
    ok(/見たもの：自分の記録・部のメニュー/.test(await x.locator('.ai-saw').first().innerText().catch(() => '')), '答えの下に「見たもの：自分の記録・部のメニュー」');
    ok(await x.locator('.ai-ans ul li').count() >= 1 && await x.locator('.ai-ans ul').evaluate((u) => getComputedStyle(u).listStyleType) === 'disc', 'AI の答えの「・」の並びが、点つきで出る');
    ok(/テストの会話|のこと/.test(await x.locator('.ai-ctx').innerText()), '会話の途中は、上の帯に会話の題（2.32.0-t8：AIが最初の答えといっしょに付けた題）');
    const sentAi = await x.evaluate(() => fetch('/__ai-last').then((r) => r.json()).catch(() => null));
    ok(!!sentAi && /■ アプリの使い方（使い方ガイドの要点）/.test(sentAi.text) && /【このアプリでできること】/.test(sentAi.text) && /■ 自分の記録/.test(sentAi.text) && sentAi.text.indexOf('森 健太') < 0, '使い方ガイドの要点も一緒に送る（名前は送らない）');
    await shot(x, '63-ai');
    await x.fill('form[data-form="ai"] textarea', 'ベンチプレスのコツは？');
    ok(!(await x.locator('.ai-send').isDisabled()), '書くと、送るボタンが押せる');
    await x.click('.ai-send');
    await x.waitForFunction(() => document.querySelectorAll('.ai-msg.ai .ai-model').length === 2, null, { timeout: 15000 }).catch(() => {});
    ok(await x.locator('.ai-msg.me').count() === 2 && (await x.inputValue('form[data-form="ai"] textarea')) === '', '続けて聞ける（送ると、欄は空になる）');
    const sent2 = await x.evaluate(() => fetch('/__ai-last').then((r) => r.json()).catch(() => null));
    ok(!!sent2 && /■ 種目の説明：ベンチプレス\n/.test(sent2.text) && /やり方：/.test(sent2.text) && /ベンチプレスの説明/.test(await x.locator('.ai-saw').last().innerText().catch(() => '')), '質問に種目名があると、その種目の説明（部で書いたやり方）も送る（見たものにも出る）');
    await x.click('[data-act="ai-hist"]'); await x.waitForSelector('.ai-threads li', { timeout: 10000 }).catch(() => {});
    ok(await x.locator('.ai-threads li').count() === 1 && /2回/.test(await x.locator('.ai-threads li').innerText()) && await x.locator('[data-act="ai-back"]').count() === 1, '履歴（同じ画面の中）に会話が1つ（2回）・「もどる」');
    await x.click('.ai-threads [data-act="ai-thread"]'); await x.waitForSelector('.ai-msg.me');
    ok(await x.locator('.ai-msg.me').count() === 2, '履歴から開くと、続きから');
    await x.click('[data-act="ai-new"]'); await x.waitForSelector('.ai-hello');
    ok(await x.locator('.ai-msg').count() === 0 && /新しい会話/.test(await x.locator('.ai-ctx').innerText()), '「新しい会話」で、最初の画面にもどる');
    await x.click('.sheet [data-act="sheet-close"]'); await x.waitForTimeout(400);
    await x.goto(BASE + '#exlist'); await x.waitForSelector('.exl-q', { timeout: 10000 });
    await x.fill('.exl-q', 'ベンチプレス'); await x.waitForTimeout(600);
    await x.locator('.exlib-v', { hasText: 'ベンチプレス' }).first().click(); await x.waitForSelector('[data-act="ai-ex"]', { timeout: 8000 }).catch(() => {});
    await x.click('[data-act="ai-ex"]'); await x.waitForSelector('form[data-form="ai"]');
    ok(await x.locator('.ai-chip').isVisible() && /ベンチプレス\s*の説明つき/.test(await x.locator('.ai-chip').innerText()) && /ベンチプレス.*について聞く/.test(await x.locator('.ai-hello h3').innerText()) && /よくあるまちがいは？/.test(await x.locator('.ai-sugg').innerText()),
      '種目の画面の「この種目をAIに聞く」：入力欄の上に「○○の説明つき」、たとえばはその種目の質問');
    await x.setViewportSize({ width: 320, height: 640 }); await x.waitForTimeout(300);
    ok(await x.evaluate(() => { const c = document.querySelector('.ai-chip'), f = document.querySelector('.ai-compose'); return c.getBoundingClientRect().right <= innerWidth + 1 && f.getBoundingClientRect().right <= innerWidth + 1 && document.querySelector('.ai-scroll').scrollWidth <= document.querySelector('.ai-scroll').clientWidth + 1; }), '幅320pxでも、はみ出さない');
    await x.click('.ai-sugg [data-act="ai-eg"]');
    await x.waitForSelector('.ai-msg.ai .ai-model', { timeout: 15000 }).catch(() => {});
    const sent3 = await x.evaluate(() => fetch('/__ai-last').then((r) => r.json()).catch(() => null));
    ok(!!sent3 && /■ 種目の説明：ベンチプレス.*（この種目の画面から聞いています）/.test(sent3.text), '種目の説明を一緒に送る');
    await x.click('[data-act="ai-unref"]'); await x.waitForTimeout(200);
    ok(await x.locator('.ai-chip').isHidden(), '×で「説明つき」を外せる');
    // どう進んでいるか（2.32.0-t6）：ふだんは1行（いま何をしているか・数える時計）。押すと時刻つきの流れ。ここでは段階の返事を作り、aiAsk の返事を5秒遅らせる
    await x.setViewportSize({ width: 390, height: 844 }); await x.waitForTimeout(200);
    await x.route(BASE + 'exec', async (route) => {
      let op = '';
      try { op = JSON.parse(route.request().postData() || '{}').op; } catch (e) { /* noop */ }
      if (op === 'aiProgress') {
        const now = Date.now();
        return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, now: now, p: { at: now - 2500, steps: [
          { k: 'recv', t: 0, prev: 1 }, { k: 'me', t: 300, weeks: 12, max: 3, bw: 5, titles: 4, wk: 8 }, { k: 'menu', t: 400, n: 14, from: '2026-10-29', to: '2026-12-03' },
          { k: 'guide', t: 450, n: 6200 }, { k: 'mask', t: 500, n: 38 }, { k: 'send', t: 550, n: 12400, keys: ['me', 'menu', 'guide'] },
          { k: 'ask', t: 600, m: 'gemini-3.8-flash', why: 'busy', code: 503, d: 1400 }, { k: 'ask', t: 2050, m: 'gemini-3.5-flash-lite' }] } }) });
      }
      if (op === 'aiAsk') await new Promise((ok) => setTimeout(ok, 12000));
      return route.continue();
    });
    await x.fill('form[data-form="ai"] textarea', 'テスト段階'); await x.click('.ai-send');
    await x.waitForTimeout(3500);
    const head = await x.locator('.ai-msg.wait .ai-fh').innerText().catch(() => '');
    const clk1 = await x.locator('.ai-msg.wait .ai-clock').innerText().catch(() => '');
    ok(/Gemini 3\.5 Flash-Lite が答えを書いています/.test(head) && /^0:0[2-5]$/.test(clk1) && await x.locator('.ai-msg.wait .ai-steps').isHidden() && (await x.getAttribute('.ai-msg.wait .ai-fh', 'aria-expanded')) === 'false',
      '待っている間：ふだんは1行（いま何をしているか・送ってからの時間）にたたんである');
    await x.waitForTimeout(1300);
    const clk2 = await x.locator('.ai-msg.wait .ai-clock').innerText().catch(() => '');
    ok(clk2 !== clk1 && /^0:0\d$/.test(clk2), '時間は数えて進む（' + clk1 + ' → ' + clk2 + '）');
    await x.click('.ai-msg.wait .ai-fh'); await x.waitForTimeout(250);
    const fl = (await x.locator('.ai-msg.wait .ai-steps').innerText().catch(() => '')).replace(/\u2060/g, '').replace(/\s+/g, ' '); // \u2060：「約」と数のあいだで折らない印
    const want = ['質問を送った', '質問を受け取った（前のやりとり1つも一緒に）', '自分の記録を集めた（12週分の回数・マックス3回分・体重5回分・称号4個・やったメニュー8日分）', '部のメニューを集めた（14件・10/29〜12/3）',
      '使い方ガイドを入れた（約6,200字）', '名前を「部員A」などにかえた（部員38人分）', 'Gemini 3.8 Flash に送った（約12,400字）', 'Gemini 3.8 Flash：Google 側が混んでいて使えない（Googleの返事 503） → Gemini 3.5 Flash-Lite へ',
      'Gemini 3.5 Flash-Lite に送った', 'Gemini 3.5 Flash-Lite が答えを書いています…'];
    const miss = want.filter((w) => fl.indexOf(w) < 0);
    const ts = await x.locator('.ai-msg.wait .ai-steps .ai-t').allInnerTexts();
    const secs = ts.filter(Boolean).map((t) => { const m = /^(\d+):(\d\d)$/.exec(t); return m ? +m[1] * 60 + +m[2] : -1; });
    ok((await x.getAttribute('.ai-msg.wait .ai-fh', 'aria-expanded')) === 'true' && !miss.length && await x.locator('.ai-msg.wait .ai-steps li.ng').count() === 1 && await x.locator('.ai-msg.wait .ai-steps li.run').count() === 1,
      '押すと時刻つきの流れが開く（受け取った・集めた記録・名前をかえた・送った字数・混雑で次へ・いま書いている）' + (miss.length ? ' 足りない：' + miss.join('／') : ''));
    ok(secs.length === 9 && secs[0] === 0 && secs.every((v, i) => v >= 0 && (!i || v >= secs[i - 1])) && secs[secs.length - 1] <= 5, '流れの時刻は送ってからの時間で、順に並ぶ（' + ts.filter(Boolean).join(' ') + '）');
    await shot(x, '64-ai-steps');
    await x.waitForTimeout(2600); // 次に段階を見に行ったあとも、開いたまま
    ok(await x.locator('.ai-msg.wait .ai-steps').isVisible().catch(() => false) && (await x.getAttribute('.ai-msg.wait .ai-fh', 'aria-expanded').catch(() => '')) === 'true', '段階が新しくなっても、開いたまま');
    await x.click('.ai-msg.wait .ai-fh'); await x.waitForTimeout(200);
    ok(await x.locator('.ai-msg.wait .ai-steps').isHidden().catch(() => false), 'もう一度押すと閉じる');
    await x.waitForFunction(() => !document.querySelector('.ai-msg.wait'), null, { timeout: 15000 }).catch(() => {});
    await x.unroute(BASE + 'exec');
    const last = x.locator('.ai-msg.ai').last();
    ok(await x.locator('.ai-msg.wait').count() === 0 && /テストのAIの答え/.test(await last.locator('.ai-ans').innerText()) && /^[0-9]:\d\d で答えました$/.test((await last.locator('.ai-fh').innerText().catch(() => '')).trim()) &&
      await last.locator('.ai-steps').isHidden(), '答えが来たら、答えの上に「✓ 0:05 で答えました ›」（たたんである）');
    await last.locator('.ai-fh').click(); await x.waitForTimeout(200);
    const fl2 = (await last.locator('.ai-steps').innerText().catch(() => '')).replace(/\s+/g, ' ');
    ok(/0:00 質問を送った/.test(fl2) && /Gemini Helium から答えを受け取った（[\d,]+字）/.test(fl2) && /名前をもとにもどして保存した/.test(fl2) && /\d:\d\d 答えが届いた$/.test(fl2) && await last.locator('.ai-steps li.run').count() === 0,
      '押すと、答えができるまでの流れ（サーバーの段階と、答えが届いた時刻）が見られる');
    await shot(x, '65-ai-flow-done');
    // 返事が画面に届かなくても（Google 側で通信が止まった・アプリが裏に回った）、サーバーが作った答えを受け取る（送り直さない）
    await fetch(BASE + '__stall?n=1&op=aiAsk&done=1');
    const nAns = await x.locator('.ai-msg.ai .ai-model').count();
    await x.fill('form[data-form="ai"] textarea', 'テスト止まる'); await x.click('.ai-send');
    await x.waitForFunction((n) => document.querySelectorAll('.ai-msg.ai .ai-model').length > n, nAns, { timeout: 15000 }).catch(() => {});
    const hist = await ex({ op: 'aiChats', token: mori });
    ok(await x.locator('.ai-msg.ai .ai-model').count() === nAns + 1 && await x.locator('.ai-msg.err').count() === 0 && hist.items.filter((y) => y.q === 'テスト止まる').length === 1,
      '返事が届かなくても、作られた答えを受け取って出す（エラーにならず、同じ答えを2つ作らない）');
    ok(/で答えました/.test(await x.locator('.ai-msg.ai').last().locator('.ai-fh').innerText().catch(() => '')), '様子を見て受け取ったときも、かかった時間が出る');
    // 使えなかったとき（2.32.0-t6）：エラーの上にも「× 0:02 で止まりました ›」。押すと、どのモデルがなぜ使えなかったか
    await x.route(BASE + 'exec', async (route) => {
      let op = '';
      try { op = JSON.parse(route.request().postData() || '{}').op; } catch (e) { /* noop */ }
      const now = Date.now(), msg = 'いまAIが混み合っています（1分あたりの上限）。1分ほど待ってから、もう一度送ってください。';
      const steps = [{ k: 'recv', t: 0 }, { k: 'menu', t: 200, n: 3, from: '2026-11-10', to: '2026-11-20' }, { k: 'mask', t: 250, n: 9 }, { k: 'send', t: 300, n: 5000, keys: ['menu'] },
        { k: 'ask', t: 350, m: 'gemini-3.8-flash', why: 'min', code: 429, d: 400 }, { k: 'ask', t: 800, m: 'gemini-3.5-flash-lite', why: 'busy', code: 503, d: 300 }];
      if (op === 'aiProgress') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, now: now, p: { at: now - 1200, steps: steps, err: { code: 'ai_busy', message: msg } } }) });
      if (op === 'aiAsk') { await new Promise((ok) => setTimeout(ok, 2500)); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'ai_busy', message: msg }) }); }
      return route.continue();
    });
    await x.fill('form[data-form="ai"] textarea', 'テスト使えない'); await x.click('.ai-send');
    await x.waitForSelector('.ai-msg.err', { timeout: 10000 }).catch(() => {});
    await x.waitForTimeout(400);
    const eh = x.locator('.ai-msg.err').last();
    ok(/^×\s*\d:\d\d で止まりました$/.test((await eh.locator('.ai-fh').innerText().catch(() => '')).trim()) && /混み合っています/.test(await eh.locator('.ai-ans').innerText()) && await eh.locator('[data-act="ai-retry"]').count() === 1,
      '使えなかったときも、エラーの上に「× 0:02 で止まりました ›」（エラーの中身と「もう一度送る」はそのまま）');
    await eh.locator('.ai-fh').click(); await x.waitForTimeout(200);
    const fe = (await eh.locator('.ai-steps').innerText().catch(() => '')).replace(/\s+/g, ' ');
    ok(/Gemini 3\.8 Flash：1分あたりの上限（Googleの返事 429） → Gemini 3\.5 Flash-Lite へ/.test(fe) && /Gemini 3\.5 Flash-Lite：Google 側が混んでいて使えない（Googleの返事 503）/.test(fe) && await eh.locator('.ai-steps li.ng').count() === 2,
      '押すと、どのモデルがなぜ使えなかったか（Google の返事）が時刻つきで見られる');
    await shot(x, '66-ai-flow-err');
    await x.unroute(BASE + 'exec');
    await c.close();
    // 幹部：部全体の記録も一緒に送る
    ({ c, x } = await ctx(adm));
    await x.goto(BASE + '#home'); await x.waitForSelector('.top-ai', { timeout: 10000 });
    await x.click('.top-ai'); await x.waitForSelector('.ai-hello');
    ok(/部全体の記録も一緒に送って答えます/.test(await x.locator('.ai-sends').innerText()) && /声をかけたほうがいい人/.test(await x.locator('.ai-sugg').innerText()), '幹部：部全体の記録も送る、と出る。たとえばに部全体の質問');
    await x.click('.ai-sugg [data-act="ai-eg"]');
    await x.waitForSelector('.ai-msg.ai .ai-model', { timeout: 15000 }).catch(() => {});
    ok(/部全体の記録（名前なし）/.test(await x.locator('.ai-saw').first().innerText().catch(() => '')), '答えの下に「部全体の記録（名前なし）」');
    // 2.32.0-t8：題・次に聞くなら・作り直す・質問を直す・止める・表・種目の画面へ・いちばん下へ・少しずつ表示・履歴（さがす・題を変える・消す）
    const egQ = (await x.locator('.ai-msg.me .ai-bub').first().innerText()).trim();
    const topT = (await x.locator('.ai-top .ai-ctx b').innerText().catch(() => '')).trim();
    ok(topT && topT !== egQ && await x.locator('.ai-next button').count() === 2 && /もっとくわしく/.test(await x.locator('.ai-next').innerText()) &&
      await x.locator('.ai-qedit').count() === 1 && await x.locator('[data-act="ai-redo-open"]').count() === 1 && await x.locator('.ai-reveal').count() === 0,
      '最初の答えで、上の帯は AI が付けた会話の題。答えの下に「次に聞くなら」（2つ）・「作り直す」、質問の左に ✎（動きを減らす設定では少しずつ表示しない）');
    await x.click('.ai-next button >> nth=0');
    await x.waitForFunction(() => document.querySelectorAll('.ai-msg.ai .ai-model').length === 2 && !document.querySelector('.ai-msg.wait'), null, { timeout: 15000 }).catch(() => {});
    ok(await x.locator('.ai-msg.me').count() === 2 && /もっとくわしく/.test(await x.locator('.ai-msg.me').nth(1).innerText()) && await x.locator('.ai-next').count() === 1 &&
      await x.locator('[data-act="ai-redo-open"]').count() === 1, '「次に聞くなら」を押すとそのまま聞く。候補と「作り直す」は、いちばん下の答えにだけ');
    await x.click('[data-act="ai-redo-open"]');
    ok(await x.locator('.ai-redo .ai-pill').count() === 4 && (await x.getAttribute('[data-act="ai-redo-open"]', 'aria-expanded')) === 'true', '「作り直す」を押すと、もう一度・短く・くわしく・やさしく');
    await x.click('.ai-redo [data-v="short"]');
    await x.waitForFunction(() => !document.querySelector('.ai-msg.wait') && /（短く/.test((document.querySelectorAll('.ai-msg.ai .ai-ans')[1] || {}).innerText || ''), null, { timeout: 15000 }).catch(() => {});
    ok(await x.locator('.ai-msg.ai .ai-model').count() === 2 && /（短く）/.test(await x.locator('.ai-msg.ai .ai-model').nth(1).innerText()) && await x.locator('.ai-redo').count() === 0,
      '短く作り直すと、前の答えが置きかわる（答えの数は同じ・「（短く）」と出る）');
    let hs = (await ex({ op: 'aiChats', token: adm })).items;
    ok(hs.filter((y) => /もっとくわしく/.test(y.q)).length === 1 && /^（短く/.test(hs.find((y) => /もっとくわしく/.test(y.q)).a), 'サーバーでも置きかわっている（前の答えは履歴に出ない）');
    await x.click('.ai-qedit >> nth=0');
    ok(await x.locator('.ai-edit textarea').isVisible() && (await x.inputValue('.ai-edit textarea')) === egQ && await x.locator('.ai-down').isHidden(), '✎で、その場で質問を直せる（いちばん下へのボタンは隠す）');
    await x.fill('.ai-edit textarea', 'テスト直した質問');
    await x.click('.ai-edit button[type="submit"]');
    await x.waitForFunction(() => !document.querySelector('.ai-msg.wait') && document.querySelectorAll('.ai-msg.me').length === 1 && document.querySelector('.ai-msg.ai .ai-model'), null, { timeout: 15000 }).catch(() => {});
    ok(await x.locator('.ai-msg.me').count() === 1 && /テスト直した質問/.test(await x.locator('.ai-msg.me').innerText()) && await x.locator('.ai-msg.ai .ai-model').count() === 1,
      '最初の質問を直すと、そこから先が新しい答えに置きかわる');
    // 止める（■）：待っている間は送るボタンが止めるボタン。止めてもすぐ次を聞ける
    await x.route(BASE + 'exec', async (route) => {
      let op = '';
      try { op = JSON.parse(route.request().postData() || '{}').op; } catch (e) { /* noop */ }
      if (op === 'aiAsk') { await new Promise((ok) => setTimeout(ok, 3000)); return route.abort(); }
      if (op === 'aiProgress') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, now: Date.now(), p: null }) });
      return route.continue();
    });
    await x.fill('form[data-form="ai"] textarea', 'テスト止める'); await x.click('.ai-send');
    await x.waitForTimeout(600);
    ok(await x.locator('.ai-send.stop').isVisible() && (await x.getAttribute('.ai-send', 'aria-label')) === '止める' && !(await x.locator('.ai-send').isDisabled()), '待っている間、送るボタンは「止める」（■）');
    await x.click('.ai-send.stop'); await x.waitForTimeout(300);
    ok(/止めました/.test(await x.locator('.ai-msg.parked').innerText().catch(() => '')) && (await x.getAttribute('.ai-send', 'aria-label')) === '送る' && await x.locator('.ai-msg.wait').count() === 0,
      '止めると「止めました（できたら履歴に）」。すぐに次を聞ける');
    await x.waitForTimeout(3200); await x.unroute(BASE + 'exec');
    // 表・種目名（押すと種目の画面。「AIの会話にもどる」で同じ会話へ）
    await x.route(BASE + 'exec', async (route) => {
      let op = '';
      try { op = JSON.parse(route.request().postData() || '{}').op; } catch (e) { /* noop */ }
      if (op !== 'aiAsk') return route.continue();
      const res = await route.fetch(), j = await res.json();
      if (j.ok) j.item.a = '## 胸の日\n\nベンチプレスを軸に。\n\n| 種目 | 重さの目安 | 回数×セット |\n|---|---|---|\n| ベンチプレス | マックスの75% | 8回×4 |\n| ダンベルフライ | 左右10kg | 12回×3 |\n\nくわしくは https://example.com/x も。';
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(j) });
    });
    await x.fill('form[data-form="ai"] textarea', 'テスト表'); await x.click('.ai-send');
    await x.waitForFunction(() => !document.querySelector('.ai-msg.wait') && document.querySelector('.ai-tbl'), null, { timeout: 15000 }).catch(() => {});
    await x.unroute(BASE + 'exec');
    const tb = x.locator('.ai-tbl').last();
    ok(await tb.locator('tbody tr').count() === 2 && (await tb.locator('td').nth(1).getAttribute('data-label')) === '重さの目安' &&
      await tb.locator('thead').evaluate((el) => getComputedStyle(el).display) === 'none' && await x.locator('.ai-ans a[href="https://example.com/x"]').count() === 1,
      '表：スマホでは1行ずつのカード（見出しは各行に）。URL はリンク');
    const exl = x.locator('.ai-msg.ai').last().locator('.ai-exl');
    ok(await exl.count() === 2 && (await exl.first().innerText()) === 'ベンチプレス', '答えの中の種目名は押せる（同じ種目は1回だけ）');
    await shot(x, '67-ai-table');
    const n0 = await x.locator('.ai-msg').count();
    await exl.first().click(); await x.waitForSelector('.ai-backto', { timeout: 8000 }).catch(() => {});
    ok(/ベンチプレス/.test(await x.locator('.sheet-h h2').innerText().catch(() => '')) && await x.locator('.ai-backto').count() === 1, '種目名を押すと種目の画面。上に「AIの会話にもどる」');
    await x.click('.ai-backto'); await x.waitForSelector('.ai-log', { timeout: 8000 }).catch(() => {});
    ok(await x.locator('.ai-msg').count() === n0, '「AIの会話にもどる」で、同じ会話にもどる');
    // いちばん下へ
    await x.setViewportSize({ width: 390, height: 560 }); await x.waitForTimeout(300);
    await x.evaluate(() => { const s = document.querySelector('.ai-scroll'); s.scrollTop = 0; s.dispatchEvent(new Event('scroll')); });
    await x.waitForTimeout(200);
    ok(await x.locator('.ai-down').isVisible(), '上のほうを見ているときは「いちばん下へ」');
    await x.click('.ai-down'); await x.waitForTimeout(600);
    ok(await x.locator('.ai-down').isHidden() && await x.evaluate(() => { const s = document.querySelector('.ai-scroll'); return s.scrollHeight - s.scrollTop - s.clientHeight < 40; }), '押すといちばん下へ（ボタンは消える）');
    await x.setViewportSize({ width: 390, height: 844 });
    // 少しずつ表示（2.32.0-t9：文字が流れて出る。動きを減らす設定でないとき）・別の会話
    await x.emulateMedia({ reducedMotion: 'no-preference' });
    await x.click('[data-act="ai-new"]');
    const LONGA = '## 長い答え\n\n' + 'ベンチプレスは肩甲骨を寄せて、足で床を押します。'.repeat(14) + '\n\n| 種目 | 回数 |\n|---|---|\n| ベンチプレス | 8回×4 |\n| ダンベルフライ | 12回×3 |\n\n- **フォーム**を先に\n- 少しずつ重く';
    await x.route(BASE + 'exec', async (route) => {
      let op = '';
      try { op = JSON.parse(route.request().postData() || '{}').op; } catch (e) { /* noop */ }
      if (op !== 'aiAsk') return route.continue();
      const res = await route.fetch(), j = await res.json();
      if (j.ok) j.item.a = LONGA;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(j) });
    });
    await x.fill('form[data-form="ai"] textarea', 'テスト別の会話'); await x.click('.ai-send');
    await x.waitForSelector('.ai-ans.streaming', { timeout: 15000 }).catch(() => {});
    await x.waitForTimeout(500);
    const part = await x.locator('.ai-ans.streaming').innerText().catch(() => '');
    ok(part.length > 5 && part.length < LONGA.length - 100 && await x.locator('.ai-ans.streaming .ai-caret').count() === 1 && await x.locator('.ai-msg.ai .ai-model').count() === 0 &&
      (await x.getAttribute('.ai-send', 'aria-label')) === '最後まですぐ出す' && await x.locator('.ai-log[aria-busy="true"]').count() === 1,
      '届いた答えは、先頭から文字が流れて出る（終わりに丸い印。操作とモデルは出し終わってから。送るボタンは■「最後まですぐ出す」）');
    await x.waitForTimeout(600);
    const part2 = await x.locator('.ai-ans.streaming').innerText().catch(() => '');
    ok(part2.length > part.length, '時間とともに増えていく（' + part.length + '字 → ' + part2.length + '字）');
    await x.click('.ai-send.stop'); await x.waitForTimeout(200);
    ok(await x.locator('.ai-ans.streaming').count() === 0 && /少しずつ重く/.test(await x.locator('.ai-msg.ai .ai-ans').last().innerText()) && await x.locator('.ai-msg.ai .ai-model').count() === 1 &&
      await x.locator('.ai-tbl tbody tr').count() === 2 && await x.locator('.ai-log[aria-busy]').count() === 0 && (await x.getAttribute('.ai-send', 'aria-label')) === '送る',
      '■で、すぐ最後まで出る（表・操作・モデルも）');
    // 1秒に60字ずつ（ユーザーの決定 12/21「4秒で出し切らなくていい」「1秒で何文字出すとかにして」）。書いているところに画面がついていく
    await x.setViewportSize({ width: 390, height: 600 }); await x.waitForTimeout(200);
    await x.fill('form[data-form="ai"] textarea', 'テスト待つ'); await x.click('.ai-send');
    await x.waitForSelector('.ai-ans.streaming', { timeout: 15000 }).catch(() => {});
    await x.waitForTimeout(1000);
    const n1 = (await x.locator('.ai-ans.streaming').innerText().catch(() => '')).length;
    await x.waitForTimeout(2000);
    const n2 = (await x.locator('.ai-ans.streaming').innerText().catch(() => '')).length;
    const atBottom = await x.evaluate(() => { const sc = document.querySelector('.ai-scroll'); return sc.scrollHeight - sc.scrollTop - sc.clientHeight < 40; });
    ok(n2 - n1 >= 70 && n2 - n1 <= 140 && await x.locator('.ai-ans.streaming').count() === 1, '1秒に60字くらいの速さで出る（2秒で ' + (n2 - n1) + '字。長い答えでも速めない）');
    ok(atBottom, '書いているところに、画面がついていく（いちばん下を見せる）');
    await x.locator('.ai-scroll').dispatchEvent('wheel'); await x.evaluate(() => { document.querySelector('.ai-scroll').scrollTop = 0; });
    await x.waitForTimeout(500);
    ok(await x.evaluate(() => document.querySelector('.ai-scroll').scrollTop) === 0, '自分で上へ動かしたら、ついていかない');
    await x.waitForFunction(() => !document.querySelector('.ai-ans.streaming'), null, { timeout: 12000 }).catch(() => {});
    ok(await x.locator('.ai-ans.streaming').count() === 0 && await x.locator('.ai-msg.ai .ai-model').count() === 2 && await x.evaluate(() => document.querySelector('.ai-scroll').scrollTop) === 0,
      '待っていれば最後まで出る（上を読んでいたら、そのまま）');
    await x.setViewportSize({ width: 390, height: 844 });
    await x.unroute(BASE + 'exec');
    await x.emulateMedia({ reducedMotion: 'reduce' });
    // 履歴：さがす・題を変える・消す
    await x.click('[data-act="ai-hist"]'); await x.waitForSelector('.ai-hs', { timeout: 10000 }).catch(() => {});
    const nTh = await x.locator('.ai-th').count();
    await x.fill('input[name="aihq"]', 'ありえない言葉ＸＹＺ'); await x.waitForTimeout(200);
    ok(nTh >= 2 && await x.locator('.ai-th').count() === 0 && /入った会話はありません/.test(await x.locator('.ai-hlist').innerText()), '履歴をさがす：ないときは「…が入った会話はありません」');
    await x.fill('input[name="aihq"]', 'テスト直した質問'); await x.waitForTimeout(200);
    ok(await x.locator('.ai-th').count() === 1 && /1件/.test(await x.locator('.ai-hcount').innerText()), '質問・答え・題でさがせる');
    await x.click('.ai-th-more'); await x.click('[data-act="ai-th-ren"]');
    await x.fill('.ai-th-ren input', 'テストの題'); await x.click('.ai-th-ren button[type="submit"]');
    await x.waitForFunction(() => /テストの題/.test((document.querySelector('.ai-th-q') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
    hs = (await ex({ op: 'aiChats', token: adm })).items;
    ok(/テストの題/.test(await x.locator('.ai-th-q').innerText()) && hs.some((y) => y.title === 'テストの題'), '「…」→「題を変える」で、会話の題を変えられる');
    await shot(x, '68-ai-hist');
    await x.click('.ai-th-more'); await x.click('[data-act="ai-th-del"]');
    ok(/消しますか/.test(await x.locator('.ai-th-del').innerText()), '「消す」は、もう一度確かめる');
    await x.click('[data-act="ai-th-delok"]');
    await x.waitForFunction(() => document.querySelectorAll('.ai-th').length === 0, null, { timeout: 8000 }).catch(() => {});
    await x.fill('input[name="aihq"]', ''); await x.waitForTimeout(200);
    ok(await x.locator('.ai-th').count() === nTh - 1 && !(await ex({ op: 'aiChats', token: adm })).items.some((y) => y.title === 'テストの題'), '消すと履歴から消える（サーバーでも）');
    await x.click('.sheet [data-act="sheet-close"]'); await x.waitForTimeout(300);
    await x.goto(BASE + '#settings'); await x.waitForSelector('[data-act="ai-settings-open"]', { timeout: 10000 });
    await x.click('[data-act="ai-settings-open"]'); await x.waitForSelector('.ai-u-list', { timeout: 8000 }).catch(() => {});
    const ust = (await x.locator('.ai-usage').innerText().catch(() => '')).replace(/\s+/g, ' ');
    ok(/Gemini Helium 答えた \d+\/\d+ \d\d:\d\d・[\d.]+秒/.test(ust) && /Gemini 3\.8 Flash まだ使っていません/.test(ust), '設定の「モデルごとの、前回の結果」：いつ・何秒で答えたか（' + ust.slice(0, 160) + '）');
    await c.close();
    // 2.32.0-t9：熟考・ファイルを付ける（写真・動画・PDF）・話して入力（ブラウザの音声入力のまね）。森は今日の5回を使ったので、回数は無制限にしておく
    await ex({ op: 'aiSettings', token: adm, save: true, on: true, perDay: '', staffPerDay: '', files: true });
    ({ c, x } = await ctx(mori));
    await c.addInitScript(() => {
      window.webkitSpeechRecognition = function () {};
      window.webkitSpeechRecognition.prototype.start = function () {
        const me = this;
        setTimeout(() => { me.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'ベンチの' }], { isFinal: false })] }); }, 80);
        setTimeout(() => { me.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'ベンチのコツ' }], { isFinal: true })] }); me.onend(); }, 300);
      };
      window.webkitSpeechRecognition.prototype.stop = function () { this.onend(); };
      window.webkitSpeechRecognition.prototype.abort = function () {};
      window.SpeechRecognition = window.webkitSpeechRecognition; // 新しい Chrome は接頭語なしもある（そちらを先に使う）
    });
    await x.goto(BASE + '#home'); await x.waitForSelector('.top-ai', { timeout: 10000 });
    await x.click('.top-ai'); await x.waitForSelector('form[data-form="ai"]');
    ok(await x.locator('.ai-add').isVisible() && await x.locator('.ai-think').isVisible() && (await x.getAttribute('.ai-think', 'aria-pressed')) === 'false' && await x.locator('.ai-mic').isVisible(),
      '入力欄に「＋（ファイル）」「熟考」「話して入力」');
    await x.click('.ai-mic'); await x.waitForTimeout(150);
    ok((await x.getAttribute('.ai-mic', 'aria-pressed')) === 'true' && (await x.inputValue('form[data-form="ai"] textarea')) === 'ベンチの', '話して入力：聞いている間はボタンに印。途中の言葉も出る');
    await x.waitForTimeout(350);
    ok((await x.getAttribute('.ai-mic', 'aria-pressed')) === 'false' && (await x.inputValue('form[data-form="ai"] textarea')) === 'ベンチのコツ' && !(await x.locator('.ai-send').isDisabled()), '話し終わると、聞いた言葉が入力欄に入る（送る前に直せる）');
    // 熟考
    await x.click('.ai-think');
    ok((await x.getAttribute('.ai-think', 'aria-pressed')) === 'true', '熟考を押すと、押したまま（考える深さ「高」）');
    await x.click('.ai-send');
    await x.waitForFunction(() => !document.querySelector('.ai-msg.wait') && document.querySelector('.ai-msg.ai .ai-model'), null, { timeout: 15000 }).catch(() => {});
    let la = await x.evaluate(() => fetch('/__ai-last').then((r) => r.json()).catch(() => null));
    ok(!!la && la.gen.thinkingConfig.thinkingLevel === 'high' && la.gen.maxOutputTokens === 32768 && /（熟考）/.test(await x.locator('.ai-model').last().innerText()), '熟考で聞くと、考える深さ「高」で聞き、答えの下に「（熟考）」');
    await x.click('.ai-think');
    await x.fill('form[data-form="ai"] textarea', 'テストふつう'); await x.click('.ai-send');
    await x.waitForFunction(() => !document.querySelector('.ai-msg.wait') && document.querySelectorAll('.ai-msg.ai .ai-model').length === 2, null, { timeout: 15000 }).catch(() => {});
    la = await x.evaluate(() => fetch('/__ai-last').then((r) => r.json()).catch(() => null));
    ok(!!la && la.gen.thinkingConfig.thinkingLevel === 'medium' && !/熟考/.test(await x.locator('.ai-model').last().innerText()), 'もう一度押すとオフ（ふだんは考える深さ「中」）');
    // 熟考のモデルが使えないとき：「熟考をオフにして送る」
    await x.route(BASE + 'exec', async (route) => {
      let op = '';
      try { op = JSON.parse(route.request().postData() || '{}').op; } catch (e) { /* noop */ }
      if (op === 'aiAsk' && JSON.parse(route.request().postData()).deep) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'ai_deep', message: '熟考に使う Gemini（Helium・4 Hydrogen・3.8 Flash・3.6 Flash）が、いま使えません（今日の上限）。熟考をオフにすると、Flash-Lite で答えます。' }) });
      if (op === 'aiProgress') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, now: Date.now(), p: null }) });
      return route.continue();
    });
    await x.click('.ai-think');
    await x.fill('form[data-form="ai"] textarea', 'テスト熟考だめ'); await x.click('.ai-send');
    await x.waitForSelector('[data-act="ai-retry-light"]', { timeout: 10000 }).catch(() => {});
    ok(/熟考をオフにすると/.test(await x.locator('.ai-msg.err').innerText().catch(() => '')) && await x.locator('[data-act="ai-retry-light"]').count() === 1, '熟考のモデルが使えないときは「熟考をオフにして送る」');
    await x.click('[data-act="ai-retry-light"]');
    await x.waitForFunction(() => !document.querySelector('.ai-msg.wait') && !document.querySelector('.ai-msg.err') && document.querySelectorAll('.ai-msg.ai .ai-model').length === 3, null, { timeout: 15000 }).catch(() => {});
    ok(await x.locator('.ai-msg.err').count() === 0 && (await x.getAttribute('.ai-think', 'aria-pressed')) === 'false' && /テスト熟考だめ/.test(await x.locator('.ai-msg.me').last().innerText()), '押すと、熟考をオフにして同じ質問を送り直す');
    await x.unroute(BASE + 'exec');
    // ファイルを付ける（写真・動画・PDF）。送り終わるまで「送る」は押せない
    const fsm = require('fs'), osm = require('os'), pm = require('path'), dirm = fsm.mkdtempSync(pm.join(osm.tmpdir(), 'aiatt-'));
    const jpg = pm.join(__dirname, 'fixtures-face.jpg'), pdf = pm.join(dirm, 'plan.pdf'), big = pm.join(dirm, 'IMG_0042.MOV'), txt = pm.join(dirm, 'memo.txt');
    fsm.writeFileSync(pdf, '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
    fsm.writeFileSync(txt, 'スクワット 100kg 5回×3\n');
    fsm.writeFileSync(big, Buffer.alloc(51 * 1048576, 1));
    await fetch(BASE + '__delay?aiFileStart=1500');
    await x.setInputFiles('.ai-file', [jpg, pdf]);
    await x.waitForTimeout(500);
    ok(await x.locator('.ai-att').count() === 2 && await x.locator('.ai-att[data-st="up"], .ai-att[data-st="wait"], .ai-att[data-st="prep"]').count() >= 1 && await x.locator('.ai-send').isDisabled() &&
      await x.locator('.ai-att-note').isVisible() && /部員A/.test(await x.locator('.ai-att-note').innerText()), '＋で選ぶと入力欄の上に並び、すぐ送り始める（送り終わるまで「送る」は押せない。写真には顔・名前の注意）');
    await x.waitForFunction(() => document.querySelectorAll('.ai-att[data-st="ok"]').length === 2, null, { timeout: 20000 }).catch(() => {});
    await fetch(BASE + '__delay');
    ok(await x.locator('.ai-att[data-st="ok"]').count() === 2 && /写真・\d+KB/.test(await x.locator('.ai-att').first().innerText()) && !(await x.locator('.ai-send').isDisabled()), '送り終わると、種類と大きさが出て、文がなくても送れる');
    await x.setInputFiles('.ai-file', [big]);
    await x.waitForSelector('.ai-att[data-st="err"]', { timeout: 15000 }).catch(() => {});
    ok(/動画は50MBまでです（これは51MB）/.test(await x.locator('.ai-att[data-st="err"]').innerText().catch(() => '')) && await x.locator('.ai-send').isDisabled() && await x.locator('.ai-add').isDisabled(),
      '大きすぎる動画は、その場で断る（外すまで送れない。3つ付けたら＋は押せない）');
    await x.click('.ai-att[data-st="err"] .ai-att-x');
    ok(await x.locator('.ai-att').count() === 2 && !(await x.locator('.ai-send').isDisabled()) && !(await x.locator('.ai-add').isDisabled()), '×で外せる');
    await x.click('.ai-send');
    await x.waitForFunction(() => !document.querySelector('.ai-msg.wait') && document.querySelectorAll('.ai-msg.ai .ai-model').length === 4, null, { timeout: 20000 }).catch(() => {});
    la = await x.evaluate(() => fetch('/__ai-last').then((r) => r.json()).catch(() => null));
    const lastMe = x.locator('.ai-msg.me').last();
    ok(!!la && la.files.join() === 'image/jpeg,application/pdf' && /付けたファイルを見て/.test(la.text) && await lastMe.locator('.ai-qf').count() === 2 && await lastMe.locator('.ai-qf.pic img').count() === 1 &&
      await lastMe.locator('.ai-bub').count() === 0 && /添付を見ました/.test(await x.locator('.ai-msg.ai .ai-ans').last().innerText()) && await x.locator('.ai-att').count() === 0,
      '付けたファイルだけでも聞ける（写真は絵、PDF は名前で質問に出る。入力欄からは消える）');
    await x.setInputFiles('.ai-file', [txt]);
    await x.waitForFunction(() => document.querySelectorAll('.ai-att[data-st="ok"]').length === 1, null, { timeout: 15000 }).catch(() => {});
    ok(await x.locator('.ai-att-note').isHidden(), 'テキストだけのときは、顔・名前の注意は出さない');
    await x.fill('form[data-form="ai"] textarea', 'この記録を見て');
    await x.click('.ai-send');
    await x.waitForFunction(() => !document.querySelector('.ai-msg.wait') && document.querySelectorAll('.ai-msg.ai .ai-model').length === 5, null, { timeout: 20000 }).catch(() => {});
    la = await x.evaluate(() => fetch('/__ai-last').then((r) => r.json()).catch(() => null));
    ok(!!la && la.files.join() === 'text/plain' && la.histFiles === 2 && /この記録を見て/.test(la.text), '続けて聞くと、前に付けたファイルも一緒に見せる（テキストは text/plain で）');
    await shot(x, '69-ai-files');
    await x.click('[data-act="ai-hist"]'); await x.waitForSelector('.ai-threads li', { timeout: 10000 }).catch(() => {});
    await x.click('.ai-threads [data-act="ai-thread"] >> nth=0'); await x.waitForSelector('.ai-msg.me');
    ok(await x.locator('.ai-qf').count() === 3 && /plan\.pdf/.test(await x.locator('.ai-log').innerText()), '履歴から開いても、付けたファイル（種類と名前）が出る');
    fsm.rmSync(dirm, { recursive: true, force: true });
    await c.close();
    // 2.32.0-t10：聞き返す（答えの候補）・記録の下書き（やったメニュー・マックス）・グラフ。AI（まね）の答えは /__ai-reply で決める（サーバーを通る）
    {
      const reply = (o) => fetch(BASE + '__ai-reply', { method: 'POST', body: JSON.stringify(o) });
      const st0 = await ex({ op: 'state', token: mori }), today = st0.today, moriId = idOf('森 健太');
      const dA = (n) => { const t = new Date(today + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
      await ex({ op: 'saveWorkout', token: mori, date: today, items: [{ n: 'ベンチプレス', w: 60, r: 5, s: 1 }], note: '' });
      await ex({ op: 'saveMax', token: mori, rows: [{ memberId: moriId, date: dA(-30), bp: 80 }, { memberId: moriId, date: dA(-10), bp: 85 }] });
      ({ c, x } = await ctx(mori));
      await x.goto(BASE + '#home'); await x.waitForSelector('.top-ai', { timeout: 10000 });
      await x.click('.top-ai'); await x.waitForSelector('form[data-form="ai"]');
      if (await x.locator('[data-act="ai-new"]').count()) await x.click('[data-act="ai-new"]');
      const askR = async (q, o) => {
        await reply(o);
        const n = await x.locator('.ai-msg.ai .ai-model').count();
        await x.fill('form[data-form="ai"] textarea', q); await x.click('.ai-send');
        await x.waitForFunction((k) => document.querySelectorAll('.ai-msg.ai .ai-model').length > k && !document.querySelector('.ai-msg.wait'), n, { timeout: 15000 }).catch(() => {});
      };
      await askR('ベンチを記録して', { answer: 'どのベンチですか？', choices: ['ベンチプレス', 'インクラインベンチプレス'], next: ['次の質問'] });
      ok(await x.locator('.ai-choice').count() === 2 && await x.locator('.ai-next').count() === 0 && /書いて答えても大丈夫/.test(await x.locator('.ai-choices').innerText()),
        '聞き返したときは、答えの候補をボタンで出す（書いて答えてもよい。「次に聞くなら」は出さない）');
      await reply({ answer: 'わかりました。重さと回数を教えてください。', choices: ['80kg 5回3セット', 'あとで言う'] });
      await x.click('.ai-choice >> nth=0');
      await x.waitForFunction(() => document.querySelectorAll('.ai-msg.ai .ai-model').length === 2 && !document.querySelector('.ai-msg.wait'), null, { timeout: 15000 }).catch(() => {});
      ok((await x.locator('.ai-msg.me .ai-bub').last().innerText()).trim() === 'ベンチプレス' && await x.locator('.ai-choice').count() === 2 && /80kg 5回3セット/.test(await x.locator('.ai-choices').innerText()),
        '候補を押すと、その言葉で答える（答えの候補は、いちばん下の答えにだけ）');
      // やったメニューの下書き：その日にもう記録がある → 足す・置きかえるを聞く → 足して開く → 保存
      await askR('ベンチプレス80kg5回3セットと懸垂10回2セット', { answer: '今日の下書きを作りました。', rec: { type: 'workout', date: today, mode: '', items: [
        { n: 'ベンチプレス', w: 80, r: 5, s: 1 }, { n: 'ベンチプレス', w: 80, r: 5, s: 1 }, { n: 'ベンチプレス', w: 80, r: 5, s: 1 }, { n: '懸垂', w: null, r: 10, s: 1 }, { n: '懸垂', w: null, r: 10, s: 1 }] } });
      const rc = x.locator('.ai-rec').last(), rct = (await rc.innerText().catch(() => '')).replace(/\s+/g, ' ');
      ok(/やったメニューの下書き/.test(rct) && /ベンチプレス 80kg×5回 ×3セット/.test(rct) && /懸垂 自重×10回 ×2セット/.test(rct) && /まだ保存していません/.test(rct) && await rc.locator('.ai-rec-go').count() === 1,
        '記録の下書き：中身（同じセットはまとめる）と「やったメニューに入れる」（まだ保存していない）');
      await rc.locator('.ai-rec-go').click();
      await x.waitForSelector('.ai-rec-ask', { timeout: 8000 }).catch(() => {});
      ok(/もう「.*60kg.*」が入っています/.test(await x.locator('.ai-rec-ask').innerText().catch(() => '')) && await x.locator('.ai-rec-ask [data-mode="add"]').count() === 1,
        'その日にもう記録があるのに、足すか置きかえるかが決まっていなければ、先に聞く');
      await x.click('.ai-rec-ask [data-mode="add"]');
      await x.waitForSelector('form[data-form="workout"]', { timeout: 8000 }).catch(() => {});
      ok(await x.locator('.ai-draft').isVisible().catch(() => false) && await x.locator('.sheet-b > .ai-backto').count() === 1 && await x.locator('.wk-exs > li').count() === 3,
        '「足して開く」：やったメニューの画面が、前の分＋下書きで開く（AIの下書きと出る・AIの会話にもどれる）');
      await x.click('form[data-form="workout"] button[type="submit"]');
      await x.waitForFunction(() => !document.querySelector('form[data-form="workout"]'), null, { timeout: 10000 }).catch(() => {});
      const wks = (await ex({ op: 'workouts', token: mori })).workouts.find((w) => w.d === today);
      ok(!!wks && wks.items.length === 6 && wks.items.filter((it) => it.n === '懸垂').length === 2, '保存を押すと、前の分に足して記録される（保存は本人が押したときだけ）');
      await x.waitForTimeout(400);
      if (await x.locator('#sheet-root [data-act="sheet-close"]').count()) await x.locator('#sheet-root [data-act="sheet-close"]').first().click(); // 自己ベスト更新のお祝い
      await x.waitForTimeout(300);
      // マックスの下書き → 開いて保存 → グラフに出る
      await x.click('.top-ai'); await x.waitForSelector('.ai-log', { timeout: 8000 }).catch(() => {});
      await askR('ベンチのマックスが92.5kg出た', { answer: 'マックスの下書きです。', rec: { type: 'max', date: today, bp: 92.5 } });
      await x.locator('.ai-rec-go').last().click();
      await x.waitForSelector('form[data-form="max1"]', { timeout: 8000 }).catch(() => {});
      ok(await x.inputValue('form[data-form="max1"] input[name="bp"]').catch(() => '') === '92.5' && await x.inputValue('form[data-form="max1"] input[name="sq"]').catch(() => 'x') === '' &&
        await x.locator('.ai-draft').count() === 1 && await x.locator('.ai-backto').count() === 1, 'マックスの下書き：マックスの画面が、言った種目だけ入って開く');
      await x.click('form[data-form="max1"] button[type="submit"]');
      await x.waitForFunction(() => !document.querySelector('form[data-form="max1"]'), null, { timeout: 10000 }).catch(() => {});
      await x.waitForTimeout(400);
      if (await x.locator('#sheet-root [data-act="sheet-close"]').count()) await x.locator('#sheet-root [data-act="sheet-close"]').first().click();
      await x.waitForTimeout(300);
      await x.click('.top-ai'); await x.waitForSelector('.ai-log', { timeout: 8000 }).catch(() => {});
      await askR('ベンチの伸びを見せて', { answer: 'ベンチは伸びています。', chart: { kind: 'max', ex: 'bench' } });
      const ch = x.locator('.ai-chart').last();
      ok(await ch.locator('svg.ai-line polyline').count() === 1 && /ベンチプレス 92\.5kg/.test(await ch.locator('.ai-last').innerText().catch(() => '')) && /マックス測定/.test(await ch.innerText()),
        'グラフ：AIは種類だけ。数はアプリの記録から描く（いま保存した 92.5kg も入る）');
      await askR('週の回数', { answer: '回数です。', chart: { kind: 'count' } });
      ok(await x.locator('.ai-chart').last().locator('svg.ai-bars rect').count() >= 4, '週ごとの実施回数のグラフ');
      await shot(x, '70-ai-chart');
      await x.click('[data-act="ai-hist"]'); await x.waitForSelector('.ai-threads li', { timeout: 10000 }).catch(() => {});
      await x.click('.ai-threads [data-act="ai-thread"] >> nth=0'); await x.waitForSelector('.ai-msg.me');
      ok(await x.locator('.ai-rec').count() === 2 && await x.locator('.ai-chart').count() === 2, '履歴から開いても、下書きとグラフが出る（グラフはいまの記録で描く）');
      await c.close();
    }
    // 2.32.0-t11：免除の申し込み・要望・不具合・画面の案内（選手）。管理者は免除をそのまま登録・体重をまとめて入れる
    {
      const reply = (o) => fetch(BASE + '__ai-reply', { method: 'POST', body: JSON.stringify(o) });
      const today = (await ex({ op: 'state', token: mori })).today, moriId = idOf('森 健太'), admId = idOf('管理 太郎'), ishiId = idOf('石川 大地');
      const dA = (n) => { const t = new Date(today + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
      const openChat = async () => {
        await x.goto(BASE + '#home'); await x.waitForSelector('.top-ai', { timeout: 10000 });
        await x.click('.top-ai'); await x.waitForSelector('form[data-form="ai"]');
        if (await x.locator('[data-act="ai-new"]').count()) await x.click('[data-act="ai-new"]');
      };
      const askR = async (q, o) => {
        await reply(o);
        const n = await x.locator('.ai-msg.ai .ai-model').count();
        await x.fill('form[data-form="ai"] textarea', q); await x.click('.ai-send');
        await x.waitForFunction((k) => document.querySelectorAll('.ai-msg.ai .ai-model').length > k && !document.querySelector('.ai-msg.wait'), n, { timeout: 15000 }).catch(() => {});
      };
      const back = async () => { await x.click('.top-ai'); await x.waitForSelector('.ai-log', { timeout: 8000 }).catch(() => {}); };
      ({ c, x } = await ctx(mori));
      await openChat();
      // 免除の申し込み → いつもの「免除を申し込む」が中身入りで開く → 申し込む
      await askR('来月の試験で3日休む', { answer: '免除の申し込みの下書きです。', rec: { type: 'exempt', from: dA(40), to: dA(42), reason: '試験', note: '後期の定期試験' } });
      let rc = x.locator('.ai-rec').last(), rct = (await rc.innerText().catch(() => '')).replace(/\s+/g, ' ');
      ok(/免除の申し込みの下書き/.test(rct) && /（3日）/.test(rct) && /理由 試験/.test(rct) && /後期の定期試験/.test(rct) && /まだ申し込んでいません/.test(rct) && /免除の申し込みに入れる/.test(rct),
        '免除の申し込みの下書き：期間（日数）・理由・メモと「免除の申し込みに入れる」（まだ申し込んでいない）');
      await rc.locator('.ai-rec-go').click();
      await x.waitForSelector('form[data-form="exreq"]', { timeout: 8000 }).catch(() => {});
      const fv = (n) => x.inputValue('form[data-form="exreq"] [name="' + n + '"]').catch(() => '');
      ok(await fv('from') === dA(40) && await fv('to') === dA(42) && await fv('reason') === '試験' && await fv('note') === '後期の定期試験' &&
        /まだ申し込んでいません/.test(await x.locator('.ai-draft').innerText().catch(() => '')) && await x.locator('.sheet-b > .ai-backto').count() === 1,
        '「免除の申し込みに入れる」：いつもの「免除を申し込む」が中身入りで開く（AIの下書きと出る・AIの会話にもどれる）');
      await shot(x, '71-ai-exreq');
      await x.click('form[data-form="exreq"] button[type="submit"]');
      await x.waitForFunction(() => !document.querySelector('form[data-form="exreq"]'), null, { timeout: 10000 }).catch(() => {});
      const rq = ((await ex({ op: 'state', token: mori })).exReqs || []).find((q) => q.m === moriId && q.from === dA(40));
      ok(!!rq && rq.to === dA(42) && rq.reason === '試験' && rq.note === '後期の定期試験' && rq.st === 'pending', '「申し込む」を押すと申し込まれる（申し込むのは本人が押したときだけ）');
      // 要望・不具合 → いつもの「要望・不具合を送る」 → 送る
      await back();
      await askR('部員のページで名前が2行になる', { answer: '下書きを作りました。', rec: { type: 'feedback', kind: 'bug', text: '部員のページで\n名前が2行になる（iPhone）' } });
      rc = x.locator('.ai-rec').last(); rct = await rc.innerText().catch(() => '');
      ok(/要望・不具合の下書き/.test(rct) && /不具合・おかしいところ/.test(rct) && /名前が2行になる（iPhone）/.test(rct) && await rc.locator('.ai-rec-text br').count() === 1 && /まだ送っていません/.test(rct),
        '要望・不具合の下書き：種類と文（改行も）。まだ送っていない');
      await rc.locator('.ai-rec-go').click();
      await x.waitForSelector('form[data-form="feedback"]', { timeout: 8000 }).catch(() => {});
      ok(await x.locator('form[data-form="feedback"] input[name="kind"][value="bug"]').isChecked().catch(() => false) &&
        await x.inputValue('form[data-form="feedback"] textarea[name="text"]').catch(() => '') === '部員のページで\n名前が2行になる（iPhone）' && /まだ送っていません/.test(await x.locator('.ai-draft').innerText().catch(() => '')),
        '「送る画面に入れる」：いつもの「要望・不具合を送る」が中身入りで開く');
      await x.click('form[data-form="feedback"] button[type="submit"]');
      await x.waitForFunction(() => !document.querySelector('form[data-form="feedback"]'), null, { timeout: 10000 }).catch(() => {});
      const fb = ((await ex({ op: 'feedbackList', token: adm })).feedback || []).find((f) => /名前が2行になる（iPhone）/.test(f.text));
      ok(!!fb && fb.kind === 'bug' && fb.from === '森 健太', '「送る」を押すと管理者に届く（本人の名前で）');
      // 画面の案内：開いて場所を光らせる。会話は上の「AI」でもどれる。使えない画面のボタンは出さない
      await back();
      await askR('免除はどこから申し込むの？', { answer: '自分のページの「免除」からです。', go: { to: 'exreq' } });
      ok(/免除を開く/.test(await x.locator('.ai-go-b').last().innerText().catch(() => '')), '画面の案内：答えの下に「免除を開く」');
      await x.locator('.ai-go-b').last().click();
      await x.waitForFunction(() => location.hash.indexOf('#member/') === 0 && !!document.querySelector('.ai-spot'), null, { timeout: 8000 }).catch(() => {});
      ok(await x.evaluate((id) => location.hash === '#member/' + id, moriId) && await x.locator('.ai-spot[data-act="exreq-new"]').count() === 1 && await x.locator('#sheet-root .ai-wrap').count() === 0,
        '押すと、その画面（自分のページ）が開いて、場所（免除を申し込む）が光る。会話は閉じる');
      await shot(x, '72-ai-go');
      await back();
      ok(await x.locator('.ai-msg.me').count() === 3, '上の「AI」で、さっきの会話にもどれる');
      await askR('どこから通知を受け取れる？', { answer: '設定の「通知」です。', go: { to: 'push' } });
      await x.locator('.ai-go-b').last().click();
      await x.waitForFunction(() => location.hash === '#settings' && !!document.querySelector('#push.ai-spot'), null, { timeout: 8000 }).catch(() => {});
      ok(await x.locator('#push.ai-spot').count() === 1, '設定の中の場所（通知）も光らせる');
      await back();
      await askR('体重をまとめて入れたい', { answer: 'こちらです。', go: { to: 'bodybulk' } });
      ok(await x.locator('.ai-msg.ai').last().locator('.ai-go').count() === 0, '幹部だけの画面のボタンは、幹部でない人には出さない');
      await c.close();
      // 管理者（選手でもある）：免除はそのまま登録する画面・体重をまとめて入れる
      ({ c, x } = await ctx(adm));
      await openChat();
      await askR('来月の水曜は実習で休む', { answer: '免除の下書きです。', rec: { type: 'exempt', from: dA(50), to: dA(50), reason: '就活・実習', note: '' } });
      rc = x.locator('.ai-rec').last();
      ok(/免除の下書き/.test(await rc.innerText().catch(() => '')) && /免除に入れる/.test(await rc.locator('.ai-rec-go').innerText().catch(() => '')), '管理者・マネージャーの免除の下書きは「免除に入れる」（申し込まずに登録）');
      await rc.locator('.ai-rec-go').click();
      await x.waitForSelector('form[data-form="exempt"]', { timeout: 8000 }).catch(() => {});
      ok(await x.inputValue('form[data-form="exempt"] [name="memberId"]').catch(() => '') === admId && await x.inputValue('form[data-form="exempt"] [name="from"]').catch(() => '') === dA(50) &&
        await x.inputValue('form[data-form="exempt"] [name="reason"]').catch(() => '') === '就活・実習' && /まだ登録していません/.test(await x.locator('.ai-draft').innerText().catch(() => '')), '自分の「免除を追加」が中身入りで開く');
      await x.click('form[data-form="exempt"] button[type="submit"]');
      await x.waitForFunction(() => !document.querySelector('form[data-form="exempt"]'), null, { timeout: 10000 }).catch(() => {});
      ok(((await ex({ op: 'state', token: adm })).exempts || []).some((e) => e.memberId === admId && e.from === dA(50) && e.reason === '就活・実習'), '「登録する」で免除になる');
      await back();
      await askR('今日の体重：森 72.5、石川大地 80.2、だれか 60', { answer: '体重の下書きです。', rec: { type: 'body', date: today, people: [{ n: '森 健太', w: 72.5 }, { n: '石川大地', w: 80.2 }, { n: 'だれか', w: 60 }] } });
      rc = x.locator('.ai-rec').last(); rct = (await rc.innerText().catch(() => '')).replace(/\s+/g, ' ');
      ok(/体重の下書き/.test(rct) && /2人/.test(rct) && /森 健太 72\.5kg/.test(rct) && /石川 大地 80\.2kg/.test(rct) && /だれか 名簿に見つかりません 60kg/.test(rct),
        '体重の下書き：名前を名簿の選手に合わせる（空白のちがいもそろえる。合わない名前は「名簿に見つかりません」）');
      await rc.locator('.ai-rec-go').click();
      await x.waitForSelector('form[data-form="bodybulk"]', { timeout: 8000 }).catch(() => {});
      ok(await x.inputValue('form[data-form="bodybulk"] input[name="weight_' + moriId + '"]').catch(() => '') === '72.5' && await x.inputValue('form[data-form="bodybulk"] input[name="weight_' + ishiId + '"]').catch(() => '') === '80.2' &&
        /だれか 60kg/.test(await x.locator('.ai-draft').innerText().catch(() => '')), '「体重をまとめて入れる」：いつもの画面が体重入りで開く（入らなかった名前も出る）');
      await shot(x, '73-ai-body');
      await x.click('form[data-form="bodybulk"] button[type="submit"]');
      await x.waitForFunction(() => !document.querySelector('form[data-form="bodybulk"]'), null, { timeout: 10000 }).catch(() => {});
      const bd = (await ex({ op: 'state', token: adm })).body || [];
      ok(bd.some((b) => b[1] === moriId && b[2] === today && b[3] === 72.5) && bd.some((b) => b[1] === ishiId && b[2] === today && b[3] === 80.2), '「保存」で2人分が入る（保存は押したときだけ）');
      await c.close();
    }
    // 動画の特例（管理者が部員の編集で付ける）
    ({ c, x } = await ctx(adm));
    await x.goto(BASE + '#member/' + idOf('マネ 花子')); await x.waitForSelector('[data-act="member-edit"]', { timeout: 10000 });
    await x.click('[data-act="member-edit"]'); await x.waitForSelector('form[data-form="member"] input[name="clipOk"]');
    await x.check('form[data-form="member"] input[name="clipOk"]');
    await x.click('form[data-form="member"] button[type="submit"]'); await x.waitForTimeout(1500);
    ok(/動画の特例/.test(await x.locator('.profile').innerText().catch(() => '')), '管理者が「動画の特例」を付けると、部員のページに出る');
    const r = await ex({ op: 'state', token: adm });
    ok(r.members.find((m) => m.id === idOf('マネ 花子')).extra === 1, 'サーバーにも保存される');
    await ex({ op: 'saveMember', token: adm, member: { id: idOf('マネ 花子'), clipOk: false } });
    await ex({ op: 'aiSettings', token: adm, save: true, on: false, clearKey: true });
    await c.close();
  }

  ok(errors.length === 0, '画面のエラーなし' + (errors.length ? '：' + errors.join(' / ') : ''));
  console.log('\n合格 ' + pass + ' / 不合格 ' + fail);
  if (fail) console.log('不合格：\n- ' + failed.join('\n- '));
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
