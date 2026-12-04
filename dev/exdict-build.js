// 種目辞典（2.29.0）を作る：node dev/exdict-build.js
//   dev/exdict/*.txt（部の独自のリスト。1行1種目）→ media/exdict.json
//   形：日本語名 | 英語名 | 別名（,区切り） | 部位 | 器具 | 動画（sv:SAVASの名前・lf:LIFE FITの名前、,区切り） | SmartWorkout のページ（任意） | YouTube のやり方の動画（任意）
//   YouTube（2.29.0-t8・第6弾）：SAVAS・LIFE FIT・SmartWorkout のどれもない種目に、検索結果の題と説明で同じ種目・器具・形と確かめて付けた動画。
//     ja:URL（日本語の動画）か en:URL（日本語が見つからなかったときの英語の動画）。URL は https://www.youtube.com/watch?v=ID か /shorts/ID の形だけ。動画は画面からリンクで開くだけ（落とさない）
//   確かめること：部位・器具が決まった言葉か／英語名（=ID）が重ならないか／名前・別名が exFold で重ならないか／動画元の名前が実在して、1つの動画が2つの種目に付いていないか
//   動画元（SAVAS・LIFE FIT）の種目のうち、辞典に入れなかったもの（ストレッチ・ウォームアップなど）は下の SKIP に書く
const fs = require('fs'), path = require('path');
const L = require('../logic.js');
const ROOT = path.join(__dirname, '..');
const PARTS = ['胸', '肩', '背中', '腕', '腹', '脚', '尻', '首', '全身'];
// 器具（13-menus.js・Code.gs の EX_GEAR と同じ。テストで確かめる）
const GEAR = ['ダンベル', 'バーベル', 'ケトルベル', 'バランスボール', 'チューブ', 'メディシンボール', 'マシン', '鉄棒', 'ベンチ', '椅子', 'プレート', '台', 'テーブル', 'タオル', 'ロープ',
  'ケーブル', 'スミスマシン', 'EZバー', 'ランドマイン', 'トラップバー', 'サスペンション', 'アブローラー', 'ディップスタンド', 'スレッド', 'サンドバッグ', 'タイヤ'];
// 辞典に入れない動画元の種目（ストレッチ・体をほぐす・ウォームアップ）
const SKIP = new Set(['sv:ソラシックローテーション', 'sv:キャットドッグ', 'sv:ヒールシットソラシックローテーション', 'sv:オールフォースソラシックローテーション',
  'sv:ランジソラシックローテーション', 'sv:スモウスクワット ソラシックローテーション', 'sv:マーチ', 'sv:スキップ']);

function load(name) { return JSON.parse(fs.readFileSync(path.join(ROOT, 'media', name), 'utf8')); }
const CAT = { sv: load('savas.json'), lf: load('lifefit.json') };
const catIdx = {};
Object.keys(CAT).forEach((s) => CAT[s].items.forEach((o) => { catIdx[s + ':' + o.n] = { s: s, v: o.v, used: '' }; }));

const slug = (en) => en.toLowerCase().replace(/&/g, ' and ').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const errors = [], items = [], ids = new Map(), keys = new Map(), swUsed = new Map(), ytUsed = new Map();
const files = fs.readdirSync(path.join(__dirname, 'exdict')).filter((f) => /\.txt$/.test(f)).sort();
files.forEach((f) => {
  fs.readFileSync(path.join(__dirname, 'exdict', f), 'utf8').split('\n').forEach((line, i) => {
    const at = f + ':' + (i + 1);
    if (!line.trim() || /^\s*#/.test(line)) return;
    const c = line.split('|').map((x) => x.trim());
    if (c.length < 6 || c.length > 8) { errors.push(at + ' 欄の数が ' + c.length); return; }
    const [n, en, al, pa, ge, vi, sw, yt] = c;
    const list = (x) => (x ? x.split(',').map((y) => y.trim()).filter(Boolean) : []);
    if (!n || !en) { errors.push(at + ' 名前か英語名がない'); return; }
    const id = slug(en);
    if (ids.has(id)) errors.push(at + ' 英語名が重なる：' + en + '（' + ids.get(id) + '）');
    ids.set(id, at);
    const p = list(pa), g = list(ge);
    if (!p.length) errors.push(at + ' 部位がない：' + n);
    p.forEach((x) => { if (PARTS.indexOf(x) < 0) errors.push(at + ' 部位がおかしい：' + x); });
    g.forEach((x) => { if (GEAR.indexOf(x) < 0) errors.push(at + ' 器具がおかしい：' + x); });
    const v = list(vi).map((r) => {
      const hit = catIdx[r];
      if (!hit) { errors.push(at + ' 動画元に無い：' + r); return null; }
      if (hit.used) errors.push(at + ' 同じ動画が2つの種目に：' + r + '（' + hit.used + '）');
      hit.used = n;
      return hit.s + ':' + hit.v;
    }).filter(Boolean);
    const fk = L.exFold(n);
    const a = list(al).filter((x, j, arr) => L.exFold(x) !== fk && arr.findIndex((y) => L.exFold(y) === L.exFold(x)) === j);
    [n].concat(a).forEach((x) => {
      const k = L.exFold(x);
      if (!k) { errors.push(at + ' 空の名前'); return; }
      if (keys.has(k) && keys.get(k).id !== id) errors.push(at + ' 「' + x + '」が「' + keys.get(k).n + '」（' + keys.get(k).at + '）と重なる');
      keys.set(k, { id: id, n: n, at: at });
    });
    const o = { id: id, n: n, e: en, p: p };
    if (a.length) o.a = a;
    if (g.length) o.g = g;
    if (v.length) o.v = v;
    if (sw) {
      // 例：legs/barbell-squat。SmartWorkout のページ名には「(skullcrusher)」「capitan's」のような かっこ・アポストロフィもある
      if (!/^[a-z]+\/[a-z0-9()'-]+$/.test(sw)) errors.push(at + ' SmartWorkout のページの形がおかしい：' + sw);
      if (swUsed.has(sw)) errors.push(at + ' 同じ SmartWorkout のページが2つの種目に：' + sw + '（' + swUsed.get(sw) + '）');
      swUsed.set(sw, n);
      o.sw = sw;
    }
    if (yt) {
      // JSON では yt＝動画の ID（ショートは shorts/ID）、yl＝'en'（英語の動画のときだけ）
      const m = yt.match(/^(ja|en):https:\/\/www\.youtube\.com\/(watch\?v=|shorts\/)([A-Za-z0-9_-]{11})$/);
      if (!m) errors.push(at + ' YouTube の形がおかしい（ja:URL か en:URL）：' + yt);
      else {
        if (ytUsed.has(m[3])) errors.push(at + ' 同じ YouTube の動画が2つの種目に：' + m[3] + '（' + ytUsed.get(m[3]) + '）');
        ytUsed.set(m[3], n);
        o.yt = (m[2] === 'shorts/' ? 'shorts/' : '') + m[3];
        if (m[1] === 'en') o.yl = 'en';
      }
    }
    items.push(o);
  });
});
const missing = Object.keys(catIdx).filter((k) => !catIdx[k].used && !SKIP.has(k));
if (missing.length) errors.push('辞典に入っていない動画元の種目（入れるか SKIP に書く）：' + missing.join('、'));
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
const out = { v: 1, n: items.length, items: items };
fs.writeFileSync(path.join(ROOT, 'media', 'exdict.json'), JSON.stringify(out));
const by = {};
items.forEach((x) => { by[x.p[0]] = (by[x.p[0]] || 0) + 1; });
console.log('media/exdict.json を作りました：' + items.length + '種目（動画あり ' + items.filter((x) => x.v).length + '・SmartWorkout ' + items.filter((x) => x.sw).length + '・YouTube ' + items.filter((x) => x.yt).length + '（日本語 ' + items.filter((x) => x.yt && !x.yl).length + '）' + '）', JSON.stringify(by));
