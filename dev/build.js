// app.js を、src/app/ の画面ごとのファイルをつないで作る（F-012：5,800行の1ファイルを画面ごとに分けて書く）。
//   node dev/build.js              … app.js を作り直す
//   node dev/build.js --check      … 作り直さずに、app.js が src/app/ と同じかだけ確かめる（違えば終了コード1）
//   node dev/build.js --line 8123  … app.js のその行が、src/app/ のどのファイルの何行目か（操作履歴の「画面のエラー」の行番号から、直す所を探す）
// 配る app.js は1つ（読み込む回数・動きは同じ）。ファイルは名前の順（00-core.js → … → 90-boot.js）につなぐ。
// 2.34.0（F-025）：配る app.js からは、説明（コメント）と行頭の空白を取る（圧縮後 275KB → 216KB）。行の数と名前はそのままなので、エラーの行番号・名前から元の所がわかる
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'src', 'app');
const OUT = path.join(ROOT, 'app.js');
// 配るファイルの大きさの上限（圧縮後・KB）。超えたら知らせる（B9）。12月1日から23日までの3週間で app.js が1.8倍になり、だれも気づいていなかった。
// 超えたとき：まず、要らないものが入っていないかを見る。要るものなら、ここの数を上げる
const LIMIT = { 'app.js': 240, 'style.css': 52, 'logic.js': 18, 'index.html': 8, 'sw.js': 9 };

function files() { return fs.readdirSync(DIR).filter((f) => /^\d\d-[a-z0-9-]+\.js$/.test(f)).sort(); }
/** つないだだけのもの（説明つき） */
function source() { return files().map((f) => fs.readFileSync(path.join(DIR, f), 'utf8')).join(''); }

/** 説明（コメント）と、行頭・行末の空白を取る。文字列・テンプレート・正規表現の中は触らない。行の数は変えない */
function slim(src) {
  let out = '', i = 0, last = '', word = ''; // last：直前の（空白でない）文字・word：直前の単語（return のあとの / は正規表現）
  const n = src.length, tpl = []; // tpl：テンプレートの ${ } の深さ
  const keep = (to) => { out += src.slice(i, to); last = src[to - 1]; word = ''; i = to; };
  const quoted = (q) => { let j = i + 1; while (j < n && src[j] !== q) { if (src[j] === '\n') throw new Error('文字列が行の途中で終わっています：' + src.slice(i, i + 60)); j += src[j] === '\\' ? 2 : 1; } keep(j + 1); };
  /** ` か、${ } の終わりから、次の ${ か ` まで */
  const template = () => { let j = i + 1; while (j < n) { if (src[j] === '\n') throw new Error('行をまたぐ ` は使わないでください（行頭の空白を取ると、中身が変わります）：' + src.slice(i, i + 60)); if (src[j] === '\\') { j += 2; continue; } if (src[j] === '`') { keep(j + 1); return; } if (src[j] === '$' && src[j + 1] === '{') { tpl.push(0); keep(j + 2); last = '{'; return; } j++; } throw new Error('` が閉じていません'); };
  while (i < n) {
    const c = src[i], d = src[i + 1];
    if (c === '/' && d === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const e = src.indexOf('*/', i + 2) + 2; if (e < 2) throw new Error('/* が閉じていません'); out += src.slice(i, e).replace(/[^\n]+/g, '') || ' '; i = e; continue; }
    if (c === "'" || c === '"') { quoted(c); continue; }
    if (c === '`') { template(); continue; }
    if (c === '/') {
      const re = !last || /[(,=:[!&|?{};+\-*%~^<>]/.test(last) || /^(return|typeof|case|in|of|delete|void|throw|new|else|do)$/.test(word);
      if (re) { let j = i + 1, cls = false; while (j < n && (cls || src[j] !== '/')) { if (src[j] === '\n') throw new Error('正規表現が行の途中で終わっています：' + src.slice(i, i + 60)); if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; j += src[j] === '\\' ? 2 : 1; } j++; while (/[a-z]/.test(src[j] || '')) j++; keep(j); last = ')'; continue; }
    }
    if (tpl.length && c === '{') tpl[tpl.length - 1]++;
    if (tpl.length && c === '}') { if (!tpl[tpl.length - 1]) { tpl.pop(); template(); continue; } tpl[tpl.length - 1]--; }
    if (/[\w$]/.test(c)) word = /[\w$]/.test(src[i - 1] || '') ? word + c : c; else if (!/\s/.test(c)) word = '';
    if (!/\s/.test(c)) last = c;
    out += c; i++;
  }
  // 行頭・行末の空白（文字列・テンプレートは1行の中で終わるので、行の端の空白はいつもコードの外）
  const text = out.split('\n').map((l) => l.trim()).join('\n');
  if (text.split('\n').length !== src.split('\n').length) throw new Error('行の数が変わりました');
  return text;
}
/** 配る形 */
function build() {
  const src = source();
  const out = slim(src);
  new vm.Script(out, { filename: 'app.js' }); // 取りすぎていれば、たいていここで文法のエラーになる
  return out;
}
/** 配るファイルの大きさ（圧縮後・KB）と、上限を超えたもの */
function sizes() {
  return Object.keys(LIMIT).map((f) => { const kb = zlib.gzipSync(fs.readFileSync(path.join(ROOT, f)), { level: 9 }).length / 1024; return { f, kb: Math.round(kb), limit: LIMIT[f], over: kb > LIMIT[f] }; });
}
/** app.js の行 → [ファイル, 行, 中身] */
function lineOf(no) {
  let at = 0;
  for (const f of files()) {
    const l = fs.readFileSync(path.join(DIR, f), 'utf8').split('\n'), c = l.length - 1; // 最後は改行で終わる
    if (no <= at + c) return [f, no - at, l[no - at - 1]];
    at += c;
  }
  return null;
}

if (require.main === module) {
  const li = process.argv.indexOf('--line');
  if (li > 0) {
    const r = lineOf(+process.argv[li + 1]);
    if (!r) { console.error('その行はありません'); process.exit(1); }
    console.log('src/app/' + r[0] + ' の ' + r[1] + '行目\n  ' + r[2].trim().slice(0, 400));
  } else if (process.argv.includes('--check')) {
    if (fs.readFileSync(OUT, 'utf8') !== build()) { console.error('app.js が src/app/ と合っていません。src/app/ を直したら node dev/build.js を実行してください。'); process.exit(1); }
    console.log('app.js は src/app/ と同じです（' + files().length + 'ファイル）');
  } else {
    const out = build();
    fs.writeFileSync(OUT, out);
    console.log('app.js を作りました（' + files().length + 'ファイル・' + out.split('\n').length + '行）');
  }
  if (li < 0) {
    const s = sizes();
    console.log('大きさ（圧縮後）：' + s.map((x) => x.f + ' ' + x.kb + 'KB').join('・') + '　合計 ' + s.reduce((a, x) => a + x.kb, 0) + 'KB');
    s.filter((x) => x.over).forEach((x) => console.log('⚠ ' + x.f + ' が上限（' + x.limit + 'KB）を超えました。要らないものが入っていないか見てください。要るものなら、dev/build.js の LIMIT を上げます'));
  }
}
module.exports = { build, source, slim, files, sizes, lineOf, LIMIT };
