// 2回目の監査（2026-12-05〜06）で直した所の自動テスト：node dev/test-audit2.js
// 本番と同じ「全員ログイン（setlog）」の模擬環境で、直した不具合がもう起きないことを確かめる
const { create, seedMaster } = require('./mock-gas');
const L = require('../logic.js');

let pass = 0, fail = 0;
const failed = [];
function section(t) { console.log('\n■ ' + t); }
function ok(cond, label) { if (cond) { pass++; console.log('  ✓ ' + label); } else { fail++; failed.push(label); console.log('  ✗ ' + label); } }

/** 本番と同じ設定の模擬環境（管理者・副主将・マネージャー・選手） */
function env(today) {
  const gas = create();
  gas.setToday(today || '2026-11-17');
  seedMaster(gas, [
    { name: '橋本 侑青', grade: '4年' }, { name: '前田 剛', grade: '4年' }, { name: '石川 大地', grade: '4年', role: '主将' },
    { name: '森 健太', grade: '3年', role: '副主将' }, { name: '小川 陽向', grade: '3年' }, { name: 'マネ 花子', grade: '2年', role: 'マネージャー' },
    { name: 'マネ 次郎', grade: '1年', role: 'マネージャー' }
  ]);
  gas.props.setProperty('SETLOG', '1');
  const api = gas.api;
  const adminPin = gas.run('registerAdmin_', '橋本 侑青');
  const id = {};
  (api({ op: 'state' }).people || []).forEach((p) => { id[p.name] = p.id; });
  let r = api({ op: 'login', memberId: id['橋本 侑青'], pin: adminPin });
  api({ op: 'changePin', token: r.token, oldPin: adminPin, newPin: 'admin-pin-01' });
  const A = api({ op: 'login', memberId: id['橋本 侑青'], pin: 'admin-pin-01' }).token;
  const reg = (name, pin) => { const x = api({ op: 'register', memberId: id[name], pin: pin || 'pin-' + name.length + '-abcdef', deviceName: 'Android' }); if (!x.ok) throw new Error('register ' + name + ' ' + JSON.stringify(x)); return x.token; };
  const vid = Buffer.from('fake-video-' + 'x'.repeat(2000)).toString('base64');
  const thumb = Buffer.from('fake-jpeg').toString('base64');
  const setNow = (d, hm) => { gas.clock.offset = new Date(d + 'T' + hm + ':00+09:00').getTime() - Date.now(); gas.forget(); };
  const jst = (minAgo) => new Date(Date.now() + gas.clock.offset + 9 * 3600000 - (minAgo || 0) * 60000).toISOString().replace('T', ' ').slice(0, 19);
  const code = (d) => gas.run('withReq', (f) => f.clipCode_(d));
  const clip = (tok, at) => { at = at || jst(0.5); return api({ op: 'clipUpload', token: tok, mime: 'video/mp4', data: vid, thumb, recordedAt: at, code: code(L.dayOfAt(at)) }); };
  const clipStart = (tok, at) => { at = at || jst(0.5); return api({ op: 'clipStart', token: tok, mime: 'video/mp4', thumb, recordedAt: at, code: code(L.dayOfAt(at)) }); };
  return { gas, api, id, A, reg, setNow, jst, code, clip, clipStart };
}

section('A-001：動画で付いた「実施した」でも「記録の節目」の通知が届く');
{
  const E = env('2026-11-02');
  const MO = E.reg('前田 剛', 'maeda-pin-1');
  const EP = 'https://fcm.googleapis.com/fcm/send/audit2-ms:APA91b-test';
  E.api({ op: 'pushRegister', token: MO, sub: { endpoint: EP }, kinds: ['milestone'] });
  const titles = [];
  ['2026-11-02', '2026-11-09', '2026-11-16'].forEach((ws) => [0, 2, 4, 5].forEach((k) => {
    const d = L.addDays(ws, k);
    E.setNow(d, '19:00');
    const r = k % 2 ? E.clipStart(MO) : E.clip(MO); // 送り方の2通り（1回で送る／「送る」のメモを書き出す）
    if (!r.ok) titles.push('error ' + r.error);
    E.api({ op: 'state', token: E.A }); // メモの書き出し（ほかの人の読み込み）
    (E.api({ op: 'pushInbox', endpoint: EP }).messages || []).forEach((m) => titles.push(d + ' ' + m.title));
  }));
  ok(titles.some((t) => /通算10回/.test(t)), '通算10回の節目が届く（' + titles.join(' / ') + '）');
  ok(titles.some((t) => /週連続/.test(t)), '週の目標の連続（自己ベスト）が届く');
  ok(titles.filter((t) => /通算10回/.test(t)).length === 1, '同じ節目は1回だけ');
}

section('A-003・D-005：ほぼ同時に届いた2本目は、ロックの中で取り消しにする（1日1本）');
{
  const E = env();
  const T = E.reg('小川 陽向');
  const today = E.gas.run('today_');
  const send = (at) => E.api({ op: 'clipStart', token: T, mime: 'video/mp4', thumb: '', recordedAt: at, code: E.code(today) });
  let second = null;
  E.gas.interleave('clipDayTaken_', () => { second = send(today + ' 11:41:00'); });
  const first = send(today + ' 11:40:00');
  E.api({ op: 'state', token: E.A });
  const rows = E.gas.sheet('動画').data.slice(1).filter((r) => r[1] === E.id['小川 陽向'] && r[2] === today);
  const st = rows.map((r) => r[9]).sort();
  ok(first.ok && second && second.ok && rows.length === 2 && st.join() === '取り消し,実施した', '2本とも受け取るが、シートに書くときに2本目は取り消し（' + st.join('・') + '）');
  ok(E.gas.sheet('動画').data.slice(1).some((r) => String(r.join('|')).indexOf('動画は1日1本') >= 0), '取り消しの理由に「動画は1日1本」');
  ok(send(today + ' 11:42:00').error === 'too_many', 'そのあとの3本目は too_many');
}

section('A-004・D-003：マックスは入れた種目だけ書きかえる（空の種目とメモは残す）');
{
  const E = env();
  const P = E.reg('前田 剛', 'maeda-pin-1');
  const LD = E.reg('森 健太', 'mori-pin-1');
  const PID = E.id['前田 剛'], d = '2026-11-17';
  const get = () => E.api({ op: 'state', token: E.A }).maxes.find((x) => x[1] === PID && x[2] === d);
  ok(E.api({ op: 'saveMax', token: P, rows: [{ memberId: PID, date: d, sq: '150', dl: '180', note: 'ベルトあり' }] }).ok, '本人がスクワット・デッド・メモ');
  ok(E.api({ op: 'saveMax', token: LD, rows: [{ memberId: PID, date: d, bp: '100' }, { memberId: E.id['小川 陽向'], date: d, bp: '90' }] }).ok, '幹部がまとめてベンチだけ');
  let x = get();
  ok(x && x[3] === 100 && x[4] === 150 && x[5] === 180 && x[6] === 'ベルトあり', 'ベンチが入り、スクワット・デッド・メモは残る（' + JSON.stringify(x && x.slice(3, 7)) + '）');
  ok(E.api({ op: 'saveMax', token: P, rows: [{ memberId: PID, date: d, bp: '105', sq: '', dl: '', note: '', replace: true }] }).ok, '「直す」は見せた値で置きかえる');
  x = get();
  ok(x && x[3] === 105 && x[4] === null && x[5] === null && !x[6], '「直す」では空にした種目とメモが消える');
  const bad = E.api({ op: 'saveMax', token: LD, rows: [{ memberId: PID, date: d, bp: '999' }, { memberId: E.id['小川 陽向'], date: d, bp: '90' }] });
  ok(bad.error === 'bad_number' && /^前田 剛 さん：/.test(bad.message), 'まとめて入れるときのエラーに名前が付く（' + bad.message + '）');
  // 体重も同じ（まとめて入れても、その日のメモが消えない）
  ok(E.api({ op: 'saveBody', token: LD, rows: [{ memberId: PID, date: d, weight: '80', fat: '', muscle: '', note: '朝・練習前' }] }).ok, '体重とメモ');
  ok(E.api({ op: 'saveBody', token: LD, rows: [{ memberId: PID, date: d, weight: '81', fat: '', muscle: '' }, { memberId: E.id['小川 陽向'], date: d, weight: '70', fat: '', muscle: '' }] }).ok, 'まとめて体重だけ');
  const b = E.api({ op: 'state', token: E.A }).body;
  const bx = (b || []).find((y) => y[1] === PID && y[2] === d);
  ok(bx && JSON.stringify(bx).indexOf('81') >= 0 && JSON.stringify(bx).indexOf('朝・練習前') >= 0, '体重は書きかわり、メモは残る（' + JSON.stringify(bx) + '）');
}

section('A-005：週の途中で入部した週は数えない（退部した週と同じ）');
{
  const m = { id: 'j', player: true, active: true, start: '2026-11-14', left: '' };
  const idx = L.buildIndex({ records: [], exempts: [], menus: [] });
  const ws = L.goalWeeks(idx, m, '2026-11-01', '2026-11-30', '2026-11-30', 3).map((w) => w.from);
  ok(ws.indexOf('2026-11-09') < 0 && ws.indexOf('2026-11-16') >= 0, '入部した週（11/9〜）は入れず、次の週から数える（' + ws.join(',') + '）');
  ok(L.weekNeed(idx, m, '2026-11-09', 3).need === 0 && L.weekNeed(idx, m, '2026-11-16', 3).need === 3, '入部した週の必要回数は0（「今週あと○回」も送らない）');
  const m2 = Object.assign({}, m, { start: '2026-11-09' });
  ok(L.goalWeeks(idx, m2, '2026-11-01', '2026-11-30', '2026-11-30', 3).some((w) => w.from === '2026-11-09'), '月曜に入部した週は、ふつうに数える');
}

section('D-002：最初の暗証番号のままでは、変更するまで何も見られない');
{
  const E = env();
  const r = E.api({ op: 'resetPin', token: E.A, id: E.id['マネ 次郎'] });
  const T = E.api({ op: 'login', memberId: E.id['マネ 次郎'], pin: r.tempPin }).token;
  const st = E.api({ op: 'state', token: T });
  ok(st.ok && st.pinGate && st.me && st.me.mustChange && !st.members && !st.exempts && !st.records, 'state は暗証番号を変える画面に要る分だけ');
  ok(E.api({ op: 'memberHistory', token: T, memberId: E.id['前田 剛'] }).error === 'must_change_pin', '部員の履歴は読めない');
  ok(E.api({ op: 'pushRegister', token: T, sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/d002:APA91b' }, kinds: ['clipq'] }).error === 'must_change_pin', '通知の登録もできない');
  ok(E.api({ op: 'changePin', token: T, oldPin: r.tempPin, newPin: 'jiro-new-pin' }).ok, '暗証番号を変えると');
  const st2 = E.api({ op: 'state', token: T });
  ok(!st2.pinGate && Array.isArray(st2.members) && st2.members.length > 3, 'ふつうに見られる');
}

section('D-006：まちがいが続いても部全体のログインは止めない。1人ずつのロックを長くする');
{
  const E = env();
  ['前田 剛', '小川 陽向', '石川 大地', '森 健太'].forEach((n) => E.reg(n, 'pin-' + n.length + '-zzzzzz'));
  let n = 0;
  for (let k = 0; k < 9; k++) ['前田 剛', '小川 陽向', '石川 大地', '森 健太'].forEach((nm) => { E.api({ op: 'login', memberId: E.id[nm], pin: 'guess-' + n++ }); });
  ok(n >= 30 && E.api({ op: 'login', memberId: E.id['橋本 侑青'], pin: 'admin-pin-01' }).ok, n + '回まちがえても、ほかの人は正しい番号で入れる');
  const r = E.api({ op: 'login', memberId: E.id['前田 剛'], pin: 'pin-4-zzzzzz' });
  ok(r.error === 'locked', 'まちがえた人の名前はロックされている');
}

section('D-001：許可リストに Object の名前（constructor など）は通らない');
{
  const E = env();
  const T = E.reg('前田 剛', 'maeda-pin-1');
  ok(E.api({ op: 'stamp', token: T, target: E.id['小川 陽向'], event: 'g:2026-11-16', kind: 'constructor', device: '0123456789abcdef0123' }).error === 'bad_stamp', '応援の種類');
  ok(E.api({ op: 'clipStart', token: T, mime: 'constructor', thumb: '', recordedAt: E.jst(1), code: E.code('2026-11-17') }).error === 'bad_type', '動画の形式');
  const p = E.api({ op: 'pushRegister', token: T, sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/d001:APA91b' }, kinds: ['constructor', 'toString', 'goal'] });
  ok(p.ok && p.push.kinds.join() === 'goal', '通知の種類（' + (p.push && p.push.kinds.join()) + '）');
  ok(E.api({ op: 'constructor' }).error === 'auth', 'ログインなしで op:constructor');
}

section('D-004：先頭が「\'」の文字も、そのまま残る');
{
  const E = env();
  const T = E.reg('前田 剛', 'maeda-pin-1');
  ok(E.api({ op: 'saveMax', token: T, rows: [{ memberId: E.id['前田 剛'], date: '2026-11-17', bp: '80', note: "'21 の春" }] }).ok, '保存');
  const x = E.api({ op: 'state', token: T }).maxes.find((y) => y[1] === E.id['前田 剛']);
  ok(x && x[6] === "'21 の春", '読み戻しても「\'21 の春」（' + (x && x[6]) + '）');
}

section('D-009：「動画」のシートを手で直したら、1日1本の索引も作り直す');
{
  const E = env();
  const T = E.reg('前田 剛', 'maeda-pin-1');
  ok(E.clip(T).ok, '動画を出す');
  ok(E.gas.cache.get('k:clipidx'), '索引ができている');
  E.gas.run('onEdit', { range: { getSheet: () => ({ getName: () => '動画' }) } });
  ok(!E.gas.cache.get('k:clipidx'), '手で直した（onEdit）あとは索引が消え、次に作り直す');
}

section('F-003：種目の照合（exMatch）を表で引くようにしても、前と同じ種目になる');
{
  const d = require('../media/exdict.json');
  const lib = d.items.map((o) => ({ id: 'd:' + o.id, name: o.n, aliases: o.a || [] }));
  const old = (exercises, token) => { let k = L.exFold(token), best = null, bl = 0; exercises.forEach((x) => [x.name].concat(x.aliases || []).forEach((n) => { const nk = L.exFold(n); if (nk && k.indexOf(nk) === 0 && nk.length > bl) { best = x; bl = nk.length; } })); return best; };
  const toks = [];
  lib.forEach((x) => [x.name].concat(x.aliases).forEach((n) => toks.push(n, n + ' 5×5', n + '（ナロー）', n.slice(0, Math.max(1, n.length - 1)), 'ワイド' + n)));
  const diff = toks.filter((t) => { const a = old(lib, t), b = L.exMatch(lib, t); return (a && a.id) !== (b && b.id); });
  ok(toks.length > 5000 && diff.length === 0, toks.length + '通りの書き方で、前のやり方と同じ（違い ' + diff.length + '）');
  ok(L.exMatch(null, 'ベンチ') === null && L.exMatch([], 'ベンチ') === null, '一覧が空なら null');
  const t0 = Date.now(); for (let i = 0; i < 2000; i++) L.exMatch(lib, toks[i % toks.length]);
  ok(Date.now() - t0 < 500, '2,000回でも速い（' + (Date.now() - t0) + 'ms）');
}

section('F-002：アプリを開いたときに読む動画は7日分。それより前は開いたときに読む（ユーザーの決定）');
{
  const E = env('2026-11-30');
  const T = E.reg('小川 陽向');
  const days = ['2026-11-01', '2026-11-20', '2026-11-23', '2026-11-24', '2026-11-30'];
  days.forEach((d) => { E.setNow(d, '18:00'); ok(E.clip(T).ok, d + ' に動画'); E.api({ op: 'state', token: E.A }); });
  E.setNow('2026-11-30', '19:00');
  // 11/20 の動画は取り消す（印に入らない）
  let st = E.api({ op: 'state', token: E.A });
  const c20 = E.api({ op: 'clips', token: E.A, from: '2026-11-20', to: '2026-11-20' }).clips[0];
  ok(c20 && E.api({ op: 'clipCancel', token: E.A, id: c20.id, reason: 'テスト' }).ok, '11/20 の動画を取り消す');
  st = E.api({ op: 'state', token: T });
  const ds = (st.clips || []).map((c) => c.d).sort();
  ok(ds.length && ds.every((d) => d >= '2026-11-24') && ds.indexOf('2026-11-24') >= 0 && ds.indexOf('2026-11-30') >= 0, 'state の動画は今日を入れて7日分（11/24〜11/30）だけ（' + ds.join(',') + '）');
  const mid = E.id['小川 陽向'];
  ok(Array.isArray(st.clipDays) && st.clipDays.indexOf(mid + '|2026-11-23') >= 0 && st.clipDays.indexOf(mid + '|2026-11-20') < 0 && st.clipDays.indexOf(mid + '|2026-11-01') >= 0 && st.clipDays.indexOf(mid + '|2026-11-24') < 0,
    '7日より前で動画でついた「実施した」の日は印で届く（取り消した 11/20 は入らない）（' + (st.clipDays || []).join(',') + '）');
  const old = E.api({ op: 'clips', token: T, from: '2026-11-23', to: '2026-11-23' });
  ok(old.ok && old.clips.length === 1 && old.clips[0].d === '2026-11-23', '7日より前の日は、開いたときに clips で読める');
  const sz = JSON.stringify(st).length;
  ok(sz > 0, 'state の大きさ ' + sz + ' 文字');
}

section('A-007：使い終わった特例の関数は無い');
{
  const code = require('fs').readFileSync(require('path').join(__dirname, '..', 'gas', 'Code.gs'), 'utf8');
  ok(!/function (fixNightClips|fixLeftDate1205|importMaxFromForm)\b/.test(code) && !/MAX_FORM_SS|LEFT_FIX_1205/.test(code), 'fixNightClips・fixLeftDate1205・importMaxFromForm と定数は無い');
}

console.log('\n==============================');
console.log('合格 ' + pass + ' / 不合格 ' + fail);
if (fail) { console.log('不合格：\n- ' + failed.join('\n- ')); process.exit(1); }
