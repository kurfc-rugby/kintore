// 本番と同じ設定（全員ログイン・ENV なし）の自動テスト：node dev/test-prod.js（F-019）
// test-setlog.js はテスト環境（ENV=test）で動くので、本番でだけ通る道はここで確かめる：
//   ・名簿（会計アプリ）の書き換え（部員の編集・追加・在籍・まとめて設定・貼り付け・進級）
//   ・バックアップ（全員ログイン版の表：動画・免除の申し込み・見るだけの人）と、戻す
//   ・1時間ごとの処理を入れる／動画の時間の内訳を返さない・しまわない／動画のフォルダの名前
//   ・操作ごとの権限（役割ごとに、できる・できない）
//   ・見るだけの人を消す（guestDelete）
const { create, seedMaster } = require('./mock-gas');

let pass = 0, fail = 0;
const failed = [];
function section(t) { console.log('\n■ ' + t); }
function ok(cond, label, more) {
  if (cond) { pass++; console.log('  ✓ ' + label); } else { fail++; failed.push(label); console.log('  ✗ ' + label + (more === undefined ? '' : '　→ ' + JSON.stringify(more))); }
}

const gas = create();
gas.setToday('2026-11-17'); // 火曜日
seedMaster(gas, [
  { name: '橋本 侑青', grade: '4年' }, { name: '前田 剛', grade: '4年' }, { name: '石川 大地', grade: '4年', role: '主将' },
  { name: '森 健太', grade: '3年', role: '副主将' }, { name: '小川 陽向', grade: '3年' }, { name: '長谷川 湊', grade: '2年' },
  { name: '新人 一年', grade: '1年' }, { name: 'マネ 花子', grade: '2年', role: 'マネージャー' }
]);
const api = gas.api;
const col = (name) => gas.masterSheet().data[0].indexOf(name);
const masterRow = (name) => gas.masterSheet().data.find((r) => r[0] === name);

// 本番と同じ：全員ログイン（SETLOG=1）だけを入れ、ENV（テスト環境の印）は入れない
gas.props.setProperty('SETLOG', '1');
const adminPin = gas.run('registerAdmin_', '橋本 侑青'); // 管理者はスプレッドシートのメニューから
let st = api({ op: 'state' });
const id = {};
(st.people || []).forEach((p) => { id[p.name] = p.id; });
let r = api({ op: 'login', memberId: id['橋本 侑青'], pin: adminPin });
api({ op: 'changePin', token: r.token, oldPin: adminPin, newPin: 'admin-pin-01' });
const A = api({ op: 'login', memberId: id['橋本 侑青'], pin: 'admin-pin-01' }).token;
const reg = (name, pin) => { const x = api({ op: 'register', memberId: id[name], pin: pin, deviceName: 'Android' }); return x.token; };
const MG = reg('マネ 花子', 'mgr-pin-701');
const CP = reg('石川 大地', 'cap-pin-702');
const VC = reg('森 健太', 'vice-pin-73');
const PL = reg('小川 陽向', 'ogawa-pin-4');
const PL2 = reg('前田 剛', 'maeda-pin-5');
const gs = api({ op: 'guestSave', token: A, name: '山田 監督', note: '監督' });
const gl = api({ op: 'login', memberId: gs.guest.id, pin: gs.tempPin });
api({ op: 'changePin', token: gl.token, oldPin: gs.tempPin, newPin: 'guest-pin-91' });
const G = api({ op: 'login', memberId: gs.guest.id, pin: 'guest-pin-91' }).token;

section('本番の設定（全員ログイン・テスト環境の印なし）');
ok(gas.props.getProperty('SETLOG') === '1' && gas.props.getProperty('ENV') === null, 'SETLOG=1・ENV なし（本番と同じ）');
ok(st.needLogin && !st.members, 'ログインしていないと、名前の一覧だけ');
const me = (t) => (api({ op: 'state', token: t }).me || {}).perm;
ok(me(A) === 'admin' && me(MG) === 'manager' && me(CP) === 'captain' && me(VC) === 'leader' && me(PL) === 'member' && me(G) === 'guest',
  '役割ごとにログインできる（管理者・マネージャー・主将・副主将・部員・見るだけの人）：' + [me(A), me(MG), me(CP), me(VC), me(PL), me(G)].join(','));

section('操作ごとの権限（役割ごとに、できる・できない）');
{
  const TOK = { none: '', guest: G, member: PL, vice: VC, captain: CP, manager: MG, admin: A };
  const IN = ['guest', 'member', 'vice', 'captain', 'manager', 'admin'];
  const EVERY = ['none'].concat(IN);
  const PLAYERS = ['member', 'vice', 'captain', 'manager', 'admin']; // 見るだけの人以外
  const STAFF = ['vice', 'captain', 'manager', 'admin']; // 管理者・マネージャー・リーダー（主将・副主将）
  const LEAD = ['vice', 'captain', 'admin']; // メニュー・型・種目：管理者と主将・副主将
  const MGR = ['manager', 'admin'];
  const ADM = ['admin'];
  // [操作, 送る中身（できる人には、中身のまちがいで止まる・読むだけの形にして、データを変えない）, できる役割]
  const TABLE = [
    ['saveRecords', { date: 'x', items: [] }, ADM],
    ['saveRecordsWeek', { days: [] }, ADM],
    ['deleteRecord', { date: 'x' }, ADM],
    ['saveMenu', { menu: {} }, LEAD],
    ['deleteMenu', { id: 'nope' }, LEAD],
    ['copyMenu', { id: 'nope', dates: [] }, LEAD],
    ['menuArchive', {}, STAFF],
    ['saveTemplate', { template: {} }, LEAD],
    ['deleteTemplate', { id: 'nope' }, LEAD],
    ['saveMember', { member: { id: 'nope' } }, ADM],
    ['bulkMembers', { rows: [] }, ADM],
    ['importMembers', { rows: [] }, ADM],
    ['setMemberActive', { id: 'nope', active: true }, ADM],
    ['promote', { discard: true }, ADM],
    ['bulkPerms', { rows: [] }, ADM],
    ['resetPin', { id: 'nope' }, ADM],
    ['unregister', { memberId: 'nope' }, ADM],
    ['regsAck', { upto: 'x' }, ADM],
    ['logs', {}, ADM],
    ['saveSettings', { weekGoal: 0 }, ADM],
    ['dismissPinRequest', { id: 'nope' }, ADM],
    ['feedbackList', {}, ADM],
    ['feedbackDone', { id: 'nope' }, ADM],
    ['guestSave', { name: '' }, ADM],
    ['guestDelete', { id: 'nope' }, ADM],
    ['saveExempt', { memberId: 'nope', from: 'x', to: 'x' }, MGR],
    ['deleteExempt', { id: 'nope' }, MGR],
    ['trash', {}, ADM],
    ['restoreRecord', { id: 'nope' }, ADM],
    ['resetIcon', { memberId: 'nope' }, MGR],
    ['saveBody', { rows: [] }, STAFF],
    ['deleteBody', { id: 'nope' }, STAFF],
    ['saveBodyGoal', { memberId: 'nope' }, STAFF],
    ['deleteMax', { id: 'nope' }, PLAYERS],
    ['sessions', {}, IN], // 自分のログイン中の端末：全員ログイン版では全員（A-020）
    ['logoutSession', { key: 'nope' }, IN],
    ['clipCancel', { id: 'nope' }, STAFF],
    ['clipApprove', { id: 'nope' }, STAFF],
    ['saveExercise', { exercise: {} }, LEAD],
    ['deleteExercise', { id: 'nope' }, LEAD],
    ['importExercises', { items: [] }, LEAD],
    ['exemptDecide', { id: 'nope' }, LEAD], // 免除の申し込みを決めるのは主将・副主将と管理者（マネージャーは免除を直接登録する）
    ['exemptRequest', { from: 'x', to: 'x' }, PLAYERS],
    ['exemptCancel', { id: 'nope' }, PLAYERS],
    ['clipFlag', { id: 'nope' }, PLAYERS],
    ['setIcon', { kind: 'x' }, PLAYERS],
    ['clips', { nothumb: true }, IN],
    ['clipThumbs', { ids: [] }, IN],
    ['clipVideo', { id: 'nope' }, IN],
    ['icons', { ids: [] }, IN],
    ['memberHistory', { memberId: 'nope' }, IN],
    ['stamp', { kind: 'x' }, IN],
    ['feedback', { text: '', device: '0123456789abcdef' }, IN],
    ['viewLogin', { pass: 'x' }, IN],
    ['pushRegister', { sub: { endpoint: 'bad' } }, IN],
    ['pushTest', { endpoint: 'nope' }, IN],
    // ログインしなくても使えるもの（ログインの画面・通知の係・エラーの記録）
    ['pinRequest', { memberId: 'nope' }, EVERY],
    ['pushUnregister', { endpoint: 'https://fcm.googleapis.com/fcm/send/none' }, EVERY],
    ['pushMove', { old: 'x', sub: { endpoint: 'bad' } }, EVERY],
    ['pushInbox', { endpoint: '' }, EVERY],
    ['clientError', { message: '' }, EVERY]
  ];
  const logN0 = gas.sheet('操作履歴').getLastRow();
  const wrong = [];
  TABLE.forEach(([op, body, allowed]) => {
    Object.keys(TOK).forEach((role) => {
      const req = Object.assign({ op: op }, body);
      if (TOK[role]) req.token = TOK[role];
      const res = api(req);
      const can = allowed.indexOf(role) >= 0;
      const denied = res && res.ok === false && (res.error === 'forbidden' || res.error === 'auth');
      const want = role === 'none' ? 'auth' : 'forbidden';
      if (can && denied) wrong.push(op + '／' + role + '：できるはずが ' + res.error);
      if (!can && !(res && res.ok === false && res.error === want)) wrong.push(op + '／' + role + '：できないはずが ' + (res && (res.error || 'ok')));
    });
  });
  ok(wrong.length === 0, TABLE.length + '種類の操作 × 7つの役割（ログインなし・見るだけ・部員・副主将・主将・マネージャー・管理者）で、できる・できないが決まりどおり' + (wrong.length ? '：' + wrong.slice(0, 8).join(' / ') : ''));
  ok(gas.sheet('操作履歴').getLastRow() === logN0, '権限の確かめでは、データは何も変わらない（操作履歴が増えない）');
  // 中身まで見るもの
  ok(api({ op: 'saveExempt', token: MG, memberId: 'ALL', from: '2026-12-01', to: '2026-12-02', reason: 'オフ' }).error === 'forbidden', '部全体のオフ期間は、マネージャーは登録できない（管理者だけ）');
  ok(api({ op: 'logs', token: A }).ok && api({ op: 'feedbackList', token: A }).ok && api({ op: 'trash', token: A }).ok && api({ op: 'sessions', token: VC }).ok, '読むだけの操作は、できる人には中身が返る');
}

section('名簿（会計アプリ）の書き換え：本番だけで通る道');
{
  r = api({ op: 'saveMember', token: A, member: { id: id['長谷川 湊'], grade: '3年' } });
  ok(r.ok && masterRow('長谷川 湊')[col('学年')] === '3年', '部員の編集（学年）が会計アプリの名簿に書かれる（テスト環境では書けない道）');
  r = api({ op: 'bulkMembers', token: A, rows: [{ id: id['小川 陽向'], position: 'SH', subs: [], mode: 'leader' }, { id: id['前田 剛'], position: 'PR', subs: ['HO'], mode: 'leader' }] });
  ok(r.ok && r.changed === 2 && masterRow('小川 陽向')[col('ポジション')] === 'SH' && masterRow('前田 剛')[col('サブポジション')] === 'HO', 'まとめて設定（ポジション）が名簿に書かれる');
  r = api({ op: 'saveMember', token: A, member: { name: '入部 太郎', grade: '1年', position: 'FL', mode: 'leader' } });
  const nid = r.ok && r.member.id;
  ok(r.ok && masterRow('入部 太郎') && masterRow('入部 太郎')[col('在籍')] === true && /^M\d{4}$/.test(masterRow('入部 太郎')[col('部員ID')]), '部員を追加すると、名簿にも入り、IDが付く');
  st = api({ op: 'state' });
  ok(st.people.some((p) => p.id === nid && !p.reg), '追加した人は、ログインの画面に「まだ登録していない人」として出る（本人が登録できる）');
  ok(api({ op: 'register', memberId: nid, pin: 'nyubu-pin-6' }).ok, '追加した人が自分で登録できる');
  r = api({ op: 'setMemberActive', token: A, id: nid, active: false });
  ok(r.ok && masterRow('入部 太郎')[col('在籍')] === false, '在籍を外すと名簿の「在籍」も外れる');
  st = api({ op: 'state' });
  ok(!st.people.some((p) => p.id === nid), '在籍を外した人は、ログインの画面に出ない');
  r = api({ op: 'setMemberActive', token: A, id: nid, active: true });
  ok(r.ok && masterRow('入部 太郎')[col('在籍')] === true, '在籍に戻すと名簿も戻る');
  r = api({ op: 'importMembers', token: A, rows: [{ name: '貼付 二郎', grade: '1年', position: 'HO' }] });
  ok(r.ok && masterRow('貼付 二郎') && masterRow('貼付 二郎')[col('ポジション')] === 'HO', '貼り付けで追加した人も名簿に入る');
  // 進級：4年はそのまま（卒業させない）、1〜3年は1つ上がる
  const before = api({ op: 'state', token: A });
  const list = before.members.filter((m) => m.active).sort((x, y) => (x.id < y.id ? -1 : 1));
  const sig = list.map((m) => m.id + ':' + (m.grade || '')).join(',');
  const choice = {};
  list.filter((m) => m.grade === '4年').forEach((m) => { choice[m.id] = 'stay'; });
  r = api({ op: 'promote', token: A, sig: sig, choice: choice });
  const after = api({ op: 'state', token: A });
  const NEXT = { '1年': '2年', '2年': '3年', '3年': '4年' };
  const ups = list.filter((m) => NEXT[m.grade]);
  ok(r.ok && ups.length >= 4 && ups.every((m) => after.members.find((x) => x.id === m.id).grade === NEXT[m.grade] && masterRow(m.name)[col('学年')] === NEXT[m.grade]), '進級：1〜3年は1つ上がり、名簿の学年も変わる（' + ups.length + '人）');
  ok(list.filter((m) => m.grade === '4年').every((m) => masterRow(m.name)[col('学年')] === '4年'), '進級：4年の「そのまま」は変わらない');
  ok(api({ op: 'state', token: PL }).me && api({ op: 'state', token: CP }).me.perm === 'captain', '名簿を書いたあとも、みんなのログインはそのまま（役割も同じ）');
}

section('動画（本番の設定）');
{
  const today = gas.run('today_');
  const code = gas.run('withReq', (f) => f.clipCode_(today));
  const vid = Buffer.from('fake-video-' + 'x'.repeat(2000)).toString('base64');
  const thumb = Buffer.from('fake-jpeg').toString('base64');
  const at = new Date(Date.now() + gas.clock.offset + 9 * 3600000 - 5 * 60000).toISOString().replace('T', ' ').slice(0, 19);
  r = api({ op: 'clipUpload', token: PL, mime: 'video/mp4', data: vid, thumb, recordedAt: at, code });
  ok(r.ok && r.clip.st === 'ok' && r.recorded, '動画を出すと「実施した」になる');
  ok(r.t === undefined, '本番では、動画の時間の内訳（t）を返さない');
  ok(!gas.props.getProperty('CLIP_TIMES'), '本番では、動画の時間の内訳をしまわない');
  const folder = gas.drive.folders[gas.props.getProperty('CLIP_FOLDER')];
  ok(folder && !folder.name.includes('テスト'), '動画のフォルダの名前に「テスト」が付かない：' + (folder && folder.name));
  const clipId = r.clip.id;
  // 動画の取り消し（主将が、ほかの人の動画を）
  r = api({ op: 'clipCancel', token: CP, id: clipId, reason: '確認のため' });
  ok(r.ok && r.clip.st === 'canceled', '主将はほかの人の動画を取り消せる');
  // 免除の申し込み
  r = api({ op: 'exemptRequest', token: PL2, from: today, to: today, reason: 'けが', note: '' });
  ok(r.ok, '部員が免除を申し込める');
}

section('バックアップ：全員ログイン版の表も写し、戻せる（本番だけ）');
{
  const today = gas.run('today_');
  gas.props.setProperty('ENV', 'test');
  const wt = gas.run('withReq', (f) => f.weeklyBackup_());
  gas.props.deleteProperty('ENV');
  const wp = gas.run('withReq', (f) => f.weeklyBackup_());
  ok(wt === null && wp && gas.props.getProperty('BACKUP_ID') && gas.props.getProperty('BACKUP_LAST') === today, '毎週のバックアップは本番では動く（テスト環境の印があると止まる）');
  gas.run('withReq', (f) => f.backupNow_(today));
  const book = gas.books[gas.props.getProperty('BACKUP_ID')];
  const tab = book && gas.run('withReq', (f) => f.readBackupTab_(book.getSheetByName(today)));
  const rowsOf = (name) => gas.sheet(name).data.slice(1).filter((x) => x.some((v) => v !== '' && v !== undefined)).length;
  ok(tab && tab['動画'] && tab['動画'].rows.length === rowsOf('動画') && tab['免除の申し込み'] && tab['免除の申し込み'].rows.length === rowsOf('免除の申し込み') && tab['見るだけの人'] && tab['見るだけの人'].rows.length === rowsOf('見るだけの人'),
    'バックアップに「動画」「免除の申し込み」「見るだけの人」の表も入る');
  ok(tab && !tab['ログイン'] && !tab['動画のサムネイル'] && !tab['アイコン写真'], 'ログイン・画像（サムネイル・アイコン写真）は写さない');
  const keep = JSON.stringify(gas.sheet('動画').data.slice(0, rowsOf('動画') + 1));
  const before = api({ op: 'clips', token: A, nothumb: true }).clips.length;
  gas.sheet('動画').data.splice(1); // まちがえて消した
  const rs = gas.run('withReq', (f) => f.restoreBackup_(today, ['動画']));
  gas.forget(); gas.props.setProperty('DV', 'prod-' + Date.now());
  ok(rs.restored.join() === '動画' && JSON.stringify(gas.sheet('動画').data.slice(0, rowsOf('動画') + 1)) === keep && api({ op: 'clips', token: A, nothumb: true }).clips.length === before, '「動画」の表をバックアップから戻せる（一覧も元どおり）');
}

section('1時間ごとの処理（本番では入れる）');
{
  gas.push.triggers.length = 0;
  gas.run('withReq', (f) => f.ensureHourly_());
  ok(gas.push.triggers.some((t) => t.getHandlerFunction() === 'pushHourly'), '本番では1時間ごとの処理（通知・毎日の作業・作り置き）を入れる');
}

section('1時間ごとの処理：変わっていない表は読み直さない・バックアップの書き込みはロックの外（F-021）');
{
  gas.cache.remove('k:warmfull');
  const w1 = gas.run('warmTables_');
  ok(w1.read >= 10 && w1.kept === 0, '6時間に1回は、全部の表をシートから読み直す（' + w1.read + '表）');
  const w2 = gas.run('warmTables_');
  ok(w2.read === 0 && w2.kept === w1.read, '次の1時間は、書きかわっていない表を読み直さない（期限だけのばす）（読み直し' + w2.read + '・のばした' + w2.kept + '）');
  const today = gas.run('today_');
  r = api({ op: 'saveExempt', token: MG, memberId: id['前田 剛'], from: today, to: today, reason: 'けが', note: '' });
  const w3 = gas.run('warmTables_');
  ok(r.ok && w3.read >= 1 && w3.read <= 3 && w3.kept >= w1.read - 3, '書きかわった表（免除など）だけ読み直す（読み直し' + w3.read + '表）');
  // 作り置きの中身は、シートから読み直したものと同じ
  const noT = (o) => JSON.stringify(o, function (k, v) { return k === '_t' || (k === 'now' && this === o) ? undefined : v; }); // now：読むたびに変わる（D-013）
  const s1 = noT(api({ op: 'state', token: A }));
  gas.forget();
  const s2 = noT(api({ op: 'state', token: A }));
  ok(s1 === s2, '読み直さなかった表の作り置きも、シートの中身と同じ');
  // バックアップ：読むのはロックの中、書くのはロックの外（その間もほかの人が保存できる）
  gas.props.setProperty('BACKUP_LAST', '2026-01-01');
  let inRead = null, inWrite = null, saved = null;
  gas.spy('backupRead_', () => { inRead = gas.lockHeld(); });
  gas.spy('backupWrite_', () => { inWrite = gas.lockHeld(); });
  gas.interleave('backupWrite_', () => { saved = gas.api({ op: 'saveExempt', token: MG, memberId: id['小川 陽向'], from: today, to: today, reason: '体調', note: '' }); }, { before: true });
  const bk = gas.run('withReq', (f) => f.weeklyBackup_());
  ok(bk && inRead === true && inWrite === false, '毎週のバックアップ：表を読むのはロックの中、書くのはロックの外（読む' + inRead + '・書く' + inWrite + '）');
  ok(saved && saved.ok, 'バックアップを書いている間に、ほかの人が保存できる（ロックを持っていない）');
  // 1時間ごとの処理にかかった時間を覚える
  gas.run('pushHourly');
  let hl = null; try { hl = JSON.parse(gas.props.getProperty('HOURLY_LAST') || 'null'); } catch (e) { hl = null; }
  ok(hl && hl.ms >= 0 && hl.steps && 'daily' in hl.steps && 'backup' in hl.steps && hl.warm && 'read' in hl.warm, '1時間ごとの処理にかかった時間を、スクリプトのプロパティ（HOURLY_LAST）に残す');
}
section('しばらくだれも使わなくても、次に開いた人が待たない（名簿と称号。2.33.0-t2）');
{
  const lib = gas.KurfcRoster, o = { list: lib.list, version: lib.version }, n = { list: 0, version: 0 };
  lib.list = function () { n.list++; return o.list.apply(this, arguments); };
  lib.version = function () { n.version++; return o.version.apply(this, arguments); };
  let counted = 0;
  const later = (min) => { gas.clock.offset += min * 60000; n.list = 0; n.version = 0; counted = 0; };
  const wasTitles = () => { gas.spy('titlesCount_', () => { counted++; }); }; // 1回だけ数える
  const open = () => api({ op: 'state', token: A });
  const grade = (st2, nm) => (st2.members.find((m) => m.name === nm) || {}).grade;
  // 名簿
  gas.forget(); open(); later(0.5); open(); ok(n.list === 0 && n.version === 0, '1分以内なら、覚えてある名簿をそのまま使う', n);
  later(11); open(); ok(n.list === 0 && n.version === 1, '10分以上あいても、名簿の「版」だけを確かめる（シートを読み直さない）');
  const sh = gas.masterSheet(), row = () => sh.data.find((x) => x[0] === '長谷川 湊'), g0 = row()[col('学年')];
  row()[col('学年')] = '3年'; lib.touch(); // 会計アプリで直した（筋トレアプリは知らされない）
  open(); ok(grade(open(), '長谷川 湊') === g0, '（1分以内はまだ前のまま）');
  later(1.1); ok(grade(open(), '長谷川 湊') === '3年' && n.list === 1, '会計アプリで直した名簿は、1分たてば次に開いたときに出る（前は最大10分）');
  row()[col('学年')] = g0; lib.touch(); later(1.1); ok(grade(open(), '長谷川 湊') === g0, '（元に戻す）');
  row()[col('学年')] = '4年'; gas.libCache.clear && gas.libCache.clear(); later(30); open(); ok(grade(open(), '長谷川 湊') === g0 && n.list === 0, '版が変わらない直し方（シートの版の履歴から戻した など）は、すぐには出ない');
  gas.run('pushHourly'); ok(grade(open(), '長谷川 湊') === '4年', 'そのときも、1時間ごとの処理が全部を読み直すので、次に開くと出る'); row()[col('学年')] = g0; lib.touch(); later(1.1); open();
  later(6 * 60 + 5); open(); ok(n.list >= 1, '1時間ごとの処理が止まっていても、6時間に1回は全部を読み直す');
  lib.version = function () { throw new Error('名簿を読めません'); }; lib.list = function () { throw new Error('名簿を読めません'); }; later(2);
  let d = open(); ok(d.ok && d.rosterDown && grade(d, '長谷川 湊') === g0, '名簿が読めなくなったら、最後に読めた控えで動き、管理者に知らせる（今までどおり）');
  lib.version = function () { n.version++; return o.version.apply(this, arguments); }; lib.list = function () { n.list++; return o.list.apply(this, arguments); }; later(2); gas.cache.remove('k:roster'); d = open(); ok(d.ok && !d.rosterDown, '読めるようになったら、知らせは消える');
  // 称号
  gas.props.deleteProperty('TITLES'); wasTitles(); d = open(); ok(counted === 1 && d.titles && JSON.parse(gas.props.getProperty('TITLES')).m, '称号：しまった分がないときは、その場で数えてしまう');
  wasTitles(); later(25); open(); ok(counted === 0, '10分以上あいても、しまった分を読むだけ（数え直さない）');
  const today = gas.run('today_'); ok(api({ op: 'saveMax', token: PL, rows: [{ memberId: id['小川 陽向'], date: today, bp: '105', sq: '150', dl: '150', note: '' }] }).ok, '（マックスを入れる）');
  api({ op: 'saveWorkout', token: PL, date: today, items: [{ n: 'ベンチプレス', w: 60, r: 5, s: 1 }], note: '' }); d = open(); ok(counted === 0, 'マックス・やったメニューを入れたあとに開いた人も、数え終わるのを待たない');
  const own = api({ op: 'memberHistory', token: PL, memberId: id['小川 陽向'] }); ok(own.ok && own.xb && own.xb.wk.length === 1, '自分のページの称号の材料には、入れた分がすぐ入る');
  const b4 = d.titles[id['小川 陽向']]; gas.run('pushHourly'); d = open(); ok(counted === 1 && d.titles[id['小川 陽向']] && d.titles[id['小川 陽向']] !== b4, '1時間ごとの処理が数え直し、名前の横の称号に出る（' + b4 + ' → ' + d.titles[id['小川 陽向']] + '）');
  wasTitles(); later(170); open(); ok(counted === 0, '1時間ごとの処理が2回休んでも、しまった分を使う'); later(20); open(); ok(counted === 1, '3時間より古ければ、その場で数え直す（1時間ごとの処理が止まっているとき）');
  Object.assign(lib, o);
  const hl = JSON.parse(gas.props.getProperty('HOURLY_LAST')); ok('roster' in hl.steps && 'titles' in hl.steps, '1時間ごとの処理の時間の記録に、名簿と称号も入る');
}
section('速さの記録（2.34.0）：時間の区切りごとの件数だけ。だれの・どの端末の記録かは残さない');
{
  const P = () => Object.keys(gas.props.getProperties()).filter((k) => /^PERF_/.test(k)), send = (o) => api(Object.assign({ op: 'perf', v: '2.34.0', k: 'i', s: 1, f: 4 }, o));
  ok(send().saved && send({ s: 0 }).saved && send({ k: 'a', s: 3, f: 6 }).saved, 'ログインしなくても送れる（ログインの印は付けない）');
  ok(P().length === 1 && gas.props.getProperty(P()[0]) === JSON.stringify({ [gas.run('today_').slice(5) + '|2.34.0|i']: '1,1,0,0,0,0,0,0/0,0,0,0,2,0,0,0', [gas.run('today_').slice(5) + '|2.34.0|a']: '0,0,0,1,0,0,0,0/0,0,0,0,0,0,1,0' }), '残るのは、日付・版・機種の種類・区切りごとの件数だけ', gas.props.getProperty(P()[0]));
  const before = gas.props.getProperty(P()[0]); send({ token: PL, device: 'abcdef0123456789abcd', name: '小川' }); ok(!/abcdef|小川|M00/.test(JSON.stringify(gas.props.getProperty(P()[0]))) && !gas.sheet('操作履歴').data.some((x) => /perf|速さ/.test(x.join('|'))), '余分なものが付いてきても残さない・操作履歴にも書かない');
  const b2 = gas.props.getProperty(P()[0]); [{ s: 8 }, { f: -1 }, { s: '1' }, { v: 'x' }, { k: 'z' }, { v: '2.34.0|a' }, { s: 1.5 }].forEach((o) => { ok(send(o).saved === false, '形のちがうものは数えない：' + JSON.stringify(o)); }); ok(b2 === gas.props.getProperty(P()[0]) && b2 !== before, '（数えていない）');
  gas.cache.put('perf:' + gas.run('today_'), '300'); ok(send().saved === false, '1日300件まで（だれでも送れるので）'); gas.cache.remove('perf:' + gas.run('today_'));
  { // キャッシュは6時間で消える。消えても、その日の分は残してある数で断る
    const K = P()[0], keep = gas.props.getProperty(K), w = JSON.parse(keep), D = gas.run('today_').slice(5), had = Object.keys(w).filter((k) => k.startsWith(D + '|')).reduce((n, k) => n + w[k].split('/')[0].split(',').reduce((x, y) => x + Number(y), 0), 0);
    w[D + '|2.34.0|p'] = (299 - had) + ',0,0,0,0,0,0,0/' + (299 - had) + ',0,0,0,0,0,0,0'; w['01-01|2.34.0|i'] = '500,0,0,0,0,0,0,0/500,0,0,0,0,0,0,0'; gas.props.setProperty(K, JSON.stringify(w));
    const a1 = send().saved, a2 = send().saved, a3 = send({ v: '2.40.0', k: 'a' }).saved; ok(had > 0 && a1 === true && a2 === false && a3 === false, 'キャッシュが消えても、1日300件まで（版や機種を変えても。ほかの日の分は数えない）', [had, a1, a2, a3]);
    gas.props.setProperty(K, keep); gas.cache.remove('perf:' + gas.run('today_'));
  }
  ok(api({ op: 'perfStats', token: PL }).error === 'forbidden' && api({ op: 'perfStats', token: MG }).error === 'forbidden' && api({ op: 'perfStats' }).error === 'auth', '見られるのは管理者だけ');
  gas.shiftDays(7); send({ v: '2.35.0' }); r = api({ op: 'perfStats', token: A }); const i34 = r.rows.find((x) => x.v === '2.34.0' && x.k === 'i');
  ok(r.ok && r.rows.length === 3 && r.rows[0].v === '2.35.0' && i34.s[1] === 2 && i34.f[4] === 3 && i34.from === i34.to, '版と機種の種類ごとに足して返す（新しい版から）', r.rows);
  gas.shiftDays(7 * 13); send({ v: '2.36.0' }); ok(P().length === 1, '12週間より前の分は消える', P()); gas.shiftDays(-7 * 14); P().forEach((k) => gas.props.deleteProperty(k));
}
section('サムネイルは要る行だけ読む（F-015）・保存のロックの中で全部の記録を読まない（F-016）');
{
  // 読む量をはかる（シートの getValues を数える）
  const probe = gas.ss.sheets[0].getRange(1, 1), RP = Object.getPrototypeOf(probe), orig = RP.getValues;
  let log = [];
  RP.getValues = function () { const v = orig.call(this); log.push({ sh: this.sh.name, lock: gas.lockHeld(), cells: v.length * (v[0] ? v[0].length : 0), chars: v.reduce((a, r) => a + r.reduce((b, x) => b + String(x).length, 0), 0) }); return v; };
  try {
    // サムネイル：大きなサムネイルの行を300行ならべ、離れた2つだけ取る
    const ts = gas.sheet('動画のサムネイル'), big = 'T'.repeat(12000);
    const n0 = ts.data.length;
    for (let i = 0; i < 300; i++) ts.data.push(['zz' + i, big + i]);
    ts.maxRows = ts.data.length + 100;
    log = [];
    const th = gas.run('withReq', (f) => f.clipThumbsSheet_({ zz5: 1, zz290: 1 }));
    const thumbChars = log.filter((x) => x.sh === '動画のサムネイル').reduce((a, x) => a + x.chars, 0);
    ok(th.zz5 === big + '5' && th.zz290 === big + '290', '離れた2つのサムネイルを取れる');
    ok(thumbChars < 12000 * 4 + 20000, 'あいだの行は読まない（読んだ ' + Math.round(thumbChars / 1000) + '千字。前は約' + Math.round(286 * 12000 / 1000) + '千字）');
    log = [];
    const th2 = gas.run('withReq', (f) => f.clipThumbsSheet_({ zz10: 1, zz11: 1, zz13: 1 }));
    ok(th2.zz10 && th2.zz11 && th2.zz13 && log.filter((x) => x.sh === '動画のサムネイル' && x.chars > 10000).length === 1, '近い行（あいだが3行まで）は、まとめて1回で読む');
    ts.data.splice(n0);
    // 記録：1年分くらいの記録をならべてから、マネージャーが1人を記録する
    const rs = gas.sheet('実施記録'), head = rs.data[0];
    const pl = api({ op: 'state', token: A }).members.filter((m) => m.player && m.active);
    let d0 = '2025-11-01';
    for (let i = 0; i < 300; i++) { const d = new Date(Date.parse(d0) + i * 86400000).toISOString().slice(0, 10); pl.forEach((m, k) => { if ((i + k) % 3) rs.data.push(head.map((h) => ({ '部員ID': m.id, '日付': d, '実施状況': '実施', 'メニュー対象': '0', '記録者ID': id['マネ 花子'], '記録日時': d + ' 20:00:00' })[h] || '')); }); }
    rs.maxRows = rs.data.length + 500;
    gas.forget(); gas.props.setProperty('DV', 'f016-' + Date.now());
    api({ op: 'state', token: MG }); // 作り置きを作る
    const rows = rs.data.length - 1, full = rows * head.length;
    log = [];
    const today = gas.run('today_');
    const who = pl.find((m) => !rs.data.some((x) => x[0] === m.id && x[1] === today));
    r = api({ op: 'saveRecords', token: A, date: today, items: [{ memberId: who.id, done: true }] });
    const recIn = log.filter((x) => x.sh === '実施記録' && x.lock), recOut = log.filter((x) => x.sh === '実施記録' && !x.lock);
    const inL = recIn.reduce((a, x) => a + x.cells, 0), inMax = Math.max(0, ...recIn.map((x) => x.cells));
    ok(r.ok && inMax < full / 2 && inL < full / 2, '保存のロックの中では、全部の記録を読まない（日付の列とその日の行だけ：' + inL + 'セル／全部で' + full + 'セル）');
    ok(recOut.filter((x) => x.cells > full / 2).length === 1, '節目を数えるための全部の読み込みは、ロックの外で1回だけ（' + recOut.map((x) => x.cells).join('・') + 'セル）');
    log = [];
    const s1 = api({ op: 'state', token: A });
    ok(s1.records.some((x) => x[0] === who.id && x[1] === today) && log.filter((x) => x.sh === '実施記録').length === 0, '保存のあとの画面の読み込みは、その読み込み（作り置き）を使う（シートを読み直さない）');
    // 1週間まとめての保存も、ロックの中では全部を読まない
    log = [];
    const ws = (() => { const d = new Date(Date.parse(today)); const w = d.getUTCDay(); return new Date(Date.parse(today) - ((w + 6) % 7) * 86400000).toISOString().slice(0, 10); })();
    const who2 = pl.filter((m) => m.id !== who.id).slice(0, 2);
    r = api({ op: 'saveRecordsWeek', token: A, days: [{ date: ws, items: who2.map((m) => ({ memberId: m.id, done: true })) }] });
    const wIn = log.filter((x) => x.sh === '実施記録' && x.lock);
    ok(r.ok && r.records.length >= 2 && Math.max(0, ...wIn.map((x) => x.cells)) < full / 2, '1週間まとめての保存も、ロックの中では全部を読まない（' + wIn.map((x) => x.cells).join('・') + 'セル）');
  } finally { RP.getValues = orig; }
}
section('ログイン・安全（監査Low②）');
{
  const today = gas.run('today_');
  const sesOf = (mid) => gas.sheet('ログイン').data.slice(1).filter((x) => x[1] === mid).length;
  // A-020：部員・見るだけの人も、自分のログイン中の端末を見て、ほかの端末をログアウトできる（見えるのは自分の端末だけ）
  const PLb = api({ op: 'login', memberId: id['小川 陽向'], pin: 'ogawa-pin-4', deviceName: 'iPad' }).token;
  const ss = api({ op: 'sessions', token: PL });
  ok(ss.ok && ss.sessions.length === sesOf(id['小川 陽向']) && ss.sessions.length >= 2 && ss.sessions.filter((x) => x.current).length === 1, '部員は、自分のログイン中の端末を見られる（自分の分だけ：' + ss.sessions.length + '台）');
  const vcKey = api({ op: 'sessions', token: VC }).sessions[0].key;
  ok(api({ op: 'logoutSession', token: PL, key: vcKey }).error === 'not_found' && api({ op: 'state', token: VC }).me, 'ほかの人の端末はログアウトできない');
  ok(api({ op: 'logoutSession', token: PL, key: 'others' }).removed >= 1 && !api({ op: 'state', token: PLb }).me && api({ op: 'state', token: PL }).me, '部員が「この端末以外をすべてログアウト」できる（なくしたスマホ）。自分の端末はそのまま');
  ok(api({ op: 'sessions', token: G }).ok && api({ op: 'sessions', token: G }).sessions.length >= 1, '見るだけの人も、自分のログイン中の端末を見られる');
  // F-013：処理時間の内訳（timing:1）は、本番では管理者だけ
  ok(!api({ op: 'state', token: PL, timing: 1 })._t && !api({ op: 'ping', timing: 1 })._t && !!api({ op: 'state', token: A, timing: 1 })._t, '処理時間の内訳は、本番では管理者にだけ返す（部員・ログインなしには返さない）');
  // E-013：応援・要望の「1日○件まで」は、ログインした人ごとと部全体で数える（端末の番号を変えても超えられない）
  const target = id['前田 剛'], dev = (n) => ('d' + n + '000000000000000000').slice(0, 16).replace(/[^0-9a-f]/g, 'a');
  gas.cache.put('stamp:u:' + id['小川 陽向'] + ':' + today, '300');
  ok(api({ op: 'stamp', token: PL, target: target, event: 'g:e013', kind: 'clap', device: dev(1) }).error === 'too_many' && api({ op: 'stamp', token: PL, target: target, event: 'g:e013', kind: 'clap', device: dev(2) }).error === 'too_many', '応援は1人1日300件まで（端末の番号を変えても同じ）');
  ok(api({ op: 'stamp', token: VC, target: target, event: 'g:e013', kind: 'clap', device: dev(1) }).ok, 'ほかの人は送れる（同じ端末の番号でも）');
  gas.cache.put('stamp:all:' + today, '3000');
  ok(api({ op: 'stamp', token: CP, target: target, event: 'g:e013', kind: 'fire', device: dev(3) }).error === 'too_many', '部全体で1日3000件まで');
  gas.cache.remove('stamp:all:' + today); gas.cache.remove('stamp:u:' + id['小川 陽向'] + ':' + today);
  gas.cache.put('fb:u:' + id['小川 陽向'] + ':' + today, '10');
  ok(api({ op: 'feedback', token: PL, kind: 'idea', text: 'テスト', device: dev(4) }).error === 'too_many', '要望は1人1日10件まで（端末の番号を変えても同じ）');
  gas.cache.put('fb:all:' + today, '40');
  ok(api({ op: 'feedback', token: VC, kind: 'idea', text: 'テスト', device: dev(5) }).error === 'too_many', '要望は部全体で1日40件まで（1件ごとに管理者へ通知が行くので）');
  gas.cache.remove('fb:all:' + today); gas.cache.remove('fb:u:' + id['小川 陽向'] + ':' + today);
  // A-021：見るだけの人（監督・コーチなど）も要望・不具合を送れる。一覧には「（見るだけ）」と名前が出る
  ok(api({ op: 'feedback', token: G, kind: 'bug', text: '監督からの不具合の知らせ', device: dev(6) }).ok, '見るだけの人も要望・不具合を送れる（以前は「送る人が見つかりません」）');
  ok(api({ op: 'feedbackList', token: A }).feedback.some((f) => f.text === '監督からの不具合の知らせ' && f.from === '山田 監督（見るだけ）'), '管理者の一覧には「山田 監督（見るだけ）」と出る');
  // E-015：ログインしていない画面のエラーは、部全体で1日30行まで・「（ログイン前の画面）」として残す。ログイン中の人はその人の名前で
  const errRows = (name) => gas.sheet('操作履歴').data.filter((x) => x[2] === name && x[4] === '画面のエラー').length;
  const anon0 = errRows('（ログイン前の画面）');
  for (let i = 0; i < 35; i++) api({ op: 'clientError', message: 'テストのエラー ' + i, device: dev(10 + Math.floor(i / 10)), src: 'app.js', line: i + 1 });
  ok(errRows('（ログイン前の画面）') - anon0 === 30, 'ログイン前の画面のエラーは、部全体で1日30行まで（35回送って30行）');
  api({ op: 'clientError', token: PL, message: 'ログイン中のエラー', device: dev(20), src: 'app.js', line: 1 });
  ok(errRows('小川 陽向') === 1, 'ログイン中の人の画面のエラーは、その人の名前で残る（ログイン前の分の上限とは別）');
}

section('見るだけの人を消す（guestDelete）');
{
  const EP = 'https://fcm.googleapis.com/fcm/send/guest-device:APA91b-prod';
  r = api({ op: 'pushRegister', token: G, sub: { endpoint: EP }, memberId: '', kinds: ['clipnew'] });
  ok(r.ok && gas.sheet('通知の宛先').data.some((x) => x.includes(EP)), '見るだけの人も通知を登録できる');
  const gid = api({ op: 'state', token: G }).me.id;
  ok(api({ op: 'guestDelete', token: MG, id: gid }).error === 'forbidden', '管理者以外は消せない');
  r = api({ op: 'guestDelete', token: A, id: gid });
  ok(r.ok, '管理者が消せる');
  ok(!api({ op: 'state', token: G }).me, '消すと、その人のログインは切れる');
  ok(!api({ op: 'state' }).guests.some((g) => g.id === gid), 'ログインの画面の一覧から消える');
  ok(api({ op: 'login', memberId: gid, pin: 'guest-pin-91' }).error === 'login_failed', '前の暗証番号でもログインできない');
  ok(!gas.sheet('通知の宛先').data.some((x) => x.includes(EP)), 'その人の通知の宛先も消える（消した人に通知が届かない）');
  ok(gas.sheet('操作履歴').data.some((x) => x.join('|').includes('見るだけの人を削除') && x.join('|').includes('山田 監督')), '操作履歴に残る');
  ok(api({ op: 'guestDelete', token: A, id: gid }).error === 'not_found', 'もう一度消そうとしても「見つかりません」（二重に消さない）');
}

console.log('\n合格 ' + pass + ' / 不合格 ' + fail);
if (fail) console.log('不合格：\n- ' + failed.join('\n- '));
process.exit(fail ? 1 : 0);
