// 自動テスト：node dev/test.js
// サーバー（gas/Code.gs）・共通名簿ライブラリ（shared/KurfcRoster.gs）・集計（logic.js）を模擬環境で確かめる
const { create, seedMaster } = require('./mock-gas');
const L = require('../logic.js');

let pass = 0, fail = 0;
const failed = [];
function section(t) { console.log('\n■ ' + t); }
function ok(cond, label) {
  if (cond) { pass++; console.log('  ✓ ' + label); } else { fail++; failed.push(label); console.log('  ✗ ' + label); }
}
function eq(a, b, label) { const same = JSON.stringify(a) === JSON.stringify(b); ok(same, label + (same ? '' : '  → 実際: ' + JSON.stringify(a) + ' / 期待: ' + JSON.stringify(b))); }
function throws(fn, re, label) { try { fn(); ok(false, label + '（エラーにならなかった）'); } catch (e) { ok(re.test(e.message), label + (re.test(e.message) ? '' : '  → ' + e.message)); } }

const gas = create();

// シートの列を変えたのに、シートの形の版（SCHEMA_VERSION）を上げ忘れていないか（2.31.6-t1 で上げ忘れて、テスト環境が「列がありません」で止まった）。
// 版を上げないと、すでにあるシートに新しい列が足されない（ensureSchema_ は版が新しいときだけ列を足す）
{
  const fs = require('fs'), crypto = require('crypto'), path = require('path');
  const code = fs.readFileSync(path.join(__dirname, '..', 'gas', 'Code.gs'), 'utf8');
  const blk = code.slice(code.indexOf('const DEF = {'), code.indexOf('const ENC = {'));
  const cols = [...blk.matchAll(/\['([A-Za-z0-9_]+)', '([^']*)'\]/g)].map((m) => [m[1], m[2]]);
  const h = crypto.createHash('sha256').update(JSON.stringify(cols)).digest('hex').slice(0, 16);
  const v = (code.match(/const SCHEMA_VERSION = '(\d+)'/) || [])[1];
  const lock = JSON.parse(fs.readFileSync(path.join(__dirname, 'schema-lock.json'), 'utf8'));
  section('シートの形の版（SCHEMA_VERSION）');
  ok(lock.cols === h ? lock.version === v : Number(v) > Number(lock.version), 'シートの列を変えたら SCHEMA_VERSION を上げている（今：版 ' + v + '・列 ' + h + '／記録：版 ' + lock.version + '・列 ' + lock.cols + '）');
  ok(lock.cols === h && lock.version === v, 'dev/schema-lock.json が今の列と版に合っている（合っていなければ {"version":"' + v + '","cols":"' + h + '"} に書きかえる）');
}
gas.setToday('2026-11-13'); // 金曜日
// シートのキャッシュの確かめ：state を読むたびに、キャッシュを使わずにもう一度読んで、同じになるかを見る
const api0 = gas.api;
let tcChecks = 0;
const tcBad = [];
// now（サーバーの今の時刻：D-013）は読むたびに変わるので、いちばん外側の now だけ比べない
const tcStrip = (s) => JSON.stringify(s, function (k, v) { return k === '_t' || (k === 'now' && this === s) ? undefined : v; });
const NO_AFTER_T = { ping: 1, state: 1, login: 1, logout: 1, register: 1, viewLogin: 1, changePin: 1, clipStart: 1, clipDraft: 1, clipDraftDrop: 1, clipUpload: 1, clipVideo: 1, clips: 1, icons: 1, logs: 1, sessions: 1, trash: 1, feedbackList: 1, memberHistory: 1, menuArchive: 1, pushInbox: 1, pushMove: 1, clientError: 1 };
let afChecks = 0;
const afBad = [];
const api = (req) => {
  // 書く操作には「書いたあとの最新の情報」も頼み、別に読み直したものと同じかを確かめる（返事からは外して、ほかのテストに影響させない）
  if (req && req.token && !NO_AFTER_T[req.op] && !req.after && !process.env.NOTC) {
    const r = api0(Object.assign({}, req, { after: {} }));
    if (r && r.ok !== false && r._state) {
      const s = r._state; delete r._state;
      const all = gas.cache._all;
      Object.keys(all).forEach((k) => { if (k.indexOf('t:') === 0 || k.indexOf('st:') === 0) delete all[k]; });
      const s2 = api0({ op: 'state', token: req.token, device: req.device });
      afChecks++;
      if (tcStrip(s) !== tcStrip(s2)) {
        const a = JSON.parse(tcStrip(s)), b = JSON.parse(tcStrip(s2));
        afBad.push(req.op + ':' + Object.keys(Object.assign({}, a, b)).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).join(','));
      }
    } else if (r && r.ok !== false && !r._state) afBad.push(req.op + ':なし');
    return r;
  }
  const r = api0(req);
  if (req && req.op === 'state' && r && r.ok && !process.env.NOTC) {
    const all = gas.cache._all;
    Object.keys(all).forEach((k) => { if (k.indexOf('t:') === 0 || k.indexOf('st:') === 0) delete all[k]; });
    const r2 = api0(req);
    tcChecks++;
    if (tcStrip(r) !== tcStrip(r2)) {
      const a = JSON.parse(tcStrip(r)), b = JSON.parse(tcStrip(r2));
      tcBad.push(Object.keys(Object.assign({}, a, b)).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).join(','));
    }
  }
  return r;
};
const R = gas.KurfcRoster;
const col = (name) => gas.masterSheet().data[0].indexOf(name);
const masterRow = (name) => gas.masterSheet().data.find((r) => r[0] === name);

// 会計アプリの名簿（本番と同じ形：名前・学年・役割・在籍・表示順）
seedMaster(gas, [
  { name: '前田 剛', grade: '4年' }, { name: '石川 大地', grade: '4年' }, { name: '森 健太', grade: '3年' },
  { name: '橋本 侑青', grade: '4年', role: '財務' }, { name: '小川 陽向', grade: '3年' }, { name: '長谷川 湊', grade: '2年' },
  { name: '村上 樹', grade: '2年' }, { name: '近藤 蒼', grade: '1年' }, { name: 'マネ 花子', grade: '2年', role: 'マネージャー' },
  { name: 'マネ さくら', grade: '1年', role: 'マネージャー' }, { name: '卒業 先輩', grade: '4年', active: false }
]);

// v1 の筋トレ専用「部員」シート（本番で管理者だけ登録済みだった状態）
const oldPin = 'old-admin-pin';
(function () {
  const sh = gas.ss.insertSheet('部員');
  const salt = 'abcdef0123456789abcdef0123456789';
  sh.data = [['ID', '名前', 'グループ', '取り組み方', '権限', '選手', '在籍', '開始日', '退部日', '並び順', '暗証番号ハッシュ', 'ソルト', '要変更', '失敗回数', 'ロック解除', '作成日時', '更新日時'],
    ['m001', '橋本侑青', 'FW', '自主トレ', '管理者', 'はい', 'はい', '', '', '0', gas.run('pinHash_', salt, oldPin), salt, 'いいえ', '0', '', '2026-11-13 17:02:54', '']];
  const h = gas.ss.insertSheet('設定変更履歴');
  h.data = [['部員ID', '適用開始日', 'グループ', '取り組み方', '変更者ID', '変更日時'], ['m001', '2000-01-01', 'FW', '自主トレ', '', '2026-11-13 17:02:54']];
})();

// ---------------- 共通名簿と移行 ----------------
section('日付の切り替えは朝4時（2.31.0）');
{
  const ms = (s) => new Date(s + '+09:00').getTime();
  ok(L.todayJST(ms('2026-12-03T01:02:53')) === '2026-12-02', '夜中1時の「今日」は前の日');
  ok(L.todayJST(ms('2026-12-03T03:59:59')) === '2026-12-02' && L.todayJST(ms('2026-12-03T04:00:00')) === '2026-12-03', '4時ちょうどで切り替わる');
  ok(L.todayJST(ms('2026-12-03T23:59:00')) === '2026-12-03', '夜11時はその日');
  ok(L.dayOfAt('2026-12-03 01:02:53') === '2026-12-02' && L.dayOfAt('2026-12-03 18:00:41') === '2026-12-03', '撮った時刻から、どの日の分か（夜中1時は前の日、18時はその日）');
  ok(L.dayOfAt('2026-12-03 04:19:55') === '2026-12-03' && L.dayOfAt('2026-12-01 00:00:00') === '2026-11-30', '4時台はその日・月をまたぐ夜中は前の月の最後の日');
  ok(L.dayOfAt('2026-12-07 02:00:00') === '2026-12-06' && L.weekStart(L.dayOfAt('2026-12-07 02:00:00')) === '2026-11-30', '月曜の夜中2時は日曜の分（前の週に数える）');
}

section('共通名簿ライブラリ');
const list0 = R.list();
ok(list0.length === 11 && list0.every((m) => /^M\d{4}$/.test(m.id)), '会計アプリの名簿の全員にIDが付く（在籍なしの人も）');
ok(col('部員ID') >= 5 && col('ポジション') >= 5 && col('サブポジション') >= 5 && col('グループ') >= 5, '名簿のシートに 部員ID・グループ・ポジション・サブポジション の列が右端に足される');
eq(gas.masterSheet().data[0].slice(0, 5), ['名前', '学年', '役割', '在籍', '表示順'], '会計アプリの列（名前・学年・役割・在籍・表示順）はそのまま');
ok(list0.find((m) => m.name === 'マネ 花子').player === false && list0.find((m) => m.name === '前田 剛').player === true, '役割がマネージャーの人は選手ではない');
ok(list0.find((m) => m.name === '橋本 侑青').finance === true, '財務の人がわかる');
const v0 = R.version();
ok(R.list().length === 11 && R.version() === v0, '2回目はIDを付け直さない（版も変わらない）');
eq(R.positions().map((p) => p.code), ['PR', 'HO', 'LO', 'FL', 'No.8', 'SH', 'SO', 'CTB', 'WTB', 'FB'], 'ポジションは10区分');

section('v1 からの移行（初回のリクエストで自動）');
let st = api({ op: 'state' });
ok(st.ok, '状態を読める');
ok(!gas.sheet('部員') && gas.sheet('旧_部員（v1）'), '旧「部員」シートは「旧_部員（v1）」に名前を変えて残す');
const hashi = st.members.find((m) => m.name === '橋本 侑青');
ok(hashi && /^M\d{4}$/.test(hashi.id) && hashi.perm === 'admin', '名前の空白の違い（橋本侑青／橋本 侑青）があっても同じ人として移る（管理者のまま）');
eq(st.staff.map((s) => s.name), ['橋本 侑青'], 'ログインできる人の一覧に出る');
let r = api({ op: 'login', memberId: hashi.id, pin: oldPin });
ok(r.ok && r.me.perm === 'admin' && r.me.mustChange === false, '移行前の暗証番号でそのままログインできる');
const A = r.token;
ok(gas.sheet('設定変更履歴').data.slice(1).every((row) => row[0] !== 'm001'), '履歴の部員IDも新しいIDに付け替わる');
eq(st.members.length, 11, '名簿の全員が部員として見える');
ok(!st.members.find((m) => m.name === '卒業 先輩').active, '在籍なしの人は在籍なしとして見える');
eq(st.positions.length, 10, 'ポジションの一覧を返す');

const id = {};
st.members.forEach((m) => { id[m.name] = m.id; });

// ---------------- 部員の設定 ----------------
section('ポジションと取り組み方');
r = api({ op: 'bulkMembers', token: A, rows: [
  { id: id['前田 剛'], position: 'PR', subs: [], mode: 'leader' },
  { id: id['石川 大地'], position: 'LO', subs: ['FL'], mode: 'leader' },
  { id: id['森 健太'], position: 'FL', subs: ['No.8'], mode: 'self' },
  { id: id['橋本 侑青'], position: 'No.8', subs: ['FL'], mode: 'leader' },
  { id: id['小川 陽向'], position: 'SH', subs: [], mode: 'leader' },
  { id: id['長谷川 湊'], position: 'CTB', subs: ['WTB', 'FB'], mode: 'leader' },
  { id: id['村上 樹'], position: 'WTB', subs: [], mode: 'self' },
  { id: id['近藤 蒼'], position: 'FB', subs: ['SO'], mode: 'leader' }
] });
ok(r.ok && r.changed === 8, '管理者がまとめてポジション（メイン＋サブ）と取り組み方を設定できる');
eq(masterRow('石川 大地').slice(col('グループ'), col('グループ') + 1).concat([masterRow('石川 大地')[col('ポジション')], masterRow('石川 大地')[col('サブポジション')]]), ['FW', 'LO', 'FL'], '会計アプリの名簿のシートに グループ・ポジション・サブ が書かれる');
ok(R.version() !== v0, '名簿の版が変わる（会計アプリが古い名簿を出さないように）');
st = api({ op: 'state' });
const M = (name) => st.members.find((m) => m.name === name);
eq([M('長谷川 湊').group, M('長谷川 湊').position, M('長谷川 湊').subs], ['BK', 'CTB', ['WTB', 'FB']], 'グループはメインのポジションから決まる');
r = api({ op: 'saveMember', token: A, member: { id: id['近藤 蒼'], position: 'FB', subs: ['FB', 'SO', 'xx'] } });
ok(r.error === 'bad_position', 'ない名前のポジションは拒否');
r = api({ op: 'saveMember', token: A, member: { id: id['近藤 蒼'], position: 'FB', subs: ['FB', 'SO'] } });
eq(r.member.subs, ['SO'], 'メインと同じサブは入れない');

section('名簿の決まり（会計アプリを壊さない）');
throws(() => R.update(id['前田 剛'], { name: '前田 剛志' }), /会計アプリ/, '名前の変更はライブラリから拒否（会計アプリで行う）');
r = api({ op: 'saveMember', token: A, member: { id: id['前田 剛'], clubRole: '財務' } });
ok(!r.ok && /財務/.test(r.message), '「財務」を付けるのは会計アプリで（筋トレからは拒否）');
r = api({ op: 'saveMember', token: A, member: { id: id['橋本 侑青'], clubRole: '部員' } });
ok(!r.ok && /財務/.test(r.message), '「財務」を外すのも会計アプリで');
r = api({ op: 'setMemberActive', token: A, id: id['橋本 侑青'], active: false });
ok(!r.ok, '自分（財務）の在籍は外せない');
r = api({ op: 'saveMember', token: A, member: { id: id['村上 樹'], grade: '3年' } });
ok(r.ok && masterRow('村上 樹')[1] === '3年', '学年の変更は会計アプリの名簿に書かれる');
r = api({ op: 'saveMember', token: A, member: { name: '新人 一年', grade: '1年', position: 'HO', mode: 'leader' } });
ok(r.ok && r.member.position === 'HO' && masterRow('新人 一年') && masterRow('新人 一年')[3] === true, '筋トレで追加した部員は会計アプリの名簿にも入る（在籍はチェックボックス）');
ok(/^M\d{4}$/.test(masterRow('新人 一年')[col('部員ID')]), '追加した人にもIDが付く');
id['新人 一年'] = r.member.id;
r = api({ op: 'saveMember', token: A, member: { name: '新人一年', grade: '1年' } });
ok(r.error === 'duplicate', '空白の違いだけの同じ名前は追加できない');
r = api({ op: 'saveMember', token: A, member: { name: '卒業先輩' } });
ok(r.error === 'duplicate' && /在籍なし/.test(r.message), '在籍なしの人と同じ名前は「戻す」を案内');
r = api({ op: 'saveMember', token: A, member: { name: '=HYPERLINK("x")' } });
ok(!r.ok, '数式に見える名前は名簿に入れない');

section('会計アプリで名簿を変えたとき（進級・追加・改名・卒業）');
gas.accountingEdit((sh) => {
  sh.data.forEach((row, i) => { if (i > 0 && row[1] === '1年') row[1] = '2年'; }); // 進級（1年→2年）
  sh.data.push(['入部 太郎', '1年', '部員', true, 999]);                           // 新入部員（IDの列は空）
  const k = sh.data.findIndex((row) => row[0] === '小川 陽向'); sh.data[k][0] = '小川 陽向太';  // 改名（IDの列はそのまま）
  const g = sh.data.findIndex((row) => row[0] === '森 健太'); sh.data[g][3] = false;          // 卒業（在籍を外す）
});
st = api({ op: 'state' });
ok(M('近藤 蒼').grade === '2年', '進級（学年の変更）がすぐ筋トレに出る');
ok(M('入部 太郎') && /^M\d{4}$/.test(M('入部 太郎').id) && /^M\d{4}$/.test(masterRow('入部 太郎')[col('部員ID')]), '会計アプリで足した人にIDが付き、筋トレに出る');
ok(M('小川 陽向太') && M('小川 陽向太').id === id['小川 陽向'] && M('小川 陽向太').position === 'SH', '会計アプリで改名しても同じ人（ID・ポジションはそのまま）');
ok(M('森 健太').active === false && M('森 健太').left === '2026-11-13', '会計アプリで在籍を外すと、筋トレではその日から退部扱い');
ok(M('入部 太郎').start === '2026-11-13' && !M('近藤 蒼').start, '会計アプリで足した人は、その日が記録の開始日になる（入部前の週を数えない。前からいる人は空のまま）');
id['入部 太郎'] = M('入部 太郎').id;

// ---------------- メニュー ----------------
section('FWリーダーのメニュー（ポジション指定）');
const ROLE = (name, role) => gas.accountingEdit((sh) => { const k = sh.data.findIndex((x) => x[0] === name); sh.data[k][sh.data[0].indexOf('役割')] = role; }); // 権限は名簿の役割で決まる
ROLE('前田 剛', '副主将');
function staffLogin(memberId, newPin) {
  const t = api({ op: 'resetPin', token: A, id: memberId });
  const l = api({ op: 'login', memberId, pin: t.tempPin });
  api({ op: 'changePin', token: l.token, oldPin: t.tempPin, newPin });
  return l.token;
}
const LD = staffLogin(id['前田 剛'], 'leader-pin-1');
// マネ 花子・マネ さくらは名簿の役割がマネージャーなので、そのままマネージャー
const M1 = staffLogin(id['マネ 花子'], 'manager-1-pin');
const M2 = staffLogin(id['マネ さくら'], 'manager-2-pin');
ok(api({ op: 'state', token: M1 }).me.perm === 'manager' && api({ op: 'state', token: LD }).me.perm === 'leader', 'マネージャー・FWリーダーがログインできる');
const menu = (o) => Object.assign({ title: 'メニュー', content: 'スクワット', detail: '', note: '' }, o);
gas.setToday('2026-11-09'); // メニューは今日以降にしか作れない（A-011）ので、作った日を 11/9（月）にする
r = api({ op: 'saveMenu', token: LD, menu: menu({ date: '2026-11-10', group: 'FW', title: 'FW火曜' }) });
eq(r.menu.targets.slice().sort(), [id['前田 剛'], id['石川 大地'], id['橋本 侑青']].sort(), 'FW向けメニューの対象はFWのメニュー参加者（自主トレの森は入らない）。最初の設定は過去の日付にも使う。11/13 に追加した新人 一年は、入る前の 11/10 の対象にならない（D-001）');
const wTue = r.menu;
r = api({ op: 'saveMenu', token: LD, menu: menu({ date: '2026-11-12', positions: ['FL'], title: 'FL強化' }) });
eq(r.menu.targets.slice().sort(), [id['石川 大地'], id['橋本 侑青']].sort(), 'ポジション指定（FL）はサブにFLがある人も対象（自主トレの人は入らない）');
eq(r.menu.group, 'FW', 'FWのポジションだけを選ぶと対象グループはFW');
r = api({ op: 'saveMenu', token: LD, menu: menu({ date: '2026-11-13', positions: ['SH', 'SO', 'FB'], title: 'BK今日' }) });
eq(r.menu.targets.slice().sort(), [id['小川 陽向'], id['長谷川 湊'], id['近藤 蒼']].sort(), 'BKのポジション指定（SH・SO・FB）。サブにFBがある長谷川も対象');
r = api({ op: 'saveMenu', token: LD, menu: menu({ date: '2026-11-13', positions: ['PR', 'WTB'], title: '混合' }) });
eq(r.menu.group, 'ALL', 'FWとBKのポジションを混ぜると対象グループは全体');
const wMix = r.menu;
r = api({ op: 'saveMenu', token: LD, menu: menu({ date: '2026-11-16', group: 'ALL', title: '来週全体' }) });
gas.setToday('2026-11-13');
const wNext = r.menu;
ok(!wNext.targets.includes(id['森 健太']), '退部した人は来週のメニューの対象に入らない');
ok(api({ op: 'saveMenu', token: M1, menu: menu({ date: '2026-11-14', group: 'FW' }) }).error === 'forbidden', 'マネージャーはメニューを作れない');
ok(api({ op: 'saveMenu', menu: menu({ date: '2026-11-14', group: 'FW' }) }).error === 'auth', '一般部員はメニューを作れない');
ok(api({ op: 'saveMenu', token: LD, menu: menu({ date: '2026-11-14', positions: ['PRR'] }) }).error === 'bad_position', '正しくないポジションは拒否');

// ---------------- 実施記録 ----------------
section('実施記録（「実施した」を押すだけ）');
r = api({ op: 'saveRecords', token: M1, date: '2026-11-10', items: [{ memberId: id['前田 剛'], done: true }, { memberId: id['橋本 侑青'], done: true }] });
ok(r.ok && r.saved === 2, '「実施した」の人だけを送って保存できる');
r = api({ op: 'saveRecords', token: M1, date: '2026-11-11', items: [{ memberId: id['村上 樹'], done: true }] });
ok(r.ok && r.saved === 1, 'メニューが無い日でも自主トレの実施を記録できる');
r = api({ op: 'saveRecords', token: M1, date: '2026-11-13', items: [{ memberId: id['小川 陽向'], done: true }, { memberId: id['前田 剛'], done: true }] });
ok(r.ok && r.saved === 2, '今日の分を記録できる');
r = api({ op: 'saveRecords', token: M1, date: '2026-11-13', items: [{ memberId: id['前田 剛'], done: false }] });
ok(r.ok && r.removed === 1, '押し直すと「記録なし」に戻せる（行が消える）');
r = api({ op: 'saveRecords', token: M1, date: '2026-11-13', items: [{ memberId: id['前田 剛'], done: true }] });
r = api({ op: 'saveRecords', token: M2, date: '2026-11-13', items: [{ memberId: id['前田 剛'], done: false }] });
ok(r.rejected[0] && r.rejected[0].reason === 'not_owner', 'ほかのマネージャーが入れた記録は取り消せない');
r = api({ op: 'saveRecords', token: A, date: '2026-11-13', items: [{ memberId: id['前田 剛'], done: false }, { memberId: id['前田 剛'], done: true }] });
ok(r.ok && r.removed === 1, '管理者はだれの記録でも取り消せる（同じ人が2回あれば最初だけ）');
api({ op: 'saveRecords', token: M1, date: '2026-11-13', items: [{ memberId: id['前田 剛'], done: true }] });
const recKeys = gas.sheet('実施記録').data.slice(1).map((x) => x[0] + '|' + x[1]);
ok(new Set(recKeys).size === recKeys.length, '同じ部員・同じ日付の記録は1件だけ');
ok(api({ op: 'saveRecords', token: M1, date: '2026-11-14', items: [{ memberId: id['前田 剛'], done: true }] }).error === 'future_date', '未来の日付は記録できない');
ok(api({ op: 'saveRecords', token: M1, date: '2026-11-13', items: [{ memberId: id['マネ 花子'], done: true }] }).rejected[0].reason === 'not_in_roster', '選手ではない人（マネージャー）は記録の対象にならない');
ok(api({ op: 'saveRecords', token: M1, date: '2026-11-13', items: [{ memberId: id['森 健太'], done: true }] }).rejected[0].reason === 'not_in_roster', '退部した日からは記録できない');
ok(api({ op: 'saveRecords', token: LD, date: '2026-11-13', items: [{ memberId: id['前田 剛'], done: true }] }).error === 'forbidden', 'FWリーダーは実施記録を変えられない');
ok(api({ op: 'saveRecords', date: '2026-11-13', items: [{ memberId: id['前田 剛'], done: true }] }).error === 'auth', '一般部員（ログインなし）は実施記録を変えられない');
ok(api({ op: 'saveRecords', token: M1, date: '2026-11-13', items: [{ memberId: id['前田 剛'], done: 'maybe' }] }).rejected[0].reason === 'invalid', '実施した／していない 以外は拒否');

section('記録が無い対象日は、翌日から「実施していない」');
st = api({ op: 'state' });
let idx = L.buildIndex(st);
eq(L.cellState(idx, M('前田 剛'), '2026-11-10', st.today), 'done', '実施した → ○');
eq(L.cellState(idx, M('石川 大地'), '2026-11-10', st.today), 'not', '過ぎた対象日で記録なし → ×（実施していない）');
eq(L.cellState(idx, M('小川 陽向太'), '2026-11-13', st.today), 'done', '今日実施した → ○');
eq(L.cellState(idx, M('近藤 蒼'), '2026-11-13', st.today), 'today', '今日の対象で記録なし → まだ×にしない（記録待ち）');
eq(L.cellState(idx, M('村上 樹'), '2026-11-10', st.today), 'none', '自主トレの人はメニューの無い日に×が付かない');
eq(L.cellState(idx, M('前田 剛'), '2026-11-11', st.today), 'none', 'メニューの無い日は×にしない');
eq(L.cellState(idx, M('前田 剛'), '2026-11-16', st.today), 'planned', 'これからの対象日 → 予定');
let wk = L.weekRange(st.today);
let ps = L.periodStats(st, idx, wk.from, wk.to, st.today);
const row = (name) => ps.rows.find((x) => x.name === name);
eq([row('石川 大地').done, row('石川 大地').targetDays, row('石川 大地').rate], [0, 2, 0], '石川：対象2日（火・木）とも記録なし → 実施率0%');
eq([row('橋本 侑青').done, row('橋本 侑青').targetDays, row('橋本 侑青').rate], [1, 2, 0.5], '橋本：火は実施・木は記録なし → 50%');
eq([row('近藤 蒼').targetDays, row('近藤 蒼').todayOpen, row('近藤 蒼').rate], [0, 1, null], '近藤：今日の対象はまだ数えない（実施率は－）');
eq([row('小川 陽向太').targetDays, row('小川 陽向太').rate], [1, 1], '小川：今日実施した対象日は数える（100%）');
eq([row('村上 樹').done, row('村上 樹').rate], [1, null], '自主トレの村上：実施1回・実施率は出さない');
gas.shiftDays(1); // 11/14
st = api({ op: 'state' }); idx = L.buildIndex(st);
eq(L.cellState(idx, M('近藤 蒼'), '2026-11-13', st.today), 'not', '翌日になると、記録の無い昨日の対象日は×');
ps = L.periodStats(st, idx, wk.from, wk.to, st.today);
eq([ps.rows.find((x) => x.name === '近藤 蒼').targetDays, ps.rows.find((x) => x.name === '近藤 蒼').rate], [1, 0], '近藤：昨日の対象日が0%で数えられる');
gas.shiftDays(-1);

section('指示書の計算例（対象10回・実施6回）');
(function () {
  const members = [{ id: 'x', name: 'X', player: true, active: true, group: 'FW', mode: 'leader', start: '', left: '' }];
  const menus = [], records = [];
  for (let i = 1; i <= 10; i++) {
    const d = L.ymd(2026, 10, i);
    menus.push({ id: 'w' + i, date: d, targets: ['x'] });
    if (i <= 6) records.push(['x', d, 1, 1, 'a']);
  }
  const s = { members, menus, records };
  const p = L.periodStats(s, L.buildIndex(s), '2026-10-01', '2026-10-31', '2026-10-31').rows[0];
  eq([p.done, p.notDone, p.targetDays, L.pct(p.rate)], [6, 4, 10, '60%'], '実施6・実施していない4（記録なし）→ 60%');
  const s2 = { members, menus: [{ id: 'a', date: '2026-10-01', targets: ['x'] }, { id: 'b', date: '2026-10-01', targets: ['x'] }], records: [] };
  eq(L.periodStats(s2, L.buildIndex(s2), '2026-10-01', '2026-10-31', '2026-10-31').rows[0].targetDays, 1, '同じ日に複数メニューがあっても対象は1回');
})();

section('ランキング・ポジション別');
st = api({ op: 'state' }); idx = L.buildIndex(st);
ps = L.periodStats(st, idx, wk.from, wk.to, st.today);
let rk = L.rank(ps.rows, 'count');
ok(rk[0].done >= rk[1].done && rk.filter((x) => x.done === 0).every((x) => x.rank === null), '実施回数順（0回は順位なし）');
rk = L.rank(ps.rows, 'rate');
ok(rk.filter((x) => x.mode === 'self').every((x) => x.rate === null && x.rank === null), '自主トレの人に実施率・実施率順位を付けない');
(function () {
  const rows = [{ id: 'a', name: 'A', sort: 1, done: 5, rate: 1 }, { id: 'b', name: 'B', sort: 2, done: 3, rate: 1 }, { id: 'c', name: 'C', sort: 3, done: 4, rate: 0.5 }, { id: 'd', name: 'D', sort: 4, done: 4, rate: 0.8 }];
  eq(L.rank(rows, 'rate').map((x) => x.id + x.rank), ['a1', 'b1', 'd3', 'c4'], '実施率が同じ人は同じ順位（回数が違っても）。並びは回数の多い人が先');
  eq(L.rank(rows, 'count').map((x) => x.id + x.rank), ['a1', 'd2', 'c2', 'b4'], '実施回数が同じ人は同じ順位');
})();
eq(L.periodStats(st, idx, wk.from, wk.to, st.today, { position: 'FL' }).rows.map((x) => x.name).sort(), ['森 健太', '橋本 侑青', '石川 大地'].sort(), 'ポジション（FL）で絞ると、サブがFLの人も入る（今週退部した森も今週分は入る）');
eq(L.periodStats(st, idx, wk.from, wk.to, st.today, { group: 'BK' }).rows.map((x) => x.name).sort(), ['入部 太郎', '小川 陽向太', '村上 樹', '近藤 蒼', '長谷川 湊'].sort().filter((n) => M(n).group === 'BK'), 'BKで絞れる');
const pos = L.positionStats(st, idx, wk.from, wk.to, st.today, st.positions);
ok(pos.PR.members === 1 && pos.PR.done === 2 && pos.SH.done === 1 && pos.FL.members === 1 && pos.LO.members === 1, 'ポジション別の集計（メインで数える）');

section('設定を変えても過去は変わらない');
const before = JSON.stringify(L.periodStats(st, idx, wk.from, wk.to, '2026-11-13').rows.map((x) => [x.name, x.done, x.targetDays, x.rate]));
r = api({ op: 'saveMember', token: A, member: { id: id['石川 大地'], position: 'WTB', subs: [], mode: 'self' } });
ok(r.ok && r.member.group === 'BK', 'ポジションをFW→BKに変えるとグループも変わる');
gas.accountingEdit((sh) => { const k = sh.data.findIndex((x) => x[0] === '橋本 侑青'); sh.data[k][col('ポジション')] = 'SO'; sh.data[k][col('グループ')] = 'BK'; });
st = api({ op: 'state' }); idx = L.buildIndex(st);
const after = JSON.stringify(L.periodStats(st, idx, wk.from, wk.to, '2026-11-13').rows.map((x) => [x.name, x.done, x.targetDays, x.rate]));
eq(after, before, '筋トレ側・名簿のシート側のどちらでポジションを変えても、昨日までの集計は変わらない');
eq(st.menus.find((w) => w.id === wTue.id).targets.length, 3, '過去のメニューの対象者は登録時点のまま');
ok(!st.menus.find((w) => w.id === wNext.id).targets.includes(id['石川 大地']), '来週のメニューの対象は新しい設定で作り直される（自主トレになった石川は外れる）');
const hist = gas.sheet('設定変更履歴').data;
ok(hist.some((h) => h[0] === id['橋本 侑青'] && h[1] === '2026-11-13' && h[hist[0].indexOf('ポジション')] === 'SO'), '名簿のシートで直接変えたポジションも履歴に今日から残る');

section('部員の一覧の貼り付け');
r = api({ op: 'importMembers', token: A, rows: [
  { name: '長谷川湊', position: 'CTB', subs: ['WTB'], mode: 'self' },
  { name: '新入 二郎', position: 'HO', mode: 'leader', grade: '1年' },
  { name: '村上 樹' }
] });
ok(r.ok && r.updated === 1 && r.added === 1, '名簿にいる人は更新（空白の違いは同じ人）・いない人は追加');
st = api({ op: 'state' });
eq([M('長谷川 湊').subs, M('長谷川 湊').mode], [['WTB'], 'self'], '貼り付けで サブ・取り組み方 が変わる');
eq(M('村上 樹').position, 'WTB', '何も書いていない項目は消さない');
ok(masterRow('新入 二郎') && masterRow('新入 二郎')[col('ポジション')] === 'HO', '貼り付けで追加した人は会計アプリの名簿にも入る');

// ---------------- 権限 ----------------
section('権限（サーバー側で拒否されること）');
ok(api({ op: 'deleteRecord', token: M1, memberId: id['前田 剛'], date: '2026-11-13' }).error === 'forbidden', 'マネージャーは記録の削除（管理者用）を使えない');
ok(api({ op: 'saveMember', token: M1, member: { name: '新人' } }).error === 'forbidden', 'マネージャーは部員を追加できない');
ok(api({ op: 'bulkMembers', token: LD, rows: [{ id: id['前田 剛'], position: 'HO', mode: 'self' }] }).error === 'forbidden', 'FWリーダーは部員の設定を変えられない');
ok(api({ op: 'saveMember', member: { id: id['前田 剛'], mode: 'self' } }).error === 'auth', '一般部員（ログインなし）は取り組み方を変えられない');
ok(api({ op: 'importMembers', token: M1, rows: [{ name: 'x' }] }).error === 'forbidden', 'マネージャーは一覧を貼り付けられない');
ok(api({ op: 'resetPin', token: M1, id: id['マネ さくら'] }).error === 'forbidden', 'マネージャーは暗証番号を発行できない');
ok(api({ op: 'logs', token: M1 }).error === 'forbidden' && api({ op: 'logs' }).error === 'auth', '操作履歴は管理者だけ');
ok(api({ op: 'saveMember', token: A, member: { id: id['橋本 侑青'], perm: 'member' } }).error === 'last_admin', '最後の管理者は一般部員にできない');
ok(api({ op: 'resetPin', token: A, id: id['村上 樹'] }).error === 'not_staff', '一般部員には暗証番号を発行しない');
ok(api({ op: 'state', token: 'bogus' }).me === null, 'でたらめなトークンはログイン扱いにならない');
st = api({ op: 'state' });
ok(st.members[0].pinSet === undefined, 'ログインなしでは暗証番号の情報を返さない');

section('ログインの保護');
{
  const fails = [];
  for (let i = 0; i < 5; i++) fails.push(api({ op: 'login', memberId: id['マネ さくら'], pin: 'x' + i }));
  ok(fails[0].error === 'login_failed' && fails[0].message === '暗証番号が違います。（あと4回まちがえると、15分ログインできなくなります）', '1回目は「暗証番号が違います。（続けて5回まちがえると、15分ログインできなくなります）」（名前は一覧から選ぶので「名前か」は言わない：C-002）');
  ok(fails[4].error === 'locked' && /^暗証番号を続けてまちがえたため、\d\d:\d\d までログインできません。$/.test(fails[4].message), '5回目にまちがえたその回に、ロックがかかったことと時刻を伝える（C-002）：' + fails[4].message);
}
ok(api({ op: 'login', memberId: id['マネ さくら'], pin: 'manager-2-pin' }).error === 'locked', '5回続けてまちがえると15分ロック');
gas.clock.offset += 16 * 60000;
ok(api({ op: 'login', memberId: id['マネ さくら'], pin: 'manager-2-pin' }).ok, '15分たつとログインできる');
ROLE('マネ 花子', '部員');
ok(/^(auth|forbidden)$/.test(api({ op: 'saveRecords', token: M1, date: '2026-11-13', items: [{ memberId: id['前田 剛'], done: true }] }).error || ''), '名簿の役割からマネージャーを外された人は、その場で記録できなくなる');
ROLE('マネ 花子', 'マネージャー');
gas.accountingEdit((sh) => { const k = sh.data.findIndex((x) => x[0] === 'マネ さくら'); sh.data[k][3] = false; });
ok(api({ op: 'state', token: M2 }).me === null, '会計アプリで在籍を外された人はログインできなくなる');
const dump = JSON.stringify(gas.dump());
ok(!dump.includes('manager-1-pin') && !dump.includes('leader-pin-1') && !dump.includes(A), '暗証番号とトークンはそのままの形では保存しない');

section('週の目標回数（週3回以上がマスト）');
(function () {
  const m = { id: 'g', name: 'g', player: true, active: true, start: '', left: '' };
  const recs = (ds) => ds.map((d) => ['g', d, 1, 0, '']);
  // 11/2(月)〜8(日)に3回、11/9〜15に2回（今日は11/13金）、10/26の週に1回
  const s = { members: [m], menus: [], records: recs(['2026-10-27', '2026-11-02', '2026-11-04', '2026-11-08', '2026-11-10', '2026-11-12']) };
  const ix = L.buildIndex(s);
  eq(L.weekCount(ix, m, '2026-11-02'), 3, '週の回数（月曜〜日曜）');
  const gw = L.goalWeeks(ix, m, '2026-11-01', '2026-11-30', '2026-11-13', 3);
  eq(gw.map((w) => [w.from, w.count, w.ok, w.open]), [['2026-11-02', 3, true, false], ['2026-11-09', 2, false, true]], '月の週は「月曜がその月にある週」だけ、今週は途中');
  const sm = L.goalSummary(ix, m, '2026-11-01', '2026-11-30', '2026-11-13', 3);
  ok(sm.closed === 1 && sm.hit === 1 && sm.every && sm.now.left === 1, '終わった週1つで達成、今週はあと1回');
  eq(L.streakWeeks(ix, m, '2026-11-13', '2026-01-01', 3), 1, '連続達成：今週が未達なら先週から数える');
  // 2.30.2：週の途中で退部した週は、まだの人・達成率に入れない（その前の週はそのまま）
  const mL = Object.assign({}, m, { active: false, left: '2026-11-11' });
  eq(L.goalWeeks(ix, mL, '2026-11-01', '2026-11-30', '2026-11-13', 3).map((w) => w.from), ['2026-11-02'], '週の途中（11/11 水）で退部した週は数えない。前の週は残る');
  const mL2 = Object.assign({}, m, { active: false, left: '2026-11-16' });
  eq(L.goalWeeks(ix, mL2, '2026-11-01', '2026-11-30', '2026-11-20', 3).map((w) => w.from), ['2026-11-02', '2026-11-09'], '週が終わった次の月曜に退部なら、その前の週は数える');
  eq(L.streakWeeks(ix, m, '2026-11-13', '2026-01-01', 2), 2, '目標2回なら今週も入れて2週連続');
  const ps = L.periodStats(s, ix, '2026-10-26', '2026-11-01', '2026-11-13', { goal: 3 });
  ok(ps.team.goalClosed === 1 && ps.team.goalHit === 0 && ps.rows[0].goal.weeks[0].left === 2, '過去の週で足りなければ未達');
  eq(L.goalOf(undefined), 3, '目標の設定が無ければ3回');
})();
st = api({ op: 'state' });
eq(st.weekGoal, 3, 'サーバーの初期値は週3回');
ok(api({ op: 'saveSettings', token: A, weekGoal: 4 }).weekGoal === 4 && api({ op: 'state' }).weekGoal === 4, '管理者が週の目標回数を変えられる');
ok(api({ op: 'saveSettings', token: A, weekGoal: 9 }).error === 'bad_goal', '1〜7回以外は保存しない');
ok(api({ op: 'saveSettings', token: LD, weekGoal: 2 }).ok !== true, '管理者以外は変えられない');
api({ op: 'saveSettings', token: A, weekGoal: 3 });

section('免除・部全体のオフ期間');
(function () {
  const m = { id: 'e', name: 'e', player: true, active: true, start: '', left: '' };
  const recs = (ds) => ds.map((d) => ['e', d, 1, 0, '']);
  // 11/2〜8 に2回だけ。11/2〜4 の3日が免除 → 必要 ceil(3*4/7)=2 → 達成
  let st = { members: [m], menus: [{ id: 'w1', date: '2026-11-03', targets: ['e'] }], records: recs(['2026-11-06', '2026-11-07']),
    exempts: [{ id: 'x1', memberId: 'e', from: '2026-11-02', to: '2026-11-04', reason: '怪我' }] };
  let ix = L.buildIndex(st);
  eq(L.weekNeed(ix, m, '2026-11-02', 3), { ex: 3, need: 2 }, '免除3日の週は必要回数が2回に減る');
  ok(L.goalWeeks(ix, m, '2026-11-02', '2026-11-08', '2026-11-13', 3)[0].ok === true, '減った回数を満たせば達成');
  eq(L.cellState(ix, m, '2026-11-03', '2026-11-13'), 'ex', '免除の日のマスは「免除」（メニューの対象日でも×にならない）');
  ok(L.memberStats(ix, m, '2026-11-02', '2026-11-08', '2026-11-13').targetDays === 0, '免除の日のメニューは対象日に数えない（実施率に入らない）');
  // 部全体のオフで7日とも → その週は対象外
  st.exempts.push({ id: 'x2', memberId: 'ALL', from: '2026-11-09', to: '2026-11-15', reason: '試験期間' });
  ix = L.buildIndex(st);
  const w2 = L.goalWeeks(ix, m, '2026-11-09', '2026-11-15', '2026-11-13', 3)[0];
  ok(w2.exempt && w2.ok === null && w2.need === 0, '7日とも免除（オフ）の週は対象外');
  const sm = L.goalSummary(ix, m, '2026-11-01', '2026-11-30', '2026-11-13', 3);
  ok(sm.closed === 1 && sm.hit === 1 && sm.now === null && sm.nowExempt, '対象外の週は達成にも未達にも数えない');
  eq(L.streakWeeks(ix, m, '2026-11-13', '2026-01-01', 3), 1, '連続達成は免除の週をとばして続く');
})();
section('自己ベスト・称号・ピンチ・最近の達成（集計）');
(function () {
  const m = { id: 'p', name: '山田 太郎', player: true, active: true, start: '', left: '', sort: 1 };
  // 10/5〜11/1 の4週は毎週3回（月水金）、11/2の週は2回、11/9の週（今週）は1回
  const dates = [];
  ['2026-10-05', '2026-10-12', '2026-10-19', '2026-10-26'].forEach((ws) => { [0, 2, 4].forEach((i) => dates.push(L.addDays(ws, i))); });
  dates.push('2026-11-02', '2026-11-04', '2026-11-10');
  const st = { members: [m], menus: [], records: dates.map((d) => ['p', d, 1, 0, '']), exempts: [], range: { from: '2026-08-01' } };
  const ix = L.buildIndex(st);
  const p = L.personal(ix, m, '2026-11-13', 3);
  ok(p.total === 15 && p.streakMax === 4 && p.streakNow === 0, '通算15回・最長4週連続・今の連続は0（先週が未達）');
  eq(p.bestMonth, { count: 12, month: '2026-10' }, 'いちばん多い月');
  ok(p.earned.first === '2026-10-05' && p.earned.goal1 === '2026-10-09' && p.earned.s4 === '2026-10-30' && p.earned.m10 === '2026-10-26', '称号を取った日（初記録・初達成・4週連続・月10回）');
  ok(!p.earned.s8 && !p.earned.t50, 'まだの称号は無い');
  ok(p.perfectMonths.indexOf('2026-10') >= 0 && p.earned.pm, '10月は週の目標を全部達成（皆勤の月）');
  ok(L.badgeList(3).length === 43 && L.badgeList(3)[1].name === '週3回クリア' && L.badgeList(3).filter((x) => x.hidden).length === 4, '称号の一覧（2.32.0：43種。マックス・やったメニュー・時間帯・応援・隠し称号4つ）');
  ok(new Set(L.badgeList(3).map((x) => x.key)).size === 43 && L.badgeList(3).every((x) => x.cat && x.name && x.desc), '称号のキーは重ならず、どれも種類・名前・説明つき');
  { // 2.32.0：記録以外の称号
    const mx = [['x1', m.id, '2026-10-01', 60, 90, 110], ['x2', m.id, '2026-10-20', 80, 130, 160], ['x3', 'other', '2026-10-21', 200, 200, 200]];
    const bw = [['b1', m.id, '2026-09-30', 78], ['b2', m.id, '2026-10-15', 80]];
    const xb = { wk: [['2026-10-05', 0], ['2026-10-06', 10000]].concat(Array.from({ length: 8 }, (_, i) => ['2026-10-1' + i, 0])),
      am: ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16'], nt: ['2026-10-20'],
      sent: Array.from({ length: 12 }, () => '2026-10-10'), got: ['2026-10-03'] };
    const x = L.badgeExtra(mx, bw, xb, m.id);
    ok(x.mx.length === 2 && x.bw.length === 2 && x.wk.length === 10, 'その人の分だけ拾う（ほかの人のマックスは入れない）');
    const q = L.personal(ix, m, '2026-11-13', 3, x);
    ok(q.earned.bp100 === '2026-10-20' && !q.earned.bp125, 'ベンチ体重×1：80kg・測った日の体重80kg（その日より前でいちばん近い体重）');
    ok(q.earned.b3300 === '2026-10-20' && q.earned.pr === '2026-10-20' && !q.earned.b3400, 'BIG3 300kg（80+130+160=370）・自己ベスト更新は2回目の測定の日');
    ok(q.earned.wk1 === '2026-10-05' && q.earned.wk10 === '2026-10-17' && q.earned.ton10 === '2026-10-06' && !q.earned.wk50, 'やったメニュー：初記録・10日・10トン');
    ok(q.earned.am10 === '2026-10-16' && q.earned.night === '2026-10-20', '朝トレ10本目の日・夜中の動画（隠し称号）');
    ok(q.earned.cs10 === '2026-10-10' && !q.earned.cs50 && !q.earned.cg10, '応援を10回送った（もらったのは1回だけ）');
    ok(JSON.stringify(q.prog.b3400) === '[370,400]' && JSON.stringify(q.prog.cg10) === '[1,10]' && JSON.stringify(q.prog.t30) === '[15,30]' && JSON.stringify(q.prog.bp125) === '[100,125]', '次の称号まで（今の値・必要な値）');
    ok(q.total === p.total && q.earned.first === p.earned.first && q.earned.s4 === p.earned.s4, '前からの称号は変わらない');
    const z = L.personal(L.buildIndex({ records: [] }), { id: 'nobody', player: true }, '2026-11-13', 3, L.badgeExtra([], [], { sent: Array.from({ length: 10 }, () => '2026-11-01') }, 'nobody'));
    ok(z.total === 0 && z.earned.cs10 === '2026-11-01', '「実施した」がまだでも、応援の称号は取れる');
    const d7 = L.buildIndex({ records: ['2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01'].map((d) => ['k', d, 1, 0, 'k']) });
    const y = L.personal(d7, { id: 'k', player: true }, '2027-01-02', 3);
    ok(y.earned.d7 === '2026-12-31' && y.earned.xmas === '2026-12-25' && y.earned.ny === '2027-01-01', '隠し称号：7日連続・クリスマス・元日');
  }
  ok(p.earned.t10 && !p.earned.w5 && !p.earned.back, '通算10回の称号。まだの「週5回」「復活」は無い');
  (function () {
    const m2 = { id: 'b', name: 'B', player: true, active: true, start: '', left: '' };
    // 10/5の週：5回、10/12・10/19の週：0回、10/26の週：3回（復活）
    const dd = ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09', '2026-10-26', '2026-10-27', '2026-10-28'];
    const ix = L.buildIndex({ records: dd.map((d) => ['b', d, 1, 0, '']), exempts: [] });
    const q = L.personal(ix, m2, '2026-11-13', 3);
    ok(q.earned.w5 === '2026-10-09' && q.earned.back === '2026-10-28', '「週5回」（5回目の日）と「復活」（2週以上とぎれてまた達成した日）');
    const st2 = { members: [m2, { id: 'c', name: 'C', player: true, active: true }, { id: 'e', name: 'E', player: true, active: true }],
      records: [['c', '2026-11-03', 1, 0, ''], ['c', '2026-10-28', 1, 0, ''], ['e', '2026-11-02', 1, 0, ''], ['e', '2026-11-03', 1, 0, ''], ['e', '2026-11-04', 1, 0, '']], exempts: [] };
    const sl = L.slipList(st2, L.buildIndex(st2), '2026-11-13', 3, '2026-10-05');
    eq(L.slipList(st2, L.buildIndex(st2), '2026-11-13', 3, '2026-11-04').length, 0, '部で記録を始める前の週は数えない（使い始めに全員が「落ちてきている人」に並ばない）');
    eq(L.slipList(st2, L.buildIndex(st2), '2026-11-13', 3, '').length, 0, 'まだ部で1件も記録が無ければ出さない');
    eq(sl.map((x) => x.id), ['b', 'c'], '落ちてきている人：終わった直近2週とも届かなかった人（少ない順。先週届いた人は入らない）');
    ok(sl[1].last === '2026-11-03' && sl[1].weeks[1].count === 1 && sl[1].weeks[0].count === 1, '最後に実施した日と、2週の回数がわかる');
  })();
  // ピンチ：先週まで2週連続、今週まだ
  const m2 = { id: 'q', name: '鈴木 次郎', player: true, active: true, sort: 2 };
  const st2 = { members: [m, m2], menus: [], records: st.records.concat(['2026-10-26', '2026-10-28', '2026-10-30', '2026-11-02', '2026-11-03', '2026-11-05', '2026-11-11'].map((d) => ['q', d, 1, 0, ''])) };
  const ix2 = L.buildIndex(st2);
  const pin = L.pinchList(st2, ix2, '2026-11-13', 3, '2026-08-01');
  ok(pin.length === 1 && pin[0].id === 'q' && pin[0].streak === 2 && pin[0].left === 2 && pin[0].daysLeft === 3, '先週まで2週連続で、今週まだの人が出る（あと2回・残り3日）');
  ok(L.pinchList(st2, ix2, '2026-11-10', 3, '2026-08-01').length === 0, '週の初め（火曜・あと2回で残り6日）は、まだ余裕があるので「ピンチ」に出さない');
  ok(L.pinchList(st2, ix2, '2026-11-12', 3, '2026-08-01').length === 1, '木曜（あと2回で残り4日・余裕2日）からは出る');
  // 最近の達成
  const life = { p: [15, '2026-10-05'], q: [50, '2026-04-01'] };
  const st3 = Object.assign({}, st2, { range: { from: '2026-08-01' } });
  const ev = L.feedEvents(st3, ix2, '2026-11-13', 3, life, 14);
  ok(ev.some((e) => e.id === 'q' && e.key === 'g:2026-11-02' && e.streak === 2), '先週の週の目標の達成が出る（連続の週数つき）');
  ok(ev.some((e) => e.id === 'q' && e.key === 'c:50' && e.date === '2026-11-11'), '通算50回になった日が出る');
  ok(!ev.some((e) => e.id === 'p' && e.kind === 'goal'), '達成していない週は出ない');
  // F-018：部員ごとの「実施した」日は、記録を1回なめて作った一覧から出す（前は部員ごとに全部の記録をなめていた）
  {
    const recs = [];
    const ids = ['a1', 'a10', 'b2', 'c3'];
    for (let i = 0; i < 60; i++) ids.forEach((m, k) => { if ((i + k) % 3) recs.push([m, L.addDays('2026-09-01', i), (i + k) % 5 ? 1 : 0, 0, 'x']); });
    const ix = L.buildIndex({ records: recs });
    const brute = (m) => Object.keys(ix.rec).filter((key) => key.indexOf(m + '|') === 0 && ix.rec[key].s === 1).map((key) => key.slice(m.length + 1)).sort();
    ok(ids.every((m) => JSON.stringify(L.doneDates(ix, m)) === JSON.stringify(brute(m))) && L.doneDates(ix, 'zz').length === 0, '部員ごとの「実施した」日の一覧が、全部の記録をなめたときと同じ（IDの頭が同じ人（a1・a10）も混ざらない）');
    const once = ix._done, got = L.doneDates(ix, 'a1');
    got.push('9999-01-01');
    ok(ix._done === once && L.doneDates(ix, 'a1').indexOf('9999-01-01') < 0, '一覧は1回だけ作り、返す配列を書きかえても一覧は変わらない');
  }
})();
ROLE('村上 樹', 'マネージャー');
const MX = staffLogin(id['村上 樹'], 'manager-x-pin');
st = api({ op: 'state' });
eq(st.exempts, [], '最初は免除なし');
const someone = st.members.find((m) => m.player && m.active);
r = api({ op: 'saveExempt', token: MX, memberId: someone.id, from: '2026-11-10', to: '2026-11-20', reason: '怪我', note: '右足首' });
ok(r.ok && r.exempt.reason === '怪我', 'マネージャーが部員の免除を登録できる');
ok(api({ op: 'saveExempt', token: MX, memberId: 'ALL', from: '2026-11-10', to: '2026-11-12', reason: '試験期間' }).error === 'forbidden', '部全体のオフは管理者だけ');
ok(api({ op: 'saveExempt', token: LD, memberId: someone.id, from: '2026-11-10', to: '2026-11-12', reason: '怪我' }).ok !== true, 'FWリーダーは免除を登録できない');
ok(api({ op: 'exemptRequest', token: MX, from: '2026-11-10', to: '2026-11-12', reason: 'けが' }).error === 'forbidden' && api({ op: 'exemptDecide', token: MX, id: 'x', ok: true }).error === 'forbidden', '本番（全員ログインでない）では、免除の申し込みは使えない');
{ // 名簿の役割が「副主将」の選手は、自動で FW・BKリーダー（メニューを作れる・ログインの一覧に出る）。部員設定の権限は変えない
  const nm = '長谷川 湊';
  gas.accountingEdit((sh) => { const k = sh.data.findIndex((x) => x[0] === nm); sh.data[k][sh.data[0].indexOf('役割')] = '副主将'; });
  const m1 = api({ op: 'state' }).members.find((m) => m.name === nm);
  ok(m1 && m1.perm === 'leader' && m1.autoL === 1, '副主将は自動で FW・BKリーダー');
  const rp = api({ op: 'resetPin', token: A, id: m1.id });
  ok(rp.ok && api({ op: 'state' }).staff.some((x) => x.name === nm && x.perm === 'leader'), '管理者が暗証番号を出すと、リーダーとしてログインの一覧に出る');
  const bp = api({ op: 'bulkPerms', token: A, rows: [{ id: m1.id, perm: 'member' }] });
  ok(bp.ok && bp.changed === 0 && api({ op: 'state' }).members.find((m) => m.name === nm).perm === 'leader', '名簿の役割で副主将の人は、役職のまとめての付け替えで一般部員にしても変わらない（数えない）');
  gas.accountingEdit((sh) => { const k = sh.data.findIndex((x) => x[0] === nm); sh.data[k][sh.data[0].indexOf('役割')] = '部員'; });
  ok(api({ op: 'state' }).members.find((m) => m.name === nm).perm === 'member', '役割を戻すと一般部員に戻る');
  gas.accountingEdit((sh) => { const k = sh.data.findIndex((x) => x[0] === nm); sh.data[k][sh.data[0].indexOf('役割')] = '主将'; });
  ok(api({ op: 'state' }).members.find((m) => m.name === nm).perm === 'captain', '名簿の役割が主将の選手は、自動で権限も主将');
  gas.accountingEdit((sh) => { const k = sh.data.findIndex((x) => x[0] === nm); sh.data[k][sh.data[0].indexOf('役割')] = '部員'; });
}
{ // 権限「主将」：副主将（メニューを作る）ができることはすべてできる
  const nm = '長谷川 湊', mid = api({ op: 'state' }).members.find((m) => m.name === nm).id;
  ok(api({ op: 'saveMember', token: A, member: { id: mid, perm: 'captain' } }).error === 'bad_perm', 'アプリの編集では主将にできない（名簿の役割で決まる）');
  ROLE(nm, '主将');
  const peopleSh = gas.sheet('部員設定'), pc = peopleSh.data[0].indexOf('権限');
  ok(!peopleSh.data.some((r) => r[pc] === '主将'), '部員設定には「主将」と書かない（名簿の役割で決まる）');
  const CP = staffLogin(mid, 'captain-pin-1');
  ok(api({ op: 'state', token: CP }).me.perm === 'captain', '主将がログインできる');
  const cm = api({ op: 'saveMenu', token: CP, menu: menu({ date: '2026-11-14', group: 'FW', title: '主将のメニュー' }) });
  ok(cm.ok, '主将はメニューを作れる');
  ok(api({ op: 'deleteMenu', token: CP, id: cm.menu ? cm.menu.id : cm.id }).ok, '主将はメニューを消せる');
  ok(api({ op: 'saveRecords', token: CP, date: '2026-11-13', items: [{ memberId: mid, done: true }] }).error === 'forbidden', '主将は実施記録はつけられない（マネージャーの仕事）');
  ROLE(nm, '部員');
  // 部員設定に前の版の「FWリーダー」（副主将）が残っていても使わない（名簿の役割が部員なら一般部員）
  const row = peopleSh.data.findIndex((r) => r[0] === mid);
  peopleSh.data[row][pc] = 'FWリーダー';
  gas.run('onEdit', { range: { getSheet: () => ({ getName: () => '部員設定' }) } });
  ok(api({ op: 'state', token: A }).members.find((m) => m.id === mid).perm === 'member', '部員設定に前の「FWリーダー」「主将」などが残っていても使わない（名簿の役割で決まる）');
  const mc = peopleSh.data[0].indexOf('取り組み方');
  peopleSh.data[row][mc] = 'リーダーメニュー';
  gas.run('onEdit', { range: { getSheet: () => ({ getName: () => '部員設定' }) } });
  ok(api({ op: 'state', token: A }).members.find((m) => m.id === mid).mode === 'leader', '取り組み方の前の呼び方「リーダーメニュー」も「メニュー参加」として読む');
  ok(peopleSh.data.some((r) => r[mc] === 'メニュー参加'), 'シートには「メニュー参加」と書く');
  peopleSh.data[row][pc] = '一般部員';
  gas.run('onEdit', { range: { getSheet: () => ({ getName: () => '部員設定' }) } });
}
ok(api({ op: 'saveExempt', token: A, memberId: someone.id, from: '2026-11-20', to: '2026-11-10', reason: '怪我' }).error === 'bad_range', '終了日が開始日より前なら登録しない');
const off = api({ op: 'saveExempt', token: A, memberId: 'ALL', from: '2026-11-10', to: '2026-11-12', reason: '試験期間', note: '前期試験' });
ok(off.ok, '管理者は部全体のオフ期間を登録できる');
const pub = api({ op: 'state' }).exempts;
ok(pub.length === 2 && pub.find((e) => e.memberId === someone.id).reason === '' && pub.find((e) => e.memberId === 'ALL').reason === '試験期間', 'ログインなしの画面では部員ごとの理由は見えない（オフの理由は見える）');
ok(api({ op: 'state', token: MX }).exempts.find((e) => e.memberId === someone.id).note === '右足首', '幹部には理由とメモが見える');
ok(api({ op: 'deleteExempt', token: MX, id: off.exempt.id }).error === 'forbidden', 'マネージャーは部全体のオフを取り消せない');
ok(api({ op: 'deleteExempt', token: MX, id: r.exempt.id }).ok && api({ op: 'state' }).exempts.length === 1, '自分が登録した免除は取り消せる');
ok(gas.sheet('免除') && gas.sheet('免除').data.length === 3, '免除はシート「免除」に残る（取り消しも削除日時で残す）');

section('閲覧の合言葉');
ok(api({ op: 'saveSettings', token: A, viewPass: 'kurfc2026' }).viewLock === true, '管理者が合言葉を設定できる');
st = api({ op: 'state' });
ok(st.locked === true && st.members === undefined, '合言葉ONのとき、ログインなしではデータを返さない');
r = api({ op: 'viewLogin', pass: 'kurfc2026' });
ok(r.ok && api({ op: 'state', viewToken: r.viewToken }).members.length > 0, '正しい合言葉で見られる');
api({ op: 'saveSettings', token: A, viewPass: '' });

section('進級（学年をまとめて上げる）');
(function () {
  const before = api({ op: 'state', token: A });
  const list = before.members.filter((m) => m.active).sort((x, y) => (x.id < y.id ? -1 : 1));
  const sig = list.map((m) => m.id + ':' + (m.grade || '')).join(',');
  const g = (n) => list.find((m) => m.name === n);
  ok(api({ op: 'promote', token: A, sig: sig + 'x', choice: {} }).error === 'changed', '画面で見た名簿と違えば進級しない');
  ok(api({ op: 'promote', token: LD, sig: sig, choice: {} }).ok !== true, '管理者以外は進級できない');
  const four = list.filter((m) => m.grade === '4年').map((m) => m.name);
  const choice = {};
  list.filter((m) => m.grade === '4年').forEach((m) => { choice[m.id] = 'grad'; });
  const stayName = four.find((n) => n !== '橋本 侑青');
  if (stayName) choice[g(stayName).id] = 'M1';
  const repeat = list.find((m) => m.grade === '2年');
  choice[repeat.id] = 'stay';
  const r = api({ op: 'promote', token: A, sig: sig, choice: choice });
  ok(r.ok && r.notGrad.some((x) => /橋本/.test(x)), '自分自身・財務は卒業にしない（理由を返す）');
  const after = api({ op: 'state', token: A });
  const a = (n) => after.members.find((m) => m.name === n);
  ok(a(repeat.name).grade === '2年', '「そのまま」を選んだ人（留年）は学年が変わらない');
  const ups = list.filter((m) => ({ '1年': 1, '2年': 1, '3年': 1 })[m.grade] && m.id !== repeat.id);
  ok(ups.length > 0 && ups.every((m) => a(m.name).grade === ({ '1年': '2年', '2年': '3年', '3年': '4年' })[m.grade]), '1〜3年は1つ上がる');
  ok(!stayName || (a(stayName).grade === 'M1' && a(stayName).active), '4年で「M1へ」を選んだ人はM1になる');
  const grads = four.filter((n) => n !== stayName && n !== '橋本 侑青');
  ok(grads.every((n) => a(n).active === false && a(n).left === after.today), '4年で「卒業」を選んだ人は在籍が外れ、退部日が今日になる');
  ok(a('橋本 侑青').grade === '4年' && a('橋本 侑青').active, '卒業にできなかった人は4年のまま');
  const k = (n) => gas.masterSheet().data.find((row) => row[0] === n);
  ok(ups.every((m) => k(m.name)[col('学年')] === a(m.name).grade), '会計アプリの名簿（部員シート）の学年も変わる');
  ok(api({ op: 'promote', token: A, sig: sig, choice: choice }).error === 'changed', '同じ画面からもう一度押しても二重に上がらない');
})();

section('メニューの型と繰り返し');
(function () {
  gas.setToday('2026-11-13'); // 金
  const tpl = { title: '下半身の日', group: 'FW', positions: [], content: 'スクワット\nデッドリフト', detail: '5×5', note: '', video: 'https://youtu.be/abc', repeat: [1, 3] };
  let r = api({ op: 'saveTemplate', token: LD, template: tpl });
  ok(r.ok && r.created === 8, '毎週 月・水 の型を作ると、4週間先までのメニューができる（8回）');
  ok(api({ op: 'saveTemplate', token: MX, template: tpl }).error === 'forbidden', 'マネージャーは型を作れない');
  const tid = r.template.id;
  let st = api({ op: 'state', token: LD });
  const mine = () => api({ op: 'state', token: LD }).menus.filter((w) => w.templateId === tid);
  ok(st.templates.some((t) => t.id === tid) && api({ op: 'state' }).templates.some((t) => t.id === tid), '型の一覧は全員に返す（見るだけ。作る・直すのは管理者・FWリーダー）');
  eq(mine().map((w) => w.date).slice(0, 3), ['2026-11-16', '2026-11-18', '2026-11-23'], '月曜・水曜の日付に作られる');
  ok(mine().every((w) => w.video === 'https://youtu.be/abc'), '動画リンクもメニューに入る');
  // 1つを手で直す
  const one = mine()[0];
  api({ op: 'saveMenu', token: LD, menu: Object.assign({}, one, { title: '下半身（軽め）' }) });
  r = api({ op: 'saveTemplate', token: LD, template: Object.assign({}, tpl, { id: tid, title: '下半身の日v2', repeat: [1] }) });
  ok(r.ok && r.removed === 4 && r.updated === 3, '型を直すと、手で直していないメニューはそろい、予定から外れた水曜の分は消える');
  const after = mine();
  ok(after.find((w) => w.id === one.id).title === '下半身（軽め）', '手で直したメニューはそのまま');
  ok(after.filter((w) => w.id !== one.id).every((w) => w.title === '下半身の日v2' && L.dow(w.date) === 1), 'ほかは新しい名前・月曜だけ');
  // 1つを消すと、同じ日には作り直さない
  const del = after.find((w) => w.id !== one.id);
  api({ op: 'deleteMenu', token: LD, id: del.id });
  gas.shiftDays(7);
  st = api({ op: 'state', token: LD });
  const later = st.menus.filter((w) => w.templateId === tid).map((w) => w.date);
  ok(later.indexOf(del.date) < 0, '消した日のメニューは作り直さない');
  ok(later.indexOf('2026-12-14') >= 0, '1週間たつと、毎日の手入れでさらに先の分が作られる');
  ok(api({ op: 'saveTemplate', token: LD, template: Object.assign({}, tpl, { video: 'javascript:alert(1)' }) }).error === 'bad_url', '動画リンクは http(s) のURLだけ');
  r = api({ op: 'deleteTemplate', token: LD, id: tid });
  ok(r.ok && r.removed >= 3, '型を消すと、明日以降の手で直していない繰り返しも消える');
  ok(!api({ op: 'state', token: LD }).templates.some((t) => t.id === tid), '消した型は一覧に出ない');
  gas.setToday('2026-11-13');
})();

section('メニューのコピー・これまでのメニュー');
(function () {
  const st = api({ op: 'state', token: LD });
  const src = st.menus.find((w) => w.date === '2026-11-13') || st.menus[0];
  let r = api({ op: 'copyMenu', token: LD, id: src.id, dates: ['2026-11-20', '2026-11-27', '2026-11-20'] });
  ok(r.ok && r.created === 2, '別の日にコピーできる（同じ日は1回だけ）');
  ok(api({ op: 'saveMenu', token: LD, menu: { date: '2026-11-20', group: 'FW', title: 'x', content: 'y', video: 'ftp://a' } }).error === 'bad_url', 'メニューの動画リンクも http(s) だけ');
  r = api({ op: 'menuArchive', token: MX });
  ok(r.ok && r.menus.length > 0 && r.menus[0].targetCount !== undefined && r.menus[0].date >= r.menus[r.menus.length - 1].date, 'これまでのメニューを新しい順に一覧できる（引き継ぎ用）');
  ok(api({ op: 'menuArchive' }).error === 'auth', 'ログインしていないと一覧は出さない');
})();

section('取り消した記録と復元');
(function () {
  const st = api({ op: 'state', token: MX });
  const p = st.members.filter((m) => m.player && m.active)[0];
  api({ op: 'saveRecords', token: MX, date: '2026-11-11', items: [{ memberId: p.id, done: true }] });
  api({ op: 'saveRecords', token: MX, date: '2026-11-11', items: [{ memberId: p.id, done: false }] });
  let t = api({ op: 'trash', token: MX });
  const x = t.trash.find((y) => y.memberId === p.id && y.date === '2026-11-11');
  ok(x && x.removedByName === '村上 樹', '取り消した記録は「取り消した記録」に残る（だれが取り消したかも）');
  let r = api({ op: 'restoreRecord', token: MX, id: x.id });
  ok(r.ok && r.records.some((y) => y[0] === p.id && y[2] === 1), '取り消した記録を戻せる');
  ok(api({ op: 'restoreRecord', token: MX, id: x.id }).error === 'not_found', '同じものを2回は戻せない');
  api({ op: 'deleteRecord', token: A, date: '2026-11-11', memberId: p.id });
  const y = api({ op: 'trash', token: A }).trash.find((z) => z.memberId === p.id && z.date === '2026-11-11');
  ok(api({ op: 'restoreRecord', token: MX, id: y.id }).error === 'forbidden', 'マネージャーは管理者が取り消した記録を戻せない');
  api({ op: 'saveRecords', token: MX, date: '2026-11-11', items: [{ memberId: p.id, done: true }] });
  ok(api({ op: 'restoreRecord', token: A, id: y.id }).error === 'exists', 'その日にもう記録があれば戻さない');
  ok(api({ op: 'trash', token: LD }).ok !== true, 'FWリーダーは見られない');
})();

section('全期間の記録・通算');
(function () {
  const st = api({ op: 'state' });
  const p = st.members.filter((m) => m.player && m.active)[0];
  const h = api({ op: 'memberHistory', memberId: p.id });
  ok(h.ok && h.records.every((x) => x[0] === p.id) && h.records.length >= 1, '1人の全期間の記録を返す（ログイン不要）');
  ok(st.life[p.id] && st.life[p.id][0] === h.records.filter((x) => x[2] === 1).length, '状態に通算の実施回数が入る');
})();

section('体重・体組成');
(function () {
  const st = api({ op: 'state', token: LD });
  const ps = st.members.filter((m) => m.player && m.active).slice(0, 2);
  let r = api({ op: 'saveBody', token: LD, rows: [{ memberId: ps[0].id, date: '2026-11-10', weight: '82.4', fat: '18', muscle: '', note: '朝' }, { memberId: ps[1].id, date: '2026-11-10', weight: '７５．０' }] });
  ok(r.ok && r.added === 2, 'FWリーダーが体重・体組成をまとめて入れられる（全角の数字も読む）');
  const pub = api({ op: 'state' }).body;
  ok(pub.length === 2 && pub.find((b) => b[1] === ps[1].id)[3] === 75 && pub[0][6] === '', 'だれでも数値を見られる（メモは幹部だけ）');
  ok(api({ op: 'state', token: LD }).body.find((b) => b[1] === ps[0].id)[6] === '朝', '幹部にはメモも見える');
  r = api({ op: 'saveBody', token: MX, rows: [{ memberId: ps[0].id, date: '2026-11-10', weight: '82.0' }] });
  ok(r.ok && r.updated === 1 && r.added === 0, '同じ人・同じ日は上書き');
  ok(api({ op: 'saveBody', token: MX, rows: [{ memberId: ps[0].id, date: '2026-11-10', weight: '500' }] }).error === 'bad_number', 'ありえない数は入れない');
  ok(api({ op: 'saveBody', token: MX, rows: [{ memberId: ps[0].id, date: '2026-11-10' }] }).error === 'empty', '何も入っていなければ入れない');
  ok(api({ op: 'saveBody', rows: [{ memberId: ps[0].id, date: '2026-11-10', weight: 70 }] }).error === 'auth', '一般部員（ログインなし）は入れられない');
  const b1 = api({ op: 'state', token: LD }).body.find((b) => b[1] === ps[1].id);
  ok(api({ op: 'deleteBody', token: MX, id: b1[0] }).error === 'forbidden', 'ほかの人が入れた記録は（管理者以外）消せない');
  const lb = api({ op: 'state', token: LD }).body, me = api({ op: 'state', token: LD }).me;
  ok(lb.find((b) => b[1] === ps[1].id)[7] === me.id && api({ op: 'state' }).body[0][7] === '', '幹部には入れた人が分かる（「消す」を出し分けるため。一般には見せない）');
  ok(api({ op: 'deleteBody', token: LD, id: b1[0] }).ok && api({ op: 'state' }).body.length === 1, '自分が入れた記録は消せる');
})();

section('応援スタンプ');
(function () {
  const st = api({ op: 'state' });
  const p = st.members.filter((m) => m.player && m.active)[0];
  const dev = 'a1b2c3d4e5f60718';
  let r = api({ op: 'stamp', target: p.id, event: 'g:2026-11-09', kind: 'fire', device: dev });
  ok(r.ok && r.on && r.stamp.c.fire === 1, 'ログインなしで応援スタンプを送れる');
  api({ op: 'stamp', target: p.id, event: 'g:2026-11-09', kind: 'fire', device: 'ffffeeeeddddcccc', from: st.members[1].id });
  const s1 = api({ op: 'state', device: dev }).stamps.find((x) => x.t === p.id && x.e === 'g:2026-11-09');
  ok(s1 && s1.c.fire === 2 && s1.mine.indexOf('fire') >= 0 && s1.f.length === 1, '数・自分が押したか・送った人が分かる');
  r = api({ op: 'stamp', target: p.id, event: 'g:2026-11-09', kind: 'fire', device: dev });
  ok(r.ok && !r.on && r.stamp.c.fire === 1, 'もう一度押すと取り消し（同じ端末で二重に数えない）');
  ok(api({ op: 'stamp', target: p.id, event: 'g:2026-11-09', kind: 'poop', device: dev }).error === 'bad_stamp', '決まったスタンプ以外は送れない');
  ok(api({ op: 'stamp', target: p.id, event: '<script>', kind: 'fire', device: dev }).error === 'bad_stamp', 'できごとの形が違えば送れない');
})();

section('暗証番号の再発行の依頼');
(function () {
  const ldId = id['前田 剛'];
  let r = api({ op: 'pinRequest', memberId: ldId });
  ok(r.ok, 'ログイン画面から管理者に再発行を頼める（ログイン不要）');
  ok(api({ op: 'pinRequest', memberId: ldId }).error === 'already', '続けて何度も送れない');
  ok(api({ op: 'pinRequest', memberId: id['近藤 蒼'] }).error === 'not_found', 'ログインする人（幹部）以外は頼めない');
  const reqs = api({ op: 'state', token: A }).pinRequests;
  ok(reqs.length === 1 && reqs[0].id === ldId, '管理者に依頼が届く');
  ok(api({ op: 'state', token: LD }).pinRequests === undefined, '管理者以外には出ない');
  ok(api({ op: 'dismissPinRequest', token: A, id: ldId }).ok && api({ op: 'state', token: A }).pinRequests.length === 0, '管理者は依頼を閉じられる');
})();

section('ログインしている端末');
(function () {
  const mid = id['村上 樹'];
  const t1 = api({ op: 'login', memberId: mid, pin: 'manager-x-pin', deviceName: 'iPhone・Safari' }).token;
  const t2 = api({ op: 'login', memberId: mid, pin: 'manager-x-pin', deviceName: 'Windows・Chrome' }).token;
  let r = api({ op: 'sessions', token: t2 });
  ok(r.ok && r.sessions.length >= 3 && r.sessions.filter((s) => s.current).length === 1 && r.sessions.some((s) => s.device === 'iPhone・Safari'), '自分がログインしている端末の一覧（今の端末が分かる）');
  const k1 = r.sessions.find((s) => s.device === 'iPhone・Safari').key;
  ok(api({ op: 'logoutSession', token: t2, key: k1 }).removed === 1 && api({ op: 'state', token: t1 }).me === null, '選んだ端末をログアウトできる');
  r = api({ op: 'logoutSession', token: t2, key: 'others' });
  ok(r.ok && api({ op: 'state', token: MX }).me === null && api({ op: 'state', token: t2 }).me.id === mid, '「ほかの端末をすべてログアウト」で今の端末だけ残る');
})();
const MX2 = api({ op: 'login', memberId: id['村上 樹'], pin: 'manager-x-pin' }).token;

section('役職をまとめて付け替え');
(function () {
  const st = api({ op: 'state', token: A });
  const kon = st.members.find((m) => m.name === '近藤 蒼');
  ok(api({ op: 'bulkPerms', token: A, rows: [{ id: kon.id, perm: 'leader' }] }).error === 'bad_perm', '主将・副主将・マネージャーはまとめて付け替えでも選べない（名簿の役割で決まる）');
  let r = api({ op: 'bulkPerms', token: A, rows: [{ id: kon.id, perm: 'admin' }] });
  ok(r.ok && r.changed === 1 && r.pins.length === 1 && r.pins[0].name === '近藤 蒼' && /^\d{6}$/.test(r.pins[0].pin), '管理者にした人には暗証番号を発行して返す');
  ok(api({ op: 'state' }).staff.some((s) => s.name === '近藤 蒼'), '新しい管理者がログインの一覧に出る');
  r = api({ op: 'bulkPerms', token: A, rows: [{ id: kon.id, perm: 'member' }] });
  ok(r.ok && r.changed === 1 && api({ op: 'state' }).members.find((m) => m.id === kon.id).perm === 'member', '管理者を外せる');
  ROLE('前田 剛', '部員');
  ok(api({ op: 'state' }).members.find((m) => m.id === id['前田 剛']).perm === 'member', '名簿の役割を部員に戻すと、副主将の権限も外れる');
  ok(api({ op: 'bulkPerms', token: A, rows: [{ id: id['橋本 侑青'], perm: 'member' }] }).error === 'self', '自分自身の権限は変えられない');
  ok(api({ op: 'bulkPerms', token: MX2, rows: [{ id: kon.id, perm: 'member' }] }).ok !== true, '管理者以外は使えない');
  ok(api({ op: 'bulkPerms', token: A, rows: [{ id: kon.id, perm: 'boss' }] }).error === 'bad_perm', '決まった権限以外は入れない');
})();

section('通知（Web Push）');
(function () {
  const crypto = require('crypto');
  gas.setToday('2026-11-13');
  let st = api({ op: 'state' });
  ok(/^[A-Za-z0-9_-]{87}$/.test(st.pushKey), '画面に通知の公開鍵（65バイト）を渡す');
  // ES256 の署名がほかの実装（Node）で検証できる
  const pub = Buffer.from(st.pushKey, 'base64url');
  const jwk = { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') };
  const key = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const p = st.members.find((m) => m.player && m.active);
  const EP = 'https://fcm.googleapis.com/fcm/send/abcdefghijklmnop:APA91b-test';
  ok(api({ op: 'pushRegister', sub: { endpoint: 'http://evil.example/x' }, memberId: p.id, kinds: ['goal'] }).error === 'bad_push', '知らない宛先（決まった通知サービス以外）は登録しない');
  let r = api({ op: 'pushRegister', sub: { endpoint: EP }, memberId: p.id, kinds: ['goal', 'cheer', 'pinreq', 'evil'], deviceName: 'Android・Chrome' });
  eq(r.push.kinds, ['goal', 'cheer'], 'ログインなしでは「暗証番号の依頼」は受け取れない（ほかの種類は登録できる）');
  const AP = 'https://web.push.apple.com/QGzE-admin-device-token';
  r = api({ op: 'pushRegister', token: A, sub: { endpoint: AP }, memberId: '', kinds: ['pinreq', 'goal'] });
  eq(r.push.kinds, ['pinreq'], '管理者は「暗証番号の依頼」を受け取れる（名前を選ばなければ本人向けの通知は無し）');
  gas.push.sent.length = 0;
  ok(api({ op: 'pushTest', endpoint: EP }).ok && gas.push.sent.length === 1, 'テスト通知を送れる');
  const q = gas.push.sent[0];
  const m = /^vapid t=([^,]+), k=(.+)$/.exec(q.headers.Authorization);
  ok(m && m[2] === st.pushKey && q.headers.TTL && q.payload === '' && q.url === EP, '中身は空で、VAPID の署名つきで通知サービスに送る');
  const parts = m[1].split('.');
  const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  ok(claims.aud === 'https://fcm.googleapis.com' && claims.exp > 1.7e9 && /^https:/.test(claims.sub), '署名の中身（宛先のサービス・期限・連絡先）');
  ok(crypto.verify('sha256', Buffer.from(parts[0] + '.' + parts[1]), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(parts[2], 'base64url')), 'ES256 の署名が正しい（Node の暗号で検証できる）');
  r = api({ op: 'pushInbox', endpoint: EP });
  ok(r.messages.length === 1 && /テスト/.test(r.messages[0].body), '端末が中身を取りに来ると、届いた内容を返す');
  ok(api({ op: 'pushInbox', endpoint: EP }).messages.length === 0, '一度読んだら消える');
  ok(api({ op: 'pushInbox', endpoint: 'https://fcm.googleapis.com/fcm/send/other' }).messages.length === 0, 'ほかの端末の中身は読めない');
  // 暗証番号の依頼 → 管理者の端末へ
  gas.push.sent.length = 0;
  api({ op: 'pinRequest', memberId: id['村上 樹'] });
  ok(gas.push.sent.length === 1 && gas.push.sent[0].url === AP && /村上/.test(api({ op: 'pushInbox', endpoint: AP }).messages[0].body), '暗証番号の再発行の依頼が、管理者の端末に通知される');
  // トリガー
  gas.run('setupPush'); gas.run('setupPush');
  ok(gas.push.triggers.length === 1, '1時間ごとのトリガーは1つだけ入る（何度実行しても）');
  gas.clock.offset += 60000;
  gas.push.sent.length = 0;
  api({ op: 'stamp', target: p.id, event: 'g:2026-11-09', kind: 'fire', device: '1234567890abcdef1234', from: id['村上 樹'] });
  let box = api({ op: 'pushInbox', endpoint: EP }).messages;
  ok(gas.push.sent.length === 1 && box.length === 1 && /🔥/.test(box[0].title) && /村上 樹/.test(box[0].body), '応援が届くと、すぐ本人の端末に通知（送った人の名前つき。2.28.1）');
  api({ op: 'stamp', target: p.id, event: 'g:2026-11-09', kind: 'clap', device: '1234567890abcdef5678' });
  ok(gas.push.sent.length === 1, '続けて届いた応援は、1分に1回まで（何度も鳴らない）');
  gas.push.sent.length = 0; gas.run('pushHourly');
  ok(gas.push.sent.length === 0, '1時間ごとの処理では、もう応援を送らない（二度は通知しない）');
  // 土曜18時の「今週あと○回」
  gas.setToday('2026-11-14'); gas.clock.offset += 6 * 3600000; // 土曜 18時台
  const wk = api({ op: 'state' }).records.filter((x) => x[0] === p.id && x[1] >= '2026-11-09' && x[2] === 1).length;
  gas.push.sent.length = 0; gas.run('pushHourly');
  box = api({ op: 'pushInbox', endpoint: EP }).messages;
  if (wk < 3) ok(box.length === 1 && box[0].title === '⏰ 今週あと' + (3 - wk) + '回', '土曜18時に、まだ届いていない本人へ「今週あと○回」');
  else ok(box.length === 0, '週3回に届いている人には送らない');
  gas.push.sent.length = 0; gas.run('pushHourly');
  ok(gas.push.sent.filter((x) => x.url === EP).length === 0, '同じ時間に二度は送らない');
  // 宛先が無くなったら消す
  gas.push.respond = (q) => (q.url === EP ? 410 : 201);
  api({ op: 'pushTest', endpoint: AP });
  api({ op: 'pushTest', endpoint: EP });
  ok(gas.sheet('通知の宛先').data.length === 2, '通知サービスが「もう無い」と返した宛先は消す');
  gas.push.respond = () => 201;
  ok(api({ op: 'pushUnregister', sub: { endpoint: AP } }).ok && gas.sheet('通知の宛先').data.length === 1, '通知をオフにすると宛先を消す');
  // ブラウザが宛先を作り直したとき（Service Worker から）
  const EP2 = 'https://fcm.googleapis.com/fcm/send/zzzz-new-endpoint';
  api({ op: 'pushRegister', sub: { endpoint: EP }, memberId: p.id, kinds: ['goal'] });
  ok(api({ op: 'pushMove', old: 'https://fcm.googleapis.com/fcm/send/unknown', sub: { endpoint: EP2 } }).moved === false, '知らない宛先からは移さない');
  ok(api({ op: 'pushMove', old: EP, sub: { endpoint: 'http://evil.example/x' } }).error === 'bad_push', '移し先も決まった通知サービスだけ');
  ok(api({ op: 'pushMove', old: EP, sub: { endpoint: EP2 } }).moved && gas.sheet('通知の宛先').data.some((r) => r.includes(EP2)) && !gas.sheet('通知の宛先').data.some((r) => r.includes(EP)), '前の宛先を知っていれば新しい宛先に移せる（種類や名前はそのまま）');
  ok(api({ op: 'pushRegister', sub: { endpoint: 'https://jmt17.google.com/fcm/send/abc' }, memberId: p.id, kinds: ['goal'] }).ok, 'Google の別のサーバー名の宛先も登録できる');
  gas.setToday('2026-11-13');
})();

section('v2.9：まとめて記録・節目の通知・新しいメニューの通知');
ROLE('前田 剛', '副主将');
const LD9 = staffLogin(id['前田 剛'], 'leader-pin-9');
const MG9 = staffLogin(id['マネ 花子'], 'manager-9-pin');
(function () {
  const LD = LD9, M1 = MG9;
  ok(gas.sheet('要望・不具合') && gas.sheet('部員設定').data[0].includes('目標体重(kg)') && gas.sheet('メニューの型').data[0].includes('自主トレのおすすめ'), '新しいシート・列が自動で足される（要望・不具合／目標体重／自主トレのおすすめ）');
  const P = id['小川 陽向'];
  const EPM = 'https://fcm.googleapis.com/fcm/send/milestone-device-0001';
  ok(api({ op: 'pushRegister', sub: { endpoint: EPM }, memberId: P, kinds: ['milestone', 'menu'] }).push.kinds.join() === 'milestone,menu', '「記録の節目」「新しいメニュー」の通知を受け取れる');
  // まとめて記録の入力チェック
  gas.setToday('2026-12-20');
  ok(api({ op: 'saveRecordsWeek', token: LD, days: [{ date: '2026-12-14', items: [{ memberId: P, done: true }] }] }).error === 'forbidden', 'FWリーダーはまとめて記録できない');
  ok(api({ op: 'saveRecordsWeek', token: M1, days: [{ date: '2026-12-21', items: [{ memberId: P, done: true }] }] }).error === 'future_date', '未来の日はまとめて記録できない');
  ok(api({ op: 'saveRecordsWeek', token: M1, days: [{ date: '2026-12-01', items: [{ memberId: P, done: true }] }, { date: '2026-12-14', items: [{ memberId: P, done: true }] }] }).error === 'bad_range', '1週間をこえる日はまとめられない');
  ok(api({ op: 'saveRecordsWeek', token: M1, days: [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ date: '2026-12-1' + i, items: [] })) }).error === 'too_many', '8日分以上は断る');
  // 4週ぶん、毎週3回ずつ記録して、通知がlogic.js の自己ベストの数え方と合うか
  const P0 = api({ op: 'state' }).members.find((m) => m.id === P);
  const personalAt = (day) => {
    const st = api({ op: 'state', from: '2026-01-01', to: day });
    const idx = L.buildIndex({ records: st.records.filter((x) => x[0] === P), exempts: st.exempts, menus: [] });
    return { p: L.personal(idx, P0, day, st.weekGoal), total: st.life[P] ? st.life[P][0] : 0 };
  };
  let allOk = true, seenPush = 0;
  const notes = [];
  for (let k = 0; k < 4; k++) {
    const ws = L.addDays('2026-12-14', 7 * k), sun = L.addDays(ws, 6);
    gas.setToday(sun);
    const before = personalAt(L.addDays(ws, -1));
    api({ op: 'pushInbox', endpoint: EPM });
    gas.push.sent.length = 0;
    const r = api({ op: 'saveRecordsWeek', token: M1, days: [0, 1, 2].map((i) => ({ date: L.addDays(ws, i), items: [{ memberId: P, done: true }] })) });
    if (!r.ok || r.saved !== 3) { allOk = false; notes.push('save ' + JSON.stringify(r)); continue; }
    const after = personalAt(sun);
    const now = after.p.streakNow, best = before.p.streakMax;
    const box = api({ op: 'pushInbox', endpoint: EPM }).messages;
    const marks = [10, 30, 50, 100, 200, 300, 500].filter((n) => before.total < n && after.total >= n);
    let want = null;
    if (now >= 2 && now >= best) want = '🏆 ' + (now > best ? '自己ベスト更新：' : '自己ベストに並びました：') + now + '週連続';
    else if (marks.length) want = '通算' + marks[0] + '回 達成';
    const got = box.length ? box[0].title : null;
    if (got !== want) { allOk = false; notes.push(ws + ' want ' + want + ' got ' + got + ' (now ' + now + ' best ' + best + ')'); }
    if (want) seenPush++;
    if (want && marks.length && want.indexOf('通算') < 0 && !box[0].body.includes('通算' + marks[0] + '回')) { allOk = false; notes.push('total in body'); }
  }
  ok(allOk && seenPush >= 2, '週の目標を達成して連続が自己ベストに並んだ・更新したとき、通算の節目のときに本人へ通知（集計と同じ数え方）' + (notes.length ? ' ' + notes.join(' / ') : ''));
  gas.push.sent.length = 0;
  const again = api({ op: 'saveRecordsWeek', token: M1, days: [{ date: '2027-01-07', items: [{ memberId: P, done: true }] }] });
  ok(again.ok && again.saved === 1 && gas.push.sent.filter((x) => x.url === EPM).length === 0, 'すでに達成した週にもう1回足しても、もう一度は知らせない');
  const rm = api({ op: 'saveRecordsWeek', token: M1, days: [{ date: '2027-01-07', items: [{ memberId: P, done: false }] }] });
  ok(rm.ok && rm.removed === 1 && rm.records.every((x) => !(x[0] === P && x[1] === '2027-01-07')), 'まとめて記録でも取り消せる');
  // A-010：節目をまたぐ記録を外して付け直しても、同じ節目は2回知らせない
  api({ op: 'saveRecordsWeek', token: M1, days: [{ date: '2027-01-04', items: [{ memberId: P, done: false }] }] });
  gas.push.sent.length = 0;
  const re = api({ op: 'saveRecordsWeek', token: M1, days: [{ date: '2027-01-04', items: [{ memberId: P, done: true }] }] });
  const would = gas.run('withReq', (f) => f.milestoneNotes_([{ memberId: P, date: '2027-01-04' }]));
  ok(re.ok && re.saved === 1 && would.length >= 1 && gas.push.sent.filter((x) => x.url === EPM).length === 0,
    '記録を外して付け直しても、同じ節目（' + would.map((x) => x.kind + x.n).join('・') + '）はもう一度は知らせない（A-010）');
  const fr = (n, mid) => gas.run('withReq', (f) => f.milestonesFresh_([{ id: mid || 'MS-TEST', kind: 'total', n: n }])).length;
  ok(fr(10) === 1 && fr(10) === 0 && fr(30) === 1 && fr(10) === 0 && fr(30) === 0, '通算の節目は、知らせたいちばん大きい節目までは、もう知らせない');
  ok(fr(10, 'MS-OTHER') === 1, 'ほかの部員の節目は別に数える');
  api({ op: 'saveSettings', token: A, countFrom: '2026-12-01' });
  ok(fr(10) === 1, '集計を始める日を変えたら、節目は数え直す（もう一度知らせる）');
  api({ op: 'saveSettings', token: A, countFrom: '' });
  // 新しいメニュー
  gas.setToday('2027-01-11');
  api({ op: 'pushInbox', endpoint: EPM }); gas.push.sent.length = 0;
  let mr = api({ op: 'saveMenu', token: LD, menu: { date: '2027-01-12', group: 'ALL', title: '下半身の日', content: 'スクワット' } });
  let box = api({ op: 'pushInbox', endpoint: EPM }).messages;
  ok(mr.ok && box.length === 1 && box[0].title === '📋 新しいメニュー：1/12(火)' && /下半身の日/.test(box[0].body) && box[0].url === './#menus', '新しいメニューを対象の人に知らせる（日付・名前つき）');
  gas.push.sent.length = 0;
  api({ op: 'saveMenu', token: LD, menu: { id: mr.menu.id, date: '2027-01-12', group: 'ALL', title: '下半身の日（改）', content: 'スクワット' } });
  ok(gas.push.sent.length === 0, 'メニューを直したときは知らせない');
  const pastR = api({ op: 'saveMenu', token: LD, menu: { date: '2027-01-08', group: 'ALL', title: '過去の日', content: 'x' } });
  ok(pastR.error === 'past_date' && gas.push.sent.length === 0, '過ぎた日のメニューは作れない（知らせもしない：A-011）');
  const pg = api({ op: 'state' }).members.find((m) => m.id === P).group;
  api({ op: 'saveMenu', token: LD, menu: { date: '2027-01-13', group: pg === 'FW' ? 'BK' : 'FW', title: 'ちがうグループ', content: 'x' } });
  ok(gas.push.sent.length === 0, '対象でない人には知らせない');
  api({ op: 'pushUnregister', sub: { endpoint: EPM } });
  gas.setToday('2026-11-13');
})();

section('v2.9：エラーの記録・要望・目標体重・重さの目安・自主トレのおすすめ・スタンプ');
(function () {
  const LD = LD9, M1 = MG9;
  const dev = '0123456789abcdef0123';
  let r = api({ op: 'clientError', message: 'TypeError: x is undefined', src: 'https://kurfc-rugby.github.io/kintore/app.js?v=2.9.0', line: 120, page: '#rank', version: '2.9.0', device: dev, ua: 'Android・Chrome' });
  ok(r.ok && r.logged, 'ログインなしで画面のエラーを記録できる');
  let lg = api({ op: 'logs', token: A, limit: 5 }).logs[0];
  ok(lg.action === '画面のエラー' && /v2\.9\.0 #rank｜TypeError: x is undefined（app\.js\?v=2\.9\.0:120）/.test(lg.detail), '操作履歴に「画面のエラー」として、版・画面・場所つきで残る');
  ok(!api({ op: 'clientError', message: 'TypeError: x is undefined', src: 'https://kurfc-rugby.github.io/kintore/app.js?v=2.9.0', device: dev }).logged, '同じエラーは1日1回だけ残す');
  for (let i = 0; i < 25; i++) api({ op: 'clientError', message: 'err ' + i, device: dev });
  ok(api({ op: 'logs', token: A, limit: 500 }).logs.filter((x) => x.action === '画面のエラー').length === 20, '1つの端末からは1日20件まで');
  // 要望
  ok(api({ op: 'feedback', kind: 'idea', text: 'x', device: 'bad' }).error === 'bad_device', '端末の印が無いと送れない');
  ok(api({ op: 'feedback', kind: 'idea', text: '', device: dev }).error, '内容が空なら送れない');
  const AP2 = 'https://web.push.apple.com/admin-feedback-device';
  api({ op: 'pushRegister', token: A, sub: { endpoint: AP2 }, memberId: '', kinds: ['pinreq'] });
  gas.push.sent.length = 0;
  r = api({ op: 'feedback', kind: 'bug', text: 'ランキングで名前が切れる', device: dev, from: id['近藤 蒼'], page: '#rank', version: '2.9.0' });
  const ib = api({ op: 'pushInbox', endpoint: AP2 }).messages;
  ok(r.ok && ib.length === 1 && ib[0].title === '📮 不具合が届きました' && /近藤 蒼/.test(ib[0].body), 'ログインなしで要望・不具合を送れて、管理者の端末に通知される');
  ok(api({ op: 'feedbackList', token: M1 }).error === 'forbidden', '一覧は管理者だけ');
  let fl = api({ op: 'feedbackList', token: A });
  ok(fl.open === 1 && fl.feedback[0].kind === 'bug' && fl.feedback[0].from === '近藤 蒼' && fl.feedback[0].page === '#rank', '管理者は送った人・画面・種類つきで一覧を見られる');
  ok(api({ op: 'state', token: A }).feedbackOpen === 1 && api({ op: 'state' }).feedbackOpen === undefined, '未対応の数は管理者にだけ渡す');
  r = api({ op: 'feedbackDone', token: A, id: fl.feedback[0].id });
  ok(r.ok && r.item.done && r.open === 0, '「対応済み」にできる');
  ok(api({ op: 'feedbackDone', token: A, id: fl.feedback[0].id, done: false }).item.done === false, '「未対応」に戻せる');
  for (let i = 0; i < 9; i++) api({ op: 'feedback', kind: 'idea', text: 'idea ' + i, device: dev });
  ok(api({ op: 'feedback', kind: 'idea', text: 'more', device: dev }).error === 'too_many', '1つの端末から1日10件まで');
  ok(gas.sheet('要望・不具合').data.slice(1).some((x) => x.includes('不具合')), 'シートには種類を日本語で書く');
  api({ op: 'pushUnregister', sub: { endpoint: AP2 } });
  // 目標体重
  const K = id['近藤 蒼'];
  ok(api({ op: 'saveBodyGoal', memberId: K, weight: 80 }).error === 'auth', 'ログインしていないと目標体重は入れられない');
  ok(api({ op: 'saveBodyGoal', token: LD, memberId: K, weight: 900 }).error === 'bad_number', 'ありえない体重は断る');
  r = api({ op: 'saveBodyGoal', token: LD, memberId: K, weight: '８２．５', date: '2027-03-31' });
  let km = api({ op: 'state' }).members.find((m) => m.id === K);
  ok(r.ok && km.goalW === 82.5 && km.goalD === '2027-03-31', '幹部が目標体重と期日を入れられ、だれでも数値を見られる（全角でもよい）');
  api({ op: 'saveBodyGoal', token: LD, memberId: K, weight: '' });
  ok(api({ op: 'state' }).members.find((m) => m.id === K).goalW === undefined, '空にすると目標体重を外せる');
  // 重さの目安
  let st = api({ op: 'state' });
  eq(st.liftRatios, [], '重さの目安（体重×倍率）は最初は空（2.29.0：ベンチプレス・スクワット・デッドリフトは ExRx の基準で出す）');
  ok(api({ op: 'saveSettings', token: LD, liftRatios: [] }).error === 'forbidden', '重さの目安を変えられるのは管理者だけ');
  ok(api({ op: 'saveSettings', token: A, liftRatios: [{ name: 'パワークリーン', ratio: 9 }] }).error === 'bad_number', '倍率は0.1〜5');
  ok(api({ op: 'saveSettings', token: A, liftRatios: [{ name: 'パワークリーン', ratio: 1 }, { name: 'パワークリーン', ratio: 1.2 }] }).error === 'dup', '同じ種目は2つ入れられない');
  ok(api({ op: 'saveSettings', token: A, liftRatios: [{ name: 'ベンチ', ratio: 1 }] }).error === 'exrx', '「ベンチ」（ベンチプレスの別の書き方）も ExRx の基準の種目なので入れられない');
  r = api({ op: 'saveSettings', token: A, liftRatios: [{ name: 'パワークリーン', ratio: 0.9 }, { name: 'ベンチプレス', ratio: '1.25' }] });
  ok(r.error === 'exrx' && /ExRx/.test(r.message), 'ベンチプレス・スクワット・デッドリフトは ExRx の基準で出すので、体重×倍率には入れられない（' + r.message + '）');
  r = api({ op: 'saveSettings', token: A, liftRatios: [{ name: 'パワークリーン', ratio: '０．９' }, { name: 'ハングクリーン', ratio: 0.8 }] });
  ok(r.ok && api({ op: 'state' }).liftRatios.length === 2 && api({ op: 'state' }).liftRatios[0].ratio === 0.9, '管理者はほかの種目の倍率を決められる（全角でもよい）');
  {
    // 2.28 までに3種目の倍率を保存していた部：ExRx の3種目は外して、ほかの種目だけ返す
    const sh = gas.sheet('設定'), k = sh.data.findIndex((x) => x[0] === 'liftRatios');
    sh.data[k][1] = JSON.stringify([{ name: 'ベンチプレス', ratio: 1.2 }, { name: 'スクワット', ratio: 1.6 }, { name: 'パワークリーン', ratio: 0.9 }]);
    Object.keys(gas.cache._all).forEach((c) => { if (c.indexOf('t:') === 0 || c.indexOf('st:') === 0) delete gas.cache._all[c]; });
    const lr = api({ op: 'state' }).liftRatios;
    ok(k > 0 && lr.length === 1 && lr[0].name === 'パワークリーン', '前に保存した3種目の倍率は使わない（ほかの種目だけ残る）（' + JSON.stringify(lr) + '）');
  }
  r = api({ op: 'saveSettings', token: A, liftRatios: [{ name: 'パワークリーン', ratio: 0.9 }] });
  // 自主トレのおすすめ
  r = api({ op: 'saveTemplate', token: LD, template: { title: '自重サーキット', group: 'ALL', content: '腕立て・スクワット・プランク', selfRec: true } });
  const r2 = api({ op: 'saveTemplate', token: LD, template: { title: 'ふつうの型', group: 'ALL', content: 'x' } });
  st = api({ op: 'state' });
  ok(r.ok && r.template.selfRec && st.selfRecs.length === 1 && st.selfRecs[0].title === '自重サーキット' && Array.isArray(st.templates), '「自主トレのおすすめ」にした型は、ログインしていない部員にも見える（型の一覧も見える）');
  api({ op: 'saveTemplate', token: LD, template: Object.assign({}, r.template, { selfRec: false }) });
  ok(api({ op: 'state' }).selfRecs.length === 0, 'おすすめを外せる');
  api({ op: 'deleteTemplate', token: LD, id: r.template.id }); api({ op: 'deleteTemplate', token: LD, id: r2.template.id });
  // 新しいスタンプ
  const pl = st.members.find((m) => m.player && m.active);
  ok(['rugby', 'crown', 'star', 'cheer'].every((k) => api({ op: 'stamp', target: pl.id, event: 'g:2026-11-09', kind: k, device: 'abcabcabcabcabca' }).on), '新しいスタンプ（🏉👑⭐📣）を送れる');
})();

section('シートの行が足りなくなったとき');
(function () {
  const sh = gas.sheet('応援');
  const head = sh.data[0], at = head.indexOf('日時');
  sh.maxRows = 1000;
  while (sh.data.length < sh.maxRows) { const row = head.map(() => 'x'); row[at] = '2026-11-12 10:00:00'; row[0] = 'ST' + sh.data.length; sh.data.push(row); }
  const r = api({ op: 'stamp', target: api({ op: 'state' }).members.find((m) => m.player && m.active).id, event: 'g:2026-11-02', kind: 'clap', device: '0f0f0f0f0f0f0f0f' });
  ok(r.ok && sh.maxRows > 1000 && sh.data.length === 1001, '1000行を超えても書ける（行を足してから書く）');
  // 古い応援を消すとき、途中に空いた行があっても正しく消す
  sh.data.length = 1; sh.maxRows = 1000;
  const mk = (id, d) => { const row = head.map(() => ''); row[0] = id; row[at] = d + ' 10:00:00'; head.forEach((h, i) => { if (!row[i]) row[i] = 'x'; }); return row; };
  sh.data.push(mk('S1', '2024-01-01'), head.map(() => ''), mk('S2', '2024-01-02'), mk('S3', '2026-11-12'));
  gas.run('pruneStamps_', '2026-11-13');
  eq(sh.data.slice(1).map((x) => x[0]), ['S3'], '400日より古い応援は、間に空の行があってもまとめて消す（新しいものは残す）');
})();

section('操作履歴');
r = api({ op: 'logs', token: A, limit: 500 });
const acts = r.logs.map((x) => x.action);
ok(['共通名簿へ移行', '記録を追加', '記録を取り消し', 'メニューを作成', '部員を編集', '部員をまとめて編集', '部員の一覧を反映', 'ログイン', '暗証番号を発行'].every((a) => acts.includes(a)), '移行・記録・メニュー・部員・ログインの操作が履歴に残る');

section('種目の動画');
{
  const EX = [{ id: 'a', name: 'スクワット', aliases: ['BSQ'] }, { id: 'b', name: 'デッドリフト', aliases: ['デッド'] }, { id: 'c', name: 'ベンチプレス', aliases: [] }, { id: 'd', name: 'ブルガリアンスクワット', aliases: [] }];
  eq(L.exMatch(EX, 'スクワット 5×5').id, 'a', '行の頭が種目名なら合う（回数などが続いてもよい）');
  eq(L.exMatch(EX, 'ブルガリアンスクワット').id, 'd', 'いちばん長い名前で合わせる（ブルガリアンスクワットはスクワットにしない）');
  eq(L.exMatch(EX.slice(0, 3), 'ブルガリアンスクワット'), null, '途中に名前が入っているだけでは合わない');
  eq(L.exMatch(EX, 'ｓｑｕａｔ'), null, '登録していない書き方は合わない');
  eq(L.exMatch(EX, 'bsq 80kg').id, 'a', '別の書き方・全角半角・大文字小文字の違いは無視');
  eq(L.exMatch(EX, 'デッド').id, 'b', '別の書き方でも合う');
  eq(L.exInText(EX, '・スクワット\n2. デッドリフト／ベンチプレス\n①スクワット\nプランク').map((x) => x.id), ['a', 'b', 'c'], '行・「／」区切り・先頭の・や番号に対応。同じ種目は1回だけ');
  eq(L.exLines('スクワット / デッドリフト\n').map((l) => l.parts.length), [2, 0], '1行に2つ書いてあっても分ける');
  const EX2 = EX.concat([{ id: 'e', name: 'デッドリフト②', aliases: [] }]);
  eq(L.exMatch(EX2, 'デッドリフト 2セット').id, 'b', '「デッドリフト 2セット」は同じ名前の別の動画（デッドリフト②）にしない');
  eq(L.exMatch(EX2, 'デッドリフト②').id, 'e', '「デッドリフト②」と書けば②の動画');
  // サーバー：登録・重複・権限・削除
  const ad = api({ op: 'saveExercise', token: LD9, exercise: { name: 'スクワット', aliases: 'BSQ、ﾊﾞｯｸｽｸﾜｯﾄ', video: 'https://youtu.be/sq' } });
  ok(ad.ok && ad.exercises.length === 1 && ad.exercises[0].aliases.length === 2, 'FWリーダーは種目の動画を登録できる（別の書き方つき）');
  ok(api({ op: 'saveExercise', token: LD9, exercise: { name: 'ｂｓｑ', video: 'https://youtu.be/x' } }).error === 'dup_exercise', '登録ずみの名前（別の書き方も）は二重に登録できない');
  const nv = api({ op: 'saveExercise', token: LD9, exercise: { name: 'ノルディックハム', video: '', parts: ['脚'] } });
  ok(nv.ok && nv.exercises.some((x) => x.name === 'ノルディックハム' && x.video === ''), '動画リンクなしでも登録できる（2.29.0：名前・部位だけ先に。動画はあとで）');
  if (nv.ok) api({ op: 'deleteExercise', token: LD9, id: nv.exercises.find((x) => x.name === 'ノルディックハム').id });
  ok(api({ op: 'saveExercise', token: LD9, exercise: { name: 'デッドリフト', video: 'javascript:alert(1)' } }).error === 'bad_url', 'https のリンクだけ');
  ok(api({ op: 'saveExercise', exercise: { name: 'デッドリフト', video: 'https://youtu.be/d' } }).ok === false, 'ログインしていない人は登録できない');
  ok(api({ op: 'saveExercise', token: MG9, exercise: { name: 'デッドリフト', video: 'https://youtu.be/d' } }).error === 'forbidden', 'マネージャーは登録できない（FWリーダーと管理者だけ）');
  const st = api({ op: 'state' });
  ok(st.exercises.length === 1 && st.exercises[0].video === 'https://youtu.be/sq', 'みんな（ログインなし）が種目の動画を見られる');
  const up = api({ op: 'saveExercise', token: LD9, exercise: { id: ad.exercises[0].id, name: 'スクワット', aliases: '', video: 'https://youtu.be/sq2' } });
  ok(up.ok && up.exercises[0].video === 'https://youtu.be/sq2' && up.exercises[0].aliases.length === 0, '登録した種目を直せる');
  const pt = api({ op: 'saveExercise', token: LD9, exercise: { name: 'デッドリフト', video: 'https://youtu.be/d', parts: ['背中', '尻', '脚', 'お腹', '背中'], points: '背中を丸めない\nバーを体の近くに' } });
  const dl = pt.exercises.find((x) => x.name === 'デッドリフト');
  ok(pt.ok && dl.parts.join() === '背中,脚,尻' && dl.points.includes('\n'), '部位（決まった中から・重複なし・決まった順）とポイントを登録できる');
  const gr = api({ op: 'saveExercise', token: LD9, exercise: { id: dl.id, name: 'デッドリフト', video: 'https://youtu.be/d', gear: ['ベンチ', 'バーベル', 'ロケット'] } });
  ok(gr.ok && gr.exercises.find((x) => x.id === dl.id).gear.join() === 'バーベル,ベンチ', '器具も登録できる（決まった中から・決まった順）。空なら自重');
  ok(api({ op: 'saveExercise', token: LD9, exercise: { id: dl.id, name: 'デッドリフト', video: 'https://youtu.be/d', points: 'あ'.repeat(401) } }).error === 'too_long', 'ポイントは400文字まで');
  api({ op: 'deleteExercise', token: LD9, id: dl.id });
  const im = api({ op: 'importExercises', token: LD9, items: [
    { name: 'スクワット', video: 'https://www.instagram.com/reel/a/', parts: ['脚'] },
    { name: 'ベンチプレス', video: 'https://www.instagram.com/reel/b/', parts: ['胸'], aliases: ['ベンチ'], gear: ['バーベル', 'ベンチ'] },
    { name: 'ベンチ', video: 'https://www.instagram.com/reel/c/' },
    { name: 'プッシュアップ', video: 'https://www.instagram.com/reel/d/', parts: ['胸'], aliases: ['腕立て伏せ'], points: '胸を張る\n肘を伸ばしきらない' },
    { name: 'あやしい', video: 'javascript:x' }] });
  ok(im.ok && im.added === 2 && im.skipped === 3, 'まとめて登録：登録ずみ（スクワット）・別の書き方と重なるもの（ベンチ）・リンクが正しくないものは飛ばす');
  ok(L.exMatch(im.exercises, '腕立て伏せ 20回').name === 'プッシュアップ', 'まとめて登録した別の書き方でもメニューに合う');
  ok(im.exercises.find((x) => x.name === 'ベンチプレス').gear.join() === 'バーベル,ベンチ' && im.exercises.find((x) => x.name === 'プッシュアップ').gear.length === 0, 'まとめて登録でも器具が入る（プッシュアップは自重）');
  ok(im.exercises.find((x) => x.name === 'プッシュアップ').points === '胸を張る\n肘を伸ばしきらない' && im.exercises.find((x) => x.name === 'ベンチプレス').points === '', 'まとめて登録でもポイントが入る（無ければ空）');
  {
    const fs = require('fs'), lf = JSON.parse(fs.readFileSync(require('path').join(__dirname, '..', 'media', 'lifefit.json'), 'utf8'));
    const names = lf.items.map((o) => L.exKey(o.n));
    ok(lf.items.length === 37 && new Set(names).size === 37 && lf.items.every((o) => /^[\w-]{11}$/.test(o.v) && o.g.join() === 'マシン' && o.p.length && (o.t || '').length <= 400), 'マシンの動画の一覧（37台）：名前の重なりなし・YouTubeのID・目印はマシン・部位あり・ポイント400文字以内');
  }
  ok(api({ op: 'importExercises', token: MG9, items: [{ name: 'x', video: 'https://a.b/' }] }).error === 'forbidden', 'まとめて登録はFWリーダーと管理者だけ');
  im.exercises.filter((x) => x.name !== 'スクワット').forEach((x) => api({ op: 'deleteExercise', token: LD9, id: x.id }));
  const del = api({ op: 'deleteExercise', token: LD9, id: ad.exercises[0].id });
  ok(del.ok && del.exercises.length === 0 && api({ op: 'state' }).exercises.length === 0, '消せる（スプレッドシートには削除日時つきで残る）');
}

section('v2.21：見る人向けの作り置き・全期間の連続・目標回数の移り変わり・バックアップ・操作の記録');
{
  const st0 = api({ op: 'state' });
  const today = st0.today;
  const player = st0.members.find((m) => m.player && m.active && !m.left);
  // ---- 作り置き ----
  gas.forget();
  const ra = gas.stats.reads;
  const s1 = api0({ op: 'state', device: 'aaaaaaaaaaaaaaaa' });
  const rb = gas.stats.reads;
  const s2 = api0({ op: 'state', device: 'aaaaaaaaaaaaaaaa' });
  const rc = gas.stats.reads;
  ok(rb - ra > 5 && rc - rb <= 1 && JSON.stringify(s1.records) === JSON.stringify(s2.records) && JSON.stringify(s1.members) === JSON.stringify(s2.members), '見る人の2回目は、シートを読まずに作り置きから返す（' + (rb - ra) + '回 → ' + (rc - rb) + '回）');
  const MG21 = staffLogin(id['マネ 花子'], 'manager-21-pin');
  const dDate = L.addDays(today, -1);
  const hadBefore = s2.records.some((x) => x[0] === player.id && x[1] === dDate && x[2] === 1);
  api({ op: 'saveRecords', token: MG21, date: dDate, items: [{ memberId: player.id, done: !hadBefore }] });
  const s3 = api({ op: 'state' });
  ok(s3.records.some((x) => x[0] === player.id && x[1] === dDate && x[2] === 1) === !hadBefore, '記録を保存すると、見る人にもすぐ出る（作り置きを使い直さない）');
  // 応援の「自分が押した」は端末ごと
  const ev = 'g:' + L.weekStart(today);
  api({ op: 'stamp', target: player.id, event: ev, kind: 'clap', device: 'aaaaaaaaaaaaaaaa' });
  const sa = api({ op: 'state', device: 'aaaaaaaaaaaaaaaa' }).stamps.find((x) => x.t === player.id && x.e === ev);
  const sb = api({ op: 'state', device: 'bbbbbbbbbbbbbbbb' }).stamps.find((x) => x.t === player.id && x.e === ev);
  ok(sa && sb && sa.mine.indexOf('clap') >= 0 && sb.mine.indexOf('clap') < 0 && sa.c.clap === sb.c.clap, '作り置きでも、応援の「自分が押した」は端末ごとに正しい');
  const adm = api({ op: 'state', token: A });
  ok(adm.me && adm.me.perm === 'admin' && adm.backup && 'last' in adm.backup && !api({ op: 'state' }).backup, 'ログインした人には作り置きを使わない（管理者にはバックアップの情報も）');
  // ---- 全期間の連続 ----
  const recSh = gas.sheet('実施記録');
  const head = recSh.data[0];
  const ci = (n) => head.indexOf(n);
  const ws0 = L.weekStart(today);
  const extra = [];
  for (let w = 25; w >= 1; w--) {
    const ws = L.addDays(ws0, -7 * w);
    [0, 2, 4].forEach((k) => {
      const d = L.addDays(ws, k);
      if (recSh.data.some((r) => r[ci('部員ID')] === player.id && r[ci('日付')] === d)) return;
      const row = head.map(() => '');
      row[ci('部員ID')] = player.id; row[ci('日付')] = d; row[ci('実施状況')] = '実施した'; row[ci('メニュー対象')] = 'いいえ'; row[ci('記録者ID')] = 'test'; row[ci('記録日時')] = d + ' 10:00:00';
      extra.push(row);
    });
  }
  // 1週間に3回を超えないように、この人の25週の記録をそろえる（すでにある記録は残す）
  recSh.data.push(...extra);
  recSh.maxRows = Math.max(recSh.maxRows, recSh.data.length + 10);
  gas.forget(); gas.props.setProperty('DV', 'test-' + Date.now());
  const s4 = api({ op: 'state' });
  const ix4 = L.buildIndex(s4);
  const pm = s4.members.find((m) => m.id === player.id);
  const lastWs = L.addDays(ws0, -7);
  const full = L.streakWeeks(ix4, pm, lastWs, s4.range.from, s4.weekGoal);
  const noPast = Object.assign({}, s4); delete noPast.pastWeeks;
  const cut = L.streakWeeks(L.buildIndex(noPast), pm, lastWs, s4.range.from, s4.weekGoal);
  ok(s4.pastWeeks && s4.pastWeeks.to > s4.range.from && s4.pastWeeks.c[player.id] && full >= 25 && cut <= 15, '読み込む範囲より前の週の回数も届き、連続を全期間で数える（' + full + '週。前の週なしだと' + cut + '週で止まる）');
  ok(s4.exempts.length >= api({ op: 'state', token: A, from: L.addDays(today, -10), to: today }).exempts.length, '免除は全期間を返す');
  // ---- 目標回数の移り変わり ----
  let g = api({ op: 'saveSettings', token: A, weekGoal: 2, weekGoalFrom: 'next' });
  const next = L.addDays(ws0, 7);
  ok(g.ok && g.weekGoal === 3 && g.goalHist.length === 2 && g.goalHist[1].from === next && g.goalHist[1].goal === 2, '「来週から週2回」：今週は3回のまま、来週の月曜から2回');
  g = api({ op: 'saveSettings', token: A, weekGoal: 4, weekGoalFrom: 'this' });
  ok(g.weekGoal === 4 && g.goalHist.length === 3 && g.goalHist[1].from === ws0 && g.goalHist[1].goal === 4 && g.goalHist[2].from === next && g.goalHist[2].goal === 2,
    '「今週から週4回」：今週から4回。来週からの予定（週2回）は知らせなしに消さず、そのまま残す（A-024）');
  ok(gas.sheet('操作履歴').data.slice(-3).some((x) => x.join('|').includes('週4回') && x.join('|').includes('はそのまま')), '操作履歴にも「予定はそのまま」と残る');
  const s5 = api({ op: 'state' });
  const ix5 = L.buildIndex(s5);
  const nw = (w) => { const n = L.weekNeed(ix5, pm, w, 4); return { n: n.need, want: (g0) => (n.ex >= 7 ? 0 : Math.ceil(g0 * (7 - n.ex) / 7)) }; };
  const nl = nw(L.addDays(ws0, -7)), nt = nw(ws0);
  ok(L.goalAt(ix5.goals, L.addDays(ws0, -7), 4) === 3 && L.goalAt(ix5.goals, ws0, 4) === 4 && nl.n === nl.want(3) && nt.n === nt.want(4), '先週は前の回数（3回）、今週は新しい回数（4回）で数える（免除の日があれば、その分減らす）');
  ok(L.streakWeeks(ix5, pm, lastWs, s5.range.from, 4) === full, '回数を上げても、過去の連続は変わらない');
  g = api({ op: 'saveSettings', token: A, weekGoal: 3, weekGoalFrom: 'this' });
  ok(g.weekGoal === 3 && g.goalHist.length === 2 && g.goalHist[1].from === next && g.goalHist[1].goal === 2, '今週を元の回数（3回）に戻しても、来週からの予定は残る');
  g = api({ op: 'saveSettings', token: A, weekGoal: 3, weekGoalFrom: 'next' });
  ok(g.weekGoal === 3 && g.goalHist.length === 1, '予定をやめる（来週から今と同じ回数を保存）と、移り変わりも元どおり');
  ok(api({ op: 'saveSettings', token: MG21, weekGoal: 2 }).error === 'forbidden', '目標回数を変えられるのは管理者だけ');
  // ---- 操作の記録：シート全体を読まずに書き足す ----
  const logSh = gas.sheet('操作履歴');
  let full0 = 0; const orig = logSh.getDataRange.bind(logSh);
  logSh.getDataRange = () => { full0++; return orig(); };
  const nLog = logSh.getLastRow();
  const ce = api({ op: 'clientError', message: 'v2.21 append test', src: 'app.js', line: 1, page: '#home', version: '2.21.0', device: 'cccccccccccccccc' });
  logSh.getDataRange = orig;
  const lastRow = logSh.data[logSh.getLastRow() - 1];
  ok(ce.logged && full0 === 0 && logSh.getLastRow() === nLog + 1 && lastRow.join('|').includes('v2.21 append test'), '操作の記録は、シート全体を読まずに最後の行へ足す');
  // 1年より前の分を別のシートへ
  const lh = logSh.data[0];
  const old1 = lh.map((h) => (h === '日時' ? '2024-01-05 10:00:00' : h === '操作' ? '古い操作1' : ''));
  const old2 = lh.map((h) => (h === '日時' ? '2024-03-05 10:00:00' : h === '操作' ? '=古い操作2' : ''));
  logSh.data.splice(1, 0, old1, old2);
  const before = logSh.getLastRow();
  gas.sheet('設定').data.forEach((r) => { if (r[0] === 'logArchiveOn') r[1] = '2000-01'; }); // 今月はまだ整理していないことにする
  gas.run('onEdit', { range: { getSheet: () => ({ getName: () => '設定' }) } }); // 手で直したときと同じ（シートのキャッシュを忘れさせる）
  gas.run('withReq', (f) => f.archiveLogs_());
  const arc = gas.sheet('操作履歴（古い分）');
  ok(arc && arc.data.length >= 3 && arc.data.some((r) => r.includes('古い操作1')) && arc.data.some((r) => r.includes('=古い操作2')) && logSh.getLastRow() === before - 2 && !logSh.data.some((r) => r.includes('古い操作1')), '1年より前の操作の記録は「操作履歴（古い分）」へ移す（記号で始まる文もそのまま）');
  ok(api({ op: 'logs', token: A }).logs[0].detail.includes('v2.21 append test') || api({ op: 'logs', token: A }).logs.some((x) => x.detail.includes('v2.21 append test')), '管理者の操作履歴の画面は今までどおり');
  // ---- バックアップ ----
  const b1 = gas.run('withReq', (f) => f.backupNow_(today));
  const book = gas.books[gas.props.getProperty('BACKUP_ID')];
  const tab = book && gas.run('withReq', (f) => f.readBackupTab_(book.getSheetByName(today)));
  const recRows = gas.sheet('実施記録').data.slice(1).filter((r) => r.some((v) => v !== '' && v !== undefined)).length;
  ok(book && book.getSheetByName('説明') && tab && tab['実施記録'] && tab['実施記録'].rows.length === recRows && !tab['ログイン'] && tab['部員設定'], 'バックアップ：別のスプレッドシートの日付のタブに、ログイン以外の全シートを写す（' + b1.tables + 'シート）');
  ok(!tab['動画のサムネイル'] && !tab['アイコン写真'] && tab['動画'], 'バックアップに画像（動画のサムネイル・アイコンの写真）は写さない（大きくて重くなるため）。動画の一覧は写す');
  const keep = JSON.stringify(gas.sheet('実施記録').data.slice(0, recRows + 1));
  gas.sheet('実施記録').data.splice(1); // まちがえて全部消した
  const rs = gas.run('withReq', (f) => f.restoreBackup_(today, ['実施記録']));
  ok(rs.restored.join() === '実施記録' && JSON.stringify(gas.sheet('実施記録').data.slice(0, recRows + 1)) === keep && book.getSheetByName(today + ' 戻す前'), 'バックアップから戻せる（戻す前の状態も「戻す前」のタブに残す）');
  gas.forget(); gas.props.setProperty('DV', 'test2-' + Date.now());
  ok(api({ op: 'state' }).records.length === s4.records.length, '戻したあとも画面の記録は同じ');
  { // D-005：古い版のバックアップ（「部員設定」に「アイコン」列が無い・今は無い列がある）から戻しても止まらない
    const bk = book.getSheetByName(today).data;
    const i0 = bk.findIndex((r) => r[0] === '■' && r[1] === '部員設定');
    const n0 = +bk[i0][2], hd = bk[i0 + 1], ci = hd.indexOf('アイコン'), ni = hd.indexOf('名前（メモ）') >= 0 ? hd.indexOf('名前（メモ）') : 1;
    const names0 = bk.slice(i0 + 2, i0 + 2 + n0).map((r) => r[ni]);
    for (let i = i0 + 1; i <= i0 + 1 + n0; i++) { bk[i].splice(ci, 1); bk[i].splice(bk[i].length, 0, i === i0 + 1 ? 'むかしの列' : 'old-' + (i - i0)); }
    const rs2 = gas.run('withReq', (f) => f.restoreBackup_(today, ['部員設定']));
    gas.forget(); gas.props.setProperty('DV', 'test3-' + Date.now());
    const ph = gas.sheet('部員設定').data[0].filter(Boolean);
    const st5 = api({ op: 'state', token: A });
    ok(rs2.restored.join() === '部員設定' && st5.ok && ph.includes('アイコン') && ph.includes('むかしの列') && ph.indexOf('むかしの列') > ph.indexOf('アイコン'), '古い版のバックアップから戻しても止まらない（今の列は残り、バックアップにしか無い列は右に残る）：' + (st5.ok ? 'ok' : st5.message));
    const rowsNow = gas.sheet('部員設定').data.slice(1, 1 + n0), hn = gas.sheet('部員設定').data[0];
    ok(rowsNow.map((r) => r[hn.indexOf(hd[ni] === undefined ? '名前（メモ）' : hd[ni])]).join() === names0.join() && rowsNow.every((r) => (r[hn.indexOf('アイコン')] || '') === ''), '中身は見出しの名前で合わせて戻る（バックアップに無い列は空）');
  }
  // 1時間ごとの処理で毎週取り、2か月より古いタブは消える
  gas.props.setProperty('BACKUP_LAST', today);
  for (let i = 0; i < 10; i++) { gas.shiftDays(8); gas.run('pushHourly'); }
  const now10 = gas.run('today_');
  const tabs = book.getSheets().map((sh) => sh.getName()).filter((n) => /^\d{4}-\d{2}-\d{2}/.test(n));
  ok(tabs.length >= 7 && tabs.length <= 9 && tabs.every((n) => n.slice(0, 10) >= L.addDays(now10, -62)) && tabs.includes(now10), '毎週1回取り、2か月より古いタブは自動で消える（いま' + tabs.length + 'つ）');
  gas.shiftDays(-80);
  gas.forget();
}

section('2回目以降・保存と読み込み');
const reqs = gas.stats.writes;
api({ op: 'state' }); api({ op: 'state' });
ok(gas.stats.writes === reqs, '変化が無ければ、読むだけのリクエストでは何も書かない');
const res2 = gas.run('setup');
ok(res2 === 'ok' && gas.sheet('旧_部員（v1）') && !gas.sheet('旧_部員（v1）2'), '初期設定は何度実行しても壊れない（移行も1回だけ）');
const pin2 = gas.run('registerAdmin_', '長谷川 湊');
ok(/^\d{6}$/.test(pin2) && api({ op: 'state' }).staff.some((s) => s.name === '長谷川 湊'), 'スプレッドシートのメニューから名簿にいる人を管理者にできる');

section('同じ名前の関数（あとの方が前の方を上書きしてしまう）');
for (const f of ['app.js', 'logic.js', 'sw.js', 'gas/Code.gs']) {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', f), 'utf8');
  const seen = {}, dup = [];
  src.split('\n').forEach((line) => { const mm = line.match(/^(\s*)(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(/); if (mm) { const k = mm[1].length + ':' + mm[2]; if (seen[k]) dup.push(mm[2]); seen[k] = 1; } });
  ok(!dup.length, f + '：同じ名前の関数がない' + (dup.length ? '（' + dup.join('、') + '）' : ''));
}
{ // ボタンの動き（data-act）の名前が2つあると、あとの方だけが動く
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'app.js'), 'utf8');
  const seen = {}, dup = [];
  src.split('\n').forEach((line) => { const mm = line.match(/^    '([a-z0-9-]+)':/); if (mm) { if (seen[mm[1]]) dup.push(mm[1]); seen[mm[1]] = 1; } });
  ok(!dup.length, 'app.js：ボタンの動きの名前（data-act）が重なっていない' + (dup.length ? '（' + dup.join('、') + '）' : ''));
}

section('在籍を外すと、その人の通知の宛先も消える（A-006）');
{
  const nm = api({ op: 'saveMember', token: A, member: { name: '通知 外子', grade: '1年', position: 'HO' } });
  const NID = nm.member && nm.member.id;
  const EPX = 'https://fcm.googleapis.com/fcm/send/a006-active:APA91b-test';
  ok(nm.ok && api({ op: 'pushRegister', sub: { endpoint: EPX }, memberId: NID, kinds: ['goal'] }).ok && gas.sheet('通知の宛先').data.some((row) => row.includes(EPX)), '通知をオンにする');
  const others = gas.sheet('通知の宛先').data.length - 1;
  ok(api({ op: 'setMemberActive', token: A, id: NID, active: false }).ok && !gas.sheet('通知の宛先').data.some((row) => row.includes(EPX)), '在籍を外すと、その人の通知の宛先も消える');
  ok(gas.sheet('通知の宛先').data.length - 1 === others - 1, 'ほかの人の通知の宛先は残る');
}
section('会計アプリの名簿が読めないあいだ、名簿の書き換えは理由がわかる文で断る（F-026）');
{
  api({ op: 'state', token: A });
  const head = gas.masterSheet().data[0], k = head.indexOf('名前');
  head[k] = '氏名'; gas.forget(); gas.libCache.clear();
  const st = api({ op: 'state', token: A });
  const sv = api({ op: 'saveMember', token: A, member: { id: id['村上 樹'], grade: '2年' } });
  ok(st.ok && st.rosterDown, '読み込みは動き、管理者にお知らせが出る');
  ok(!sv.ok && sv.error === 'roster' && /名前|名簿|列/.test(sv.message || ''), '名簿の書き換え（学年など）は、理由がわかる文で断る：' + (sv.message || sv.error));
  head[k] = '名前'; gas.forget(); gas.libCache.clear();
  ok(!api({ op: 'state', token: A }).rosterDown && api({ op: 'saveMember', token: A, member: { id: id['村上 樹'], grade: '3年' } }).ok, '元に戻すと、お知らせが消えて書き換えもできる');
}
section('本番では1時間ごとの処理を入れる（F-006）');
{
  gas.push.triggers.length = 0; gas.forget(); gas.run('withReq', (f) => f.ensureHourly_());
  ok(gas.push.triggers.some((t) => t.getHandlerFunction() === 'pushHourly'), '本番は、トリガーが無ければリクエストのついでに入れ直す（今までどおり）');
}
section('バックアップのファイルがいっぱいになっても止まらない・取れなければ知らせる（F-014）');
{
  const bk = gas.run('withReq', (f) => f.backupBook_(false));
  const tabs = () => bk.getSheets().map((s) => s.getName()).filter((n) => /^\d{4}-\d{2}-\d{2}/.test(n)).sort();
  const cells = () => bk.getSheets().reduce((a, s) => a + s.getMaxRows() * s.getMaxColumns(), 0);
  // 古い日付のタブを3つ用意する
  const td = api({ op: 'state' }).today, dd = (k) => L.addDays(td, -k);
  bk.getSheets().filter((s) => /^\d{4}-\d{2}-\d{2}/.test(s.getName())).forEach((s) => bk.deleteSheet(s)); // 前のテストのタブは片づける
  [dd(21), dd(14), dd(7)].forEach((d) => gas.run('withReq', (f) => f.backupNow_(d)));
  const before = tabs(), c0 = cells(), one = c0 / bk.getSheets().length;
  gas.setBackupMaxCells(Math.floor(c0 + one * 0.5)); // 新しいタブを1つ足すと上限を超える
  const r = gas.run('withReq', (f) => f.backupNow_(td));
  const after = tabs();
  ok(r.name === td && after.includes(td) && !after.includes(dd(21)) && after.includes(dd(7)) && cells() <= Math.floor(c0 + one * 0.5), 'セルの上限に届きそうなら、古いタブから消して新しいバックアップを取る（' + before.join(',') + ' → ' + after.join(',') + '）');
  // どうしても入らない：毎週のバックアップは失敗を記録して、管理者に知らせる
  gas.setBackupMaxCells(100);
  gas.props.setProperty('BACKUP_LAST', '2000-01-01');
  const keep = tabs().join();
  const wb = gas.run('withReq', (f) => f.weeklyBackup_());
  const st = api({ op: 'state', token: A });
  ok(tabs().join() === keep, 'どうしても入らないときは、今あるバックアップを1つも消さない');
  ok(wb === null && st.backupErr && /入りきりません/.test(st.backupErr.msg) && st.backup && st.backup.err, 'バックアップが取れないと、管理者のホームと設定に出る（黙って止まらない）');
  // 戻す前の写しが取れなくても、確かめたうえで戻せる
  const t0 = tabs()[tabs().length - 1];
  const rs1 = (() => { try { gas.run('withReq', (f) => f.restoreBackup_(t0, ['実施記録'])); return 'ok'; } catch (x) { return x.code || x.message; } })();
  const rs2 = gas.run('withReq', (f) => f.restoreBackup_(t0, ['実施記録'], { noSafe: true }));
  ok(rs1 === 'no_safe' && rs2.restored.join() === '実施記録' && rs2.safe === '', '戻す前の写しが取れないときは、まず止まり（no_safe）、確かめたうえでなら写しなしで戻せる');
  // 入るようになれば、次のバックアップで知らせが消える
  gas.setBackupMaxCells(9000000);
  gas.props.setProperty('BACKUP_LAST', '2000-01-01');
  gas.run('withReq', (f) => f.weeklyBackup_());
  ok(!api({ op: 'state', token: A }).backupErr, '次に取れたら、知らせは自動で消える');
}
section('進級が途中で止まったとき（A-014）');
// ほかのテストに影響しないよう、最後のほうで（学年・在籍が変わるため）
(function () {
  const lib = gas.KurfcRoster, orig = lib.update;
  const failAt = (k) => { let c = 0; lib.update = function () { c++; if (c === k) throw new Error('名簿をほかの人が保存中です。少し待ってからもう一度試してください。'); return orig.apply(this, arguments); }; };
  const restore = () => { lib.update = orig; };
  const NEXT = { '1年': '2年', '2年': '3年', '3年': '4年', 'M1': 'M2' };
  const snap = () => { const st = api({ op: 'state', token: A }); const o = {}; st.members.forEach((m) => { o[m.id] = { grade: m.grade, active: m.active, name: m.name }; }); return { st: st, g: o }; };
  const sigOf = (st) => st.members.filter((m) => m.active).sort((x, y) => (x.id < y.id ? -1 : 1)).map((m) => m.id + ':' + (m.grade || '')).join(',');
  let b = snap();
  const list = b.st.members.filter((m) => m.active).sort((x, y) => (x.id < y.id ? -1 : 1));
  const ups = list.filter((m) => NEXT[m.grade]);
  const gradOne = list.find((m) => m.grade === '4年' && m.name !== '橋本 侑青' && !m.finance);
  const choice = {}; if (gradOne) choice[gradOne.id] = 'grad';
  ok(ups.length >= 5, '（準備）上がる人が5人以上いる');
  failAt(3);
  let r = api({ op: 'promote', token: A, sig: sigOf(b.st), choice: choice });
  restore();
  ok(r.error === 'promo_partial' && /2人まで済み/.test(r.message) && /続きを進める/.test(r.message), '3人目で名簿の書き込みが失敗すると、どこまで済んだかを知らせて止まる');
  let a = snap();
  const changed = list.filter((m) => a.g[m.id].grade !== m.grade || a.g[m.id].active !== m.active);
  ok(changed.length === 2, '止まった時点で変わっているのは、済んだ2人だけ');
  ok(a.st.promoPending && a.st.promoPending.done === 2 && a.st.promoPending.left.length === a.st.promoPending.total - 2 && /保存中/.test(a.st.promoPending.err), '管理者の画面に「途中で止まった進級」（済み・残り・原因）を返す');
  ok(!api({ op: 'state', token: LD }).promoPending, '管理者以外には返さない');
  ok(api({ op: 'logs', token: A, limit: 5 }).logs.some((x) => x.action === '進級' && /途中で止まった/.test(x.detail)), '操作履歴に「途中で止まった」を残す');
  r = api({ op: 'promote', token: A, sig: sigOf(a.st), choice: {} });
  ok(r.error === 'promo_pending', '開き直して最初から進級しようとしても、続きが残っているあいだは断る（2学年上がらない）');
  ok(api({ op: 'promote', token: LD, resume: true }).ok !== true && api({ op: 'promote', token: LD, discard: true }).ok !== true, '管理者以外は続きを進めたり、やめたりできない');
  // 止まっているあいだに、会計アプリで残りの1人の学年が直された
  const leftUp = ups.find((m) => a.g[m.id].grade === m.grade && m.id !== (gradOne && gradOne.id));
  gas.accountingEdit((sh) => { const k = sh.data.findIndex((x) => x[0] === leftUp.name); sh.data[k][col('学年')] = NEXT[leftUp.grade]; });
  r = api({ op: 'promote', token: A, resume: true });
  ok(r.ok && r.resumed && r.skipped.indexOf(leftUp.name) >= 0, '続きを進めると、そのあいだに学年が変わっていた人は飛ばして知らせる');
  a = snap();
  ok(ups.every((m) => a.g[m.id].grade === NEXT[m.grade]), '全員ちょうど1学年だけ上がる（済んだ人がもう一度上がらない）');
  ok(!gradOne || (a.g[gradOne.id].active === false && a.g[gradOne.id].grade === '4年'), '「卒業」の人も続きで在籍が外れる');
  ok(!a.st.promoPending, '終わると「途中で止まった進級」は消える');
  ok(api({ op: 'logs', token: A, limit: 5 }).logs.some((x) => x.action === '進級' && /（続き）/.test(x.detail) && /飛ばした 1人/.test(x.detail)), '操作履歴に続きの結果を残す');
  ok(api({ op: 'promote', token: A, resume: true }).error === 'changed', '続きが無いのに「続きを進める」を押しても何もしない');
  // もう一度止めて、こんどは「続きをやめる」
  b = snap();
  failAt(1);
  r = api({ op: 'promote', token: A, sig: sigOf(b.st), choice: {} });
  restore();
  ok(r.error === 'promo_partial' && /0人まで済み/.test(r.message), '1人目で失敗しても続きが残る');
  r = api({ op: 'promote', token: A, discard: true });
  a = snap();
  ok(r.ok && !a.st.promoPending && Object.keys(b.g).every((id) => a.g[id].grade === b.g[id].grade), '「続きをやめる」で続きを消す（学年は変わらない）');
  ok(api({ op: 'logs', token: A, limit: 5 }).logs.some((x) => x.action === '進級' && /続きをやめた/.test(x.detail)), '操作履歴に「続きをやめた」を残す');
  // 全員「そのまま」なら、名簿を書かないので続きも残らない
  b = snap();
  const allStay = {}; b.st.members.filter((m) => m.active).forEach((m) => { allStay[m.id] = 'stay'; });
  r = api({ op: 'promote', token: A, sig: sigOf(b.st), choice: allStay });
  ok(r.ok && r.up === 0 && !api({ op: 'state', token: A }).promoPending, '全員「そのまま」なら何も残らない');
})();

section('途中で失敗しても一部だけ書かない（A-019）');
{
  const st = api({ op: 'state', token: A });
  const act = st.members.filter((m) => m.active && m.player);
  const D = st.today, D1 = L.addDays(D, -1);
  // 体重のまとめ入力：見つからない人が混ざっていたら、だれの体重も変えない
  const p1 = act[0], p2 = act[1];
  let r = api({ op: 'saveBody', token: A, rows: [{ memberId: p1.id, date: D, weight: 60 }] });
  ok(r.ok, '（準備）体重を入れられる');
  r = api({ op: 'saveBody', token: A, rows: [{ memberId: p1.id, date: D, weight: 99 }, { memberId: p2.id, date: D, weight: 70 }, { memberId: 'M9999', date: D, weight: 80 }] });
  const bodyOf = (mid) => api({ op: 'state', token: A }).body.filter((b) => b[1] === mid && b[2] === D).map((b) => b[3]);
  ok(r.error === 'not_found' && /M9999/.test(r.message) && /だれの体重も変えていません/.test(r.message), '名簿に見つからない人が混ざっていると、見つからない人を知らせて止まる');
  ok(bodyOf(p1.id).join() === '60' && bodyOf(p2.id).length === 0, 'そのとき、前の行の人の体重も変わっていない（上書きも追加もしない）');
  // 記録の取り消し：ゴミ箱に写したあと、記録を消す所で失敗 → 送り直してもゴミ箱は1件
  const trashN = () => gas.sheet('取り消した記録').data.length - 1;
  // 実施記録の行を消す所（deleteRow）を1回だけ失敗させる（ゴミ箱に写したあと）
  const recSheet = gas.sheet('実施記録'), realDel = recSheet.deleteRow.bind(recSheet);
  let armed = false, tripped = 0;
  recSheet.deleteRow = function (n) { if (armed) { armed = false; tripped++; throw new Error('Service Spreadsheets failed while accessing document'); } return realDel(n); };
  const arm = () => { armed = true; };
  const hasRec = (mid, d) => api({ op: 'state', token: A }).records.some((x) => x[0] === mid && x[1] === d);
  ok(api({ op: 'saveRecords', token: A, date: D1, items: [{ memberId: p2.id, done: true }] }).ok && hasRec(p2.id, D1), '（準備）記録を付けられる');
  let t0 = trashN();
  arm();
  r = api0({ op: 'saveRecords', token: A, date: D1, items: [{ memberId: p2.id, done: false }] });
  ok(tripped === 1 && r.ok !== true && trashN() === t0 + 1 && hasRec(p2.id, D1), '（再現）ゴミ箱に写したあと、記録を消す所で失敗すると、記録は残る');
  r = api({ op: 'saveRecords', token: A, date: D1, items: [{ memberId: p2.id, done: false }] });
  ok(r.ok && r.removed === 1 && !hasRec(p2.id, D1), '送り直すと、記録は消える');
  ok(trashN() === t0 + 1, 'ゴミ箱には同じ記録が2件たまらない（1件のまま）');
  // 管理者の「記録の削除」も同じ
  api({ op: 'saveRecords', token: A, date: D1, items: [{ memberId: p1.id, done: true }] });
  t0 = trashN();
  arm();
  r = api0({ op: 'deleteRecord', token: A, date: D1, memberId: p1.id });
  ok(tripped === 2 && r.ok !== true, '（再現）記録の削除でも、途中で失敗させる');
  r = api({ op: 'deleteRecord', token: A, date: D1, memberId: p1.id });
  ok(r.ok && !hasRec(p1.id, D1) && trashN() === t0 + 1, '記録の削除も、送り直すと消えて、ゴミ箱は1件のまま');
  recSheet.deleteRow = realDel;
  // ゴミ箱から戻して、もう一度取り消したときは、新しく写す（戻した写しは数えない）
  const tr = api({ op: 'trash', token: A }).trash.find((x) => x.memberId === p1.id && x.date === D1);
  ok(tr && api({ op: 'restoreRecord', token: A, id: tr.id }).ok && hasRec(p1.id, D1), '（準備）ゴミ箱から戻せる');
  t0 = trashN();
  r = api({ op: 'deleteRecord', token: A, date: D1, memberId: p1.id });
  ok(r.ok && trashN() === t0 + 1, '戻した記録をもう一度消すと、ゴミ箱に新しく写る');
}
section('途中で入った人・在籍を戻した人の週の目標（D-001・D-002・D-009）');
{
  // 開始日が空の人は、部で最初に記録した日の週から数える（使い始める前の週を「届かず」にしない）
  const stL = { members: [{ id: 'A', player: true, active: true, start: '', left: '' }, { id: 'B', player: true, active: true, start: '2026-11-02', left: '' }],
    records: [['A', '2026-11-12', 1, 0], ['A', '2026-11-13', 1, 0], ['A', '2026-11-14', 1, 0]], menus: [], exempts: [], life: { A: [3, '2026-11-12'] } };
  const ix = L.buildIndex(stL);
  const wa = L.goalWeeks(ix, stL.members[0], '2026-11-01', '2026-11-30', '2026-11-27').map((w) => w.from);
  const wb = L.goalWeeks(ix, stL.members[1], '2026-11-01', '2026-11-30', '2026-11-27').map((w) => w.from);
  ok(ix.teamStart === '2026-11-12' && wa[0] === '2026-11-09' && wa.indexOf('2026-11-02') < 0, '開始日が空の人は、部の最初の記録（11/12）より前の週（11/2の週）を数えない');
  ok(wb[0] === '2026-11-02', '開始日を入れた人は、今までどおりその日から数える');
  // アプリで追加・貼り付けで追加した人は、今日が開始日
  const t0 = api({ op: 'state', token: A }).today;
  let r = api({ op: 'saveMember', token: A, member: { name: '途中 入部', grade: '1年', position: 'PR', mode: 'self' } });
  ok(r.ok && r.member.start === t0, 'アプリで部員を追加すると、開始日は今日（入れなければ）');
  r = api({ op: 'saveMember', token: A, member: { name: '途中 二郎', grade: '1年', position: 'HO', mode: 'self', start: '2026-10-01' } });
  ok(r.ok && r.member.start === '2026-10-01', '開始日を入れて追加すれば、その日');
  r = api({ op: 'importMembers', token: A, rows: [{ name: '途中 三郎', position: 'LO', mode: 'leader' }] });
  const mem = (n) => api({ op: 'state', token: A }).members.find((x) => x.name === n);
  ok(r.ok && mem('途中 三郎') && mem('途中 三郎').start === t0, '一覧の貼り付けで足した人も、開始日は今日');
  // 在籍を外して、10日後に戻す（アプリ）：離れていた期間は「在籍なし」の免除
  const who = mem('途中 入部');
  ok(api({ op: 'setMemberActive', token: A, id: who.id, active: false }).ok, '（準備）在籍を外す');
  gas.setToday(L.addDays(t0, 10));
  r = api({ op: 'setMemberActive', token: A, id: who.id, active: true });
  let st = api({ op: 'state', token: A });
  let ex = st.exempts.filter((e) => e.memberId === who.id && e.reason === '在籍なし');
  ok(r.ok && ex.length === 1 && ex[0].from === t0 && ex[0].to === L.addDays(t0, 9), '在籍を戻すと、離れていた期間（外した日〜昨日）が免除「在籍なし」になる');
  ok(!st.members.find((x) => x.id === who.id).left, '戻すと退部日は消える');
  ok(api({ op: 'logs', token: A, limit: 3 }).logs.some((x) => x.action === '部員を戻す' && /在籍なし/.test(x.detail)), '操作履歴に、免除にした期間を残す');
  // 同じ日に外して戻したときは、免除を作らない
  api({ op: 'setMemberActive', token: A, id: who.id, active: false });
  api({ op: 'setMemberActive', token: A, id: who.id, active: true });
  ok(api({ op: 'state', token: A }).exempts.filter((e) => e.memberId === who.id && e.reason === '在籍なし').length === 1, '同じ日に外して戻したときは、免除を増やさない');
  // 会計アプリで外して、戻す
  const t1 = L.addDays(t0, 10);
  const two = mem('途中 三郎');
  // 来週のメニュー（全員が対象）を作っておく
  const nd = L.addDays(t1, 10); // 戻した日（t1+7）よりあとのメニュー
  const mr = api({ op: 'saveMenu', token: A, menu: { date: nd, group: 'ALL', positions: [], title: '在籍の確かめ', content: 'スクワット' } });
  const tgt = () => (api({ op: 'state', token: A, from: nd, to: nd }).menus.find((x) => x.title === '在籍の確かめ') || {}).targets || [];
  ok(mr.ok && tgt().indexOf(two.id) >= 0, '（準備）来週のメニューの対象に入っている');
  gas.accountingEdit((sh) => { const k = sh.data.findIndex((x) => x[0] === '途中 三郎'); sh.data[k][3] = false; });
  ok(tgt().indexOf(two.id) < 0, '会計アプリで在籍を外すと、今日以降のメニューの対象から外れる（D-009）');
  gas.setToday(L.addDays(t1, 7));
  gas.accountingEdit((sh) => { const k = sh.data.findIndex((x) => x[0] === '途中 三郎'); sh.data[k][3] = true; });
  st = api({ op: 'state', token: A });
  ex = st.exempts.filter((e) => e.memberId === two.id && e.reason === '在籍なし');
  ok(ex.length === 1 && ex[0].from === t1 && ex[0].to === L.addDays(t1, 6), '会計アプリで戻しても、離れていた期間が免除「在籍なし」になる');
  ok(tgt().indexOf(two.id) >= 0, '会計アプリで戻すと、今日以降のメニューの対象に戻る（D-009）');
  // 離れていた週は「届かず」にならない
  const ix2 = L.buildIndex(st), m2 = st.members.find((x) => x.id === two.id);
  const gw = L.goalWeeks(ix2, m2, t1, L.addDays(t1, 6), st.today);
  ok(gw.every((w) => w.exempt || w.ok !== false || w.from < t1), '離れていた週は、免除として数え、「届かず」にしない');
  gas.setToday(t0);
}
section('集計を始める日（12月から：それより前の記録は数えない・週の目標は次の月曜の週から）');
{
  const s0 = api({ op: 'state', token: A }), t0 = s0.today;
  const ws0 = L.weekStart(t0), cf = L.addDays(ws0, 1); // 今週の火曜
  const p = s0.members.find((x) => x.player && x.active && x.name === '前田 剛') || s0.members.find((x) => x.player && x.active);
  gas.setToday(L.addDays(cf, 8)); // 来週の水曜
  const days = [L.addDays(cf, -3), L.addDays(cf, -1), cf, L.addDays(cf, 1), L.addDays(cf, 7)];
  days.forEach((d) => api({ op: 'saveRecords', token: A, date: d, items: [{ memberId: p.id, done: true }] }));
  const lifeBefore = api({ op: 'state', token: A }).life[p.id][0];
  ok(api({ op: 'saveSettings', token: M1, countFrom: cf }).ok !== true, 'マネージャーは集計を始める日を変えられない');
  ok(api({ op: 'saveSettings', token: A, countFrom: '2026-13-40' }).error === 'bad_date', '正しくない日付は断る');
  let r = api({ op: 'saveSettings', token: A, countFrom: cf });
  let st = api({ op: 'state', token: A });
  ok(r.ok && r.countFrom === cf && st.countFrom === cf, '管理者が集計を始める日を決められる（state に入る）');
  const preN = Object.keys(st.life).length ? lifeBefore - st.life[p.id][0] : 0;
  ok(preN >= 2 && st.life[p.id][1] >= cf, '通算（life）は、集計を始める日より前の記録を数えない（' + preN + '件を外す）');
  const ix = L.buildIndex(st), pm = st.members.find((x) => x.id === p.id);
  ok(ix.from === cf && ix.goalFrom === L.addDays(ws0, 7), '週の目標は、集計を始める日のあとの最初の月曜の週から（火曜なら次の週）');
  ok(L.cellState(ix, pm, L.addDays(cf, -1), st.today) === 'pre' && L.cellState(ix, pm, cf, st.today) === 'done', '集計の前の記録は「pre」（薄く出す）、あとは「done」');
  const ms = L.memberStats(ix, pm, L.addDays(cf, -7), st.today, st.today);
  const want = st.records.filter((x) => x[0] === p.id && +x[2] === 1 && x[1] >= cf && x[1] <= st.today).length;
  const all = st.records.filter((x) => x[0] === p.id && +x[2] === 1 && x[1] >= L.addDays(cf, -7) && x[1] <= st.today).length;
  ok(ms.done === want && all - want >= 2, '回数は集計を始める日からだけ数える（' + ms.done + '回。前の' + (all - want) + '回は数えない）');
  const ps = L.periodStats(st, ix, L.addDays(cf, -7), st.today, st.today, { goal: 3 });
  ok(ps.rows.find((x) => x.id === p.id).done === want, 'ランキング（期間の集計）も、集計の前は数えない');
  const gw = L.goalWeeks(ix, pm, L.addDays(cf, -7), st.today, st.today, 3).map((w) => w.from);
  ok(gw.every((w) => w >= ix.goalFrom) && gw.indexOf(ws0) < 0, '集計を始める日を含む週（火曜始まり）は、週の目標に数えない');
  ok(L.weekNeed(ix, pm, ws0, 3).pre === true && L.weekNeed(ix, pm, ix.goalFrom, 3).need > 0, 'その週は「週の目標の前」（need 0・pre）、次の週からふつうに数える');
  const wsS = gas.run('withReq', (f) => f.weekStatus_({ id: p.id }, ws0));
  ok(wsS.need === 0, 'サーバーも、その週は「今週あと○回」の対象にしない');
  ok(api({ op: 'logs', token: A, limit: 3 }).logs.some((x) => x.action === '集計を始める日'), '操作履歴に残す');
  r = api({ op: 'saveSettings', token: A, countFrom: '' });
  st = api({ op: 'state', token: A });
  ok(r.ok && !st.countFrom && st.life[p.id][0] === lifeBefore, '空にすると、はじめの記録から数えるのに戻る（記録は消えていない）');
  gas.setToday(t0);
}
section('部員向けの作り置きに古い中身が新しい印で入らない（D-004）');
{
  const st0 = api({ op: 'state', token: A }), today = st0.today;
  const who = st0.members.find((x) => x.player && x.active && !st0.records.some((r) => r[0] === x.id && r[1] === today));
  const seen = (st) => st.records.some((r) => r[0] === who.id && r[1] === today && +r[2] === 1);
  api0({ op: 'state' }); // ログインなし（作り置きを使う）を温めておく
  // 部員の読み込みのちょうど途中（印を読むところ）で、別の人が「記録を書く→表の印→DV」を終えた
  const rec = gas.sheet('実施記録'), head = rec.data[0];
  const row = head.map((h) => ({ '部員ID': who.id, '日付': today, '実施状況': '実施した', 'メニュー対象': 'いいえ', '記録者ID': 'M9999', '記録日時': today + ' 20:00:00' })[h] || '');
  let armed = true;
  const gp = gas.props.getProperties;
  gas.props.getProperties = function () {
    if (armed) { armed = false; rec.data.push(row); gas.cache.put('k:tg:records', 'race0001', 21600); gas.props.setProperty('DV', 'dvRACE01'); }
    return gp.apply(this, arguments);
  };
  const b = api0({ op: 'state' });
  gas.props.getProperties = gp;
  const c = api0({ op: 'state' });
  ok(!armed && seen(c), 'その途中に別の人が書いても、あとから開いた人には新しい記録が見える（古い中身が新しい印で残らない）');
  ok(seen(api0({ op: 'state', token: A })), '（幹部は毎回作るので、もちろん見える）');
  // スプレッドシートを手で直したとき（onEdit）も、作り置きを作り直す
  const before = seen(api0({ op: 'state' }));
  const k = rec.data.findIndex((r, i) => i > 0 && r[0] === who.id && r[1] === today);
  rec.data.splice(k, 1);
  gas.run('onEdit', { range: { getSheet: () => ({ getName: () => '実施記録' }) } });
  ok(before && !seen(api0({ op: 'state' })), 'スプレッドシートを手で直したら、ログインなしの画面にもすぐ出る（作り置きを作り直す）');
}
section('メニューは今日以降の日にだけ作る（A-011）');
{
  const t = api({ op: 'state', token: A }).today, y = L.addDays(t, -1), tm = L.addDays(t, 1);
  const mm = (o) => Object.assign({ group: 'ALL', title: 'A-011', content: 'スクワット', detail: '', note: '' }, o);
  let r = api({ op: 'saveMenu', token: A, menu: mm({ date: y }) });
  ok(r.error === 'past_date', '過ぎた日（昨日）には、メニューを作れない');
  r = api({ op: 'saveMenu', token: A, menu: mm({ date: t, title: 'A-011 今日' }) });
  ok(r.ok, '今日のメニューは作れる');
  const fut = api({ op: 'saveMenu', token: A, menu: mm({ date: tm, title: 'A-011 明日' }) });
  ok(fut.ok && api({ op: 'copyMenu', token: A, id: fut.menu.id, dates: [y, L.addDays(t, 2)] }).error === 'past_date', '過ぎた日にはコピーできない');
  ok(api({ op: 'saveMenu', token: A, menu: mm({ id: fut.menu.id, date: y, title: 'A-011 明日' }) }).error === 'past_date', '明日のメニューを過ぎた日へ動かすことはできない');
  // 過ぎた日のメニュー（作ったあとで日がたった）：名前や内容は直せるが、対象（グループ）は変えられない
  gas.setToday(L.addDays(t, 3));
  ok(api({ op: 'saveMenu', token: A, menu: mm({ id: fut.menu.id, date: tm, title: 'A-011 明日（直した）' }) }).ok, '過ぎた日のメニューも、名前や内容は直せる');
  ok(api({ op: 'saveMenu', token: A, menu: mm({ id: fut.menu.id, date: tm, group: 'FW', title: 'A-011 明日（直した）' }) }).error === 'past_date', '過ぎた日のメニューの対象（グループ）は変えられない');
  gas.setToday(t);
}
section('版のちがい（F-004・F-005・F-008）');
{
  ok(L.newerVersion('2.27.3-t12', '2.27.3-t11') && L.newerVersion('2.28.0', '2.27.9') && L.newerVersion('2.27.10', '2.27.9'), '版の比べ方：数字のかたまりを数として比べる（2.27.10 は 2.27.9 より新しい）');
  ok(!L.newerVersion('2.27.3', '2.27.3') && !L.newerVersion('2.27.2', '2.27.3') && !L.newerVersion('', '2.27.3'), '同じ版・古い版・空のときは「新しい」としない');
  const sv = gas.props.getProperty('SCHEMA');
  ok(sv === '21', 'シートの形の版が記録されている');
  gas.props.setProperty('SCHEMA', '99'); gas.forget();
  api({ op: 'state' });
  ok(gas.props.getProperty('SCHEMA') === '99', 'シートの形の版が、このコードより新しいときは、作り直さない（古い版のコードに戻したとき：F-004）');
  gas.props.setProperty('SCHEMA', '14'); gas.forget();
  api({ op: 'state' });
  ok(gas.props.getProperty('SCHEMA') === '21', 'シートの形の版が古いときは、いまの版に直す');
  { // 2.31.6-t1 の不具合の再現：列を足したのに版が古いままのシート（「動画」に「審議の理由」が無い）でも、版を上げてあれば列が足されて読める
    const d = gas.dump()['動画'], col = d[0].indexOf('審議の理由');
    if (col >= 0) d.forEach((r) => r.splice(col, 1));
    gas.props.setProperty('SCHEMA', '14'); gas.forget();
    const r0 = api({ op: 'state', token: A });
    ok(r0.ok !== false && !r0.error && gas.dump()['動画'][0].indexOf('審議の理由') >= 0, '前の版のシート（「審議の理由」の列が無い）でも、開くと列が足されて読める（2.31.6）：' + (r0.message || 'OK'));
  }
  // 知らせの TTL は受け箱（6時間）に合わせる
  const t = api({ op: 'state', token: A }).today;
  gas.push.sent.length = 0;
  const EPV = 'https://fcm.googleapis.com/fcm/send/ttl-test-' + Date.now();
  const plv = api({ op: 'state' }).members.find((m) => m.player && m.active);
  const rg = api({ op: 'pushRegister', sub: { endpoint: EPV }, memberId: plv.id, kinds: ['menu'] });
  const mr = api({ op: 'saveMenu', token: A, menu: { date: L.addDays(t, 1), group: 'ALL', title: 'TTL確認', content: 'x', detail: '', note: '' } });
  const sent = gas.push.sent.filter((r) => r.url === EPV);
  ok(rg.ok && mr.ok && sent.length === 1 && sent[0].headers.TTL === '21600', '知らせの有効期限（TTL）は、中身を置く受け箱と同じ6時間（F-008）');
  api({ op: 'pushUnregister', sub: { endpoint: EPV } });
}
section('シートのキャッシュ');
{
  // 1時間ごとの処理が覚え直したあとは、管理者の state もシートを読まない（名簿・ログインは別に覚えている）
  Object.keys(gas.cache._all).forEach((k) => { if (k.indexOf('t:') === 0) delete gas.cache._all[k]; });
  gas.run('warmTables_');
  const tw = api0({ op: 'state', token: A, timing: 1 })._t.reads;
  ok(tw.length > 5 && tw.every((x) => /:c$/.test(x) || /^(people|sessions):/.test(x)), '1時間ごとの処理が覚え直したあとは、シートを読まない（' + tw.join(' ') + '）');
  // 手で直したら（onEdit）、その表だけ読み直す
  gas.run('onEdit', { range: { getSheet: () => ({ getName: () => '設定' }) } });
  const te = api0({ op: 'state', token: A, timing: 1 })._t.reads;
  ok(te.some((x) => /^settings:\d/.test(x)) && te.filter((x) => !/:c$/.test(x) && !/^(people|sessions):/.test(x)).length === 1, '手で直した表だけ、シートから読み直す（' + te.join(' ') + '）');
}
section('監査Low③：記録・免除・通知（A-012・F-009・A-009・D-007）');
{
  // A-012：同じ印（rid）の送り直しは、1回目の結果を返す（押し直しても二重にできない）
  const fbRows = (t) => gas.sheet('要望・不具合').data.filter((x) => x.includes(t)).length;
  const fb = { op: 'feedback', token: A, kind: 'idea', text: 'A-012 のテスト', device: 'abcdefabcdefabcd', rid: 'a012a012a012a012' };
  const f1 = api(fb), f2 = api(fb);
  ok(f1.ok && f2.ok && f2.again === true && fbRows('A-012 のテスト') === 1, '同じ印で2回送っても1つだけ（2回目は1回目の結果を返す）');
  ok(api(Object.assign({}, fb, { rid: 'b012b012b012b012' })).ok && fbRows('A-012 のテスト') === 2, '印が違えば、もう1つ作る（わざと2回作るとき）');
  gas.cache.put('rid:c012c012c012c012', 'busy');
  ok(api(Object.assign({}, fb, { rid: 'c012c012c012c012' })).error === 'busy' && fbRows('A-012 のテスト') === 2, '1回目がまだ処理中なら「まだ処理しています」と返し、作らない');
  ok(api(Object.assign({}, fb, { text: '', rid: 'd012d012d012d012' })).ok === false && gas.cache.get('rid:d012d012d012d012') === null, '中身のまちがいで失敗したときは覚えない（直して送り直せる）');
  ok(api(Object.assign({}, fb, { rid: 'e012e012e012e012' })).ok && api(Object.assign({}, fb, { rid: 'e012e012e012e012' })).again && fbRows('A-012 のテスト') === 3, 'まちがいを直して送り直すと作る（1回だけ）');
  // F-009：通知の係が混んでいる（429）・障害（5xx）だけなら数えない。宛先が無い（404・410）・断られ続ける（400 など6回）と消す
  const st9 = api({ op: 'state', token: A });
  const p9 = st9.members.filter((m) => m.player && m.active)[2];
  const EP9 = 'https://fcm.googleapis.com/fcm/send/f009-device-0001';
  api({ op: 'pushRegister', sub: { endpoint: EP9 }, memberId: p9.id, kinds: ['milestone'] });
  const send9 = () => gas.run('withReq', (f) => f.sendPush_(f.pushTargets_('milestone').filter((r) => r.endpoint === EP9), () => ({ title: 't', body: 'b' })));
  const fail9 = () => { const sh = gas.sheet('通知の宛先'), h = sh.data[0], row = sh.data.find((x) => x.includes(EP9)); return row ? String(row[h.indexOf('失敗回数')] || '0') : null; };
  gas.push.respond = (q) => (q.url === EP9 ? 503 : 201); for (let i = 0; i < 8; i++) send9();
  const a503 = fail9();
  gas.push.respond = (q) => (q.url === EP9 ? 429 : 201); for (let i = 0; i < 8; i++) send9();
  ok(a503 === '0' && fail9() === '0', '混雑（429）・障害（503）で8回続けて送れなくても、数えずに宛先を残す（F-009）');
  gas.push.respond = (q) => (q.url === EP9 ? 400 : 201); for (let i = 0; i < 5; i++) send9();
  const a400 = fail9(); send9();
  ok(a400 === '5' && fail9() === null, '断られ続ける（400）と6回目で消す（今までどおり）');
  gas.push.respond = () => 201;
  // A-009：在籍していない日（退部後など）には、取り消した記録を戻せない
  const p8 = st9.members.filter((m) => m.player && m.active)[3], d8 = gas.run('today_');
  const MX9 = staffLogin(id['マネ 花子'], 'manager-a009-pin');
  api({ op: 'saveRecords', token: MX9, date: d8, items: [{ memberId: p8.id, done: true }] });
  api({ op: 'saveRecords', token: MX9, date: d8, items: [{ memberId: p8.id, done: false }] });
  const x8 = api({ op: 'trash', token: A }).trash.find((y) => y.memberId === p8.id && y.date === d8);
  api({ op: 'setMemberActive', token: A, id: p8.id, active: false });
  ok(x8 && api({ op: 'restoreRecord', token: A, id: x8.id }).error === 'not_roster', '在籍を外した人の、在籍していない日の記録は戻せない（A-009）');
  api({ op: 'setMemberActive', token: A, id: p8.id, active: true });
  ok(api({ op: 'restoreRecord', token: A, id: x8.id }).ok, '在籍に戻せば、戻せる');
  // D-007：月の途中で目標回数を変えたとき、月の見出しは「その月の週」の回数。称号は取った週の回数
  const zm = { id: 'Z1', name: 'Z', player: true, active: true, group: 'FW', position: 'PR', mode: 'self' };
  const zrec = [];
  for (let w = '2026-11-02'; w <= '2027-01-25'; w = L.addDays(w, 7)) [0, 1, 2, 3, 4].forEach((k) => zrec.push(['Z1', L.addDays(w, k), 1, 0, 'x']));
  const zst = { members: [zm], records: zrec, exempts: [], menus: [], goalHist: [{ from: '2000-01-01', goal: 3 }, { from: '2026-12-07', goal: 4 }, { from: '2027-01-18', goal: 5 }] };
  const zix = L.buildIndex(zst);
  const dec = L.periodStats(zst, zix, '2026-12-01', '2026-12-31', '2027-01-31', {}).team, jan = L.periodStats(zst, zix, '2027-01-01', '2027-01-31', '2027-01-31', {}).team;
  ok(dec.goal === 4 && dec.goalMax === 4, '12月（12/7の週から週4回）の見出しは週4回（以前は1日の週＝11月の回数の週3回）（D-007）：' + dec.goal + '〜' + dec.goalMax);
  ok(jan.goal === 4 && jan.goalMax === 5, '1月の途中（1/18の週）から週5回なら、見出しは「週4〜5回」：' + jan.goal + '〜' + jan.goalMax);
  const zp = L.personal(zix, zm, '2027-01-31', 5);
  ok(zp.earned.goal1 && zp.earnedGoal.goal1 === 3 && zp.earnedGoal.s4 === 3 && zp.earnedGoal.s8 === 4, '称号は、取った週の目標回数を覚える（初めての達成は週3回のとき・8週連続は週4回のとき）');
  ok(L.badgeList(zp.earnedGoal.goal1).find((b) => b.key === 'goal1').name === '週3回クリア', '称号の名前は、取った週の回数で出す（今が週5回でも「週3回クリア」）');
}

section('通知を押したときに開くページ（E-018）');
{
  // Service Worker（sw.js）を、まねした self の中で読み込んで、notifUrl を確かめる
  const fs = require('fs'), path = require('path'), vm = require('vm');
  const scope = 'https://kurfc-rugby.github.io/kintore/';
  const sb = { self: { registration: { scope: scope, active: null }, addEventListener: () => {}, clients: {} }, importScripts: () => {}, console: console, URL: URL };
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8'), sb);
  ok(sb.notifUrl('./#member/M001') === scope + '#member/M001' && sb.notifUrl('./#clips/queue') === scope + '#clips/queue', 'アプリの中のページは、そのまま開く');
  ok(sb.notifUrl(undefined) === scope && sb.notifUrl('') === scope, 'URL が無ければアプリのホーム');
  ok(['https://evil.example/x', '//evil.example/x', 'javascript:alert(1)', 'https://kurfc-rugby.github.io/kintore-evil/', 'https://kurfc-rugby.github.io/other/'].every((u) => sb.notifUrl(u) === scope), '外のページ・ほかのアプリ・javascript: は開かず、アプリのホームを開く');
}
section('版の数字がそろっている（F-024）');
{
  // 版の数字は7か所（index.html の ?v= 4か所・sw.js・app.js（src/app/00-core.js）・Code.gs）。1か所でも違うと、Service Worker が古い画面を出し続けることがある
  const fs = require('fs'), path = require('path'), rd = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const html = rd('index.html'), vs = [];
  (html.match(/\?v=[^"']+/g) || []).forEach((m) => vs.push(['index.html', m.slice(3)]));
  vs.push(['sw.js', (rd('sw.js').match(/const VERSION = '([^']+)'/) || [])[1]]);
  vs.push(['app.js', (rd('app.js').match(/const VERSION = '([^']+)'/) || [])[1]]);
  vs.push(['src/app/00-core.js', (rd('src/app/00-core.js').match(/const VERSION = '([^']+)'/) || [])[1]]);
  vs.push(['gas/Code.gs', (rd('gas/Code.gs').match(/const APP_VERSION = '([^']+)'/) || [])[1]]);
  const v0 = vs[vs.length - 1][1], bad = vs.filter((x) => x[1] !== v0);
  ok(vs.filter((x) => x[0] === 'index.html').length === 4, 'index.html の版の数字は4か所（style.css・config.js・logic.js・app.js）');
  ok(v0 && !bad.length, '版の数字がすべて ' + v0 + ' でそろっている' + (bad.length ? '：違う所 ' + bad.map((x) => x[0] + '=' + x[1]).join('・') : ''));
  ok(api({ op: 'ping' }).version === v0, 'サーバーが返す版も同じ');
}
section('種目の説明と「効く筋肉」の図（2.30.0・第7弾）');
{
  const fs = require('fs'), path = require('path'), cp = require('child_process');
  let okBuild = true;
  try { cp.execFileSync(process.execPath, [path.join(__dirname, 'exguide-build.js'), '--check'], { stdio: 'pipe' }); } catch (e) { okBuild = false; }
  ok(okBuild, 'media/exguide.json は dev/exguide/*.txt から作ったものと同じ（直すときは txt を直して node dev/exguide-build.js）');
  const items = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'media', 'exguide.json'), 'utf8')).items;
  const dict = new Set(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'media', 'exdict.json'), 'utf8')).items.map((x) => x.id));
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', '17-exdict.js'), 'utf8');
  const keys = (src.match(/const MUSCLES = \[([\s\S]*?)\];/) || ['', ''])[1].match(/\['([a-z_]+)'/g).map((x) => x.slice(2, -1));
  const bkeys = (fs.readFileSync(path.join(__dirname, 'exguide-build.js'), 'utf8').match(/const KEYS = \[([\s\S]*?)\];/) || ['', ''])[1].match(/'([a-z_]+)'/g).map((x) => x.slice(1, -1));
  ok(keys.length === 28 && JSON.stringify(keys) === JSON.stringify(bkeys), '筋肉のキー（28 か所）は、画面と作るスクリプトで同じ順');
  const ids = Object.keys(items), bad = ids.filter((id) => !dict.has(id) || !Object.keys(items[id].m).length || Object.keys(items[id].m).some((k) => keys.indexOf(k) < 0 || [1, 2].indexOf(items[id].m[k]) < 0) || !Object.values(items[id].m).includes(2) || items[id].s.length < 2);
  ok(ids.length >= 100 && !bad.length, '説明はどれも辞典の種目で、メインの筋肉とやり方がある（' + ids.length + '種目）' + (bad.length ? '：' + bad.slice(0, 5).join('、') : ''));
  const png = fs.readFileSync(path.join(__dirname, '..', 'muscle-map.png')), webp = fs.readFileSync(path.join(__dirname, '..', 'muscle-base.webp'));
  ok(png.readUInt32BE(16) === 1280 && png.readUInt32BE(20) === 1212 && webp.slice(0, 4).toString() === 'RIFF' && webp.length < 100000 && png.length < 40000, '図の2枚（土台 webp・筋肉の見分け png）は 1280×1212（2倍）で軽い（' + Math.round(webp.length / 1024) + 'KB・' + Math.round(png.length / 1024) + 'KB）');
  // 2.31.1：地図は dev/muscle-map-build.py で、もとの絵（dev/muscle-map/base-1x.webp）から作る。画面は ?v=2 で読む
  const base1 = path.join(__dirname, 'muscle-map', 'base-1x.webp'), mmb = path.join(__dirname, 'muscle-map-build.py');
  ok(fs.existsSync(base1) && fs.readFileSync(base1).slice(0, 4).toString() === 'RIFF' && fs.existsSync(mmb) && /muscle-base\.webp\?v=2/.test(src) && /muscle-map\.png\?v=2/.test(src),
    '図のもとの絵と作るスクリプトがあり、画面は新しい図（?v=2）を読む');
  const pyKeys = (fs.readFileSync(mmb, 'utf8').match(/^MUS = \[([\s\S]*?)\]/m) || ['', ''])[1].match(/'([a-z_]+)'/g).map((x) => x.slice(1, -1));
  ok(JSON.stringify(pyKeys) === JSON.stringify(keys), '筋肉のキー（28 か所）は、図を作るスクリプトでも同じ順（地図の値＝番号×9）');
}
section('種目辞典（2.29.0）：部の独自の約1000種目・名前のゆれ・メニューの種目');
{
  const fs = require('fs'), path = require('path'), cp = require('child_process');
  const file = path.join(__dirname, '..', 'media', 'exdict.json'), before = fs.readFileSync(file, 'utf8');
  cp.execFileSync(process.execPath, [path.join(__dirname, 'exdict-build.js')], { stdio: 'pipe' });
  ok(fs.readFileSync(file, 'utf8') === before, 'media/exdict.json は dev/exdict/*.txt から作ったものと同じ（直すときは txt を直して node dev/exdict-build.js）');
  const dict = JSON.parse(before), items = dict.items;
  ok(items.length >= 950 && items.length === dict.n, '種目辞典は約1000種目（' + items.length + '種目・動画あり ' + items.filter((x) => x.v).length + '）');
  const seen = new Map(), dup = [];
  items.forEach((x) => [x.n].concat(x.a || []).forEach((n) => { const k = L.exFold(n); if (seen.has(k) && seen.get(k) !== x.id) dup.push(n); seen.set(k, x.id); }));
  ok(!dup.length, '名前・別名は、書き方のゆれをそろえても重ならない' + (dup.length ? '：' + dup.slice(0, 5).join('、') : ''));
  ok(items.every((x) => x.p && x.p.length && x.p.every((p) => ['胸', '肩', '背中', '腕', '腹', '脚', '尻', '首', '全身'].indexOf(p) >= 0)), 'どの種目にも部位がある（決まった言葉）');
  L.EXRX_LIFTS.forEach((n) => { const x = items.find((y) => y.n === n); eq(x && x.a, L.EXRX_ALIASES[n], '「' + n + '」の別名は logic.js の EXRX_ALIASES と同じ（サーバーの「目安に届いた人」と同じ種目）'); });
  const gearOf = (f, re) => { const m = fs.readFileSync(path.join(__dirname, '..', f), 'utf8').match(re); return m ? m[1].replace(/\s+/g, '').split(',').map((g) => g.replace(/'/g, '')).filter(Boolean) : null; };
  const g1 = gearOf('src/app/13-menus.js', /const EX_GEAR = \[([^\]]+)\]/), g2 = gearOf('gas/Code.gs', /const EX_GEAR = \[([^\]]+)\]/), g3 = gearOf('dev/exdict-build.js', /const GEAR = \[([^\]]+)\]/);
  ok(g1 && g1.length >= 20 && JSON.stringify(g1) === JSON.stringify(g2) && JSON.stringify(g1) === JSON.stringify(g3), '器具の言葉は、画面・サーバー・辞典で同じ（' + (g1 || []).length + '）');
  eq(['ベントオーバーロー', 'ベントオーバーロウ', 'べんとおーばーろう', 'ﾍﾞﾝﾄｵｰﾊﾞｰﾛｳ', 'ベントオーバー・ロウ'].map(L.exFold).filter((k, i, a) => a.indexOf(k) === i).length, 1, '書き方のゆれ（ロー／ロウ・ひらがな・半角・中黒）は同じ名前');
  eq([L.exFold('シーティッドラテラルレイズ') === L.exFold('シーテッドラテラルレイズ'), L.exFold('45°スカルクラッシャー') === L.exFold('45度スカルクラッシャー'), L.exFold('デッドリフト②') === L.exFold('デッドリフト2')], [true, true, false], 'ティ／テ・°／度は同じ。②は数字の2とは別（「デッドリフト 2セット」）');
  eq(L.exMatch([{ id: 'a', name: 'スクワット' }, { id: 'b', name: 'ブルガリアンスクワット' }], 'すくわっと 5×5').id, 'a', 'メニューの「すくわっと 5×5」もスクワット（前から合う・ひらがなでも）');
  // 部のメニューの型に出てくる書き方が、辞典のどの種目になるか（ネットで確かめたもの：ハイクリーン＝パワークリーン、ピンスクワット＝セーフティバーで止めるスクワット）
  const find = (n) => items.find((x) => [x.n].concat(x.a || []).some((y) => L.exFold(y) === L.exFold(n)));
  [['ベンチ', 'ベンチプレス'], ['ミリタリープレス', 'ミリタリープレス'], ['サイドレイズ', 'サイドレイズ'], ['プルオーバー', 'ダンベルプルオーバー（背中）'], ['ハイクリーン', 'パワークリーン'],
    ['バーベルカール', 'バーベルカール'], ['アームカール', 'バーベルカール'], ['懸垂', '懸垂'], ['チンニング', '懸垂'], ['ピンスクワット', 'ピンスクワット'], ['Tバーロー', 'Tバーロウ'], ['ベントオーバーロー', 'ベントオーバーロウ'],
    ['RDL', 'ルーマニアンデッドリフト'], ['インクラインダンベルプレス', 'インクラインダンベルプレス'], ['シュラッグ', 'シュラッグ'], ['カーフレイズ', 'カーフレイズ']].forEach((t) => {
    const x = find(t[0]);
    ok(x && x.n === t[1], '「' + t[0] + '」→ 辞典の「' + t[1] + '」' + (x ? '' : '（見つからない）'));
  });
  const noVid = ['インクラインダンベルプレス', 'ミリタリープレス', 'サイドレイズ', 'ダンベルプルオーバー（背中）', 'シュラッグ', 'カーフレイズ', 'ルーマニアンデッドリフト'].filter((n) => !(find(n) || {}).v);
  ok(!noVid.length, 'メニューに出てくるのに部で登録していなかった7種目は、辞典で SAVAS の動画が付く' + (noVid.length ? '（ない：' + noVid.join('、') + '）' : ''));
  // 語の終わりの「ロー」は「ロウ」にそろえる（row のゆれ）。ローバー・ロープ・ロシアン は「ロウ」で探しても出ない
  eq([L.exFold('ロウ'), L.exFold('ロー'), L.exFold('Tバーロー') === L.exFold('Tバーロウ'), L.exFold('ベントオーバーロー 10回×3').indexOf(L.exFold('ベントオーバーロウ')) === 0,
    ['ローバースクワット', 'ロープクライム', 'ロシアンツイスト', 'ログプレス', 'ローイングマシン'].every((n) => L.exFold(n).indexOf(L.exFold('ロウ')) < 0)],
  ['ロウ', 'ロウ', true, true, true], '語の終わりの「ロー」は「ロウ」（Tバーロー＝Tバーロウ、「ベントオーバーロー 10回」も）。ローバースクワット・ロープ・ロシアンツイスト は「ロウ」に合わない');
  // SmartWorkout のページ：検索で確かめて付けたもの。1つのページは1つの種目だけ。ページの名前の形
  const sws = items.filter((x) => x.sw);
  ok(sws.length >= 200 && new Set(sws.map((x) => x.sw)).size === sws.length && sws.every((x) => /^[a-z]+\/[a-z0-9()'-]+$/.test(x.sw)), 'SmartWorkout のページが付いた種目 ' + sws.length + '（同じページを2つの種目に付けていない）');
  const swOf = (n) => (items.find((x) => x.n === n) || {}).sw;
  eq(['ベンチプレス', 'スクワット', 'デッドリフト', '懸垂', 'ラットプルダウン', 'サイドレイズ', 'ヒップスラスト', 'プランク'].map(swOf),
    ['chest/barbell-bench-press', 'legs/barbell-squat', 'legs/deadlift', 'back/pull-up', 'back/cable-lat-pulldown', 'shoulders/dumbbell-lateral-raise', 'gluteus/hip-thrust', 'abs/plank'], 'よく使う種目の SmartWorkout のページ');
  // YouTube のやり方の動画（2.29.0-t8・第6弾）：SAVAS・LIFE FIT・SmartWorkout のどれもない種目に、題と説明で同じ種目と確かめて付けた。日本語を優先。1つの動画は1つの種目だけ
  const yts = items.filter((x) => x.yt);
  ok(yts.length >= 300 && new Set(yts.map((x) => x.yt.replace(/^shorts\//, ''))).size === yts.length && yts.every((x) => /^(shorts\/)?[A-Za-z0-9_-]{11}$/.test(x.yt) && (!x.yl || x.yl === 'en') && !x.v && !x.sw),
    'YouTube の動画が付いた種目 ' + yts.length + '（日本語 ' + yts.filter((x) => !x.yl).length + '。動画・SmartWorkout のない種目だけ・同じ動画を2つの種目に付けていない）');
  eq(items.filter((x) => !x.v && !x.sw && !x.yt).map((x) => x.n), ['スクラムマシン'], '動画も解説もない種目はスクラムマシンだけ（部で教わる種目。ほかの見つからなかった種目は、まとめるか消した）');
  // 第6弾で、動画が見つからなかった種目をまとめた：前の名前は、まとめ先の別名で引ける。ハーフスクワットは消した（スクワットにまとめると、浅いぶん重い記録が混ざる）
  [['サスペンションクロスオーバー', 'サスペンションチェストフライ'], ['ファットグリップホールド', 'ファーマーズホールド'], ['ダブルバイセップスケーブルカール', 'オーバーヘッドケーブルカール'],
    ['ヒールエレベーテッドスクワット', 'サイクリストスクワット'], ['かかと上げスクワット', 'サイクリストスクワット'], ['タオルネックレジスタンス', 'パートナーネック']].forEach((t) => {
    const x = find(t[0]);
    ok(x && x.n === t[1], '「' + t[0] + '」→ まとめ先の「' + t[1] + '」');
  });
  ok(!find('ハーフスクワット'), 'ハーフスクワットは辞典から消した');
}
section('画面とサーバーで同じ集計・app.js の作り方（F-012）');
{
  // app.js は src/app/ の画面ごとのファイルをつないだもの。直接直すと、次に作り直したときに消える
  const fs = require('fs'), path = require('path'), B = require('./build.js');
  const appNow = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  ok(B.files().length >= 10 && B.build() === appNow, 'app.js は src/app/ の ' + B.files().length + ' ファイルをつないだものと同じ（直すときは src/app/ を直して node dev/build.js）');
  // 配る app.js からは、説明と行頭の空白を取る（2.34.0・F-025）。文字列・正規表現・テンプレートの中は触らず、行の数も変えない
  {
    const t = ["const a = 'http://x'; // せつめい", '  /** 説明', '   * 2行 */', "  const b = /\\/\\/[/]'/g.test(a) ? \"/* のこす */\" : a / 2 / 3; /* とる */ c();", '  const d = `x${ f({ k: 1 /* とる */ }) }// のこす`;   ', '  return /=/.test(d); // おわり'].join('\n');
    ok(B.slim(t) === ["const a = 'http://x';", '', '', "const b = /\\/\\/[/]'/g.test(a) ? \"/* のこす */\" : a / 2 / 3;   c();", 'const d = `x${ f({ k: 1   }) }// のこす`;', 'return /=/.test(d);'].join('\n'), '説明だけを取り、文字列・正規表現・テンプレートの中は残す', B.slim(t));
    const src = B.source().split('\n'), i = src.findIndex((l) => /^  function render\(\) \{/.test(l)), at = B.lineOf(i + 1), now = appNow.split('\n');
    ok(now.length === src.length && now[i] === 'function render() {' && at[0] === '30-render.js' && at[2] === src[i], '行の数はそのまま。app.js の行番号から、元のファイルと行がわかる', at);
    const big = B.sizes().filter((x) => x.over); ok(!big.length, '配るファイルの大きさが、上限の中', B.sizes());
  }
  ok(B.files().every((f) => fs.readFileSync(path.join(__dirname, '..', 'src', 'app', f), 'utf8').startsWith(f === '00-core.js' ? '/*' : '  // ===== src/app/' + f + '：')), 'src/app/ のどのファイルも、先頭に名前と中身の見出しがある');
  // サーバーは、週の必要回数・連続・通算の節目・在籍の判定・日付の計算を自分で持たず、logic.js（logic.gs）を使う
  const code = fs.readFileSync(path.join(__dirname, '..', 'gas', 'Code.gs'), 'utf8');
  ok(!/exDays|goalStreakAt_|TOTAL_MARKS_|getUTCDay|setUTCDate|Date\.UTC/.test(code), 'サーバーは週の必要回数・連続・通算の節目・日付の計算を自分では数えない');
  ok(['KLogic.weekNeed', 'KLogic.weekCount', 'KLogic.streakAt', 'KLogic.inRoster', 'KLogic.goalAt', 'KLogic.TOTAL_MARKS', 'KLogic.doneDates', 'KLogic.addDays', 'KLogic.weekStart', 'KLogic.isDate'].every((k) => code.indexOf(k) >= 0), 'サーバーの集計は logic.js の関数を使う');
  // 模擬サーバーのデータで：サーバーの「今週あと○回」と、画面の週の数え方が同じ
  const t0 = api({ op: 'state', token: A }).today, st = api({ op: 'state', token: A, from: L.addDays(t0, -700), to: t0 });
  const ix = L.buildIndex(st);
  const players = st.members.filter((m) => m.player);
  const firstRec = st.records.reduce((a, r) => (!a || r[1] < a ? r[1] : a), '');
  const weeks = [];
  for (let ws = L.weekStart(firstRec); ws <= st.today; ws = L.addDays(ws, 7)) weeks.push(ws);
  const srv = gas.run('withReq', (f) => {
    const sx = f.logicIdx_(), byId = {};
    f.members_().forEach((m) => { byId[m.id] = m; });
    return {
      st: players.map((m) => weeks.map((ws) => f.weekStatus_(byId[m.id] || { id: m.id }, ws, sx))), // 名簿の行（開始日つき）で比べる（2.31.1：入部した週は数えない）
      ro: players.map((m) => weeks.map((ws) => (byId[m.id] ? f.inRoster_(byId[m.id], ws) : null))),
      goal: weeks.map((ws) => f.weekGoalAt_(ws))
    };
  });
  let n = 0, bad = [];
  players.forEach((m, i) => weeks.forEach((ws, j) => {
    n++;
    const nd = L.weekNeed(ix, m, ws, st.weekGoal), g = L.goalAt(ix.goals, ws, st.weekGoal);
    const want = nd.pre ? { count: 0, need: 0, goal: g } : { count: L.weekCount(ix, m, ws), need: nd.need, goal: g };
    if (JSON.stringify(srv.st[i][j]) !== JSON.stringify(want)) bad.push(m.id + ' ' + ws + ' ' + JSON.stringify(srv.st[i][j]) + '≠' + JSON.stringify(want));
    if (srv.ro[i][j] !== null && srv.ro[i][j] !== L.inRoster(m, ws)) bad.push('在籍 ' + m.id + ' ' + ws);
  }));
  ok(n > 100 && !bad.length, 'サーバーの週の回数・必要な回数・在籍の判定は、画面と同じ（' + players.length + '人×' + weeks.length + '週）' + (bad.length ? '：違い ' + bad.slice(0, 4).join(' / ') : ''));
  ok(weeks.every((ws, j) => srv.goal[j] === L.goalAt(ix.goals, ws, st.weekGoal)), 'サーバーの週の目標回数は、画面と同じ');
  // ばらばらのデータで：logic.js の数え方は、以前のサーバーの数え方（F-012 で logic.js にまとめる前）と同じ答え
  let rnd = 7; const R = () => { rnd = (rnd * 16807) % 2147483647; return rnd / 2147483647; };
  const oldIn = (m2, d) => { if (!m2.player || m2.gone && !m2.left) return false; if (m2.start && d < m2.start) return false; if (m2.left && d >= m2.left) return false; if (!m2.active && !m2.left) return false; return true; };
  let cmp = 0; const diff = [], rosterCases = [];
  for (let t = 0; t < 120; t++) {
    const start = L.addDays('2026-01-05', Math.floor(R() * 60)), days = 30 + Math.floor(R() * 200), ids = ['m1', 'm2', 'm3'];
    const recs = [];
    for (let i = 0; i < days; i++) ids.forEach((id) => { const p = R(); if (p < 0.55) recs.push({ memberId: id, date: L.addDays(start, i), status: p < 0.47 ? 'done' : 'not' }); });
    const exs = [];
    for (let k = 0; k < Math.floor(R() * 4); k++) { const f = L.addDays(start, Math.floor(R() * days)); exs.push({ id: 'e' + k, memberId: R() < 0.3 ? 'ALL' : ids[Math.floor(R() * 3)], from: f, to: L.addDays(f, Math.floor(R() * 12)), deletedAt: R() < 0.15 ? 'x' : '' }); }
    const hist = [{ from: '2000-01-01', goal: 3 }];
    if (R() < 0.5) hist.push({ from: L.weekStart(L.addDays(start, Math.floor(R() * days))), goal: 1 + Math.floor(R() * 5) });
    const cf = R() < 0.4 ? L.addDays(start, Math.floor(R() * days / 2)) : '';
    const gf = !cf ? '' : L.dow(cf) === 1 ? cf : L.addDays(L.weekStart(cf), 7);
    const goalAt = (ws) => { let g = 3; hist.forEach((x) => { if (x.from <= ws) g = x.goal; }); return g; };
    const oldStatus = (id, ws) => {
      if (gf && ws < gf) return { count: 0, need: 0, goal: goalAt(ws) };
      const we = L.addDays(ws, 6), g = goalAt(ws);
      let c = 0; recs.forEach((r) => { if (r.memberId === id && r.status === 'done' && r.date >= ws && r.date <= we) c++; });
      const ex = exs.filter((e) => !e.deletedAt && (e.memberId === id || e.memberId === 'ALL') && e.from <= we && e.to >= ws);
      let exDays = 0; for (let i = 0; i < 7; i++) { const d = L.addDays(ws, i); if (ex.some((e) => e.from <= d && e.to >= d)) exDays++; }
      return { count: c, need: exDays >= 7 ? 0 : Math.ceil(g * (7 - exDays) / 7), goal: g };
    };
    const oldStreak = (id, ws0) => {
      const done = {}; let first = '';
      recs.forEach((r) => { if (r.memberId !== id || r.status !== 'done' || (cf && r.date < cf)) return; done[r.date] = 1; if (!first || r.date < first) first = r.date; });
      if (!first) return { now: 0, bestBefore: 0 };
      const ex = exs.filter((e) => !e.deletedAt && (e.memberId === id || e.memberId === 'ALL'));
      let streak = 0, best = 0, now = 0;
      for (let ws = L.weekStart(first); ws <= ws0; ws = L.addDays(ws, 7)) {
        let exDays = 0, cnt = 0;
        for (let i = 0; i < 7; i++) { const d = L.addDays(ws, i); if (ex.some((e) => e.from <= d && e.to >= d)) exDays++; if (done[d]) cnt++; }
        const need = exDays >= 7 || (gf && ws < gf) ? 0 : Math.ceil(goalAt(ws) * (7 - exDays) / 7);
        if (need === 0) { if (ws === ws0) now = streak; continue; }
        if (cnt >= need) streak++; else if (ws < ws0) streak = 0;
        if (ws < ws0) { if (streak > best) best = streak; } else now = cnt >= need ? streak : 0;
      }
      return { now: now, bestBefore: best };
    };
    const rx = L.buildIndex({ records: recs.map((r) => [r.memberId, r.date, r.status === 'done' ? 1 : 0, 0, 'x']), exempts: exs.filter((e) => !e.deletedAt), goalHist: hist, countFrom: cf });
    ids.forEach((id) => {
      const m = { id: id };
      for (let w = L.weekStart(start); w <= L.addDays(start, days); w = L.addDays(w, 7)) {
        cmp += 2;
        const nd = L.weekNeed(rx, m, w, 3), g = L.goalAt(rx.goals, w, 3);
        const a = oldStatus(id, w), b = nd.pre ? { count: 0, need: 0, goal: g } : { count: L.weekCount(rx, m, w), need: nd.need, goal: g };
        if (JSON.stringify(a) !== JSON.stringify(b)) diff.push('週 ' + t + ' ' + id + ' ' + w);
        if (JSON.stringify(oldStreak(id, w)) !== JSON.stringify(L.streakAt(rx, m, w, 3))) diff.push('連続 ' + t + ' ' + id + ' ' + w);
      }
      const mm = { id: id, player: R() < 0.9, start: R() < 0.5 ? L.addDays(start, 10) : '', left: R() < 0.3 ? L.addDays(start, 50) : '', active: R() < 0.1 ? undefined : R() < 0.8, gone: R() < 0.3 };
      for (let i = 0; i < days; i += 7) {
        cmp++;
        const d = L.addDays(start, i);
        rosterCases.push([mm, d, oldIn(mm, d)]);
      }
    });
  }
  // 在籍の判定は、サーバーの inRoster_ で（名簿から消えた人・active が無い人も含めて）
  const srvIn = gas.run('withReq', (f) => rosterCases.map((c) => f.inRoster_(c[0], c[1])));
  rosterCases.forEach((c, i) => { if (srvIn[i] !== c[2]) diff.push('在籍 ' + JSON.stringify(c[0]) + ' ' + c[1]); });
  ok(cmp > 5000 && !diff.length, 'ばらばらのデータ（免除・部全体のオフ・目標回数の変更・集計を始める日）でも、以前のサーバーと同じ答え（' + cmp + '通り）' + (diff.length ? '：違い ' + diff.slice(0, 4).join(' / ') : ''));
}
ok(afChecks > 10 && !afBad.length, '書いたあとに一緒に返す最新の情報は、読み直したものと同じ（' + afChecks + '回）' + (afBad.length ? '：違い ' + afBad.slice(0, 6).join(' / ') : ''));
ok(tcChecks > 20 && !tcBad.length, 'キャッシュから読んだ state は、シートから読んだものと同じ（' + tcChecks + '回）' + (tcBad.length ? '：違い ' + tcBad.slice(0, 5).join(' / ') : ''));
console.log('\n==============================');
console.log('合格 ' + pass + ' / 不合格 ' + fail);
if (fail) { console.log('不合格:\n - ' + failed.join('\n - ')); process.exit(1); }
