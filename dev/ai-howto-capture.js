// 「AIに聞く」でできること（使い方動画）の素材を撮る
//   python3 dev/howto-fakecam.py /tmp/howto-cam        … フォームの動画（付けるファイル）に使う
//   SETLOG=1 PRODSTORE=1 node dev/server.js 8769        … 全員ログイン版の模擬サーバー（新しく立ち上げたもの・「テスト環境」の印なし）
//   node dev/ai-howto-capture.js <出力フォルダ> /tmp/howto-cam
//   python3 dev/ai-howto-render.py <出力フォルダ> <動画のフォルダ>
// AI の答えは本物の Gemini ではなく、動画用に書いた文（/__ai-reply）。部員は架空の名前。
// 画面は 375×812（2倍）。場面ごとに「画面」「押す場所」「字幕」「長さ」を beats.json に書き出す（ai-howto-render.py が組み立てる）
const { chromium } = require('playwright');
const fs = require('fs');
const BASE = process.env.BASE || 'http://localhost:8769/';
const out = process.argv[2] || '/tmp/ai-howto-cap';
const CAM = process.argv[3] || '/tmp/howto-cam';
fs.mkdirSync(out, { recursive: true });

const call = (o) => fetch(BASE + 'exec', { method: 'POST', body: JSON.stringify(o) }).then((r) => r.json());
const reply = (o) => fetch(BASE + '__ai-reply', { method: 'POST', body: JSON.stringify(o) });
const delay = (q) => fetch(BASE + '__delay' + (q ? '?' + q : ''));
const ME = '森 健太', PIN = 'mori-ai-1';

(async () => {
  // 管理者が AI をオンにする（模擬のキー・ファイルも付けられる）
  const st0 = await call({ op: 'state' });
  const idOf = (n) => ((st0.people || st0.members).find((p) => p.name === n) || {}).id;
  const A = (await call({ op: 'login', memberId: idOf('管理 太郎'), pin: 'test-admin-1' })).token;
  const s = await call({ op: 'aiSettings', token: A, save: true, on: true, key: 'AIzaHOWTOVIDEOKEY000000000000demo', perDay: 20, staffPerDay: 40, files: true });
  if (!s.ok) throw new Error('AI をオンにできない ' + JSON.stringify(s));
  // 森 健太：登録して、マックスの記録を少し入れておく（グラフ用）
  const reg = await call({ op: 'register', memberId: idOf(ME), pin: PIN, deviceName: 'Android' });
  const T = reg.token || (await call({ op: 'login', memberId: idOf(ME), pin: PIN })).token;
  if (!T) throw new Error('登録できない ' + JSON.stringify(reg));
  const today = (await call({ op: 'state', token: T })).today;
  const dA = (n) => { const t = new Date(today + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const mx = [[-120, 75, 110], [-90, 77.5, 112.5], [-60, 80, 115], [-35, 85, 115], [-14, 85, 117.5], [-4, 87.5, 117.5]];
  const r0 = await call({ op: 'saveMax', token: T, rows: mx.map((m) => ({ memberId: idOf(ME), date: dA(m[0]), bp: m[1], sq: m[2] })) });
  if (!r0.ok) throw new Error('マックスを入れられない ' + JSON.stringify(r0));
  const wk = ((await call({ op: 'workouts', token: T })).workouts || []).find((w) => w.d === today);

  const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--lang=ja-JP'] });
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'no-preference', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { ['kintore', 'kintoreTest'].forEach((p) => { localStorage.setItem(p + '.guided', '2'); localStorage.setItem(p + '.newsSeen', '99'); localStorage.setItem(p + '.iconAsk', '1'); localStorage.setItem(p + '.setupDone', '1'); ['manager', 'leader', 'admin', 'all'].forEach((k) => { localStorage.setItem(p + '.tourAsk:' + k, '1'); }); }); });
  await page.addInitScript(() => { document.addEventListener('DOMContentLoaded', () => { const st = document.createElement('style'); st.textContent = '#toast-root{display:none!important}'; document.head.appendChild(st); }); }); // お知らせ（トースト）は撮らない
  const scenes = []; let n = 0;
  const wait = (ms) => page.waitForTimeout(ms);
  async function shot() { const f = out + '/b' + String(++n).padStart(3, '0') + '.png'; await page.screenshot({ path: f }); return f; }
  async function center(sel, nth) {
    const el = page.locator(sel).nth(nth || 0);
    await el.scrollIntoViewIfNeeded(); await wait(250);
    const b = await el.boundingBox();
    return [Math.round((b.x + b.width / 2) * 2), Math.round((b.y + b.height / 2) * 2)];
  }
  // 押す前の画面（押す場所つき）→ 押す
  async function tapBeat(sel, cap, d, nth, wt) { const c = await center(sel, nth); const img = await shot(); await page.locator(sel).nth(nth || 0).click(); await wait(wt || 700); return { img: img, tap: c, cap: cap, d: d }; }
  const still = async (cap, d) => ({ img: await shot(), cap: cap, d: d });
  const aiCount = () => page.locator('.ai-msg.ai .ai-model').count();
  const doneSince = (k) => page.waitForFunction((x) => document.querySelectorAll('.ai-msg.ai .ai-model').length > x && !document.querySelector('.ai-msg.wait') && !document.querySelector('.ai-log[aria-busy="true"]'), k, { timeout: 30000 });
  async function openAi(fresh) {
    if (!(await page.locator('#sheet-root .ai-wrap').count())) { await page.click('.top-ai'); await page.waitForSelector('form[data-form="ai"]'); await wait(500); }
    if (fresh && await page.locator('[data-act="ai-new"]').count()) { await page.click('[data-act="ai-new"]'); await wait(500); }
  }
  // 書いて送る：書いた画面（送るを押す）→ 答え（流れて出る途中を何枚か）→ 出しきった画面
  async function ask(q, o, caps, opt) {
    opt = opt || {};
    await reply(o);
    const k = await aiCount();
    await page.fill('form[data-form="ai"] textarea', q); await wait(300);
    const beats = [await tapBeat('.ai-send', caps[0], opt.d0 || 2.6, 0, 300)];
    if (opt.wait) { await wait(900); beats.push(await still(caps[0], 1.4)); }
    await page.waitForFunction(() => !document.querySelector('.ai-msg.wait'), null, { timeout: 30000 });
    for (let i = 0; i < (opt.mid || 0); i++) { await wait(650); beats.push(await still(caps[1] || caps[0], 0.8)); }
    await doneSince(k); await wait(500);
    beats.push(await still(caps[1] || caps[0], opt.d1 || 3.0));
    return beats;
  }

  // ログイン（撮らない）
  await page.goto(BASE); await page.waitForSelector('.login-gate'); await wait(800);
  const v = await page.evaluate((nm) => { const o = [...document.querySelectorAll('select[data-act-change="login-pick"] option')].find((x) => x.textContent.startsWith(nm)); return o ? o.value : ''; }, ME);
  await page.selectOption('select[data-act-change="login-pick"]', v); await wait(500);
  await page.fill('form[data-form="mlogin"] input[name="pin"]', PIN); await page.click('form[data-form="mlogin"] button[type="submit"]');
  await page.waitForSelector('.top-ai', { timeout: 15000 }); await wait(1500);

  // 0 表紙：ホーム（上のバーに「AI」）
  await page.evaluate(() => { location.hash = '#home'; }); await wait(900);
  const title = await shot();
  scenes.push({ id: 'title', beats: [{ img: title, cap: '「AIに聞く」で\nできること', d: 2.8 }] });

  // 1 開いて聞く
  await delay('aiAsk=1600');
  const a1 = await tapBeat('.top-ai', '上のバーの「AI」で\n何でも聞ける', 2.6, 0, 900);
  const a2 = await still('筋トレ・食事・休み方・\nアプリの使い方まで', 2.8);
  const ab = await ask('胸のメニューを作って', {
    title: '胸のメニュー',
    answer: '胸を中心にした、60分くらいのメニューです。\n\n**メイン**\n・ベンチプレス 5回×5セット（マックスの80%）\n・インクラインダンベルプレス 8回×3セット\n\n**補助**\n・ディップス 10回×3セット\n・ダンベルフライ 12回×3セット\n・腕立て伏せ 限界まで×2セット\n\nセットの間は2〜3分休みます。肩が痛いときは、重さを落としてください。',
    next: ['これを週2回やるなら？', '家でできる胸のメニューは？']
  }, ['たとえば\n「胸のメニューを作って」', '自分の記録も見て\n答えてくれる'], { wait: true, mid: 3, d1: 3.4 });
  scenes.push({ id: 'ask', beats: [a1, a2].concat(ab) });

  // 2 熟考
  await openAi(true);
  const d1 = await tapBeat('[data-act="ai-think"]', 'じっくり考えてほしいときは\n「熟考」をオン', 2.6, 0, 500);
  const db = await ask('ベンチが85kgから伸びない。どうしたらいい？', {
    title: 'ベンチの停滞',
    answer: '記録を見ると、ベンチは1か月ほど85〜87.5kgで止まっています。次の3つを4週間試してみてください。\n\n・**重さを変える日をつくる**：週1回は90%で3回、もう1回は70%で8回\n・**弱いところを鍛える**：胸の上で止めるポーズベンチ、ナローベンチ\n・**休む週をつくる**：5週目は重さを6割に落とす\n\n4週間たったら、もう一度マックスを測って伸びを確かめましょう。',
    next: ['ポーズベンチのやり方は？', '4週間の表にして']
  }, ['じっくり考えてほしいときは\n「熟考」をオン', '時間をかけて\nより深く考えて答える'], { wait: true, mid: 2, d1: 3.4 });
  scenes.push({ id: 'deep', beats: [d1].concat(db) });
  await page.click('[data-act="ai-think"]'); await wait(300); // 熟考をオフにもどす

  // 3 ファイルを付ける（フォームの動画）
  await openAi(true);
  const f1 = { img: await shot(), tap: await center('[data-act="ai-add"]'), cap: '「＋」で写真・動画・\n音声・PDFを付けられる', d: 2.6 };
  await page.setInputFiles('form[data-form="ai"] input.ai-file', CAM + '/squat.mp4');
  await page.waitForSelector('.ai-atts:not([hidden]) li', { timeout: 15000 }); await wait(800);
  const fb = await ask('スクワットのフォームを見て', {
    title: 'スクワットのフォーム',
    answer: '動画を見ました。\n\n・しゃがむ深さは十分です\n・立ち上がるとき、ひざが少し内側に入っています\n・バーの位置は安定しています\n\nひざをつま先と同じ向きに押し出すつもりで、軽い重さから練習してみてください。',
    next: ['ひざが入らない練習は？']
  }, ['フォームの動画を\n見てもらえる', 'フォームの動画を\n見てもらえる'], { mid: 1, d1: 3.2 });
  const hasMic = await page.locator('[data-act="ai-mic"]').count();
  const fm = hasMic ? [{ img: fb[fb.length - 1].img, hl: await center('[data-act="ai-mic"]'), cap: 'スマホによっては\nマイクで話して入力も', d: 2.6 }] : [];
  scenes.push({ id: 'file', beats: [f1].concat(fb, fm) });

  // 4 やったメニューの下書き → 開いて保存
  await openAi(true);
  const wb = await ask('今日ベンチ80kgを5回3セット', {
    title: '今日のベンチ', answer: '今日のやったメニューの下書きを作りました。開いて確かめてから保存してください。',
    rec: { type: 'workout', date: today, mode: '', items: [{ n: 'ベンチプレス', w: 80, r: 5, s: 1 }, { n: 'ベンチプレス', w: 80, r: 5, s: 1 }, { n: 'ベンチプレス', w: 80, r: 5, s: 1 }] }
  }, ['「今日ベンチ80kgを\n5回3セット」', 'やったメニューの\n下書きができる'], { d1: 2.4 });
  const w2 = await tapBeat('.ai-rec-go', 'やったメニューの\n下書きができる', 0.1, 0, 1200);
  wb[wb.length - 1].tap = w2.tap; // 出しきった画面で「入れる」を押す
  if (await page.locator('.ai-rec-ask [data-mode="add"]').count()) { await page.click('.ai-rec-ask [data-mode="add"]'); await wait(1200); }
  await page.waitForSelector('form[data-form="workout"]', { timeout: 10000 });
  const w3 = await tapBeat('form[data-form="workout"] button[type="submit"]', '開いた画面で\n確かめて保存', 3.0, 0, 1500);
  if (await page.locator('#sheet-root [data-act="sheet-close"]').count()) { await page.locator('#sheet-root [data-act="sheet-close"]').first().click(); await wait(500); }
  scenes.push({ id: 'workout', beats: wb.concat([w3]) });

  // 5 マックスの下書き
  await openAi(true);
  const mb = await ask('スクワットのマックス120kg出た', {
    title: 'スクワットのマックス', answer: 'マックスの下書きを作りました。開いて確かめてから保存してください。', rec: { type: 'max', date: today, sq: 120 }
  }, ['マックスも\n同じように記録できる', 'マックスも\n同じように記録できる'], { d1: 2.2 });
  const m2 = await tapBeat('.ai-rec-go', '', 0.1, 0, 1200);
  mb[mb.length - 1].tap = m2.tap;
  await page.waitForSelector('form[data-form="max1"]', { timeout: 10000 });
  const m3 = await tapBeat('form[data-form="max1"] button[type="submit"]', '記録の写真からでも\n作れる', 2.8, 0, 1500);
  if (await page.locator('#sheet-root [data-act="sheet-close"]').count()) { await page.locator('#sheet-root [data-act="sheet-close"]').first().click(); await wait(500); }
  scenes.push({ id: 'max', beats: mb.concat([m3]) });

  // 6 免除の申し込み（けが）
  await openAi(true);
  const eb = await ask('足首をけがしたので今日から2週間休みます', {
    title: 'けがで休む', answer: '免除の申し込みの下書きを作りました。開いて確かめてから申し込んでください。お大事に。',
    rec: { type: 'exempt', from: today, to: dA(13), reason: 'けが', note: '足首のけが' }
  }, ['けがで休むときも\n伝えるだけ', '免除の申し込みの\n下書きができる'], { d1: 2.6 });
  const e2 = await tapBeat('.ai-rec-go', '', 0.1, 0, 1200);
  eb[eb.length - 1].tap = e2.tap;
  await page.waitForSelector('form[data-form="exreq"]', { timeout: 10000 });
  const e3 = await still('確かめてから\n申し込む', 3.0);
  scenes.push({ id: 'exempt', beats: eb.concat([e3]) });
  await page.locator('.sheet-b > .ai-backto').first().click().catch(() => {}); await wait(800);

  // 7 要望・不具合
  await openAi(true);
  const kb = await ask('ランキングで名前が途中で切れる', {
    title: 'ランキングの表示', answer: '要望・不具合の下書きを作りました。開いて確かめてから送ってください。',
    rec: { type: 'feedback', kind: 'bug', text: 'ランキングで、名前が途中で切れて全部読めない' }
  }, ['アプリの「おかしい」\n「ほしい」も伝えるだけ', '要望・不具合の\n下書きができる'], { d1: 2.6 });
  const k2 = await tapBeat('.ai-rec-go', '', 0.1, 0, 1200);
  kb[kb.length - 1].tap = k2.tap;
  await page.waitForSelector('form[data-form="feedback"]', { timeout: 10000 });
  const k3 = await still('足りないところは\nAIが聞き返す', 3.0);
  scenes.push({ id: 'feedback', beats: kb.concat([k3]) });
  await page.locator('.sheet-b > .ai-backto').first().click().catch(() => {}); await wait(800);

  // 8 グラフ
  await openAi(true);
  const gb = await ask('マックスの伸びを見せて', {
    title: 'マックスの伸び', answer: 'ベンチプレスは4か月で75kgから87.5kgまで伸びています。いいペースです。', chart: { kind: 'max', ex: 'bench' }
  }, ['「マックスの伸びを見せて」', '自分の記録から\nグラフを作る'], { d1: 3.6 });
  scenes.push({ id: 'chart', beats: gb });

  // 9 画面の案内
  await openAi(true);
  const nb = await ask('今日のメニューはどこで見られる？', { title: '今日のメニュー', answer: 'ホームの「今日のメニュー」で見られます。下のボタンで開きます。', go: { to: 'today' } },
    ['「今日のメニューは\nどこで見られる？」', '「今日のメニューは\nどこで見られる？」'], { d1: 2.2 });
  const n2 = await tapBeat('.ai-go-b', '', 0.1, 0, 2600);
  nb[nb.length - 1].tap = n2.tap;
  await page.waitForSelector('.ai-spot', { timeout: 10000 }); await wait(300);
  const n3 = await still('その画面を開いて\n場所を光らせる', 3.2);
  scenes.push({ id: 'go', beats: nb.concat([n3]) });

  // 10 履歴
  await page.evaluate(() => window.scrollTo(0, 0)); await wait(300);
  await openAi(false);
  const h1 = await tapBeat('[data-act="ai-hist"]', 'これまでのやりとりは\n「履歴」から', 2.6, 0, 1500);
  const h2 = await still('アプリで見られるのは\n自分だけ', 3.0);
  scenes.push({ id: 'hist', beats: [h1, h2] });

  // 11 おわり：AI の最初の画面
  if (await page.locator('[data-act="ai-new"]').count()) { await page.click('[data-act="ai-new"]'); await wait(600); }
  else if (await page.locator('[data-act="ai-back"]').count()) { await page.click('[data-act="ai-back"]'); await wait(400); await page.click('[data-act="ai-new"]').catch(() => {}); await wait(600); }
  scenes.push({ id: 'end', beats: [await still('困ったときは\nまずAIに聞いてみよう', 3.4)] });

  await delay('');
  fs.writeFileSync(out + '/beats.json', JSON.stringify(scenes, null, 1));
  console.log(errors.join('\n') || 'エラーなし', n + '枚', 'マイク' + (hasMic ? 'あり' : 'なし'), '今日の記録' + (wk ? 'あり' : 'なし'));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
