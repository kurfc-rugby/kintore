// setlog（v3・テスト環境）の自動テスト：node dev/test-setlog.js
// 部員全員のログイン・自分で登録・見るだけの人・動画（撮る→自動で実施した→審議→取り消し→撮り直しは確認待ち→3か月で消える）
const { create, seedMaster } = require('./mock-gas');
const L = require('../logic.js');

let pass = 0, fail = 0;
const failed = [];
function section(t) { console.log('\n■ ' + t); }
function ok(cond, label) {
  if (cond) { pass++; console.log('  ✓ ' + label); } else { fail++; failed.push(label); console.log('  ✗ ' + label); }
}

const gas = create();
gas.setToday('2026-11-17'); // 火曜日
seedMaster(gas, [
  { name: '前田 剛', grade: '4年' }, { name: '石川 大地', grade: '4年' }, { name: '森 健太', grade: '3年' },
  { name: '橋本 侑青', grade: '4年' }, { name: '小川 陽向', grade: '3年' }, { name: 'マネ 花子', grade: '2年', role: 'マネージャー' }
]);
// シートのキャッシュの確かめ：state を読むたびに、キャッシュを使わずにもう一度読んで、同じになるかを見る
const api0 = gas.api;
let tcChecks = 0;
const tcBad = [];
// now（サーバーの今の時刻：D-013）は読むたびに変わるので、いちばん外側の now だけ比べない
const tcStrip = (s) => JSON.stringify(s, function (k, v) { return k === '_t' || (k === 'now' && this === s) ? undefined : v; });
const NO_AFTER_T = { wkPRs: 1, wkNames: 1, workouts: 1, ping: 1, aiProgress: 1, state: 1, login: 1, logout: 1, register: 1, viewLogin: 1, changePin: 1, clipStart: 1, clipDraft: 1, clipDraftDrop: 1, clipUpload: 1, clipVideo: 1, clips: 1, clipThumbs: 1, icons: 1, logs: 1, sessions: 1, trash: 1, feedbackList: 1, feedbackMine: 1, memberHistory: 1, menuArchive: 1, pushInbox: 1, pushMove: 1, clientError: 1 };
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
const adminPin = gas.run('registerAdmin_', '橋本 侑青');
let st = api({ op: 'state' });
const id = {};
st.members.forEach((m) => { id[m.name] = m.id; });
let r = api({ op: 'login', memberId: id['橋本 侑青'], pin: adminPin });
api({ op: 'changePin', token: r.token, oldPin: adminPin, newPin: 'admin-pin-01' });
let A = api({ op: 'login', memberId: id['橋本 侑青'], pin: 'admin-pin-01' }).token;
// マネージャー
const ROLE = (name, role) => gas.accountingEdit((sh) => { const k = sh.data.findIndex((x) => x[0] === name); sh.data[k][sh.data[0].indexOf('役割')] = role; }); // 権限は名簿の役割で決まる（マネ 花子は名簿でマネージャー）
const mt = api({ op: 'resetPin', token: A, id: id['マネ 花子'] });
const ml = api({ op: 'login', memberId: id['マネ 花子'], pin: mt.tempPin });
api({ op: 'changePin', token: ml.token, oldPin: mt.tempPin, newPin: 'manager-pin-1' });
let MG = api({ op: 'login', memberId: id['マネ 花子'], pin: 'manager-pin-1' }).token;
if (process.env.DBG) console.log('MG', JSON.stringify(api({ op: 'state', token: MG }).me));

section('本番（setlog なし）は今までどおり');
ok(api({ op: 'state' }).members && !api({ op: 'state' }).needLogin, 'ログインしなくても見られる');
ok(api({ op: 'register', memberId: id['森 健太'], pin: 'mori-pin-1' }).error === 'forbidden', '部員の登録はできない');
ok(api({ op: 'login', memberId: id['森 健太'], pin: 'x' }).error === 'login_failed', '一般部員はログインできない');

section('テスト環境にする');
gas.run('withReq', (f) => f.setupTestEnv());
ok(gas.props.getProperty('ENV') === 'test' && gas.props.getProperty('SETLOG') === '1', 'ENV=test・SETLOG=1');
ok(api({ op: 'state', token: A }).needLogin, 'テスト環境にすると、ログインはいったん全部切れる');
A = api({ op: 'login', memberId: id['橋本 侑青'], pin: 'admin-pin-01' }).token;
MG = api({ op: 'login', memberId: id['マネ 花子'], pin: 'manager-pin-1' }).token;
ok(A && MG, '幹部は今までの暗証番号でログインできる');

section('ログインしていない人');
st = api({ op: 'state' });
ok(st.needLogin && !st.members && !st.records && st.people.length >= 5 && st.people.every((p) => 'reg' in p && !('pinHash' in p)), 'ログインの画面に出す名前の一覧だけ（記録などは出さない）');
ok(st.people.find((p) => p.id === id['橋本 侑青']).staff && st.people.find((p) => p.id === id['橋本 侑青']).reg, '幹部・登録済みがわかる');
ok(api({ op: 'memberHistory', memberId: id['森 健太'] }).error === 'auth', 'ほかの読み取りもログインが必要');
ok(api({ op: 'stamp', target: id['森 健太'], event: 'g:2026-11-16', kind: 'clap', device: 'aaaaaaaaaaaaaaaa' }).error === 'auth', '応援もログインが必要');

section('部員が自分で登録');
r = api({ op: 'register', memberId: id['森 健太'], pin: '12345', deviceName: 'Android' });
ok(r.error === 'bad_pin', '暗証番号は6文字以上');
r = api({ op: 'register', memberId: id['森 健太'], pin: 'mori-pin-1', deviceName: 'Android' });
ok(r.ok && r.token && r.me.perm === 'member', '名前を選んで暗証番号を決めると、そのままログインする');
const MORI = r.token;
ok(api({ op: 'register', memberId: id['森 健太'], pin: 'other-pin-1' }).error === 'already', '登録済みの名前は登録できない（なりすまし防止）');
ok(api({ op: 'register', memberId: id['マネ 花子'], pin: 'other-pin-1' }).error === 'already', '登録済みの幹部の名前も登録できない');
{ // マネージャー・主将・副主将も、選手と同じく自分で暗証番号を決めて登録する。管理者だけは発行
  api({ op: 'saveMember', token: A, member: { id: id['前田 剛'], perm: 'admin' } });
  ok(api({ op: 'register', memberId: id['前田 剛'], pin: 'maeda-pin-1' }).error === 'staff', '管理者は自分で登録できない（ほかの管理者が暗証番号を出す）');
  const lg = api({ op: 'state' }).people.find((x) => x.id === id['前田 剛']);
  ok(lg && lg.admin === true && lg.staff === true, 'ログインの画面に、管理者かどうかが出る');
  const bp = api({ op: 'bulkPerms', token: A, rows: [{ id: id['前田 剛'], perm: 'member' }] });
  ROLE('前田 剛', 'マネージャー');
  ok(bp.ok && bp.pins.length === 0 && api({ op: 'state', token: A }).members.find((m) => m.id === id['前田 剛']).perm === 'manager', '名簿の役割をマネージャーにすると権限もマネージャー（暗証番号は発行しない・本人が登録する）');
  const rg = api({ op: 'register', memberId: id['前田 剛'], pin: 'maeda-pin-1', deviceName: 'Android' });
  ok(rg.ok && rg.token && rg.me.perm === 'manager', 'マネージャーも名前を選んで暗証番号を決めると、そのままログインする');
  ok(gas.sheet('操作履歴').data.some((row) => row.join('|').includes('部員の登録') && row.join('|').includes('前田 剛')), '幹部の登録も操作履歴に残る');
  ok(api({ op: 'state', token: A }).regs[id['前田 剛']] === 1, '管理者の「部員の登録」に幹部も出る');
  ok(api({ op: 'unregister', token: A, memberId: id['前田 剛'] }).ok, '管理者は幹部の登録も消せる（なりすましのとき）');
  ok(api({ op: 'state', token: rg.token }).needLogin === true || api({ op: 'state', token: rg.token }).me == null, '登録を消すと、その端末はログアウトになる');
  ok(api({ op: 'register', memberId: id['前田 剛'], pin: 'maeda-pin-2' }).ok, '本人がもう一度登録できる');
  ROLE('前田 剛', '部員');
  const back = api({ op: 'login', memberId: id['前田 剛'], pin: 'maeda-pin-2' });
  ok(back.ok && back.me.perm === 'member', '役職を一般部員に戻しても、自分で決めた暗証番号はそのまま（ログインし直すだけ）');
  ok(api({ op: 'unregister', token: A, memberId: id['橋本 侑青'] }).error === 'staff', '管理者の登録は消せない（暗証番号の発行で出し直す）');
}
ok(gas.sheet('操作履歴').data.some((row) => row.join('|').includes('部員の登録')), '登録は操作履歴に残る');
st = api({ op: 'state', token: MORI });
ok(st.me && st.me.perm === 'member' && st.members && st.records && st.clipCode >= 10 && st.clipCode <= 99 && Array.isArray(st.clips), 'ログインした部員は全部見られる（今日の数字・動画の一覧つき）');
ok(api({ op: 'saveRecords', token: MORI, date: '2026-11-17', items: [{ memberId: id['森 健太'], done: true }] }).error === 'forbidden', '部員は記録画面からは記録できない');
const ISHI = api({ op: 'register', memberId: id['石川 大地'], pin: 'ishi-pin-1' }).token;
ok(api({ op: 'login', memberId: id['森 健太'], pin: 'mori-pin-1' }).ok, '登録した暗証番号でほかの端末からもログインできる');

section('開くたびにログインの期限をのばす');
const ses = () => gas.sheet('ログイン').data.slice(1).filter((row) => row[1] === id['森 健太']).map((row) => row[4]);
const exp0 = ses()[0];
gas.shiftDays(100);
api({ op: 'state', token: MORI });
const exp1 = ses()[0];
ok(exp1 > exp0 && exp1.slice(0, 10) === L.addDays(gas.run('today_'), 180), '100日後に開くと、そこから180日にのびる（' + exp0.slice(0, 10) + ' → ' + exp1.slice(0, 10) + '）');
gas.shiftDays(170);
ok(api({ op: 'state', token: MORI }).me, '170日あいても、のびているのでログインしたまま');
gas.shiftDays(181);
ok(!api({ op: 'state', token: MORI }).me, '181日あくと切れる');
gas.shiftDays(-451);
const MORI2 = api({ op: 'login', memberId: id['森 健太'], pin: 'mori-pin-1' }).token;

section('管理者：登録を消す（なりすましのとき）');
const kon = api({ op: 'register', memberId: id['小川 陽向'], pin: 'fake-pin-1' }).token;
ok(api({ op: 'unregister', token: MG, memberId: id['小川 陽向'] }).error === 'forbidden', '登録を消せるのは管理者だけ');
ok(api({ op: 'unregister', token: A, memberId: id['小川 陽向'] }).ok, '管理者が登録を消せる');
ok(!api({ op: 'state', token: kon }).me, '消すとその人のログインは切れる');
ok(api({ op: 'register', memberId: id['小川 陽向'], pin: 'real-pin-1' }).ok, '本人がもう一度登録できる');

section('見るだけの人');
r = api({ op: 'guestSave', token: A, name: '山田 監督', note: '監督' });
ok(r.ok && /^G\d{3}$/.test(r.guest.id) && /^\d{6}$/.test(r.tempPin), '管理者が作ると仮の暗証番号が出る');
const gid = r.guest.id;
ok(api({ op: 'state' }).guests.some((g) => g.id === gid), 'ログインの画面の一覧に出る');
r = api({ op: 'login', memberId: gid, pin: r.tempPin });
ok(r.ok && r.me.perm === 'guest' && r.me.mustChange, '仮の暗証番号でログインすると、まず変更を求める');
const gtmp = r.token;
ok(api({ op: 'changePin', token: gtmp, oldPin: 'x', newPin: 'guest-pin-1' }).error === 'login_failed', '今の暗証番号が違うと変えられない');
const gpin = api({ op: 'guestSave', token: A, id: gid, name: '山田 監督', note: '監督', reissue: true }).tempPin;
const G0 = api({ op: 'login', memberId: gid, pin: gpin }).token;
ok(api({ op: 'changePin', token: G0, oldPin: gpin, newPin: 'guest-pin-1' }).ok, '暗証番号を変えられる');
const G = api({ op: 'login', memberId: gid, pin: 'guest-pin-1' }).token;
st = api({ op: 'state', token: G });
ok(st.me && st.me.perm === 'guest' && st.members && st.records, '見るだけの人も全部見られる');
ok(api({ op: 'clipFlag', token: G, id: 'x', on: true }).error === 'forbidden', '見るだけの人は「審議」を押せない');
{ // 応援の「送った人」は、ログインした本人だけ（端末に残っていた名前や、ほかの人の名前を名乗れない）
  const tg = id['森 健太'], ev = 'g:2026-11-02';
  let rs = api({ op: 'stamp', token: G, target: tg, event: ev, kind: 'clap', device: 'a0a0a0a0a0a0a0a0', from: id['石川 大地'] });
  ok(rs.ok && !(rs.stamp.f || []).some((x) => x === id['石川 大地'] || (x && x.id === id['石川 大地'])), '見るだけの人の応援は、名前なし（選手の名前を名乗れない）');
  rs = api({ op: 'stamp', token: MG, target: tg, event: ev, kind: 'fire', device: 'b1b1b1b1b1b1b1b1', from: id['石川 大地'] });
  ok(rs.ok && JSON.stringify(rs.stamp.f || []).indexOf(id['マネ 花子']) >= 0 && JSON.stringify(rs.stamp.f || []).indexOf(id['石川 大地']) < 0, 'ログインした人の応援は、その人の名前（ほかの人を名乗れない）');
}

section('動画を出す → 自動で「実施した」');
const today = gas.run('today_');
const code = gas.run('withReq', (f) => f.clipCode_(today));
const vid = Buffer.from('fake-video-' + 'x'.repeat(2000)).toString('base64');
const thumb = Buffer.from('fake-jpeg').toString('base64');
const jst = (minAgo) => new Date(Date.now() + gas.clock.offset + 9 * 3600000 - minAgo * 60000).toISOString().replace('T', ' ').slice(0, 19);
const at = jst(5);
r = api({ op: 'clipUpload', token: MORI2, mime: 'video/mp4', data: vid, thumb, recordedAt: at, code: code + 1 });
ok(r.error === 'bad_code', '今日の数字が違うと受け取らない（アプリの中のカメラで撮ったものだけ）');
r = api({ op: 'clipUpload', token: MORI2, mime: 'video/mp4', data: vid, thumb, recordedAt: L.addDays(today, -2) + ' 18:40:00', code: gas.run('withReq', (f) => f.clipCode_(L.addDays(today, -2))) });
ok(r.error === 'too_late', '撮ってから24時間以上たったものは受け取らない');
r = api({ op: 'clipUpload', token: MORI2, mime: 'image/gif', data: vid, thumb, recordedAt: at, code });
ok(r.error === 'bad_type', '動画以外は受け取らない');
r = api({ op: 'clipUpload', token: MG, mime: 'video/mp4', data: vid, thumb, recordedAt: at, code });
ok(r.error === 'not_player', '選手以外（マネージャー）は出せない');
r = api({ op: 'clipUpload', token: MORI2, mime: 'video/mp4', data: vid, thumb, recordedAt: at, code });
ok(r.ok && r.clip.st === 'ok' && r.recorded && r.records.some((x) => x[0] === id['森 健太'] && x[1] === today && x[2] === 1), '出すと、撮った日が自動で「実施した」になる');
const clip1 = r.clip.id;
ok(Object.keys(gas.drive.files).length === 1 && gas.drive.folders[gas.props.getProperty('CLIP_FOLDER')].name.includes('テスト'), '動画はドライブの「テスト」のフォルダに入る');
r = api({ op: 'clipUpload', token: MORI2, mime: 'video/mp4', data: vid, thumb, recordedAt: at, code });
ok(r.ok && r.again && r.clip.id === clip1 && Object.keys(gas.drive.files).length === 1, '同じ動画を送り直しても二重にならない');
st = api({ op: 'state', token: ISHI });
ok(st.clips.some((c) => c.id === clip1 && c.m === id['森 健太'] && c.nf === undefined), 'ほかの部員の一覧に出る（「審議」の数は幹部だけ）');
r = api({ op: 'clips', token: ISHI });
ok(r.ok && r.clips[0].id === clip1 && r.clips[0].th === thumb, '一覧はサムネイルつき');
{ // 一覧だけすぐ返す（nothumb）。サムネイルは clipThumbs で、見られるものの分だけ
  const r2 = api({ op: 'clips', token: MG, nothumb: true });
  ok(r2.ok && r2.clips.length === r.clips.length && r2.clips.every((c) => c.th === undefined), 'nothumb のときは一覧だけ（サムネイルなし）');
  const t = api({ op: 'clipThumbs', token: MG, ids: [clip1, 'nope'] });
  ok(t.ok && t.th[clip1] === thumb && t.th.nope === '', 'clipThumbs で、指定した動画のサムネイルだけ取れる（無いものは空）');
  ok(api({ op: 'clipThumbs', ids: [clip1] }).error, 'ログインしていないと、サムネイルは取れない');
}
r = api({ op: 'clipVideo', token: G, id: clip1 });
ok(r.ok && r.mime === 'video/mp4' && r.data === vid, '動画を見られる（見るだけの人も）');

section('審議 → 幹部の確認');
const MEP = 'https://fcm.googleapis.com/fcm/send/manager-device:APA91b-test', PEP = 'https://fcm.googleapis.com/fcm/send/player-device:APA91b-test';
r = api({ op: 'pushRegister', token: MG, sub: { endpoint: MEP }, memberId: '', kinds: ['clipq', 'goal'] });
ok(r.ok && r.push.kinds.join() === 'clipq', 'マネージャーは「動画の確認」の通知を受け取れる（選手でないので「今週あと○回」は無し）');
r = api({ op: 'pushRegister', token: ISHI, sub: { endpoint: PEP }, memberId: id['石川 大地'], kinds: ['clipq', 'goal'] });
ok(r.ok && r.push.kinds.join() === 'goal', '選手は「動画の確認」を受け取れない');
ok(api({ op: 'clipFlag', token: MORI2, id: clip1, on: true }).error === 'own', '自分の動画には押せない');
gas.push.sent.length = 0;
r = api({ op: 'clipFlag', token: ISHI, id: clip1, on: true, reason: '  途中から休んでいる  ' });
ok(r.ok && r.clip.mine, '部員が「審議」を押せる');
ok(r.clip.fw === undefined, '押した部員本人にも、理由は返さない（幹部だけ：2.31.6）');
ok(api({ op: 'clipFlag', token: ISHI, id: clip1, on: true, reason: 'あ'.repeat(81) }).error === 'too_long', '理由は80字まで（2.31.6）');
{ const msg = api({ op: 'pushInbox', endpoint: MEP }).messages[0];
  ok(gas.push.sent.length === 1 && gas.push.sent[0].url === MEP && /審議/.test(msg.title), '「審議」がつくと、マネージャー（動画の確認をオン）に通知が届く');
  ok(/押した人：石川 大地/.test(msg.body), '幹部への通知に、審議を押した人の名前が入る（2.31.3）');
  ok(/理由：途中から休んでいる）/.test(msg.body), '幹部への通知に、審議の理由も入る（前後の空白は消す。2.31.6）'); }
st = api({ op: 'state', token: MG });
ok(st.clipQueue === 1 && st.clips.find((c) => c.id === clip1).nf === 1, '幹部には確認が要る数と「審議」の数が出る');
ok(JSON.stringify(st.clips.find((c) => c.id === clip1).fb) === JSON.stringify([id['石川 大地']]), '幹部には、審議を押した人（だれか）も出る（2.31.3）');
ok(JSON.stringify(st.clips.find((c) => c.id === clip1).fw) === JSON.stringify({ [id['石川 大地']]: '途中から休んでいる' }), '幹部には、審議の理由も出る（2.31.6）');
{ // 外すと理由も消える・理由なしで押し直すと理由は出ない
  ok(api({ op: 'clipFlag', token: ISHI, id: clip1, on: false }).ok && api({ op: 'state', token: MG }).clips.find((c) => c.id === clip1).fw === undefined, '審議を外すと、その人の理由も消える（2.31.6）');
  ok(api({ op: 'clipFlag', token: ISHI, id: clip1, on: true }).ok && api({ op: 'state', token: MG }).clips.find((c) => c.id === clip1).fw === undefined, '理由を書かずに押すと、理由は出ない（任意：2.31.6）');
  ok(api({ op: 'clipFlag', token: ISHI, id: clip1, on: true, reason: '途中から休んでいる' }).ok, '（理由を書いて押し直す）');
  api({ op: 'pushInbox', endpoint: MEP }); gas.push.sent.length = 0; } // 押し直しで届いた通知は読んでおく（このあとの通知の確かめに混ざらないように）
{ const other = api({ op: 'state', token: ISHI }).clips.find((c) => c.id === clip1); ok(other && other.fb === undefined && other.nf === undefined && other.fw === undefined, '部員には、審議を押した人も数も理由も出ない（押した人本人にも、ほかの人の分は出ない）'); }
ok(api({ op: 'clips', token: MG, queue: true }).clips.find((c) => c.id === clip1).fw[id['石川 大地']] === '途中から休んでいる', '確認の一覧でも、審議の理由が出る（2.31.6）');
ok(api({ op: 'clips', token: MG, queue: true }).clips.find((c) => c.id === clip1).fb.length === 1, '確認の一覧でも、審議を押した人が出る');
ok(api({ op: 'clips', token: MG, queue: true }).clips.length === 1, '確認待ちの一覧');
{ const own = api({ op: 'state', token: MORI2 }).clips.find((c) => c.id === clip1); ok(own && own.nf === undefined && own.fb === undefined && own.fw === undefined && !own.mine && !gas.push.sent.some((x) => x.url === PEP), '審議は、動画を出した本人には伝わらない（数も押した人も通知も無い）'); }
ok(api({ op: 'clipCancel', token: ISHI, id: clip1 }).error === 'forbidden', '部員は取り消せない');
r = api({ op: 'clipCancel', token: MG, id: clip1, reason: 'ジムではない' });
ok(r.ok && r.removed && !r.records.some((x) => x[0] === id['森 健太']), 'マネージャーが取り消すと、その日の「実施した」が外れる（自分で入れた記録でなくても）');
ok(gas.sheet('取り消した記録') && gas.sheet('取り消した記録').data.length >= 2, '外した記録はゴミ箱（取り消した記録）に入る');
ok(!api({ op: 'state', token: ISHI }).clips.some((c) => c.id === clip1), '取り消した動画は、ほかの部員には見えない');
ok(api({ op: 'state', token: MORI2 }).clips.find((c) => c.id === clip1).why === 'ジムではない', '本人には理由が見える');

section('取り消された日に撮り直すと確認待ち');
const at2 = jst(2);
gas.push.sent.length = 0;
r = api({ op: 'clipUpload', token: MORI2, mime: 'video/mp4', data: vid, thumb, recordedAt: at2, code });
ok(r.ok && r.pending && r.clip.st === 'pending' && !r.records.some((x) => x[0] === id['森 健太']), '撮り直しは確認待ち（まだ「実施した」にならない）');
ok(gas.push.sent.length === 1 && gas.push.sent[0].url === MEP && /確認待ち/.test(api({ op: 'pushInbox', endpoint: MEP }).messages[0].title), '確認待ちの動画が届くと、幹部に通知が届く');
ok(api({ op: 'state', token: MG }).clipQueue === 1, '幹部の確認待ちに出る');
r = api({ op: 'clipApprove', token: MG, id: r.clip.id });
ok(r.ok && r.recorded && r.records.some((x) => x[0] === id['森 健太'] && x[2] === 1), '幹部が確認すると「実施した」になる');
ok(api({ op: 'state', token: MG }).clipQueue === 0, '確認待ちがなくなる');
ok(api({ op: 'saveRecords', token: A, date: r.clip.d, items: [{ memberId: id['森 健太'], done: false }] }).rejected[0].reason === 'from_video', '確認してついた「実施した」も動画の記録（記録の画面では外れない）');

section('動画でついた「実施した」は、記録の画面から外さない（動画を取り消して外す）');
{
  const IS = id['石川 大地'];
  const st0 = api({ op: 'state', token: MG });
  const cl = st0.clips.find((c) => c.st === 'ok' && !c.gone && st0.records.some((x) => x[0] === c.m && x[1] === c.d && x[2] === 1));
  const vd = cl && st0.records.find((x) => x[0] === cl.m && x[1] === cl.d);
  ok(!!vd, '動画でついた「実施した」がある（動画が取り消されていない・消えていない）');
  if (vd) {
    const VM = vd[0];
    let r = api({ op: 'saveRecords', token: MG, date: vd[1], items: [{ memberId: VM, done: false }] });
    ok(r.error === 'forbidden', '動画で記録する形では、マネージャーは手で記録できない（2.30.1：管理者だけ）');
    r = api({ op: 'saveRecords', token: A, date: vd[1], items: [{ memberId: VM, done: false }] });
    ok(r.ok && r.rejected.length === 1 && r.rejected[0].reason === 'from_video', '管理者でも記録の画面からは外れない');
    ok(api({ op: 'deleteRecord', token: A, date: vd[1], memberId: VM }).error === 'from_video', '管理者の「取り消す」（記録の削除）でも外れない');
    ok(api({ op: 'state', token: MG }).records.some((x) => x[0] === VM && x[1] === vd[1] && x[2] === 1), '「実施した」はそのまま');
  }
  // 動画のない日の記録は、これまでどおり記録の画面で外せる
  const MO = id['森 健太'], dx = st0.clips.filter((c) => c.m === MO).map((c) => c.d);
  const free = [3, 4, 5, 6].map((k) => jst(k * 1440).slice(0, 10)).find((d) => dx.indexOf(d) < 0);
  r = api({ op: 'saveRecords', token: A, date: free, items: [{ memberId: MO, done: true }] });
  ok(r.ok && r.saved === 1, '動画を送れなかった日は、管理者が「実施した」をつけられる');
  r = api({ op: 'saveRecords', token: A, date: free, items: [{ memberId: MO, done: false }] });
  ok(r.ok && r.removed === 1 && !r.rejected.length, 'その記録（動画なし）は、記録の画面で外せる');
  ok(api({ op: 'resetPin', token: A, id: IS }).message.indexOf('登録を消す') >= 0, '選手の暗証番号の発行は、「登録を消す」を案内する');
}

section('2段階：先に「実施した」、動画はあとから');
const at3 = jst(1);
const IS = id['石川 大地'];
// 「みんなの動画」：だれかが出すたびに通知（オンにした人だけ・自分の動画は来ない）
const NEP = 'https://fcm.googleapis.com/fcm/send/mori-device:APA91b-test', N2EP = 'https://fcm.googleapis.com/fcm/send/mg-new:APA91b-test', N3EP = 'https://fcm.googleapis.com/fcm/send/ishi-new:APA91b-test';
r = api({ op: 'pushRegister', token: MORI2, sub: { endpoint: NEP }, memberId: id['森 健太'], kinds: ['clipnew', 'goal'] });
ok(r.ok && r.push.kinds.join() === 'clipnew,goal', '選手は「みんなの動画」を受け取れる');
r = api({ op: 'pushRegister', token: MG, sub: { endpoint: N2EP }, memberId: '', kinds: ['clipnew'] });
ok(r.ok && r.push.kinds.join() === 'clipnew', 'マネージャー（選手でない）も「みんなの動画」を受け取れる');
ok(api({ op: 'pushRegister', token: ISHI, sub: { endpoint: N3EP }, memberId: IS, kinds: ['clipnew'] }).ok, '出す本人もオンにしている');
ok(api({ op: 'pushRegister', sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/anon:APA91b' }, memberId: '', kinds: ['clipnew'] }).error === 'auth', 'ログインしていなければ登録できない');
gas.push.sent.length = 0;
r = api({ op: 'clipStart', token: ISHI, mime: 'video/mp4', thumb, recordedAt: at3, code });
ok(r.ok && r.queued && r.recorded && r.clip.nv === 1 && r.clip.st === 'ok', 'まず小さいデータ（時刻・今日の数字・サムネイル）だけで「実施した」と返事（すぐ）');
const c3 = r.clip.id;
{
  const to = gas.push.sent.map((x) => x.url).sort();
  ok(to.length === 2 && to.join() === [N2EP, NEP].sort().join(), '「送る」と同時に、オンにした人へ通知（出した本人の端末には来ない）：' + to.length + '件');
}
const sentAt3 = gas.push.sent.slice();
gas.push.sent.length = 0;
ok(!gas.sheet('動画').data.some((row) => row.indexOf(at3) >= 0) && Object.keys(gas.props._all).some((k) => k === 'CS:' + IS + '|' + at3), '「送る」はメモに書くだけ（シートの書き込みと順番待ちをしない）');
{
  const m0 = api({ op: 'pushInbox', endpoint: N2EP }).messages || [];
  ok(m0.length === 1 && /石川 大地/.test(m0[0].title), '通知の中身を取りに来たら、すぐ返す');
  ok(Object.keys(gas.props._all).some((k) => k === 'CS:' + IS + '|' + at3), '中身を取りに来ただけでは「送る」のメモをシートに書かない（待たせない）');
}
ok(api({ op: 'clipStart', token: ISHI, mime: 'video/mp4', thumb, recordedAt: at3, code }).clip.id === c3, 'シートに書く前に送り直しても、同じ動画のまま');
{
  const m = api({ op: 'pushInbox', endpoint: NEP }).messages[0] || {};
  ok(/石川 大地 さんが動画を出しました/.test(m.title) && m.url === './#clips' && m.tag === 'clipnew-' + c3, '通知の中身：だれが出したか・押すと今日の動画（' + m.title + '）');
  ok(m.title === '🎥 石川 大地 さんが動画を出しました', 'アイコンを決めていない人の通知の頭は、通知の種類の絵文字（' + m.title + '）');
  const si = api({ op: 'setIcon', token: ISHI, kind: 'e', emoji: '🦁', color: '#1f3a68' });
  ok(si.ok && gas.run('withReq', (f) => f.pushEmoji_(IS, '🎥')) === '🦁' && gas.run('withReq', (f) => f.withEmoji_(f.pushEmoji_(IS, '🎥'), 'x')) === '🦁 x', '絵文字のアイコンの人の通知の頭は、その人の絵文字');
  ok(gas.run('withReq', (f) => f.pushEmoji_(id['森 健太'], '🎥')) === '🎥' && gas.run('withReq', (f) => f.pushEmoji_('', '⏰')) === '⏰', '写真・アイコンなし・人に関係ない通知は、種類の絵文字');
  api({ op: 'setIcon', token: ISHI, kind: '' });
  ok(!api({ op: 'pushInbox', endpoint: N3EP }).messages.length, '本人の端末の受け取り箱は空');
  ok(!gas.push.sent.length, 'シートに書く前の送り直しでは、通知はもう来ない');
}
st = api({ op: 'state', token: MORI2 });
ok(st.records.some((x) => x[0] === IS && x[1] === today && x[2] === 1) && st.clips.some((c) => c.id === c3), '次にだれかが使うと、先にシートに書く（ほかの人にも「実施した」と動画が見える）');
ok(!Object.keys(gas.props._all).some((k) => k.indexOf('CS:') === 0 || k.indexOf('CT:') === 0), 'シートに書いたらメモは消える');
{ const sh = gas.sheet('動画のサムネイル'); ok(sh.data.some((row) => row[0] === c3 && row[1] === thumb), 'サムネイルもシートに書かれる（メモに分けて置いておいた分）'); }
ok(api({ op: 'clipStart', token: ISHI, mime: 'video/mp4', thumb, recordedAt: at3, code }).again, '送り直しても二重にならない');
ok(!gas.push.sent.some((x) => x.url === NEP), '送り直しでは「みんなの動画」の通知はもう来ない');
ok(api({ op: 'clipStart', token: ISHI, mime: 'video/mp4', thumb, recordedAt: at3, code: code + 1 }).error === 'bad_code', '先に送るときも今日の数字を確かめる');
ok(api({ op: 'clipVideo', token: G, id: c3 }).error === 'not_yet', '動画が届くまでは「まだ届いていません」');
ok(api({ op: 'state', token: MORI2 }).clips.find((c) => c.id === c3).nv === 1, '一覧には「動画待ち」と分かる印がつく');
const nfiles = Object.keys(gas.drive.files).length;
r = api({ op: 'clipUpload', token: ISHI, mime: 'video/mp4', data: vid, thumb, recordedAt: at3, code });
ok(r.ok && r.attached && r.clip.id === c3 && r.clip.nv === 0 && Object.keys(gas.drive.files).length === nfiles + 1, 'あとから送った動画が同じ行につく（行は増えない）');
ok(api({ op: 'clipVideo', token: G, id: c3 }).data === vid, '届いたら見られる');
ok(api({ op: 'clipUpload', token: ISHI, mime: 'video/mp4', data: vid, thumb, recordedAt: at3, code }).again && Object.keys(gas.drive.files).length === nfiles + 1, '動画を送り直しても二重にならない');
ok(!gas.push.sent.some((x) => x.url === NEP), 'あとから動画がついても、通知は1回だけ');
ok(api({ op: 'pushRegister', token: ISHI, sub: { endpoint: N3EP }, memberId: IS, kinds: [] }).ok, '（本人の「みんなの動画」をオフに戻す）');

section('動画は1日1本（2.31.0）');
{
  const atx2 = jst(0.8);
  r = api({ op: 'clipStart', token: ISHI, mime: 'video/mp4', thumb, recordedAt: atx2, code });
  ok(r.error === 'too_many' && /1日1本/.test(r.message), 'その日にもう動画を出していたら、2本目は受け取らない：' + r.message);
  ok(api({ op: 'clipUpload', token: ISHI, mime: 'video/mp4', data: vid, thumb, recordedAt: atx2, code }).error === 'too_many', '動画だけ送ってきても受け取らない');
  ok(api({ op: 'clipDraft', token: ISHI, mime: 'video/mp4', data: vid, thumb, recordedAt: atx2, code }).error === 'too_many', '下書きも受け取らない');
  ok(api({ op: 'clipStart', token: ISHI, mime: 'video/mp4', thumb, recordedAt: at3, code }).again, '同じ動画の送り直しは、今までどおり通る');
  ok(!api({ op: 'state', token: ISHI }).clips.some((c) => c.at === atx2), '2本目は一覧に出ない');
}
// ここから先は、下書き・送り直しなどの仕組みを確かめるため、同じ人が同じ日に何本も出す（1日1本の決まりは最後の節で確かめる）
gas.oneClipPerDay(false);

{ // 大きなサムネイル（9KBを超える）も、分けて置いておける
  const big = 'A'.repeat(30000), atb = jst(0.7);
  const rb = api({ op: 'clipStart', token: ISHI, mime: 'video/mp4', thumb: big, recordedAt: atb, code });
  api({ op: 'state', token: ISHI });
  ok(rb.ok && gas.sheet('動画のサムネイル').data.some((row) => row[0] === rb.clip.id && row[1] === big), '大きなサムネイル（30KB）も分けて置いて、そのままシートに書く');
  api({ op: 'clipUpload', token: ISHI, mime: 'video/mp4', data: vid, thumb: big, recordedAt: atb, code });
}

{ // メモがいっぱい（スクリプトのプロパティは全部で500KBまで。一斉に送られたとき）でも送れる：その1本はシートに直接書く
  api({ op: 'state', token: ISHI });
  const atf = jst(0.9), big = 'B'.repeat(20000);
  gas.props._quota = gas.props._size() + 4000;
  const rf = api({ op: 'clipStart', token: ISHI, mime: 'video/mp4', thumb: big, recordedAt: atf, code });
  gas.props._quota = 0;
  ok(rf.ok && rf.recorded && rf.clip && rf.clip.nv === 1 && gas.sheet('動画').data.some((row) => row.indexOf(atf) >= 0) && gas.sheet('動画のサムネイル').data.some((row) => row[0] === rf.clip.id && row[1] === big), 'メモがいっぱいでも「送る」は通る（その1本はシートに直接書く）');
  ok(!Object.keys(gas.props._all).some((k) => k.indexOf(IS + '|' + atf) >= 0), '途中まで書けたメモは残らない');
  const ru = api({ op: 'clipUpload', token: ISHI, mime: 'video/mp4', data: vid, thumb, recordedAt: atf, code });
  ok(ru.ok && ru.clip.id === rf.clip.id && ru.clip.nv === 0, 'あとから送った動画も、その行につく');
}

{ // 速さのため：下書きも「送る」も、動画のシート（一覧）を読まない
  api({ op: 'state', token: ISHI });
  const sh = gas.sheet('動画'), r0 = sh.reads || 0, atq = jst(0.65);
  const a1 = api({ op: 'clipDraft', token: ISHI, mime: 'video/mp4', data: vid, thumb, recordedAt: atq, code });
  const a2 = api({ op: 'clipStart', token: ISHI, mime: 'video/mp4', thumb, recordedAt: atq, code });
  ok(a1.saved && a2.queued && a2.clip.nv === 0 && (sh.reads || 0) === r0, '下書きも「送る」も、動画のシートを読まない（小さな索引を見る）');
  ok(api({ op: 'clipDraft', token: ISHI, mime: 'video/mp4', data: vid, thumb, recordedAt: atq, code }).again, '索引で、送り直しの下書きも二重にならない');
  api({ op: 'state', token: ISHI });
  ok(api({ op: 'clipDraft', token: ISHI, mime: 'video/mp4', data: vid, thumb, recordedAt: atq, code }).again && api({ op: 'clipStart', token: ISHI, mime: 'video/mp4', thumb, recordedAt: atq, code }).again, 'シートに書いたあとも（索引が作り直されて）二重にならない');
}

section('下書き：撮ってすぐ送っておく（「送る」の前）');
const MO = id['森 健太'];
const nf0 = Object.keys(gas.drive.files).length;
const at5 = jst(0.5);
r = api({ op: 'clipDraft', token: MORI2, mime: 'video/mp4', data: vid, thumb, recordedAt: at5, code });
ok(r.ok && r.saved && Object.keys(gas.drive.files).length === nf0 + 1, '下書きは動画をドライブに置いて、すぐ返事（シートには書かない＝順番待ちしない）');
const pendKeys = () => Object.keys(gas.props._all).filter((k) => k.indexOf('CP:') === 0);
ok(pendKeys().length === 1 && !gas.sheet('動画').data.some((row) => row.indexOf(at5) >= 0), '下書きの動画の場所はメモ（プロパティ）に書き、行はまだ作らない');
ok(!api({ op: 'state', token: ISHI }).clips.some((c) => c.at === at5) && !api({ op: 'state', token: MORI2 }).clips.some((c) => c.at === at5), '下書きはだれにも（本人にも）見えない');
ok(!api({ op: 'clips', token: MG }).clips.some((c) => c.at === at5), '下書きは一覧にも出ない');
ok(api({ op: 'clipDraft', token: MORI2, mime: 'video/mp4', data: vid, thumb, recordedAt: at5, code }).again && Object.keys(gas.drive.files).length === nf0 + 1, '下書きを送り直しても二重にならない');
r = api({ op: 'clipStart', token: MORI2, mime: 'video/mp4', thumb, recordedAt: at5, code });
ok(r.ok && !r.again && r.clip.nv === 0 && r.clip.st === 'pending', '「送る」で下書きが出る（動画はもう届いている。この日は取り消しがあったので確認待ち）');
ok(api({ op: 'state', token: ISHI }).clips.some((c) => c.at === at5), '出したら見える');
ok(api({ op: 'clipUpload', token: MORI2, mime: 'video/mp4', data: vid, thumb, recordedAt: at5, code }).again, '出したあと動画を送っても二重にならない');
const at6 = jst(0.4);
api({ op: 'clipDraft', token: MORI2, mime: 'video/mp4', data: vid, thumb, recordedAt: at6, code });
const trashed0 = Object.values(gas.drive.files).filter((f) => f.trashed).length;
r = api({ op: 'clipDraftDrop', token: MORI2, recordedAt: at6 });
ok(r.ok && !pendKeys().some((k) => k.indexOf(at6) >= 0) && !gas.sheet('動画').data.some((row) => row.indexOf(at6) >= 0), '撮り直すと下書きは消える（メモも行も残らない）');
ok(Object.values(gas.drive.files).filter((f) => f.trashed).length === trashed0 + 1, '撮り直した下書きの動画はドライブのゴミ箱へ');
ok(Object.values(gas.drive.files).filter((f) => f.trashed).length >= 1, '下書きの動画はドライブのゴミ箱へ');
ok(api({ op: 'clipDraftDrop', token: MORI2, recordedAt: at5 }).none, '出したものは「下書きを消す」で消えない');
const at7 = jst(0.3);
r = api({ op: 'clipStart', token: MORI2, mime: 'video/mp4', thumb, recordedAt: at7, code });
ok(r.ok && r.clip.nv === 1, '「送る」が下書きより先に着くと動画待ち');
r = api({ op: 'clipDraft', token: MORI2, mime: 'video/mp4', data: vid, thumb, recordedAt: at7, code });
ok(r.ok && r.saved, 'あとから着いた下書きも、すぐ返事（「送る」の書き込みを待たない）');
ok(api({ op: 'state', token: ISHI }).clips.find((c) => c.at === at7).nv === 0, 'シートの行につく前から、一覧では「動画あり」');
ok(api({ op: 'clipVideo', token: ISHI, id: api({ op: 'state', token: ISHI }).clips.find((c) => c.at === at7).id }).data === vid, 'シートの行につく前から、再生できる（メモを見る）');
gas.cache.remove('k:pend');
gas.run('withReq', (f) => f.attachPendingMaybe_());
{ const sh = gas.sheet('動画'), fi = sh.data[0].indexOf('ファイルID'); ok(sh.data.some((row) => row.indexOf(at7) >= 0 && row[fi]) && !pendKeys().some((k) => k.indexOf(at7) >= 0), 'あとでまとめて、シートの行に動画をつける（メモは消える）'); }
const at8 = jst(0.2);
api({ op: 'clipDraft', token: MORI2, mime: 'video/mp4', data: vid, thumb, recordedAt: at8, code });
gas.clock.offset += 61 * 60000;
gas.cache && gas.cache.removeAll && gas.cache.removeAll(['k:pend']);
gas.run('withReq', (f) => f.attachPendingMaybe_());
ok(!pendKeys().some((k) => k.indexOf(at8) >= 0) && !gas.sheet('動画').data.some((row) => row.indexOf(at8) >= 0), '出さないまま1時間たった下書きは、動画ごと消える');
gas.clock.offset -= 61 * 60000;

const at9 = jst(0.1);
api({ op: 'clipDraft', token: ISHI, mime: 'video/mp4', data: vid, thumb, recordedAt: at9, code });
r = api({ op: 'clipUpload', token: ISHI, mime: 'video/mp4', data: vid, thumb, recordedAt: at9, code });
ok(r.ok && r.clip.st === 'ok' && r.clip.nv === 0, '下書きのあとに動画を送ってきたら「出す」とみなす');

section('「送る」と下書きがほぼ同時に着いて、行が2つになったとき');
const atx = jst(0.05);
r = api({ op: 'clipStart', token: ISHI, mime: 'video/mp4', thumb, recordedAt: atx, code });
ok(r.ok && r.clip.nv === 1, '「送る」の行（動画待ち）');
api({ op: 'state', token: ISHI }); // シートに書く
{ // 本番で起きた形をそのまま作る：同じ撮影時刻の下書きの行（動画あり）がもう1つある
  const sh = gas.sheet('動画'), head = sh.data[0], row = head.map(() => '');
  const set = (name, v) => { row[head.indexOf(name)] = v; };
  const fid = Object.keys(gas.drive.files)[0];
  set('動画ID', 'Cdupdraft0001'); set('部員ID', IS); set('日付', atx.slice(0, 10)); set('撮影日時', atx); set('送信日時', atx); set('ファイルID', fid);
  set('形式', 'video/mp4'); set('大きさ', '100'); set('今日の数字', String(code)); set('状態', '下書き'); set('気になる（部員ID）', '[]');
  sh.data.push(row);
  gas.cache.remove('k:clipidx'); // シートを直接さわったので、索引を作り直させる（アプリ経由なら自動で作り直す）
  gas.run('onEdit', { range: { getSheet: () => ({ getName: () => '動画' }) } }); // 手で直したときと同じ（シートのキャッシュを忘れさせる）
}
const rowsOf = () => gas.sheet('動画').data.filter((x) => x.indexOf(atx) >= 0 && x.indexOf(IS) >= 0);
ok(rowsOf().length === 2, '（行が2つある状態）');
r = api({ op: 'clipStart', token: ISHI, mime: 'video/mp4', thumb, recordedAt: atx, code });
ok(r.ok && r.clip.nv === 0, '確かめ直しの「送る」で、下書きの動画を出した行にまとめる（動画が届いた扱い）');
ok(rowsOf().length === 1, '下書きの行は消えて、1つになる');
ok(api({ op: 'clipUpload', token: ISHI, mime: 'video/mp4', data: vid, thumb, recordedAt: atx, code }).again, 'そのあと動画が来ても二重にならない');

section('ログインを覚えておく（速くするため）');
const L1 = api({ op: 'login', memberId: MO, pin: 'mori-pin-1' }).token;
ok(api({ op: 'state', token: L1 }).me && api({ op: 'state', token: L1 }).me.id === MO, '覚えたログインで使える');
api({ op: 'logout', token: L1 });
ok(!api({ op: 'state', token: L1 }).me, 'ログアウトしたら、覚えていても使えない（すぐ効く）');
const L2 = api({ op: 'login', memberId: MO, pin: 'mori-pin-1' }).token;
api({ op: 'state', token: L2 });
const OGT = api({ op: 'login', memberId: id['小川 陽向'], pin: 'real-pin-1' }).token;
ok(OGT && api({ op: 'state', token: OGT }).me.id === id['小川 陽向'], '（小川さんもログインして、覚えておく）');
// A-007：以前は id: で送っていて、サーバー（memberId を読む）は何も消さず、このテストは中身を確かめないまま合格していた
ok(api({ op: 'unregister', token: A, memberId: id['小川 陽向'] }).ok, '管理者がほかの人（小川さん）の登録を消す');
ok(!api({ op: 'state', token: OGT }).me, '登録を消した人のログインは、覚えていても使えない（すぐ効く）');
ok(api({ op: 'state', token: L2 }).me.id === MO, 'ほかの人のログインが消えても、自分は使える');
ok(api({ op: 'register', memberId: id['小川 陽向'], pin: 'real-pin-1' }).ok, '（小川さんは登録し直す。このあとのテストのため）');

section('動画が24時間届かないと取り消す');
gas.shiftDays(1);
const d4 = gas.run('today_'), at4 = jst(1), code4 = gas.run('withReq', (f) => f.clipCode_(d4));
r = api({ op: 'clipStart', token: ISHI, mime: 'video/mp4', thumb, recordedAt: at4, code: code4 });
const c4 = r.clip.id;
ok(r.ok && r.recorded && api({ op: 'state', token: ISHI }).records.some((x) => x[0] === IS && x[1] === d4 && x[2] === 1), '次の日も先に「実施した」');
ok(gas.run('withReq', (f) => f.expireClips_()) === 0, '24時間たつまでは取り消さない');
gas.shiftDays(1); gas.clock.offset += 3 * 3600000; // 27時間後
ok(gas.run('withReq', (f) => f.expireClips_()) === 1, '24時間（＋余裕）たっても動画が届かないと取り消す');
st = api({ op: 'state', token: ISHI });
ok(st.clips.find((c) => c.id === c4).st === 'canceled' && /届きませんでした/.test(st.clips.find((c) => c.id === c4).why), '本人には「動画が24時間以内に届きませんでした」と出る');
ok(!gas.sheet('実施記録').data.some((row) => row.indexOf(IS) >= 0 && row.indexOf(d4) >= 0), 'その日の「実施した」も外れる');
ok(api({ op: 'clipUpload', token: ISHI, mime: 'video/mp4', data: vid, thumb, recordedAt: at4, code: code4 }).error === 'too_late', 'あとから動画が来ても受け付けない');
gas.clock.offset -= 3 * 3600000; gas.shiftDays(-2);

section('3か月で消える');
const trashed = () => Object.values(gas.drive.files).filter((f) => f.trashed).length;
const tr0 = trashed();
gas.shiftDays(60);
ok(gas.run('withReq', (f) => f.purgeClips_()) === 0 && trashed() === tr0, '2か月たっても、動画はまだ消えない');
gas.shiftDays(33);
gas.run('withReq', (f) => f.purgeClips_());
ok(Object.values(gas.drive.files).every((f) => f.trashed), '3か月たつと、ドライブの動画はゴミ箱へ');
ok(api({ op: 'clipVideo', token: G, id: clip1 }).error, '消えた動画は見られない');
ok(gas.sheet('動画のサムネイル').data.length === 1, 'サムネイルも消える');
gas.shiftDays(-93);

section('動画が消えたあとは、ふつうの記録にもどる');
{
  const st0 = api({ op: 'state', token: MG });
  const gone = st0.clips.find((c) => c.st === 'ok' && c.gone && st0.records.some((x) => x[0] === c.m && x[1] === c.d && x[2] === 1) && !st0.clips.some((y) => y.m === c.m && y.d === c.d && y.st === 'ok' && !y.gone));
  ok(!!gone, '消えた動画の日の「実施した」がある');
  if (gone) ok(api({ op: 'deleteRecord', token: A, date: gone.d, memberId: gone.m }).ok, '動画が消えたあと（3か月たったなど）は、ふつうの記録にもどり、管理者が外せる');
}

section('古い動画の行は「動画（古い）」へ移す（毎日の手入れ）');
{
  const before = gas.sheet('動画').data.length - 1;
  gas.shiftDays(121);
  const n = gas.run('withReq', (f) => f.archiveClips_());
  const old = gas.sheet('動画（古い）'), after = gas.sheet('動画').data.length - 1;
  const hd = old.data[0], dcol = hd.indexOf('削除日時'), scol = hd.indexOf('状態');
  ok(n > 0 && old.data.length - 1 === n && after === before - n, '120日より前の動画の行は「動画（古い）」へ移る（' + n + '行）');
  ok(old.data.slice(1).every((row) => row[dcol] || row[scol] === '取り消し' || row[scol] === '下書き'), '移すのは、動画のファイルを消した行（と、取り消し・下書き）だけ');
  ok(gas.run('withReq', (f) => f.archiveClips_()) === 0, 'もう一度しても、何も起きない');
  const st = api({ op: 'state', token: MG });
  ok(Array.isArray(st.clips), '移したあとも、画面はふつうに出る');
  gas.shiftDays(-121);
}

section('テスト環境の守り');
ok(api({ op: 'saveMember', token: A, member: { id: id['森 健太'], name: '森 健太', grade: '2年' } }).error === 'test_env', 'テスト環境からは会計アプリの名簿を書き換えられない');
ok(gas.run('withReq', (f) => f.weeklyBackup_()) === null, 'テスト環境ではバックアップを取らない');

section('免除の申し込み（選手が申し込み、主将・副主将が認める）');
{
  const IS = id['石川 大地'], MO = id['森 健太'], today = jst(0).slice(0, 10);
  const day = (k) => jst(-k * 1440).slice(0, 10); // k日後
  ok(api({ op: 'exemptDecide', token: MORI2, id: 'x', ok: true }).error === 'forbidden', '主将・副主将でない選手は、認められない');
  const setRole = (name, role) => gas.accountingEdit((sh) => { const k = sh.data.findIndex((x) => x[0] === name); sh.data[k][sh.data[0].indexOf('役割')] = role; });
  setRole('森 健太', '副主将'); // 名簿（会計アプリと共通）の役割
  let s0 = api({ op: 'state', token: A });
  const mo0 = s0.members.find((m) => m.id === MO);
  ok(mo0.clubRole === '副主将' && mo0.perm === 'leader' && mo0.autoL === 1, '名簿の役割が「副主将」の選手は、自動で FW・BKリーダー（部員設定の権限は一般部員のまま）');
  ok(gas.sheet('部員設定').data.some((row) => row[0] === MO && row.indexOf('一般部員') >= 0), '部員設定の権限は書き換えない');
  ok(api({ op: 'state', token: MORI2 }).me.perm === 'leader', '副主将はログインするとリーダー');
  const CEP = 'https://fcm.googleapis.com/fcm/send/captain-device:APA91b-test';
  r = api({ op: 'pushRegister', token: MORI2, sub: { endpoint: CEP }, memberId: MO, kinds: ['exreq', 'goal'] });
  ok(r.ok && r.push.kinds.indexOf('exreq') >= 0, '副主将は「免除の申し込み」の通知を受け取れる');
  ok(api({ op: 'pushRegister', token: ISHI, sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/ishi-ex:APA91b-test' }, memberId: IS, kinds: ['exreq', 'goal'] }).push.kinds.indexOf('exreq') < 0, '主将・副主将でない選手は受け取れない');
  ok(api({ op: 'exemptRequest', token: ISHI, from: today, to: day(6), reason: 'なまけ', note: '' }).error === 'bad_reason', '理由は決まったものから選ぶ');
  ok(api({ op: 'exemptRequest', token: ISHI, from: day(-20), to: today, reason: 'けが', note: '' }).error === 'bad_range', '2週間より前の分は申し込めない');
  ok(api({ op: 'exemptRequest', token: ISHI, from: day(3), to: day(1), reason: 'けが', note: '' }).error === 'bad_range', '終了日が開始日より前はだめ');
  ok(api({ op: 'exemptRequest', token: G, from: today, to: day(6), reason: 'けが', note: '' }).error === 'forbidden', '見るだけの人は申し込めない');
  ok(api({ op: 'exemptRequest', token: MG, from: today, to: day(6), reason: 'けが', note: '' }).error === 'not_player', '選手でない人（マネージャー）は申し込めない');
  gas.push.sent.length = 0;
  r = api({ op: 'exemptRequest', token: ISHI, from: today, to: day(6), reason: 'けが', note: '右足首の捻挫' });
  ok(r.ok && r.req.st === 'pending' && r.req.m === IS, '選手が自分で免除を申し込める');
  const q1 = r.req.id;
  ok(gas.push.sent.some((x) => x.url === CEP) && /免除の申し込み/.test(api({ op: 'pushInbox', endpoint: CEP }).messages[0].title), '副主将に通知が届く');
  ok(api({ op: 'exemptRequest', token: ISHI, from: day(2), to: day(3), reason: '試験', note: '' }).error === 'overlap', '同じ期間に重ねて申し込めない');
  let sc = api({ op: 'state', token: MORI2 });
  ok(sc.exJudge === 1 && sc.exReqs.some((x) => x.id === q1 && x.note === '右足首の捻挫'), '副主将の画面に、申し込み（理由・メモつき）が出る');
  let sm = api({ op: 'state', token: MG });
  ok(!sm.exJudge && !(sm.exReqs || []).some((x) => x.id === q1), 'マネージャー（主将・副主将でない）には出ない');
  ok(!(api({ op: 'state', token: G }).exReqs || []).length, '見るだけの人には出ない');
  ok(api({ op: 'state', token: ISHI }).exReqs.some((x) => x.id === q1 && x.st === 'pending'), '本人の画面に「申し込み中」が出る');
  gas.push.sent.length = 0;
  r = api({ op: 'exemptDecide', token: MORI2, id: q1, ok: true });
  ok(r.ok && r.req.st === 'ok', '副主将が認める');
  let si = api({ op: 'state', token: ISHI });
  const ex1 = si.exempts.find((e) => e.memberId === IS && e.from === today && e.to === day(6));
  ok(!!ex1 && si.exReqs.some((x) => x.id === q1 && x.st === 'ok'), '認めると、ふつうの免除になる');
  ok(gas.push.sent.some((x) => /ishi-ex/.test(x.url)), '本人に「認められました」の通知が届く');
  ok(api({ op: 'exemptDecide', token: MORI2, id: q1, ok: false }).error === 'decided', '決まったものは、もう変えられない');
  const exm = api({ op: 'state', token: MG }).exempts.find((e) => e.id === ex1.id);
  ok(exm && exm.req === 1 && exm.reason === 'けが', '幹部には、本人の申し込みから（副主将が認めた）とわかる');
  gas.push.sent.length = 0;
  ok(api({ op: 'deleteExempt', token: MG, id: ex1.id }).ok, 'マネージャーも、申し込みから決まった免除を取り消せる（認めたのが自分でなくても）');
  // A-008：認めた免除を取り消したら、本人の申し込みも「取り消された」になり、本人に知らせる（知らないうちに未達にならないように）
  ok(api({ op: 'state', token: ISHI }).exReqs.some((x) => x.id === q1 && x.st === 'revoked' && x.by === id['マネ 花子']), '本人の申し込みも「取り消された」になる（だれが取り消したかも）（A-008）');
  ok(gas.push.sent.some((x) => /ishi-ex/.test(x.url)) && api({ op: 'pushInbox', endpoint: 'https://fcm.googleapis.com/fcm/send/ishi-ex:APA91b-test' }).messages.some((m) => /免除が取り消されました/.test(m.title)), '本人に「免除が取り消されました」の通知が届く（A-008）');
  ok(gas.sheet('免除の申し込み').data.some((row) => row.indexOf(q1) >= 0 && row.indexOf('幹部が取り消し') >= 0), 'シートには「幹部が取り消し」と残る');
  r = api({ op: 'exemptRequest', token: ISHI, from: day(10), to: day(12), reason: '試験', note: '前期の試験' });
  ok(api({ op: 'exemptCancel', token: MORI2, id: r.req.id }).error === 'not_found', 'ほかの人の申し込みは取り消せない');
  ok(api({ op: 'exemptCancel', token: ISHI, id: r.req.id }).ok, '本人は、申し込み中なら取り消せる');
  ok(api({ op: 'exemptDecide', token: MORI2, id: r.req.id, ok: true }).error === 'decided', '取り消した申し込みは認められない');
  r = api({ op: 'exemptRequest', token: ISHI, from: day(20), to: day(21), reason: 'その他', note: '旅行' });
  gas.push.sent.length = 0;
  ok(api({ op: 'exemptDecide', token: MORI2, id: r.req.id, ok: false, answer: '旅行は免除になりません' }).req.st === 'no', '副主将が認めない（理由つき）');
  si = api({ op: 'state', token: ISHI });
  ok(si.exReqs.some((x) => x.id === r.req.id && x.st === 'no' && x.ans === '旅行は免除になりません') && !si.exempts.some((e) => e.memberId === IS && e.from === day(20)), '本人に理由が届き、免除にはならない');
  ok(gas.push.sent.some((x) => /ishi-ex/.test(x.url)), '本人に「認められませんでした」の通知が届く');
  r = api({ op: 'exemptRequest', token: MORI2, from: day(1), to: day(2), reason: '病気・体調不良', note: '' });
  ok(api({ op: 'exemptDecide', token: MORI2, id: r.req.id, ok: true }).error === 'own', '副主将自身の申し込みは、自分では認められない');
  ok(api({ op: 'exemptDecide', token: A, id: r.req.id, ok: true }).ok, '管理者が認められる');
  setRole('森 健太', '部員');
  const s9 = api({ op: 'state', token: MORI2 });
  ok(!s9.exJudge && s9.me.perm === 'member', '役割を「部員」に戻すと、認められなくなり、リーダーでもなくなる');
  setRole('石川 大地', '主将');
  const s8 = api({ op: 'state', token: ISHI });
  ok(s8.exJudge === 1 && s8.me.perm === 'captain', '名簿の役割が主将の選手は、自動で権限も主将（免除の申し込みを認められる）');
  setRole('石川 大地', '部員');
  ok(!api({ op: 'state', token: ISHI }).exJudge, '役割を戻すと、認められなくなる');
  { // 主将・副主将は名簿の役割で決まる（アプリの編集では付けられない）
    ok(api({ op: 'saveMember', token: A, member: { id: id['小川 陽向'], perm: 'leader' } }).error === 'bad_perm', 'アプリの編集では副主将にできない');
    setRole('小川 陽向', '副主将');
    const ogw = api({ op: 'state', token: A }).members.find((m) => m.id === id['小川 陽向']);
    ok(ogw.perm === 'leader' && ogw.autoL, '名簿の役割を副主将にすると、権限も副主将');
    const rp = api({ op: 'resetPin', token: A, id: id['小川 陽向'] });
    const lg0 = api({ op: 'login', memberId: id['小川 陽向'], pin: rp.tempPin });
    api({ op: 'changePin', token: lg0.token, oldPin: rp.tempPin, newPin: 'ogawa-lead-1' });
    const OGL = api({ op: 'login', memberId: id['小川 陽向'], pin: 'ogawa-lead-1' }).token;
    ok(api({ op: 'state', token: OGL }).exJudge === 1, '権限が副主将の人は、免除の申し込みを認められる');
    setRole('小川 陽向', '主将');
    const sc = api({ op: 'state', token: OGL }); // 名簿の役割が変わっても、ログインはそのまま
    ok(sc.me && sc.me.perm === 'captain' && sc.exJudge === 1, '権限が主将の人も、免除の申し込みを認められる');
    setRole('小川 陽向', '部員');
    ok(api({ op: 'state', token: OGL }).me.perm === 'member', '名簿の役割を部員に戻すと、すぐに一般部員になる');
  }
  const lg = api({ op: 'logs', token: A }).logs.map((x) => x.action).join(' ');
  ok(/免除を申し込み/.test(lg) && /免除の申し込みを認めた/.test(lg) && /免除の申し込みを認めなかった/.test(lg), '操作履歴に残る');
}

section('アイコン（一人一人が決める）');
{
  const IS = id['石川 大地'], MOi = id['森 健太'];
  const jpg = Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(600, 7)]).toString('base64');
  let r = api({ op: 'setIcon', token: ISHI, kind: 'e', emoji: '🔥', color: '#8c1d2f' });
  ok(r.ok && r.ic === 'e:#8c1d2f:🔥', '絵文字と背景の色でアイコンを決められる');
  ok(api({ op: 'state', token: MORI2 }).members.find((m) => m.id === IS).ic === 'e:#8c1d2f:🔥', 'ほかの人の画面にもアイコンが出る（部員の一覧に入る）');
  ok(api({ op: 'setIcon', token: ISHI, kind: 'e', emoji: 'abc', color: '#8c1d2f' }).error === 'bad_icon', '絵文字でない文字はだめ');
  ok(api({ op: 'setIcon', token: ISHI, kind: 'e', emoji: '<b>', color: '#8c1d2f' }).error === 'bad_icon', 'タグのような文字はだめ');
  ok(api({ op: 'setIcon', token: ISHI, kind: 'e', emoji: '🔥', color: 'red' }).error === 'bad_icon', '決まった色のほかはだめ');
  r = api({ op: 'setIcon', token: ISHI, kind: 'p', data: jpg });
  ok(r.ok && /^p:/.test(r.ic) && r.data === jpg, '写真でもアイコンを決められる');
  const rows = gas.sheet('アイコン写真').data.filter((row) => row[0] === IS);
  ok(rows.length === 1, '写真は「アイコン写真」に1人1行');
  const ic = api({ op: 'icons', token: MORI2, ids: [IS, MOi] });
  ok(ic.ok && ic.icons[IS] === jpg && !ic.icons[MOi] && ic.vers[IS] === r.ic, 'ほかの人は写真をまとめて取れる（版も一緒に）');
  r = api({ op: 'setIcon', token: ISHI, kind: 'p', data: jpg });
  ok(gas.sheet('アイコン写真').data.filter((row) => row[0] === IS).length === 1, '写真を変えても行は増えない');
  // E-004：写真のデータに細工した文字を足しても受け取らない。保存されるのは写真の中身から作り直したもの
  ok(api({ op: 'setIcon', token: ISHI, kind: 'p', data: jpg + '" onerror="alert(1)' }).error === 'bad_icon', '写真のデータの後ろに細工した文字を足したものはだめ');
  ok(api({ op: 'setIcon', token: ISHI, kind: 'p', data: jpg.slice(0, 40) + '"><script>x</script>' + jpg.slice(40) }).error === 'bad_icon', '写真のデータの途中にタグを入れたものはだめ');
  ok(api({ op: 'setIcon', token: ISHI, kind: 'p', data: jpg.replace(/=+$/, '') + '\n' }).error === 'bad_icon', '改行などが入ったものもだめ');
  r = api({ op: 'setIcon', token: ISHI, kind: 'p', data: jpg.replace(/=+$/, '') + '==' });
  const saved = gas.sheet('アイコン写真').data.find((row) => row[0] === IS);
  ok(r.ok && r.data === Buffer.from(jpg, 'base64').toString('base64') && saved && saved[1] === r.data, '保存されるのは、写真の中身から作り直したデータ');
  saved[1] = jpg + '" onerror="alert(1)';
  ok(!api({ op: 'icons', token: MORI2, ids: [IS] }).icons[IS], 'もしシートに細工したデータが入っていても、ほかの人には配らない');
  r = api({ op: 'setIcon', token: ISHI, kind: 'p', data: jpg });
  ok(r.ok && api({ op: 'icons', token: MORI2, ids: [IS] }).icons[IS] === jpg, '写真を決め直せば、また配られる');
  ok(api({ op: 'setIcon', token: ISHI, kind: 'p', data: Buffer.from('not a jpeg, just text that is long enough to pass the size check '.repeat(5)).toString('base64') }).error === 'bad_icon', 'JPEG でないものはだめ');
  ok(api({ op: 'setIcon', token: ISHI, kind: 'p', data: Buffer.concat([Buffer.from([0xFF, 0xD8]), Buffer.alloc(40 * 1024)]).toString('base64') }).error === 'bad_icon', '大きすぎる写真はだめ');
  ok(api({ op: 'resetIcon', token: MORI2, memberId: IS }).error === 'forbidden', '選手はほかの人のアイコンを戻せない');
  r = api({ op: 'resetIcon', token: MG, memberId: IS });
  ok(r.ok && !api({ op: 'state', token: MORI2 }).members.find((m) => m.id === IS).ic && !gas.sheet('アイコン写真').data.some((row) => row[0] === IS), 'マネージャーはアイコンを元に戻せる（写真も消える）');
  api({ op: 'setIcon', token: MORI2, kind: 'e', emoji: '💪', color: '#1f3a68' });
  r = api({ op: 'setIcon', token: MORI2, kind: '' });
  ok(r.ok && r.ic === '' && !api({ op: 'state', token: ISHI }).members.find((m) => m.id === MOi).ic, '自分でアイコンを外せる');
  ok(api({ op: 'setIcon', token: G, kind: 'e', emoji: '🔥', color: '#8c1d2f' }).error === 'forbidden', '見るだけの人はアイコンを決めない');
}

section('ドライブに置いた動画が0バイトになったとき（本番で iPhone の動画が再生できなかった）');
{
  const atz = jst(0.2), nf0 = Object.keys(gas.drive.files).length;
  gas.drive.emptyNext = 1;
  let r2 = api({ op: 'clipDraft', token: ISHI, mime: 'video/mp4', data: vid, thumb, recordedAt: atz, code });
  const made = Object.values(gas.drive.files).slice(nf0);
  ok(r2.ok && made.length === 2 && made[0].trashed && !made[1].trashed, '0バイトになったら捨てて置き直す（' + made.length + '個）');
  gas.drive.emptyNext = 3;
  const atz2 = jst(0.15);
  r2 = api({ op: 'clipDraft', token: ISHI, mime: 'video/mp4', data: vid, thumb, recordedAt: atz2, code });
  ok(r2.error === 'drive_failed' && /スマホに残っています/.test(r2.message), '3回だめならエラー（スマホは動画をしまったまま送り直す）');
  ok(!Object.values(gas.drive.files).slice(nf0).some((f) => !f.trashed && f.getSize() === 0), '0バイトのファイルは残らない');
  gas.drive.emptyNext = 0;
  api({ op: 'clipDraftDrop', token: ISHI, recordedAt: atz });
}
section('動画のフォルダの名前');
{
  const fid = gas.props.getProperty('CLIP_FOLDER');
  const fo = gas.drive.folders[fid];
  ok(fo && /3か月/.test(fo.name), '新しく作るフォルダは「3か月で消えます」');
  fo.name = 'KURFC 筋トレ 動画（テスト）（1か月で消えます）';
  gas.run('renameClipFolder_');
  ok(/（3か月で消えます）$/.test(fo.name) && !/1か月/.test(fo.name), '前の「1か月で消えます」のフォルダは、1日1回の処理で「3か月」に直す');
}
section('通知の宛先は、ログインしている本人で決める（E-003：他人の名前で登録して、その人の通知を受け取れないように）');
{
  const IS = id['石川 大地'], MO = id['森 健太'];
  const EVIL = 'https://fcm.googleapis.com/fcm/send/e003-evil:APA91b-test', OLD = 'https://fcm.googleapis.com/fcm/send/e003-old:APA91b-test', OWN = 'https://fcm.googleapis.com/fcm/send/e003-own:APA91b-test';
  let r = api({ op: 'pushRegister', token: MORI2, sub: { endpoint: EVIL }, memberId: IS, kinds: ['goal', 'cheer', 'milestone', 'menu'] });
  ok(r.ok && r.push.memberId === MO, '他人（石川）の名前を送っても、ログインしている本人（森）として登録される');
  r = api({ op: 'pushRegister', token: G, sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/e003-guest:APA91b-test' }, memberId: IS, kinds: ['goal', 'cheer'] });
  ok(r.ok && (!r.push || (r.push.memberId === '' && !r.push.kinds.length)), '見るだけの人は、だれかの名前で本人あての通知を受け取れない（受け取れる種類が無ければ、宛先も残さない：E-006）');
  // 前の版で、森が石川の名前で登録した行（宛先は石川、登録したのは森）が残っているとき
  gas.run('withReq', (f) => f.insert_('push', [{ id: 'p-e003-old', endpoint: OLD, memberId: IS, staffId: MO, kinds: 'goal,cheer,milestone,menu', device: '', createdAt: '2026-11-01 10:00:00', updatedAt: '2026-11-01 10:00:00', okAt: '', failCount: '0' }]));
  r = api({ op: 'pushRegister', token: ISHI, sub: { endpoint: OWN }, memberId: IS, kinds: ['goal', 'cheer'] });
  ok(r.ok && r.push.memberId === IS, '本人（石川）は今までどおり自分の通知を登録できる');
  const goalTo = gas.run('withReq', (f) => f.pushTargets_('goal').filter(f.pushSelfOk_).filter((x) => x.memberId === IS).map((x) => x.endpoint));
  ok(goalTo.indexOf(OWN) >= 0 && goalTo.indexOf(OLD) < 0 && goalTo.indexOf(EVIL) < 0 && gas.run('withReq', (f) => f.pushTargets_('goal').some((x) => x.endpoint === OLD)), '「今週あと○回」などは、本人が登録した端末にだけ送る（前の版で他人が登録した行には送らない）');
  const ofIs = gas.run('withReq', (f) => f.pushRowsOf_(IS).map((x) => x.endpoint));
  ok(ofIs.indexOf(OWN) >= 0 && ofIs.indexOf(OLD) < 0 && ofIs.indexOf(EVIL) < 0, '動画の取り消し・免除の結果も、本人が登録した端末にだけ送る');
  const at2 = jst(1);
  const up = api({ op: 'clipUpload', token: ISHI, mime: 'video/mp4', data: Buffer.from('e003-video-' + 'y'.repeat(2000)).toString('base64'), thumb, recordedAt: at2, code: gas.run('withReq', (f) => f.clipCode_(at2.slice(0, 10))) });
  gas.push.sent.length = 0;
  r = up.ok ? api({ op: 'clipCancel', token: MG, id: up.clip.id, reason: '確認のため' }) : up;
  const to = gas.push.sent.map((x) => x.url);
  ok(r.ok && to.indexOf(OWN) >= 0 && to.indexOf(OLD) < 0 && to.indexOf(EVIL) < 0, '動画を取り消すと、通知は本人の端末にだけ届く（他人の端末には届かない）' + (r.ok ? '' : '：' + JSON.stringify(r).slice(0, 80)));
}
section('名簿の役割で自動で付いた主将・副主将は、部員設定に書かない（A-013：役割を外したら権限も外れる）');
{
  const setRole = (name, role) => gas.accountingEdit((sh) => { const k = sh.data.findIndex((x) => x[0] === name); sh.data[k][sh.data[0].indexOf('役割')] = role; });
  const inPeople = (mid) => gas.sheet('部員設定').data.some((row) => row[0] === mid);
  gas.accountingEdit((sh) => { sh.data.push(['副将 十一', '2年', '副主将', true, sh.data.length * 10]); }); // 名簿に新しく入った副主将（まだ部員設定の行がない）
  const cand = api({ op: 'state', token: A }).members.find((m) => m.name === '副将 十一');
  const prow = (mid) => { const sh = gas.sheet('部員設定'), h = sh.data[0]; const r0 = sh.data.find((row) => row[0] === mid); return r0 ? { perm: r0[h.indexOf('権限')], start: r0[h.indexOf('開始日')] } : null; };
  const pr = cand && prow(cand.id);
  ok(!!cand && cand.player && (!pr || (pr.perm !== '副主将' && pr.perm !== 'FWリーダー' && pr.start === api({ op: 'state', token: A }).today)), '名簿に新しく入った選手の部員設定の行には、開始日（今日）だけを書き、自動の権限は書かない（D-001・A-013）' + (pr ? '：' + JSON.stringify(pr) : ''));
  if (cand) {
    const s0 = api({ op: 'state', token: A }).members.find((m) => m.id === cand.id);
    ok(s0.perm === 'leader' && s0.autoL === 1, '名簿の役割が副主将なので、自動で副主将（リーダー）');
    const rg = api({ op: 'register', memberId: cand.id, pin: 'a013-pin-1', deviceName: 'Android' });
    ok(rg.ok && rg.me.perm === 'leader', '登録するとそのままリーダーとしてログインする');
    const row = gas.sheet('部員設定').data.find((x) => x[0] === cand.id);
    ok(row && row.indexOf('一般部員') >= 0 && row.indexOf('副主将') < 0 && row.indexOf('FW・BKリーダー') < 0, '登録で部員設定の行ができても、権限は「一般部員」と書く（自動の権限は書かない）');
    setRole(cand.name, '部員');
    const s1 = api({ op: 'state', token: A }).members.find((m) => m.id === cand.id);
    const me1 = api({ op: 'state', token: rg.token });
    ok(s1.perm === 'member' && !s1.autoL && me1.me.perm === 'member' && !me1.exJudge, '役割を「部員」に戻すと、権限も一般部員に戻る（免除を認める画面も出ない）');
  }
}
section('登録を消す・在籍を外す・ほかの端末をログアウトすると、その人の通知の宛先も消える（A-006）');
{
  gas.accountingEdit((sh) => { sh.data.push(['通知 太郎', '1年', '部員', true, sh.data.length * 10]); });
  const TA = api({ op: 'state', token: A }).members.find((m) => m.name === '通知 太郎').id;
  const ep = (k) => 'https://fcm.googleapis.com/fcm/send/a006-' + k + ':APA91b-test';
  const rowsOf = () => gas.sheet('通知の宛先').data.filter((row) => row.indexOf(TA) >= 0).map((row) => row.find((c) => /a006-/.test(String(c))));
  let t1 = api({ op: 'register', memberId: TA, pin: 'a006-pin-1', deviceName: 'Android' }).token;
  // なりすましの端末と、本人の端末（どちらも「通知 太郎」でログインして通知をオン）
  ok(api({ op: 'pushRegister', token: t1, sub: { endpoint: ep('fake') }, memberId: TA, kinds: ['goal', 'cheer'] }).ok, 'なりすましの端末で通知をオン');
  ok(rowsOf().length === 1, '通知の宛先ができる');
  ok(api({ op: 'unregister', token: A, memberId: TA }).ok && rowsOf().length === 0, '管理者が登録を消すと、その人の通知の宛先も消える（なりすましの端末に本人あての通知が届かない）');
  // 本人が登録し直し、2台で通知をオン → 暗証番号を変える（ほかの端末はログアウト）と、ほかの端末の宛先だけ消える
  t1 = api({ op: 'register', memberId: TA, pin: 'a006-pin-2', deviceName: 'Android' }).token;
  const t2 = api({ op: 'login', memberId: TA, pin: 'a006-pin-2' }).token;
  api({ op: 'pushRegister', token: t1, sub: { endpoint: ep('one') }, memberId: TA, kinds: ['goal'] });
  api({ op: 'pushRegister', token: t2, sub: { endpoint: ep('two') }, memberId: TA, kinds: ['goal'] });
  ok(rowsOf().length === 2, '2台で通知をオン');
  ok(api({ op: 'changePin', token: t1, oldPin: 'a006-pin-2', newPin: 'a006-pin-3', endpoint: ep('one') }).ok && rowsOf().join() === ep('one'), '暗証番号を変えると、ほかの端末の通知の宛先は消え、いま使っている端末の分は残る');
  // 在籍を外す・卒業はテスト環境では名簿を変えられないので、dev/test.js で確かめる
  const rows0 = gas.sheet('通知の宛先').data.length;
  ok(rows0 > 1, 'ほかの人の通知の宛先は残る');
}
section('新しい登録は、管理者が「確認した」を押すまで管理者のホームに出る（E-001：削除で対応する）');
{
  const nr = (tok) => api({ op: 'state', token: tok }).newRegs;
  let list = nr(A);
  ok(Array.isArray(list) && list.length >= 1, 'これまでの登録が「新しい登録」として出ている（' + (list || []).length + '人）');
  ok(nr(MORI2) === undefined && nr(G) === undefined, '管理者以外には出ない');
  ok(api({ op: 'regsAck', token: MORI2, upto: 999999 }).error === 'forbidden', '管理者以外は「確認した」を押せない');
  ok(api({ op: 'regsAck', token: A, upto: list[list.length - 1].n }).ok && nr(A).length === 0, '「確認した」を押すと消える');
  gas.accountingEdit((sh) => { sh.data.push(['新規 副将', '2年', '副主将', true, sh.data.length * 10]); sh.data.push(['新規 部員', '1年', '部員', true, sh.data.length * 10]); });
  const ps = api({ op: 'state' }).people;
  const NS = ps.find((x) => x.name === '新規 副将').id, NB = ps.find((x) => x.name === '新規 部員').id;
  ok(api({ op: 'register', memberId: NS, pin: 'e001-pin-1', deviceName: 'iPhone' }).ok && api({ op: 'register', memberId: NB, pin: 'e001-pin-2', deviceName: 'Android' }).ok, '2人が登録する');
  list = nr(A);
  const s1 = list.find((x) => x.id === NS), b1 = list.find((x) => x.id === NB);
  ok(list.length === 2 && s1 && s1.perm === 'leader' && /iPhone/.test(s1.dev) && b1 && b1.perm === 'member' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(b1.at), '新しい登録に、名前・幹部か・時刻・端末が出る');
  ok(api({ op: 'unregister', token: A, memberId: NB }).ok && nr(A).map((x) => x.id).join() === NS, '登録を消した人は「新しい登録」から外れる');
  ok(api({ op: 'regsAck', token: A, upto: 'きのう' }).error === 'bad_input', '番号の形がおかしいと断る');
  ok(api({ op: 'regsAck', token: A, upto: s1.n - 1 }).ok && nr(A).length === 1, '画面に出ていた分までの「確認した」では、あとの登録は消えない');
  ok(api({ op: 'register', memberId: NB, pin: 'e001-pin-3', deviceName: 'Android' }).ok && nr(A).length === 2, '消したあと、もう一度登録されると、また出る');
}
section('会計アプリの名簿が読めなくても、最後に読めた名簿で動く（F-026）');
{
  const head = gas.masterSheet().data[0], k = head.indexOf('名前');
  ok(gas.sheet('名簿の控え') && gas.sheet('名簿の控え').getLastRow() >= 1 && gas.props.getProperty('ROSTER_BAK_SIG'), '名簿が読めるあいだに「名簿の控え」が残っている');
  ok(!api({ op: 'state', token: A }).rosterDown, 'ふだんは管理者のホームに「名簿が読めません」は出ない');
  head[k] = '氏名'; gas.forget(); gas.libCache.clear(); // 会計アプリで見出しを変えた → 10分たって作り置きも切れた
  const pub = api({ op: 'state' }), ping = api({ op: 'ping' });
  ok(pub.ok && pub.people && pub.people.length > 5 && ping.ok, 'ログイン前の画面（名前の一覧）も ping も動く');
  const li = api({ op: 'login', memberId: id['森 健太'], pin: 'mori-pin-1' });
  const sm = api({ op: 'state', token: MORI2 });
  ok(li.ok && sm.ok && sm.members.length > 5 && !sm.rosterDown, 'ログイン・読み込みが動く（部員には何も出ない）');
  const at3 = jst(2);
  const up = api({ op: 'clipUpload', token: ISHI, mime: 'video/mp4', data: Buffer.from('f026-video-' + 'z'.repeat(2000)).toString('base64'), thumb, recordedAt: at3, code: gas.run('withReq', (f) => f.clipCode_(at3.slice(0, 10))) });
  ok(up.ok, '動画を出せる' + (up.ok ? '' : '：' + JSON.stringify(up).slice(0, 80)));
  const sa = api({ op: 'state', token: A });
  ok(sa.ok && sa.rosterDown && /^\d{4}-\d{2}-\d{2} /.test(sa.rosterDown.at) && /名前|名簿|列/.test(sa.rosterDown.msg || ''), '管理者のホームに「名簿が読めません」（いつの名簿で動いているか・理由）が出る');
  head[k] = '名前'; gas.forget(); gas.libCache.clear(); // 見出しを元に戻した
  ok(!api({ op: 'state', token: A }).rosterDown, '名簿が読めるようになると、お知らせは自動で消える');
}
section('動画を取り消しても、記録画面で手で付けた「実施した」は残る（A-001）');
{
  const ps = api({ op: 'state' }).people;
  const NB = ps.find((x) => x.name === '新規 部員').id, NS = ps.find((x) => x.name === '新規 副将').id;
  const TB = api({ op: 'login', memberId: NB, pin: 'e001-pin-3' }).token, TS = api({ op: 'login', memberId: NS, pin: 'e001-pin-1' }).token;
  const vid2 = (k) => Buffer.from('a001-' + k + '-' + 'q'.repeat(2000)).toString('base64');
  const up = (tok, k, at) => api({ op: 'clipUpload', token: tok, mime: 'video/mp4', data: vid2(k), thumb, recordedAt: at, code: gas.run('withReq', (f) => f.clipCode_(at.slice(0, 10))) });
  const at1 = jst(4), day = at1.slice(0, 10);
  const dayRec = (m) => api({ op: 'state', token: MG }).records.some((x) => x[0] === m && x[1] === day && x[2] === 1);
  ok(api({ op: 'saveRecords', token: A, date: day, items: [{ memberId: NB, done: true }] }).saved === 1, '管理者が記録画面で「実施した」を付ける');
  const u1 = up(TB, 1, at1);
  let cc = u1.ok ? api({ op: 'clipCancel', token: MG, id: u1.clip.id, reason: '確認のため' }) : u1;
  ok(cc.ok && !cc.removed && cc.kept && dayRec(NB), '同じ日に本人が出した動画を取り消しても、手で付けた「実施した」は残る（取り消しの返事で分かる）' + (cc.ok ? '' : '：' + JSON.stringify(cc).slice(0, 80)));
  const u2 = up(TB, 2, jst(3));
  cc = u2.ok ? api({ op: 'clipCancel', token: MG, id: u2.clip.id, reason: '確認待ちのまま取り消す' }) : u2;
  ok(u2.ok && u2.pending && cc.ok && !cc.removed && dayRec(NB), '撮り直し（確認待ち）を取り消しても、手で付けた「実施した」は残る');
  // 動画だけで付いた記録は、今までどおり外れる（確認して付いた記録も）
  const v1 = up(TS, 1, at1);
  ok(v1.ok && dayRec(NS), '動画で「実施した」が付く');
  cc = api({ op: 'clipCancel', token: MG, id: v1.clip.id, reason: 'ジムではない' });
  ok(cc.ok && cc.removed && !cc.kept && !dayRec(NS), '動画だけで付いた記録は、取り消すと外れる');
  const v2 = up(TS, 2, jst(3));
  const ap = v2.ok ? api({ op: 'clipApprove', token: MG, id: v2.clip.id }) : v2;
  ok(v2.pending && ap.ok && ap.recorded && dayRec(NS), '撮り直しを幹部が確認すると「実施した」になる');
  cc = api({ op: 'clipCancel', token: A, id: v2.clip.id, reason: 'やっぱり違う' });
  ok(cc.ok && cc.removed && !dayRec(NS), '確認して付いた記録も、動画を取り消すと外れる（動画の記録として扱う）');
}
section('「実施した」の動画があるのに記録が無いときは、自動で付け直す（A-015）');
{
  const realGet = gas.ss.getSheetByName.bind(gas.ss);
  let failOn = null;
  gas.ss.getSheetByName = (n) => { if (failOn && n === failOn) { failOn = null; throw new Error('Service Spreadsheets timed out while accessing document'); } return realGet(n); };
  const ps = api({ op: 'state' }).people;
  const NB = ps.find((x) => x.name === '新規 部員').id;
  const TB = api({ op: 'login', memberId: NB, pin: 'e001-pin-3' }).token;
  const dayRec = (d) => api({ op: 'state', token: MG }).records.some((x) => x[0] === NB && x[1] === d && x[2] === 1);
  // 1. 送り直しで直る（記録を書くところで1回だけ失敗）
  const off0 = gas.clock.offset;
  gas.clock.offset += 2 * 86400000; // 2日先（まだ記録の無い日）
  const at1 = jst(5), d1 = at1.slice(0, 10);
  const args = { op: 'clipUpload', token: TB, mime: 'video/mp4', data: Buffer.from('a015-1-' + 'r'.repeat(2000)).toString('base64'), thumb, recordedAt: at1, code: gas.run('withReq', (f) => f.clipCode_(d1)) };
  failOn = '実施記録';
  const u1 = api(args);
  const okRowNoRec = gas.run('withReq', (f) => f.dayNeedsRecord_(NB, d1));
  ok(!u1.ok && okRowNoRec, '（再現）記録を書くところで失敗すると、動画は「実施した」なのに記録が無い');
  const u2 = api(args);
  ok(u2.ok && u2.again && u2.recorded && dayRec(d1), '送り直すと、記録が付け直される');
  ok(gas.sheet('操作履歴').data.some((row) => row.join('|').includes('記録を直した') && row.join('|').includes('送り直し')), '直したことは操作履歴に残る');
  // 2. 毎日の手入れで直る（送り直さなかったとき）
  gas.clock.offset += 86400000; // さらに次の日
  const at2 = jst(5), d2 = at2.slice(0, 10);
  failOn = '実施記録';
  api(Object.assign({}, args, { data: Buffer.from('a015-2-' + 'r'.repeat(2000)).toString('base64'), recordedAt: at2, code: gas.run('withReq', (f) => f.clipCode_(d2)) }));
  ok(gas.run('withReq', (f) => f.dayNeedsRecord_(NB, d2)), '（再現）もう1日、記録が無い日を作る');
  const fixed = gas.run('withReq', (f) => f.healRecentRecords_());
  ok(fixed === 1 && dayRec(d2) && !gas.run('withReq', (f) => f.dayNeedsRecord_(NB, d2)), '毎日の手入れで、記録の無い日を見つけて付け直す');
  ok(gas.run('withReq', (f) => f.healRecentRecords_()) === 0, '直すものが無ければ何もしない');
  gas.ss.getSheetByName = realGet;
  gas.clock.offset = off0;
}
section('呼び出しの回数を抑える・テスト環境では1時間ごとの処理を入れない（E-010・F-006）');
{
  gas.forget();
  gas.setRateLimit({ umin: 5 });
  const anon = () => api({ op: 'ping' });
  const rs = []; for (let i = 0; i < 6; i++) rs.push(anon());
  ok(rs.slice(0, 5).every((x) => x.ok) && rs[5].error === 'busy', 'ログインしない操作は、1分に決まった回数を超えると「混み合っています」で断る');
  ok(api({ op: 'state', token: MORI2 }).ok, 'ログインしている人の操作は、そのまま使える');
  const sa = api({ op: 'state', token: A });
  ok(sa.rateTrip && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(sa.rateTrip.at), '断った日は、管理者のホームに出る');
  gas.clock.offset += 3 * 60000;
  ok(anon().ok, '次の分になれば、また使える');
  gas.setRateLimit({ umin: 1e9, usix: 3 }); gas.forget();
  const r6 = []; for (let i = 0; i < 4; i++) r6.push(anon());
  ok(r6.slice(0, 3).every((x) => x.ok) && r6[3].error === 'busy', '6時間あたりの回数でも断る');
  gas.setRateLimit({ min: 1e9, six: 1e9, umin: 1e9, usix: 1e9 }); gas.forget();
  ok(anon().ok, '（テストのために元に戻す）');
  // テスト環境（ENV=test）：1時間ごとの処理は入れない。TEST_HOURLY=1 のときだけ入れる
  gas.push.triggers.length = 0; gas.push.triggers.push({ getHandlerFunction: () => 'pushHourly' });
  gas.run('pushHourly');
  ok(!gas.push.triggers.some((t) => t.getHandlerFunction() === 'pushHourly'), 'テスト環境では、1時間ごとの処理が動いても、自分のトリガーを消して終わる');
  gas.forget(); gas.run('withReq', (f) => f.ensureHourly_());
  ok(!gas.push.triggers.some((t) => t.getHandlerFunction() === 'pushHourly'), 'テスト環境では、リクエストのついでにトリガーを入れ直さない');
  gas.props.setProperty('TEST_HOURLY', '1'); gas.forget(); gas.run('withReq', (f) => f.ensureHourly_());
  ok(gas.push.triggers.some((t) => t.getHandlerFunction() === 'pushHourly'), 'TEST_HOURLY=1 のときだけ、テスト環境でも入れる');
  gas.props.deleteProperty('TEST_HOURLY');
}
section('幹部も自分の動画は自分で判断できない（E-005）');
{
  const ps = api({ op: 'state' }).people;
  const NS = ps.find((x) => x.name === '新規 副将').id;
  const TS = api({ op: 'login', memberId: NS, pin: 'e001-pin-1' }).token;
  const vid3 = (k) => Buffer.from('e005-' + k + '-' + 'r'.repeat(2000)).toString('base64');
  const up = (tok, k, at) => api({ op: 'clipUpload', token: tok, mime: 'video/mp4', data: vid3(k), thumb, recordedAt: at, code: gas.run('withReq', (f) => f.clipCode_(at.slice(0, 10))) });
  // 取り消された日に撮り直した「確認待ち」
  const u1 = up(TS, 1, jst(2));
  const u2 = u1.ok && api({ op: 'clipCancel', token: MG, id: u1.clip.id, reason: 'e005' }).ok ? up(TS, 2, jst(1)) : u1;
  ok(u2.ok && u2.pending, '（準備）副主将の撮り直しが「確認待ち」になる');
  const q = api({ op: 'clips', token: TS, queue: true, from: jst(60 * 24 * 3).slice(0, 10), to: jst(0).slice(0, 10) });
  ok(q.ok && !q.clips.some((c) => c.id === u2.clip.id), '自分の確認待ちは、自分の「確認」の一覧に出ない');
  ok(!api({ op: 'state', token: TS }).clipQueue || api({ op: 'state', token: MG }).clipQueue >= 1, '（確認が要る数も、自分の分は数えない）');
  let r = api({ op: 'clipApprove', token: TS, id: u2.clip.id });
  ok(r.error === 'own_clip' && /ほかの幹部/.test(r.message), '自分の確認待ちを自分で「実施した」にはできない');
  r = api({ op: 'clipCancel', token: TS, id: u2.clip.id, reason: '自分で' });
  ok(r.error === 'own_clip', '自分の動画を自分で取り消すこともできない');
  const mq = api({ op: 'clips', token: MG, queue: true, from: jst(60 * 24 * 3).slice(0, 10), to: jst(0).slice(0, 10) });
  ok(mq.clips.some((c) => c.id === u2.clip.id) && api({ op: 'clipApprove', token: MG, id: u2.clip.id }).ok, 'ほかの幹部の一覧には出て、今までどおり判断できる');
}
section('動画の確認：審議がつき直したとき・古い動画・取り消された動画・自分の動画・在籍していない日・時計（Low④）');
{
  const td = gas.run('today_');
  const ps = api({ op: 'state' }).people;
  const NB = ps.find((x) => x.name === '新規 部員').id;
  const TB = api({ op: 'login', memberId: NB, pin: 'e001-pin-3' }).token;
  const MO = id['森 健太'], IS = id['石川 大地'], AD = id['橋本 侑青'];
  let seq = 0;
  // 動画の行を直接入れる（日付・状態・審議・消えた日を決めて試すため）
  const mk = (o) => {
    seq++;
    const c = Object.assign({ id: 'CLOW4' + String(seq).padStart(7, '0'), memberId: MO, date: L.addDays(td, -3), recordedAt: '', uploadedAt: '', fileId: 'low4-file-' + seq, mime: 'video/mp4', size: 100, code: 0,
      status: 'ok', flags: '[]', canceledBy: '', canceledAt: '', reason: '', checkedBy: '', deletedAt: '' }, o);
    if (!c.recordedAt) c.recordedAt = c.date + ' 18:0' + (seq % 10) + ':00';
    if (!c.uploadedAt) c.uploadedAt = c.recordedAt;
    gas.run('withReq', (f) => f.insert_('clips', [c]));
    return c.id;
  };
  const queue = (tok) => api({ op: 'clips', token: tok, queue: true, from: L.addDays(td, -35), to: td }).clips; // 古い画面は35日分を頼む
  const inQ = (tok, cid) => queue(tok).some((c) => c.id === cid);
  const MEP4 = 'https://fcm.googleapis.com/fcm/send/low4-manager:APA91b-test';
  ok(api({ op: 'pushRegister', token: MG, sub: { endpoint: MEP4 }, memberId: '', kinds: ['clipq'] }).ok, '（準備）マネージャーが「動画の確認」の通知を受け取る');
  const toMG = () => gas.push.sent.filter((x) => x.url === MEP4).length;

  // A-002：「問題なし」にした動画に、新しく審議がつくと、確認の一覧に戻る
  const c1 = mk({ date: L.addDays(td, -3), flags: JSON.stringify([IS]) });
  ok(inQ(MG, c1), '（準備）審議のついた動画は、確認の一覧に出る');
  let r = api({ op: 'clipApprove', token: MG, id: c1 });
  ok(r.ok && !r.recorded && !inQ(MG, c1), '（準備）「問題なし」を押すと、一覧から外れる');
  gas.push.sent.length = 0;
  r = api({ op: 'clipFlag', token: TB, id: c1, on: true });
  ok(r.ok && r.clip.mine && inQ(MG, c1), '「問題なし」のあとに、別の人が新しく「審議」を押すと、確認の一覧に戻る（A-002）');
  ok(toMG() === 1, '一覧に戻ったことは、幹部に通知で届く（審議が2人目でも）');
  ok(api({ op: 'clipApprove', token: MG, id: c1 }).ok && !inQ(MG, c1), '（準備）もう一度「問題なし」');
  gas.push.sent.length = 0;
  r = api({ op: 'clipFlag', token: TB, id: c1, on: true });
  ok(r.ok && !inQ(MG, c1) && toMG() === 0, 'もう押してある人の「審議」がもう一度届いても（二重に送られても）、一覧に戻らない・通知もしない');
  ok(api({ op: 'clipFlag', token: TB, id: c1, on: false }).ok && !inQ(MG, c1), '審議を取り消しても、一覧には戻らない');
  ok(api({ op: 'clipFlag', token: TB, id: c1, on: true }).ok && inQ(MG, c1), '同じ人が審議を外してまた押すと、また一覧に戻る（そう決めた）');
  ok(api({ op: 'clipApprove', token: MG, id: c1 }).ok, '（片づけ）「問題なし」');
  { // 確認待ちを幹部が「実施した」にしたあと（確認ずみ）に審議がついたときも、一覧に戻る
    const cp = mk({ date: L.addDays(td, -2), status: 'pending' });
    ok(api({ op: 'clipApprove', token: MG, id: cp }).recorded && !inQ(MG, cp), '（準備）確認待ちを確認して「実施した」に');
    ok(api({ op: 'clipFlag', token: TB, id: cp, on: true }).ok && inQ(MG, cp), '確認して「実施した」にした動画も、新しく審議がつくと一覧に戻る');
    ok(api({ op: 'clipApprove', token: MG, id: cp }).ok && !inQ(MG, cp), '（片づけ）「問題なし」');
  }

  // A-003：35日より前の確認待ち・審議も、動画が残っている3か月の間は一覧に出る。消えた動画には何もできない
  const c2 = mk({ date: L.addDays(td, -50), status: 'pending' });
  const c3 = mk({ date: L.addDays(td, -60), flags: JSON.stringify([IS]) });
  const c4 = mk({ date: L.addDays(td, -100), status: 'pending', deletedAt: L.addDays(td, -10) + ' 04:00:00' });
  const c4b = mk({ date: L.addDays(td, -80), flags: JSON.stringify([IS]), deletedAt: L.addDays(td, -5) + ' 04:00:00' }); // 3か月より前でなくても、動画が消えていれば
  let q = queue(MG);
  ok(q.some((c) => c.id === c2) && q.some((c) => c.id === c3), '35日より前の確認待ち・審議も、確認の一覧に出る（画面が35日分だけ頼んでも）（A-003）');
  ok(!q.some((c) => c.id === c4) && !q.some((c) => c.id === c4b), '動画が消えたものは、一覧に出ない（3か月より前のもの・ほかの理由で消えたもの）');
  const cnt = api({ op: 'state', token: MG }).clipQueue;
  ok(cnt === q.length && cnt >= 2, '確認が要る数も、一覧の本数と同じ（' + cnt + '・一覧 ' + q.length + '）');
  r = api({ op: 'clipApprove', token: MG, id: c4 });
  ok(r.error === 'gone' && /記録の画面/.test(r.message), '消えた動画は、確認できない（外すときは記録の画面から、と出る）');
  ok(api({ op: 'clipCancel', token: MG, id: c4, reason: '古い' }).error === 'gone', '消えた動画は、取り消せない');
  ok(api({ op: 'clipFlag', token: TB, id: c4b, on: true }).error === 'gone', '消えた動画には、審議を押せない');
  r = api({ op: 'clipApprove', token: MG, id: c2 });
  ok(r.ok && r.recorded && r.records.some((x) => x[0] === MO && x[1] === L.addDays(td, -50) && x[2] === 1), '50日前の確認待ちも、確認すると「実施した」になる');
  { // 書いたあとに一緒に返す最新の情報にも、サーバーの今の時刻（D-013）
    const t0 = Date.now() + gas.clock.offset;
    const w = api0({ op: 'clipApprove', token: MG, id: c3, after: {} });
    ok(w.ok && !w.recorded && w._state && typeof w._state.now === 'number' && Math.abs(w._state.now - t0) < 5000, '60日前の審議の動画も「問題なし」にできる・書いたあとの最新の情報に今の時刻がつく');
  }
  ok(!queue(MG).some((c) => c.id === c2 || c.id === c3), '確認したものは、一覧から外れる');

  // A-022：ほかの幹部が先に取り消していた動画は、「すでに取り消されています」と出る（「見つかりません」ではなく）
  const c5 = mk({ date: L.addDays(td, -4), status: 'canceled', canceledBy: AD, canceledAt: L.addDays(td, -1) + ' 10:00:00', reason: 'ジムではない', checkedBy: AD, flags: JSON.stringify([IS]) });
  r = api({ op: 'clipApprove', token: MG, id: c5 });
  ok(r.error === 'canceled' && /すでに取り消されています/.test(r.message), '先に取り消された動画を「問題なし」にしようとすると、すでに取り消されていると出る（A-022）');
  r = api({ op: 'clipFlag', token: TB, id: c5, on: true });
  ok(r.error === 'canceled' && /すでに取り消されています/.test(r.message), '審議も同じ');
  ok(api({ op: 'clipCancel', token: MG, id: c5, reason: '二重' }).already, '取り消しは今までどおり（もう取り消してある、と返す）');
  ok(api({ op: 'clipApprove', token: MG, id: 'CNOTHERE0000' }).error === 'not_found', '無い動画は、今までどおり「見つかりません」');

  // A-004：自分の動画でついた「実施した」は、自分（管理者で選手）でも記録の画面から外せない
  {
    const atA = jst(1), dayA = atA.slice(0, 10);
    const ua = api({ op: 'clipUpload', token: A, mime: 'video/mp4', data: Buffer.from('low4-admin-' + 'z'.repeat(2000)).toString('base64'), thumb, recordedAt: atA, code: gas.run('withReq', (f) => f.clipCode_(dayA)) });
    ok(ua.ok && ua.clip.st === 'ok' && ua.recorded, '（準備）管理者（選手）が自分の動画を出して「実施した」がつく' + (ua.ok ? '' : '：' + JSON.stringify(ua).slice(0, 100)));
    r = api({ op: 'saveRecords', token: A, date: dayA, items: [{ memberId: AD, done: false }] });
    const still = api({ op: 'state', token: A }).records.some((x) => x[0] === AD && x[1] === dayA && x[2] === 1);
    ok(r.ok && r.rejected && r.rejected[0] && r.rejected[0].reason === 'from_video' && /ほかの幹部/.test(r.rejected[0].message) && still, '自分の動画でついた「実施した」は、自分でも記録の画面から外せない（ほかの幹部に動画を取り消してもらう、と出る）（A-004）');
    ok(api({ op: 'clipCancel', token: MG, id: ua.clip.id, reason: '確認のため' }).removed, '（片づけ）ほかの幹部が動画を取り消すと外れる');
  }

  // A-005：入部前・退部後の日の確認待ちは、確認しても「実施した」にしない（動画もそのまま）
  {
    const start0 = (api({ op: 'state', token: A }).members.find((m) => m.id === NB) || {}).start || '';
    const c6 = mk({ memberId: NB, date: L.addDays(td, -20), status: 'pending' });
    ok(api({ op: 'saveMember', token: A, member: { id: NB, start: L.addDays(td, -10) } }).ok, '（準備）新規 部員の開始日を10日前にする（20日前は入部前）');
    r = api({ op: 'clipApprove', token: MG, id: c6 });
    const c6q = queue(MG).find((c) => c.id === c6);
    const rec6 = api({ op: 'state', token: A, from: L.addDays(td, -25), to: td }).records.some((x) => x[0] === NB && x[1] === L.addDays(td, -20));
    ok(r.error === 'not_in_roster' && /記録の対象ではない日/.test(r.message) && c6q && c6q.st === 'pending' && !rec6, '入部前の日の確認待ちは「実施した」にできない・動画は確認待ちのまま・記録もつかない（A-005）');
    ok(api({ op: 'clipCancel', token: MG, id: c6, reason: '入部前' }).ok, '取り消すことはできる');
    api({ op: 'saveMember', token: A, member: { id: NB, start: start0 } });
  }

  // D-013：サーバーの今の時刻を返す（画面がスマホの時計のずれを知る）
  {
    const t0 = Date.now() + gas.clock.offset;
    const p = api({ op: 'ping' });
    ok(typeof p.now === 'number' && Math.abs(p.now - t0) < 5000, 'ping は、サーバーの今の時刻を返す（D-013）');
    const sm = api({ op: 'state', token: MORI2 }), sv = api({ op: 'state' }), sa = api({ op: 'state', token: A });
    ok([sm, sv, sa].every((x) => typeof x.now === 'number' && Math.abs(x.now - t0) < 5000), 'state も今の時刻を返す（部員・ログインしていない人・幹部）');
    // 部員に見せる state の作り置き（キャッシュ）には、時刻を入れない（入れると、作ったときの古い時刻を返してしまう）
    const sm1 = api0({ op: 'state', token: MORI2 }); // 作り置きを作る（上の読み方は、確かめのために作り置きを消している）
    const all = gas.cache._all;
    const bases = Object.keys(all).filter((k) => /^st:/.test(k) && /^\d+$/.test(all[k]));
    const cached = bases.map((k) => { let z = ''; for (let i = 0; i < +all[k]; i++) z += all[k + ':' + i] || ''; try { return JSON.parse(require('zlib').gunzipSync(Buffer.from(z, 'base64')).toString('utf8')); } catch (x) { return null; } });
    ok(cached.length > 0 && cached.every((x) => x && x.base && x.base.members && x.base.now === undefined && x.now === undefined), '部員に見せる state の作り置きには、時刻が入っていない（' + cached.length + '）');
    const wait = Date.now() + 30; while (Date.now() < wait) { /* 30ミリ秒待つ */ }
    const sm2 = api0({ op: 'state', token: MORI2 });
    ok(sm1.now && sm2.now > sm1.now, '作り置きを使っても、時刻はその都度の今の時刻');
  }
  api({ op: 'pushUnregister', sub: { endpoint: MEP4 } });
}
section('文言（Low⑥：C-015・C-016・C-018）');
{
  const td = gas.run('today_');
  ok(gas.run('withReq', (f) => f.md_('2026-01-07')) === '1/7' && gas.run('withReq', (f) => f.md_('2026-11-29')) === '11/29', '通知の日付は画面と同じ「1/7」（0を付けない）（C-015）');
  const cf = (n) => gas.run('withReq', (f) => f.cheerFrom_(n));
  ok(cf(['前田 剛']) === '前田 剛 さんから' && cf(['前田 剛', '石川 大地']) === '前田 剛 さん・石川 大地 さんから' && cf(['前田 剛', '石川 大地', '森 健太']) === '前田 剛 さん・石川 大地 さん（ほか1人）から' && cf([]) === 'だれかから', '応援の通知は「前田 剛 さん・石川 大地 さん（ほか1人）から」（C-016）');
  const rr = api({ op: 'exemptRequest', token: ISHI, from: td, to: L.addDays(td, -1), reason: 'けが', note: '' });
  ok(rr.error === 'bad_range' && rr.message === '終了日は、開始日と同じ日かそれより後にしてください。', '終了日のまちがいは「開始日と同じ日かそれより後に」（1日だけも受け付けるので）（C-018）');
}
section('暗証番号の決まり・まちがいの数え方（E-008）');
{
  gas.accountingEdit((sh) => { sh.data.push(['暗証 試験', '1年', '部員', true, sh.data.length * 10]); });
  const ps = api({ op: 'state' }).people;
  const free = ps.find((x) => x.name === '暗証 試験');
  const weak = ['123456', '000000', '654321', '121212', '123123', 'abcdef', '20040517', 'password'];
  const bad = weak.filter((p) => { const r = api({ op: 'register', memberId: free.id, pin: p }); return !(r.error === 'weak_pin'); });
  ok(free && !bad.length, '登録で当てられやすい番号（同じ数字・連番・くり返し・生年月日の形など）を断る' + (bad.length ? '：通った ' + bad.join(',') : ''));
  const r = api({ op: 'register', memberId: free.id, pin: 'e008-ok-pin' });
  ok(r.ok, 'ふつうの番号なら登録できる');
  const T = r.token;
  // 今の番号のまちがいも数える（5回で止まる）
  for (let i = 0; i < 5; i++) api({ op: 'changePin', token: T, oldPin: 'wrong-' + i, newPin: 'e008-new-pin' });
  let c = api({ op: 'changePin', token: T, oldPin: 'e008-ok-pin', newPin: 'e008-new-pin' });
  ok(c.error === 'locked', '番号を変える画面で今の番号を5回まちがえると、しばらく変えられない');
  ok(api({ op: 'logs', token: A, limit: 20 }).logs.some((x) => x.action === '暗証番号の変更に失敗'), '変更のまちがいも操作履歴に残る');
  gas.clock.offset += 16 * 60e3;
  c = api({ op: 'changePin', token: T, oldPin: 'e008-ok-pin', newPin: '111111' });
  ok(c.error === 'weak_pin', '変えるときも、当てられやすい番号は断る');
  ok(api({ op: 'changePin', token: T, oldPin: 'e008-ok-pin', newPin: 'e008-new-pin' }).ok, '時間がたてば、正しい番号で変えられる');
  // 部全体のまちがい：10分で30回を超えたら、ログインを少し止める
  gas.clock.offset += 10 * 60e3;
  const others = ps.filter((x) => x.reg).slice(0, 8);
  let n = 0;
  for (let k = 0; k < 4; k++) others.forEach((x) => { api({ op: 'login', memberId: x.id, pin: 'guess-' + k + '-' + n++ }); });
  const g = api({ op: 'login', memberId: free.id, pin: 'e008-new-pin' });
  ok(n >= 30 && g.ok, '部全体で30回まちがえても、ほかの人は正しい番号でログインできる（2.31.1：部全体の停止はやめた。D-006）');
  ok(gas.props.getProperty('LF_ALERT_DAY'), '管理者に知らせた印が付く（1日1回まで）');
  // 1人ずつのロックは、続けてまちがえるほど長くなる（5回目 15分 → 10回目 1時間 → 15回目 1日）
  const v = others[0], tryBad = () => api({ op: 'login', memberId: v.id, pin: 'bad-guess-' + Math.random() });
  const after = (min) => { gas.clock.offset += min * 60e3; };
  after(20); for (let k = 0; k < 5; k++) tryBad(); // 前の4回＋1回で5回目 → 15分（もうかかっている）
  let lk = tryBad();
  ok(lk.error === 'locked', '続けてまちがえるとロック');
  after(16); let x = null; for (let k = 0; k < 5; k++) x = tryBad();
  ok(x.error === 'locked' && /までログインできません/.test(x.message), '10回目のまちがいでもう一度ロック（' + x.message + '）');
  after(30); ok(tryBad().error === 'locked', '10回目のロックは1時間：30分後もまだログインできない');
  after(31); x = tryBad(); ok(x.error === 'login_failed' && /あと4回まちがえると、1日ログインできなくなります/.test(x.message), '1時間たつと解ける。次のロックは1日と知らせる（' + x.message + '）');
}
section('通知の宛先は1人5台まで・本物の通知サービスだけ（E-006）');
{
  const ep = (k) => 'https://fcm.googleapis.com/fcm/send/e006-' + k + ':APA91b-test';
  const rows = () => gas.sheet('通知の宛先').data.slice(1);
  const col = (n) => gas.sheet('通知の宛先').data[0].indexOf(n);
  const mineN = () => rows().filter((r) => (r[col('ログインした人のID')] || r[col('部員ID（本人が選んだ名前）')]) === IS).length;
  ok(api({ op: 'pushRegister', token: ISHI, sub: { endpoint: 'https://nothing-here.googleapis.com/x/abcdef' }, kinds: ['cheer'] }).error === 'bad_push', '実在しない通知サービスのホスト（googleapis.com の下の作り名）は断る');
  ok(api({ op: 'pushRegister', token: ISHI, sub: { endpoint: 'https://web.push.apple.com/e006-iphone' }, kinds: ['cheer'] }).ok, 'iPhone（Apple）の宛先は登録できる');
  for (let k = 1; k <= 8; k++) { gas.clock.offset += 1000; api({ op: 'pushRegister', token: ISHI, sub: { endpoint: ep(k) }, kinds: ['cheer'] }); }
  const left = rows().map((r) => r[col('宛先')]);
  ok(mineN() === 5 && left.indexOf(ep(8)) >= 0 && left.indexOf(ep(1)) < 0, '1人の端末は5台まで。超えたら前の端末から入れかわる（' + mineN() + '台）');
  // 種類を0にすると、宛先を残さない
  const r0 = api({ op: 'pushRegister', token: ISHI, sub: { endpoint: ep(8) }, kinds: [] });
  ok(r0.ok && r0.push === null && rows().every((r) => r[col('宛先')] !== ep(8)), '受け取る種類が0なら、宛先を残さない');
  // まとめて送るときに1件が例外になっても、ほかは届き、失敗も数える
  gas.push.respond = (q) => (q.url === ep(7) ? 'throw' : 201);
  gas.push.sent.length = 0;
  const out = gas.run('withReq', (f) => f.sendPush_(f.pushTargets_('cheer').filter((x) => (x.staffId || x.memberId) === IS), () => ({ title: 't', body: 'b' })));
  gas.push.respond = () => 201;
  const r7 = rows().find((r) => r[col('宛先')] === ep(7));
  ok(out.sent >= 3 && r7 && +r7[col('失敗回数')] === 1, '1件が送れない（例外）ときも、ほかの端末には届き、送れなかった宛先の失敗を数える（' + out.sent + '件届いた）');
}
section('同時に動いたとき（F-002）');
{
  const sha = (t) => require('crypto').createHash('sha256').update(t).digest('hex');
  const sh = gas.sheet('ログイン'), hd = sh.data[0], cH = hd.indexOf('トークンハッシュ'), cE = hd.indexOf('有効期限');
  const rowOf = (tok) => sh.data.find((x) => x[cH] === sha(tok));
  // ① ログインの期限をのばす間に、ほかの人がログアウトして行がずれても、別の人の行に書かない
  const P1 = api0({ op: 'login', memberId: id['石川 大地'], pin: 'ishi-pin-1' }).token;
  const P2 = api0({ op: 'login', memberId: id['森 健太'], pin: 'mori-pin-1' }).token;
  const P3 = api0({ op: 'login', memberId: id['マネ 花子'], pin: 'manager-pin-1' }).token;
  const soon = new Date(Date.now() + gas.clock.offset + 9 * 3600e3 + 86400e3).toISOString().replace('T', ' ').slice(0, 19);
  rowOf(P2)[cE] = soon; // あと1日で切れる（開くとのばす）
  rowOf(P3)[cE] = new Date(Date.now() + gas.clock.offset + 9 * 3600e3 + 30 * 86400e3).toISOString().replace('T', ' ').slice(0, 19); // ほかの人と見分けがつく期限
  const p3Exp = rowOf(P3)[cE];
  gas.forget();
  gas.interleave('findSession_', () => api0({ op: 'logout', token: P1 })); // 森のログインを確かめた直後に、石川がログアウト（上の行が消えて、行がずれる）
  const st2 = api0({ op: 'state', token: P2 });
  const far = new Date(Date.now() + gas.clock.offset + 9 * 3600e3 + 170 * 86400e3).toISOString().replace('T', ' ').slice(0, 19);
  ok(st2.me && st2.me.id === id['森 健太'] && !rowOf(P1), '（準備）森のログインを確かめている間に、石川がログアウトした');
  ok(rowOf(P2) && rowOf(P2)[cE] > far, 'ずれたあとでも、森のログインの期限がのびる（行を探し直して書く）');
  ok(rowOf(P3)[cE] === p3Exp, '別の人（マネージャー）のログインの期限は変わらない');
  ok(sh.data.slice(1).every((x) => !x.some((v) => v !== '' && v !== undefined) || x[cH]), 'トークンの無い、書きかけの行ができない');
  api0({ op: 'logout', token: P3 }); api0({ op: 'logout', token: P2 });
  // ② 同じ端末へ、2つの実行が同時にお知らせを送っても、受け箱の中身が消えない
  const E = 'https://fcm.googleapis.com/fcm/send/f002-device:APA91b-test';
  const T = api0({ op: 'login', memberId: id['石川 大地'], pin: 'ishi-pin-1' }).token;
  ok(api0({ op: 'pushRegister', token: T, sub: { endpoint: E }, kinds: ['cheer'] }).ok, '（準備）通知を登録');
  api0({ op: 'pushInbox', endpoint: E });
  const toE = (title) => gas.run('withReq', (f) => f.sendPush_(f.pushTargets_('cheer').filter((x) => x.endpoint === E), () => ({ title: title, body: 'b' })));
  gas.onCacheRead(/^inbox:/, () => toE('二つ目')); // 1つ目の実行が受け箱を読んだ直後に、2つ目の実行が同じ端末へ送る
  toE('一つ目');
  let box = api0({ op: 'pushInbox', endpoint: E }).messages.map((m) => m.title);
  ok(box.indexOf('一つ目') >= 0 && box.indexOf('二つ目') >= 0, '同時に2つ送っても、受け箱に2つとも残る（' + box.join('・') + '）');
  // ③ 受け箱を取り出す間に、新しいお知らせが来ても消えない（次に取り出せる）
  gas.onCacheRead(/^inbox:/, () => toE('三つ目'));
  const b1 = api0({ op: 'pushInbox', endpoint: E }).messages.map((m) => m.title);
  const b2 = api0({ op: 'pushInbox', endpoint: E }).messages.map((m) => m.title);
  ok(b1.concat(b2).indexOf('三つ目') >= 0, '取り出している間に来たお知らせも、消えずに次で取り出せる（' + b1.join('・') + '／' + b2.join('・') + '）');
  api0({ op: 'pushUnregister', sub: { endpoint: E } }); api0({ op: 'logout', token: T });
}
section('やったメニュー（トレーニング内容・任意）：本人が残し、本人と幹部だけが見られる');
{
  const lg = (name, pin) => { const x = api({ op: 'login', memberId: id[name], pin: pin }); return x && x.token; };
  const MR = lg('森 健太', 'mori-pin-1'), IH = lg('石川 大地', 'ishi-pin-1'), MGt = lg('マネ 花子', 'manager-pin-1'), AD = lg('橋本 侑青', 'admin-pin-01'), GU = lg(gid, 'guest-pin-1') || api({ op: 'login', memberId: gid, pin: 'guest-pin-1' }).token;
  ok(MR && IH && MGt && AD && GU, 'ログインし直せる（森・石川・マネージャー・管理者・見るだけの人）');
  const today = api({ op: 'ping' }).today;
  const items = [{ n: 'ベンチプレス', w: '80', r: '5', s: '3' }, { n: 'スクワット', w: 100, r: 5, s: 5 }, { n: '懸垂', w: '', r: 10, s: 3 }, { n: '', w: '', r: '', s: '' }];
  let w = api({ op: 'saveWorkout', token: MR, date: today, items: items, note: 'ベンチが軽く感じた' });
  ok(w.ok && w.workout.items.length === 3 && w.workout.items[0].w === 80 && w.workout.items[0].r === 5 && w.workout.items[2].w === null && w.workout.note === 'ベンチが軽く感じた', '種目・重さ・回数・セット・メモを残せる（空の行は捨てる・重さなしも可）');
  ok(gas.sheet('トレーニング内容').data.length === 2, 'シート「トレーニング内容」に1行');
  w = api({ op: 'saveWorkout', token: MR, date: today, items: [{ n: 'ベンチプレス', w: 82.5, r: 3, s: 2 }], note: '' });
  ok(w.ok && gas.sheet('トレーニング内容').data.length === 2 && w.workout.items.length === 1 && w.workout.items[0].w === 82.5, '同じ日に入れ直すと上書き（1日1行）・2.5kg きざみも可');
  api({ op: 'saveWorkout', token: MR, date: L.addDays(today, -3), items: [{ n: 'ベンチプレス', w: 75, r: 8, s: 3 }] });
  let g = api({ op: 'workouts', token: MR });
  ok(g.ok && g.workouts.length === 2 && g.workouts[0].d === today && g.workouts[1].d === L.addDays(today, -3), '自分の分を新しい順に読める');
  ok(api({ op: 'workouts', token: MGt, memberId: id['森 健太'] }).workouts.length === 2, 'マネージャー（幹部）はほかの人の分も見られる');
  ok(api({ op: 'workouts', token: AD, memberId: id['森 健太'] }).workouts.length === 2, '管理者も見られる');
  ok(api({ op: 'workouts', token: IH, memberId: id['森 健太'] }).error === 'forbidden', 'ほかの選手は見られない');
  ok(api({ op: 'workouts', token: GU, memberId: id['森 健太'] }).error === 'forbidden', '見るだけの人も見られない');
  ok(api({ op: 'workouts', memberId: id['森 健太'] }).error === 'auth', 'ログインしていないと見られない');
  ok(api({ op: 'workouts', token: MR, from: today, to: today }).workouts.length === 1, '日付で絞れる');
  ok(api({ op: 'saveWorkout', token: MR, date: L.addDays(today, 1), items: items }).error === 'future_date', '未来の日には入れられない');
  ok(api({ op: 'saveWorkout', token: MR, date: L.addDays(today, -61), items: items }).error === 'too_old', '60日より前の日には入れられない');
  ok(api({ op: 'saveWorkout', token: MR, date: today, items: [{ n: '', w: 50 }] }).error === 'required', '重さだけで種目名がない行はエラー');
  ok(api({ op: 'saveWorkout', token: MR, date: today, items: [{ n: 'ベンチ', w: -5 }] }).error === 'bad_number', 'マイナスの重さはエラー');
  ok(api({ op: 'saveWorkout', token: MR, date: today, items: Array.from({ length: 31 }, (_, i) => ({ n: '種目' + i })) }).error === 'too_many', '種目は30個まで');
  // 2.29.0：画面は1セット＝1行で送る。行は100まで・種目（同じ種目が続く行のまとまり）は30まで
  {
    const sets = (n, k, wt, rp) => Array.from({ length: k }, () => ({ n: n, w: wt, r: rp, s: 1 }));
    const y = L.addDays(today, -1);
    const w100 = api({ op: 'saveWorkout', token: MR, date: y, items: sets('ベンチプレス', 25, 60, 10).concat(sets('スクワット', 25, 80, 8), sets('デッドリフト', 25, 100, 5), sets('懸垂', 25, null, 10)) });
    ok(w100.ok && w100.workout.items.length === 100 && w100.workout.items[99].w === null && w100.workout.items[99].s === 1, 'セットごとに1行ずつ、全部で100行まで残せる（4種目×25セット）');
    ok(gas.sheet('操作履歴').data.some((row) => row.join('|').includes('：4種目・100セット（ベンチプレス、スクワット、デッドリフトほか）')), '操作履歴は、続く行を1つの種目として数える（4種目・100セット）');
    ok(api({ op: 'saveWorkout', token: MR, date: y, items: sets('ベンチプレス', 101, 60, 10) }).error === 'too_many', '101行はエラー');
    ok(api({ op: 'saveWorkout', token: MR, date: y, items: Array.from({ length: 30 }, (_, i) => ({ n: '種目' + i, w: 10, r: 10, s: 1 })) }).ok, '種目は30個までなら残せる');
    ok(api({ op: 'saveWorkout', token: MR, date: y, items: sets('ベンチプレス', 2, 60, 10).concat(sets('懸垂', 1, null, 8), sets('ベンチプレス', 1, 40, 12)) }).ok &&
      gas.sheet('操作履歴').data.some((row) => row.join('|').includes('：3種目・4セット（ベンチプレス、懸垂、ベンチプレス）')), '同じ種目でも、間にほかの種目があれば別に数える（画面のカードと同じ）');
    ok(api({ op: 'saveWorkout', token: MR, date: y, items: [], note: '' }).removed, '（確かめに使った分を消す）');
  }
  ok(api({ op: 'saveWorkout', token: MGt, date: today, items: items }).error === 'not_player', '選手でない人（マネージャー）は残せない');
  ok(api({ op: 'saveWorkout', token: GU, date: today, items: items }).error === 'forbidden', '見るだけの人は残せない');
  w = api({ op: 'saveWorkout', token: MR, date: today, items: [], note: '' });
  ok(w.ok && w.removed && api({ op: 'workouts', token: MR }).workouts.length === 1, '種目もメモも空にして保存すると、その日の分を消す');
  // 2.33.0-t2：元にした記録の時刻（base）が変わっていて、中身もちがえば上書きしない（おくれて届いた前の「保存」・ほかの端末で直したあとの古い画面）
  {
    const d = L.addDays(today, -4), put = (kg, base, note) => { gas.clock.offset += 2000; return api(Object.assign({ op: 'saveWorkout', token: MR, date: d, items: [{ n: 'ベンチプレス', w: kg, r: 5, s: 1 }], note: note || '' }, base === undefined ? {} : { base: base })); };
    const now = () => api({ op: 'workouts', token: MR, from: d, to: d }).workouts[0] || null, logs = () => gas.sheet('操作履歴').data.filter((r) => r.join('|').includes('やったメニューを記録')).length;
    const w1 = put(60, ''); ok(w1.ok && w1.workout.at, '初めて入れる日は base が空で保存できる・時刻（at）が返る');
    const n1 = logs(), w2 = put(60, ''); ok(w2.ok && w2.workout.at === w1.workout.at && logs() === n1, '同じ中身がもう一度届いても（送り直し）、うまくいったことにして、書き直さない・履歴も増やさない');
    const w3 = put(65, w1.workout.at); ok(w3.ok && w3.workout.items[0].w === 65 && w3.workout.at > w1.workout.at, '今の記録を元に直すと保存できる');
    const late = put(60, ''); ok(late.error === 'conflict' && now().items[0].w === 65, '途中で止まっていた前の「保存」がおくれて届いても、新しい中身を元に戻さない');
    ok(put(65, w1.workout.at, 'メモ').error === 'conflict' && now().note === '', 'メモだけちがっても、古い画面からは上書きしない');
    ok(put(70, now().at).ok && now().items[0].w === 70, '読み直した時刻なら保存できる（もう一度「保存」を押したとき）');
    ok(put(72.5).ok && now().items[0].w === 72.5, '時刻を送らない前の版の画面は、今までどおり上書きできる');
    ok(api({ op: 'saveWorkout', token: MR, date: d, items: [], note: '', base: w1.workout.at }).error === 'conflict' && now(), '古い画面からは消せない');
    gas.clock.offset += 2000; ok(api({ op: 'saveWorkout', token: MR, date: d, items: [], note: '', base: now().at }).removed && !now(), '今の記録を元にすれば消せる');
    ok(api({ op: 'saveWorkout', token: MR, date: d, items: [], note: '', base: w3.workout.at }).removed, '消したあとにもう一度届いても、消えていることにする（エラーにしない）');
    ok(put(60, w3.workout.at).error === 'conflict' && !now(), 'ほかの端末で消した日に、古い画面からは入れ直さない');
  }
  ok(gas.sheet('操作履歴').data.some((row) => row.join('|').includes('やったメニューを記録')) && gas.sheet('操作履歴').data.some((row) => row.join('|').includes('やったメニューを消した')), '操作履歴に残る');
  ok(!('workouts' in api({ op: 'state', token: MR })), 'state には入れない（部員のページを開いたときだけ読む）');

  // 2.28.1：幹部向け「この7日で自己ベストを更新した人」
  api({ op: 'saveWorkout', token: MR, date: L.addDays(today, -20), items: [{ n: 'ベンチプレス', w: 60, r: 5, s: 3 }] });
  api({ op: 'saveWorkout', token: MR, date: L.addDays(today, -10), items: [{ n: 'ベンチプレス', w: 70, r: 5, s: 3 }, { n: '懸垂', r: 8 }] });
  api({ op: 'saveWorkout', token: MR, date: today, items: [{ n: 'ﾍﾞﾝﾁﾌﾟﾚｽ', w: 60, r: 10, s: 1 }, { n: 'ベンチプレス', w: 80, r: 5, s: 1 }, { n: 'デッドリフト', w: 120, r: 3, s: 3 }, { n: '懸垂', r: 10 }] });
  let pr = api({ op: 'wkPRs', token: MGt });
  const prM = (pr.prs || []).filter((x) => x.m === id['森 健太']);
  ok(pr.ok && prM.some((x) => x.d === today && x.n === 'ベンチプレス' && x.w === 80 && x.pw === 75), '幹部は「この7日で自己ベストを更新した人」を見られる（ベンチ 75→80kg。同じ日に何行あってもいちばん重い行で比べる）（' + JSON.stringify(prM) + '）');
  ok(prM.some((x) => x.n === '懸垂' && x.w === null && x.r === 10 && x.pr === 8), '重さのない種目は回数で比べる（懸垂 8→10回）');
  ok(!prM.some((x) => x.n === 'デッドリフト'), '初めて入れた種目は「更新」に数えない');
  ok(!prM.some((x) => x.d === L.addDays(today, -10)), '7日より前の更新は出さない');
  ok(prM.filter((x) => x.d === today && (x.n === 'ベンチプレス' || x.n === 'ﾍﾞﾝﾁﾌﾟﾚｽ')).length === 1, '表記ゆれ（半角カナ）も同じ種目として1つにまとめる');
  ok(api({ op: 'wkPRs', token: AD }).ok, '管理者も見られる');
  ok(api({ op: 'wkPRs', token: IH }).error === 'forbidden' && api({ op: 'wkPRs', token: GU }).error === 'forbidden' && api({ op: 'wkPRs' }).error === 'auth', '選手・見るだけの人・ログインしていない人は見られない');
  ok(api({ op: 'wkPRs', token: MGt, days: 31 }).prs.some((x) => x.d === L.addDays(today, -10) && x.w === 70 && x.pw === 60), '日数を変えられる（31日：60→70kg も出る）');

  // 2.29.0：目安に届いた人（ベンチプレス・スクワット・デッドリフトは ExRx の基準＝いちばん新しい体重の 基本・目標・上級。
  // この期間にはじめて届いた段階のうち、いちばん上を1つ出す。ほかの種目は部で決めた体重×倍率）
  ok(api({ op: 'saveExercise', token: AD, exercise: { name: 'ベンチプレス', aliases: 'ベンチ', video: 'https://www.youtube.com/watch?v=bench-example', parts: ['胸', '腕'] } }).ok, '（種目「ベンチプレス」・別の書き方「ベンチ」を登録）');
  ok(api({ op: 'saveBody', token: AD, rows: [{ memberId: id['森 健太'], date: L.addDays(today, -30), weight: 70 }, { memberId: id['森 健太'], date: today, weight: 80 }] }).ok,
    '（森さんの体重：いちばん新しいのは 80kg → ベンチの 基本 72.5・目標 87.5・上級 122.5kg、デッドの 基本 122.5・目標 140kg）');
  const lv80 = JSON.stringify(L.exrxLevels('ベンチプレス', 80).concat(L.exrxLevels('デッドリフト', 80)));
  ok(lv80 === '[72.5,87.5,122.5,122.5,140,195]', 'ExRx の表から体重 80kg の目安（75kg と 82kg のあいだを直線で出して 2.5kg 単位）（' + lv80 + '）');
  const lvE = JSON.stringify([L.exrxLevels('ベンチプレス', 75), L.exrxLevels('スクワット', 40), L.exrxLevels('デッドリフト', 150), L.exrxLevels('懸垂', 80), L.exrxLevels('ベンチプレス', '')]);
  ok(lvE === '[[70,85,115],[65,80,107.5],[155,177.5,232.5],null,null]', '表の体重ちょうどはその値・52kg 以下は 52kg の行・145kg より重い人は「145+」の行・表にない種目や体重なしは null（' + lvE + '）');
  api({ op: 'saveWorkout', token: MR, date: L.addDays(today, -3), items: [{ n: 'ベンチ', w: 85, r: 2, s: 1 }] });
  let gl = api({ op: 'wkPRs', token: MGt });
  let glM = (gl.goals || []).filter((x) => x.m === id['森 健太']);
  const gB = glM.filter((x) => x.n === 'ベンチプレス'), gD = glM.find((x) => x.n === 'デッドリフト');
  ok(gB.length === 1 && gB[0].lv === 1 && gB[0].t === 87.5 && gB[0].d === L.addDays(today, -3) && gB[0].rm === 90 && gB[0].en === 'ベンチプレス',
    'はじめて届いた段階がこの7日なら「目安に届いた人」に出る。いちばん上の段階を1つだけ（ベンチ：基本は10日前に届いていた。目標 87.5 は3日前の「ベンチ」85kg×2回＝89.3 がはじめて。別の書き方も同じ種目。推定1RM はいちばん高い 90.0）（' + JSON.stringify(glM) + '）');
  ok(gD && gD.lv === 0 && gD.t === 122.5 && gD.d === today && gD.rm === 129, 'デッドリフトは今日の 120kg×3回＝129 で 基本 122.5kg（目標 140kg には届いていない）');
  ok(!glM.some((x) => x.n === 'スクワット' || x.n === '懸垂'), 'やっていない種目・目安のない種目は出ない');
  api({ op: 'saveBody', token: AD, rows: [{ memberId: id['森 健太'], date: today, weight: 65 }] });
  glM = (api({ op: 'wkPRs', token: MGt }).goals || []).filter((x) => x.m === id['森 健太']);
  ok(!glM.some((x) => x.n === 'ベンチプレス') && glM.some((x) => x.n === 'デッドリフト' && x.lv === 1 && x.t === 120),
    '届いているいちばん上の段階がこの7日より前なら出ない（体重 65kg → ベンチの目標 75kg は10日前の 70kg×5回＝78.8 で届いていた。上級 105kg は届いていない）。デッドリフトは 目標 120kg（' + JSON.stringify(glM) + '）');
  ok(api({ op: 'saveSettings', token: AD, liftRatios: [{ name: 'パワークリーン', ratio: 0.9 }] }).ok, '（ほかの種目：パワークリーン 体重×0.9）');
  api({ op: 'saveWorkout', token: MR, date: L.addDays(today, -1), items: [{ n: 'パワークリーン', w: 60, r: 3, s: 1 }] });
  const gP = (api({ op: 'wkPRs', token: MGt }).goals || []).find((x) => x.m === id['森 健太'] && x.n === 'パワークリーン');
  ok(gP && gP.t === 57.5 && !('lv' in gP) && gP.rm === 64.5, 'ほかの種目は部で決めた体重×倍率（65kg×0.9＝57.5kg）に届いた人。段階はない（' + JSON.stringify(gP) + '）');
  // 2.29.0 種目辞典：登録していなくても、ExRx の3種目の別の書き方（logic.js の EXRX_ALIASES＝辞典の別名）は同じ種目
  api({ op: 'saveWorkout', token: MR, date: L.addDays(today, -2), items: [{ n: 'SQ', w: 100, r: 1, s: 1 }] });
  const gS = (api({ op: 'wkPRs', token: MGt }).goals || []).find((x) => x.m === id['森 健太'] && x.n === 'スクワット');
  ok(gS && gS.en === 'SQ' && gS.lv === 1 && gS.t === 102.5, '「SQ」と書いてもスクワット（体重 65kg の目標 102.5kg に 100kg×1回＝102.5 で届いた）（' + JSON.stringify(gS) + '）');
  // 2.29.0：やったメニューに出てくる種目名（幹部の「種目の動画」で、辞典にない名前を出すため）
  const wn = api({ op: 'wkNames', token: MGt });
  const wb = (wn.names || []).find((x) => L.exFold(x.n) === L.exFold('ベンチプレス'));
  ok(wn.ok && wb && wb.c >= 2 && wb.m === 1 && (wn.names || []).some((x) => x.n === 'SQ') && (wn.names || []).some((x) => x.n === 'パワークリーン'),
    '幹部は、記録に出てくる種目名と回数・人数を見られる（半角カナ・全角の書き方のゆれは1つ）（' + JSON.stringify((wn.names || []).slice(0, 6)) + '）');
  ok(api({ op: 'wkNames', token: MR }).error === 'forbidden' && api({ op: 'wkNames', token: GU }).error === 'forbidden' && api({ op: 'wkNames' }).error === 'auth', '選手・見るだけの人・ログインしていない人は見られない');
  api({ op: 'saveWorkout', token: MR, date: L.addDays(today, -2), items: [], note: '' });
  api({ op: 'saveSettings', token: AD, liftRatios: [] });
  api({ op: 'saveWorkout', token: MR, date: L.addDays(today, -1), items: [], note: '' });
  api({ op: 'saveBody', token: AD, rows: [{ memberId: id['森 健太'], date: today, weight: 76 }] });
  ok(api({ op: 'saveWorkout', token: MR, date: L.addDays(today, -3), items: [], note: '' }).removed, '（確かめに使った分を消す）');
}

section('書く操作の印（rid）：時間切れで送り直しても二重にならない（2.28.1：対策③）／登録した直後に「未登録」と出ない');
{
  const lgA = api({ op: 'login', memberId: id['橋本 侑青'], pin: 'admin-pin-01' }).token;
  const nid = id['小川 陽向'];
  ok(api({ op: 'unregister', token: lgA, memberId: nid }).ok, '（準備）管理者が小川さんの登録を消す');
  let st = api({ op: 'state' });
  ok(st.people && st.people.some((p) => p.id === nid && !p.reg), 'ログインの画面に「まだ登録していない人」として出る（キャッシュに入る）');
  const rq = { op: 'register', memberId: nid, pin: 'resend-pin-1', deviceName: 'Android', device: 'rrrrrrrrrrrrrrrr', rid: 'abcd0001abcd0001' };
  const r1 = api(rq);
  ok(r1.ok && r1.token, '登録できる（印つき）');
  const r2 = api(rq);
  ok(r2.ok && r2.again && r2.token === r1.token, '同じ印で送り直すと「この名前はもう登録されています」にならず、1回目の結果が返る（杉さんの件）');
  ok(api(Object.assign({}, rq, { rid: 'abcd0002abcd0002' })).error === 'already', '印が違えば（わざと2回目）、今までどおり「登録済み」');
  st = api({ op: 'state' });
  ok(st.people.some((p) => p.id === nid && p.reg), '登録した直後のログインの画面で、もう「登録済み」になっている');
  gas.cache.put('rid:abcd0003abcd0003', 'busy');
  ok(api(Object.assign({}, rq, { rid: 'abcd0003abcd0003' })).error === 'busy', '1回目がまだ処理中なら「まだ処理しています」（画面は少し待って聞き直す）');
  // 書いたあと（flush のあと）にも印を変える：書く前の印のまま古い中身を覚えた分は使われない
  const g0 = gas.cache.get('k:pgen');
  api({ op: 'saveBodyGoal', token: r1.token, rid: 'abcd0004abcd0004' });
  api({ op: 'changePin', token: r1.token, oldPin: 'resend-pin-1', newPin: 'resend-pin-2', rid: 'abcd0005abcd0005' });
  const g1 = gas.cache.get('k:pgen');
  ok(g0 !== g1, '部員設定（暗証番号）を書くと、印（世代）が変わる');
  const onceKeys = (src) => { const m = src.match(/const ONCE_OPS = \{([\s\S]*?)\};/); return m ? m[1].replace(/\/\/.*$/mg, '').split(',').map((x) => x.split(':')[0].trim()).filter(Boolean).sort().join(',') : ''; };
  const fsx = require('fs'), pathx = require('path');
  const kc = onceKeys(fsx.readFileSync(pathx.join(__dirname, '../src/app/00-core.js'), 'utf8')), ks = onceKeys(fsx.readFileSync(pathx.join(__dirname, '../gas/Code.gs'), 'utf8'));
  ok(kc && kc === ks && kc.split(',').length >= 40, '印を付ける操作の一覧が、画面とサーバーで同じ（' + kc.split(',').length + '個）');
  const allOps = fsx.readFileSync(pathx.join(__dirname, '../gas/Code.gs'), 'utf8').match(/case '([A-Za-z]+)': return op/g).map((x) => x.slice(6, x.indexOf("'", 6)));
  const READS = 'perfStats,ping,state,viewLogin,logout,clips,clipThumbs,clipVideo,icons,logs,memberHistory,menuArchive,trash,sessions,feedbackList,feedbackMine,workouts,wkPRs,wkNames,pushInbox,pushMove,pushRegister,pushUnregister,pushTest,clientError,clipStart,clipDraft,clipDraftDrop,clipUpload,saveRecords,saveRecordsWeek,saveWorkout,aiChats,aiUsage,aiAsk,aiProgress,aiStop,aiFileStart,aiFileChunk'.split(','); /* aiFile〜（2.32.0-t9）：送る位置（off）で二重を防ぐ。画面が自分で送り直す */ // aiAsk は自動で送り直さない（AIの回数を二重に使わない）
  const miss = allOps.filter((o) => kc.split(',').indexOf(o) < 0 && READS.indexOf(o) < 0);
  ok(!miss.length, '書く操作で印のないものがない（読むだけ・別の仕組みで二重を防ぐもの以外）' + (miss.length ? '：' + miss.join('、') : ''));
}

section('応援の通知はすぐ届く（2.28.1。前は1時間ごとにまとめて・夜は送らなかった）');
{
  const lg = (name, pin) => api({ op: 'login', memberId: id[name], pin: pin }).token;
  const MRt = lg('森 健太', 'mori-pin-1'), IHt = lg('石川 大地', 'ishi-pin-1');
  const EP = 'https://web.push.apple.com/cheer-now-mori';
  ok(api({ op: 'pushRegister', token: MRt, sub: { endpoint: EP }, kinds: ['cheer'] }).ok, '（準備）森さんが「応援が届いたとき」をオン');
  const MO = id['森 健太'];
  gas.push.sent.length = 0;
  delete gas.cache._all['cheerpush:' + MO];
  let r = api({ op: 'stamp', token: IHt, target: MO, event: 'g:2026-11-16', kind: 'fire', device: 'c1c1c1c1c1c1c1c1' });
  const sent1 = gas.push.sent.filter((x) => x.url === EP).length;
  const msg = (api({ op: 'pushInbox', endpoint: EP }).messages || [])[0] || {};
  ok(r.ok && r.on && sent1 === 1 && /応援が届きました/.test(msg.title) && /🔥/.test(msg.title) && /石川 大地 さんから/.test(msg.body), 'スタンプを押すと、その場で本人に「応援が届きました 🔥」（石川 大地 さんから）が届く（' + JSON.stringify(msg).slice(0, 120) + '）');
  r = api({ op: 'stamp', token: IHt, target: MO, event: 'g:2026-11-16', kind: 'clap', device: 'c1c1c1c1c1c1c1c1' });
  ok(r.ok && gas.push.sent.filter((x) => x.url === EP).length === 1, '続けて押しても、同じ人への通知は1分に1回まで');
  delete gas.cache._all['cheerpush:' + MO];
  r = api({ op: 'stamp', token: IHt, target: MO, event: 'g:2026-11-16', kind: 'party', device: 'c1c1c1c1c1c1c1c1' });
  ok(gas.push.sent.filter((x) => x.url === EP).length === 2, '1分たてば、また届く');
  delete gas.cache._all['cheerpush:' + MO];
  r = api({ op: 'stamp', token: IHt, target: MO, event: 'g:2026-11-16', kind: 'party', device: 'c1c1c1c1c1c1c1c1' });
  ok(r.ok && r.on === false && gas.push.sent.filter((x) => x.url === EP).length === 2, 'スタンプを取り消したときは届かない');
  delete gas.cache._all['cheerpush:' + MO];
  r = api({ op: 'stamp', token: MRt, target: MO, event: 'g:2026-11-16', kind: 'star', device: 'd2d2d2d2d2d2d2d2' });
  ok(r.ok && gas.push.sent.filter((x) => x.url === EP).length === 2, '自分で自分に押したときは届かない');
  gas.push.sent.length = 0;
  gas.run('pushHourly');
  ok(!gas.push.sent.some((x) => x.url === EP), '1時間ごとの処理では、もう応援をまとめて送らない（二重に届かない）');
}

section('マックス測定（2.30.0）：本人と幹部が入れる。数値はみんなが見られる。メモは本人と幹部だけ');
{
  const lg = (name, pin) => { const x = api({ op: 'login', memberId: id[name], pin: pin }); return x && x.token; };
  const MR = lg('森 健太', 'mori-pin-1'), IH = lg('石川 大地', 'ishi-pin-1'), MGt = lg('マネ 花子', 'manager-pin-1'), AD = lg('橋本 侑青', 'admin-pin-01');
  const MO = id['森 健太'], IS = id['石川 大地'], today = api({ op: 'ping' }).today;
  ok(gas.sheet('マックス測定') && gas.sheet('マックス測定').data[0].join() === 'ID,部員ID,測定日,ベンチプレス(kg),スクワット(kg),デッドリフト(kg),メモ,記録者ID,記録日時,修正者ID,修正日時,削除者ID,削除日時', 'シート「マックス測定」ができる（列の見出し）');
  let r = api({ op: 'saveMax', token: MR, rows: [{ memberId: MO, date: L.addDays(today, -7), bp: '', sq: '１４０', dl: 180, note: 'ベルトあり' }] });
  ok(r.ok && r.added === 1 && r.maxes.some((x) => x[1] === MO && x[3] === null && x[4] === 140 && x[5] === 180 && x[6] === 'ベルトあり'), '本人は自分のマックスを入れられる（全角の数字も読む・空の種目は「なし」）・本人にはメモが見える');
  r = api({ op: 'saveMax', token: MR, rows: [{ memberId: MO, date: L.addDays(today, -7), bp: 90, sq: 145, dl: 180, note: 'ベルトあり' }] });
  ok(r.ok && r.added === 0 && r.updated === 1 && gas.sheet('マックス測定').data.length === 2, '同じ人・同じ測定日は上書き（1行のまま）');
  ok(api({ op: 'saveMax', token: MR, rows: [{ memberId: IS, date: today, sq: 100 }] }).error === 'forbidden', '選手はほかの人のマックスを入れられない');
  ok(api({ op: 'saveMax', token: MR, rows: [{ memberId: MO, date: L.addDays(today, 1), sq: 100 }] }).error === 'future_date', '未来の日は入れられない');
  ok(api({ op: 'saveMax', token: MR, rows: [{ memberId: MO, date: today, bp: '', sq: '', dl: '' }] }).error === 'empty', '3種目とも空はエラー');
  ok(api({ op: 'saveMax', token: MR, rows: [{ memberId: MO, date: today, sq: 600 }] }).error === 'bad_number', '500kg より重い・数でないものはエラー');
  r = api({ op: 'saveMax', token: MGt, rows: [{ memberId: IS, date: today, bp: 80, sq: 120, dl: 160, note: '腰に違和感' }, { memberId: MO, date: today, sq: 150 }] });
  ok(r.ok && r.added === 2, '幹部（マネージャー）は全員分をまとめて入れられる');
  const seen = api({ op: 'state', token: IH }).maxes;
  ok(seen.length === 3 && seen.some((x) => x[1] === MO && x[4] === 150) && seen.find((x) => x[1] === MO && x[2] === L.addDays(today, -7))[6] === '' && seen.find((x) => x[1] === IS)[6] === '腰に違和感',
    'ほかの選手にも数値は見える。メモは本人と幹部だけ（石川さんには森さんのメモは見えない・自分のメモは見える）');
  ok(api({ op: 'state', token: MGt }).maxes.find((x) => x[1] === MO && x[2] === L.addDays(today, -7))[6] === 'ベルトあり', '幹部には全員のメモが見える');
  const mid = seen.find((x) => x[1] === IS)[0];
  ok(api({ op: 'deleteMax', token: MR, id: mid }).error === 'forbidden', '選手はほかの人の記録を消せない');
  r = api({ op: 'deleteMax', token: IH, id: mid });
  ok(r.ok && !r.maxes.some((x) => x[0] === mid), '本人は自分の記録を消せる');
  ok(api({ op: 'saveMax', rows: [{ memberId: MO, date: today, sq: 100 }] }).error === 'auth', 'ログインしていないと入れられない');
  ok(api({ op: 'saveMax', token: AD, rows: [{ memberId: 'nope', date: today, sq: 100 }] }).error === 'forbidden' || api({ op: 'saveMax', token: AD, rows: [{ memberId: 'nope', date: today, sq: 100 }] }).error === 'not_found', '名簿にいない人は入れられない');
}

section('日付の切り替えは朝4時（2.31.0）');
{
  gas.oneClipPerDay(true);
  const off0 = gas.clock.offset, T0 = gas.run('today_');
  const setNow = (d, hm) => { gas.clock.offset = new Date(d + 'T' + hm + ':00+09:00').getTime() - Date.now(); gas.forget(); };
  const cd = (d) => gas.run('withReq', (f) => f.clipCode_(d));
  const tk = api({ op: 'login', memberId: id['石川 大地'], pin: 'ishi-pin-1' }).token;
  const d = L.addDays(T0, 3), d1 = L.addDays(d, 1);
  setNow(d1, '01:30');
  ok(gas.run('today_') === d, '夜中1時半の「今日」は前の日（' + gas.run('today_') + '）');
  ok(api({ op: 'ping' }).today === d, 'ping の today も前の日');
  const a1 = jst(1);
  ok(a1.slice(0, 10) === d1 && a1.slice(11, 13) === '01', '撮った時刻は ' + a1);
  ok(api({ op: 'clipUpload', token: tk, mime: 'video/mp4', data: vid, thumb, recordedAt: a1, code: cd(d1) }).error === 'bad_code', '夜中は、前の日の「今日の数字」');
  r = api({ op: 'clipUpload', token: tk, mime: 'video/mp4', data: vid, thumb, recordedAt: a1, code: cd(d) });
  ok(r.ok && r.clip.d === d && r.recorded && r.records.some((x) => x[0] === id['石川 大地'] && x[1] === d && x[2] === 1), '夜中1時半に撮った動画は前の日の分（' + (r.clip && r.clip.d) + '）で「実施した」');
  const nightId = r.clip && r.clip.id;
  r = api({ op: 'clipStart', token: tk, mime: 'video/mp4', thumb, recordedAt: jst(0.5), code: cd(d) });
  ok(r.error === 'too_many' && r.message.indexOf((+d.slice(5, 7)) + '/' + (+d.slice(8, 10)) + 'の動画') === 0, '夜中にもう1本は出せない：' + r.message);
  ok(api({ op: 'clipUpload', token: tk, mime: 'video/mp4', data: vid, thumb, recordedAt: a1, code: cd(d) }).again, '同じ動画の送り直しは通る');
  // 取り消された日は撮り直せる（確認待ち）
  ok(api({ op: 'clipCancel', token: MG, id: nightId, reason: 'テスト' }).ok, '幹部が取り消す');
  r = api({ op: 'clipStart', token: tk, mime: 'video/mp4', thumb, recordedAt: jst(0.2), code: cd(d) });
  ok(r.ok && r.pending && r.clip.st === 'pending', '取り消された日は撮り直せる（確認待ち）');
  ok(api({ op: 'clipStart', token: tk, mime: 'video/mp4', thumb, recordedAt: jst(0.1), code: cd(d) }).error === 'too_many', '撮り直しの確認待ちがあれば、それ以上は出せない');
  // 朝4時を過ぎたら次の日
  setNow(d1, '04:05');
  ok(gas.run('today_') === d1, '朝4時5分の「今日」はその日');
  r = api({ op: 'clipUpload', token: tk, mime: 'video/mp4', data: vid, thumb, recordedAt: jst(1), code: cd(d1) });
  ok(r.ok && r.clip.d === d1 && r.clip.st === 'ok', '4時を過ぎて撮った動画はその日の分（前の日に出していても出せる）');

  ok(!/function (fixNightClips|fixLeftDate1205|importMaxFromForm)\b/.test(require('fs').readFileSync(require('path').join(__dirname, '..', 'gas', 'Code.gs'), 'utf8')), '使い終わった特例の関数はもう無い（2.31.1：A-007）');
  gas.clock.offset = off0; gas.forget();
}

section('動画の特例（2.32.0）：選手でない人でも、管理者が付けると動画を出せて回数に入る。週の目標・免除には入らない');
{
  const MGID = id['マネ 花子'], d0 = gas.run('today_'), cd = (d) => gas.run('withReq', (f) => f.clipCode_(d));
  const mOf = (tk, who) => api({ op: 'state', token: tk }).members.find((m) => m.id === who);
  let x = mOf(A, MGID);
  ok(x && !x.player && !x.extra, '最初は、マネージャーは選手ではない（特例なし）');
  ok(api({ op: 'saveMember', token: MG, member: { id: MGID, clipOk: true } }).error === 'forbidden', '特例を付けられるのは管理者だけ');
  r = api({ op: 'saveMember', token: A, member: { id: MGID, clipOk: true } });
  ok(r.ok && r.member.player === true && r.member.extra === 1, '管理者が付けると、選手と同じに数える（extra の印つき）');
  ok(gas.sheet('部員設定').data[0].indexOf('動画の特例') >= 0 && gas.sheet('部員設定').data.some((row) => row[0] === MGID && row[gas.sheet('部員設定').data[0].indexOf('動画の特例')] === '1'), '部員設定の「動画の特例」の列に 1');
  x = mOf(ISHI, MGID);
  ok(x && x.player === true && x.extra === 1, 'ほかの部員の画面にも、数える人として届く');
  ok(gas.sheet('操作履歴').data.slice(-3).some((row) => row.join('|').indexOf('動画の特例') >= 0), '操作履歴に「動画の特例」と残る');
  const at = jst(1);
  r = api({ op: 'clipUpload', token: MG, mime: 'video/mp4', data: vid, thumb, recordedAt: at, code: cd(L.dayOfAt(at)) });
  ok(r.ok && r.clip.st === 'ok' && r.recorded && r.records.some((y) => y[0] === MGID && y[1] === L.dayOfAt(at) && y[2] === 1), '特例の人は動画を出せて、その日が「実施した」になる');
  const st2 = api({ op: 'state', token: A });
  ok(st2.life && st2.life[MGID] && st2.life[MGID][0] >= 1, '通算の回数にも入る');
  { // 画面と同じ数え方：週の目標はなし（0回）、週ごとの達成にも入れない
    const idx = L.buildIndex(st2), mm = st2.members.find((y) => y.id === MGID), ws = L.weekStart(d0);
    const nd = L.weekNeed(idx, mm, ws, 3);
    ok(nd.need === 0 && nd.extra === true, '週の目標（マスト）は無い');
    ok(L.goalWeeks(idx, mm, L.addDays(ws, -28), d0, d0, 3).length === 0, '週の達成（達成率・まだの人）にも入らない');
    ok(!L.slipList(st2, idx, d0, 3, L.addDays(d0, -60)).some((y) => y.id === MGID), '「落ちてきている人」に出ない');
    ok(L.personal(idx, mm, d0, 3).total >= 1, '称号・自己ベストの回数には入る');
  }
  ok(api({ op: 'exemptRequest', token: MG, from: d0, to: d0, reason: 'けが', note: '' }).error === 'not_player', '免除は申し込めない（週の目標がないので）');
  r = api({ op: 'saveMember', token: A, member: { id: id['森 健太'], clipOk: true } });
  ok(r.ok && !r.member.extra, '選手には特例は付かない（もともと出せる）');
  r = api({ op: 'saveMember', token: A, member: { id: MGID, clipOk: false } });
  ok(r.ok && r.member.player === false && !r.member.extra, '外すと、選手ではない元の形に戻る');
  ok(api({ op: 'clipStart', token: MG, mime: 'video/mp4', thumb, recordedAt: jst(0.5), code: cd(L.dayOfAt(jst(0.5))) }).error === 'not_player', '外したあとは動画を出せない');
  ok(api({ op: 'state', token: A }).records.some((y) => y[0] === MGID && y[2] === 1), '外しても、前に出した「実施した」は消えない');
}

section('AIに聞く（2.32.0）：Gemini の無料枠。キーは画面に返さない。名前は送らない。上限・混雑のモデルは飛ばす');
{
  const KEY = 'AIzaTESTKEY0000000000000000abcd';
  const MODELS = ['gemini-helium', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.6-flash', 'gemini-4-hydrogen', 'gemini-3.8-flash']; // ふだんの順（2.32.0-t17）
  const clearBusy = () => MODELS.forEach((k) => { gas.cache.remove('ai-skip:' + k); gas.cache.remove('ai-last:' + k); });
  const lastOf = (k) => JSON.parse(gas.cache.get('ai-last:' + k) || '{}'), skipOf = (k) => JSON.parse(gas.cache.get('ai-skip:' + k) || 'null');
  const lastSent = () => gas.ai.sent[gas.ai.sent.length - 1];
  const defaultAi = gas.ai.respond;
  ok(api({ op: 'aiAsk', token: ISHI, q: 'こんにちは' }).error === 'ai_off', 'はじめはオフ（キーもない）');
  ok(!api({ op: 'state', token: ISHI }).ai, 'オフのときは state に ai が無い（画面にボタンを出さない）');
  ok(api({ op: 'aiSettings', token: MG, save: true, on: true, key: KEY }).error === 'forbidden', '設定できるのは管理者だけ');
  ok(api({ op: 'aiSettings', token: A, save: true, on: true, key: 'abc' }).error === 'bad_key', '形のおかしいキーは断る');
  ok(api({ op: 'aiSettings', token: A, save: true, on: true, key: KEY, perDay: '0.5' }).error === 'bad_number', '回数は1〜1000の整数（空なら無制限）');
  r = api({ op: 'aiSettings', token: A, save: true, on: true, key: KEY, perDay: '2', staffPerDay: '' });
  ok(r.ok && r.ai.on && r.ai.keySet && r.ai.keyTail === 'abcd' && r.ai.perDay === 2 && r.ai.staffPerDay === 0 && JSON.stringify(r).indexOf(KEY) < 0, '保存すると、キーは末尾4文字だけ返す（キーそのものは返さない）');
  ok(gas.props.getProperty('AI_KEY') === KEY && !gas.sheet('設定').data.some((row) => row.join('|').indexOf(KEY) >= 0), 'キーはスクリプトのプロパティにだけ（シートには書かない）');
  ok(gas.sheet('操作履歴').data.slice(-2).some((row) => row.join('|').indexOf('AIの設定') >= 0 && row.join('|').indexOf('…abcd') >= 0) && !gas.sheet('操作履歴').data.some((row) => row.join('|').indexOf(KEY) >= 0), '操作履歴には末尾4文字だけ残る');
  let st3 = api({ op: 'state', token: ISHI });
  ok(st3.ai && st3.ai.on && st3.ai.lim === 2, '部員の state に ai（1日2回）');
  ok(api({ op: 'state', token: MG }).ai.lim === 0, '幹部は無制限（0）');
  ok(!api({ op: 'state', token: G }).ai, '見るだけの人には出さない');
  ok(api({ op: 'aiAsk', token: G, q: 'こんにちは' }).error === 'forbidden', '見るだけの人は聞けない');
  const lastText = () => { const c = lastSent().body.contents; return c[c.length - 1].parts[0].text; };
  const names = api({ op: 'state', token: A }).members.map((m) => m.name);
  // 1回目（2.32.0-t4：何について聞くかは選ばない。毎回、その人が見られるものを全部送る：ユーザーの決定 12/21「送る量はB」）
  r = api({ op: 'aiAsk', token: ISHI, q: 'ベンチを伸ばすには？' });
  ok(r.ok && /テストのAIの答え/.test(r.item.a) && r.item.model === 'gemini-helium' && !r.item.note && r.used === 1 && r.lim === 2 && /^t[0-9a-f]{10}$/.test(r.item.th), '聞くと答えと使ったモデルが返る（まず Gemini Helium）');
  const sys = lastSent().body.systemInstruction.parts[0].text;
  ok(lastSent().key === KEY && /アシスタント/.test(sys) && /何でも答えます/.test(sys) && /ふつうの知識で答えます/.test(sys) && /作ってはいけません/.test(sys) && !/データにないことを聞かれたら「アプリのデータにはありません」と答えます/.test(sys),
    'キーはヘッダーで送る。何でも答え、データにないことはふつうの知識で答える（記録の数字・名前は作らない）ように指示している');
  ok(/■ 聞いている人：立場：一般部員・選手/.test(lastText()) && /■ 自分の記録/.test(lastText()) && /通算の実施/.test(lastText()) && /■ 部のメニュー/.test(lastText()) && !/■ 部全体の記録/.test(lastText()) && r.item.kind === 'me+menu',
    '部員：自分の記録と部のメニューを毎回送る（部全体の記録は送らない）。見たものを残す');
  ok(names.every((n) => JSON.stringify(lastSent().body).indexOf(n) < 0), 'だれの名前も送らない');
  const gc = lastSent().body.generationConfig;
  ok(gc.maxOutputTokens === 16384 && gc.responseMimeType === 'application/json' && gc.responseSchema.required.join() === 'answer' && !('temperature' in gc) && gc.thinkingConfig.thinkingLevel === 'medium',
    '温度は決めない（Gemini 3 のすすめどおり）。考える深さは「中」（2.32.0-t9：ユーザーの決定 12/21）。答えの長さの上限は考える分も入れて16384。答え・続きの候補・題を JSON で1回で（2.32.0-t8）');
  const th1 = r.item.th;
  // 待っている間の段階（2.32.0-t5）：rid ごとにサーバーが書き、聞いた本人だけ読める。答えができたら done に答えも入る
  r = api({ op: 'aiAsk', token: ISHI, q: 'もう少しくわしく', thread: th1, rid: 'rid-test-0001' });
  let pg = api({ op: 'aiProgress', token: ISHI, rid: 'rid-test-0001' });
  ok(pg.ok && pg.p && !('who' in pg.p) && pg.p.done && pg.p.done.item.id === r.item.id && pg.p.done.used === r.used,
    '待っている間の段階：できた答えも入る（画面に返事が届かなくても受け取れる）');
  // 2.32.0-t6：段階をくわしく（受け取った → 自分の記録 → メニュー → 名前をかえた → 送った字数 → モデル → 答えの字数 → 保存）。どれも始めてからのミリ秒つき
  const sk = pg.p.steps, byK = (k) => sk.find((x) => x.k === k);
  ok(sk.map((x) => x.k).join(',') === 'recv,me,menu,mask,send,ask,answer,save' && sk.every((x, i) => typeof x.t === 'number' && x.t >= 0 && (!i || x.t >= sk[i - 1].t)),
    '段階の順：受け取った・自分の記録・メニュー・名前をかえた・送った・モデル・答え・保存（時刻つき・順に並ぶ）');
  ok(byK('recv').prev === 1 && byK('me').weeks === 12 && typeof byK('me').max === 'number' && typeof byK('me').titles === 'number' && typeof byK('menu').n === 'number' &&
    byK('mask').n > 0 && byK('send').n > 1000 && byK('send').keys.join('+') === 'me+menu' && byK('ask').m === 'gemini-helium' && byK('ask').ok === 1 && typeof byK('ask').d === 'number' &&
    byK('answer').m === 'gemini-helium' && byK('answer').n > 0,
    '段階の中身：前のやりとりの数・自分の記録（12週分など）・メニューの件数・名前をかえた人数・送った字数・モデルとかかった時間・答えの字数');
  ok(!JSON.stringify(sk).match(/石|森|田中/) && typeof pg.now === 'number' && pg.now >= pg.p.at, '段階に名前や質問の中身は入れない。サーバーの時刻（now）も返す（画面の時計と合わせる）');
  ok(r.prog && r.prog.steps.map((x) => x.k).join(',') === sk.map((x) => x.k).join(',') && r.prog.at === pg.p.at && r.prog.now >= r.prog.at, '答えの返事にも、ここまでの段階と時刻が入る');
  ok(api({ op: 'aiProgress', token: MG, rid: 'rid-test-0001' }).p === null && api({ op: 'aiProgress', token: ISHI, rid: 'x' }).p === null && api({ op: 'aiProgress', token: ISHI, rid: 'rid-none-0001' }).p === null,
    '段階は聞いた本人だけ読める（ほかの人・おかしい印・ない印は空）');
  ok(api({ op: 'aiProgress', rid: 'rid-test-0001' }).error === 'auth', 'ログインしていないと読めない');
  ok(r.ok && r.item.th === th1 && lastSent().body.contents.length === 3 && lastSent().body.contents[0].parts[0].text === 'ベンチを伸ばすには？' && /■ 自分の記録/.test(lastText()), '同じ会話の続きは、前のやりとりも一緒に送る（記録も毎回）');
  ok(api({ op: 'aiAsk', token: ISHI, q: 'もう1回', rid: 'rid-test-0002' }).error === 'ai_limit' && api({ op: 'aiProgress', token: ISHI, rid: 'rid-test-0002' }).p === null, '回数の上限で断るときは段階を書かない（返事ですぐ伝わる）');
  ok(api({ op: 'aiAsk', token: ISHI, q: 'もう1回' }).error === 'ai_limit', '1日の回数（2回）を超えると断る');
  ok(gas.sheet('AIとの会話').data.filter((row) => row.indexOf(id['石川 大地']) >= 0).length === 2, 'やりとりは「AIとの会話」のシートに残る');
  api({ op: 'aiSettings', token: A, save: true, on: true, perDay: '', staffPerDay: '' });
  ok(api({ op: 'aiSettings', token: A }).ai.keySet, 'キーを入れずに保存しても、前のキーはそのまま');
  // 種目の説明（種目の画面から：ref と ctx。質問に出てきた種目：exs）と、使い方ガイドの要点（guide）
  r = api({ op: 'aiAsk', token: ISHI, q: 'スクワットとどっちが大事？', ref: 'ベンチプレス', ctx: 'やり方：胸に下ろして押し上げる', exs: [{ n: 'スクワット', t: 'やり方：しゃがんで立つ' }, { n: 'ベンチプレス', t: '重ねて送らない' }, { n: 'x', t: '' }],
    guide: '【ホームの見かた】部全体の数字が出ます' });
  ok(r.ok && /■ 種目の説明：ベンチプレス（この種目の画面から聞いています）\nやり方：胸に下ろして押し上げる/.test(lastText()) && /■ 種目の説明：スクワット\nやり方：しゃがんで立つ/.test(lastText()) && lastText().indexOf('重ねて送らない') < 0 &&
    /■ アプリの使い方（使い方ガイドの要点）\n【ホームの見かた】/.test(lastText()) && r.item.kind === 'me+menu+ex+guide' && r.item.ref === 'ベンチプレス・スクワット', '種目の説明（画面から＋質問に出た種目。同じ種目は1回）と使い方ガイドも送り、見たものに残す');
  r = api({ op: 'aiAsk', token: ISHI, q: '部全体は？', kind: 'team' });
  ok(r.ok && !/■ 部全体の記録/.test(lastText()), '前の画面（2.32.0-t3）の kind は気にしない（部員には部全体の記録を送らない）');
  // 名前は全員分かえる（部員の質問でも）。答えの「部員A」は名前にもどす
  r = api({ op: 'aiAsk', token: ISHI, q: '石川 大地と森くんはどう？' });
  ok(r.ok && names.every((n) => JSON.stringify(lastSent().body).indexOf(n) < 0) && lastText().indexOf('森くん') < 0 && /部員[A-Z]+くん/.test(lastText()), '部員の質問の中の名前もかえる（「森くん」も）');
  ok(names.some((n) => r.item.a.indexOf(n) >= 0) && r.item.a.indexOf('部員') < 0 && r.item.q === '石川 大地と森くんはどう？', '答えの「部員A」は本当の名前にもどして返す（質問はそのまま残す）');
  // 名前のかえ方（2.32.0-t4）：ほかの言葉の一部はかえない・1文字の名は「くん」などがつくときだけ・同じ姓が2人なら（名前）
  // 2.32.0-t7：前のやりとりは字数（質問＋答え）で5万字まで。新しいほうから入れ、こえた古い分は送らない。1回分が長すぎても直前の1回は入れる
  const ex = (k, n) => ({ q: 'q' + k, a: 'あ'.repeat(n) });
  const hA = gas.run('aiHistory_', [ex(1, 100), ex(2, 100), ex(3, 100)]);
  const hB = gas.run('aiHistory_', [ex(1, 20000), ex(2, 20000), ex(3, 20000)]);
  const hC = gas.run('aiHistory_', [ex(1, 100), ex(2, 70000)]);
  ok(hA.length === 3 && hB.map((x) => x.q).join() === 'q2,q3' && hC.map((x) => x.q).join() === 'q2' && gas.run('aiHistory_', []).length === 0,
    '前のやりとり：短ければ全部・5万字をこえたら古い分から送らない・直前の1回は必ず入れる');
  const mk = gas.run('aiMasker_', [{ id: 'p1', name: '東 太郎' }, { id: 'p2', name: '石川 大地' }, { id: 'p3', name: '前田 剛' }, { id: 'p4', name: '田中 一郎' }, { id: 'p5', name: '田中 健太' }, { id: 'p6', name: '森 力' }]);
  ok(mk.mask('東京遠征で東さんと話した') === '東京遠征で部員Aさんと話した', '「東京」の東はかえない（東さんはかえる）');
  ok(mk.mask('大地震のときの大地くん、大地は') === '大地震のときの部員Bくん、部員Bは', '「大地震」の大地はかえない');
  ok(mk.mask('剛性と剛くんと剛は') === '剛性と部員Cくんと剛は', '1文字の名は「くん」などがつくときだけかえる');
  ok(mk.mask('力をつけたい。力くんは？') === '力をつけたい。部員Fくんは？' && mk.mask('森林と森は') === '森林と部員Fは', '「力をつける」「森林」はかえない');
  ok(mk.mask('田中はどう？健太くんは？') === '（名前）はどう？部員Eくんは？', '同じ姓が2人いるときは（名前）にする（名だけならその人）');
  ok(mk.mask('石川大地と前田 剛') === '部員Bと部員C' && mk.unmask('部員Bは強い。（名前）は？部員Z') === '石川 大地は強い。（名前）は？部員Z', '姓名（空白なしも）はかえる。もどすのは表にある人だけ');
  // 幹部：部全体の記録も毎回（名前は部員A…）
  r = api({ op: 'aiAsk', token: MG, q: '石川 大地と森はどう？' });
  const body = JSON.stringify(lastSent().body);
  ok(r.ok && names.every((n) => body.indexOf(n) < 0) && /■ 部全体の記録/.test(lastText()) && /部員A｜/.test(lastText()) && /■ 聞いている人：立場：マネージャー・選手ではない/.test(lastText()) && !/■ 自分の記録/.test(lastText()) && r.item.kind === 'menu+team',
    '幹部：部全体の記録も送る（名前は部員A などにかえる。選手でないマネージャーに自分の記録はない）');
  ok(body.indexOf('石川') < 0 && body.indexOf('森') < 0, '質問の中の姓だけ（ほかと重ならないもの）もかえる');
  ok(names.some((n) => r.item.a.indexOf(n) >= 0) && r.item.a.indexOf('部員A') < 0, '答えの名前はもどす');
  // 上限（429）：Google の返事の上限の種類を見て、休ませる長さを決める
  const q429 = (id, extra) => ({ code: 429, json: { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded', details: [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaMetric: 'generativelanguage.googleapis.com/generate_content_free_tier_requests', quotaId: id, quotaValue: '20' }] }].concat(extra || []) } } });
  const ttl = {};
  const put0 = gas.cache.put;
  gas.cache.put = (k, v, t) => { ttl[k] = t; return put0(k, v, t); };
  clearBusy();
  gas.ai.respond = (model, b) => (model === 'gemini-helium' ? q429('GenerateRequestsPerDayPerProjectPerModel-FreeTier') : defaultAi(model, b));
  r = api({ op: 'aiAsk', token: ISHI, q: '混んでる？' });
  ok(r.ok && r.item.model === 'gemini-3.5-flash-lite' && r.item.note === 'Gemini Helium が今日の上限（部全体）だったので、Gemini 3.5 Flash-Lite で答えました' && !skipOf('gemini-helium') && lastOf('gemini-helium').why === 'day',
    '1日の上限のときは、すぐ Flash-Lite へ。切りかえた理由を書く（飛ばす印は付けない。前回の結果には残す）');
  const n0 = gas.ai.sent.length;
  r = api({ op: 'aiAsk', token: ISHI, q: 'もう一度' });
  ok(r.ok && gas.ai.sent.slice(n0).map((x) => x.model).join() === 'gemini-helium,gemini-3.5-flash-lite' && /今日の上限/.test(r.item.note), '上限のモデルは、次の質問でもまた上から試す（休ませない：2.32.0-t14）');
  clearBusy();
  gas.ai.respond = (model, b) => (model === 'gemini-helium' ? q429('GenerateRequestsPerMinutePerProjectPerModel-FreeTier', [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '7s' }]) : defaultAi(model, b));
  r = api({ op: 'aiAsk', token: ISHI, q: '1分' });
  ok(r.ok && /1分あたりの上限だったので/.test(r.item.note) && !skipOf('gemini-helium') && lastOf('gemini-helium').why === 'min', '1分あたりの上限も、休ませずに次のモデルへ');
  clearBusy();
  gas.ai.respond = (model, b) => (model === 'gemini-helium' ? { code: 429, json: { error: { message: 'Quota exceeded for metric: x, limit: 0, model: gemini-helium' } } } : defaultAi(model, b));
  r = api({ op: 'aiAsk', token: ISHI, q: '無料枠なし' });
  const last0 = JSON.parse(gas.cache.get('ai-last:gemini-helium') || 'null');
  ok(r.ok && /このキーでは使えなかった/.test(r.item.note) && !skipOf('gemini-helium') && last0 && last0.why === 'zero' && /limit: 0/.test(last0.msg) && /^\d+\/\d+ \d\d:\d\d$/.test(last0.at) && typeof last0.sec === 'number' && ttl['ai-last:gemini-helium'] === 21600,
    '無料枠がない（limit: 0）ときも休ませない。前回の結果（いつ・理由・秒数・Google の言葉）を6時間残す');
  clearBusy();
  gas.ai.respond = (model, b) => (model === 'gemini-helium' ? { code: 429, json: {} } : model === 'gemini-3.5-flash-lite' ? { code: 404, json: { error: { message: 'models/x is not found' } } } : defaultAi(model, b));
  r = api({ op: 'aiAsk', token: ISHI, q: 'わからない上限' });
  ok(r.ok && r.item.model === 'gemini-3.1-flash-lite' && r.item.note === 'Gemini Helium（上限）・Gemini 3.5 Flash-Lite（使えないモデル） が使えなかったので、Gemini 3.1 Flash-Lite で答えました' &&
    lastOf('gemini-helium').why === 'lim' && lastOf('gemini-3.5-flash-lite').why === '404' && !skipOf('gemini-3.5-flash-lite'), '種類のわからない上限・ないモデルも、休ませずに次へ（理由は残す）');
  clearBusy();
  gas.cache.put('ai-busy:gemini-helium', 'day', 600);
  gas.ai.respond = defaultAi;
  r = api({ op: 'aiAsk', token: ISHI, q: '前の版の印' });
  ok(r.ok && r.item.model === 'gemini-helium' && !r.item.note, '前の版が残した「休ませる印」は見ない（Helium で答える：2.32.0-t14）');
  clearBusy();
  gas.ai.respond = (model) => (model === 'gemini-3.8-flash' ? { code: 200, json: { modelVersion: 'gemini-3.8-flash-002', candidates: [{ content: { parts: [{ text: 'ok' }] } }] } } : { code: 503, json: {} });
  r = api({ op: 'aiAsk', token: ISHI, q: '最新は？' });
  ok(r.ok && r.item.model === 'gemini-3.8-flash-002' && r.item.note === 'Gemini Helium（Google 側が混雑）・Gemini 3.5 Flash-Lite（Google 側が混雑）・Gemini 3.1 Flash-Lite（Google 側が混雑）・Gemini 3.6 Flash（Google 側が混雑）・Gemini 4 Hydrogen（Google 側が混雑） が使えなかったので、gemini-3.8-flash で答えました'.replace('gemini-3.8-flash', 'Gemini 3.8 Flash'),
    'Helium と Flash-Lite が全部だめなら、予備（3.6 Flash → 4 Hydrogen → 3.8 Flash）まで試し、返事にあるモデルの名前を残す（2.32.0-t17）');
  clearBusy();
  gas.ai.respond = () => q429('GenerateRequestsPerDayPerProjectPerModel-FreeTier');
  ok(/使い切りました/.test(api({ op: 'aiAsk', token: ISHI, q: '全部だめ', rid: 'rid-test-0003' }).message || '') , 'どのモデルも1日の上限なら「今日は使い切った」と返す');
  pg = api({ op: 'aiProgress', token: ISHI, rid: 'rid-test-0003' });
  ok(pg.p && pg.p.err && pg.p.err.code === 'ai_busy' && /使い切りました/.test(pg.p.err.message) && pg.p.steps.filter((x) => x.k === 'ask' && x.why === 'day').length === 6 && !pg.p.done, '使えなかったときは、段階に理由とエラーが残る（画面に返事が届かなくても伝わる）');
  const nA = gas.ai.sent.length;
  r = api({ op: 'aiAsk', token: ISHI, q: '休ませ中', rid: 'rid-test-0004' });
  pg = api({ op: 'aiProgress', token: ISHI, rid: 'rid-test-0004' });
  ok(gas.ai.sent.length - nA === 6 && pg.p && !pg.p.steps.some((x) => x.skip) && pg.p.steps.filter((x) => x.k === 'ask' && x.why === 'day').length === 6, '1日の上限なら、続けて聞いても6つとも試す（飛ばさない：2.32.0-t14）');
  clearBusy();
  gas.ai.respond = () => q429('GenerateRequestsPerMinutePerProjectPerModel-FreeTier');
  r = api({ op: 'aiAsk', token: ISHI, q: '全部1分' });
  ok(r.error === 'ai_busy' && /1分ほど/.test(r.message || ''), 'どのモデルも1分あたりの上限なら「1分ほどして」と返す');
  clearBusy();
  gas.ai.respond = () => ({ code: 403, json: { error: { message: 'API key not valid' } } });
  ok(api({ op: 'aiAsk', token: ISHI, q: 'キー' }).error === 'ai_key', 'キーがおかしいときは管理者に伝えるように返す');
  // 2.32.0-t12：403 でも、キーの問題でなければ（無料枠で確認がいる・このキーでは使えない など）、次のモデルへ
  clearBusy();
  const deny403 = { code: 403, json: { error: { code: 403, status: 'PERMISSION_DENIED', message: 'Free tier access to gemini-helium requires account verification.', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'FREE_TIER_VERIFICATION_REQUIRED' }] } } };
  gas.ai.respond = (model, b) => (model === 'gemini-helium' ? deny403 : defaultAi(model, b));
  r = api({ op: 'aiAsk', token: ISHI, q: '確認がいる' });
  ok(r.ok && r.item.model === 'gemini-3.5-flash-lite' && r.item.note === 'Gemini Helium が使えない状態だったので、Gemini 3.5 Flash-Lite で答えました' && !skipOf('gemini-helium') && lastOf('gemini-helium').why === 'deny',
    'モデルだけ断られた（403・無料枠の確認がいる）ときは、キーのまちがいにせず、休ませずに次のモデルで答える（前回の失敗には残す）');
  const nD = gas.ai.sent.length;
  r = api({ op: 'aiAsk', token: ISHI, q: '確認がいる2' });
  ok(r.ok && gas.ai.sent.slice(nD).map((x) => x.model).join() === 'gemini-helium,gemini-3.5-flash-lite', '次の質問でも、また Helium から試す（使えるようになったらすぐもどる：2.32.0-t13）');
  clearBusy();
  gas.ai.respond = () => ({ code: 403, json: { error: { code: 403, message: 'Permission denied on resource model.', details: [{ reason: 'API_KEY_SERVICE_BLOCKED' }] } } });
  ok(api({ op: 'aiAsk', token: ISHI, q: 'キー2' }).error === 'ai_key', 'Google の理由がキー（API_KEY_〜）なら、言葉にモデルが出てもキーの問題として止める');
  gas.ai.respond = () => ({ code: 403, json: { error: { code: 403, message: 'Generative Language API has not been used in project 123 before or it is disabled.' } } });
  ok(api({ op: 'aiAsk', token: ISHI, q: 'キー3' }).error === 'ai_key', 'API が止まっているときも、キーの問題として止める');
  clearBusy();
  gas.ai.respond = () => deny403;
  r = api({ op: 'aiAsk', token: ISHI, q: '全部ことわり' });
  ok(r.error === 'ai_key' && /どのモデルも使えない/.test(r.message) && ['gemini-helium', 'gemini-3.1-flash-lite'].every((k) => JSON.parse(gas.cache.get('ai-last:' + k) || '{}').why === 'deny'), 'どのモデルも断られたら、管理者に伝えるように返す');
  gas.cache.put = put0;
  gas.ai.respond = defaultAi; clearBusy();
  // 2.32.0-t8：題・続きの候補・作り直す・質問を直す・会話の題を変える・会話を消す（管理者で。回数の上限なし）
  {
    const a1 = api({ op: 'aiAsk', token: A, q: '題のテスト' });
    ok(a1.ok && a1.item.title && !/部員[A-Z]/.test(a1.item.title) && a1.item.next.join('|') === 'もっとくわしく|初心者向けにして' && /【会話の題がいる】/.test(lastText()) && !/^\{/.test(a1.item.a) && /テストのAIの答え/.test(a1.item.a),
      '最初の答えで、AIが会話の題（名前はもどす）と続きの候補も返す（答えは JSON のままにしない）');
    const a2 = api({ op: 'aiAsk', token: A, q: '続きの質問', thread: a1.item.th });
    ok(a2.ok && a2.item.th === a1.item.th && a2.item.title === '' && !/【会話の題がいる】/.test(lastText()), '続きの質問では題を頼まない（題は会話の最初の行だけ）');
    const a3 = api({ op: 'aiAsk', token: A, q: '続きの質問', thread: a1.item.th, from: a2.item.id, style: 'short' });
    ok(a3.ok && a3.replaced.join() === a2.item.id && a3.item.style === 'short' && /【答え方】短く/.test(lastText()) && /^（短く/.test(a3.item.a) && lastSent().body.contents.length === 3,
      '作り直す（短く）：前の答えを置きかえる。答え方を伝え、置きかえる分は前のやりとりに入れない');
    let hs = api({ op: 'aiChats', token: A }).items.filter((x) => x.th === a1.item.th);
    ok(hs.length === 2 && hs.some((x) => x.id === a3.item.id) && !hs.some((x) => x.id === a2.item.id), '置きかわった答えは履歴に出ない');
    const a4 = api({ op: 'aiAsk', token: A, q: '直した最初の質問', thread: a1.item.th, from: a1.item.id });
    ok(a4.ok && a4.item.th === a1.item.th && a4.replaced.slice().sort().join() === [a1.item.id, a3.item.id].sort().join() && a4.item.title && lastSent().body.contents.length === 1,
      '最初の質問を直すと、その会話の全部が新しい答えに置きかわる（同じ会話のまま・題もつけ直す）');
    hs = api({ op: 'aiChats', token: A }).items.filter((x) => x.th === a1.item.th);
    ok(hs.length === 1 && hs[0].id === a4.item.id && hs[0].q === '直した最初の質問', '履歴には直したあとの1つだけ');
    ok(api({ op: 'aiAsk', token: A, q: 'x', thread: a1.item.th, from: a2.item.id }).error === 'not_found', 'もう置きかわった質問からは作り直せない');
    ok(api({ op: 'aiAsk', token: MG, q: 'x', thread: a1.item.th, from: a4.item.id }).error === 'not_found', 'ほかの人の会話の質問からは作り直せない');
    ok(api({ op: 'aiThread', token: A, thread: a1.item.th, act: 'rename', title: ' ' }).error === 'required' &&
      api({ op: 'aiThread', token: A, thread: a1.item.th, act: 'rename', title: 'あ'.repeat(31) }).error === 'too_long', '題は空にできない・30字まで');
    r = api({ op: 'aiThread', token: A, thread: a1.item.th, act: 'rename', title: '新しい題' });
    ok(r.ok && api({ op: 'aiChats', token: A }).items.find((x) => x.th === a1.item.th).title === '新しい題', '会話の題を変えられる');
    ok(api({ op: 'aiThread', token: MG, thread: a1.item.th, act: 'delete' }).error === 'not_found', 'ほかの人の会話は消せない');
    const before = api({ op: 'aiChats', token: A }).used;
    r = api({ op: 'aiThread', token: A, thread: a1.item.th, act: 'delete' });
    const after = api({ op: 'aiChats', token: A });
    ok(r.ok && r.n === 1 && !after.items.some((x) => x.th === a1.item.th) && after.used === before, '会話を消すと履歴から消える（今日の回数はそのまま）');
    ok(gas.sheet('AIとの会話').data.filter((row) => row.indexOf(a1.item.th) >= 0).length === 4, 'シートには「消した日時」つきで残る（行は消さない）');
    const pz = (t) => gas.run('aiParse_', t);
    ok(pz('ふつうの文').answer === 'ふつうの文' && pz('{"answer":"あ","next":["1","2","3","4"],"title":"題"}').next.length === 3 && pz('{"answer":"あ","next":[],"title":"題"}').title === '題' &&
      /^途中まで\n\n（答えが長すぎて/.test(pz('{"answer":"途中まで').answer), '答えの読み取り：JSON でなければそのまま・候補は3つまで・切れた JSON でも答えは出す');
  }
  // 2.32.0-t9：考える深さ（ふだん中・熟考は高。熟考は Flash-Lite を使わない：2.32.0-t12 から Helium → 4 Hydrogen → 3.8 Flash → 3.6 Flash）
  {
    clearBusy();
    r = api({ op: 'aiAsk', token: ISHI, q: '深さのテスト' });
    let g = lastSent().body.generationConfig;
    ok(r.ok && g.thinkingConfig.thinkingLevel === 'medium' && g.maxOutputTokens === 16384 && r.item.think === 'medium', 'ふだんは考える深さ「中」');
    r = api({ op: 'aiAsk', token: ISHI, q: '熟考のテスト', deep: 1, rid: 'rid-test-deep01' });
    g = lastSent().body.generationConfig;
    const pd = api({ op: 'aiProgress', token: ISHI, rid: 'rid-test-deep01' }).p;
    ok(r.ok && g.thinkingConfig.thinkingLevel === 'high' && g.maxOutputTokens === 32768 && r.item.think === 'high' && lastSent().model === 'gemini-helium' && pd.steps.find((x) => x.k === 'send').deep === 1,
      '熟考は考える深さ「高」（答えの長さの上限も32768に）。Helium から。段階にも熟考と残す');
    gas.ai.respond = (model, b) => (model === 'gemini-helium' ? q429('GenerateRequestsPerDayPerProjectPerModel-FreeTier') : defaultAi(model, b));
    r = api({ op: 'aiAsk', token: ISHI, q: '熟考2', deep: 1 });
    ok(r.ok && r.item.model === 'gemini-4-hydrogen' && r.item.note === 'Gemini Helium が今日の上限（部全体）だったので、Gemini 4 Hydrogen で答えました', '熟考で Helium が上限なら 4 Hydrogen（Flash-Lite には落とさない）');
    clearBusy();
    gas.ai.respond = (model, b) => (/^gemini-(helium|4-hydrogen|3\.[86]-flash)$/.test(model) ? q429('GenerateRequestsPerDayPerProjectPerModel-FreeTier') : defaultAi(model, b));
    let nS = gas.ai.sent.length;
    r = api({ op: 'aiAsk', token: ISHI, q: '熟考3', deep: 1 });
    ok(r.error === 'ai_deep' && /熟考をオフにすると、Flash-Lite でも答えます/.test(r.message) && /今日の上限/.test(r.message) && /Helium・4 Hydrogen・3\.8 Flash・3\.6 Flash/.test(r.message) && gas.ai.sent.slice(nS).every((x) => !/lite/.test(x.model)),
      '熟考の4つとも使えなければ「熟考をオフにすると Flash-Lite で答えます」（Flash-Lite は試さない）');
    r = api({ op: 'aiAsk', token: ISHI, q: '熟考オフ' });
    ok(r.ok && /lite/.test(r.item.model) && r.item.think === 'medium', '熟考をオフにすれば Flash-Lite で答える');
    // 400：考える深さがモデルに合わないときは、そのモデルを6時間休ませて次へ。ほかの400（添付の形式など）は休ませずに次へ（全部なら「受け付けない」）
    clearBusy();
    gas.ai.respond = (model, b) => (model === 'gemini-helium' ? { code: 400, json: { error: { message: 'Thinking level medium is not supported for this model.' } } } : defaultAi(model, b));
    r = api({ op: 'aiAsk', token: ISHI, q: '設定' });
    ok(r.ok && r.item.model === 'gemini-3.5-flash-lite' && lastOf('gemini-helium').why === 'conf' && /設定が合わなかった/.test(r.item.note), '考える深さがそのモデルに合わない（400）ときは、次のモデルへ');
    clearBusy();
    gas.ai.respond = () => ({ code: 400, json: { error: { message: 'Unsupported MIME type: video/x-matroska' } } });
    nS = gas.ai.sent.length;
    r = api({ op: 'aiAsk', token: ISHI, q: '受け付けない' });
    ok(r.error === 'ai_bad' && /言い方を変えるか/.test(r.message) && !/添付|ファイル/.test(r.message) && gas.ai.sent.length - nS === 6 && MODELS.every((k) => !skipOf(k)),
      'どのモデルも受け付けない頼み方（400）なら、休ませずに「受け付けない」と返す。ファイルを付けていないときは、ファイルの話をしない（2.32.0-t17）');
    gas.ai.respond = defaultAi; clearBusy();
  }
  // 2.32.0-t10：聞き返す（答えの候補）・記録の下書き（やったメニュー・マックス）・グラフ。AIの提案は「AIの提案」の列に残し、履歴でも出す
  {
    clearBusy();
    const sysT = () => lastSent().body.systemInstruction.parts[0].text, sch = () => lastSent().body.generationConfig.responseSchema;
    const asJ = (o) => () => ({ code: 200, json: { modelVersion: 'gemini-3.8-flash', candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }] } });
    gas.ai.respond = asJ({ answer: 'どのベンチですか？', choices: ['ベンチプレス', 'インクラインベンチプレス', 'ベンチプレス', ''], next: ['x'] });
    r = api({ op: 'aiAsk', token: ISHI, q: 'ベンチを記録して' });
    ok(r.ok && r.item.act.choices.join('|') === 'ベンチプレス|インクラインベンチプレス' && !r.item.act.rec && /【聞き返す】/.test(sysT()) && sch().properties.choices && sch().properties.rec && sch().properties.chart && sch().propertyOrdering[0] === 'answer',
      '聞き返し：答えの候補（同じもの・空は捨てる）を返す。AIへの指示と答えの形に、聞き返し・記録の下書き・グラフ');
    ok(/よく使う種目名：/.test(lastText()) && /やったメニュー（新しい順・20日分）/.test(lastText()), 'AIには、やったメニュー20日分と、よく使う種目名も送る（種目名をそろえる・その日にもう入っているかを見る）');
    gas.ai.respond = asJ({ answer: '12/18 の下書きを作りました。', rec: { type: 'workout', date: '2026-11-18', mode: 'nope', items: [{ n: 'ベンチプレス', w: 60, r: 8, s: 1 }, { n: 'ベンチプレス', w: 60, r: 8, s: 1 }, { n: '懸垂', w: 0, r: 10.4, s: 1 }, { n: '', w: 5 }, { n: 'x'.repeat(60), w: -3, r: 5000 }], note: '肩が軽い' } });
    r = api({ op: 'aiAsk', token: ISHI, q: '昨日ベンチ60kg8回2セットと懸垂10回' });
    const rec = r.item.act.rec;
    ok(r.ok && rec && rec.type === 'workout' && rec.date === '2026-11-18' && rec.mode === '' && rec.items.length === 4 && rec.items[2].w === null && rec.items[2].r === 10 && rec.items[3].n.length === 40 && rec.items[3].w === null && rec.items[3].r === null && rec.note === '肩が軽い',
      'やったメニューの下書き：種目名のない行は捨て、おかしい数は空に（0kg・マイナス・大きすぎ）。足す・置きかえる以外の mode は空');
    ok(api({ op: 'aiChats', token: ISHI }).items.find((x) => x.id === r.item.id).act.rec.items.length === 4, '下書きは「AIの提案」の列に残り、履歴からも出せる');
    gas.ai.respond = asJ({ answer: 'マックスの下書きです。', rec: { type: 'max', date: 'きのう', bp: 100, sq: null, dl: 0 } });
    r = api({ op: 'aiAsk', token: ISHI, q: 'ベンチのマックスが100kg出た' });
    ok(r.ok && r.item.act.rec.type === 'max' && r.item.act.rec.bp === 100 && r.item.act.rec.sq === null && r.item.act.rec.dl === null && r.item.act.rec.date === '', 'マックスの下書き（言った種目だけ。日付の形がおかしければ空＝画面で今日）');
    gas.ai.respond = asJ({ answer: '数はありません', rec: { type: 'max', bp: null } });
    ok(!api({ op: 'aiAsk', token: ISHI, q: 'x' }).item.act.rec, '数のないマックスの下書きは捨てる');
    gas.ai.respond = asJ({ answer: 'グラフです', chart: { kind: 'max', ex: 'bench', title: '部員Aのベンチ' } });
    r = api({ op: 'aiAsk', token: ISHI, q: 'ベンチの伸びを見せて' });
    ok(r.ok && r.item.act.chart.kind === 'max' && r.item.act.chart.ex === 'bench' && !/部員A/.test(r.item.act.chart.title) && /石川|森|田中|大地|部員/.test(r.item.act.chart.title) === /石川|森|田中|大地/.test(r.item.act.chart.title), 'グラフは種類だけ（数はアプリが描く）。題の「部員A」は名前にもどす');
    gas.ai.respond = asJ({ answer: 'x', chart: { kind: 'pie' } });
    ok(!('chart' in api({ op: 'aiAsk', token: ISHI, q: 'x' }).item.act), '知らない種類のグラフは捨てる');
    gas.ai.respond = defaultAi;
    r = api({ op: 'aiAsk', token: ISHI, q: 'ふつうの質問' });
    ok(r.ok && JSON.stringify(r.item.act) === '{}' && gas.sheet('AIとの会話').data.find((x) => x.indexOf(r.item.id) >= 0).filter((v) => String(v).indexOf('{"') === 0).length === 0, '提案がないときは、列は空');
    ok(gas.run('aiParse_', '{"answer":"途中').act && JSON.stringify(gas.run('aiParse_', 'ふつう').act) === '{}', '切れた JSON・ふつうの文でも、提案は空で読める');
  }
  // 2.32.0-t11：免除の申し込み・要望・不具合・体重をまとめて（幹部）・画面の案内。どれも下書き（本人が開いた画面で確かめて保存・送る）
  {
    clearBusy();
    const sysT = () => lastSent().body.systemInstruction.parts[0].text, sch = () => lastSent().body.generationConfig.responseSchema;
    const asJ = (o) => () => ({ code: 200, json: { modelVersion: 'gemini-3.8-flash', candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }] } });
    gas.ai.respond = asJ({ answer: 'いつからいつまでですか？', choices: ['今週', '来週'] });
    r = api({ op: 'aiAsk', token: ISHI, q: '試験で休みたい' });
    ok(r.ok && /・免除の申し込み：/.test(sysT()) && /「病気・体調不良」「試験」/.test(sysT()) && /・要望・不具合：/.test(sysT()) && /・体重をまとめて入れる：/.test(sysT()) && /【画面の案内】/.test(sysT()) &&
      /exreqs：免除の申し込みを認める［主将・副主将・管理者］/.test(sysT()) && /14日より前の分/.test(sysT()) &&
      sch().properties.rec.properties.type.enum.join() === 'workout,max,exempt,feedback,body' && sch().properties.go.properties.to.enum.length === 22 && sch().propertyOrdering.join() === 'answer,choices,rec,chart,go,next,title',
      'AIへの指示と答えの形に、免除の申し込み（理由・14日前まで）・要望・不具合・体重をまとめて・画面の案内（開ける画面22）');
    ok(/自分の免除（60日前から先の分。期間だけ）：/.test(lastText()) && /免除の申し込み中：/.test(lastText()), 'AIには、自分の免除と申し込み中のものも送る（重なっていたら伝える）');
    // 免除の申し込み
    gas.ai.respond = asJ({ answer: '下書きです', rec: { type: 'exempt', from: '2026-11-25', to: '2026-11-20', reason: '捻挫', note: '右足首の捻挫、全治2週間' + 'x'.repeat(200) } });
    let rc = api({ op: 'aiAsk', token: ISHI, q: '捻挫で11/20から25まで休む' }).item.act.rec;
    ok(rc && rc.type === 'exempt' && rc.from === '2026-11-20' && rc.to === '2026-11-25' && rc.reason === 'けが' && rc.note.length === 100 && /^右足首の捻挫/.test(rc.note),
      '免除の下書き：逆の日付は入れかえ、理由は申し込みの理由にそろえる（捻挫 → けが）。メモは100字まで');
    gas.ai.respond = asJ({ answer: 'x', rec: { type: 'exempt', to: '2026-11-21', reason: 'よくわからない' } });
    rc = api({ op: 'aiAsk', token: ISHI, q: 'x' }).item.act.rec;
    ok(rc && rc.from === '2026-11-21' && rc.to === '2026-11-21' && rc.reason === 'その他', '日付が1つならその日だけ。そろえられない理由は「その他」');
    gas.ai.respond = asJ({ answer: 'x', rec: { type: 'exempt', from: 'らいしゅう', reason: '試験' } });
    ok(!api({ op: 'aiAsk', token: ISHI, q: 'x' }).item.act.rec, '日付のない免除の下書きは捨てる（AIは聞き返す）');
    ok(['けが', '定期テスト', 'インフルエンザ', '教育実習', '帰省', '病気・体調不良'].map((x) => gas.run('aiReason_', x)).join() === 'けが,試験,病気・体調不良,就活・実習,家の用事,病気・体調不良', '理由の言いかえをそろえる');
    // 要望・不具合
    gas.ai.respond = asJ({ answer: 'x', rec: { type: 'feedback', kind: 'bug', text: '部員Aのページで\r\n\n\n\n名前が2行になる\u0007' } });
    rc = api({ op: 'aiAsk', token: A, q: 'ページで名前が2行になる' }).item.act.rec;
    ok(rc && rc.type === 'feedback' && rc.kind === 'bug' && !/部員A/.test(rc.text) && /のページで\n\n名前が2行になる$/.test(rc.text) && names.some((n) => rc.text.indexOf(n) === 0),
      '要望・不具合の下書き：種類と文（「部員A」は名前にもどす・空行や見えない文字は整える）');
    gas.ai.respond = asJ({ answer: 'x', rec: { type: 'feedback', kind: 'wish', text: '週の回数をグラフで見たい' } });
    rc = api({ op: 'aiAsk', token: ISHI, q: 'x' }).item.act.rec;
    ok(rc && rc.kind === 'other' && rc.text === '週の回数をグラフで見たい', '知らない種類は「その他」');
    gas.ai.respond = asJ({ answer: 'x', rec: { type: 'feedback', kind: 'idea', text: '  ' } });
    ok(!api({ op: 'aiAsk', token: ISHI, q: 'x' }).item.act.rec, '文のない要望・不具合の下書きは捨てる');
    // 体重をまとめて（幹部）：「部員A」はだれの欄かも付ける。写真などの名前は名簿とはっきり合うときだけ
    const bodyRec = { type: 'body', date: '2026-11-18', people: [{ n: '部員A', w: 72.46 }, { n: '部員Bさん', w: 80 }, { n: '石川 大地', w: 70 }, { n: 'だれか', w: 60 }, { n: '森 健太', w: 300 }, { n: '', w: 70 }, { n: '石川', w: 19 }] };
    gas.ai.respond = asJ({ answer: '5人分の体重の下書きです', rec: bodyRec });
    r = api({ op: 'aiAsk', token: A, q: '今日の体重：…' });
    const pp = r.item.act.rec && r.item.act.rec.people, mem = api({ op: 'state', token: A }).members, nm = (i) => (mem.find((m) => m.id === i) || {}).name;
    ok(r.ok && pp && pp.length === 4 && pp[0].w === 72.5 && !!pp[0].id && pp[0].n === nm(pp[0].id) && !!pp[1].id && pp[1].n === nm(pp[1].id) && pp[1].id !== pp[0].id &&
      pp[2].id === id['石川 大地'] && pp[3].id === '' && pp[3].n === 'だれか' && r.item.act.rec.date === '2026-11-18',
      '体重の下書き：「部員A」「部員Bさん」は名簿の人（名前とだれの欄か）にもどす。名簿と同じ名前も決める。決められない名前は空。おかしい体重・名前のない行は捨てる');
    gas.ai.respond = asJ({ answer: 'x', rec: bodyRec });
    ok(!api({ op: 'aiAsk', token: ISHI, q: 'x' }).item.act.rec, '幹部でない人には、体重をまとめて入れる下書きは出さない');
    const fm = (n) => gas.run('withReq', (f) => f.aiFindMember_(n));
    ok(fm('石川 大地くん') === id['石川 大地'] && fm('石川大地') === id['石川 大地'] && fm('マネ 花子') === '' && fm('') === '',
      '名前から選手を決める（くん・空白のちがいはそろえる。選手でない人・空は決めない）');
    // 画面の案内
    gas.ai.respond = asJ({ answer: '自分のページの「免除を申し込む」からです。', go: { to: 'exreq' } });
    ok(api({ op: 'aiAsk', token: ISHI, q: '免除はどこから？' }).item.act.go.to === 'exreq', '画面の案内：開く画面の記号を返す');
    gas.ai.respond = asJ({ answer: 'x', go: { to: 'nowhere' } });
    ok(!('go' in api({ op: 'aiAsk', token: ISHI, q: 'x' }).item.act), '知らない画面は捨てる');
    const fs = require('fs'), srv = fs.readFileSync(__dirname + '/../gas/Code.gs', 'utf8'), cli = fs.readFileSync(__dirname + '/../src/app/22-ai.js', 'utf8');
    const sids = [...srv.slice(srv.indexOf('const AI_PLACES = ['), srv.indexOf('const AI_PLACE_IDS')).matchAll(/\['(\w+)', '/g)].map((m) => m[1]);
    const cids = [...cli.slice(cli.indexOf('const AI_GO = {'), cli.indexOf('function aiGoHtml')).matchAll(/^ {4}(\w+): \{ t: '/gm)].map((m) => m[1]);
    ok(sids.length === 22 && sids.join() === cids.join(), '開ける画面の記号は、サーバー（AI_PLACES）と画面（AI_GO）で同じ（' + sids.length + '・' + cids.length + '）');
    gas.ai.respond = defaultAi;
  }
  // 2.32.0-t9：添付（写真・動画・音声・PDF・テキスト。サーバーが Google の Files API に置く。48時間）
  {
    const b64 = (n, c) => Buffer.alloc(n, c || 7).toString('base64');
    const f1 = api({ op: 'aiFileStart', token: ISHI, kind: 'image', mime: 'image/jpeg', name: '石川のフォーム.jpg', size: 1000, data: b64(1000) });
    const up1 = Object.values(gas.ai.ups).pop();
    ok(f1.ok && f1.file && /^files\/mock-/.test(f1.file.id) && f1.file.m === 'image/jpeg' && f1.file.k === 'image' && f1.file.s === 1000 && /^[0-9a-f]{32}$/.test(f1.file.sig) && up1.key === KEY && up1.name === 'kintore-image' && up1.size === 1000 && up1.puts === 1,
      '小さいファイルは1回で Google に置ける（キーはサーバーから。Google に渡す名前にはファイル名を使わない）。署名つきの印を返す');
    ok(api({ op: 'aiFileStart', token: ISHI, kind: 'image', mime: 'image/gif', name: 'a.gif', size: 10, data: b64(10) }).error === 'ai_file' && api({ op: 'aiFileStart', token: ISHI, kind: 'exe', mime: 'application/x', size: 10 }).error === 'ai_file', '読めない形式・種類は断る');
    ok(api({ op: 'aiFileStart', token: ISHI, kind: 'video', mime: 'video/mp4', name: 'a.mp4', size: 51 * 1048576 }).error === 'ai_file_big' && api({ op: 'aiFileStart', token: ISHI, kind: 'text', mime: 'text/plain', name: 'a.txt', size: 3 * 1048576 }).error === 'ai_file_big', '大きさの上限（動画50MB・テキスト2MB）');
    ok(api({ op: 'aiFileStart', token: ISHI, kind: 'image', mime: 'image/jpeg', name: 'a.jpg', size: 100, data: b64(99) }).error === 'bad_request', '途中で切れたデータは断る');
    ok(api({ op: 'aiFileStart', token: G, kind: 'image', mime: 'image/jpeg', size: 10, data: b64(10) }).error === 'forbidden', '見るだけの人は付けられない');
    const fm = (k, m, n) => { const x = api({ op: 'aiFileStart', token: ISHI, kind: k, mime: m, name: n, size: 10, data: b64(10) }); return x.file ? x.file.m : x.error; };
    ok(fm('audio', 'audio/x-m4a', 'memo.m4a') === 'audio/mp4' && fm('audio', '', 'a.mp3') === 'audio/mp3' && fm('text', 'text/csv', 'a.csv') === 'text/plain' && fm('pdf', 'application/pdf', 'a.pdf') === 'application/pdf' && fm('image', '', 'IMG.HEIC') === 'image/heic',
      'Google が読める形式にそろえる（m4a・mp3・CSV・HEIC など。形式がわからないときは拡張子で）');
    gas.ai.upFail = { n: 1, code: 503 };
    ok(api({ op: 'aiFileStart', token: ISHI, kind: 'image', mime: 'image/png', size: 10, data: b64(10) }).error === 'ai_file_busy', 'Google が混んでいて置けないときは「少し待って付け直して」');
    // 分けて送る（Google の単位 256KB の倍数で、4MBずつ）
    const SZ = 9 * 1048576 + 123;
    const s1 = api({ op: 'aiFileStart', token: ISHI, kind: 'video', mime: 'video/quicktime', name: 'squat.mov', size: SZ });
    ok(s1.ok && /^u[0-9a-f]{10}$/.test(s1.up) && s1.chunk === 4 * 1048576 && !s1.file, '大きいファイルは分けて送る（1回4MB：Google の単位の倍数）');
    let c1 = api({ op: 'aiFileChunk', token: ISHI, up: s1.up, off: 0, data: b64(s1.chunk, 1) });
    ok(c1.ok && c1.off === s1.chunk, '1つ目が届く（次に送る位置が返る）');
    const again = api({ op: 'aiFileChunk', token: ISHI, up: s1.up, off: 0, data: b64(s1.chunk, 1) });
    ok(again.ok && again.off === s1.chunk && Object.values(gas.ai.ups).pop().puts === 1, '同じ分を送り直しても、Google に二重には置かない（返事が届かなかったとき）');
    ok(api({ op: 'aiFileChunk', token: MG, up: s1.up, off: s1.chunk, data: b64(10) }).error === 'ai_file_gone', 'ほかの人の続きは送れない');
    ok(api({ op: 'aiFileChunk', token: ISHI, up: s1.up, off: s1.chunk + 5, data: b64(10) }).error === 'ai_file_gone', '順番がずれたら断る');
    c1 = api({ op: 'aiFileChunk', token: ISHI, up: s1.up, off: s1.chunk, data: b64(s1.chunk, 2) });
    const c2 = api({ op: 'aiFileChunk', token: ISHI, up: s1.up, off: 2 * s1.chunk, data: b64(SZ - 2 * s1.chunk, 3) });
    ok(c1.off === 2 * s1.chunk && c2.ok && c2.file && c2.file.m === 'video/mov' && c2.file.s === SZ && c2.file.n === 'squat.mov', '最後の分で終わり、印が返る（iPhone の動画 quicktime は Google の video/mov）');
    ok(api({ op: 'aiFileChunk', token: ISHI, up: s1.up, off: 2 * s1.chunk, data: b64(SZ - 2 * s1.chunk, 3) }).file.id === c2.file.id, '終わったあとに送り直しても、同じ印が返る');
    // 聞く（添付つき。文はなくてもよい）
    const nG = gas.ai.fileGets;
    r = api({ op: 'aiAsk', token: ISHI, q: '', files: [f1.file, c2.file], rid: 'rid-test-file01' });
    const lp = lastSent().body.contents.slice(-1)[0].parts;
    ok(r.ok && lp.length === 3 && lp[0].fileData.fileUri === f1.file.uri && lp[1].fileData.mimeType === 'video/mov' && /【添付】写真1つ・動画1つ/.test(lp[2].text) && /付けたファイルを見て/.test(lp[2].text) &&
      r.item.files.length === 2 && r.item.files[1].k === 'video' && r.item.files[1].n === 'squat.mov' && !('uri' in r.item.files[0]) && r.item.q === '',
      '添付つきで聞ける（ファイルは文の前・文がなくてもよい）。画面に返すのは種類・名前・大きさだけ');
    ok(gas.ai.fileGets - nG >= 3 && gas.ai.files[c2.file.id.slice(6)].state === 'ACTIVE' && /添付を見ました/.test(r.item.a), '動画は Google が読めるようになるまで待ってから聞く');
    const pf = api({ op: 'aiProgress', token: ISHI, rid: 'rid-test-file01' }).p.steps;
    ok(pf.map((x) => x.k).join(',').indexOf('mask,file,send') >= 0 && pf.find((x) => x.k === 'file').n === 2 && typeof pf.find((x) => x.k === 'file').d === 'number' && pf.find((x) => x.k === 'send').files === 2,
      '段階に「付けたファイルを Google が読み込んだ」（かかった時間つき）');
    const row = gas.sheet('AIとの会話').data.find((x) => x.indexOf(r.item.id) >= 0);
    ok(row && row.join('|').indexOf(c2.file.uri) >= 0 && row.join('|').indexOf('石川のフォーム.jpg') >= 0 && row.indexOf('medium') >= 0, 'シートの「添付」に Google の印と名前（続きの質問で使う）・考える深さ');
    ok(names.every((n) => JSON.stringify(lastSent().body).indexOf(n) < 0), '添付があっても、名前は Google に送らない（ファイル名も）');
    // 続きの質問：前に付けたファイルも一緒に見せる・作り直しでも同じファイル
    const th9 = r.item.th, first = r.item.id;
    r = api({ op: 'aiAsk', token: ISHI, q: 'さっきの動画のひざは？', thread: th9 });
    let cs = lastSent().body.contents;
    ok(r.ok && cs.length === 3 && cs[0].parts.filter((p) => p.fileData).length === 2 && /（添付だけ）/.test(cs[0].parts.slice(-1)[0].text) && cs[2].parts.length === 1, '続きの質問では、前に付けたファイルも一緒に見せる');
    r = api({ op: 'aiAsk', token: ISHI, q: '', thread: th9, from: first, style: 'short' });
    cs = lastSent().body.contents;
    ok(r.ok && cs.length === 1 && cs[0].parts.filter((p) => p.fileData).length === 2 && r.item.files.length === 2 && /【答え方】短く/.test(cs[0].parts[2].text), '作り直す：その質問に付けたファイルで作り直す');
    // 印がちがう・ほかの人のファイル
    ok(api({ op: 'aiAsk', token: ISHI, q: 'x', files: [Object.assign({}, f1.file, { uri: f1.file.uri + 'x' })] }).error === 'ai_file', '印を書きかえたファイルは使えない');
    ok(api({ op: 'aiAsk', token: MG, q: 'x', files: [f1.file] }).error === 'ai_file', 'ほかの人が付けたファイルは使えない');
    ok(api({ op: 'aiAsk', token: ISHI, q: 'x', files: [f1.file, f1.file, f1.file, f1.file] }).error === 'ai_file', '1回に3つまで');
    // Google が読めない・見つからない
    const fx = api({ op: 'aiFileStart', token: ISHI, kind: 'audio', mime: 'audio/wav', name: 'a.wav', size: 10, data: b64(10) }).file;
    gas.ai.files[fx.id.slice(6)].state = 'FAILED';
    ok(api({ op: 'aiAsk', token: ISHI, q: 'x', files: [fx] }).error === 'ai_file', 'Google が読めなかったファイルは「別の形式で」と返す');
    delete gas.ai.files[fx.id.slice(6)];
    ok(api({ op: 'aiAsk', token: ISHI, q: 'x', files: [fx] }).error === 'ai_file_old', 'Google に見つからないファイルは「もう一度付けて」と返す');
    // 48時間たつと Google から消える：その質問では使えない・続きでは見せない・作り直せない
    gas.clock.offset += 48 * 3600000;
    ok(api({ op: 'aiAsk', token: ISHI, q: 'x', files: [f1.file] }).error === 'ai_file_old', '48時間たったファイルでは聞けない');
    r = api({ op: 'aiAsk', token: ISHI, q: '2日後の続き', thread: th9 });
    cs = lastSent().body.contents;
    ok(r.ok && cs.every((t) => !t.parts.some((p) => p.fileData)) && /【添付：写真1つ・動画1つ（もう見られません）】/.test(cs[0].parts[0].text), '48時間たった前のファイルは送らず「もう見られません」と書く');
    ok(api({ op: 'aiAsk', token: ISHI, q: '', thread: th9, from: api({ op: 'aiChats', token: ISHI }).items.find((x) => x.th === th9 && x.files.length).id }).error === 'ai_file_old', '48時間たったファイルの質問は作り直せない');
    gas.clock.offset -= 48 * 3600000;
    // 6時間に30個まで・管理者がオフにできる
    gas.cache.put('ai-fq:' + id['石川 大地'], '30', 600);
    ok(api({ op: 'aiFileStart', token: ISHI, kind: 'image', mime: 'image/png', size: 10, data: b64(10) }).error === 'ai_file_many', '1人6時間に30個まで');
    gas.cache.remove('ai-fq:' + id['石川 大地']);
    ok(api({ op: 'state', token: ISHI }).ai.files === 1 && api({ op: 'aiSettings', token: A }).ai.files === true, 'はじめは付けられる（state に files）');
    r = api({ op: 'aiSettings', token: A, save: true, on: true, perDay: '', staffPerDay: '', files: false });
    ok(r.ok && r.ai.files === false && api({ op: 'state', token: ISHI }).ai.files === 0 && api({ op: 'aiFileStart', token: ISHI, kind: 'image', mime: 'image/png', size: 10, data: b64(10) }).error === 'ai_files_off',
      '管理者がオフにすると付けられない');
    ok(api({ op: 'aiAsk', token: ISHI, q: 'x', files: [c2.file] }).error === 'ai_files_off' && gas.sheet('操作履歴').data.slice(-1)[0].join('|').indexOf('ファイル不可') >= 0, 'オフのときは添付つきで聞けない（操作履歴に「ファイル不可」）');
    api({ op: 'aiSettings', token: A, save: true, on: true, perDay: '', staffPerDay: '' });
    ok(api({ op: 'aiSettings', token: A }).ai.files === false, '前の画面（files を送らない）で保存しても、変えない');
    api({ op: 'aiSettings', token: A, save: true, on: true, perDay: '', staffPerDay: '', files: true });
  }
  // 履歴・使った回数
  r = api({ op: 'aiChats', token: MG });
  ok(r.ok && r.items.length === 1 && r.items[0].kind === 'menu+team', '履歴は自分の分だけ');
  r = api({ op: 'aiChats', token: ISHI });
  ok(r.ok && r.items.length >= 6 && r.items.every((x) => (x.q || x.files.length) && x.a && x.model), '自分の履歴（質問か添付・答え・モデル）');
  ok(api({ op: 'aiUsage', token: MG }).error === 'forbidden', '使った回数を見られるのは管理者だけ');
  r = api({ op: 'aiUsage', token: A });
  ok(r.ok && r.members.some((x) => x.name === '石川 大地' && x.today >= 6) && r.byModel['gemini-helium'] >= 1 && r.models.length === 6 && /Helium/.test(r.hint) && /Flash-Lite/.test(r.hint) && JSON.stringify(r).indexOf('ベンチを伸ばすには') < 0, '管理者は人ごと・モデルごとの回数を見られる（中身は見えない）');
  // 2.32.0-t17：モデルごとの、前回の結果（うまくいったときも）と、いま飛ばしているか。前は、上限に来ていても「使える」と出ていた
  clearBusy();
  gas.ai.respond = (model, b) => (model === 'gemini-helium' ? q429('GenerateRequestsPerDayPerProjectPerModel-FreeTier') : model === 'gemini-3.5-flash-lite' ? { code: 503, sec: 25, json: { error: { message: 'This model is currently experiencing high demand.' } } } : defaultAi(model, b));
  api({ op: 'aiAsk', token: A, q: '状態' });
  gas.ai.respond = defaultAi;
  r = api({ op: 'aiUsage', token: A });
  const um = (k) => r.models.find((x) => x.model === k);
  ok(r.models.map((x) => x.model).join() === MODELS.join() && um('gemini-helium').last.why === 'day' && !um('gemini-helium').skip && /^夕方[45]時ごろ$/.test(r.reset) &&
    um('gemini-3.5-flash-lite').last.why === 'busy' && um('gemini-3.5-flash-lite').last.sec === 25 && /high demand/.test(um('gemini-3.5-flash-lite').last.msg) && um('gemini-3.5-flash-lite').skip.left > 590 &&
    um('gemini-3.1-flash-lite').last.why === 'ok' && um('gemini-3.6-flash').last === null,
    'モデルごとの前回の結果（今日の上限・混雑・答えた・まだ）と秒数、いま飛ばしているか、上限が戻る時刻が出る');
  clearBusy();
  // ===== 2.32.0-t17：AI周りの直し（ユーザーの依頼 12/22「全て直して欲しい」） =====
  {
    const busy = (sec) => ({ code: 503, sec: sec || 0, json: { error: { code: 503, status: 'UNAVAILABLE', message: 'This model is currently experiencing high demand.' } } });
    const hang = { sec: 1000, hang: 1 }, now = () => gas.clock.offset;
    const asked = (n) => gas.ai.sent.slice(n).map((x) => x.model.replace('gemini-', '')).join();
    const row = (iid) => { const d = gas.sheet('AIとの会話').data, h = d[0], x = d.find((y) => y[0] === iid); return x ? Object.fromEntries(h.map((k, i) => [k, x[i] === undefined ? '' : x[i]])) : null; };
    const asJ = (o) => () => ({ code: 200, json: { modelVersion: 'gemini-helium', candidates: [{ content: { parts: [{ text: typeof o === 'string' ? o : JSON.stringify(o) }] } }] } });
    // ---- 1 待ち時間の上限 ----
    clearBusy(); gas.ai.respond = defaultAi;
    let n = gas.ai.sent.length;
    r = api({ op: 'aiAsk', token: ISHI, q: '待つ長さ' });
    ok(r.ok && lastSent().srv === '75' && lastSent().wait === 78, 'Google に頼むとき、待つ長さを決める（Helium は75秒。Google 側の締め切りも同じ）');
    gas.ai.respond = (m, b) => (m === 'gemini-helium' ? hang : defaultAi(m, b));
    let t = now(); n = gas.ai.sent.length;
    r = api({ op: 'aiAsk', token: ISHI, q: '固まった', rid: 'rid-t17-hang1' });
    ok(r.ok && r.item.model === 'gemini-3.5-flash-lite' && now() - t < 90000 && r.item.note === 'Gemini Helium は時間内に返事がなかったので、Gemini 3.5 Flash-Lite で答えました', '1つのモデルが固まっても、90秒かからずに次のモデルが答える');
    ok(skipOf('gemini-helium').why === 'slow' && asked(n) === 'helium,3.5-flash-lite' && /^helium:slow:77\.7｜3\.5-flash-lite\(高\):ok:/.test(row(r.item.id)['モデルごとの時間']), '20秒以上待たされたモデルは10分飛ばす印。モデルごとの結果と秒数をシートに残す');
    n = gas.ai.sent.length; gas.clock.offset += 590000;
    r = api({ op: 'aiAsk', token: ISHI, q: '10分以内' });
    ok(r.ok && asked(n) === '3.5-flash-lite', '10分たつまでは、そのモデルを飛ばす');
    n = gas.ai.sent.length; gas.clock.offset += 20000; gas.ai.respond = defaultAi;
    r = api({ op: 'aiAsk', token: ISHI, q: '10分すぎ' });
    ok(r.ok && asked(n) === 'helium' && !skipOf('gemini-helium'), '10分たったら、また Helium から');
    clearBusy(); gas.ai.respond = () => hang; t = now();
    r = api({ op: 'aiAsk', token: ISHI, q: '全部固まった', rid: 'rid-t17-hang2' });
    let pg2 = api({ op: 'aiProgress', token: ISHI, rid: 'rid-t17-hang2' }).p;
    ok(r.error === 'ai_slow' && /時間内に答えができませんでした/.test(r.message) && now() - t <= 330000 && pg2.err && pg2.err.code === 'ai_slow', '全部固まっても、6分になる前に「できませんでした」と返す（' + Math.round((now() - t) / 1000) + '秒。段階にも残る）');
    clearBusy(); t = now();
    r = api({ op: 'aiAsk', token: ISHI, q: '熟考が固まった', deep: 1 });
    ok(r.error === 'ai_deep' && now() - t <= 330000 && /時間内に終わりませんでした/.test(r.message), '熟考で全部固まっても、6分になる前に返す（' + Math.round((now() - t) / 1000) + '秒）');
    clearBusy(); gas.ai.respond = (m, b) => (m === 'gemini-helium' ? { sec: 1000 } : defaultAi(m, b));
    r = api({ op: 'aiAsk', token: ISHI, q: 'Google 側の締め切り' });
    ok(r.ok && lastOf('gemini-helium').why === 'slow' && lastOf('gemini-helium').sec === 75, 'Google が締め切りで返した504も「時間内に返事なし」');
    clearBusy(); gas.ai.respond = (m) => (/helium|lite/.test(m) ? busy(70) : hang); t = now();
    r = api({ op: 'aiAsk', token: ISHI, q: '遅い混雑が続く' });
    ok(!r.ok && now() - t <= 330000, '混雑の返事が遅いモデルが続いても、6分をこえない（前は369秒になる組み合わせがあった）');
    // ---- Helium は混雑なら2分だけ飛ばす ----
    clearBusy(); gas.ai.respond = (m, b) => (m === 'gemini-helium' ? busy() : defaultAi(m, b)); n = gas.ai.sent.length;
    r = api({ op: 'aiAsk', token: ISHI, q: '混雑1', rid: 'rid-t17-busy1' });
    ok(r.ok && asked(n) === 'helium,3.5-flash-lite' && r.item.note === 'Gemini Helium は Google 側が混んでいたので、Gemini 3.5 Flash-Lite で答えました', 'Helium が混雑なら、すぐ Flash-Lite へ（Hydrogen・3.8・3.6 には回さない：ユーザーの希望 12/22）');
    n = gas.ai.sent.length; gas.clock.offset += 60000;
    r = api({ op: 'aiAsk', token: ISHI, q: '混雑2', rid: 'rid-t17-busy2' });
    pg2 = api({ op: 'aiProgress', token: ISHI, rid: 'rid-t17-busy2' }).p.steps.filter((x) => x.k === 'ask');
    ok(r.ok && asked(n) === '3.5-flash-lite' && pg2[0].skip === 1 && pg2[0].m === 'gemini-helium' && pg2[0].left > 50 && pg2[0].left <= 60 && /Google 側が混んでいた/.test(r.item.note), '混雑のあと2分は Helium を飛ばす（1日20回の節約）。段階に「飛ばした・あと何秒」');
    n = gas.ai.sent.length; gas.clock.offset += 61000; gas.ai.respond = defaultAi;
    r = api({ op: 'aiAsk', token: ISHI, q: '混雑3' });
    ok(r.ok && asked(n) === 'helium', '2分たったら、また Helium から');
    clearBusy(); gas.ai.respond = (m, b) => (/helium|lite/.test(m) ? busy() : defaultAi(m, b)); api({ op: 'aiAsk', token: ISHI, q: 'x' });
    ok(skipOf('gemini-helium') && !skipOf('gemini-3.5-flash-lite') && !skipOf('gemini-3.1-flash-lite'), 'すぐ断られたほかのモデルは飛ばさない（毎回試す）');
    n = gas.ai.sent.length;
    r = api({ op: 'aiAsk', token: ISHI, q: 'x' });
    ok(r.ok && asked(n) === '3.5-flash-lite,3.1-flash-lite,helium,3.6-flash' && r.item.model === 'gemini-3.6-flash', '飛ばしていても、Flash-Lite が2つともだめなら、予備のモデルの前に Helium も試す');
    clearBusy(); n = gas.ai.sent.length;
    r = api({ op: 'aiAsk', token: ISHI, q: 'x', deep: 1 });
    ok(r.ok && asked(n) === 'helium,4-hydrogen' && r.item.model === 'gemini-4-hydrogen', '熟考は今までどおり Helium → 4 Hydrogen → 3.8 Flash → 3.6 Flash');
    // ---- 免除の理由は送らない・曜日 ----
    clearBusy(); gas.ai.respond = defaultAi;
    const d0 = api({ op: 'state', token: ISHI }).today, dd = (k) => new Date(Date.parse(d0 + 'T00:00:00Z') + k * 864e5).toISOString().slice(0, 10);
    r = api({ op: 'saveExempt', token: MG, memberId: id['石川 大地'], from: dd(20), to: dd(24), reason: 'けが', note: 'ひざの手術' });
    api({ op: 'exemptRequest', token: ISHI, from: dd(40), to: dd(42), reason: '病気・体調不良', note: '持病' });
    api({ op: 'aiAsk', token: ISHI, q: '調子は？' });
    const lt = lastText();
    ok(r.ok && lt.indexOf(dd(20) + '〜' + dd(24)) >= 0 && lt.indexOf(dd(40) + '〜' + dd(42)) >= 0 && !/けが|手術|病気|体調不良|持病/.test(lt), '免除は期間だけ送る。理由（けが・病気など）とメモは Google に送らない（ユーザーの決定 12/22）');
    const wd = '日月火水木金土'.charAt(new Date(d0 + 'T00:00:00Z').getUTCDay());
    ok(lt.indexOf('今日：' + d0 + '（' + wd + '）') >= 0 && /日付と曜日：先週 \d+\/\d+\(月\)〜\d+\/\d+\(日\)・今週 .*・来週 \d+\/\d+\(月\)〜\d+\/\d+\(日\)・再来週 /.test(lt) && !/今日：\d{4}-\d\d-\d\d（週/.test(lt), '今日の曜日と、先週〜再来週の日付も伝える（「来週の月〜水」をまちがえないように）');
    // ---- 免除の下書きの日付 ----
    const recOf = (o) => { gas.ai.respond = asJ({ answer: 'x', rec: Object.assign({ type: 'exempt', reason: 'けが' }, o) }); return api({ op: 'aiAsk', token: ISHI, q: '当分休む' }).item.act.rec; };
    let rc = recOf({ from: d0, to: '9999-12-31' });
    ok(rc && rc.from === d0 && rc.to === dd(366) && rc.cut === 1, '免除の終わりがずっと先（9999年など）なら1年先までにする');
    ok(!recOf({ from: '2999-01-01', to: '9999-12-31' }) && !recOf({ from: '0001-01-01', to: d0 }) && !recOf({ from: '2026-02-30' }), '1年より先から・大昔から・ない日付の下書きは捨てる');
    rc = recOf({ from: dd(1), to: dd(3) });
    ok(rc && rc.to === dd(3) && !('cut' in rc) && /「当分」「治るまで」/.test(lastSent().body.systemInstruction.parts[0].text), 'ふつうの期間はそのまま。「当分」などは聞き返すように指示している');
    // ---- 答えの読み取り ----
    const pz = (x) => gas.run('aiParse_', x);
    ok(pz('{"answer":"全部書けた","next":["続き').answer === '全部書けた' && /ここで切れました/.test(pz('{"answer":"途中').answer) && /^途中\n\n（答えが長すぎて/.test(pz('{"answer":"途中\\u30').answer) && pz('{"answer":"1行目\n2行目","next":[}').answer === '1行目\n2行目',
      '「ここで切れました」は、答えの文が途中で切れたときだけ（あとの候補だけ切れたときは出さない）');
    ok(pz('{"answer":"","rec":{"type":"max","bp":100}}').answer === '下書きを作りました。下のカードで確かめてください。' && pz('{"choices":["A","B"]}').answer === 'どれですか？' && pz('{"answer":""}').answer === '', '文がなくても、下書きや答えの候補があれば答えにする');
    clearBusy(); gas.ai.respond = (m, b) => (m === 'gemini-helium' ? asJ({ answer: '' })() : defaultAi(m, b));
    const u0 = api({ op: 'aiChats', token: ISHI }).used;
    r = api({ op: 'aiAsk', token: ISHI, q: '空の答え' });
    ok(r.ok && r.item.model === 'gemini-3.5-flash-lite' && lastOf('gemini-helium').why === 'empty' && r.used === u0 + 1, '空の答えは残さず、次のモデルに聞く');
    gas.ai.respond = asJ({ answer: 'あ'.repeat(9000) });
    ok(api({ op: 'aiAsk', token: ISHI, q: '長い' }).item.a.length === 9000, '8,000字をこえる答えも、そのまま残す');
    gas.ai.respond = asJ({ answer: 'あ'.repeat(25000) });
    r = api({ op: 'aiAsk', token: ISHI, q: 'とても長い' });
    ok(r.item.a.length < 20100 && /（長いので、ここまでにしました）$/.test(r.item.a), '2万字をこえたら切り、切ったことを書く');
    // ---- 安全のための断り・消えたファイル ----
    clearBusy(); gas.ai.respond = () => ({ code: 200, json: { candidates: [{ finishReason: 'SAFETY' }] } }); n = gas.ai.sent.length;
    r = api({ op: 'aiAsk', token: ISHI, q: 'x' });
    ok(r.error === 'ai_safe' && /言い方を変えて/.test(r.message) && gas.ai.sent.length - n === 2, '安全のため断られたら、2つのモデルでやめて、そう伝える（「混雑」とは言わない）');
    clearBusy(); gas.ai.respond = defaultAi;
    const fz = api({ op: 'aiFileStart', token: ISHI, kind: 'image', mime: 'image/jpeg', name: 'a.jpg', size: 10, data: Buffer.alloc(10, 7).toString('base64') }).file;
    const q1 = api({ op: 'aiAsk', token: ISHI, q: '写真つき', files: [fz] });
    gas.ai.respond = (m, b) => (b.contents.some((c) => c.parts.some((x) => x.fileData)) ? { code: 403, json: { error: { code: 403, status: 'PERMISSION_DENIED', message: 'You do not have permission to access the File abc or it may not exist.' } } } : defaultAi(m, b)); n = gas.ai.sent.length;
    r = api({ op: 'aiAsk', token: ISHI, q: '続き', thread: q1.item.th, rid: 'rid-t17-refile' });
    ok(r.ok && gas.ai.sent.length - n === 2 && /（もう見られません）/.test(lastSent().body.contents[0].parts[0].text) && api({ op: 'aiProgress', token: ISHI, rid: 'rid-t17-refile' }).p.steps.some((x) => x.k === 'refile'),
      '前に付けたファイルが Google から消えていても、外して聞き直し、会話を続けられる');
    r = api({ op: 'aiAsk', token: ISHI, q: '作り直し', thread: q1.item.th, from: q1.item.id });
    ok(r.error === 'ai_bad' && /もう一度ファイルを付けて/.test(r.message), 'その質問に付けたファイルが消えていたら、付け直すように伝える');
    // ---- 会話を消すと中身も消える・バックアップに入れない ----
    clearBusy(); gas.ai.respond = defaultAi;
    const w1 = api({ op: 'aiAsk', token: ISHI, q: 'ひみつの質問その1', ref: 'スクワット', ctx: 'x' }), w2 = api({ op: 'aiAsk', token: ISHI, q: 'ひみつの質問その2', thread: w1.item.th });
    const w3 = api({ op: 'aiAsk', token: ISHI, q: 'ひみつの質問その3', thread: w1.item.th, from: w2.item.id });
    const gone = (iid) => { const x = row(iid); return x && x['消した日時'] && x['モデル'] && x['日付'] && x['部員ID'] === id['石川 大地'] && ['対象', '質問', '答え', '題', '続きの候補', '添付', 'AIの提案'].every((k) => x[k] === ''); };
    ok(w3.ok && gone(w2.item.id) && row(w1.item.id)['質問'] === 'ひみつの質問その1' && row(w3.item.id)['質問'] === 'ひみつの質問その3', '作り直して置きかわった分は、質問と答えの中身もシートから消える（だれ・いつ・モデルだけ残る）');
    const u1 = api({ op: 'aiChats', token: ISHI }).used;
    r = api({ op: 'aiThread', token: ISHI, thread: w1.item.th, act: 'delete' });
    ok(r.ok && r.n === 2 && gone(w1.item.id) && gone(w3.item.id) && !JSON.stringify(gas.sheet('AIとの会話').data).match(/ひみつの質問/) && api({ op: 'aiChats', token: ISHI }).used === u1, '会話を消すと、中身もシートから消える（今日の回数はそのまま）');
    gas.run('menuBackupNow');
    const book = gas.books[gas.props.getProperty('BACKUP_ID')], tab = book && book.sheets[book.sheets.length - 1], heads = tab ? tab.data.filter((x) => x[0] === '■').map((x) => x[1]) : [];
    ok(book && book.sheets.some((sh) => sh.data.some((x) => x[0] === '■' && x[1] === 'やることと記録' || x[0] === '■')) && !book.sheets.some((sh) => sh.data.some((x) => x[0] === '■' && x[1] === 'AIとの会話')), 'バックアップに、AIとの会話は入れない（ほかの表は入る）' + (heads.length ? '（' + heads.length + '表）' : ''));
    // ---- 題・会話ID・止める ----
    const t1 = api({ op: 'aiAsk', token: ISHI, q: '題1', thread: 't00aa11bb22' });
    ok(t1.ok && t1.item.th === 't00aa11bb22' && t1.item.title, '画面が決めた会話IDで始められる（最初の質問を止めても、次が同じ会話になるように）');
    api({ op: 'aiThread', token: ISHI, thread: t1.item.th, act: 'rename', title: '自分で付けた題' });
    const t2 = api({ op: 'aiAsk', token: ISHI, q: '題2', thread: t1.item.th, from: t1.item.id });
    ok(t2.ok && t2.item.title === '自分で付けた題', '自分で変えた題は、最初の質問を直しても変わらない');
    ok(api({ op: 'aiStop', token: ISHI, rid: 'rid-t17-stop1' }).ok, '作り直しを止める印を付ける'); n = gas.ai.sent.length;
    r = api({ op: 'aiAsk', token: ISHI, q: '題3', thread: t1.item.th, from: t2.item.id, rid: 'rid-t17-stop1' });
    ok(r.error === 'ai_stopped' && gas.ai.sent.length === n && row(t2.item.id)['質問'] === '題2' && !row(t2.item.id)['消した日時'], '止めた作り直しは、Google に頼まず、前の答えも置きかえない');
    api({ op: 'aiStop', token: MG, rid: 'rid-t17-stop2' });
    ok(api({ op: 'aiAsk', token: ISHI, q: '題4', thread: t1.item.th, from: t2.item.id, rid: 'rid-t17-stop2' }).ok, 'ほかの人の質問は止められない');
    // ---- 2.32.0-t18：Flash-Lite は、ふだんの質問でも考える深さ「高」 ----
    {
      const lv = (k) => gas.ai.sent.slice(k).map((x) => x.model.replace('gemini-', '') + ':' + x.body.generationConfig.thinkingConfig.thinkingLevel).join();
      clearBusy(); gas.ai.respond = (m, b) => (m === 'gemini-helium' ? busy() : defaultAi(m, b)); n = gas.ai.sent.length;
      r = api({ op: 'aiAsk', token: ISHI, q: '代わり' });
      ok(r.ok && lv(n) === 'helium:medium,3.5-flash-lite:high' && lastSent().body.generationConfig.maxOutputTokens === 32768 && lastSent().srv === '90' && r.item.think === 'medium', 'Helium が混んでいて Flash-Lite になったら、「高」で聞く（Helium は「中」のまま。熟考の印は付けない）');
      clearBusy(); gas.ai.respond = (m, b) => (m === 'gemini-helium' ? busy() : b.generationConfig.thinkingConfig.thinkingLevel === 'high' ? { code: 400, json: { error: { code: 400, message: 'Thinking level HIGH is not supported for this model.' } } } : defaultAi(m, b)); n = gas.ai.sent.length;
      r = api({ op: 'aiAsk', token: ISHI, q: '高が使えない' });
      ok(r.ok && lv(n) === 'helium:medium,3.5-flash-lite:high,3.5-flash-lite:medium' && r.item.note === 'Gemini Helium は Google 側が混んでいたので、Gemini 3.5 Flash-Lite で答えました', '「高」が使えないと言われたら、同じ Flash-Lite に「中」で聞き直す');
      clearBusy(); gas.ai.respond = () => busy(); n = gas.ai.sent.length;
      api({ op: 'aiAsk', token: ISHI, q: '全部混雑' });
      ok(/^helium:medium,3\.5-flash-lite:high,3\.1-flash-lite:high,3\.6-flash:medium/.test(lv(n)), '予備の 3.6 Flash などは「中」のまま');
      clearBusy(); gas.ai.respond = defaultAi;
    }
    // ---- 待つ長さの頼み方が使えないと言われても、質問は失敗させない ----
    [['timeoutSeconds'], ['header'], ['timeoutSeconds', 'header']].forEach((rj) => {
      gas.ai.reject = rj; n = gas.ai.sent.length; clearBusy();
      r = api({ op: 'aiAsk', token: ISHI, q: '使えない引数' });
      const l = gas.ai.sent[gas.ai.sent.length - 1];
      ok(r.ok && gas.ai.sent.length === n + 1 && l.model === 'gemini-helium' && (l.wait === undefined) === (rj.indexOf('timeoutSeconds') >= 0) && (l.srv === undefined) === (rj.indexOf('header') >= 0) && l.key, '「' + rj.join('・') + '」が使えないと言われたら、それだけ外して同じモデルにもう一度頼む');
    });
    gas.ai.reject = null;
    // ---- 同じ秒に入った質問の順番 ----
    {
      const TH = 't00aa11bb33', q3 = ['あ', 'い', 'う'].map((q) => api({ op: 'aiAsk', token: ISHI, q: '順番' + q, thread: TH }).item), sh = gas.sheet('AIとの会話'), hd = sh.data[0], ci = hd.indexOf('ID'), ct = hd.indexOf('日時');
      const rs = q3.map((x) => sh.data.findIndex((d) => d[ci] === x.id));
      rs.forEach((i) => { sh.data[i][ct] = sh.data[rs[0]][ct]; }); if (gas.forget) gas.forget();
      const seq = api({ op: 'aiChats', token: ISHI }).items.filter((x) => x.th === TH).map((x) => x.q).join();
      ok(rs.every((i) => i > 0) && seq === '順番う,順番い,順番あ', '同じ秒に入った質問も、履歴は新しい順のまま（' + seq + '）');
      const rd = api({ op: 'aiAsk', token: ISHI, q: '順番い2', thread: TH, from: q3[1].id }), left = api({ op: 'aiChats', token: ISHI }).items.filter((x) => x.th === TH).map((x) => x.q).sort().join();
      ok(rd.ok && rd.replaced.length === 2 && left === '順番あ,順番い2', '同じ秒の質問の2つ目を直すと、2つ目から先だけが置きかわる（' + left + '）');
    }
    // ---- 保存できなくても答えは返す ----
    n = gas.sheet('AIとの会話').data.length;
    gas.spy('insert_', () => { throw new Error('いま混み合っています'); });
    r = api({ op: 'aiAsk', token: ISHI, q: '保存できない', rid: 'rid-t17-nosave' });
    pg2 = api({ op: 'aiProgress', token: ISHI, rid: 'rid-t17-nosave' }).p;
    ok(r.ok && /テストのAIの答え/.test(r.item.a) && r.item.nosave === 1 && r.item.id === '' && gas.sheet('AIとの会話').data.length === n && pg2.done.item.nosave === 1 && pg2.steps.some((x) => x.k === 'save' && x.ng), '保存が混み合ってできなくても、できた答えは返す（履歴に残っていない印つき）');
    // ---- 同時に10人まで・1日の上限 ----
    const runs = (k, who, ago) => { const o = {}; for (let i = 0; i < k; i++) o['r' + i] = [Date.now() + gas.clock.offset - (ago || 0), who]; gas.cache.put('ai-runs', JSON.stringify(o)); };
    ok(gas.cache.get('ai-runs') === '{}', '答え終わった質問は、同時の数から外れる');
    runs(10, 'だれか'); n = gas.ai.sent.length;
    r = api({ op: 'aiAsk', token: ISHI, q: '11人目', rid: 'rid-t17-wait1' });
    ok(r.error === 'ai_wait' && /同時に10人まで/.test(r.message) && gas.ai.sent.length === n && api({ op: 'aiProgress', token: ISHI, rid: 'rid-t17-wait1' }).p === null, '同時に10人をこえたら、始めずに「順番待ち」と返す');
    runs(9, 'だれか'); ok(api({ op: 'aiAsk', token: ISHI, q: '10人目' }).ok, '10人目までは始まる');
    runs(10, 'だれか', 366000); ok(api({ op: 'aiAsk', token: ISHI, q: '古い印' }).ok, '6分より前の印は数えない');
    const used9 = api({ op: 'aiChats', token: ISHI }).used;
    api({ op: 'aiSettings', token: A, save: true, on: true, perDay: String(used9 + 1), staffPerDay: '' });
    runs(1, id['石川 大地']);
    r = api({ op: 'aiAsk', token: ISHI, q: '同時に2つ' });
    ok(r.error === 'ai_own', '答えている途中の分も数える（同時に送って、1日の上限をこえられないように）');
    gas.cache.put('ai-runs', '{}'); ok(api({ op: 'aiAsk', token: ISHI, q: '最後の1回' }).ok && api({ op: 'aiAsk', token: ISHI, q: 'もう1回' }).error === 'ai_limit', '終われば、残りの1回は使える');
    api({ op: 'aiSettings', token: A, save: true, on: true, perDay: '', staffPerDay: '' });
    // ---- ほかの操作を重くしない ----
    const dv = gas.props.getProperty('DV');
    const z1 = api({ op: 'aiAsk', token: ISHI, q: '重さ' }); api({ op: 'aiThread', token: ISHI, thread: z1.item.th, act: 'rename', title: 'あ' }); api({ op: 'aiThread', token: ISHI, thread: z1.item.th, act: 'delete' });
    ok(gas.props.getProperty('DV') === dv, 'AIに聞く・題を変える・消すでは、全員分の作り置き（state）を捨てない');
    gas.cache.clear(); api({ op: 'state', token: ISHI }); api({ op: 'state', token: MG }); api({ op: 'aiAsk', token: ISHI, q: '覚え' });
    ok(!Object.keys(gas.cache._all).some((k) => /^t:aiChats:/.test(k)) && Object.keys(gas.cache._all).some((k) => /^t:menus:/.test(k)), 'AIとの会話は、共通の表の覚えに入れない（AIに関係ない操作では読まない）');
    r = api({ op: 'aiAsk', token: ISHI, q: '様子見', rid: 'rid-t17-poll1' });
    const cnt = () => Object.keys(gas.cache._all).filter((k) => /^rl:w:/.test(k)).map((k) => +gas.cache._all[k]).reduce((a, b) => a + b, 0), c0 = cnt();
    gas.setRateLimit({ six: 1 });
    const polls = Array.from({ length: 20 }, () => api({ op: 'aiProgress', token: ISHI, rid: 'rid-t17-poll1' }));
    ok(polls.every((x) => x.ok && x.p && x.p.done && !('tk' in x.p) && !('who' in x.p) && typeof x.now === 'number') && cnt() === c0, '待っている間の様子見は、部全体の回数の制限に数えない・制限中でも返す（印は返さない）');
    gas.setRateLimit({ six: 1e9 });
    ok(api({ op: 'aiProgress', token: MG, rid: 'rid-t17-poll1' }).p === null && api({ op: 'aiProgress', token: 'x'.repeat(40), rid: 'rid-t17-poll1' }).error === 'auth' && api({ op: 'aiProgress', token: ISHI, rid: 'rid-t17-none1' }).p === null, '速い道でも、読めるのは聞いた本人だけ');
    // ---- 名前をかえる ----
    const mk2 = gas.run('aiMasker_', [{ id: 'p1', name: '今 太郎' }, { id: 'p2', name: '中間 健' }, { id: 'p3', name: '林 大輔' }, { id: 'p4', name: '山田 元気' }, { id: 'p5', name: '東 翔' }]);
    ok(mk2.mask('今は中間の重さで、元気にやる') === '今は中間の重さで、元気にやる' && mk2.mask('今さんと中間くんと元気くん') === '部員Aさんと部員Bくんと部員Dくん', '「今」「中間」「元気」など、ふつうの言葉でもある名前は「さん・くん」がつくときだけかえる');
    ok(mk2.mask('林の中を走る。林が休んだ。東に向く。東は来た') === '林の中を走る。部員Cが休んだ。東に向く。部員Eは来た' && mk2.mask('今 太郎と中間健') === '部員Aと部員B', '「林の中」「東に向く」など場所や方角はかえない（人のときと、姓名はかえる）');
    clearBusy(); gas.ai.respond = defaultAi;

    // ===== 2.32.0-t20（精査 12/22 の 3・8・15〜18番。直る前なら落ちる形で書いてある） =====
    const rowsOf = (th) => api({ op: 'aiChats', token: ISHI }).items.filter((x) => x.th === th), usedNow = () => api({ op: 'aiChats', token: ISHI }).used;
    // ---- 種目名に書いた人の名前も「部員A」にかえる。下書き・グラフの種目名は、もとの書き方にもどす ----
    {
      const day = api({ op: 'state', token: ISHI }).today, EXN = '森 健太くんの補助でスクワット';
      ok(api({ op: 'saveWorkout', token: ISHI, date: day, items: [{ n: EXN, w: 80, r: 5, s: 3 }] }).ok, '（準備）種目名に人の名前を書いて残す');
      r = api({ op: 'aiAsk', token: ISHI, q: '次は？', ref: '森 健太スペシャル', ctx: '説明', exs: [{ n: '森健太プレス', t: '森 健太が考えた種目' }] });
      const t = lastText(), lab = (t.match(/(部員[A-Z]+)くんの補助でスクワット/) || [])[1] || '';
      ok(r.ok && lab && !/森 ?健太/.test(JSON.stringify(lastSent().body)) && t.indexOf('■ 種目の説明：' + lab + 'スペシャル') >= 0 && t.indexOf('■ 種目の説明：' + lab + 'プレス') >= 0, '自分の記録の種目名・種目の説明の名前に人の名前があっても、「部員A」にかえて送る');
      gas.ai.respond = asJ({ answer: '下書きです。', rec: { type: 'workout', date: day, mode: 'new', items: [{ n: lab + 'くんの補助でスクワット', w: 82.5, r: 5, s: 3 }, { n: lab + 'プレス', w: 40, r: 10, s: 3 }, { n: lab + 'ロウ', w: 30, r: 10, s: 3 }, { n: 'ベンチプレス', w: 60, r: 8, s: 3 }], note: lab + 'と一緒' }, chart: { kind: 'lift', ex: lab + 'くんの補助でスクワット', title: '伸び' } });
      r = api({ op: 'aiAsk', token: ISHI, q: '入れて', exs: [{ n: '森健太プレス', t: '説明' }] });
      const act = r.item.act || {}, ns = ((act.rec || {}).items || []).map((x) => x.n).join('｜');
      ok(ns === EXN + '｜森健太プレス｜森 健太ロウ｜ベンチプレス', '下書きの種目名は、前に書いた種目名・送った種目名と同じ書き方にもどる。なければ名前にもどす（' + ns + '）');
      ok((act.chart || {}).ex === EXN && act.rec.note === '森 健太と一緒', 'グラフの種目名・メモも、もとの名前にもどる');
      clearBusy(); gas.ai.respond = defaultAi;
    }
    // ---- 作り直しを止める：保存する直前に届いたら前の答えのまま。書いたあとなら、そう伝える ----
    {
      const q1 = api({ op: 'aiAsk', token: ISHI, q: '止める前の質問' }).item;
      let st = null;
      gas.interleave('withLock_', () => { st = api({ op: 'aiStop', token: ISHI, rid: 'rid-t20-stop1' }); }, { before: true });
      r = api({ op: 'aiAsk', token: ISHI, q: '止める前の質問', thread: q1.th, from: q1.id, rid: 'rid-t20-stop1' });
      ok(r.error === 'ai_stopped' && st && st.ok && !st.late && rowsOf(q1.th).length === 1 && rowsOf(q1.th)[0].id === q1.id && row(q1.id)['質問'] === '止める前の質問', '答えができてから保存するまでの間に止めても、前の答えのまま残る');
      r = api({ op: 'aiAsk', token: ISHI, q: '止める前の質問', thread: q1.th, from: q1.id, rid: 'rid-t20-stop2' });
      st = api({ op: 'aiStop', token: ISHI, rid: 'rid-t20-stop2' });
      ok(r.ok && st.ok && st.late === true && rowsOf(q1.th).length === 1 && rowsOf(q1.th)[0].id === r.item.id, 'もう置きかわったあとに止めると、「間に合わなかった」と返る');
      ok(api({ op: 'aiStop', token: MG, rid: 'rid-t20-stop2' }).late === false, 'ほかの人の番号では、「間に合わなかった」とは返らない');
      gas.spy('insert_', () => { throw new Error('いま混み合っています'); });
      const r2 = api({ op: 'aiAsk', token: ISHI, q: '書けない', thread: q1.th, from: r.item.id, rid: 'rid-t20-stop3' });
      ok(r2.ok && r2.item.nosave === 1 && api({ op: 'aiStop', token: ISHI, rid: 'rid-t20-stop3' }).late === false && rowsOf(q1.th)[0].id === r.item.id, '書けなかったときは、前の答えのまま（「間に合わなかった」とも返さない）');
    }
    // ---- 2台で同時に作り直しても、答えは1つだけ残る ----
    {
      const q1 = api({ op: 'aiAsk', token: ISHI, q: '2台で作り直す' }).item, u0 = usedNow();
      let b2 = null;
      gas.interleave('aiFetch_', () => { b2 = api({ op: 'aiAsk', token: ISHI, q: '2台で作り直す', thread: q1.th, from: q1.id, style: 'long', rid: 'rid-t20-two2' }); });
      r = api({ op: 'aiAsk', token: ISHI, q: '2台で作り直す', thread: q1.th, from: q1.id, style: 'short', rid: 'rid-t20-two1' });
      ok(b2 && b2.ok && r.error === 'not_found' && /ほかの画面/.test(r.message) && rowsOf(q1.th).length === 1 && rowsOf(q1.th)[0].id === b2.item.id && usedNow() === u0 + 1, '2台で同じ答えを同時に作り直しても、残るのは先にできた1つだけ');
    }
    // ---- 答えを待つ間に会話を消した：答えは見せるが、履歴には残さない ----
    {
      const q1 = api({ op: 'aiAsk', token: ISHI, q: '消す会話の1つ目' }).item, q2 = api({ op: 'aiAsk', token: ISHI, q: '消す会話の2つ目', thread: q1.th }).item;
      gas.interleave('aiFetch_', () => { api({ op: 'aiThread', token: ISHI, thread: q1.th, act: 'delete' }); });
      r = api({ op: 'aiAsk', token: ISHI, q: '消す会話の3つ目', thread: q1.th, rid: 'rid-t20-gone1' });
      const pg = api({ op: 'aiProgress', token: ISHI, rid: 'rid-t20-gone1' }).p;
      ok(q2.id && r.ok && /テストのAIの答え/.test(r.item.a) && r.item.nosave === 2 && r.item.id === '' && !rowsOf(q1.th).length && pg.steps.some((x) => x.k === 'save' && x.ng === 2), '待っている間にほかの画面で会話を消したら、答えは出すが履歴には残さない');
      // 1つ前の質問だけ置きかわったとき（会話は残っている）は、残す
      const p1 = api({ op: 'aiAsk', token: ISHI, q: '続ける会話の1つ目' }).item, p2 = api({ op: 'aiAsk', token: ISHI, q: '続ける会話の2つ目', thread: p1.th }).item;
      gas.interleave('aiFetch_', () => { api({ op: 'aiAsk', token: ISHI, q: '続ける会話の2つ目を直した', thread: p1.th, from: p2.id }); });
      r = api({ op: 'aiAsk', token: ISHI, q: '続ける会話の3つ目', thread: p1.th });
      ok(r.ok && !r.item.nosave && rowsOf(p1.th).map((x) => x.q).sort().join() === '続ける会話の1つ目,続ける会話の2つ目を直した,続ける会話の3つ目', '会話が残っていれば、前の質問がほかの画面で直されていても、新しい答えは残す');
    }
    // ---- 止めた番号の質問が、あとから届いたら、始めずに終わる ----
    {
      const u0 = usedNow(); n = gas.ai.sent.length;
      api({ op: 'aiStop', token: ISHI, rid: 'rid-t20-late1' });
      r = api({ op: 'aiAsk', token: ISHI, q: 'おくれて届いた', rid: 'rid-t20-late1' });
      ok(r.error === 'ai_stopped' && gas.ai.sent.length === n && usedNow() === u0 && !api({ op: 'aiChats', token: ISHI }).items.some((x) => x.q === 'おくれて届いた') && !Object.keys(JSON.parse(gas.cache.get('ai-runs') || '{}')).length,
        '画面が送り直したあとに、前の分がおくれて届いても、Google には聞かず、回数にも履歴にも入らない');
    }
    // ---- 管理者が添付をオフにしたら、前に付けたファイルも使わない ----
    {
      const f1 = api({ op: 'aiFileStart', token: ISHI, kind: 'image', mime: 'image/jpeg', name: 'a.jpg', size: 10, data: Buffer.alloc(10, 7).toString('base64') }).file;
      const q1 = api({ op: 'aiAsk', token: ISHI, q: 'このフォームは？', files: [f1] }).item, hasFile = () => JSON.stringify(lastSent().body).indexOf('fileData') >= 0;
      ok(q1.id && hasFile(), '（準備）写真を付けて聞く');
      api({ op: 'aiSettings', token: A, save: true, on: true, perDay: '', staffPerDay: '', files: false }); n = gas.ai.sent.length;
      r = api({ op: 'aiAsk', token: ISHI, q: 'このフォームは？', thread: q1.th, from: q1.id });
      ok(r.error === 'ai_files_off' && /管理者がオフにしている/.test(r.message) && gas.ai.sent.length === n && rowsOf(q1.th)[0].id === q1.id, '添付がオフの間は、ファイルを付けた質問の作り直しを断る（前の答えはそのまま）');
      r = api({ op: 'aiAsk', token: ISHI, q: '続きを聞く', thread: q1.th });
      ok(r.ok && gas.ai.sent.length === n + 1 && !hasFile() && /このフォームは？/.test(JSON.stringify(lastSent().body.contents[0])), '続きの質問には答えるが、前のファイルは渡さない（文は渡す）');
      api({ op: 'aiSettings', token: A, save: true, on: true, perDay: '', staffPerDay: '', files: true });
      ok(api({ op: 'aiAsk', token: ISHI, q: 'もう一度', thread: q1.th }).ok && hasFile(), 'オンにもどすと、また見て答える');
    }
    clearBusy(); gas.ai.respond = defaultAi;
  }
  r = api({ op: 'aiSettings', token: A, save: true, on: false, clearKey: true });
  ok(r.ok && !r.ai.on && !r.ai.keySet && api({ op: 'aiAsk', token: ISHI, q: 'x' }).error === 'ai_off', 'オフにしてキーを消すと使えない');
}

section('操作のしやすさ（2.33.0）：自分が送った要望・通知を押したときに開く画面');
{
  const lg = (name, pin) => api({ op: 'login', memberId: id[name], pin: pin }).token;
  const MRt = lg('森 健太', 'mori-pin-1'), IHt = lg('石川 大地', 'ishi-pin-1');
  const day = (k) => jst(-k * 1440).slice(0, 10), off0 = gas.clock.offset;
  // 自分が送った要望・不具合
  ok(api({ op: 'feedbackMine' }).error && api({ op: 'feedbackMine', token: 'x'.repeat(40) }).error, 'ログインしていないと、送った要望は見られない');
  const m0 = api({ op: 'feedbackMine', token: MRt }).items.length;
  gas.clock.offset += 60000; const f1 = api({ op: 'feedback', token: MRt, kind: 'idea', text: '森の1つ目', device: 'f330f330f330f330' });
  gas.clock.offset += 60000; const f2 = api({ op: 'feedback', token: MRt, kind: 'bug', text: '森の2つ目', device: 'f330f330f330f330' });
  gas.clock.offset += 60000; const f3 = api({ op: 'feedback', token: IHt, kind: 'bug', text: '石川の分', device: 'f331f331f331f331' });
  ok(f1.ok && f2.ok && f3.ok, '（準備）2人が要望を送る' + JSON.stringify([f1.error, f2.error, f3.error]));
  let mine = api({ op: 'feedbackMine', token: MRt }).items;
  ok(mine.length === m0 + 2 && mine[0].text === '森の2つ目' && mine[1].text === '森の1つ目' && !mine.some((x) => x.text === '石川の分'), '自分の分だけが、新しい順に出る');
  ok(!mine[0].done && !mine[0].doneAt && Object.keys(mine[0]).sort().join(',') === 'at,done,doneAt,id,kind,text', '返すのは、中身と対応済みかどうかだけ（端末の印などは返さない）');
  ok(api({ op: 'feedbackDone', token: A, id: mine[1].id, done: true }).ok, '（準備）管理者が1つ目を「対応済み」に');
  mine = api({ op: 'feedbackMine', token: MRt }).items;
  ok(mine[1].done && mine[1].doneAt && !mine[0].done, '「対応済み」になったことが、送った人に見える');
  ok(api({ op: 'feedbackDone', token: A, id: mine[1].id, done: false }).ok && !api({ op: 'feedbackMine', token: MRt }).items[1].done, '管理者が戻したら、「まだ」に戻る');
  ok(api({ op: 'feedbackMine', token: MRt, memberId: id['石川 大地'], fromId: id['石川 大地'] }).items.every((x) => x.text !== '石川の分'), 'ほかの人のIDを付けて頼んでも、自分の分しか返さない');
  // 通知を押したときに開く画面
  const EP1 = 'https://web.push.apple.com/nav-cap', EP2 = 'https://web.push.apple.com/nav-mori', last = (ep) => { const l = api({ op: 'pushInbox', endpoint: ep }).messages; return l[l.length - 1] || {}; }; // 読むと消える：1回だけ読む
  const toMe = (x, t) => x.url === './#member/' + id['森 健太'] + '/exempt' && t.test(x.title);
  ok(api({ op: 'pushRegister', token: A, sub: { endpoint: EP1 }, kinds: ['exreq'] }).ok && api({ op: 'pushRegister', token: MRt, sub: { endpoint: EP2 }, memberId: id['森 健太'], kinds: ['goal'] }).ok, '（準備）管理者と森さんが通知をオン');
  let q = api({ op: 'exemptRequest', token: MRt, from: day(20), to: day(21), reason: '試験', note: '' });
  ok(q.ok && last(EP1).url === './#home/exreq', '免除の申し込みの通知：押すと、認める画面が直接開く（#home/exreq）');
  const rid = () => api({ op: 'state', token: A }).exReqs.find((x) => x.m === id['森 健太'] && x.st === 'pending');
  ok(api({ op: 'exemptDecide', token: A, id: rid().id, ok: false, answer: '日をまちがえていませんか' }).ok && toMe(last(EP2), /認められませんでした/), '認められなかった通知：押すと、自分のページの「免除」が開く');
  q = api({ op: 'exemptRequest', token: MRt, from: day(20), to: day(21), reason: '試験', note: '' });
  ok(q.ok && api({ op: 'exemptDecide', token: A, id: rid().id, ok: true }).ok && toMe(last(EP2), /認められました/), '認められた通知も同じ');
  gas.clock.offset = off0; api({ op: 'pushUnregister', endpoint: EP1 }); api({ op: 'pushUnregister', endpoint: EP2 });
}

section('ログイン・登録の返事に、その人の最新の情報を付ける（2.34.0）・ふだんの期間なら作り置き');
{
  const D = { device: 'f340f340f340f340' }, strip = (x) => tcStrip(x), pin = 'login-pin-34';
  const m = api({ op: 'state', token: A }).members.find((x) => x.name === '小川 陽向');
  api({ op: 'unregister', token: A, memberId: m.id });
  let g = api0(Object.assign({ op: 'register', memberId: m.id, pin: pin, deviceName: 'Android', after: {} }, D));
  ok(g.ok && g.token && g._state && g._state.ok && g._state.me.id === m.id && Array.isArray(g._state.members), '登録の返事に、その人の情報が付いてくる', g._state && Object.keys(g._state).length);
  g = api0(Object.assign({ op: 'login', memberId: m.id, pin: pin, deviceName: 'Android', after: {} }, D));
  ok(g.ok && strip(g._state) === strip(api0(Object.assign({ op: 'state', token: g.token }, D))) && typeof g._state.now === 'number', 'ログインの返事の情報は、あとから読んだものと同じ');
  const o = api0(Object.assign({ op: 'login', memberId: m.id, pin: pin, deviceName: 'Android', token: A, after: {} }, D));
  ok(o._state.me.id === m.id && o._state.me.perm === 'member' && !o._state.regs, '前にほかの人（管理者）がログインしていた端末でも、付いてくるのは、いまログインした人の情報', o._state.me);
  ok(!api0(Object.assign({ op: 'login', memberId: m.id, pin: pin, deviceName: 'Android' }, D))._state, '頼まれなければ付けない（前の版の画面）');
  const b = api0(Object.assign({ op: 'login', memberId: m.id, pin: 'chigau-pin', after: {} }, D)); ok(!b.ok && !b._state && b.error === 'login_failed', '暗証番号がちがえば、何も付けない', b);
  const gs = api({ op: 'guestSave', token: A, name: '見学 三郎', note: '' }), gl = api0(Object.assign({ op: 'login', memberId: gs.guest.id, pin: gs.tempPin, after: {} }, D));
  ok(gl.ok && gl._state && gl._state.pinGate && !gl._state.members, '最初の暗証番号のままの人には、変えるまで中身を付けない', gl._state && Object.keys(gl._state)); api({ op: 'guestDelete', token: A, id: gs.guest.id });
  // 作り置き
  const tk = o.token, T0 = (q) => api0(Object.assign({ op: 'state', token: tk, timing: 1 }, D, q || {})), s0 = T0(), rg = s0.range, hit = (x) => !!(x._t && x._t.laps && 'pubHit' in x._t.laps);
  const s1 = T0({ from: rg.from, to: rg.to }); ok(hit(s1) && strip(s0) === strip(s1), 'ふだんと同じ期間を付けて読んでも（アプリに戻ったとき）、作り置きを使う。中身も同じ', s1._t && s1._t.laps);
  const s2 = T0({ from: L.addDays(rg.from, -1), to: rg.to }); ok(!hit(s2) && s2.range.from === L.addDays(rg.from, -1) && s2.records.length >= s1.records.length, 'ちがう期間なら、その期間で作る', s2.range);
}

section('シートのキャッシュ');
ok(afChecks > 10 && !afBad.length, '書いたあとに一緒に返す最新の情報は、読み直したものと同じ（' + afChecks + '回）' + (afBad.length ? '：違い ' + afBad.slice(0, 6).join(' / ') : ''));
ok(tcChecks > 20 && !tcBad.length, 'キャッシュから読んだ state は、シートから読んだものと同じ（' + tcChecks + '回）' + (tcBad.length ? '：違い ' + tcBad.slice(0, 5).join(' / ') : ''));
console.log('\n==============================');
console.log('合格 ' + pass + ' / 不合格 ' + fail);
if (fail) { console.log('不合格：\n- ' + failed.join('\n- ')); process.exit(1); }
