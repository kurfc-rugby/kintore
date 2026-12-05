// 種目の説明（部で書いたもの）を作る：node dev/exguide-build.js   （2.30.0・第7弾）
//   dev/exguide/*.txt → media/exguide.json（辞典の ID → { m: 筋肉, s: やり方, p: ポイント, c: 気をつけること }）
//   形（1行ずつ）：
//     @ 種目名                 … 辞典（dev/exdict）の日本語名そのまま
//     @ 種目名 < もとの種目名   … もとの種目の中身を写し、下に書いた欄（m・s・p・c）だけ置きかえる
//     m 筋肉:2 筋肉:1 …        … 2＝メイン・1＝サブ。キーは src/app/17-exdict.js の MUSCLES と同じ 28 か所
//     s やり方（1行1手順）   p ポイント   c 気をつけること   # で始まる行はメモ
//   文は部で書いたもの（ほかのサイト・動画の文は写さない）
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const KEYS = ['neck', 'traps_u', 'traps_m', 'delt_f', 'delt_s', 'delt_r', 'chest_u', 'chest_l', 'serratus', 'biceps', 'brachialis', 'triceps', 'forearm_f', 'forearm_e',
  'abs', 'obliques', 'lats', 'teres', 'erectors', 'glute_max', 'glute_med', 'hipflex', 'adductors', 'quads', 'hams', 'calves', 'soleus', 'tibialis'];
const dict = JSON.parse(fs.readFileSync(path.join(ROOT, 'media', 'exdict.json'), 'utf8')).items;
const byName = new Map(dict.map((d) => [d.n, d]));
const errors = [], out = {}, raw = new Map();
const dir = path.join(__dirname, 'exguide');
const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.txt$/.test(f)).sort() : [];
// 1回目：種目ごとに、書いた欄だけを集める（もとの種目は、あとの行に書いてあってもよい）
let cur = null;
files.forEach((f) => {
  cur = null;
  fs.readFileSync(path.join(dir, f), 'utf8').split('\n').forEach((line, i) => {
    const at = f + ':' + (i + 1), t = line.trim();
    if (!t || t[0] === '#') return;
    const tag = t[0], body = t.slice(1).trim();
    if (tag === '@') {
      const mm = body.split('<').map((x) => x.trim()), n = mm[0], d = byName.get(n);
      cur = null;
      if (!d) { errors.push(at + ' 辞典にない種目：' + n); return; }
      if (raw.has(n)) { errors.push(at + ' 2回書いている：' + n); return; }
      cur = { n: n, id: d.id, at: at, base: mm[1] || '', set: {} };
      raw.set(n, cur);
      return;
    }
    if (!cur) { errors.push(at + ' 種目（@）の前に中身がある'); return; }
    const key = { m: 'm', s: 's', p: 'p', c: 'c' }[tag];
    if (!key || (tag !== 'm' && !body)) { errors.push(at + ' 行の形がおかしい：' + t.slice(0, 20)); return; }
    if (!cur.set[key]) cur.set[key] = key === 'm' ? {} : [];
    if (key === 'm') {
      body.split(/\s+/).forEach((x) => {
        const mk = x.match(/^([a-z_]+):([12])$/);
        if (!mk || KEYS.indexOf(mk[1]) < 0) errors.push(at + ' 筋肉の書き方がおかしい：' + x);
        else cur.set.m[mk[1]] = +mk[2];
      });
    } else cur.set[key].push(body);
  });
});
// 2回目：もとの種目の中身を写し、書いた欄だけ置きかえる
const done = new Map();
function resolve(n, seen) {
  if (done.has(n)) return done.get(n);
  const r = raw.get(n);
  if (!r) return null;
  if (seen.indexOf(n) >= 0) { errors.push(r.at + ' もとの種目が輪になっている：' + seen.concat(n).join(' < ')); return null; }
  let g = { m: {}, s: [], p: [], c: [] };
  if (r.base) {
    const b = resolve(r.base, seen.concat(n));
    if (!b) { errors.push(r.at + ' もとの種目が書かれていない：' + r.base); return null; }
    g = JSON.parse(JSON.stringify(b));
  }
  Object.keys(r.set).forEach((k) => { g[k] = r.set[k]; });
  if (!Object.keys(g.m).length) errors.push(r.at + ' 筋肉がない：' + n);
  else if (!Object.keys(g.m).some((k) => g.m[k] === 2)) errors.push(r.at + ' メインの筋肉がない：' + n);
  if (g.s.length < 2 || g.s.length > 6) errors.push(r.at + ' やり方は2〜6行：' + n + '（' + g.s.length + '）');
  if (g.p.length > 4) errors.push(r.at + ' ポイントは4つまで：' + n);
  if (g.c.length > 3) errors.push(r.at + ' 気をつけることは3つまで：' + n);
  done.set(n, g);
  return g;
}
raw.forEach((r, n) => { const g = resolve(n, []); if (g) out[r.id] = g; });
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
Object.keys(out).forEach((k) => { const g = out[k]; if (!g.p.length) delete g.p; if (!g.c.length) delete g.c; });
const json = JSON.stringify({ v: 1, n: Object.keys(out).length, items: out }), file = path.join(ROOT, 'media', 'exguide.json');
if (process.argv.indexOf('--check') >= 0) { // テストから：dev/exguide と media/exguide.json が同じか
  const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (now !== json) { console.error('media/exguide.json が dev/exguide と違います。node dev/exguide-build.js で作り直してください'); process.exit(1); }
  console.log('media/exguide.json は dev/exguide と同じです（' + Object.keys(out).length + '種目）');
  process.exit(0);
}
fs.writeFileSync(file, json);
const per = {};
dict.forEach((d) => { const p = d.p[0]; per[p] = per[p] || [0, 0]; per[p][1]++; if (out[d.id]) per[p][0]++; });
console.log('media/exguide.json を作りました：' + Object.keys(out).length + ' / ' + dict.length + '種目', Object.keys(per).map((p) => p + ' ' + per[p][0] + '/' + per[p][1]).join('・'));
