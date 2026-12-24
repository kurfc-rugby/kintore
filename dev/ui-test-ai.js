// AIに聞く：2.32.0-t17 の直し（ユーザーの依頼 12/22「全て直して欲しい」）の画面テスト。直る前なら落ちる形で書いてある
//   TODAY=2026-11-19 SETLOG=1 node dev/server.js 8770 を動かしてから:
//   NODE_PATH=... CHROME=... node dev/ui-test-ai.js [写真を出すフォルダ]
const { chromium } = require('playwright');
const fs = require('fs'), os = require('os'), path = require('path');
const BASE = process.env.BASE || 'http://localhost:8770/';
const SHOT = process.argv[2] || '';
const only = (process.env.ONLY || '').split(',').filter(Boolean);
const want = (k) => !only.length || only.includes(k);
let pass = 0, fail = 0;
const failed = [], errors = [];
function ok(cond, label) { if (cond) { pass++; console.log('  ✓ ' + label); } else { fail++; failed.push(label); console.log('  ✗ ' + label); } }
const call = (o) => fetch(BASE + 'exec', { method: 'POST', body: JSON.stringify(o) }).then((r) => r.json());
const reply = (o) => fetch(BASE + '__ai-reply', { method: 'POST', body: JSON.stringify(o) });
const wait = (ms) => new Promise((k) => setTimeout(k, ms));

(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const ck = await require('./ui-clock').fixClock(b, BASE), OFF = ck.now - Date.now(), NOW = () => Date.now() + OFF; // 画面・模擬サーバーと同じ時計
  const st0 = await call({ op: 'state' }), idOf = (n) => st0.people.find((p) => p.name === n).id;
  const A = (await call({ op: 'login', memberId: idOf('管理 太郎'), pin: 'test-admin-1' })).token;
  const s0 = await call({ op: 'aiSettings', token: A, save: true, on: true, key: 'AIzaUITESTKEY0000000000000000demo', perDay: '', staffPerDay: '', files: true });
  if (!s0.ok) throw new Error(JSON.stringify(s0));
  const PIN = { '森 健太': 'mori-ai-1', '石川 大地': 'ishi-ai-1', '管理 太郎': 'test-admin-1' };
  for (const n of ['森 健太', '石川 大地']) await call({ op: 'register', memberId: idOf(n), pin: PIN[n], deviceName: 'Android' });
  const tok = async (n) => (await call({ op: 'login', memberId: idOf(n), pin: PIN[n] })).token;
  const today = (await call({ op: 'state', token: A })).today;
  const dA = (n) => { const t = new Date(today + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const shot = async (p, name) => { if (SHOT) { fs.mkdirSync(SHOT, { recursive: true }); await p.screenshot({ path: SHOT + '/' + name + '.png' }); } };

  async function login(p, name) {
    const v = await p.evaluate((nm) => { const o = [...document.querySelectorAll('select[data-act-change="login-pick"] option')].find((x) => x.textContent.startsWith(nm)); return o ? o.value : ''; }, name);
    await p.selectOption('select[data-act-change="login-pick"]', v); await p.waitForTimeout(400);
    await p.fill('form[data-form="mlogin"] input[name="pin"]', PIN[name]); await p.click('form[data-form="mlogin"] button[type="submit"]');
    await p.waitForSelector('.top-ai', { timeout: 15000 }); await p.waitForTimeout(700);
  }
  async function open(name, opt) {
    opt = opt || {};
    const ctx = await b.newContext({ viewport: { width: opt.w || 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: opt.motion ? 'no-preference' : 'reduce', locale: 'ja-JP', timezoneId: 'Asia/Tokyo', serviceWorkers: 'block' });
    await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
    await ctx.addInitScript((news) => {
      localStorage.setItem('kintoreTest.guided', '2'); localStorage.setItem('kintoreTest.newsSeen', news ? '6' : '99'); localStorage.setItem('kintoreTest.iconAsk', '1'); localStorage.setItem('kintoreTest.setupDone', '1');
      ['manager', 'leader', 'admin', 'member', 'all'].forEach((x) => localStorage.setItem('kintoreTest.tourAsk:' + x, '1'));
    }, !!opt.news);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(name + '：' + e.message)); p.on('dialog', (d) => d.accept());
    // hook：{ 操作の名前: async (route, o) => true なら自分で返した }
    p.hook = {}; p.ops = [];
    await p.route(BASE + 'exec', async (route) => {
      let o = {}; try { o = JSON.parse(route.request().postData() || '{}'); } catch (e) { /* noop */ }
      p.ops.push(o);
      const h = p.hook[o.op];
      try { if (h && await h(route, o)) return; await route.continue(); } catch (e) { /* 画面が通信をやめた */ }
    });
    await p.goto(BASE); await p.waitForSelector('.login-gate'); await login(p, name);
    return p;
  }
  const json = (route, o) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o) });
  const openAi = async (p) => { await p.click('.top-ai'); await p.waitForSelector('form[data-form="ai"]'); await p.waitForTimeout(250); };
  const closeS = async (p) => { await p.click('#sheet-root [data-act="sheet-close"]'); await p.waitForTimeout(400); };
  const ask = async (p, q) => { await p.fill('form[data-form="ai"] textarea', q); await p.click('.ai-send'); };
  const done = (p, n) => p.waitForFunction((k) => document.querySelectorAll('.ai-msg.ai .ai-model').length >= k && !document.querySelector('.ai-msg.wait'), n || 1, { timeout: 30000 }).catch(() => {});
  const askR = async (p, q, o) => { const n = await p.locator('.ai-msg.ai .ai-model').count(); await reply(o); await ask(p, q); await done(p, n + 1); };
  const text = (p, s) => p.locator(s).innerText().catch(() => '');
  const flat = (t) => t.replace(/\u2060/g, '').replace(/\s+/g, ' ').trim();

  if (want('leak')) {
    console.log('■ 同じ端末で、別の人がログインしたとき（項目2）');
    const p = await open('森 健太'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aileak-')), memo = path.join(dir, 'mori-memo.txt');
    fs.writeFileSync(memo, '森のメモ\n');
    await openAi(p); await askR(p, '森の内緒の質問', { answer: '森さんだけの答えです。', title: '森の題' });
    await p.setInputFiles('.ai-file', memo); await p.waitForSelector('.ai-att[data-st="ok"]', { timeout: 15000 });
    await p.fill('form[data-form="ai"] textarea', '森の書きかけ'); await p.waitForTimeout(150);
    await p.click('[data-act="ai-hist"]'); await p.waitForSelector('.ai-threads li', { timeout: 8000 }).catch(() => {});
    await closeS(p);
    await p.evaluate(() => { location.hash = '#settings'; }); await p.waitForTimeout(500);
    await p.click('[data-act="logout"]'); await p.waitForSelector('.login-gate', { timeout: 10000 }); await p.waitForTimeout(400);
    await login(p, '石川 大地'); await openAi(p);
    let t = await text(p, '#sheet-root .ai-wrap');
    ok(await p.locator('.ai-hello').count() === 1 && !/森の内緒|森さんだけ|森の題|mori-memo/.test(t) && await p.inputValue('form[data-form="ai"] textarea') === '' && await p.locator('.ai-atts li').count() === 0,
      'ログアウトして別の人がログインすると、前の人の会話・書きかけ・付けたファイルは何も残っていない');
    await p.click('[data-act="ai-hist"]'); await p.waitForTimeout(900);
    ok(!/森の題|森の内緒/.test(await text(p, '#sheet-root .ai-wrap')), '履歴にも、前の人の会話は出ない');
    await p.click('[data-act="ai-back"]');
    // ログインが切れたとき（管理者が登録を消した・90日たった）も同じ
    await askR(p, '石川の内緒の質問', { answer: '石川さんだけの答えです。', title: '石川の題' }); await closeS(p);
    ok((await call({ op: 'unregister', token: A, memberId: idOf('石川 大地') })).ok, '（管理者が石川さんの登録を消した）');
    await p.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<button id="rl" data-act="reload" hidden></button>'); document.getElementById('rl').click(); });
    await p.waitForSelector('.login-gate', { timeout: 15000 }); await p.waitForTimeout(400);
    await login(p, '森 健太'); await openAi(p); t = await text(p, '#sheet-root .ai-wrap');
    ok(await p.locator('.ai-hello').count() === 1 && !/石川の内緒|石川さんだけ|石川の題/.test(t), 'ログインが切れて別の人がログインしたときも、前の人の会話は残っていない');
    await call({ op: 'register', memberId: idOf('石川 大地'), pin: PIN['石川 大地'], deviceName: 'Android' });
    // 待っている間にログアウト：届いた答えは、次の人の画面に出ない
    p.hook.aiAsk = async () => { await wait(3500); return false; };
    await ask(p, '森の待っている質問'); await p.waitForTimeout(500); await closeS(p);
    await p.evaluate(() => { location.hash = '#settings'; }); await p.waitForTimeout(400);
    await p.click('[data-act="logout"]'); await p.waitForSelector('.login-gate', { timeout: 10000 }); await p.waitForTimeout(300);
    p.hook.aiAsk = null; await login(p, '石川 大地'); await openAi(p); await p.waitForTimeout(3500);
    ok(await p.locator('.ai-hello').count() === 1 && await p.locator('.ai-msg').count() === 0 && !(await p.locator('.ai-send.stop').count()), '待っている間にログアウトしても、その答えは次の人の画面に出ない（すぐ聞ける）');
    // 閉じている間にログインが切れて、次に開いたとき（手元に前の画面が残っている）：起動の途中でエラーにならず、ログインの画面になる
    await askR(p, '石川の質問2', { answer: '石川さんの答え2', title: '石川の題2' }); await closeS(p);
    await call({ op: 'unregister', token: A, memberId: idOf('石川 大地') });
    const e0 = errors.length; await p.reload(); await p.waitForSelector('.login-gate', { timeout: 15000 }).catch(() => {});
    ok(await p.locator('.login-gate').count() === 1 && errors.length === e0, '閉じている間にログインが切れていても、開くとログインの画面になる（起動でエラーにならない）');
    await call({ op: 'register', memberId: idOf('石川 大地'), pin: PIN['石川 大地'], deviceName: 'Android' });
    fs.rmSync(dir, { recursive: true, force: true });
    await p.context().close();
  }

  if (want('keep')) {
    console.log('■ 書きかけ・付けたファイル（項目3・20）');
    const p = await open('森 健太'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aikeep-')), memo = path.join(dir, 'memo.txt');
    fs.writeFileSync(memo, 'スクワット 100kg\n');
    await openAi(p); await p.setInputFiles('.ai-file', memo); await p.waitForSelector('.ai-att[data-st="ok"]', { timeout: 15000 });
    await p.fill('form[data-form="ai"] textarea', '書きかけの長い質問です'); await p.waitForTimeout(100);
    await closeS(p); await openAi(p);
    ok(await p.locator('.ai-atts li').count() === 1 && await p.locator('.ai-atts').isVisible() && await p.inputValue('form[data-form="ai"] textarea') === '書きかけの長い質問です' && !(await p.locator('.ai-send').isDisabled()),
      '閉じて開いても、付けたファイルが見えていて、書きかけの文も残る');
    await p.click('.ai-send'); await done(p, 1);
    const l = await (await fetch(BASE + '__ai-last')).json();
    ok(l.files.join() === 'text/plain' && /書きかけの長い質問です/.test(l.text) && await p.locator('.ai-atts li').count() === 0 && await p.inputValue('form[data-form="ai"] textarea') === '', '送ると、見えていたファイルと文が送られて、欄は空になる');
    await closeS(p); await openAi(p);
    ok(await p.inputValue('form[data-form="ai"] textarea') === '' && await p.locator('.ai-atts li').count() === 0, '送ったあとは、開き直しても前の文は出ない');
    // 質問を直している途中で、会話が書き直されても、書きかけは残る（グラフの読み込みが終わったとき）
    p.hook.workouts = async () => { await wait(2500); return false; };
    await askR(p, 'ベンチの重さの推移', { answer: 'グラフです。', title: 'グラフ', chart: { kind: 'lift', ex: 'ベンチプレス' } });
    await p.locator('.ai-qedit').last().click(); await p.fill('.ai-edit textarea', '書き直している途中の長い質問です'); await p.waitForTimeout(4000);
    ok(await p.inputValue('.ai-edit textarea').catch(() => '欄が消えた') === '書き直している途中の長い質問です' && await p.evaluate(() => document.activeElement && document.activeElement.matches('.ai-edit textarea')),
      '質問を直している途中で会話が書き直されても、書きかけの文が消えない（打っている場所もそのまま）');
    await p.click('[data-act="ai-edit-x"]'); await p.locator('.ai-qedit').last().click();
    ok(await p.inputValue('.ai-edit textarea') === 'ベンチの重さの推移', '「やめる」のあとは、もとの質問から直せる');
    fs.rmSync(dir, { recursive: true, force: true });
    await p.context().close();
  }

  if (want('stop')) {
    console.log('■ 止める・待つ（項目4・6・10・16・17・18）');
    const p = await open('石川 大地');
    let n = 0; const seen = [];
    p.hook.aiAsk = async (route, o) => { n++; seen.push(o); if (o.q === '1つ目') { await wait(12000); return false; } if (o.q === '2つ目') { await wait(6000); return false; } return false; };
    p.hook.aiProgress = async (route) => { await json(route, { ok: true, now: NOW(), p: { at: NOW(), steps: [{ k: 'recv', t: 0, prev: 0, all: 0 }, { k: 'ask', m: 'gemini-helium', t: 10 }] } }); return true; };
    await openAi(p); await ask(p, '1つ目'); await p.waitForTimeout(700); await p.click('.ai-send.stop'); await p.waitForTimeout(200);
    ok(/止めました/.test(await text(p, '.ai-msg.parked')), '■で止められる');
    await ask(p, '2つ目'); await p.waitForTimeout(400); await closeS(p);
    const t0 = Date.now();
    await p.evaluate(() => { location.hash = '#exlist'; }); // 種目の一覧：辞典の画像などでなく、サーバーへの読み込み（部員のページ）を見る
    const got = p.waitForResponse((r) => { try { return JSON.parse(r.request().postData() || '{}').op === 'workouts'; } catch (e) { return false; } }, { timeout: 15000 }).then(() => Date.now() - t0, () => -1);
    await p.evaluate((id) => { location.hash = '#member/' + id; }, idOf('石川 大地'));
    const ms = await got;
    ok(ms >= 0 && ms < 2500, '止めてすぐ次を聞いても、ほかの画面の読み込みは待たされない（' + ms + 'ミリ秒）');
    ok(seen.length === 2 && seen[0].thread && seen[0].thread === seen[1].thread && /^t[0-9a-f]{10}$/.test(seen[0].thread), '最初の質問を止めても、次の質問は同じ会話（履歴で2つに分かれない）');
    // 種目の画面から：待っている間は、その会話を出す
    await p.evaluate(() => { location.hash = '#exlist'; }); await p.waitForSelector('[data-act="exe-open"]', { timeout: 10000 });
    await p.locator('[data-act="exe-open"]').first().click(); await p.waitForSelector('#sheet-root [data-act="ai-ex"]', { timeout: 8000 });
    await p.click('#sheet-root [data-act="ai-ex"]'); await p.waitForTimeout(400);
    ok(await p.locator('.ai-msg.wait').count() === 1 && await p.locator('.ai-hello').count() === 0 && /前の質問に答えているところ/.test(await text(p, '#toast-root')), '待っている間に種目の画面から「AIに聞く」を押すと、待っている会話が開いて、理由が出る（何も効かない画面にならない）');
    p.hook.aiProgress = null;
    await done(p, 1);
    ok(await p.locator('.ai-msg.ai .ai-model').count() === 1, 'その答えは、ちゃんと届く');
    // 順番待ち：空いたら自動で始まる
    let q = 0; p.hook.aiAsk = async (route) => { q++; if (q === 1) { await json(route, { ok: false, error: 'ai_wait', message: 'いま、ほかの人の質問に答えています（同時に10人まで）。' }); return true; } return false; };
    p.hook.aiProgress = async (route) => { if (q > 1) return false; await json(route, { ok: true, now: NOW(), p: null }); return true; };
    await ask(p, '順番待ちの質問'); await p.waitForTimeout(2000);
    ok(/順番を待っています/.test(await text(p, '.ai-msg.wait .ai-now')), '同時に10人をこえているときは「順番を待っています」と出る');
    await shot(p, 'a1-queue');
    await done(p, 2);
    ok(q === 2 && await p.locator('.ai-msg.ai .ai-model').count() === 2 && await p.locator('.ai-msg.err').count() === 0, '空いたら、自動で始まって答えが出る（押し直さなくてよい）');
    q = 0; await ask(p, '順番待ちで止める'); await p.waitForTimeout(1500); await p.click('.ai-send.stop'); await p.waitForTimeout(6500);
    ok(q === 1 && /まだ聞いていません/.test(await text(p, '.ai-msg.parked >> nth=-1')), '順番待ちの間に止めると、聞かないまま終わる（あとから送られない）');
    p.hook.aiAsk = null; p.hook.aiProgress = null;
    // 作り直しを止める：前の答えのまま。サーバーでも置きかわらない
    await p.click('[data-act="ai-new"]'); await askR(p, '作り直す質問', { answer: '前の答え', title: '作り直し' });
    p.ops = []; p.hook.aiAsk = async () => { await wait(1500); return false; };
    await p.click('[data-act="ai-redo-open"]'); await p.click('.ai-redo [data-v="short"]'); await p.waitForTimeout(500); await p.click('.ai-send.stop'); await p.waitForTimeout(2600);
    p.hook.aiAsk = null;
    const T = await tok('石川 大地'), its = (await call({ op: 'aiChats', token: T })).items.filter((x) => x.q === '作り直す質問');
    ok(p.ops.some((o) => o.op === 'aiStop' && o.rid) && /前の答え/.test(await text(p, '.ai-msg.ai .ai-ans')) && its.length === 1 && its[0].a === '前の答え', '作り直しを止めると前の答えのまま。サーバーでも置きかわらない（あとで「見つかりません」にならない）');
    await p.click('[data-act="ai-redo-open"]'); await p.click('.ai-redo [data-v="long"]');
    await p.waitForFunction(() => /（くわしく/.test((document.querySelector('.ai-msg.ai .ai-model') || {}).innerText || ''), null, { timeout: 10000 }).catch(() => {});
    ok(/（くわしく）/.test(await text(p, '.ai-msg.ai .ai-model')), 'そのあと、もう一度作り直せる');
    // 止めるのが間に合わなかった（サーバーではもう新しい答えに置きかわっている）：会話を読み直して、本当の中身を出す（2.32.0-t20）
    const quiet = async (route) => { await json(route, { ok: true, now: NOW(), p: null }); return true; };
    await reply({ answer: '間に合わなかった新しい答え', title: 'x' });
    p.hook.aiProgress = quiet; p.hook.aiAsk = async (route) => { await fetch(BASE + 'exec', { method: 'POST', body: route.request().postData() }); await wait(9000); return true; }; // サーバーは終わったのに、返事が画面に届いていない
    await p.click('[data-act="ai-redo-open"]'); await p.click('.ai-redo [data-v="easy"]'); await p.waitForTimeout(1500); await p.click('.ai-send.stop');
    await p.waitForFunction(() => /間に合わなかった新しい答え/.test((document.querySelector('.ai-msg.ai .ai-ans') || {}).innerText || ''), null, { timeout: 8000 }).catch(() => {});
    ok(/間に合わなかった新しい答え/.test(await text(p, '.ai-msg.ai .ai-ans')) && await p.locator('.ai-msg.ai .ai-model').count() === 1 && /止めるのが間に合わず、新しい答えに置きかわりました/.test(await text(p, '#toast-root')), '止めるのが間に合わなかったら、新しい答えを出して、そう伝える（画面とサーバーがずれない）');
    // 「止める」がサーバーに届かなかった：前の答えのまま、そう伝える
    p.hook.aiAsk = async () => { await wait(9000); return true; }; p.hook.aiStop = async (route) => { await route.abort(); return true; };
    await p.click('[data-act="ai-redo-open"]'); await p.click('.ai-redo [data-v="short"]'); await p.waitForTimeout(700); await p.click('.ai-send.stop'); await p.waitForTimeout(2600);
    ok(/「止める」がサーバーに届きませんでした/.test(await text(p, '#toast-root')) && /間に合わなかった新しい答え/.test(await text(p, '.ai-msg.ai .ai-ans')), '「止める」が届かなかったときは、置きかわることがあると伝える');
    p.hook.aiAsk = null; p.hook.aiProgress = null; p.hook.aiStop = null;
    // もう置きかわっていた答えを作り直したとき：会話を読み直す
    p.hook.aiAsk = async (route) => { await json(route, { ok: false, error: 'not_found', message: 'その質問は見つかりませんでした。' }); return true; };
    await p.click('[data-act="ai-redo-open"]'); await p.click('.ai-redo [data-v="easy"]'); await p.waitForTimeout(1500);
    ok(/会話を最新にしました/.test(await text(p, '#toast-root')) && await p.locator('.ai-msg.ai .ai-model').count() === 1, '作り直す相手が見つからないときは、会話を読み直す（行き止まりにならない）');
    p.hook.aiAsk = null;
    await p.context().close();
  }

  if (want('lost')) {
    console.log('■ サーバーに届かないとき（項目6）');
    const p = await open('石川 大地');
    let n = 0;
    p.hook.aiAsk = async (route) => { n++; await route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>Service invoked too many times</body></html>' }); return true; };
    p.hook.aiProgress = async (route) => { await json(route, { ok: true, now: NOW(), p: null }); return true; };
    await openAi(p); await ask(p, '届かない質問'); const t0 = Date.now();
    await p.waitForSelector('.ai-msg.err', { timeout: 95000 }).catch(() => {});
    const sec = Math.round((Date.now() - t0) / 1000);
    ok(n === 2 && sec <= 60 && /サーバーに届きませんでした/.test(await text(p, '.ai-msg.err .ai-ans')) && await p.locator('[data-act="ai-retry"]').count() === 1, '1回だけ自動で送り直し、だめなら「届きませんでした」と出す（' + sec + '秒。前は最長7分「送っています」のままだった）');
    p.hook.aiAsk = null; p.hook.aiProgress = null;
    await p.click('[data-act="ai-retry"]'); await done(p, 1);
    ok(await p.locator('.ai-msg.ai .ai-model').count() === 1 && /届かない質問/.test(await text(p, '.ai-msg.me')), '「もう一度送る」で同じ質問を送れる');
    // 1回目が、画面が送り直したあとにおくれてサーバーに届いた：Google に聞かずに終わる。答えも回数も1つだけ（2.32.0-t20）
    let first = null; n = 0; p.ops = [];
    p.hook.aiAsk = async (route) => { n++; if (n > 1) return false; first = route.request().postData(); return true; };
    await ask(p, 'おくれて届く質問'); await p.waitForFunction(() => document.querySelectorAll('.ai-msg.ai .ai-model').length >= 2, null, { timeout: 70000 }).catch(() => {});
    const u0 = (await call({ op: 'aiChats', token: await tok('石川 大地') })).used, late = await fetch(BASE + 'exec', { method: 'POST', body: first }).then((r) => r.json());
    const its = await call({ op: 'aiChats', token: await tok('石川 大地') }), rid1 = JSON.parse(first).rid, stops = p.ops.filter((o) => o.op === 'aiStop').map((o) => o.rid);
    ok(n === 2 && stops.join() === rid1 && late.error === 'ai_stopped' && its.used === u0 && its.items.filter((x) => x.q === 'おくれて届く質問').length === 1, '送り直すときに1回目を止めるので、あとから届いても2回答えない（' + (late.error || '答えた') + '）');
    p.hook.aiAsk = null;
    await p.context().close();
  }

  if (want('rec')) {
    console.log('■ 記録の下書き（項目5・13・14・15）');
    const p = await open('石川 大地'), T = await tok('石川 大地'), ISHI = idOf('石川 大地');
    await openAi(p);
    // 免除：遠すぎる日付。いまのサーバーは1年先までにするので、前のサーバーが残した会話を作って見せる
    const far = async (rec) => { p.hook.aiAsk = async (route) => { const r = await route.fetch(), j = await r.json(); if (j.ok) j.item.act = { rec: rec }; await json(route, j); return true; }; await ask(p, '当分休みます'); await done(p, await p.locator('.ai-msg.ai .ai-model').count() + 1); p.hook.aiAsk = null; };
    await far({ type: 'exempt', from: today, to: '9999-12-31', reason: 'けが' });
    const alive = await Promise.race([p.evaluate(() => document.querySelectorAll('.ai-msg').length), wait(6000).then(() => -1)]);
    ok(alive === 2 && /日付を読み取れませんでした/.test(await text(p, '.ai-rec >> nth=-1')) && await p.locator('.ai-rec-go').count() === 0, '免除の下書きの終わりが 9999-12-31 でも、画面が固まらない（日付を言い直してもらう）');
    await askR(p, '当分休む', { answer: '下書きです。', rec: { type: 'exempt', from: today, to: '9999-12-31', reason: 'けが' } });
    ok(/1年先までにしてあります/.test(await text(p, '.ai-rec >> nth=-1')) && /一度に申し込めるのは|半年より先/.test(await text(p, '.ai-rec >> nth=-1')), 'いまのサーバーは、終わりの日を1年先までにして、そう書く');
    // マックス：日付を直しても、下書きの数は残る
    await call({ op: 'saveMax', token: T, rows: [{ memberId: ISHI, date: dA(-1), bp: 70, sq: 90 }] });
    await p.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<button id="rl" data-act="reload" hidden></button>'); document.getElementById('rl').click(); }); await p.waitForTimeout(1200);
    if (!await p.locator('.ai-wrap').count()) await openAi(p);
    await askR(p, 'スクワット120kg', { answer: 'マックスの下書きです。', rec: { type: 'max', date: today, sq: 120, note: 'ベルトあり' } });
    await p.locator('.ai-rec-go').last().click(); await p.waitForSelector('form[data-form="max1"]');
    const f = () => p.evaluate(() => { const x = document.querySelector('form[data-form="max1"]'); return [x.date.value, x.bp.value, x.sq.value, x.note.value].join('|'); });
    const v0 = await f(); await p.fill('form[data-form="max1"] input[name="date"]', dA(-1)); await p.dispatchEvent('form[data-form="max1"] input[name="date"]', 'change'); await p.waitForTimeout(300);
    ok(v0 === today + '||120|ベルトあり' && await f() === dA(-1) + '|70|120|ベルトあり', 'マックスの下書きは、日付を直しても AI が入れた数とメモが残る（ほかの種目は、その日の値）：' + v0 + ' → ' + await f());
    await p.fill('form[data-form="max1"] input[name="sq"]', '122.5'); await p.fill('form[data-form="max1"] input[name="date"]', today); await p.dispatchEvent('form[data-form="max1"] input[name="date"]', 'change'); await p.waitForTimeout(300);
    ok(await f() === today + '||122.5|ベルトあり', '手で直した数も残る');
    await closeS(p);
    // やったメニュー：手で入れかけた内容があるとき
    const wkForm = 'form[data-form="workout"]', names = () => p.evaluate(() => [...document.querySelectorAll('form[data-form="workout"] .wk-n')].map((x) => x.value).filter(Boolean).join('・'));
    const openWk = async () => { await p.evaluate((d) => { const x = document.createElement('button'); x.dataset.act = 'wk-open'; x.dataset.d = d; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); }, today); await p.waitForSelector(wkForm, { timeout: 8000 }); await p.waitForTimeout(300); };
    await openWk(); await p.fill(wkForm + ' .wk-n >> nth=0', '懸垂'); await p.fill(wkForm + ' input[name="r"] >> nth=0', '12'); await p.waitForTimeout(700); await closeS(p);
    await openAi(p); const REC = { type: 'workout', date: today, items: [{ n: 'ベンチプレス', w: 80, r: 5, s: 1 }], note: 'AIのメモ' };
    await askR(p, '今日ベンチ80kgを5回', { answer: '下書きです。', rec: REC });
    await p.locator('.ai-rec-go').last().click(); await p.waitForSelector(wkForm); await p.waitForTimeout(400);
    ok(await names() === '懸垂・ベンチプレス' && /入れかけの内容に、足してあります/.test(await text(p, '.ai-draft')), '手で入れかけた「やったメニュー」があるときは、それに足して開き、そう書く（入れかけが消えない）');
    await shot(p, 'a2-draft-merge');
    await p.fill(wkForm + ' input[name="r"] >> nth=3', '6'); await p.waitForTimeout(700); await closeS(p);
    await openAi(p); await p.locator('.ai-rec-go').last().click(); await p.waitForSelector(wkForm); await p.waitForTimeout(400);
    ok(await names() === '懸垂・ベンチプレス' && await p.inputValue(wkForm + ' input[name="r"] >> nth=3') === '6' && /続きです/.test(await text(p, '.ai-draft')), '保存せずに閉じて、同じ下書きを開き直すと、直した続きから（AIの分が二重に入らない）');
    await closeS(p); await openWk();
    ok(await names() === '懸垂・ベンチプレス' && await p.locator('.wk-restored').count() === 1, 'ふつうに開いても、その続きが出る');
    await p.fill(wkForm + ' input[name="r"] >> nth=3', '7'); await p.waitForTimeout(700); await closeS(p);
    await openAi(p); await p.locator('.ai-rec-go').last().click(); await p.waitForSelector(wkForm); await p.waitForTimeout(400);
    ok(await names() === '懸垂・ベンチプレス', 'ふつうの画面で直したあとに AI の下書きを開き直しても、二重に入らない');
    await p.click(wkForm + ' button[type="submit"]'); await p.waitForFunction(() => !document.querySelector('form[data-form="workout"]'), null, { timeout: 10000 }).catch(() => {}); await p.waitForTimeout(500);
    const wk = ((await call({ op: 'workouts', token: T })).workouts || []).find((w) => w.d === today);
    ok(!!wk && wk.items.map((i) => i.n + ':' + i.r).join() === '懸垂:12,ベンチプレス:7' && !(await p.evaluate(() => localStorage.getItem('kintoreTest.wkDraft') || '')).includes('懸垂'), '保存すると両方入り、端末の入れかけは消える');
    if (await p.locator('#sheet-root [data-act="sheet-close"]').count()) await closeS(p); // 自己ベストのお祝い
    // もう記録がある日：足す・置きかえる
    await openWk(); await p.fill(wkForm + ' textarea[name="note"]', '手で書いたメモ'); await p.waitForTimeout(700); await closeS(p);
    await openAi(p); await askR(p, '今日スクワットも', { answer: '下書きです。', rec: { type: 'workout', date: today, items: [{ n: 'スクワット', w: 100, r: 5, s: 2 }] } });
    await p.locator('.ai-rec-go').last().click(); await p.waitForSelector('.ai-rec-ask', { timeout: 8000 }).catch(() => {});
    ok(/もう「懸垂 自重×12回、ベンチプレス 80kg×7回」が入っています/.test(await text(p, '.ai-rec-ask')), '「足す・置きかえる」を聞くとき、いま入っている種目の名前が出る：' + flat(await text(p, '.ai-rec-ask p')));
    await shot(p, 'a3-rec-ask');
    // 聞いている途中で別の会話へ
    await p.click('[data-act="ai-new"]'); await askR(p, '昨日はデッドリフト', { answer: '昨日の下書きです。', rec: { type: 'workout', date: dA(-1), items: [{ n: 'デッドリフト', w: 100, r: 5, s: 1 }] } });
    ok(await p.locator('.ai-rec-ask').count() === 0 && await p.locator('.ai-rec-go').count() === 1, '別の会話を開いたら、「足す・置きかえる」は出ない');
    await p.click('[data-act="ai-hist"]'); await p.waitForSelector('.ai-th-open', { timeout: 8000 }); await p.locator('.ai-th-open').nth(1).click(); await p.waitForTimeout(500);
    const od = (await p.locator('.ai-msg.me').allInnerTexts()).map(flat).join(' ／ ');
    ok(od === '当分休みます ／ 当分休む ／ スクワット120kg ／ 今日ベンチ80kgを5回 ／ 今日スクワットも', '履歴から開いた会話は、聞いた順に並ぶ（同じ秒に入ったものも入れかわらない）：' + od);
    await p.locator('.ai-rec-go').last().click(); await p.waitForSelector('.ai-rec-ask', { timeout: 8000 });
    await p.click('.ai-rec-ask [data-mode="add"]'); await p.waitForSelector(wkForm); await p.waitForTimeout(400);
    ok(await names() === '懸垂・ベンチプレス・スクワット' && await p.inputValue(wkForm + ' textarea[name="note"]') === '手で書いたメモ', '「足して開く」：保存した分＋手で直しかけた内容（メモ）＋下書き');
    await p.fill(wkForm + ' textarea[name="note"]', '足すで直した'); await p.waitForTimeout(700); await closeS(p);
    await openAi(p); await p.locator('.ai-rec-go').last().click(); await p.waitForSelector('.ai-rec-ask', { timeout: 8000 }); await p.click('.ai-rec-ask [data-mode="replace"]'); await p.waitForSelector(wkForm); await p.waitForTimeout(400);
    ok(await names() === 'スクワット', '「置きかえて開く」に選び直すと、下書きの分だけで開く');
    await p.fill(wkForm + ' textarea[name="note"]', '置きかえで直した'); await p.waitForTimeout(700); await closeS(p);
    await openAi(p); await p.locator('.ai-rec-go').last().click(); await p.waitForSelector('.ai-rec-ask', { timeout: 8000 }); await p.click('.ai-rec-ask [data-mode="add"]'); await p.waitForSelector(wkForm); await p.waitForTimeout(400);
    ok(await names() === '懸垂・ベンチプレス・スクワット', 'もう一度「足して開く」に選び直しても、二重に入らない（' + await names() + '）');
    await p.context().close();
  }

  if (want('flow')) {
    console.log('■ 流れ・保存できなかった答え・管理者の画面（項目11・21・29）');
    const p = await open('森 健太');
    p.hook.aiAsk = async (route) => { await wait(4500); const r = await route.fetch(), j = await r.json(); if (j.ok) { j.item.nosave = 1; j.item.id = ''; delete j.prog; } await json(route, j); return true; };
    p.hook.aiProgress = async (route) => { const now = NOW(); await json(route, { ok: true, now: now, p: { at: now - 1500, steps: [{ k: 'recv', t: 0, prev: 2, all: 2 }, { k: 'send', t: 300, n: 9000, files: 1 }, { k: 'ask', t: 310, m: 'gemini-helium', skip: 1, why: 'busy', left: 118 },
      { k: 'ask', t: 320, m: 'gemini-3.5-flash-lite', why: 'bad', code: 403, d: 400 }, { k: 'refile', t: 730 }, { k: 'send', t: 740, n: 8000 }, { k: 'ask', t: 750, m: 'gemini-3.5-flash-lite' }] } }); return true; };
    await openAi(p); await ask(p, '流れ'); await p.waitForTimeout(2200); await p.click('.ai-msg.wait .ai-fh'); await p.waitForTimeout(200);
    const fl = flat(await text(p, '.ai-msg.wait .ai-steps'));
    ok(/Gemini Helium は、さっき Google 側が混んでいたので、とばした（あと2分ほど）/.test(fl) && /前に付けたファイルが Google から消えていたので、外して聞き直した/.test(fl), '流れ：とばしたモデルと理由・あと何分か、消えていたファイルを外したことが出る');
    ok(await p.evaluate(() => { const a = [...document.querySelectorAll('.ai-msg.wait .ai-steps li')], g = a.map((x, i) => (i ? Math.round(x.getBoundingClientRect().top - a[i - 1].getBoundingClientRect().bottom) : 6)); return Math.max(...g) - Math.min(...g) <= 1 && new Set(a.map((x) => getComputedStyle(x).fontSize)).size === 1; }), '流れの行の間・文字の大きさがそろっている');
    await shot(p, 'a4-flow-skip');
    await done(p, 1);
    ok(/履歴」に残せませんでした/.test(await text(p, '.ai-msg.ai .ai-meta')) && await p.locator('[data-act="ai-redo-open"]').count() === 0 && await p.locator('.ai-qedit').count() === 0, '保存できなかった答えも出す（「履歴に残せませんでした」。作り直し・直すは出さない）');
    // 待っている間に、ほかの画面で会話を消した（2.32.0-t20）
    p.hook.aiProgress = null; p.hook.aiAsk = null; await p.click('[data-act="ai-new"]'); await askR(p, '消される会話', { answer: '1つ目の答え', title: '消す' });
    p.hook.aiAsk = async (route) => { const r = await route.fetch(), j = await r.json(); if (j.ok) { j.item.nosave = 2; j.item.id = ''; delete j.prog; } await json(route, j); return true; }; p.hook.aiProgress = async (route) => { await json(route, { ok: true, now: NOW(), p: null }); return true; };
    await ask(p, '消された会話の続き'); await done(p, 2);
    ok(/この会話はほかの画面で消されたので、この答えは「履歴」に残していません/.test(await text(p, '.ai-msg.ai:last-child .ai-meta').then(async (t) => t || flat(await p.evaluate(() => [...document.querySelectorAll('.ai-msg.ai .ai-meta')].pop().innerText)))), '待っている間にほかの画面で会話を消していたら、履歴に残していないことを伝える');
    p.hook.aiAsk = null; p.hook.aiProgress = null;
    // 使い方ガイドの「AIに聞く」・AIに送る要点の長さ
    await closeS(p); await p.evaluate(() => { location.hash = '#help'; }); await p.waitForSelector('.help .hsec', { timeout: 8000 });
    const heads = await p.evaluate(() => [...document.querySelectorAll('.help .hsec')].map((d) => d.querySelector('.ht b').textContent));
    ok(heads.indexOf('AIに聞く') >= 0, '使い方ガイドに「AIに聞く」の章がある');
    await p.evaluate(() => { const d = [...document.querySelectorAll('.help .hsec')].find((x) => x.querySelector('.ht b').textContent === 'AIに聞く'); d.open = true; d.scrollIntoView(); }); await p.waitForTimeout(300);
    const hb = await p.evaluate(() => { const d = [...document.querySelectorAll('.help .hsec')].find((x) => x.querySelector('.ht b').textContent === 'AIに聞く'); return { t: d.innerText, over: [...d.querySelectorAll('*')].some((e) => e.getBoundingClientRect().right > innerWidth + 1) }; });
    ok(/熟考/.test(hb.t) && /記録の下書き/.test(hb.t) && /履歴/.test(hb.t) && /自分が使った回数とは関係ありません/.test(hb.t) && /スプレッドシートを開ける人は記録を見られます/.test(hb.t) && !hb.over, '章の中身：下書き・熟考・履歴・混雑・だれが見られるか（はみ出さない）');
    await shot(p, 'a5-help-ai');
    for (const w of [320, 360, 390, 430]) {
      await p.setViewportSize({ width: w, height: 800 }); await p.waitForTimeout(150);
      const r = await p.evaluate(() => { const b = [...document.querySelectorAll('.howvid')].find((x) => x.dataset.v === 'ai'); if (!b) return null; b.scrollIntoView({ block: 'center' }); const nw = [...b.querySelectorAll('.howvid-t b .nw')]; return { n: nw.length, one: nw.every((x) => x.getClientRects().length === 1), fit: nw.every((x) => x.getBoundingClientRect().right <= b.getBoundingClientRect().right + 1) }; });
      ok(!!r && r.n === 2 && r.one && r.fit, '幅' + w + 'px：動画のカードの題が、言葉の途中で折れない・はみ出さない');
      if (w === 390) await shot(p, 'a6-help-card');
    }
    await p.context().close();
    // アップデート情報から動画：閉じても、うしろの画面は動かない（項目27）
    const y = await open('森 健太', { news: true });
    await y.waitForSelector('.news-vid', { timeout: 8000 }).catch(() => {});
    const lock = () => y.evaluate(() => document.body.classList.contains('sheet-open') && !!document.querySelector('#guide-root').innerHTML);
    const nl = await y.locator('#guide-root .news-l li').allInnerTexts();
    ok(nl.some((t) => /自分の記録も Google に送って答えます（名前は送りません）/.test(t)) && nl.every((t) => flat(t).length <= 170), 'アップデート情報：1つ1つの項目は短い（' + nl.map((t) => flat(t).length).join('・') + '字）');
    await shot(y, 'a8-news');
    await y.locator('.news-vid').first().scrollIntoViewIfNeeded(); const l0 = await lock(); await y.locator('.news-vid').first().click(); await y.waitForSelector('.vplayer video', { timeout: 5000 }); await y.click('.vplayer .vp-x'); await y.waitForTimeout(600);
    ok(l0 && await lock() && await y.locator('.vplayer').count() === 0, 'お知らせから動画を開いて閉じても、うしろの画面は動かないまま');
    await y.context().close();
    // 管理者：送る要点が切れない・モデルごとの前回の結果
    const a = await open('管理 太郎');
    await openAi(a); a.ops = []; await ask(a, '使い方'); await done(a, 1);
    const g = (a.ops.find((o) => o.op === 'aiAsk') || {}).guide || '';
    await closeS(a); await a.evaluate(() => { location.hash = '#help'; }); await a.waitForSelector('.help .hsec', { timeout: 8000 });
    const all = await a.evaluate(() => [...document.querySelectorAll('.help .hsec')].map((d) => d.querySelector('.ht b').textContent)), miss = all.filter((t) => g.indexOf('【' + t + '】') < 0);
    ok(g.length > 5000 && g.length < 11900 && all.length > 10 && !miss.length && g.indexOf('【AIに聞く】') >= 0, '管理者の使い方ガイドも、最後の章まで AI に送れる（' + g.length + '字。上限は12,000字）' + (miss.length ? ' 足りない：' + miss.join('・') : ''));
    a.hook.aiUsage = async (route) => { const r = await route.fetch(), j = await r.json(); j.models[0].last = { at: '11/19 12:00', why: 'day', sec: 0.8, msg: '429 Quota exceeded' }; j.models[1].last = { at: '11/19 12:01', why: 'busy', sec: 22.4, msg: '503 overloaded' }; j.models[1].skip = { why: 'busy', left: 540 }; j.reset = '夕方5時ごろ'; await json(route, j); return true; };
    await a.evaluate(() => { location.hash = '#settings'; }); await a.waitForSelector('[data-act="ai-settings-open"]', { timeout: 8000 }); await a.click('[data-act="ai-settings-open"]'); await a.waitForSelector('.ai-u-list', { timeout: 8000 }); await a.waitForTimeout(200);
    const us = flat(await text(a, '.ai-usage'));
    ok(/Gemini Helium 今日の上限（夕方5時ごろに戻る）/.test(us) && /Gemini 3\.5 Flash-Lite Google 側が混んでいて使えない 11\/19 12:01・22\.4秒・あと9分ほど飛ばす/.test(us) && !/ 使える/.test(us), '管理者の画面：上限に来たモデルは「今日の上限」、待たされたモデルは秒数と「あと何分飛ばす」が出る');
    await a.locator('.ai-usage').scrollIntoViewIfNeeded(); await a.evaluate(() => { const h = [...document.querySelectorAll('.ai-usage h4')].find((x) => /前回の結果/.test(x.textContent)); if (h) h.scrollIntoView(); }); await a.waitForTimeout(150);
    await shot(a, 'a7-admin');
    await a.context().close();
  }

  if (want('draw')) {
    console.log('■ 少しずつ表示：書き終わった段落は作り直さない（2.34.0）');
    const p = await open('石川 大地', { motion: 1 }); await p.evaluate(() => { location.hash = '#exlist'; }); await p.waitForSelector('.exl-list, .exl2, #exl-list, .exl-q', { timeout: 9000 }); await p.waitForTimeout(2500);
    const TX = ['**ベンチプレス**は、胸・肩・腕を使う種目です。\n\n## やり方\n- 足は肩幅\n- 胸を張る\n\n- おなかに力\n1. ウォームアップ\n2. 本番\n\n3. 終わり\nスクワットも大事です。もう一度ベンチプレス。\n| 種目 | 重さ |\n|---|---|\n| ベンチプレス | 70kg |\n| スクワット | **100kg** |\n\n[くわしく](https://example.com/a_b) を見る。\n---\n最後の段落。`コード` と *強調* です。',
      '・ ひとつ\n・ ふたつ\n・みっつ\n・ よっつ\n終わり\n・ いつつ\n\n・ むっつ', '前の文\n| a | b |\n|:--|--:|\n| 1 | 2 |\nあとの文\n| x | y |\n---|---\n| 5 | 6 |', '| これは表ではない |\nつぎ\n| また |\n- a\n| b |\n|---|\n| c |', '1. a\n2. b\n\n\n5. c\n- d\n10) e\n12回やる\n1', '💪がんばろう💪\n- 🏋️ 重い', '# 見出し\n#\n- \n-\n*\n** 太字の途中\n**a** b **c\n***\n> 引用\n>', '\n\n\nあ\n\n\n', 'a\r\n- b\r\n- c\r\nd'];
    const bad = await p.evaluate((l) => l.map((t) => window.__aiDraw(t)).filter((x) => x.length).map((x) => x[0]), TX); ok(!bad.length, '1字ずつ書き足した中身は、全部を作り直したときと、どの字のところでも同じ（表・箇条書き・番号・太字・リンク・種目）', bad[0]);
    const rnd = await p.evaluate(() => { let z = 20261224; const R = (n) => { z = (z * 1103515245 + 12345) & 0x7fffffff; return z % n; }; const P = ['ベンチプレス', 'スクワット', '\n', '\n\n', '- ', '1. ', '| a | b |\n', '|---|---|\n', '**', '*', '#', '## ', '・', '・ ', '[x](https://e.com)', '`', '---\n', ' ', 'あ', '。', '|', '12', '💪', '> ', '_']; for (let k = 0; k < 150; k++) { let t = ''; const m = 5 + R(40); for (let i = 0; i < m; i++) t += P[R(P.length)]; const b2 = window.__aiDraw(t); if (b2.length) return [t, b2[0]]; } return null; }); ok(!rnd, 'でたらめな文 150本でも同じ', rnd);
    await openAi(p); const long = Array.from({ length: 6 }, (_, i) => '段落' + (i + 1) + '。胸を張って、足は肩幅にします。').join('\n\n'); await reply({ answer: long, title: '長い' }); await ask(p, '長い答え'); await p.waitForSelector('.ai-ans.streaming p:nth-child(3)', { timeout: 15000 });
    const same = await p.evaluate(async () => { const el = document.querySelector('.ai-ans.streaming'), a = el.children[0], b2 = el.children[1], n0 = el.textContent.length; await new Promise((k) => setTimeout(k, 500)); return { a: el.children[0] === a && el.children[1] === b2, grew: el.textContent.length > n0, caret: el.querySelectorAll('.ai-caret').length }; }); ok(same.a && same.grew && same.caret === 1, '書いている途中、前の段落の要素はそのまま。丸い印は1つ', same);
    await done(p, 1); await p.waitForFunction(() => !document.querySelector('.ai-ans.streaming'), null, { timeout: 15000 }); ok(await p.evaluate(() => { const e = document.querySelector('.ai-msg.ai .ai-ans'); return e.querySelectorAll('p').length === 6 && !e.querySelector('.ai-caret'); }), '書き終わると、全部の段落がそろう'); await p.context().close();
  }

  if (want('back')) {
    console.log('■ アプリを裏に回す（前から動いていたことが、変わっていないか）');
    const p = await open('石川 大地');
    const vis = (v) => p.evaluate((x) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => x }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => x === 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); }, v);
    p.hook.aiAsk = async (route) => { const body = route.request().postData(); setTimeout(() => fetch(BASE + 'exec', { method: 'POST', body }).catch(() => {}), 2500); return true; }; // サーバーは続ける。返事は画面に返らない
    await openAi(p); await reply({ answer: '裏から戻ったあとの答えです。', title: '裏' }); await ask(p, '裏に回す質問'); await p.waitForTimeout(900); await vis('hidden'); await p.waitForTimeout(4000); await vis('visible');
    await done(p, 1);
    ok(/裏から戻ったあとの答え/.test(await text(p, '.ai-msg.ai .ai-ans')) && (await call({ op: 'aiChats', token: await tok('石川 大地') })).items.filter((x) => x.q === '裏に回す質問').length === 1, '待っている間に裏に回しても、戻ったら答えが届く（同じ質問を2回送らない）');
    await p.context().close();
  }

  ok(errors.length === 0, '画面のエラーなし' + (errors.length ? '：' + errors.join(' / ') : ''));
  console.log('\n合格 ' + pass + ' / 不合格 ' + fail);
  if (fail) console.log('不合格：\n- ' + failed.join('\n- '));
  await b.close();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
