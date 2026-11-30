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
function ok(cond, label) {
  if (cond) { pass++; console.log('  ✓ ' + label); } else { fail++; failed.push(label); console.log('  ✗ ' + label); }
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
    ['saveRecords', { date: 'x', items: [] }, MGR],
    ['saveRecordsWeek', { days: [] }, MGR],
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
    ['trash', {}, MGR],
    ['restoreRecord', { id: 'nope' }, MGR],
    ['resetIcon', { memberId: 'nope' }, MGR],
    ['saveBody', { rows: [] }, STAFF],
    ['deleteBody', { id: 'nope' }, STAFF],
    ['saveBodyGoal', { memberId: 'nope' }, STAFF],
    ['sessions', {}, STAFF],
    ['logoutSession', { key: 'nope' }, STAFF],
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
  ok(api({ op: 'logs', token: A }).ok && api({ op: 'feedbackList', token: A }).ok && api({ op: 'trash', token: MG }).ok && api({ op: 'sessions', token: VC }).ok, '読むだけの操作は、できる人には中身が返る');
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
  const s1 = JSON.stringify(api({ op: 'state', token: A }), (k, v) => (k === '_t' ? undefined : v));
  gas.forget();
  const s2 = JSON.stringify(api({ op: 'state', token: A }), (k, v) => (k === '_t' ? undefined : v));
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
