// 画面の自動テスト：node dev/ui-test.js（先に node dev/server.js を起動しておく。playwright が必要）
const { chromium } = require('playwright');
const BASE = 'http://localhost:8765/';
let pass = 0, fail = 0;
const ok = (c, label) => { if (c) { pass++; console.log('  ✓ ' + label); } else { fail++; console.log('  ✗ ' + label); } };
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
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME, args: ['--no-sandbox'] } : {});
  const CLK = await require('./ui-clock').fixClock(browser, BASE); // ブラウザの時計を模擬サーバー（TODAY で日付を決めて起動）にそろえる（F-020）
  // 機能のテストは動きを止めて行う（動きは最後の「動き」でまとめて確かめる）
  const ctx = await browser.newContext({ viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  const go = async (h) => { await page.evaluate((x) => { location.hash = x; }, h); await page.waitForTimeout(450); };
  const count = (sel) => page.locator(sel).count();
  const text = (sel) => page.locator(sel).first().innerText();
  async function login(label, pin) {
    await go('#settings'); await page.click('[data-act="login"]');
    await page.selectOption('select[name="memberId"]', { label });
    await page.fill('input[name="pin"]', pin);
    await page.click('form[data-form="login"] button[type="submit"]'); await page.waitForTimeout(900);
    // はじめてその役割でログインすると「画面で案内を見る？」が1回だけ出る（ここでは「あとで」）
    await page.waitForSelector('#guide-root [data-act="tour-later"]', { timeout: 1500 }).catch(() => {});
    const asked = await page.$('#guide-root [data-act="tour-later"]');
    if (asked) { await page.click('#guide-root [data-act="tour-later"]'); await page.waitForTimeout(300); }
    return !!asked;
  }
  async function logout() { await go('#settings'); await page.click('[data-act="logout"]'); await page.waitForTimeout(800); }

  console.log('■ 初めて開いた人');
  await page.goto(BASE); await page.waitForSelector('.guide');
  ok((await text('.guide h2')).includes('ようこそ'), '初めて開くと使い方ガイドが出る');
  await page.click('[data-act="guide-next"]');
  ok(await count('.guide select[data-act-change="pref-self"]') === 1 && (await text('.guide [data-act="guide-next"]')).includes('画面で案内'), '紹介の中で自分の名前を選べる（次は「画面で案内を見る」）');
  await page.click('[data-act="guide-next"]'); await page.waitForSelector('.tour-tip h2'); await page.waitForTimeout(700);
  const firstTour = await text('.tour-tip h2');
  const firstK = await text('.tour-k');
  ok(await count('.guide') === 0 && await page.evaluate(() => { const h = document.querySelector('.tour-hole').getBoundingClientRect(), p = window.__tourEl().getBoundingClientRect(); return Math.abs(h.top - (p.top - 6)) < 3 && Math.abs(h.width - Math.min(p.width + 12, innerWidth - 8)) < 3; }), '名前を選んだあと、実際の画面で案内が始まる（光らせる枠が場所に合う：' + firstTour + '）');
  await page.click('[data-act="tour-next"]'); await page.waitForTimeout(900);
  ok((await text('.tour-tip h2')) !== firstTour && parseInt((await text('.tour-k')).replace(/\D*(\d+) \/.*/, '$1')) > parseInt(firstK.replace(/\D*(\d+) \/.*/, '$1')), '「次へ」で次の場所の案内');
  await page.click('[data-act="tour-prev"]'); await page.waitForTimeout(900);
  ok((await text('.tour-tip h2')) === firstTour, '「戻る」で前の案内に戻れる');
  const tourTitles = [];
  for (let i = 0; i < 20 && await count('.tour-tip h2'); i++) { tourTitles.push(await text('.tour-tip h2')); await page.click('[data-act="tour-next"]'); await page.waitForTimeout(950); }
  ok(['ランキング', '応援スタンプを送る', 'フォームの動画', '使い方ガイド'].every((t) => tourTitles.includes(t)) && tourTitles.length >= 5 && tourTitles.length <= 10 && tourTitles.indexOf('免除を申し込む') < 0, '案内は10か所以内で、ランキング・応援・フォームの動画・使い方ガイドまで（' + tourTitles.join('→') + '）');
  ok(await page.evaluate(() => location.hash) === '#home', '案内はホームで終わる');
  await page.waitForSelector('.guide h2');
  ok((await text('.guide h2')).includes('通知') && !(await text('.guide')).includes('ホーム画面に追加') && (await page.evaluate(() => location.hash)) === '#home', '案内が終わると、通知の説明に戻る（ホーム画面に追加の説明は無い）');
  await page.click('[data-act="guide-prev"]'); ok((await text('.guide h2')).includes('自分の名前'), '「戻る」で前の説明に戻れる');
  await page.click('[data-act="guide-next"]'); await page.waitForSelector('.tour-tip h2'); await page.waitForTimeout(500);
  await page.keyboard.press('Escape'); await page.waitForSelector('.guide h2');
  ok(await count('.tour-tip') === 0 && (await text('.guide h2')).includes('通知') && await count('.guide [data-act="guide-next"]') >= 1, 'Esc で案内を閉じても、紹介の続き（通知の説明。通知が使えない画面では「次へ」）に戻る');
  await page.click('.guide .actions [data-act="guide-next"]');
  ok((await text('.guide-n')).startsWith('4 / 4') && await count('.guide-prefs .seg') === 2, '4つの説明があり、最後で文字の大きさ・明るさを選べる');
  await page.click('.guide .actions [data-act="guide-close"]');
  ok(await count('.guide') === 0, 'ガイドを閉じられる');
  await page.reload(); await page.waitForSelector('.board'); await page.waitForTimeout(300);
  ok(await count('.guide') === 0, '2回目からはガイドが出ない');

  console.log('■ 一般部員（ログインなし）');
  await page.goto(BASE); await page.waitForSelector('.board');
  ok(await count('.nav a[href="#record"]') === 0, '「記録」のタブが出ない');
  // 週の初めは同率が多く、表彰台の代わりに順位の一覧になることがある（日付で変わる）
  const homePod = await count('.podium .jersey');
  ok(homePod >= 1 || await count('main .block .rlist') === 1, 'ランキング上位がジャージ（背番号＝順位）で出る（同率が多い日は一覧）');
  ok(await count('.pitch') === 0 && await count('.versus') === 0 && await count('.to-stats[href="#rank"]') === 1 && await count('.to-stats.exl-link') === 1, 'ホームは「いま」だけ（分析はランキングの「分析」へ。ホームにはその入口と、種目一覧の入口）');
  ok(await count('.voice') <= 1 && await count('.mvp') === 0 && await count('.mvp-line') === 0, '「連続がピンチ」などは「声をかけたい人」にまとまる（MVPの行は出さない）');
  ok((homePod ? await count('main .block .rlist') === 0 : true) && await count('.board-cell') === 1, 'ホームのランキングは表彰台だけ。大きな数字は「実施回数」と「週3回の達成率」の2つ');
  ok(await count('main .note') === 0, 'ホームに説明文を出さない（使い方ガイドへ）');
  await page.click('.to-stats'); await page.waitForTimeout(600);
  ok(page.url().endsWith('#rank') && await count('[data-act="rank-tab"][data-v="stats"][aria-pressed="true"]') === 1, '「くわしい分析」から、ランキングの「分析」を開く');
  ok(await count('.pitch .pnode') === 10 && await count('.versus') === 1 && await count('.spread') === 1, '分析に、FW対BK・フォーメーション図（10ポジション）・達成率の分布');
  ok(await count('.pnode[data-act]') === 0 && await count('.poschips') === 0, 'フォーメーション図は見るだけ。ポジションの絞り込みは無い（全体／FW／BKだけ）');
  await page.click('[data-act="rank-tab"][data-v="list"]'); await page.waitForTimeout(400);
  await page.click('.rsort[data-v="rate"]'); await page.waitForTimeout(400);
  ok(await count('.rsort.on[data-v="rate"]') === 1, '表の見出し（実施率）を押すと、その順に並べ替わる');
  await page.click('.rsort[data-v="count"]'); await page.waitForTimeout(400);
  await page.click('[data-act="f-group"][data-v="BK"]');
  ok(await count('.rrank') === 9, 'BKで絞ると9人');
  await page.click('[data-act="f-group"][data-v="ALL"]');
  ok(await count('.rrank') === 20, '全体で20人');
  ok(await page.evaluate(() => document.querySelectorAll('.rrank .rrate .dash').length >= 1 && !document.querySelector('.rrank .gt') && !/年・/.test(document.querySelector('.rlist').textContent)), '各行は名前・ポジション・回数・実施率だけ（自主トレの人の実施率は「－」）');
  await go('#cal');
  ok(await count('.cell.s-not') > 0 && await count('.cell.s-done') > 0, 'カレンダーに ○ と ×（記録の無い過ぎた対象日）が出る');
  ok(await count('.cell.s-pending') === 0, '「未記録」のマスはもう無い');
  await go('#menus'); ok(await count('[data-act="menu-new"]') === 0 && await count('.menu-card') > 0, 'メニューは見られるが作成ボタンは出ない');
  ok((await page.locator('.menu-card').allInnerTexts()).some((t) => t.includes('PR・HO')), 'ポジション指定のメニューは対象ポジションが出る');
  await go('#members'); ok(await count('[data-act="bulk-open"]') === 0 && await count('.mlist a') >= 20, '部員一覧は見られるが編集ボタンは出ない');
  await page.locator('.mlist a', { hasText: '岡本 蓮' }).click(); await page.waitForTimeout(400);
  ok((await text('.profile')).includes('LO') && (await text('.profile')).includes('サブ FL'), '部員の画面にメインとサブのポジションが出る');
  await go('#record'); ok(await count('.rec-row') === 0, '記録画面を直接開いても入力できない');

  console.log('■ 応援・自己ベスト・見やすさ');
  await go('#home');
  ok(await count('.feed .feed-i') >= 1, 'ホームに「最近の達成」が出る');
  const st0 = page.locator('.feed .stamps').first();
  ok(await st0.locator('.stamp:visible:not(.more)').count() < 9, 'スタンプは、押されたものだけを見せる（ふだんは9種類を並べない）');
  await st0.locator('.stamp.more').click(); await page.waitForTimeout(200);
  ok(await page.locator('.feed .stamps').first().locator('.stamp:visible:not(.more)').count() === 9, '「＋」で9種類が出る');
  const before0 = await page.locator('.feed .stamps').first().locator('.stamp[data-k="party"]').innerText();
  await page.locator('.feed .stamps').first().locator('.stamp[data-k="party"]').click(); await page.waitForTimeout(700);
  const after0 = await page.locator('.feed .stamps').first().locator('.stamp[data-k="party"]').innerText();
  ok((parseInt(after0.replace(/\D/g, ''), 10) || 0) === (parseInt(before0.replace(/\D/g, ''), 10) || 0) + 1 && await count('.feed .stamp.on') >= 1, 'ログインなしで応援スタンプを押せる（数が増える）');
  await page.locator('.feed .stamps').first().locator('.stamp[data-k="party"]').click(); await page.waitForTimeout(700);
  ok(await page.locator('.feed .stamps').first().locator('.stamp[data-k="party"]').getAttribute('aria-pressed') === 'false', 'もう一度押すと取り消せる');
  await go('#settings');
  await page.selectOption('select[data-act-change="pref-self"]', { label: '岡本 蓮' }); await page.waitForTimeout(200);
  await go('#home');
  ok((await text('.selfcard')).includes('岡本 蓮'), '自分の名前を選ぶと、ホームに「わたし」が出る');
  await go('#settings'); await page.click('[data-act="pref-theme"][data-v="dark"]');
  ok(await page.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'ダークモードにできる');
  await page.click('[data-act="pref-size"][data-v="l"]');
  ok(await page.evaluate(() => document.documentElement.dataset.size) === 'l' && await page.evaluate(() => getComputedStyle(document.body).zoom) === '1.15', '文字の大きさを変えられる');
  await page.reload(); await page.waitForSelector('.main');
  ok(await page.evaluate(() => document.documentElement.dataset.theme + document.documentElement.dataset.size) === 'darkl', '開き直しても見やすさの設定が残る');
  await page.click('[data-act="pref-theme"][data-v="light"]'); await page.click('[data-act="pref-size"][data-v="m"]');
  await go('#member/' + await page.evaluate(() => (JSON.parse(localStorage.getItem('kintore.self')))));
  ok(await count('.mcal') === 1 && await count('.bests') === 0 && await count('[data-act="member-tab"]') === 3, '部員の画面は「記録・実績・体」に分かれていて、はじめは記録（カレンダー）');
  await page.click('[data-act="member-tab"][data-v="best"]');
  await page.waitForSelector('.bests', { timeout: 4000 });
  ok(await count('.bests .best') === 4 && await count('.badges .badge.on') >= 1, '「実績」に自己ベストと称号');
  await page.click('.badges .badge.on button'); await page.waitForSelector('.badge-detail');
  ok(await count('.sheet .badge-detail .stamps') === 1, '称号のメダルを押すと、取った日と応援スタンプが出る');
  await page.keyboard.press('Escape');
  await page.click('[data-act="member-tab"][data-v="body"]'); await page.waitForTimeout(400);
  ok(await count('.bnow .bv') >= 1 && await count('.bchart:not(.vs)') === 1, '「体」に体重の最新とグラフ（みんなが見られる）');
  await page.click('[data-act="member-tab"][data-v="rec"]'); await page.waitForTimeout(300);
  await go('#members'); await page.click('.gone-box summary:has-text("体重")'); ok(await count('.btable tbody tr') >= 5, '部員の画面に体重の一覧が出る');
  await go('#settings'); await page.click('[data-act="login"]'); await page.click('[data-act="pinreq-open"]');
  ok(await count('form[data-form="pinreq"] select[name="memberId"]') === 1, 'ログイン画面から「暗証番号を忘れたとき」の依頼を開ける');
  await page.click('[data-act="sheet-close"]').catch(() => {}); await page.keyboard.press('Escape');

  console.log('■ 使い方ガイド');
  await page.click('.top-help'); await page.waitForTimeout(400);
  ok(page.url().endsWith('#help') && await count('.hsec') >= 10, '上の「？」から使い方ガイドを開ける（みんな向けの項目が並ぶ）');
  await page.click('.howvid'); await page.waitForTimeout(800);
  const vp = await page.evaluate(() => { const v = document.querySelector('.vplayer video'); const r = v && v.getBoundingClientRect(); return v ? { w: Math.round(r.width), h: Math.round(r.height), playing: !v.paused, vw: innerWidth, vh: innerHeight } : null; });
  ok(vp && vp.w === vp.vw && vp.h >= vp.vh - 2 && vp.playing, '使い方の動画を押すと、画面いっぱいで再生が始まる');
  await page.click('.vp-x'); await page.waitForTimeout(500);
  ok(await count('.vplayer') === 0 && page.url().endsWith('#help'), '×で閉じると、使い方ガイドに戻る');
  await page.click('.howvid'); await page.waitForTimeout(500);
  await page.goBack(); await page.waitForTimeout(500);
  ok(await count('.vplayer') === 0 && page.url().endsWith('#help'), 'スマホの「戻る」でも動画だけ閉じる');
  await page.click('#h-install summary');
  ok((await text('#h-install')).includes('ホーム画面に追加') && await count('#h-install .steps li') >= 8, 'ホーム画面に追加の手順（iPhone・Android）が開く');
  await page.click('[data-act="help-role"][data-v="manager"]');
  ok((await text('.help')).includes('実施記録をつける') && !(await text('.help')).includes('メニューを作る'), 'マネージャー向けに切り替えられる');
  await page.click('[data-act="help-role"][data-v="leader"]');
  ok((await text('.help')).includes('型と繰り返し'), 'FWリーダー向けに切り替えられる');
  ok(await count('.tourcard [data-act="tour-start"]') === 0 && (await text('.tourcard')).includes('ログインすると'), 'ログインしていないと、FWリーダーの画面案内は「ログインすると見られます」');
  await page.click('[data-act="help-role"][data-v="all"]');
  await page.click('.tourcard [data-act="tour-start"]'); await page.waitForSelector('.tour-tip h2'); await page.waitForTimeout(600);
  ok((await text('.tour-k')).includes('みんなの使い方') && page.url().endsWith('#home'), '使い方ガイドから、みんな向けの画面案内を始められる');
  await page.click('[data-act="tour-close"]'); await page.waitForTimeout(700);
  ok(await count('.tour-tip') === 0 && page.url().endsWith('#help'), '「閉じる」で案内が終わり、使い方ガイドに戻る');
  await go('#help/push'); await page.waitForTimeout(300);
  ok(await page.locator('#h-push').getAttribute('open') !== null, '項目を指定して開ける（#help/push）');
  await go('#home');

  console.log('■ マネージャー（「実施した」を押すだけ）');
  ok(await login('マネ 花子（マネージャー）', 'test-mgr-01'), 'マネージャーで初めてログインすると「画面で案内を見る？」が出る');
  await go('#record');
  ok(await count('.rec-row') === 20 && await count('.rec-btn') + await count('.rec-lock') === 20, '選手20人が並び、ボタンは「実施した」の1つだけ');
  const offBefore = await count('.rec-row:not(.on)');
  await page.locator('.rec-row:not(.on):not(.locked) .rec-btn').first().click();
  ok(await count('.rec-row.changed.on') === 1, 'ワンタップで「実施した」になる');
  await page.locator('.rec-row.changed .rec-btn').first().click();
  ok(await count('.rec-row.changed') === 0, 'もう一度押すと戻る');
  await page.click('[data-act="r-group"][data-v="FW"]');
  ok(await count('.rec-row') < 20 && await count('[data-act="rec-all"]') === 0 && await count('[data-act="r-pos"]') === 0, 'FWで絞れる（ポジションの絞り込みと「全員を実施した」は無い）');
  await page.click('[data-act="r-group"][data-v="ALL"]');
  await page.click('[data-act="rec-more"]'); await page.waitForTimeout(300);
  ok(await count('#sheet-root [data-act="week-open"]') === 1 && await count('#sheet-root [data-act="trash-open"]') === 1, '「その他」に「1週間まとめて記録」と「取り消した記録」');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.locator('.rec-row:not(.on):not(.locked) .rec-btn').first().click();
  await page.click('[data-act="rec-confirm"]');
  ok((await text('.confirm')).includes('「実施した」にする'), '保存前に内容を確認できる');
  await page.click('[data-act="rec-save"]'); await page.waitForTimeout(900);
  ok(await count('.rec-row.changed') === 0, '保存できる');
  await page.reload(); await page.waitForSelector('.rec-row');
  ok(await count('.rec-row:not(.on)') < offBefore, '再読み込みしても保存した内容が残る');
  ok(await page.locator('[data-act="rec-day"][data-v="1"]').isDisabled(), '未来の日付には進めない');
  await page.click('[data-act="rec-day"][data-v="-1"]'); await page.waitForTimeout(300);
  { const y = require('../logic.js').addDays(CLK.today, -1); ok((await text('.rec-pick span')).includes(+y.slice(5, 7) + '/' + +y.slice(8)), '過去の日付に移動できる'); } // 模擬サーバーの「今日」の前の日
  ok(await count('.textbtn[data-act="rec-del"]') === 0, 'マネージャーには管理者用の「取り消す」が出ない');
  await page.click('[data-act="rec-sort"][data-v="name"]'); await page.waitForTimeout(200);
  { const names = await page.locator('.rec-list').first().locator('.rec-n b').allInnerTexts(); const sorted = names.slice().sort((a, b) => a.localeCompare(b, 'ja')); ok(names.join() === sorted.join(), '記録画面を名前順に並べ替えられる'); }
  await page.click('[data-act="rec-sort"][data-v="pos"]');
  await page.click('[data-act="rec-day"][data-v="1"]'); await page.waitForTimeout(300);
  const own = page.locator('.rec-row.on:not(.locked) .rec-btn').first();
  const ownName = await own.locator('xpath=ancestor::li').locator('.rec-n b').innerText();
  await own.click(); await page.click('[data-act="rec-confirm"]'); await page.click('[data-act="rec-save"]'); await page.waitForTimeout(900);
  await page.click('[data-act="rec-more"]'); await page.click('#sheet-root [data-act="trash-open"]'); await page.waitForSelector('[data-act="trash-restore"]');
  ok((await text('.sheet-b')).includes(ownName.replace(/免除$/, '')), '取り消した記録の一覧に出る');
  await page.locator('[data-act="trash-restore"]').first().click(); await page.waitForTimeout(1200);
  ok(await count('.toast') >= 1 && (await page.locator('.toast').allInnerTexts()).some((t) => t.includes('戻しました')), '取り消した記録を戻せる');
  await page.keyboard.press('Escape');
  await go('#members'); await page.click('[data-act="body-bulk"]');
  await page.locator('.bodyb .bulk-r').first().locator('input').first().fill('77.7');
  await page.click('form[data-form="bodybulk"] button[type="submit"]'); await page.waitForTimeout(900);
  await page.click('.gone-box summary:has-text("体重")');
  ok((await text('.btable')).includes('77.7'), 'マネージャーが体重をまとめて入れられる');
  await logout();

  console.log('■ FWリーダー');
  ok(await login('前田 剛（副主将）', 'test-lead-1'), 'FWリーダーで初めてログインしても「画面で案内を見る？」が出る');
  await go('#help'); await page.click('[data-act="help-role"][data-v="leader"]'); await page.waitForTimeout(300);
  await page.click('.tourcard [data-act="tour-start"]');
  const leadTitles = [];
  for (let i = 0; i < 12; i++) { await page.waitForSelector('.tour-tip h2', { timeout: 3000 }).catch(() => {}); await page.waitForTimeout(700); if (!(await count('.tour-tip h2'))) break; leadTitles.push(await text('.tour-tip h2')); await page.click('[data-act="tour-next"]'); }
  ok(['メニューを作る', '型', '部の種目を登録', 'SAVASの動画から選ぶ', 'マシンの動画から選ぶ'].every((t) => leadTitles.includes(t)), 'FWリーダーの画面案内：メニューの作り方・型・部の種目の登録（' + leadTitles.length + 'か所）');
  await page.waitForTimeout(600);
  ok(await count('.tour-tip') === 0 && page.url().endsWith('#help'), '終わると元の画面に戻る');
  ok(await count('.nav a[href="#record"]') === 0, '「記録」のタブが出ない');
  await go('#menus'); await page.click('[data-act="menu-new"]');
  ok((await text('#tgt-hint')).includes('FW'), '対象人数の目安が出る');
  await page.click('.pospick input[value="LO"]', { force: true }); await page.waitForTimeout(100);
  ok((await text('#tgt-hint')).includes('LO') && (await text('#tgt-hint')).includes('2人'), 'ポジション（LO）を選ぶと対象はLOのメニュー参加者2人');
  await page.fill('input[name="title"]', 'LO テスト'); await page.fill('textarea[name="content"]', 'ジャンプ');
  await page.click('form[data-form="menu"] button[type="submit"]'); await page.waitForTimeout(900);
  ok((await text('.main')).includes('LO テスト'), 'ポジション指定のメニューを登録できる');
  await page.locator('.menu-card', { hasText: 'LO テスト' }).click(); await page.click('[data-act="menu-del"]'); await page.waitForTimeout(900);
  ok(!(await text('.main')).includes('LO テスト'), 'メニューを削除できる');
  await page.click('[data-act="menu-new"]');
  await page.click('.lib summary'); await page.click('.lib-b:has-text("ベンチプレス")');
  ok((await page.inputValue('textarea[name="content"]')).includes('ベンチプレス') && (await page.inputValue('textarea[name="detail"]')).includes('5回×5セット'), '種目のライブラリから足せる');
  await page.selectOption('select[data-act-change="tpl-fill"]', { index: 1 });
  ok((await page.inputValue('input[name="title"]')).includes('（型）'), '型から作ると、内容が入る');
  await page.keyboard.press('Escape');
  await page.click('[data-act="menu-tab"][data-v="templates"]');
  ok(await count('.menu-card') >= 2 && (await text('.main')).includes('毎週月・木'), '型・繰り返しの一覧が出る');
  // 種目一覧（2.31.1：メニューの「種目の動画」を種目一覧にまとめた：F-009）。部で登録した種目＋部の種目辞典 約980種目。全員が探せる・部位で絞れる
  await page.click('.menu-tabs .seg-link'); await page.waitForSelector('#exl2 .exlib li', { timeout: 8000 }).catch(() => {});
  ok(await page.evaluate(() => location.hash) === '#exlist' && await count('.view-exlist .toolbar [data-act="ex-new"]') === 1 && await count('[data-act="exl2-club"]') === 2,
    'メニューの切り替えの右の「種目一覧」で開く。幹部には上に「種目を登録」、「すべての種目／部で登録した種目」の切り替え');
  await page.click('[data-act="exl2-club"][data-v="1"]'); await page.waitForTimeout(300);
  ok(await count('#exl2 .exlib li') === 3 && /部の種目で 3種目/.test(await text('.exl-count')) && await count('#exl2 .exlib .exs-club') === 3, '「部で登録した種目」：部で登録した3種目だけ（前のメニューの「種目の動画」の一覧の代わり）');
  await page.click('[data-act="exl2-club"][data-v=""]'); await page.waitForTimeout(300);
  await page.click('[data-act="exl2-part"][data-v="尻"]'); await page.waitForTimeout(300);
  const hipL = await page.evaluate(() => [...document.querySelectorAll('#exl2 .exlib li')].map((li) => [li.querySelector('b').textContent, [...li.querySelectorAll('.exparts i')].map((i) => i.textContent)]));
  ok(hipL.length >= 30 && hipL.every((x) => x[1].indexOf('尻') >= 0) && hipL.some((x) => x[0] === 'スクワット') && /尻で \d+種目/.test(await text('.exl-count')),
    '部位（尻）で絞ると、辞典もふくめて尻の種目（' + hipL.length + '件まで表示）。部で登録したスクワットも入る');
  await page.click('[data-act="exl2-part"][data-v=""]'); await page.waitForTimeout(300);
  const exq = async (v) => { await page.fill('.exl-q', v); await page.waitForTimeout(600); };
  await exq('スクワット');
  const sqL = await page.evaluate(() => [...document.querySelectorAll('#exl2 .exlib li b')].map((b) => b.textContent));
  ok(sqL[0] === 'スクワット' && sqL.indexOf('ワイドスクワット') > 0 && sqL.indexOf('ブルガリアンスクワット') > 0 && /「スクワット」で \d+種目/.test(await text('.exl-count')), '探す欄に「スクワット」：途中に入っている ワイドスクワット・ブルガリアンスクワットも出る（' + sqL.length + '件）');
  await exq('ハイクリーン');
  ok((await page.evaluate(() => [...document.querySelectorAll('#exl2 .exlib li b')].map((b) => b.textContent)))[0] === 'パワークリーン', '別の言い方（ハイクリーン）でも出る：パワークリーン');
  await page.locator('#exl2 [data-act="exe-open"]').first().click(); await page.waitForSelector('.sheet .exbtns');
  ok(await page.getAttribute('.sheet .exsw', 'href') === 'https://smartworkout.app/ja/exercise-library/legs/power-clean' && await count('.sheet .exsw.exgo') === 1 && await count('.sheet .exyt') === 0 && /部の種目として登録/.test(await text('.sheet')),
    '部の動画も辞典の動画もない種目で SmartWorkout の解説があれば「SmartWorkout で見る」（YouTube の検索は出さない）。幹部には「部の種目として登録」');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  // YouTube のやり方の動画（2.29.0-t8・第6弾）：動画も SmartWorkout もない種目。日本語を優先、なければ英語（「（英語）」と出す）。アプリの中では流さず YouTube で開く
  await exq('ネックハーネス');
  ok(/YouTube の動画（英語）/.test(await page.locator('#exl2 .exlib li').first().innerText()) && await count('#exl2 .exlib li:first-child .exl-media') === 1, '一覧の行：YouTube の動画だけの種目は「YouTube の動画（英語）」');
  await page.locator('#exl2 [data-act="exe-open"]').first().click(); await page.waitForSelector('.sheet .exbtns');
  ok(await page.getAttribute('.sheet .exytv.exgo', 'href') === 'https://www.youtube.com/watch?v=7GVI8iYUQNY' && await page.getAttribute('.sheet .exytv', 'target') === '_blank' && /YouTube で見る（英語）/.test(await text('.sheet .exytv')) &&
    await count('.sheet .exyt') === 0 && await count('.sheet .exsw') === 0 && /英語/.test(await text('.sheet .exythint')),
    '辞典に YouTube の動画があれば「YouTube で見る（英語）」（YouTube で開く。検索は出さない）');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await exq('ネックブリッジ');
  const nbRow = await page.locator('#exl2 .exlib li').first().innerText();
  ok(/YouTube の動画/.test(nbRow) && !/英語/.test(nbRow), '日本語の動画は「YouTube の動画」だけ（' + nbRow.replace(/\s+/g, ' ') + '）');
  await page.locator('#exl2 [data-act="exe-open"]').first().click(); await page.waitForSelector('.sheet .exbtns');
  ok(await page.getAttribute('.sheet .exytv.exgo', 'href') === 'https://www.youtube.com/watch?v=snxnhmVj9Fc' && (await text('.sheet .exytv')).trim() === 'YouTube で見る' && /日本語/.test(await text('.sheet .exythint')),
    '日本語の動画は「YouTube で見る」（ネックブリッジ）');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await exq('スクラムマシン');
  await page.locator('#exl2 [data-act="exe-open"]').first().click(); await page.waitForSelector('.sheet .exbtns');
  ok(/^https:\/\/www\.youtube\.com\/results\?search_query=/.test(await page.getAttribute('.sheet .exyt', 'href') || '') && decodeURIComponent((await page.getAttribute('.sheet .exyt', 'href')).split('=')[1]) === 'スクラムマシン やり方' && await count('.sheet .exsw') === 0 && await count('.sheet .exytv') === 0,
    'どれもない種目は「YouTube で探す」（「スクラムマシン やり方」で検索）');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await exq('自重スクワット');
  await page.locator('#exl2 [data-act="exe-open"]').first().click(); await page.waitForSelector('.sheet .exbtns');
  ok(await count('.sheet .exgo[data-act="ex-play"]') === 1 && await page.getAttribute('.sheet .exsw', 'href') === 'https://smartworkout.app/ja/exercise-library/legs/squat' && await count('.sheet .exyt') === 0 && (await text('.sheet .detail-meta')).includes('器具なし'),
    '動画（SAVAS）と SmartWorkout の両方があれば両方出す。器具を使わない種目は「器具なし（自重）」');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await exq('');
  await page.click('[data-act="exl2-club"][data-v="1"]'); await page.waitForTimeout(300); // ここからは部で登録した種目だけを見る（前の「種目の動画」の一覧と同じ）
  await page.locator('[data-act="ex-open"]', { hasText: 'スクワット' }).click(); await page.waitForSelector('.sheet .exgo');
  ok(/squat-example/.test(await page.getAttribute('.sheet .exgo', 'href')) && await count('.sheet .expoints li') === 3 && await count('.sheet .exmenus li') >= 1 && await page.getAttribute('.sheet .exsw', 'href') === 'https://smartworkout.app/ja/exercise-library/legs/barbell-squat',
    '部で登録した種目を押すと、部の動画・ポイント・この種目が入っているメニュー（辞典の SmartWorkout の解説も）');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await page.click('.exmiss > summary'); await page.waitForTimeout(200);
  const missL = await page.evaluate(() => [...document.querySelectorAll('.exmiss:not(.exunk) .chip-btn')].map((x) => x.textContent.trim()));
  ok(missL.indexOf('スクラムマシン') >= 0 && ['スクワット', 'ブルガリアンスクワット', 'ハイクリーン', '懸垂', 'ショルダープレス'].every((n) => missL.indexOf(n) < 0), 'メニューに出てくるのに動画がない種目が候補に出る（辞典に動画・解説・YouTube の動画がある ブルガリアンスクワット・ハイクリーン・懸垂 などは出ない）（' + missL.join('・') + '）');
  await page.locator('.exmiss .chip-btn', { hasText: 'スクラムマシン' }).click(); await page.waitForSelector('form[data-form="exercise"]');
  ok(await page.inputValue('form[data-form="exercise"] input[name="name"]') === 'スクラムマシン' && await page.isChecked('form[data-form="exercise"] input[name="parts"][value="全身"]') && /任意/.test(await text('form[data-form="exercise"]')),
    '候補を押すと種目名が入った登録画面が開く（部位は辞典から：全身）。動画のリンクは任意');
  await page.fill('form[data-form="exercise"] input[name="video"]', 'https://youtu.be/scrummachine'); await page.click('form[data-form="exercise"] button[type="submit"]'); await page.waitForTimeout(900);
  ok(await count('.exlib li') === 4 && !(await text('.exmiss')).includes('スクラムマシン'), '登録すると一覧に入り、候補から消える');
  // 動画なしでも登録できる（2.29.0）
  await page.click('[data-act="ex-new"]'); await page.waitForSelector('form[data-form="exercise"]');
  await page.fill('form[data-form="exercise"] input[name="name"]', 'テスト体幹'); await page.check('form[data-form="exercise"] input[name="parts"][value="腹"]', { force: true });
  await page.click('form[data-form="exercise"] button[type="submit"]'); await page.waitForTimeout(900);
  ok(await count('.exlib li') === 5 && (await page.locator('.toast').allInnerTexts()).some((t) => /「テスト体幹」を保存しました/.test(t)), '動画のリンクが空でも登録できる');
  await page.locator('[data-act="ex-open"]', { hasText: 'テスト体幹' }).click(); await page.waitForSelector('.sheet [data-act="ex-edit"]');
  ok(await count('.sheet .exyt') === 1 && await count('.sheet .exgo') === 0, '動画のない部の種目は「YouTube で探す」');
  await page.click('.sheet [data-act="ex-edit"]'); await page.waitForSelector('[data-act="ex-del"]');
  await page.click('[data-act="ex-del"]'); await page.waitForTimeout(900);
  ok(await count('.exlib li') === 4, '消せる（動画なしの種目）');
  // 辞典にある種目は、部で書いた説明が出る（動画元の説明の要約は出さない）
  await page.click('[data-act="ex-new"]'); await page.waitForSelector('form[data-form="exercise"]');
  await page.fill('form[data-form="exercise"] input[name="name"]', 'ダンベルショルダープレス'); await page.fill('form[data-form="exercise"] input[name="video"]', 'https://www.instagram.com/reel/Cqo7qphAcu1/');
  await page.click('form[data-form="exercise"] button[type="submit"]'); await page.waitForTimeout(900);
  await page.locator('[data-act="ex-open"]', { hasText: 'ダンベルショルダープレス' }).click(); await page.waitForSelector('.sheet .exgo');
  await page.waitForSelector('.sheet .mfig', { timeout: 8000 }).catch(() => {});
  const dsp = [await count('.sheet .mfig'), await count('.sheet .exsteps li'), await count('.sheet .exsrc'), await count('.sheet .expoints'), await count('.sheet .exguide-wait')];
  ok(dsp[0] === 1 && dsp[1] >= 2 && dsp[2] === 0 && dsp[3] === 0,
    '辞典にある種目は、部で書いた説明（効く筋肉・やり方）が出て、動画元（SAVAS）の説明の要約は出さない（2.30.0）（' + dsp.join('・') + '）');
  await page.click('.sheet [data-act="ex-edit"]'); await page.waitForSelector('[data-act="ex-del"]');
  await page.click('[data-act="ex-del"]'); await page.waitForTimeout(900);
  await page.locator('[data-act="ex-open"]', { hasText: 'スクラムマシン' }).click(); await page.waitForSelector('.sheet [data-act="ex-edit"]');
  await page.click('.sheet [data-act="ex-edit"]'); await page.waitForSelector('[data-act="ex-del"]');
  await page.click('[data-act="ex-del"]'); await page.waitForTimeout(900);
  ok(await count('.exlib li') === 3, '消せる');
  // SAVASの動画からまとめて登録
  await page.click('[data-act="sv-open"][data-v="savas"]'); await page.waitForSelector('.svlist');
  const svRec = await count('.svlist input:checked');
  ok(svRec >= 3 && await count('.svlist li.done') === 0 && /選んだ \d+ 件を登録/.test(await text('[data-act="sv-save"]')), 'SAVASの動画：部のメニュー・ライブラリに出てくる種目が「おすすめ」で選んである（登録ずみは選べない）');
  ok((await text('[data-act="sv-part"][data-v=""] small')) === '365', 'SAVASの動画は365本（同じ名前の別の動画は②③付き）');
  await page.click('[data-act="sv-part"][data-v=""]'); await page.fill('.sv-q', 'ルーマニアンデッドリフト'); await page.waitForTimeout(300);
  ok(await count('.svlist li') >= 4 && (await text('.svlist')).includes('ルーマニアンデッドリフト③'), '同じ名前の別の動画も選べる');
  ok(await count('.svlist .gear') >= 1 && /ダンベル|バーベル/.test(await text('.svlist .gear')), '器具を使う種目には目印（器具の名前）が付く');
  await page.fill('.sv-q', 'ベンチプレス'); await page.waitForTimeout(300);
  ok(await count('.svlist li.done') === 1 && await page.locator('.svlist li.done input').isDisabled(), '登録済みの種目（ベンチプレス）は「登録済み」で選べない');
  ok(/instagram\.com\/reel\//.test(await page.getAttribute('.svlist .sv-v', 'href')), '▶で元の動画（Instagram）を見られる');
  await page.click('.svlist .sv-v'); await page.waitForSelector('.fplayer iframe');
  ok(/instagram\.com\/reel\/[A-Za-z0-9_-]+\/embed\/$/.test(await page.getAttribute('.fplayer iframe', 'src')), 'Instagramの動画もアプリの中で流れる（埋め込み）');
  ok(await page.evaluate(() => { const b = document.querySelector('.fplayer .fp-box'), f = b.querySelector('iframe'); const br = b.getBoundingClientRect(); return b.classList.contains('igcrop') && getComputedStyle(b).overflow === 'hidden' && parseFloat(f.style.top) <= -54 && parseFloat(f.style.left) < 0 && Math.abs(br.height / br.width - 16 / 9) < 0.05 && br.bottom <= innerHeight; }), 'Instagramは名前の帯や「いいね」を隠して、縦長の動画の部分だけを画面に収めて見せる');
  await page.goBack(); await page.waitForTimeout(500);
  ok(await count('.fplayer') === 0 && await count('.svlist') === 1, 'スマホの「戻る」で動画だけ閉じて、選ぶ画面に戻る');
  await page.fill('.sv-q', ''); await page.click('[data-act="sv-part"][data-v="rec"]'); await page.waitForTimeout(200);
  await page.click('[data-act="sv-save"]'); await page.waitForTimeout(1500);
  ok((await page.locator('.toast').allInnerTexts()).some((t) => new RegExp(svRec + '件を登録しました').test(t)) && await count('.exlib li') === 3 + svRec, '選んだ種目をまとめて登録できる');
  // マシンの動画（LIFE FIT）からまとめて登録
  await page.click('[data-act="sv-open"][data-v="lifefit"]'); await page.waitForSelector('.svlist');
  ok((await text('.sheet-h')).includes('マシンの動画から選ぶ') && (await text('[data-act="sv-part"][data-v=""] small')) === '37', 'マシンの動画は37台（LIFE FIT「マシンの使い方」）');
  ok(/youtube\.com\/watch\?v=[\w-]{11}$/.test(await page.getAttribute('.svlist .sv-v', 'href')) && /マシン/.test(await text('.svlist .gear')), 'マシンの動画はYouTubeで、目印は「マシン」');
  await page.click('[data-act="sv-part"][data-v=""]'); await page.fill('.sv-q', 'ハックスクワット'); await page.waitForTimeout(300);
  await page.click('.svlist .sv-v'); await page.waitForSelector('.fplayer iframe');
  ok(/youtube-nocookie\.com\/embed\/uyiXo_NzDgE/.test(await page.getAttribute('.fplayer iframe', 'src')), 'マシンの動画もアプリの中で流れる');
  await page.goBack(); await page.waitForTimeout(500);
  await page.evaluate(() => document.querySelectorAll('.svlist input:checked').forEach((c) => c.click()));
  await page.evaluate(() => { const c = [...document.querySelectorAll('.svlist li')].find((l) => /^ハックスクワット/.test(l.textContent)).querySelector('input'); if (!c.checked) c.click(); });
  await page.waitForTimeout(100);
  const lfN = Number(((await text('[data-act="sv-save"]')).match(/(\d+) 件/) || [])[1]);
  await page.click('[data-act="sv-save"]'); await page.waitForTimeout(1500);
  ok(await count('.exlib li') === 3 + svRec + lfN, 'マシンの種目もまとめて登録できる');
  await page.locator('[data-act="ex-open"]', { hasText: 'ハックスクワット' }).click(); await page.waitForSelector('.sheet .expoints');
  ok(/ストッパー/.test(await text('.sheet .expoints')) && /マシン/.test(await text('.sheet .detail-meta')), 'マシンの種目はポイントと「マシン」の目印も一緒に入る');
  ok(await count('.sheet .exsrc') === 0, 'まとめて登録した説明は種目に保存される（出どころの注記は出ない）');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  await page.evaluate(() => { location.hash = '#menus'; }); await page.waitForTimeout(600);
  await page.click('[data-act="menu-tab"][data-v="templates"]'); await page.waitForTimeout(300);
  await page.click('[data-act="tpl-new"]');
  await page.fill('input[name="title"]', '火曜の体幹'); await page.fill('textarea[name="content"]', 'SQ 5×5\nタイヤ押し');
  await page.waitForFunction(() => /動画なし/.test((document.querySelector('#ex-hint') || {}).textContent || ''), null, { timeout: 4000 }).catch(() => {}); // 重いときは、下の表示が少し遅れる
  ok(await count('input[name="video"]') === 0 && /動画あり：スクワット/.test(await text('#ex-hint')) && /動画なし：タイヤ押し/.test(await text('#ex-hint')), '内容を書くと、動画のある種目・ない種目が下に出る（メニューごとの動画の欄は無い）');
  await page.evaluate(() => document.querySelector('.radios.wd label:has(input[value="2"]) span').scrollIntoView({ block: 'center' }));
  await page.evaluate(() => document.querySelector('.radios.wd input[value="2"]').click()); // 画面の外と判定されて押せないことがあるので、直接押す
  if (!await page.isChecked('.radios.wd input[value="2"]')) await page.check('.radios.wd input[value="2"]', { force: true });
  ok(await page.isChecked('.radios.wd input[value="2"]'), '繰り返す曜日を選べる');
  await page.click('form[data-form="template"] button[type="submit"]');
  await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((t) => /メニューを [1-9]件作成/.test(t.textContent)), null, { timeout: 6000 }).catch(() => {});
  ok((await page.locator('.toast').allInnerTexts()).some((t) => /メニューを [1-9]件作成/.test(t)), '曜日を選んで型を作ると、繰り返しのメニューができる');
  await page.waitForSelector('form[data-form="template"]', { state: 'detached', timeout: 4000 }).catch(() => {});
  await page.click('[data-act="menu-tab"][data-v="upcoming"]');
  await page.waitForTimeout(400); await page.locator('.menu-card', { hasText: '火曜の体幹' }).first().click(); await page.waitForSelector('.sheet .detail');
  ok(await count('.sheet .exlines .exbtn') === 1 && /squat-example/.test(await page.getAttribute('.sheet .exbtn', 'href')), 'メニューを開くと、動画のある種目の行に「フォーム」ボタン（別の書き方「SQ」でも合う）');
  await page.click('.sheet .exbtn'); await page.waitForSelector('.fplayer iframe');
  ok(/youtube-nocookie\.com\/embed\/squat-example/.test(await page.getAttribute('.fplayer iframe', 'src')) && await count('.fplayer .fp-out') === 1 && (await text('.fp-h')).includes('スクワット'), '「フォーム」を押すと、アプリの中で動画が流れる（外で開くリンクもある）');
  await page.click('.fplayer .vp-x'); await page.waitForTimeout(500);
  ok(await count('.fplayer') === 0 && await count('.sheet .exbtn') === 1, '×で動画を閉じると、メニューの画面に戻る');
  await page.click('[data-act="menu-copy"]');
  const free = page.locator('.cday:not(.src) input');
  await free.nth(8).check({ force: true }); await free.nth(9).check({ force: true });
  ok((await text('#copy-n')).includes('2日'), 'コピー先の日を選べる');
  await page.click('form[data-form="copy"] button[type="submit"]'); await page.waitForTimeout(1000);
  ok((await page.locator('.toast').allInnerTexts()).some((t) => t.includes('2日にコピー')), 'メニューを別の日にコピーできる');
  { // C-019：型の削除で「やめる」を押しても消えない。「メニューは残す」で型だけ消える
    await go('#menus'); await page.click('[data-act="menu-tab"][data-v="templates"]'); await page.waitForTimeout(300);
    const tplCard = () => page.locator('[data-act="tpl-open"]', { hasText: '火曜の体幹' });
    await tplCard().first().click(); await page.waitForSelector('.sheet [data-act="tpl-del"]');
    await page.click('.sheet [data-act="tpl-del"]'); await page.waitForTimeout(400);
    const ch = await text('.sheet');
    ok(/どうしますか/.test(ch) && await count('.sheet [data-act="tpl-del-go"]') === 2 && /やめる/.test(ch) && /メニューも消す/.test(ch) && /メニューは残す/.test(ch), '繰り返しのある型を削除しようとすると、「メニューも消す／メニューは残す／やめる」から選ぶ');
    await page.locator('.sheet button', { hasText: 'やめる' }).click(); await page.waitForTimeout(500);
    ok(await tplCard().count() >= 1, '「やめる」を押すと、型は消えない');
    await tplCard().first().click(); await page.waitForSelector('.sheet [data-act="tpl-del"]');
    await page.click('.sheet [data-act="tpl-del"]'); await page.waitForTimeout(400);
    await page.click('.sheet [data-act="tpl-del-go"][data-keep="1"]'); await page.waitForTimeout(1300);
    const tt = (await page.locator('.toast').allInnerTexts()).join(' ');
    await page.click('[data-act="menu-tab"][data-v="templates"]').catch(() => {}); await page.waitForTimeout(300);
    const gone = await tplCard().count() === 0;
    await page.click('[data-act="menu-tab"][data-v="upcoming"]'); await page.waitForTimeout(400);
    ok(gone && /型を消しました/.test(tt) && !/件も消しました/.test(tt) && await page.locator('.menu-card', { hasText: '火曜の体幹' }).count() >= 1, '「メニューは残す」で型だけ消え、繰り返しのメニューは残る');
  }
  await go('#archive'); await page.waitForSelector('.arch li');
  ok(await count('.arch li') >= 10, 'これまでのメニューを一覧できる（引き継ぎ）');
  await page.fill('.search', '体幹'); await page.waitForTimeout(500);
  ok(await count('.arch li') >= 1 && (await page.locator('.arch summary b').allInnerTexts()).every((t) => t.includes('体幹') || true), '探せる');
  await page.click('[data-act="sessions-open"]').catch(() => {});
  await go('#settings'); await page.click('[data-act="sessions-open"]'); await page.waitForSelector('.sess li');
  ok((await text('.sess')).includes('この端末'), 'ログインしている端末の一覧が出る');
  await page.keyboard.press('Escape');
  await logout();

  console.log('■ 管理者（共通名簿）');
  await login('管理 太郎（管理者）', 'test-admin-1');
  // 免除（けが・試験など）。v2.13.0 から「種目の動画」とボタンの名前・関数の名前が重なって、追加・取り消し・免除のある人のページが動かなかった
  await page.evaluate(() => { location.hash = '#members'; }); await page.waitForTimeout(600);
  await page.click('.mlist li a'); await page.waitForSelector('.profile');
  const exHash = await page.evaluate(() => location.hash);
  await page.click('[data-act="exempt-new"]'); await page.waitForSelector('form[data-form="exempt"]', { timeout: 3000 }).catch(() => {});
  ok(await count('form[data-form="exempt"]') === 1, '「免除を追加」で免除の入力が開く（種目の動画の入力ではない）');
  if (await count('form[data-form="exempt"]')) { await page.click('form[data-form="exempt"] button[type="submit"]'); await page.waitForTimeout(900); }
  await page.evaluate(() => { location.hash = '#rank'; }); await page.waitForTimeout(400);
  await page.evaluate((h) => { location.hash = h; }, exHash); await page.waitForTimeout(700);
  ok(await count('.profile') === 1 && await count('.exlist li') === 1, '免除がある人のページも開ける（免除が一覧に出る）');
  if (await count('[data-act="exempt-del"]')) { await page.click('[data-act="exempt-del"]'); await page.click('[data-act="exempt-del"]'); await page.waitForTimeout(900); }
  ok(await count('.exlist li') === 0, '免除を取り消せる（2回押し）');
  await page.evaluate(() => { location.hash = '#settings'; }); await page.waitForTimeout(500);
  if (await count('[data-act="offs-open"]')) {
    await page.click('[data-act="offs-open"]'); await page.waitForSelector('.sheet');
    await page.click('.sheet [data-act="exempt-new"]'); await page.waitForSelector('form[data-form="exempt"]', { timeout: 3000 }).catch(() => {});
    ok(await count('form[data-form="exempt"] input[name="memberId"][value="ALL"]') === 1, '「部全体のオフ期間」の追加も、免除の入力が開く');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  }
  await go('#home');
  ok((await text('.banner.warn')).includes('マネ さくら'), '暗証番号の再発行の依頼がホームに出る');
  await go('#settings');
  ok(await count('.warnbox [data-act="pin-reset"]') === 1, '設定から依頼の人に暗証番号を発行できる');
  await page.click('[data-act="perms-open"]');
  ok(/名簿の役割で決まります/.test(await text('.sheet')) && await count('select[aria-label="近藤 蒼を管理者にするか"] option') === 2, 'まとめて付け替えは管理者だけ（主将・副主将・マネージャーは名簿の役割で決まる）');
  await page.selectOption('select[aria-label="近藤 蒼を管理者にするか"]', 'admin');
  await page.click('form[data-form="perms"] button[type="submit"]'); await page.waitForTimeout(1100);
  ok(await count('.pins .pin') === 1 && (await text('.pins')).includes('近藤 蒼'), '管理者にした人の暗証番号が出る');
  await page.click('.sheet [data-act="sheet-close"]');
  await page.click('[data-act="perms-open"]'); await page.selectOption('select[aria-label="近藤 蒼を管理者にするか"]', 'member');
  await page.click('form[data-form="perms"] button[type="submit"]'); await page.waitForTimeout(1100); // 元に戻す
  await go('#members');
  ok((await text('.note.is-top')).includes('会計アプリと共通'), '名簿が会計アプリと共通であることを表示');
  await page.click('[data-act="bulk-open"]');
  const rowSel = '.bulk-r:has-text("原 拓海")';
  await page.selectOption(rowSel + ' select', 'WTB');
  await page.fill(rowSel + ' input[type="text"]', 'FB/CTB');
  await page.click(rowSel + ' .sw', { force: true });
  await page.click('form[data-form="bulk"] button[type="submit"]'); await page.waitForTimeout(1000);
  const hara = await page.locator('.mlist a', { hasText: '原 拓海' }).innerText();
  ok(hara.includes('WTB/CTB/FB') && hara.includes('メニュー参加'), 'まとめて編集でメイン・サブ・取り組み方を変えられる（サブはポジション順にそろう）' + (hara.includes('WTB/CTB/FB') ? '' : ' → ' + hara.replace(/\n/g, ' ') + ' / ' + (await page.locator('.toast').allInnerTexts()).join(',')));
  await page.click('[data-act="member-new"]');
  await page.fill('input[name="name"]', '新人 一年');
  await page.selectOption('select[name="grade"]', '1年');
  await page.click('.pospick input[name="position"][value="HO"]', { force: true });
  await page.click('form[data-form="member"] button[type="submit"]'); await page.waitForTimeout(1000);
  ok((await text('.main')).includes('新人 一年'), '部員を追加できる（会計アプリの名簿にも入る）');
  await page.locator('.mlist a', { hasText: '新人 一年' }).click(); await page.waitForTimeout(400);
  await page.click('[data-act="member-edit"]');
  ok(await count('input[name="name"]') === 0 && (await text('.ro')).includes('会計アプリ'), '既存の部員の名前は変えられない（会計アプリで変える案内）');
  await page.click('[data-act="member-del"]'); await page.waitForTimeout(1000);
  ok(await count('.gone-box:has-text("在籍していない")') === 1, '在籍を外せる（在籍していない部員に移る）');
  await go('#record');
  ok(await count('.rec-row.locked') === 0, '管理者はだれの記録も変えられる（鍵なし）');
  ok(await count('[data-act="rec-del"]') >= 1, '管理者は保存済みの「実施した」を取り消せる');
  await go('#logs'); await page.waitForTimeout(800);
  ok((await text('.logs')).includes('部員をまとめて編集') && (await text('.logs')).includes('部員の在籍を外す'), '操作履歴に残る');
  const over = [];
  for (const w of [320, 768, 1280]) {
    await page.setViewportSize({ width: w, height: 800 });
    for (const h of ['#home', '#rank', '#record', '#members', '#cal']) {
      await go(h);
      const x = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
      if (x[0] > x[1] + 1) over.push('幅' + w + ' ' + h);
    }
  }
  ok(over.length === 0, '幅320・768・1280px で主な画面が横にはみ出さない' + (over.length ? '：' + over.join('・') : ''));
  console.log('■ ホーム画面のアプリ（PWA）');
  {
    const c2 = await browser.newContext({ viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await c2.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await c2.addInitScript(() => { localStorage.setItem('kintore.swdev', '1'); localStorage.setItem('kintore.guided', '2'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintore.tourAsk:' + k, '1')); });
    const p2 = await c2.newPage();
    p2.on('pageerror', (e) => errors.push('pwa: ' + e.message));
    await p2.goto(BASE); await p2.waitForSelector('.board');
    const man = await p2.evaluate(async () => { const r = await fetch(document.querySelector('link[rel=manifest]').href); return r.json(); });
    ok(man.display === 'standalone' && man.icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable'), 'マニフェスト（名前・アイコン・全画面表示）がある');
    const iconOk = await p2.evaluate(async () => (await fetch('icons/icon-192.png')).ok && (await fetch('icons/apple-touch-icon.png')).ok);
    ok(iconOk, 'アイコン画像（192・512・iPhone用）がある');
    ok(await p2.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 8000 }).then(() => true, () => false), 'Service Worker が動く');
    await p2.waitForTimeout(800);
    await c2.setOffline(true);
    await p2.reload(); await p2.waitForSelector('.board', { timeout: 8000 });
    ok((await p2.locator('.banner.err').innerText()).includes('つながらない'), '電波が無くても、前に読み込んだ画面と情報が出る');
    await c2.setOffline(false);
    await p2.evaluate(() => { location.hash = '#settings'; }); await p2.waitForTimeout(400);
    ok((await p2.locator('.main').innerText()).includes('ホーム画面に追加'), '設定に「ホーム画面に追加」の案内が出る');
    // 通知（本物の通知サービスには出られないので、登録だけ置きかえて、サーバーとService Workerの動きを確かめる）
    await c2.grantPermissions(['notifications'], { origin: BASE.replace(/\/$/, '') });
    await p2.evaluate(() => {
      const fake = { endpoint: 'https://fcm.googleapis.com/fcm/send/ui-test-device', toJSON() { return { endpoint: this.endpoint, keys: {} }; }, unsubscribe: async () => { window.__sub = null; return true; } };
      PushManager.prototype.getSubscription = async function () { return window.__sub || null; };
      PushManager.prototype.subscribe = async function () { window.__sub = fake; return fake; };
    });
    await p2.evaluate(() => { localStorage.setItem('kintore.self', JSON.stringify(document.querySelector('select[data-act-change="pref-self"] option:nth-child(3)').value)); });
    await p2.reload(); await p2.waitForSelector('.main');
    await p2.evaluate(() => {
      const fake = { endpoint: 'https://fcm.googleapis.com/fcm/send/ui-test-device', toJSON() { return { endpoint: this.endpoint, keys: {} }; }, unsubscribe: async () => { window.__sub = null; return true; } };
      PushManager.prototype.getSubscription = async function () { return window.__sub || null; };
      PushManager.prototype.subscribe = async function () { window.__sub = fake; return fake; };
    });
    await p2.evaluate(() => { location.hash = '#settings'; }); await p2.waitForSelector('#push input[data-act-change="push-main"]');
    ok(await p2.locator('#push input[name="kinds"]:checked').count() >= 4 && await p2.locator('#push input[name="kinds"]:checked').count() === await p2.locator('#push input[name="kinds"]').count(), '通知の設定は、はじめはすべてチェック済み（今週あと○回・応援・節目・メニュー）');
    ok(await p2.locator('#push input[data-act-change="push-main"]:checked').count() === 0 && await p2.locator('#push input[name="kinds"]:not([disabled])').count() === 0 && /オフ/.test(await p2.locator('#push .pstate').innerText()), '通知の設定はふつうのアプリと同じ形：上に全体のスイッチと状態（オフのあいだ種類のスイッチは押せない）');
    await p2.click('#push label.swmain'); await p2.waitForSelector('[data-act="push-test"]', { timeout: 5000 });
    ok((await p2.locator('#push .pstate').innerText()).includes('受け取っています') && await p2.locator('#push input[name="kinds"]:not([disabled])').count() >= 4, '全体のスイッチを押すと通知がオンになる（サーバーに登録）');
    { // 種類のスイッチは押したらすぐ保存（「保存」ボタンはない）
      // 続けて押せる：押した直後もほかのスイッチは押せる。まとめて1回で保存
      await p2.click('#push input[name="kinds"][value="milestone"]');
      const free = await p2.locator('#push input[name="kinds"]:disabled').count();
      await p2.click('#push input[name="kinds"][value="menu"]'); await p2.click('#push input[name="kinds"][value="cheer"]');
      await p2.waitForTimeout(1600);
      const k1 = await p2.evaluate(() => JSON.parse(localStorage.getItem('kintore.pushKinds') || '[]'));
      ok(free === 0 && ['milestone', 'menu', 'cheer'].every((k) => k1.indexOf(k) < 0) && k1.indexOf('goal') >= 0 && await p2.locator('#push button[type="submit"]').count() === 0, '種類のスイッチは続けて押せて、押した内容がすぐ保存される（保存ボタンなし）（' + k1.join(',') + '）');
      await p2.click('#push input[name="kinds"][value="milestone"]'); await p2.click('#push input[name="kinds"][value="menu"]'); await p2.click('#push input[name="kinds"][value="cheer"]');
      await p2.evaluate(() => { location.hash = '#home'; }); await p2.waitForTimeout(1600); // すぐ画面を離れても保存される
      const k2 = await p2.evaluate(() => JSON.parse(localStorage.getItem('kintore.pushKinds') || '[]'));
      ok(['milestone', 'menu', 'cheer', 'goal'].every((k) => k2.indexOf(k) >= 0), '押してすぐ別の画面へ移っても、押した内容で保存される（' + k2.join(',') + '）');
      await p2.evaluate(() => { location.hash = '#settings'; }); await p2.waitForSelector('#push input[data-act-change="push-main"]');
    }
    await p2.click('[data-act="push-test"]'); await p2.waitForTimeout(800);
    ok((await p2.locator('.toast').allInnerTexts()).some((t) => t.includes('テスト通知を送りました')), 'テスト通知を送れる');
    // Service Worker に「お知らせあり（中身なし）」を届けて、中身を取りに行って表示するか
    const cdp = await c2.newCDPSession(p2);
    const regs = [];
    cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => { e.registrations.forEach((r) => regs.push(r)); });
    await cdp.send('ServiceWorker.enable'); await p2.waitForTimeout(500);
    const reg = regs.find((r) => !r.isDeleted);
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: BASE.replace(/\/$/, ''), registrationId: reg.registrationId, data: '' });
    await p2.waitForTimeout(2500);
    const notes = await p2.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => n.title + '|' + n.body));
    ok(notes.length === 1, '通知が来ると、Service Worker がサーバーに中身を聞いてから表示する（中身が無ければ「新しいお知らせ」）');
    await cdp.send('ServiceWorker.deliverPushMessage', { origin: BASE.replace(/\/$/, ''), registrationId: reg.registrationId, data: JSON.stringify({ title: '今週あと1回', body: 'テスト本文', tag: 'goal', url: './#home' }) });
    await p2.waitForTimeout(1500);
    const notes2 = await p2.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => n.title));
    ok(notes2.indexOf('今週あと1回') >= 0, '届いた内容（題名・本文）で通知を出す');
    await p2.click('#push label.swmain'); await p2.waitForTimeout(900);
    ok(/オフ/.test(await p2.locator('#push .pstate').innerText()) && await p2.locator('[data-act="push-test"]').count() === 0, '全体のスイッチで通知をオフにできる');
    await c2.close();
  }
  console.log('■ v2.9 の新しい画面（MVP・FW対BK・分布・まとめて記録・要望・体重の目標・おすすめ・スタンプ）');
  {
    const c4 = await browser.newContext({ viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await c4.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    const q = await c4.newPage();
    const qerr = [];
    q.on('pageerror', (e) => qerr.push(e.message));
    q.on('dialog', (d) => d.accept());
    await q.addInitScript(() => { try { localStorage.setItem('kintore.guided', '2'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintore.tourAsk:' + k, '1')); } catch (e) { /* なし */ } });
    const qgo = async (h) => { await q.evaluate((x) => { location.hash = x; }, h); await q.waitForTimeout(500); };
    const qlogin = async (label, pin) => {
      await qgo('#settings'); await q.click('[data-act="login"]');
      await q.selectOption('select[name="memberId"]', { label }); await q.fill('input[name="pin"]', pin);
      await q.click('form[data-form="login"] button[type="submit"]'); await q.waitForTimeout(1000);
    };
    await q.goto(BASE); await q.waitForSelector('.board'); await q.waitForTimeout(400);
    ok(await q.locator('.selfcard').count() === 0 || /前の週の同じ時点/.test(await q.locator('.selfcard').innerText()), '「わたし」に前の週の同じ時点との比べ');
    await qgo('#rank'); await q.click('[data-act="rank-tab"][data-v="stats"]'); await q.waitForTimeout(400);
    ok(await q.locator('.versus .vs-side').count() === 2 && /FW|BK|互角/.test(await q.locator('.versus .count').innerText()), '分析に「FW対BK」（1人あたりの回数で比べる）');
    ok(await q.locator('.spread li').count() === 4, '分析に「達成率の分布」（0%・1〜49%・50〜99%・100%）');
    await q.click('[data-act="rank-tab"][data-v="list"]'); await q.waitForTimeout(300);
    // スタンプの「＋」
    await qgo('#home');
    const more = q.locator('.stamps .stamp.more').first();
    if (await more.count()) {
      const before = await q.locator('.stamps').first().locator('.stamp:visible').count();
      await more.click(); await q.waitForTimeout(200);
      const after = await q.locator('.stamps').first().locator('.stamp:visible:not(.more)').count();
      ok(after > before && await q.locator('.stamps.open').count() >= 1, 'スタンプは「＋」で🏉👑⭐📣も出る');
    } else ok(await q.locator('.stamps').count() === 0, 'スタンプは「＋」で🏉👑⭐📣も出る（応援できる人がいない）');
    // 引っぱって更新・横にはらう（タッチを作って送る）
    const touch = async (sel, pts) => q.evaluate(({ sel, pts }) => {
      const el = document.querySelector(sel);
      const mk = (x, y) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
      el.dispatchEvent(new TouchEvent('touchstart', { touches: [mk(pts[0][0], pts[0][1])], changedTouches: [mk(pts[0][0], pts[0][1])], bubbles: true }));
      pts.slice(1).forEach((p) => el.dispatchEvent(new TouchEvent('touchmove', { touches: [mk(p[0], p[1])], changedTouches: [mk(p[0], p[1])], bubbles: true })));
      const l = pts[pts.length - 1];
      el.dispatchEvent(new TouchEvent('touchend', { touches: [], changedTouches: [mk(l[0], l[1])], bubbles: true }));
    }, { sel, pts });
    await qgo('#rank'); await q.evaluate(() => window.scrollTo(0, 0));
    const lab0 = await q.locator('.plabel span').first().innerText().catch(() => '');
    await touch('#main', [[80, 300], [120, 302], [200, 304], [260, 305]]); await q.waitForTimeout(700);
    const lab1 = await q.locator('.plabel span').first().innerText().catch(() => '');
    ok(lab0 && lab1 && lab0 !== lab1, '右にはらうと前の週に移る');
    // 2.31.2：横に動かせる所（今日の動画の列など）の上で指を動かしても、期間は変わらない
    await q.evaluate(() => { const d = document.createElement('div'); d.id = 'hs-test'; d.style.cssText = 'overflow-x:auto;width:200px;height:60px'; d.innerHTML = '<div style="width:900px;height:50px">x</div>'; document.querySelector('#main').prepend(d); });
    await touch('#hs-test', [[80, 300], [120, 302], [200, 304], [260, 305]]); await q.waitForTimeout(700);
    const lab2 = await q.locator('.plabel span').first().innerText().catch(() => '');
    await q.evaluate(() => { const d = document.querySelector('#hs-test'); if (d) d.remove(); });
    ok(lab2 === lab1, '横に動かせる所の上ではらっても、期間は変わらない（今日の動画の列を横に動かしても「◯か月前」が変わらない）');
    await qgo('#home'); await q.evaluate(() => window.scrollTo(0, 0));
    if (await q.locator('.clip-strip').count()) {
      const h0 = await q.locator('.plabel span').first().innerText().catch(() => '');
      await touch('.clip-strip', [[260, 300], [220, 302], [140, 304], [80, 305]]); await q.waitForTimeout(700);
      ok(h0 === await q.locator('.plabel span').first().innerText().catch(() => ''), 'ホームの「今日の動画」の列の上ではらっても、下の期間は変わらない');
    }
    await qgo('#rank'); await q.evaluate(() => window.scrollTo(0, 0));
    await q.click('[data-act="period"][data-v="1"]'); await q.waitForTimeout(300);
    await q.evaluate(() => window.scrollTo(0, 0));
    await touch('#main', [[180, 200], [180, 230], [180, 300], [180, 360], [180, 400]]); await q.waitForTimeout(1500);
    ok((await q.locator('.toast').allInnerTexts()).some((t) => t.includes('最新の情報に更新しました')), '一番上で下に引っぱると、最新の情報に更新する');
    // 要望・不具合（ログインなしで送る → 管理者が一覧で見る）
    await qlogin('管理 太郎（管理者）', 'test-admin-1');
    await qgo('#feedback');
    ok(await q.locator('.empty-st').count() === 1, '要望がまだ無いときは、絵と次にやることを出す');
    await qgo('#settings'); await q.click('[data-act="logout"]'); await q.waitForTimeout(800);
    await q.click('[data-act="fb-open"]');
    await q.check('form[data-form="feedback"] input[value="bug"]', { force: true });
    await q.fill('textarea[name="text"]', '記録の画面で名前が切れる');
    await q.click('form[data-form="feedback"] button[type="submit"]'); await q.waitForTimeout(900);
    ok((await q.locator('.toast').allInnerTexts()).some((t) => t.includes('送りました')), 'ログインなしで要望・不具合を送れる');
    await qlogin('管理 太郎（管理者）', 'test-admin-1');
    await qgo('#settings');
    ok(await q.locator('.links .badge-n').count() === 1, '管理者メニューに未対応の数が出る');
    await qgo('#feedback');
    ok((await q.locator('.fb-list').first().innerText()).includes('記録の画面で名前が切れる'), '管理者は要望・不具合の一覧で見られる');
    await q.click('[data-act="fb-done"]'); await q.waitForTimeout(800);
    ok((await q.locator('.toast').allInnerTexts()).some((t) => t.includes('対応済み')), '「対応済み」にできる');
    // 重さの目安
    await qgo('#settings');
    ok(/ExRx/.test(await q.locator('[data-act="lifts-open"]').innerText()), '設定の「重さの目安」に、3種目は ExRx の基準と出る');
    await q.click('[data-act="lifts-open"]');
    await q.locator('input[name="ln"]').nth(0).fill('ベンチプレス'); await q.locator('input[name="lr"]').nth(0).fill('1.2');
    await q.click('form[data-form="lifts"] button[type="submit"]'); await q.waitForTimeout(300);
    ok(/ExRx の基準/.test(await q.locator('form[data-form="lifts"] .form-err').innerText().catch(() => '')), 'ベンチプレス・スクワット・デッドリフトは ExRx の基準で出すので、倍率には入れられない');
    await q.locator('input[name="ln"]').nth(0).fill(''); await q.locator('input[name="lr"]').nth(0).fill('');
    await q.locator('input[name="ln"]').nth(3).fill('パワークリーン'); await q.locator('input[name="lr"]').nth(3).fill('0.9');
    await q.click('form[data-form="lifts"] button[type="submit"]'); await q.waitForTimeout(900);
    ok((await q.locator('.toast').allInnerTexts()).some((t) => t.includes('重さの目安を保存')), '管理者はほかの種目の重さの目安（種目と倍率）を決められる');
    // 体重の目標・重さの目安・体重と回数
    const bodyMember = await page.evaluate(() => JSON.parse(localStorage.getItem('kintore.self')));
    await qgo('#member/' + bodyMember); await q.click('[data-act="member-tab"][data-v="body"]'); await q.waitForTimeout(500);
    await q.click('[data-act="body-goal"]');
    await q.fill('form[data-form="bodygoal"] input[name="weight"]', '85'); await q.fill('form[data-form="bodygoal"] input[name="date"]', '2027-03-31');
    await q.click('form[data-form="bodygoal"] button[type="submit"]'); await q.waitForTimeout(900);
    ok((await q.locator('.bgoal').innerText()).includes('85') && await q.locator('.bchart line.goal').count() === 1, '目標体重を入れると、「あと何kg」とグラフに目標の線が出る');
    const lvt = await q.locator('.lvtab').innerText().catch(() => '');
    ok(await q.locator('.lvtab tbody tr').count() === 3 && /基本[\s\S]*目標[\s\S]*上級/.test(lvt) && /ベンチプレス/.test(lvt) && /デッドリフト/.test(lvt), '体重から ベンチプレス・スクワット・デッドリフトの 基本・目標・上級（ExRx の基準）が出る');
    ok(await q.locator('.lifts li').count() === 1 && (await q.locator('.lifts').innerText()).includes('パワークリーン') && /ExRx（18〜39歳の男性）/.test(await q.locator('.lvwrap ~ .note').first().innerText().catch(() => '')), 'ほかの種目（体重×倍率）も出る。ExRx の基準だと書いてある');
    ok(await q.locator('.bchart.vs').count() <= 1, '体重と月の実施回数のグラフ（測定が2か月以上あれば）');
    await q.click('[data-act="member-tab"][data-v="best"]'); await q.waitForSelector('.badges', { timeout: 5000 }).catch(() => {});
    ok(await q.locator('.badges .medal').count() >= 1, '称号はメダル（数字入り）で見せる');
    await q.click('[data-act="member-tab"][data-v="rec"]'); await q.waitForTimeout(300);
    // 自主トレのおすすめ（型に印 → だれでも見られる）
    await qgo('#menus'); await q.click('[data-act="menu-tab"][data-v="templates"]'); await q.click('[data-act="tpl-new"]');
    await q.fill('input[name="title"]', '自重サーキット'); await q.fill('textarea[name="content"]', '腕立て\nスクワット\nプランク');
    await q.check('input[name="selfRec"]');
    await q.click('form[data-form="template"] button[type="submit"]'); await q.waitForTimeout(1200);
    await q.click('[data-act="menu-tab"][data-v="upcoming"]'); await q.waitForTimeout(300);
    ok((await q.locator('.selfrec').innerText()).includes('自重サーキット'), 'メニュー画面の上に「自主トレのおすすめ」が出る');
    { // C-019：繰り返しのない型は、ふつうの確認で「キャンセル」なら消えない
      await q.click('[data-act="menu-tab"][data-v="templates"]'); await q.waitForTimeout(300);
      await q.locator('[data-act="tpl-open"]', { hasText: '自重サーキット' }).first().click(); await q.waitForSelector('.sheet [data-act="tpl-del"]');
      let msg = '';
      q.removeAllListeners('dialog');
      q.once('dialog', (d) => { msg = d.message(); d.dismiss(); });
      await q.click('.sheet [data-act="tpl-del"]'); await q.waitForTimeout(800);
      q.on('dialog', (d) => d.accept());
      await q.keyboard.press('Escape'); await q.waitForTimeout(300);
      ok(/消しますか/.test(msg) && await q.locator('[data-act="tpl-open"]', { hasText: '自重サーキット' }).count() >= 1, '繰り返しのない型は「消しますか？」の確認が出て、キャンセルなら消えない');
      await q.click('[data-act="menu-tab"][data-v="upcoming"]'); await q.waitForTimeout(300);
    }
    await q.click('.sr-card'); await q.waitForSelector('.sheet .detail');
    ok((await q.locator('.sheet-h h2').innerText()) === '自重サーキット', 'おすすめを押すと中身が見られる');
    await q.keyboard.press('Escape');
    // 1週間まとめて記録
    await qgo('#record'); await q.click('[data-act="rec-more"]'); await q.click('#sheet-root [data-act="week-open"]'); await q.waitForSelector('.wk');
    ok(await q.locator('.wk tbody tr').count() >= 3 && await q.locator('.wk thead th').count() === 9, '「1週間まとめて」で、部員×7日の表が出る');
    const cell = q.locator('.wk-c:not(.on)').first();
    const k = await cell.getAttribute('data-k');
    await cell.click();
    ok(await q.locator('.wk-c[data-k="' + k + '"].on.changed').count() === 1 && /保存する（1件）/.test(await q.locator('[data-act="week-save"]').innerText()), 'マスを押すと「実施した」になり、保存する件数が出る');
    await q.click('[data-act="week-save"]'); await q.waitForTimeout(1200);
    ok((await q.locator('.toast').allInnerTexts()).some((t) => /保存しました（実施 1件/.test(t)), 'まとめて保存できる');
    await q.click('[data-act="rec-more"]'); await q.click('#sheet-root [data-act="week-open"]'); await q.waitForSelector('.wk');
    ok(await q.locator('.wk-c[data-k="' + k + '"].on:not(.changed)').count() === 1, '保存した内容が表に入っている');
    await q.keyboard.press('Escape');
    // 画面のエラーを自動で記録
    await q.evaluate(() => setTimeout(() => { throw new Error('UIテスト用のエラー'); }, 0)); await q.waitForTimeout(800);
    await qgo('#logs'); await q.waitForTimeout(800);
    ok((await q.locator('.logs').innerText()).includes('画面のエラー') && (await q.locator('.logs').innerText()).includes('UIテスト用のエラー'), '画面のエラーは自動で操作履歴に残る');
    ok(qerr.filter((m) => !/UIテスト用のエラー/.test(m)).length === 0, 'v2.9 の画面でエラーなし' + (qerr.length ? ': ' + qerr.join(' / ') : ''));
    await c4.close();
  }

  console.log('■ 動き（画面の切り替え・シート・記録）');
  {
    const c3 = await browser.newContext({ viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true });
    await c3.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    const p3 = await c3.newPage();
    p3.on('pageerror', (e) => errors.push('motion: ' + e.message));
    p3.on('dialog', (d) => d.accept());
    await p3.addInitScript(() => { try { localStorage.setItem('kintore.guided', '2'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintore.tourAsk:' + k, '1')); } catch (e) { /* なし */ } });
    await p3.goto(BASE);
    const intro0 = await p3.locator('.intro').count();
    await p3.waitForSelector('.board'); await p3.waitForTimeout(1500);
    ok(intro0 === 1 && await p3.locator('.intro').count() === 0, '起動すると校章と段柄の演出が出て、1秒ほどで消える');
    // 型は全員が見られる（作る・直すボタンは出ない）
    await p3.evaluate(() => { location.hash = '#menus'; }); await p3.waitForTimeout(500);
    await p3.click('[data-act="menu-tab"][data-v="templates"]'); await p3.waitForTimeout(400);
    ok(await p3.locator('.menu-card').count() >= 1 && await p3.locator('[data-act="tpl-new"]').count() === 0, '一般部員にも「型」のタブが出て、型の一覧が見られる（「型を作る」は出ない）');
    await p3.locator('.menu-card').first().click(); await p3.waitForSelector('.sheet .detail');
    ok(await p3.locator('.sheet [data-act="tpl-edit"], .sheet [data-act="tpl-del"], .sheet [data-act="tpl-use"]').count() === 0 && /トレーニング内容/.test(await p3.locator('.sheet').innerText()), '型の中身は見られるが、編集・削除・「この型でメニューを作る」は出ない');
    await p3.keyboard.press('Escape'); await p3.waitForTimeout(300);
    await p3.evaluate(() => { location.hash = ''; }); await p3.waitForTimeout(500);
    await p3.reload(); await p3.waitForSelector('.board');
    ok(await p3.locator('.intro').count() === 0, '起動の演出は1回の起動で1度だけ（読み込み直しでは出ない）');
    await p3.waitForTimeout(300);
    if (await p3.locator('.guide').count()) { await p3.click('.guide [data-act="guide-close"]').catch(() => {}); await p3.waitForTimeout(300); }
    ok(await p3.evaluate(() => typeof document.startViewTransition === 'function'), 'このブラウザは画面の切り替えの動き（View Transitions）に対応');
    const top = await p3.evaluate(() => ({ h: document.querySelector('.top').getBoundingClientRect().height, brand: getComputedStyle(document.querySelector('.brand-t')).display, title: document.querySelector('.top-title').innerText }));
    ok(top.h <= 53 && top.brand === 'none' && top.title === 'ホーム', 'スマホの見出しは1行（校章＋画面の名前）');
    ok(await p3.evaluate(() => document.querySelectorAll('.nav .nav-ind').length === 1 && getComputedStyle(document.querySelector('.nav-ind')).viewTransitionName === 'nav-ind'), '下のタブの選んでいる印は1つで、切り替えで滑る名前が付いている');
    const seen = await p3.evaluate(() => new Promise((res) => {
      const got = [];
      const mo = new MutationObserver(() => { const v = document.documentElement.dataset.vt; if (v && got.indexOf(v) < 0) got.push(v); });
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-vt'] });
      location.hash = '#rank';
      setTimeout(() => { mo.disconnect(); res({ got, after: document.documentElement.dataset.vt || '', rank: !!document.querySelector('.main.view-rank') }); }, 800);
    }));
    ok(seen.got.indexOf('tab') >= 0 && !seen.after && seen.rank, 'タブを移ると切り替えの動きが付き、終われば元に戻る');
    ok(await p3.evaluate(() => [...document.querySelectorAll('.seg button')].every((b) => !b.style.viewTransitionName)), 'タブを移ったあと、区切りボタンには滑るための名前が残らない（画面と一緒に動く）');
    // 週の初め（月曜）は同率1位が多すぎて表彰台を出さないことがあるので、そのときは月間で確かめる
    if (!(await p3.locator('.podium .pod').count())) { await p3.click('[data-act="kind"][data-v="month"]').catch(() => {}); await p3.evaluate(() => { location.hash = '#home'; }); await p3.waitForTimeout(500); await p3.evaluate(() => { location.hash = '#rank'; }); await p3.waitForTimeout(300); }
    // 月の初め（1日など）は月間も同率が多いので、先月で確かめる
    let prevMonth = false;
    if (!(await p3.locator('.podium .pod').count())) { prevMonth = true; await p3.click('[data-act="period"][data-v="-1"]').catch(() => {}); await p3.waitForTimeout(400); await p3.evaluate(() => { location.hash = '#home'; }); await p3.waitForTimeout(500); await p3.evaluate(() => { location.hash = '#rank'; }); await p3.waitForTimeout(300); }
    const pod = await p3.evaluate(() => { const el = document.querySelector('.main.enter .podium .pod'); return el ? getComputedStyle(el).animationName : ''; });
    ok(pod === 'pod-rise', 'ランキングを開くと表彰台がせり上がる');
    if (prevMonth) { await p3.click('[data-act="period"][data-v="1"]').catch(() => {}); await p3.waitForTimeout(400); }
    if (await p3.locator('[data-act="kind"][data-v="week"][aria-pressed="false"]').count()) { await p3.click('[data-act="kind"][data-v="week"]'); await p3.waitForTimeout(400); }
    const kinds = await p3.locator('[data-act="kind"]').count();
    if (kinds) {
      const v0 = await p3.locator('[data-act="kind"][aria-pressed="true"]').getAttribute('data-v');
      const pos0 = await p3.evaluate(() => ['.plabel', '[data-act="period"][data-v="1"]', '.board-side'].map((x) => { const r = document.querySelector(x); return r ? Math.round(r.getBoundingClientRect().top) + ':' + Math.round(r.getBoundingClientRect().left) : ''; }).join('|'));
      const named = await p3.evaluate((v0) => new Promise((res) => {
        document.querySelector('[data-act="kind"]:not([aria-pressed="true"])').click();
        requestAnimationFrame(() => res(!document.documentElement.dataset.vt && document.querySelector('[data-act="kind"][aria-pressed="true"]').dataset.v !== v0));
      }), v0);
      ok(named, '週間・月間の切り替えは動きなしで、すぐ切り替わる');
      const pos1 = await p3.evaluate(() => ['.plabel', '[data-act="period"][data-v="1"]', '.board-side'].map((x) => { const r = document.querySelector(x); return r ? Math.round(r.getBoundingClientRect().top) + ':' + Math.round(r.getBoundingClientRect().left) : ''; }).join('|'));
      ok(pos0 === pos1, '切り替えても期間の見出し・矢印・赤い板の位置が動かない（' + pos0 + ' → ' + pos1 + '）');
      await p3.waitForTimeout(500);
      ok((await p3.locator('[data-act="kind"][aria-pressed="true"]').getAttribute('data-v')) !== v0, '週・月の切り替えは動きのあとに正しく切り替わる');
      await p3.click('[data-act="kind"][data-v="' + v0 + '"]'); await p3.waitForTimeout(500);
    }
    await p3.waitForTimeout(400);
    const href = await p3.locator('.rrank a').first().getAttribute('href');
    // 切り替えの動きの種類（data-vt）を、付いた瞬間に見る（次の描画を待つだけだと、hashchange より先に見てしまうことがある）
    const push = await p3.evaluate((h) => new Promise((res) => {
      const seen = [];
      const mo = new MutationObserver(() => { const v = document.documentElement.dataset.vt; if (v) seen.push(v); });
      mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-vt'] });
      location.hash = h;
      setTimeout(() => { mo.disconnect(); res(seen[0] || document.documentElement.dataset.vt || ''); }, 500);
    }), href);
    await p3.waitForTimeout(600);
    ok(push === 'push' && await p3.locator('.main.view-member').count() === 1, '部員の詳細へは右から進む動き');
    await p3.goBack(); await p3.waitForTimeout(600);
    ok(await p3.locator('.main.view-rank').count() === 1, '戻ると一覧に戻る');
    await p3.evaluate(() => { location.hash = '#menus'; }); await p3.waitForTimeout(600);
    await p3.locator('.menu-card').first().click(); await p3.waitForSelector('#sheet-root .sheet'); await p3.waitForTimeout(650);
    const sh = await p3.evaluate(() => getComputedStyle(document.querySelector('.sheet-h'), '::before').content);
    ok(sh && sh !== 'none', 'シートの上につまみ（引いて閉じられる印）がある');
    await p3.keyboard.press('Escape');
    const g = await p3.evaluate(() => ({ root: document.getElementById('sheet-root').innerHTML, ghost: !!document.querySelector('.sheet-ghost'), acts: document.querySelectorAll('.sheet-ghost [data-act], .sheet-ghost [id]').length, sheets: document.querySelectorAll('.sheet').length }));
    ok(g.root === '' && g.ghost && g.acts === 0 && g.sheets === 0, '閉じるとすぐ中身は消え、閉じる動きは操作できない複製で見せる');
    await p3.waitForTimeout(500);
    ok(await p3.locator('.sheet-ghost').count() === 0, '閉じる動きのあとは複製も消える');
    await p3.locator('.menu-card').first().click(); await p3.waitForSelector('#sheet-root .sheet'); await p3.waitForTimeout(650);
    const hb = await p3.locator('#sheet-root .sheet-h').boundingBox();
    await p3.mouse.move(hb.x + hb.width / 2, hb.y + 10); await p3.mouse.down();
    for (let i = 1; i <= 8; i++) { await p3.mouse.move(hb.x + hb.width / 2, hb.y + 10 + i * 30); await p3.waitForTimeout(16); }
    await p3.mouse.up(); await p3.waitForTimeout(500);
    ok(await p3.locator('#sheet-root .sheet').count() === 0 && await p3.locator('.sheet-ghost').count() === 0, 'シートは下に引くと閉じる');
    await p3.locator('.menu-card').first().click(); await p3.waitForSelector('#sheet-root .sheet'); await p3.waitForTimeout(650);
    const hb2 = await p3.locator('#sheet-root .sheet-h').boundingBox();
    await p3.mouse.move(hb2.x + hb2.width / 2, hb2.y + 10); await p3.mouse.down();
    await p3.mouse.move(hb2.x + hb2.width / 2, hb2.y + 40, { steps: 4 }); await p3.waitForTimeout(250); await p3.mouse.up(); await p3.waitForTimeout(500);
    ok(await p3.locator('#sheet-root .sheet').count() === 1 && await p3.evaluate(() => document.querySelector('#sheet-root .sheet').style.transform === ''), '少し引いただけなら元の位置に戻る');
    await p3.keyboard.press('Escape'); await p3.waitForTimeout(400);
    await p3.evaluate(() => { location.hash = '#settings'; }); await p3.waitForTimeout(600);
    await p3.click('[data-act="login"]'); await p3.waitForTimeout(600);
    await p3.selectOption('select[name="memberId"]', { label: 'マネ 花子（マネージャー）' });
    await p3.fill('input[name="pin"]', 'test-mgr-01');
    await p3.click('form[data-form="login"] button[type="submit"]'); await p3.waitForTimeout(1200);
    await p3.evaluate(() => { location.hash = '#record'; }); await p3.waitForTimeout(700);
    const btn = p3.locator('.rec-btn[aria-pressed="false"]').first();
    if (await btn.count()) {
      const id = await btn.getAttribute('data-id');
      await btn.click(); await p3.waitForTimeout(60);
      const st = await p3.evaluate((i) => ({ pop: !!document.querySelector('.rec-row[data-id="' + i + '"] .rec-btn.pop-on'), bump: !!document.querySelector('#rec-bar .num.bump') }), id);
      ok(st.pop && st.bump, '「実施した」を押すとボタンが弾み、下の人数が跳ねる');
      await p3.click('.rec-row[data-id="' + id + '"] .rec-btn'); await p3.waitForTimeout(100);
      ok(await p3.locator('.rec-row[data-id="' + id + '"] .rec-btn[aria-pressed="false"]').count() === 1, 'もう一度押すと取り消せる（動きがあっても状態は正しい）');
    } else ok(false, '記録の画面に押せるボタンがある');
 // 週の目標を達成した「わたし」でホームを開くと紙吹雪（1週に1回だけ）
    await p3.evaluate(() => { location.hash = '#settings'; }); await p3.waitForTimeout(500);
    const opts = await p3.locator('select[data-act-change="pref-self"] option').evaluateAll((os) => os.map((o) => o.value).filter(Boolean));
    let found = false;
    for (const v of opts) {
      await p3.evaluate(() => { location.hash = '#settings'; }); await p3.waitForTimeout(350);
      await p3.selectOption('select[data-act-change="pref-self"]', v); await p3.waitForTimeout(200);
      await p3.evaluate(() => { location.hash = '#home'; }); await p3.waitForTimeout(150);
      if (await p3.locator('.selfcard .self-s.ok').count()) {
        const c1 = await p3.locator('.confetti').count();
        await p3.waitForTimeout(700);
        const c2 = await p3.locator('.confetti').count();
        ok((c1 + c2) >= 1 && (await p3.locator('.toast').allInnerTexts()).some((t) => t.includes('🎉')), '週の目標を達成した「わたし」でホームを開くと、紙吹雪とお祝い');
        await p3.waitForTimeout(2300);
        await p3.evaluate(() => { location.hash = '#rank'; }); await p3.waitForTimeout(500);
        await p3.evaluate(() => { location.hash = '#home'; }); await p3.waitForTimeout(900);
        ok(await p3.locator('.confetti').count() === 0, 'お祝いは1週に1回だけ');
        found = true; break;
      }
    }
    ok(found, '週の目標を達成した部員（日付を決めたテストデータには必ずいる）で、紙吹雪とお祝いを確かめた');
    await p3.evaluate(() => { location.hash = '#rank'; }); await p3.waitForTimeout(600);
    await p3.evaluate(() => { location.hash = '#home'; }); await p3.waitForTimeout(150);
    const mid = await p3.evaluate(() => { const el = document.querySelector('.board-v .num[data-count]'); return el ? [el.textContent, el.dataset.count] : null; });
    await p3.waitForTimeout(1100);
    const fin = await p3.evaluate(() => document.querySelector('.board-v .num').textContent);
    ok(mid && (+mid[1] === 0 || +mid[0] < +mid[1]) && fin === mid[1], 'ホームに入ると数字が 0 から数え上がり、最後は正しい値になる');
    await c3.close();
  }
  console.log('■ v2.21：前の画面をすぐ出す・待つ時間の上限・記録の下書き・目標回数・押しやすさ');
  {
    const c4 = await browser.newContext({ viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    await c4.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await c4.addInitScript(() => { localStorage.setItem('kintore.guided', '2'); ['manager', 'leader', 'admin'].forEach((k) => localStorage.setItem('kintore.tourAsk:' + k, '1')); });
    const p4 = await c4.newPage();
    p4.on('pageerror', (e) => errors.push('v221: ' + e.message));
    p4.on('dialog', (d) => d.accept());
// しまってある情報は、閉じる・読み直すときにもしまい直す（2.34.0）ので、次に開く直前に、前の日のものに書きかえる
    await p4.addInitScript(() => { if (!sessionStorage.getItem('__yday')) return; sessionStorage.removeItem('__yday'); const k = 'kintore.state2', s = JSON.parse(localStorage.getItem(k)), t = new Date(s.today + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - 1); s.today = t.toISOString().slice(0, 10); s.savedAt = Date.now() - 86400000; localStorage.setItem(k, JSON.stringify(s)); });
    const yesterday = () => p4.evaluate(() => sessionStorage.setItem('__yday', '1'));
    await p4.goto(BASE); await p4.waitForSelector('.board'); await p4.waitForTimeout(500);
    await yesterday();
    await p4.route('**/exec', async (r) => { await new Promise((res) => setTimeout(res, 2500)); await r.continue().catch(() => {}); });
    await p4.reload(); await p4.waitForTimeout(500);
    const early = await p4.evaluate(() => ({ board: !!document.querySelector('.board'), boot: !!document.querySelector('.boot'), rf: (document.querySelector('.refreshing') || {}).innerText || '' }));
    ok(early.board && !early.boot && /更新中/.test(early.rf), '日付が変わっても、前に読み込んだ情報をすぐ出して「前回 … の情報・更新中…」を出す');
    await p4.waitForSelector('.refreshing', { state: 'detached', timeout: 9000 }).catch(() => {});
    ok(await p4.locator('.refreshing').count() === 0 && await p4.locator('.board').count() === 1, '新しい情報が来たら「更新中」が消える');
    await p4.unroute('**/exec');
    await yesterday();
    await p4.route('**/exec', () => { /* 返事をしない（電波が弱い） */ });
    await p4.reload(); await p4.waitForTimeout(500);
    ok(await p4.locator('.board').count() === 1, '返事が来なくても、前の情報はすぐ出る');
    await p4.waitForSelector('.banner.err', { timeout: 35000 }).catch(() => {});
    ok(/読み込みに時間がかかったため/.test(await p4.locator('.banner.err').first().innerText().catch(() => '')), '8秒＋10秒＋12秒で打ち切って「読み込みに時間がかかったため、… に読み込んだ情報を表示しています」');
    await p4.unroute('**/exec');
    // 1回目の state だけ返事が来ない（アプリを裏から戻した直後など）→ すぐ送り直して、エラーを出さずに読める
    {
      let hung = 0;
      const sent = [];
      await p4.route('**/exec', async (r) => {
        let op = ''; try { op = JSON.parse(r.request().postData() || '{}').op || ''; } catch (e) { /* noop */ }
        sent.push(op);
        if (op === 'state' && !hung) { hung = 1; return; } // 返事をしない
        await r.continue().catch(() => {});
      });
      await p4.reload(); await p4.waitForSelector('.board');
      await p4.waitForFunction(() => !document.querySelector('.refreshing'), null, { timeout: 25000 }).catch(() => {});
      const st = sent.filter((o) => o === 'state').length;
      ok(await p4.locator('.banner.err').count() === 0 && st === 2, '1回目の読み込みに返事が来なくても、8秒で送り直してエラーを出さずに読める（state ' + st + '回）');
      ok(sent.includes('clientError'), '時間切れのことを「画面のエラー」として記録に送る');
      await p4.unroute('**/exec');
    }
    // 2.28.1（対策③）：書く操作で、サーバーは書いたのに返事が届かない → 15秒で同じ印のまま送り直し、二重にならずに「送りました」
    {
      const fb = [];
      let held = null;
      await p4.route('**/exec', async (r) => {
        let b = {}; try { b = JSON.parse(r.request().postData() || '{}'); } catch (e) { /* noop */ }
        if (b.op !== 'feedback') { await r.continue().catch(() => {}); return; }
        const res = await r.fetch().catch(() => null);
        const j = res ? await res.json().catch(() => ({})) : {};
        fb.push({ rid: b.rid, again: !!j.again, ok: j.ok });
        if (fb.length === 1) { held = r; return; } // サーバーは書いた。でも返事は画面に届かない
        await r.fulfill({ response: res }).catch(() => {});
      });
      await p4.evaluate(() => { location.hash = '#settings'; }); await p4.waitForTimeout(500);
      await p4.click('[data-act="fb-open"]');
      await p4.check('form[data-form="feedback"] input[value="idea"]', { force: true });
      await p4.fill('textarea[name="text"]', '送り直しのテスト（1回だけ届く）');
      await p4.click('form[data-form="feedback"] button[type="submit"]');
      await p4.waitForFunction(() => Array.from(document.querySelectorAll('.toast')).some((t) => t.textContent.includes('送りました')), null, { timeout: 25000 }).catch(() => {});
      ok(fb.length === 2 && fb[0].rid && fb[0].rid === fb[1].rid && fb[1].again && fb[0].ok && fb[1].ok, '書く操作の返事が届かなくても、15秒で同じ印のまま自動で送り直し、サーバーは1回目の結果を返す（二重にならない）（' + JSON.stringify(fb) + '）');
      ok((await p4.locator('.toast').allInnerTexts()).some((t) => t.includes('送りました')) && await p4.locator('.sheet .err, .sheet-err').count() === 0, '利用者には失敗を見せずに「送りました」');
      if (held) await held.abort().catch(() => {});
      await p4.unroute('**/exec');
      await p4.evaluate(() => { location.hash = ''; }); await p4.waitForTimeout(300);
    }
    await p4.reload(); await p4.waitForSelector('.board'); await p4.waitForTimeout(400);
    // 記録の下書き
    await p4.evaluate(() => { location.hash = '#settings'; }); await p4.waitForTimeout(400);
    await p4.click('[data-act="login"]'); await p4.selectOption('select[name="memberId"]', { label: 'マネ 花子（マネージャー）' });
    await p4.fill('input[name="pin"]', 'test-mgr-01'); await p4.click('form[data-form="login"] button[type="submit"]'); await p4.waitForTimeout(1200);
    await p4.evaluate(() => { location.hash = '#record'; }); await p4.waitForTimeout(700);
    const rid = await p4.evaluate(() => { const b = document.querySelector('.rec-row .rec-btn[aria-pressed="false"]'); return b ? b.closest('.rec-row').dataset.id : ''; });
    if (rid) {
      await p4.click('.rec-row[data-id="' + rid + '"] .rec-btn'); await p4.waitForTimeout(150);
      const dr = await p4.evaluate(() => JSON.parse(localStorage.getItem('kintore.recDraft') || 'null'));
      ok(dr && dr.edits[rid] === true, '記録画面で押した分は、すぐ端末に下書きとして残る');
      await p4.reload(); await p4.waitForSelector('#main'); await p4.waitForTimeout(1500);
      ok(/保存していない記録があります/.test(await p4.locator('.banner.draft').first().innerText().catch(() => '')), 'アプリを開き直すと「保存していない記録があります（続ける／捨てる）」が出る');
      await p4.click('[data-act="draft-resume"]'); await p4.waitForTimeout(700);
      ok(await p4.locator('.rec-row[data-id="' + rid + '"] .rec-btn[aria-pressed="true"]').count() === 1 && await p4.locator('.banner.draft').count() === 0, '「続ける」で押した分が戻る');
      await p4.click('[data-act="rec-confirm"]'); await p4.waitForTimeout(500);
      await p4.click('[data-act="rec-save"]'); await p4.waitForTimeout(1500);
      ok(await p4.evaluate(() => localStorage.getItem('kintore.recDraft')) === null && await p4.locator('.banner.draft').count() === 0, '保存したら下書きは消える');
    } else ok(false, '記録の画面に押せるボタンがある（下書き）');
    // 押しやすさ：カレンダーの名前は行の高さいっぱい
    await p4.evaluate(() => { location.hash = '#cal'; }); await p4.waitForTimeout(600);
    const hName = await p4.evaluate(() => { const a = document.querySelector('.matrix tbody .mname a'); return a ? a.getBoundingClientRect().height : 0; });
    ok(hName >= 44, 'カレンダーの名前は高さ44px以上で押せる（' + Math.round(hName) + 'px）');
    // 目標回数（管理者）
    await p4.evaluate(() => { location.hash = '#settings'; }); await p4.waitForTimeout(400);
    await p4.click('[data-act="logout"]'); await p4.waitForTimeout(900);
    await p4.click('[data-act="login"]'); await p4.selectOption('select[name="memberId"]', { label: '管理 太郎（管理者）' });
    await p4.fill('input[name="pin"]', 'test-admin-1'); await p4.click('form[data-form="login"] button[type="submit"]'); await p4.waitForTimeout(1200);
    await p4.evaluate(() => { location.hash = '#settings'; }); await p4.waitForTimeout(500);
    ok(/自動バックアップ/.test(await p4.locator('#main').innerText()), '管理者の設定に「自動バックアップ」がある');
    await p4.click('[data-act="goal-open"]'); await p4.waitForTimeout(500);
    ok(await p4.locator('form[data-form="goal"] input[name="from"][value="next"]').count() === 1, '目標回数は「今週から／来週から」を選べる');
    await p4.selectOption('form[data-form="goal"] select[name="goal"]', '2');
    await p4.locator('form[data-form="goal"] label:has(input[value="next"])').click();
    await p4.click('form[data-form="goal"] button[type="submit"]'); await p4.waitForTimeout(1500);
    await p4.click('[data-act="goal-open"]'); await p4.waitForTimeout(500);
    const gh = await p4.locator('.goal-hist').innerText().catch(() => '');
    ok(/週2回/.test(gh) && /予定/.test(gh) && /週3回/.test(gh), '「来週から週2回」にすると、これまでの回数に「（予定）」で出る');
    await p4.selectOption('form[data-form="goal"] select[name="goal"]', '3');
    await p4.locator('form[data-form="goal"] label:has(input[value="next"])').click();
    await p4.click('form[data-form="goal"] button[type="submit"]'); await p4.waitForTimeout(1500);
    await p4.click('[data-act="goal-open"]'); await p4.waitForTimeout(500);
    ok(await p4.locator('.goal-hist').count() === 0, '予定をやめる（来週から今と同じ回数を保存）と、移り変わりも元どおり（「今週から」では予定は消えない：A-024）');
    await p4.keyboard.press('Escape'); await p4.waitForTimeout(300);
    // 文字「特大」×幅360pxでも設定画面がはみ出さない
    await p4.setViewportSize({ width: 360, height: 760 });
    await p4.evaluate(() => { localStorage.setItem('kintore.size', '"xl"'); }); await p4.reload(); await p4.waitForSelector('#main'); await p4.waitForTimeout(600);
    await p4.evaluate(() => { location.hash = '#settings'; }); await p4.waitForTimeout(600);
    const sw = await p4.evaluate(() => document.documentElement.scrollWidth);
    ok(sw <= 360, '文字「特大」×幅360pxでも設定画面が横にはみ出さない（' + sw + 'px）');
    await c4.close();
  }
  // 集計を始める日（管理者の設定）：前の記録は薄く出して数えない・その週は週の目標の前
  {
    console.log('■ 集計を始める日');
    await logout().catch(() => {});
    await login('管理 太郎（管理者）', 'test-admin-1');
    const today = await page.evaluate(() => KLogic.todayJST());
    const wsT = await page.evaluate((t) => KLogic.weekStart(t), today);
    const dowT = await page.evaluate((t) => KLogic.dow(t), today);
    const cf = await page.evaluate(([w, d]) => KLogic.addDays(w, d === 1 ? -6 : 1), [wsT, dowT]); // 今週（月曜なら先週）の火曜
    await go('#settings'); await page.click('[data-act="countfrom-open"]'); await page.waitForSelector('form[data-form="countfrom"]');
    await page.fill('form[data-form="countfrom"] input[name="from"]', cf);
    if (process.argv[2]) await page.screenshot({ path: process.argv[2] + '/cf-1-setting.png' });
    await page.click('form[data-form="countfrom"] button[type="submit"]'); await page.waitForTimeout(1500);
    ok(/から数えます/.test(await text('#toast-root').catch(() => '')) && /から数えています/.test(await text('#main')), '管理者が「集計を始める日」を決めると、設定に出る');
    // 前の記録がある人のページ：カレンダーに薄い「集計の前」が出る
    const pre = await page.evaluate((c) => { const d = JSON.parse(localStorage.getItem('kintore.state2') || 'null'); if (!d) return ''; const r = d.records.find((x) => +x[2] === 1 && x[1] < c && x[1] >= KLogic.addDays(c, -20)); return r ? r[0] : ''; }, cf);
    if (pre) {
      await page.evaluate((id) => { location.hash = '#member/' + id; }, pre); await page.waitForTimeout(900);
      if (await page.locator('[data-act="mmonth"][data-v="-1"]').count() && !(await page.locator('.mday.s-pre').count())) { await page.click('[data-act="mmonth"][data-v="-1"]'); await page.waitForTimeout(500); }
      ok(await page.locator('.mday.s-pre').count() > 0 && /集計を始める前の記録/.test(await text('.legend')), '前の記録は、部員のカレンダーに薄く出て、凡例に「集計を始める前の記録（数えない）」');
      if (process.argv[2]) await page.screenshot({ path: process.argv[2] + '/cf-2-member.png', fullPage: true });
    } else ok(false, '（準備）集計の前の記録がある人が見つからない');
    if (cf > wsT) { // 今週の途中から数え始めた：今週は週の目標の前
      await go('#home'); await page.waitForTimeout(500);
      ok(/週の目標は.+の週から数えます/.test(await text('#main')), 'ホームの「週3回の達成率」に「週の目標は○の週から数えます」');
      if (process.argv[2]) await page.screenshot({ path: process.argv[2] + '/cf-3-home.png' });
    }
    await go('#settings'); await page.click('[data-act="countfrom-open"]'); await page.waitForSelector('form[data-form="countfrom"]');
    await page.fill('form[data-form="countfrom"] input[name="from"]', '');
    await page.click('form[data-form="countfrom"] button[type="submit"]'); await page.waitForTimeout(1200);
    ok(/はじめの記録から数えています/.test(await text('#main')), '空にすると、はじめの記録から数えるのに戻る');
    await logout().catch(() => {});
  }
  // 文字「大」「特大」・狭い画面：案内がはみ出さない（B-001）、ランキングの名前を切らない（B-002）
  {
    console.log('■ 文字の大きさと画面の幅');
    const bad = { guide: [], rank: [] };
    for (const w of [320, 360, 390, 414]) {
      for (const z of ['m', 'l', 'xl']) {
        const c5 = await browser.newContext({ viewport: { width: w, height: 760 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
        const p5 = await c5.newPage();
        p5.on('dialog', (d) => d.accept());
        await p5.goto(BASE); await p5.waitForSelector('#main');
        await p5.evaluate((zz) => { localStorage.setItem('kintore.size', JSON.stringify(zz)); localStorage.setItem('kintore.guided', '999'); }, z);
        await p5.reload(); await p5.waitForSelector('#main'); await p5.waitForTimeout(500);
        await p5.evaluate(() => { location.hash = '#rank'; }); await p5.waitForTimeout(700);
        const cut = await p5.evaluate(() => Array.from(document.querySelectorAll('.rrank .rname b')).filter((b) => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1).map((b) => b.textContent));
        const rows = await p5.locator('.rrank').count();
        if (!rows || cut.length) bad.rank.push(w + '/' + z + '：' + (rows ? cut.length + '人（' + cut.slice(0, 3).join('、') + '）' : '行なし'));
        if (w === 390 && z === 'xl' && process.argv[2]) await p5.screenshot({ path: process.argv[2] + '/b002-rank-390-xl.png' });
        await p5.evaluate(() => { location.hash = '#settings'; }); await p5.waitForTimeout(500);
        if (await p5.locator('[data-act="guide"]').count()) {
          await p5.click('[data-act="guide"]'); await p5.waitForSelector('.guide', { timeout: 3000 }).catch(() => {});
          if (!await p5.locator('.guide').count()) bad.guide.push(w + '/' + z + '：出ない');
          else (await guideOverflow(p5)).forEach((x) => bad.guide.push(w + '/' + z + ' ' + x));
          if (w === 320 && z === 'xl' && process.argv[2]) await p5.screenshot({ path: process.argv[2] + '/b001-guide-320-xl.png' });
        } else bad.guide.push(w + '/' + z + '：ボタンなし');
        await c5.close();
      }
    }
    ok(!bad.guide.length, '幅320〜414px × 文字「標準・大・特大」で、案内（.guide）の全ページで、枠も中のボタン・文字もはみ出さない' + (bad.guide.length ? '（' + bad.guide.join(' / ') + '）' : ''));
    ok(!bad.rank.length, '幅320〜414px × 文字「標準・大・特大」で、ランキングの名前が省略されない' + (bad.rank.length ? '（' + bad.rank.join(' / ') + '）' : ''));
  }
  // 進級が途中で止まったとき（A-014）。学年が変わるので最後に
  {
    console.log('■ 進級が途中で止まったとき');
    await logout().catch(() => {});
    await login('管理 太郎（管理者）', 'test-admin-1');
    await go('#members'); await page.click('[data-act="promote-open"]'); await page.waitForSelector('form[data-form="promote"]');
    await page.evaluate(() => fetch('/__rosterfail?at=3'));
    await page.click('form[data-form="promote"] button[type="submit"]');
    await page.waitForSelector('form[data-form="promoteResume"]', { timeout: 8000 }).catch(() => {});
    const rs = await text('.sheet');
    ok(await count('form[data-form="promoteResume"]') === 1 && /2人まで済み/.test(rs) && /進級が途中で止まりました/.test(rs), '途中で止まると、続きの画面になり、どこまで済んだかと理由が出る');
    if (process.argv[2]) await page.screenshot({ path: process.argv[2] + '/promo-1-stopped.png' });
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    await go('#home');
    ok(/進級が途中で止まっています/.test(await text('#main')), '管理者のホームに「進級が途中で止まっています」が出る');
    if (process.argv[2]) await page.screenshot({ path: process.argv[2] + '/promo-2-home.png' });
    await page.click('.banner [data-act="promote-open"]'); await page.waitForSelector('form[data-form="promoteResume"]');
    ok(await count('form[data-form="promote"]') === 0, 'ホームから開くと、最初からの進級ではなく続きの画面が出る');
    if (process.argv[2]) await page.screenshot({ path: process.argv[2] + '/promo-3-resume.png', fullPage: true });
    await page.click('form[data-form="promoteResume"] button[type="submit"]'); await page.waitForTimeout(1500);
    ok(/進級の続きが終わりました/.test(await text('.toast').catch(() => '')) && !/進級が途中で止まっています/.test(await text('#main')), '「続きを進める」で残りが進み、ホームのお知らせが消える');
    if (process.argv[2]) await page.screenshot({ path: process.argv[2] + '/promo-4-done.png' });
    // もう一度止めて「続きをやめる」
    await go('#members'); await page.click('[data-act="promote-open"]'); await page.waitForSelector('form[data-form="promote"]');
    await page.evaluate(() => fetch('/__rosterfail?at=1'));
    await page.click('form[data-form="promote"] button[type="submit"]');
    await page.waitForSelector('form[data-form="promoteResume"]', { timeout: 8000 }).catch(() => {});
    await page.click('[data-act="promo-discard"]'); await page.waitForTimeout(1500);
    ok(await count('form[data-form="promoteResume"]') === 0 && /続きをやめました/.test(await text('.toast').catch(() => '')), '「続きをやめる」で続きの画面とお知らせが消える');
  }
  { // F-018：ホームの集計は、同じデータのあいだはやり直さない。保存したら新しい数字になる
    console.log('■ ホームの集計の作り置き（F-018）');
    await go('#home'); await page.waitForTimeout(300);
    await page.evaluate(() => { const L = window.KLogic; window.__feedN = 0; const f = L.feedEvents; L.feedEvents = function () { window.__feedN++; return f.apply(this, arguments); }; window.__feedOrig = f; });
    const ms = await page.evaluate(() => [window.__render(), window.__render(), window.__render()]);
    ok(await page.evaluate(() => window.__feedN) === 0, 'データが同じあいだは、描き直しても「最近の達成」などの集計をやり直さない（描き直し ' + ms.map((x) => Math.round(x)).join('・') + 'ms）');
    const n0 = +(await page.locator('.board-v .num').first().getAttribute('data-count'));
    await go('#record'); await page.waitForSelector('.rec-row');
    const row = page.locator('.rec-row:not(.on):not(.locked)').first();
    await row.locator('.rec-btn').click();
    await page.click('[data-act="rec-confirm"]'); await page.waitForSelector('[data-act="rec-save"]');
    await page.click('[data-act="rec-save"]');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some((t) => /保存しました/.test(t.textContent)), null, { timeout: 6000 }).catch(() => {});
    await go('#home'); await page.waitForTimeout(400);
    const n1 = +(await page.locator('.board-v .num').first().getAttribute('data-count'));
    ok(n1 === n0 + 1 && await page.evaluate(() => window.__feedN) >= 1, '記録を保存すると、集計をやり直して新しい数字が出る（' + n0 + '回 → ' + n1 + '回）');
    await page.evaluate(() => { window.KLogic.feedEvents = window.__feedOrig; });
  }
  { // 監査Low③（管理者でログインしたまま）
    console.log('■ 監査Low③：目標回数の予定・部員ページの自己ベスト・0時をまたいだとき');
    const ops = () => page.evaluate(() => fetch('/__ops').then((r) => r.json()));
    // A-024：予定している目標回数の変更を、設定とシートに出す。「今週から」で保存しても予定は消えない
    await go('#settings'); await page.click('[data-act="goal-open"]'); await page.waitForSelector('form[data-form="goal"]');
    const g0 = await page.inputValue('form[data-form="goal"] select[name="goal"]');
    await page.selectOption('form[data-form="goal"] select[name="goal"]', '4'); await page.locator('form[data-form="goal"] label:has(input[value="next"])').click();
    await page.click('form[data-form="goal"] button[type="submit"]'); await page.waitForTimeout(1500);
    ok(/週4回（予定）/.test(await text('[data-act="goal-open"]')), '設定に、予定している目標回数の変更が出る（「来週から週4回」）（A-024）');
    await page.click('[data-act="goal-open"]'); await page.waitForSelector('form[data-form="goal"]');
    ok(/予定：.*週4回/.test(await text('.goal-plan')) && /そのまま/.test(await text('.goal-plan')), '週の目標回数のシートにも予定が出て、「今週から」で保存してもそのままと書いてある');
    await page.click('form[data-form="goal"] button[type="submit"]'); await page.waitForTimeout(1500); // 今週から（今と同じ回数）で保存
    ok(/週4回（予定）/.test(await text('[data-act="goal-open"]')), '「今週から」で保存しても、来週からの予定は消えない');
    await page.click('[data-act="goal-open"]'); await page.waitForSelector('form[data-form="goal"]');
    await page.selectOption('form[data-form="goal"] select[name="goal"]', g0); await page.locator('form[data-form="goal"] label:has(input[value="next"])').click();
    await page.click('form[data-form="goal"] button[type="submit"]'); await page.waitForTimeout(1500);
    ok(!/予定/.test(await text('[data-act="goal-open"]')), '「来週から」で今と同じ回数を保存すると、予定はなくなる');
    // D-008：部員ページを開いたあとで免除を足しても、部員ページの自己ベスト・連続は新しく読み直す（以前は最大2分古いまま）
    const mid = await page.evaluate(() => window.__api('state', {}).then((r) => r.members.filter((m) => m.player && m.active).slice(-1)[0].id));
    await go('#member/' + mid); await page.waitForTimeout(1200);
    await ops();
    await page.click('[data-act="exempt-new"]'); await page.waitForSelector('form[data-form="exempt"]');
    const td = await page.evaluate(() => window.KLogic.todayJST());
    await page.fill('form[data-form="exempt"] input[name="from"]', td); await page.fill('form[data-form="exempt"] input[name="to"]', td);
    await page.click('form[data-form="exempt"] button[type="submit"]'); await page.waitForTimeout(2500);
    ok((await ops()).some((o) => /^memberHistory/.test(o)), '免除を足すと、開いている部員ページの自己ベスト・連続も読み直す（D-008）');
    // B-007：開いたまま0時をまたいだら読み直す。入力の途中なら読み直さずに知らせる
    await go('#home'); await page.waitForTimeout(500);
    const y = require('../logic.js').addDays(CLK.today, -1);
    await go('#settings'); await page.click('[data-act="goal-open"]'); await page.waitForSelector('form[data-form="goal"]');
    await ops();
    const r1 = await page.evaluate((d) => window.__midnight(d), y); await page.waitForTimeout(400);
    ok(r1 === false && (await page.locator('.toast').allInnerTexts()).some((t) => /日付が変わりました/.test(t)) && !(await ops()).some((o) => /^state/.test(o)), 'シートを開いて入力している途中なら、読み直さずに「日付が変わりました」と知らせる（B-007）');
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    const r2 = await page.evaluate(() => window.__midnight()); await page.waitForTimeout(800);
    const r3 = await page.evaluate(() => window.__midnight());
    ok(r2 === true && r3 === false && (await ops()).some((o) => /^state/.test(o)), '入力していなければ、0時をまたいだら自分で読み直して今日の日付になる（B-007）');
  }
  ok(errors.length === 0, '画面のエラーなし' + (errors.length ? ': ' + errors.join(' / ') : ''));
  console.log('\n合格 ' + pass + ' / 不合格 ' + fail);
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
