// app.js を、src/app/ の画面ごとのファイルをつないで作る（F-012：5,800行の1ファイルを画面ごとに分けて書く）。
//   node dev/build.js          … app.js を作り直す
//   node dev/build.js --check  … 作り直さずに、app.js が src/app/ と同じかだけ確かめる（違えば終了コード1）
// 配る app.js は今までどおり1つ（読み込む回数・動きは同じ）。ファイルは名前の順（00-core.js → … → 90-boot.js）につなぐ
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, 'src', 'app');
const OUT = path.join(ROOT, 'app.js');

function files() { return fs.readdirSync(DIR).filter((f) => /^\d\d-[a-z0-9-]+\.js$/.test(f)).sort(); }
function build() { return files().map((f) => fs.readFileSync(path.join(DIR, f), 'utf8')).join(''); }

if (require.main === module) {
  const out = build();
  if (process.argv.includes('--check')) {
    const cur = fs.readFileSync(OUT, 'utf8');
    if (cur !== out) { console.error('app.js が src/app/ と合っていません。src/app/ を直したら node dev/build.js を実行してください。'); process.exit(1); }
    console.log('app.js は src/app/ と同じです（' + files().length + 'ファイル）');
  } else {
    fs.writeFileSync(OUT, out);
    console.log('app.js を作りました（' + files().length + 'ファイル・' + out.split('\n').length + '行）');
  }
}
module.exports = { build: build, files: files };
