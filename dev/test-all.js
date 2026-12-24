// 全部のテストを、続けて1つの命令で動かす（2.34.0。前は、模擬サーバーを立てて1つずつ動かしていた）
//   node dev/test-all.js                 … サーバーのテスト → 画面のテストを全部（合わせて約45分）
//   node dev/test-all.js server          … サーバーのテストだけ（1分くらい）
//   node dev/test-all.js nav login       … 名前で選ぶ（下の UI の左の名前）
//   OUT=フォルダ node dev/test-all.js …  … くわしい記録（*.log）の置き場。なければ一時フォルダの kintore-test
// 画面のテストには playwright と Chrome が要る（NODE_PATH・CHROME。どちらもなければ、よくある場所を探す）。
// 動かしている間にコードを直しても混ざらないように、今のコードを一時フォルダに写してから動かす。模擬サーバーは、テストごとに新しく立てる
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http');
const { spawn, execSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
const OUT = process.env.OUT || path.join(os.tmpdir(), 'kintore-test');
const SERVER = ['test', 'test-setlog', 'test-prod', 'test-audit2'];
// 名前：[ファイル, ポート, 模擬サーバーの設定]
const UI = {
  setlog: ['ui-test-setlog', 8766, { SETLOG: '1' }], nav: ['ui-test-nav', 8772, { SETLOG: '1' }], speed: ['ui-test-speed', 8773, { SETLOG: '1' }],
  login: ['ui-test-login', 8771, { SETLOG: '1' }], ai: ['ui-test-ai', 8770, { SETLOG: '1' }], slow: ['ui-test-slow', 8767, { SETLOG: '1', DELAY: '2000' }],
  audit2: ['ui-test-audit2', 8768, { SETLOG: '1' }], old: ['ui-test', 8765, {}]
};
const TODAY = require('./ui-clock').TODAY;

const args = process.argv.slice(2), want = args.length ? args : ['server'].concat(Object.keys(UI));
const bad = want.filter((x) => x !== 'server' && !UI[x]);
if (bad.length) { console.error('この名前のテストはありません：' + bad.join('・') + '（server・' + Object.keys(UI).join('・') + '）'); process.exit(2); }

function browserEnv() {
  const env = Object.assign({}, process.env);
  const has = (dir) => dir && fs.existsSync(path.join(dir, 'playwright'));
  if (!(env.NODE_PATH || '').split(path.delimiter).some(has)) {
    let g = ''; try { g = execSync('npm root -g', { encoding: 'utf8' }).trim(); } catch (e) { /* npm なし */ }
    const dir = [path.join(ROOT, 'node_modules'), g, '/opt/node22/lib/node_modules'].find(has);
    if (dir) env.NODE_PATH = [dir].concat(env.NODE_PATH || []).join(path.delimiter);
  }
  if (!env.CHROME) {
    const base = '/opt/pw-browsers', d = fs.existsSync(base) ? fs.readdirSync(base).filter((x) => /^chromium-\d+$/.test(x)).sort().pop() : '';
    const f = d && path.join(base, d, 'chrome-linux64', 'chrome');
    if (f && fs.existsSync(f)) env.CHROME = f;
  }
  return env;
}
const run = (cwd, file, env, log) => new Promise((done) => {
  const fd = fs.openSync(log, 'w'), t0 = Date.now(), c = spawn(process.execPath, [file], { cwd, env, stdio: ['ignore', fd, fd] });
  const tm = setTimeout(() => c.kill(), 40 * 60000);
  c.on('close', (code) => { clearTimeout(tm); fs.closeSync(fd); done({ code, min: (Date.now() - t0) / 60000, text: fs.readFileSync(log, 'utf8') }); });
});
const up = (port) => new Promise((ok) => { const r = http.get({ port, path: '/__now', timeout: 1000 }, (x) => { x.resume(); ok(true); }); r.on('error', () => ok(false)); r.on('timeout', () => { r.destroy(); ok(false); }); });
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

(async () => {
  const CODE = fs.mkdtempSync(path.join(os.tmpdir(), 'kintore-code-'));
  fs.cpSync(ROOT, CODE, { recursive: true, filter: (f) => !/(^|[\\/])(\.git|node_modules)([\\/]|$)/.test(path.relative(ROOT, f)) });
  fs.mkdirSync(OUT, { recursive: true });
  const env = browserEnv(), sum = [];
  const note = (name, r) => {
    const m = r.text.match(/合格\s*(\d+)\s*\/\s*不合格\s*(\d+)/g), last = m && m.pop().match(/(\d+)\D+(\d+)/);
    const ng = (r.text.match(/^\s*✗.*$/gm) || []).map((x) => x.trim());
    const okAll = !!last && +last[2] === 0 && r.code === 0;
    sum.push({ name, ok: okAll, pass: last ? +last[1] : 0, fail: last ? +last[2] : 0 });
    console.log((okAll ? '○ ' : '× ') + name + '：' + (last ? '合格 ' + last[1] + ' / 不合格 ' + last[2] : '途中で止まった') + '（' + r.min.toFixed(1) + '分）');
    ng.forEach((x) => console.log('   ' + x));
    if (!okAll && !ng.length) console.log('   ' + r.text.trim().split('\n').slice(-6).join('\n   '));
  };
  for (const w of want) {
    if (w === 'server') { for (const t of SERVER) note(t, await run(CODE, 'dev/' + t + '.js', env, path.join(OUT, t + '.log'))); continue; }
    const [file, port, extra] = UI[w];
    if (!fs.existsSync(path.join(CODE, 'dev', file + '.js'))) continue;
    if (await up(port)) { console.log('× ' + file + '：ポート ' + port + ' は、ほかの模擬サーバーが使っています。止めてからもう一度動かしてください'); sum.push({ name: file, ok: false, pass: 0, fail: 0 }); continue; }
    const sl = fs.openSync(path.join(OUT, file + '.server.log'), 'w');
    const srv = spawn(process.execPath, ['dev/server.js', String(port)], { cwd: CODE, env: Object.assign({}, env, { TODAY }, extra), stdio: ['ignore', sl, sl] });
    for (let i = 0; i < 120 && !(await up(port)); i++) await wait(500);
    note(file, await run(CODE, 'dev/' + file + '.js', env, path.join(OUT, file + '.log')));
    srv.kill(); await wait(300); fs.closeSync(sl);
  }
  fs.rmSync(CODE, { recursive: true, force: true });
  const n = sum.reduce((a, x) => a + x.pass, 0), f = sum.filter((x) => !x.ok);
  console.log('\n全部で合格 ' + n + (f.length ? '。うまくいかなかったもの：' + f.map((x) => x.name).join('・') : '。不合格はありません') + '（記録：' + OUT + '）');
  process.exit(f.length ? 1 : 0);
})();
