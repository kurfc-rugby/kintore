// 開発用サーバー：node dev/server.js [ポート]
// リポジトリ直下の画面ファイルを配信し、/exec で gas/Code.gs と共通名簿ライブラリを模擬環境で動かす（本番のデータには触らない）
// テスト用ログイン  管理者「管理 太郎」test-admin-1 ／ マネージャー「マネ 花子」test-mgr-01 ／ FWリーダー「前田 剛」test-lead-1
// 日付を決めて動かす：TODAY=2026-11-19 node dev/server.js … で、その日の12時（日本時間）から時計が進む。
// 画面のテスト（dev/ui-test*.js）はこれで動かす（動かす日・曜日で結果が変わらないように。F-020）。TODAY が無ければ本当の今日
const http = require('http');
const fs = require('fs');
const path = require('path');
const { create, seedMaster } = require('./mock-gas');
const L = require('../logic.js');

const PORT = +(process.argv[2] || 8765);
const gas = create();
const api = gas.api;
if (process.env.TODAY) {
  if (!L.isDate(process.env.TODAY)) throw new Error('TODAY は YYYY-MM-DD で（例 TODAY=2026-11-19）');
  gas.setToday(process.env.TODAY);
}

function seed() {
  // 会計アプリの名簿（架空の名前）
  const people = [
    ['前田 剛', '4年', 'PR'], ['石川 大地', '4年', 'HO'], ['森 健太', '3年', 'PR'], ['岡本 蓮', '3年', 'LO'], ['藤井 翔', '2年', 'LO'],
    ['西村 陸', '4年', 'FL'], ['松田 颯', '2年', 'FL'], ['中野 悠', '3年', 'No.8'], ['原 拓海', '1年', ''],
    ['小川 陽向', '3年', 'SH'], ['長谷川 湊', '4年', 'SO'], ['村上 樹', '2年', 'CTB'], ['近藤 蒼', '1年', 'CTB'], ['坂本 大和', '3年', 'WTB'],
    ['遠藤 朝陽', '2年', 'WTB'], ['青木 律', '1年', 'FB'], ['藤田 新', '2年', 'SH'], ['福田 暖', '1年', 'SO'], ['管理 太郎', '4年', 'FL']
  ];
  seedMaster(gas, people.map((p) => ({ name: p[0], grade: p[1] })).concat([
    { name: 'マネ 花子', grade: '3年', role: 'マネージャー' }, { name: 'マネ さくら', grade: '2年', role: 'マネージャー' },
    { name: '会計 一郎', grade: '3年', role: '財務' }, { name: '卒業 先輩', grade: '4年', active: false }
  ]));
  gas.shiftDays(-49);
  const pin0 = gas.run('registerAdmin_', '管理 太郎');
  let st = api({ op: 'state' });
  const id = {};
  st.members.forEach((m) => { id[m.name] = m.id; });
  let A = api({ op: 'login', memberId: id['管理 太郎'], pin: pin0 }).token;
  api({ op: 'changePin', token: A, oldPin: pin0, newPin: 'test-admin-1' });
  const self = { '森 健太': 1, '松田 颯': 1, '原 拓海': 1, '村上 樹': 1, '遠藤 朝陽': 1, '福田 暖': 1 };
  const subs = { '西村 陸': ['No.8'], '岡本 蓮': ['FL'], '長谷川 湊': ['CTB'], '青木 律': ['WTB'], '村上 樹': ['SO'] };
  api({ op: 'bulkMembers', token: A, rows: people.map((p) => ({ id: id[p[0]], position: p[2], subs: subs[p[0]] || [], mode: self[p[0]] ? 'self' : 'leader' })) });
  // 権限は名簿の役割で決まる（マネ 花子・マネ さくらは名簿でマネージャー）
  gas.accountingEdit((sh) => { const k = sh.data.findIndex((x) => x[0] === '前田 剛'); sh.data[k][sh.data[0].indexOf('役割')] = '副主将'; });
  function staff(mid, pin) {
    const t = api({ op: 'resetPin', token: A, id: mid });
    const l = api({ op: 'login', memberId: mid, pin: t.tempPin });
    api({ op: 'changePin', token: l.token, oldPin: t.tempPin, newPin: pin });
    return l.token;
  }
  gas.shiftDays(49);
  A = api({ op: 'login', memberId: id['管理 太郎'], pin: 'test-admin-1' }).token;
  const M = staff(id['マネ 花子'], 'test-mgr-01');
  const M2 = staff(id['マネ さくら'], 'test-mgr-02');
  const LD = staff(id['前田 剛'], 'test-lead-1');
  st = api({ op: 'state' });
  const today = st.today;
  const off0 = gas.clock.offset; // メニューは今日以降にしか作れない（A-011）ので、作る日の日付にしてから作る
  for (let d = L.addDays(L.weekStart(today), -42); d <= L.addDays(today, 9); d = L.addDays(d, 1)) {
    if (d < today) gas.setToday(d); else gas.clock.offset = off0;
    const w = L.dow(d);
    const mk = (menu) => api({ op: 'saveMenu', token: LD, menu: Object.assign({ date: d, detail: '', note: '' }, menu) });
    if (w === 1) {
      mk({ group: 'FW', title: 'FW 下半身', content: 'スクワット\nデッドリフト\nブルガリアンスクワット', detail: 'スクワット 5回×5セット（MAXの80%）\nデッドリフト 3回×5セット', note: '腰に違和感がある人は重量を落とす' });
      mk({ group: 'BK', title: 'BK 上半身', content: 'ベンチプレス\n懸垂\nショルダープレス', detail: 'ベンチ 8回×4セット' });
    }
    if (w === 2) mk({ group: 'ALL', title: '全体 体幹・首', content: 'プランク\nスクラムマシン\nメディシンボール', detail: 'プランク 60秒×3' });
    if (w === 3) mk({ positions: ['PR', 'HO'], title: 'フロントロー 首・体幹', content: 'スクラムマシン\nシュラッグ', detail: '3セット' });
    if (w === 4) {
      mk({ group: 'FW', title: 'FW 上半身', content: 'ベンチプレス\nベントオーバーロー', detail: '5回×5セット' });
      mk({ positions: ['SH', 'SO', 'CTB', 'WTB', 'FB'], title: 'BK スピード', content: 'ハイクリーン\nボックスジャンプ', detail: '5回×4セット' });
    }
  }
  st = api({ op: 'state', token: A, from: L.addDays(today, -60), to: L.addDays(today, 30) });
  const idx = L.buildIndex(st);
  const players = st.members.filter((m) => m.player && m.active);
  let seedN = 11;
  const rnd = () => { seedN = (seedN * 16807) % 2147483647; return seedN / 2147483647; };
  for (let d = L.addDays(L.weekStart(today), -42); d <= today; d = L.addDays(d, 1)) {
    const items = [];
    players.forEach((p, i) => {
      const isT = L.isTarget(idx, p.id, d);
      const keen = 0.4 + ((i * 37) % 55) / 100;
      if (d === today && i % 3 === 0) return;
      if (isT) { if (rnd() < keen + 0.1) items.push({ memberId: p.id, done: true }); }
      else if (p.mode === 'self') { if (rnd() < keen * 0.5) items.push({ memberId: p.id, done: true }); }
      else if (rnd() < 0.06) items.push({ memberId: p.id, done: true });
    });
    if (items.length) {
      const half = Math.ceil(items.length / 2);
      api({ op: 'saveRecords', token: M, date: d, items: items.slice(0, half) });
      if (items.length > half) api({ op: 'saveRecords', token: (L.dow(d) % 2 ? M2 : M), date: d, items: items.slice(half) });
    }
  }
  // 免除の例：けが人1人（今週いっぱい）、部全体のオフ（3週前の1週間）
  api({ op: 'saveExempt', token: A, memberId: players[2].id, from: L.addDays(L.weekStart(today), -2), to: L.addDays(L.weekStart(today), 10), reason: '怪我', note: '右足首の捻挫' });
  api({ op: 'saveExempt', token: A, memberId: players[5].id, from: L.weekStart(today), to: L.addDays(L.weekStart(today), 2), reason: '病気・体調不良' });
  api({ op: 'saveExempt', token: A, memberId: 'ALL', from: L.addDays(L.weekStart(today), -21), to: L.addDays(L.weekStart(today), -15), reason: '試験期間' });
  // 型（月・木の繰り返し）、体組成、応援スタンプ、暗証番号の再発行の依頼
  api({ op: 'saveTemplate', token: LD, template: { title: 'FW 下半身（型）', group: 'FW', content: 'スクワット\nデッドリフト', detail: 'スクワット：5回×5セット', note: '', video: 'https://www.youtube.com/watch?v=example', repeat: [1, 4] } });
  api({ op: 'saveExercise', token: LD, exercise: { name: 'スクワット', aliases: 'SQ、バックスクワット', video: 'https://www.youtube.com/watch?v=squat-example', parts: ['脚', '尻'], points: '膝とつま先の向きをそろえる\n太ももが床と平行になるまで下げる\n背中を丸めない' } });
  api({ op: 'saveExercise', token: LD, exercise: { name: 'デッドリフト', aliases: 'デッド', video: 'https://www.youtube.com/watch?v=dead-example', parts: ['背中', '尻', '脚'], gear: ['バーベル'], points: 'バーをすねの近くに置く\n背中をまっすぐに保つ' } });
  api({ op: 'saveExercise', token: LD, exercise: { name: 'ベンチプレス', aliases: 'ベンチ', video: 'https://www.youtube.com/watch?v=bench-example', parts: ['胸', '腕'], gear: ['バーベル', 'ベンチ'] } });
  api({ op: 'saveTemplate', token: LD, template: { title: '首・体幹（型）', group: 'ALL', content: 'プランク\n首（前後左右）', detail: '', note: '', video: '', repeat: [] } });
  const bodyRows = [];
  players.slice(0, 12).forEach((p, i) => {
    [-42, -28, -14, 0].forEach((k, j) => {
      bodyRows.push({ memberId: p.id, date: L.addDays(today, k - (i % 3)), weight: (68 + i * 2.3 + j * 0.6).toFixed(1), fat: (14 + (i % 5) - j * 0.3).toFixed(1), muscle: i % 2 ? (52 + i + j * 0.4).toFixed(1) : '' });
    });
  });
  api({ op: 'saveBody', token: M, rows: bodyRows.filter((r) => r.date <= today) });
  const st2 = api({ op: 'state', token: A });
  const ev = L.feedEvents(st2, L.buildIndex(st2), today, 3, st2.life, 10);
  const kinds = ['clap', 'fire', 'muscle', 'party', 'hundred'];
  ev.slice(0, 8).forEach((e, i) => {
    for (let k = 0; k < (i % 4) + 1; k++) api({ op: 'stamp', target: e.id, event: e.key, kind: kinds[(i + k) % 5], device: ('abcdef0123456789' + i + k + 'aaaa').slice(0, 20).replace(/[^0-9a-f]/g, 'a'), from: players[(i + k + 3) % players.length].id });
  });
  api({ op: 'pinRequest', memberId: id['マネ さくら'] });
  console.log('テストデータを用意しました（今日 = ' + today + '）');
}
seed();
// SETLOG=1 のときは、テスト環境（全員ログイン・動画）として動かす
if (process.env.SETLOG) { gas.run('withReq', (f) => f.setupTestEnv()); console.log('setlog（テスト環境）で動かします'); }

const TYPES = { '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.jpg': 'image/jpeg', '.json': 'application/json; charset=utf-8' };
let OPDELAY = {}, OPFAIL = {}, FAKEVER = '', OPHTML = null, OPSTALL = null; const OPLOG = [];
// 同時に受けている /exec の数（F-007：1台から同時に送る本数を確かめる）。/__inflight で最大値を返して数え直す
const INF = { n: 0, max: 0, ops: [] };
// 本物の Apps Script がエラーのときに返す HTML の画面（同時に動ける数の上限・時間切れなど。JSON ではない）（F-003）
const GAS_HTML = '<!DOCTYPE html><html><head><title>Error</title></head><body><div>Exception: Service invoked too many times for one user per minute.</div></body></html>';
http.createServer((req, res) => {
  if (req.url.split('?')[0] === '/__ops') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(OPLOG.splice(0))); return; }
  const url = req.url.split('?')[0];
  if (url === '/__role') { // テスト用：会計アプリで名簿の役割を変えたことにする（例 /__role?name=森 健太&role=副主将）
    const q = new URL(req.url, 'http://x').searchParams;
    gas.accountingEdit((sh) => { const k = sh.data.findIndex((x) => x[0] === q.get('name')); if (k > 0) sh.data[k][sh.data[0].indexOf('役割')] = q.get('role'); });
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true })); return;
  }
  if (url === '/__rosterfail') { // テスト用：名簿の書き込みを N 回目だけ失敗させる（例 /__rosterfail?at=3。進級が途中で止まったとき）
    const at = +new URL(req.url, 'http://x').searchParams.get('at') || 1, lib = gas.KurfcRoster, orig = lib.__orig || lib.update;
    let c = 0; lib.__orig = orig;
    lib.update = function () { c++; if (c === at) { lib.update = orig; throw new Error('名簿をほかの人が保存中です。少し待ってからもう一度試してください。'); } return orig.apply(this, arguments); };
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, at: at })); return;
  }
  if (url === '/__fail') { // テスト用：操作を次の N 回だけ失敗させる（例 /__fail?clips=1。動画の一覧が読めないとき）
    OPFAIL = {}; new URL(req.url, 'http://x').searchParams.forEach((v, k) => { OPFAIL[k] = +v; });
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, fail: OPFAIL })); return;
  }
  if (url === '/__oneclip') { // テスト用：動画は1日1本（2.31.0）を止める・戻す（例 /__oneclip?on=0）。同じ人が何本も送る仕組みのテストのため
    const on = new URL(req.url, 'http://x').searchParams.get('on') !== '0';
    gas.oneClipPerDay(on);
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, on: on })); return;
  }
  if (url === '/__shift') { // テスト用：模擬サーバーの時計を N 日動かす（例 /__shift?days=-9。7日より前の動画を作るテスト用：F-002）
    const n = +new URL(req.url, 'http://x').searchParams.get('days') || 0;
    gas.shiftDays(n); if (gas.forget) gas.forget();
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, today: gas.run('today_') })); return;
  }
  if (url === '/__now') { // テスト用：模擬サーバーの今の時刻と今日（画面のテストがブラウザの時計をこれにそろえる。F-020）
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ now: Date.now() + gas.clock.offset, today: gas.run('today_'), fixed: !!process.env.TODAY }));
    return;
  }
  if (url === '/__ver') { // テスト用：サーバーの版をちがう版に見せる（例 /__ver?v=9.0.0。空で元に戻す）
    FAKEVER = new URL(req.url, 'http://x').searchParams.get('v') || '';
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, ver: FAKEVER })); return;
  }
  if (url === '/__inflight') {
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ max: INF.max, now: INF.n, at: INF.ops })); INF.max = INF.n; INF.ops = []; return;
  }
  if (url === '/__html') { // テスト用：次の n 回の返事を、本物の Apps Script のエラー画面（HTML）にする（F-003）
    // 例 /__html?n=1&op=state&status=200（op を省くとどの操作も。status は 200・429・500 など。done=1 なら、処理はしてから返事だけ HTML）
    const q = new URL(req.url, 'http://x').searchParams;
    OPHTML = +q.get('n') > 0 ? { n: +q.get('n'), op: q.get('op') || '', status: +q.get('status') || 200, done: q.get('done') === '1' } : null;
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, html: OPHTML })); return;
  }
  if (url === '/__delay') { // テスト用：操作ごとに返事を遅らせる（例 /__delay?clipStart=3000&clipDraft=1500。all=2000 で、ほかの操作もすべて）
    OPDELAY = {}; new URL(req.url, 'http://x').searchParams.forEach((v, k) => { OPDELAY[k] = +v; });
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, delay: OPDELAY })); return;
  }
  if (url === '/__ai-last') { // テスト用：AI（Gemini のまね）に最後に送った質問の文（2.32.0-t4：何を一緒に送ったかを見る）
    // 2.32.0-t9：添付（fileData）は文の前に入るので、文は最後の text。files：付けたファイルの形式・gen：考える深さなど
    const x = gas.ai.sent[gas.ai.sent.length - 1], c = x ? x.body.contents : [], lp = c.length ? c[c.length - 1].parts : [];
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ model: x ? x.model : '', text: (lp.filter((p) => typeof p.text === 'string').pop() || { text: '' }).text, files: lp.filter((p) => p.fileData).map((p) => p.fileData.mimeType),
      gen: x ? x.body.generationConfig : null, turns: c.length, histFiles: c.slice(0, -1).reduce((n, t) => n + t.parts.filter((p) => p.fileData).length, 0) })); return;
  }
  if (url === '/__ai-reply') { // テスト用：次の1回だけ、AI（まね）の答えをこの JSON にする（2.32.0-t10：聞き返し・記録の下書き・グラフをサーバーを通して試す）
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      let o = null; try { o = JSON.parse(b || 'null'); } catch (e) { o = null; }
      if (o) { const prev = gas.ai.respond; gas.ai.respond = (model) => { gas.ai.respond = prev; return { code: 200, json: { modelVersion: model, candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }] } }; }; }
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: !!o }));
    });
    return;
  }
  if (url.startsWith('/__stall')) { // テスト用：次の n 本の op に返事をしない（Google 側で通信が止まる「失敗・0秒」のまね。2.31.5）。done=1 なら処理はしてから黙る
    const q = new URL(req.url, 'http://x').searchParams;
    OPSTALL = +q.get('n') > 0 ? { n: +q.get('n'), op: q.get('op') || '', done: q.get('done') === '1' } : null;
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true, stall: OPSTALL })); return;
  }
  if (url === '/exec') {
    if (req.method !== 'POST') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ ok: true })); return; }
    let body = '';
    INF.n++;
    res.on('close', () => { INF.n--; });
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let op = ''; try { op = JSON.parse(body).op || ''; } catch (e) { /* noop */ }
      if (OPSTALL && OPSTALL.n > 0 && (!OPSTALL.op || OPSTALL.op === op)) { // 返事をしない（画面が待ちきれずに打ち切るまで、つないだまま）
        OPSTALL.n--; OPLOG.push(op + '~@' + (Date.now() % 100000));
        if (OPSTALL.done) { try { gas.run('doPost', { postData: { contents: body } }); } catch (e) { /* noop */ } }
        return;
      }
      if (INF.n > INF.max) { INF.max = INF.n; INF.ops = [op]; } else if (INF.n === INF.max) INF.ops.push(op);
      const d = OPDELAY[op] != null ? OPDELAY[op] : OPDELAY.all != null ? OPDELAY.all : +(process.env.DELAY || 120);
      // 本物のエラー画面（HTML）で返す（F-003）。done でなければ処理はしない（同時に動ける数の上限などで、doPost まで来なかったとき）
      const html = OPHTML && OPHTML.n > 0 && (!OPHTML.op || OPHTML.op === op) ? OPHTML : null;
      if (html) html.n--;
      // マイナスの遅れ＝処理そのものを遅らせる（サーバーで後から着いたのと同じ）
      setTimeout(() => {
        let out;
        if (html && !html.done) { OPLOG.push(op + '#@' + (Date.now() % 100000)); setTimeout(() => { res.writeHead(html.status, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(GAS_HTML); }, d > 0 ? d : 0); return; }
        if (OPFAIL[op] > 0) { OPFAIL[op]--; out = JSON.stringify({ ok: false, error: 'server_error', message: 'サーバーでエラーが起きました。少し待ってもう一度試してください。' }); OPLOG.push(op + '!@' + (Date.now() % 100000)); setTimeout(() => { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(out); }, d > 0 ? d : 0); return; }
        try { out = gas.run('doPost', { postData: { contents: body } }).text; } catch (e) { out = JSON.stringify({ ok: false, error: 'server_error', message: String(e) }); }
        if (FAKEVER && op === 'state') { try { const o = JSON.parse(out); if (o.version) { o.version = FAKEVER; out = JSON.stringify(o); } } catch (e) { /* noop */ } }
        OPLOG.push(op + (html ? '#' : '') + '@' + (Date.now() % 100000));
        if (html) { setTimeout(() => { res.writeHead(html.status, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(GAS_HTML); }, d > 0 ? d : 0); return; }
        setTimeout(() => { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); res.end(out); }, d > 0 ? d : 0);
      }, d < 0 ? -d : 0);
    });
    return;
  }
  // PRODSTORE=1：全員ログイン版を、本番と同じ見た目（「テスト環境」の印なし）で動かす（使い方動画を撮るとき）
  if (url === '/config.js') { res.writeHead(200, { 'Content-Type': TYPES['.js'] }); res.end("self.KINTORE_API = '/exec';" + (process.env.SETLOG && !process.env.PRODSTORE ? "self.KINTORE_STORE = 'kintoreTest';" : '')); return; }
  // フォントは開発用に手元から（FONTS_DIR に @fontsource のフォルダがあるとき）
  if (url.startsWith('/fonts/') && process.env.FONTS_DIR) {
    const f = path.join(process.env.FONTS_DIR, path.basename(url));
    return fs.readFile(f, (err, buf) => { if (err) { res.writeHead(404); res.end(); return; } res.writeHead(200, { 'Content-Type': 'font/woff2' }); res.end(buf); });
  }
  const name = url === '/' ? 'index.html' : url.replace(/^\/+/, '');
  if (['index.html', 'style.css', 'app.js', 'logic.js', 'crest.webp', 'muscle-base.webp', 'muscle-map.png', 'sw.js', 'manifest.webmanifest'].indexOf(name) < 0 && !/^icons\/[a-z0-9-]+\.png$/.test(name) && !/^media\/[a-z0-9-]+\.(mp4|jpg|json)$/.test(name)) { res.writeHead(404); res.end('not found'); return; }
  fs.readFile(path.join(__dirname, '..', name), (err, buf) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(name)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
}).listen(PORT, () => console.log('http://localhost:' + PORT));
