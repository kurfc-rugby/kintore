// 本物に近い遅さ（1回の往復2秒）と、Google のエラー画面（HTML）が返ったときの画面テスト（F-003）
//   SETLOG=1 DELAY=2000 node dev/server.js 8767 を動かしてから:
//   NODE_PATH=... CHROME=... node dev/ui-test-slow.js [写真を出すフォルダ]
// ふだんの UI テスト（往復0.12秒）では起きない、待ち時間の取り違え・二重送信・エラー画面の読み違いを確かめる
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8767/';
const SHOT = process.argv[2] || '';
let pass = 0, fail = 0;
const failed = [], errors = [];
function ok(cond, label) { if (cond) { pass++; console.log('  ✓ ' + label); } else { fail++; failed.push(label); console.log('  ✗ ' + label); } }
const shot = async (p, name) => { if (SHOT) { require('fs').mkdirSync(SHOT, { recursive: true }); await p.screenshot({ path: SHOT + '/slow-' + name + '.png' }); } };

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const mk = async () => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce', permissions: ['camera', 'background-sync'] });
    await c.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await c.addInitScript(() => {
      localStorage.setItem('kintoreTest.iconAsk', '1'); localStorage.setItem('kintoreTest.guided', '2'); localStorage.setItem('kintoreTest.setupDone', '1');
      ['manager', 'leader', 'admin', 'member'].forEach((k) => localStorage.setItem('kintoreTest.tourAsk:' + k, '1'));
    });
    const p = await c.newPage();
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('dialog', (d) => d.accept());
    return { c, p };
  };
  const pick = async (p, label) => {
    const v = await p.evaluate((l) => { const o = [...document.querySelectorAll('select[data-act-change="login-pick"] option')].find((x) => x.textContent.startsWith(l)); return o ? o.value : ''; }, label);
    await p.selectOption('select[data-act-change="login-pick"]', v); await p.waitForTimeout(300);
  };
  // テスト用の切りかえ（サーバーへ直接。画面を開く前でも使える）
  const hook = (p, q) => fetch(new URL(q, BASE)).then((r) => r.json());
  const opsOf = () => fetch(new URL('/__ops', BASE)).then((r) => r.json());
  const toasts = (p) => p.locator('.toast').allInnerTexts().catch(() => []);
  const register = async (p, name, pin) => {
    await p.goto(BASE); await p.waitForSelector('.login-gate', { timeout: 20000 });
    await pick(p, name);
    await p.fill('form[data-form="register"] input[name="pin"]', pin);
    await p.fill('form[data-form="register"] input[name="pin2"]', pin);
  };
  // 登録した直後の「はじめの設定」と紹介を閉じる（このテストでは見ない）
  const skipSetup = async (p) => {
    await p.waitForSelector('#guide-root .setup, #guide-root .guide', { timeout: 6000 }).catch(() => {});
    for (let i = 0; i < 8; i++) {
      const act = await p.evaluate(() => { const b = document.querySelector('#guide-root [data-act="setup-next"], #guide-root [data-act="guide-close"]'); if (!b) return ''; b.click(); return b.dataset.act; });
      if (!act) break;
      await p.waitForTimeout(act === 'setup-next' ? 1200 : 400);
    }
    await p.evaluate(() => { const g = document.querySelector('#guide-root'); if (g) g.innerHTML = ''; });
  };
  // 撮る → 下書きが届くのを待つ → 「送る」
  const shootAndSend = async (p) => {
    await p.click('.home-clips .cam-cta'); await p.waitForSelector('.cam', { timeout: 10000 }); await p.waitForTimeout(1500);
    await p.click('[data-act="cam-shoot"]');
    await p.waitForSelector('[data-act="cam-send"]', { timeout: 12000 });
    await p.waitForTimeout(4500); // 往復2秒でも下書きが届くくらい待つ
    await p.click('[data-act="cam-send"]'); await p.waitForSelector('#cam-meter', { timeout: 5000 });
  };

  await (await mk()).p.goto(BASE).catch(() => {}); // サーバーの起動を待つ
  {
    console.log('■ 往復2秒：はじめての登録 → ホーム');
    const { p } = await mk();
    await register(p, '森 健太', 'mori-pin-1');
    await opsOf(p);
    // 返事を待つ間に「登録」を何度も押しても、1回しか送らない
    await p.evaluate(() => { const b = document.querySelector('form[data-form="register"] button[type="submit"]'); b.click(); b.click(); b.click(); });
    await p.waitForTimeout(300);
    ok(await p.locator('form[data-form="register"] button[type="submit"][disabled]').count() === 1, '返事を待つ間は「登録」のボタンが押せない（くるくるが出る）');
    await p.waitForSelector('.board', { timeout: 25000 });
    const ops = await opsOf(p);
    ok(ops.filter((o) => /^register/.test(o)).length === 1, '「登録」を3回押しても、送るのは1回（' + ops.filter((o) => /^register/.test(o)).length + '回）');
    await skipSetup(p);
    ok(await p.locator('.home-clips').count() === 1, '往復2秒でもホームが出る');
    await shot(p, '01-home');

    console.log('■ 往復2秒：撮って送る');
    await opsOf(p);
    const t0 = Date.now();
    await shootAndSend(p);
    await p.waitForSelector('.cam', { state: 'detached', timeout: 45000 }).catch(() => {});
    const sec = (Date.now() - t0) / 1000;
    ok(await p.locator('.cam').count() === 0, '送り終わると、カメラの画面が自動で閉じる（' + sec.toFixed(1) + '秒）');
    await p.waitForTimeout(2500);
    const ops2 = await opsOf(p);
    const n = (re) => ops2.filter((o) => re.test(o)).length;
    ok(n(/^clipStart/) === 1 && n(/^clipUpload/) + n(/^clipDraft/) <= 2, '動画は二重に送らない（①' + n(/^clipStart/) + '回・下書き' + n(/^clipDraft/) + '回・動画' + n(/^clipUpload/) + '回）');
    ok(await p.locator('.home-clips .clip-card').count() === 1 && /今日の1本は出しました/.test(await p.locator('.home-clips').innerText()), 'ホームの今日の動画に1回だけ出る');
    ok(!(await toasts(p)).some((t) => /エラー|正しい返事/.test(t)), 'エラーは出ない');
    await shot(p, '02-sent');

    console.log('■ Google のエラー画面（HTML）が返ったとき：読み込み');
    await hook(p, '/__html?n=1&op=state&status=200');
    await p.reload();
    await p.waitForSelector('.banner.err', { timeout: 20000 }).catch(() => {});
    const ban = await p.locator('.banner.err').innerText().catch(() => '');
    ok(/読み込んだ情報を表示しています/.test(ban) && await p.locator('.home-clips').count() === 1, '読み込みで HTML が返っても、前に読み込んだ情報を出して、そう伝える（' + ban.replace(/\s+/g, ' ').slice(0, 60) + '）');
    await shot(p, '03-state-html');
    await p.click('.banner.err [data-act="reload"]');
    await p.waitForSelector('.banner.err', { state: 'detached', timeout: 20000 }).catch(() => {});
    ok(await p.locator('.banner.err').count() === 0, '「再読み込み」で元どおりに読み込める');
    await p.context().close();
  }

  {
    console.log('■ Google のエラー画面（HTML）が返ったとき：はじめて開いた端末');
    const { p } = await mk();
    await hook(p, '/__html?n=1&op=state&status=500');
    await p.goto(BASE);
    await p.waitForSelector('.boot [data-act="reload"]', { timeout: 20000 }).catch(() => {});
    const bt = await p.locator('.boot').innerText().catch(() => '');
    ok(/正しい返事がありませんでした/.test(bt) && await p.locator('.boot [data-act="reload"]').count() === 1, '前の情報が無い端末では「サーバーから正しい返事がありませんでした」と［もう一度読み込む］');
    await shot(p, '04-boot-html');
    await p.click('.boot [data-act="reload"]');
    await p.waitForSelector('.login-gate', { timeout: 20000 }).catch(() => {});
    ok(await p.locator('.login-gate').count() === 1, '［もう一度読み込む］でログインの画面が出る');
    await p.context().close();
  }

  {
    console.log('■ 往復2秒：マネージャーの記録（保存に HTML が返ったときも）');
    const { p } = await mk();
    await p.goto(BASE); await p.waitForSelector('.login-gate', { timeout: 20000 });
    await pick(p, 'マネ 花子');
    await p.fill('form[data-form="mlogin"] input[name="pin"]', 'test-mgr-01');
    await p.click('form[data-form="mlogin"] button[type="submit"]'); await p.waitForSelector('.board', { timeout: 25000 }); await skipSetup(p);
    // 動画の「確認」の一覧で 429（混み合い）の HTML
    await hook(p, '/__html?n=1&op=clips&status=429');
    await p.evaluate(() => { location.hash = '#clips/queue'; });
    await p.waitForSelector('.clip-err, .clip-grid, .empty:not(.loading)', { timeout: 20000 }).catch(() => {});
    ok(await p.locator('.clip-err [data-act="clips-retry"]').count() === 1, '動画の一覧で 429（混み合い）の HTML が返ると「読み込めませんでした［もう一度］」');
    if (await p.locator('.clip-err [data-act="clips-retry"]').count()) await p.click('.clip-err [data-act="clips-retry"]');
    await p.waitForFunction(() => !document.querySelector('.clip-err') && !document.querySelector('#main .loading'), null, { timeout: 20000 }).catch(() => {});
    ok(await p.locator('.clip-err').count() === 0 && (await p.locator('.clip-grid').count() > 0 || /確認が要る動画はありません/.test(await p.locator('#main').innerText())), '［もう一度］で一覧が出る');
    await p.evaluate(() => { location.hash = '#record'; }); await p.waitForSelector('.rec-row', { timeout: 20000 });
    const row = p.locator('.rec-row:not(.on):not(.locked)').first();
    const who = await row.locator('.rec-n b').innerText();
    await row.locator('.rec-btn').click();
    await p.click('[data-act="rec-confirm"]'); await p.waitForSelector('[data-act="rec-save"]');
    // 1回目：サーバーは保存したが、返事が HTML（保存できたかどうか、画面からはわからない）
    await hook(p, '/__html?n=1&op=saveRecords&status=500&done=1');
    await opsOf(p);
    await p.click('[data-act="rec-save"]');
    await p.waitForSelector('#sheet-root .form-err, #sheet-root .sheet-err, .sheet .err', { timeout: 20000 }).catch(() => {});
    await p.waitForTimeout(500);
    const errT = await p.locator('#sheet-root').innerText().catch(() => '');
    ok(/正しい返事がありませんでした/.test(errT), '保存で HTML が返ると、確認の画面のまま「サーバーから正しい返事がありませんでした」と出る');
    ok(await p.locator('.rec-row.changed').count() === 1, '入れた内容は消えない（もう一度押せる）');
    await shot(p, '05-save-html');
    // 2回目：ふつうに返る。同じ記録が二重にならない
    await p.evaluate(() => { const b = document.querySelector('[data-act="rec-save"]'); b.click(); b.click(); });
    await p.waitForFunction(() => [...document.querySelectorAll('.toast')].some((t) => /保存しました/.test(t.textContent)), null, { timeout: 20000 }).catch(() => {});
    ok((await toasts(p)).some((t) => /保存しました/.test(t)) && await p.locator('.rec-row.changed').count() === 0, 'もう一度「保存」を押すと保存できる');
    const ops = await opsOf(p);
    ok(ops.filter((o) => /^saveRecords/.test(o)).length === 2, '2回目は、続けて押しても1回だけ送る（1回目と合わせて2回）');
    const st = await p.evaluate(() => fetch('/exec', { method: 'POST', body: JSON.stringify({ op: 'state', token: localStorage.getItem('kintoreTest.token') ? JSON.parse(localStorage.getItem('kintoreTest.token')) : '' }) }).then((r) => r.json()));
    const mem = (st.members || []).find((m) => m.name === who.replace(/免除$/, ''));
    const recs = mem ? (st.records || []).filter((r) => r[0] === mem.id && r[1] === st.today) : [];
    ok(mem && recs.length === 1 && +recs[0][2] === 1, '同じ日の記録は1つだけ（二重にならない）');
    await p.context().close();
  }

  {
    console.log('■ Google のエラー画面（HTML）が返ったとき：動画の「送る」');
    const { p } = await mk();
    await register(p, '石川 大地', 'ishi-pin-1');
    await p.click('form[data-form="register"] button[type="submit"]'); await p.waitForSelector('.board', { timeout: 25000 }); await skipSetup(p);
    // ① が HTML（サーバーは何もしていない）
    await hook(p, '/__html?n=1&op=clipStart&status=200');
    await opsOf(p);
    await shootAndSend(p);
    await p.waitForSelector('[data-act="cam-meter-close"]', { timeout: 30000 }).catch(() => {});
    const mt = await p.locator('#cam-meter').innerText().catch(() => '');
    ok(/まだ送れていません/.test(mt) && /自動で送ります/.test(mt), '「送る」で HTML が返ると、捨てずに「まだ送れていません」（つながったら送る）（' + mt.replace(/\s+/g, ' ').slice(0, 50) + '）');
    await shot(p, '06-send-html');
    await p.click('[data-act="cam-meter-close"]').catch(() => {});
    await p.waitForSelector('.cam', { state: 'detached', timeout: 10000 }).catch(() => {});
    await p.waitForSelector('.banner [data-act="clip-retry"]', { timeout: 15000 }).catch(() => {});
    ok(/送れていない動画が1本/.test(await p.locator('.banner').allInnerTexts().then((x) => x.join(' ')).catch(() => '')), 'ホームに「送れていない動画が1本あります［送る］」');
    if (await p.locator('.banner [data-act="clip-retry"]').count()) await p.click('.banner [data-act="clip-retry"]');
    await p.waitForFunction(() => !localStorage.getItem('kintoreTest.clipQueue'), null, { timeout: 40000 }).catch(() => {});
    await p.waitForTimeout(2500);
    const ops = await opsOf(p);
    const mine = await p.evaluate(() => fetch('/exec', { method: 'POST', body: JSON.stringify({ op: 'clips', nothumb: true, token: JSON.parse(localStorage.getItem('kintoreTest.token')) }) }).then((r) => r.json()));
    const meId = await p.evaluate(() => fetch('/exec', { method: 'POST', body: JSON.stringify({ op: 'state', token: JSON.parse(localStorage.getItem('kintoreTest.token')) }) }).then((r) => r.json()).then((s) => s.me.id));
    ok(!(await p.evaluate(() => localStorage.getItem('kintoreTest.clipQueue'))) && (mine.clips || []).filter((c) => c.m === meId).length === 1, '送り直すと届き、動画は1本だけ（' + ops.filter((o) => /^clip(Start|Upload)/.test(o)).join(' ').replace(/@\d+/g, '') + '）');
    await p.context().close();
  }

  {
    console.log('■ Google のエラー画面（HTML）が返ったとき：動画の「送る」（サーバーは受け取っていた）');
    const { p } = await mk();
    await register(p, '小川 陽向', 'ogawa-pin-1');
    await p.click('form[data-form="register"] button[type="submit"]'); await p.waitForSelector('.board', { timeout: 25000 }); await skipSetup(p);
    await hook(p, '/__html?n=1&op=clipStart&status=200&done=1');
    await shootAndSend(p);
    await p.waitForFunction(() => !!document.querySelector('[data-act="cam-meter-close"]') || !document.querySelector('.cam'), null, { timeout: 30000 }).catch(() => {});
    await p.click('[data-act="cam-meter-close"]').catch(() => {});
    await p.waitForSelector('.cam', { state: 'detached', timeout: 10000 }).catch(() => {});
    if (await p.locator('.banner [data-act="clip-retry"]').count()) await p.click('.banner [data-act="clip-retry"]');
    await p.waitForFunction(() => !localStorage.getItem('kintoreTest.clipQueue'), null, { timeout: 40000 }).catch(() => {});
    await p.waitForTimeout(2500);
    const tok = await p.evaluate(() => JSON.parse(localStorage.getItem('kintoreTest.token')));
    const s = await p.evaluate((t) => fetch('/exec', { method: 'POST', body: JSON.stringify({ op: 'state', token: t }) }).then((r) => r.json()), tok);
    const mine = await p.evaluate((t) => fetch('/exec', { method: 'POST', body: JSON.stringify({ op: 'clips', nothumb: true, token: t }) }).then((r) => r.json()), tok);
    const my = (mine.clips || []).filter((c) => c.m === s.me.id);
    ok(my.length === 1 && my[0].nv === 0, 'サーバーが受け取ったあとで HTML が返っても、送り直しで二重にならず、動画も届く（' + my.length + '本）');
    ok((s.records || []).filter((r) => r[0] === s.me.id && r[1] === s.today && +r[2] === 1).length === 1, '「実施した」も1つだけ');
    await p.context().close();
  }

  ok(errors.length === 0, '画面のエラーなし' + (errors.length ? '：' + errors.join(' / ') : ''));
  console.log('\n合格 ' + pass + ' / 不合格 ' + fail);
  if (fail) console.log('不合格：\n- ' + failed.join('\n- '));
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
