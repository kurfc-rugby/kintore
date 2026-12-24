// 版の番号をそろえる（2.34.0。前は、4つのファイルの7か所を手で直していた）
//   node dev/version.js             … 今の番号と、全部そろっているかを見る（そろっていなければ終了コード1）
//   node dev/version.js 2.34.0-t1   … 全部を書きかえて、app.js も作り直す
// 書きかえるのは、画面（src/app/00-core.js・index.html の ?v= 4つ）・Service Worker（sw.js）・サーバー（gas/Code.gs）。
// どれか1つでも忘れると、前の版のファイルが出たまま・「新しい版があります」が出ないなどになる
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const PLACES = [
  ['src/app/00-core.js', /(const VERSION = ')([^']+)(')/g, 1],
  ['sw.js', /(const VERSION = ')([^']+)(')/g, 1],
  ['gas/Code.gs', /(const APP_VERSION = ')([^']+)(')/g, 1],
  ['index.html', /((?:style\.css|config\.js|logic\.js|app\.js)\?v=)([^"]+)(")/g, 4]
];
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
function versions() {
  const out = [];
  PLACES.forEach(([f, re, n]) => {
    const got = [...read(f).matchAll(re)].map((m) => m[2]);
    if (got.length !== n) throw new Error(f + '：版の番号が' + n + 'か所あるはずですが、' + got.length + 'か所でした');
    got.forEach((v) => out.push([f, v]));
  });
  return out;
}
if (require.main === module) {
  const next = process.argv[2];
  if (next) {
    if (!/^\d+\.\d+\.\d+(-t\d+)?$/.test(next)) { console.error('番号は 2.34.0 か 2.34.0-t1（テスト版）の形で'); process.exit(2); }
    versions(); // 場所が変わっていないか、先に確かめる
    PLACES.forEach(([f, re]) => fs.writeFileSync(path.join(ROOT, f), read(f).replace(re, (m, a, v, b) => a + next + b)));
    fs.writeFileSync(path.join(ROOT, 'app.js'), require('./build').build());
  }
  const l = versions(), vs = [...new Set(l.map((x) => x[1]))];
  if (vs.length > 1) { console.error('番号がそろっていません：\n' + l.map((x) => '  ' + x[0] + '：' + x[1]).join('\n')); process.exit(1); }
  console.log((next ? '書きかえました：' : '') + vs[0] + '（' + l.length + 'か所）');
}
module.exports = { versions };
