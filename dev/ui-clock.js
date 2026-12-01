// 画面のテストで、ブラウザの時計を模擬サーバーの時計にそろえる（F-020：動かす日・曜日・0時をまたぐかで結果が変わらないように）
// 模擬サーバーは日付を決めて起動する：TODAY=2026-11-19 node dev/server.js 8765（その日の12時・日本時間から時計が進む）
// ブラウザの Date も同じ時刻から進む（タイマーはそのまま本物。Service Worker の時計は変えないが、日付では動いていない）
const TODAY = '2026-11-19'; // 木曜。週の途中なので「週の目標を達成した人」「まだの人」「連続がピンチ」がそろう

/** browser.newContext で作る画面すべてに、模擬サーバーと同じ時計を入れる。日付を決めずに起動したサーバーなら止める */
async function fixClock(browser, base) {
  const r = await fetch(new URL('/__now', base)).then((x) => x.json());
  if (!r.fixed) {
    console.error('模擬サーバーを日付を決めて起動してください（例：TODAY=' + TODAY + ' node dev/server.js ' + new URL(base).port + '）');
    process.exit(2);
  }
  const offset = r.now - Date.now();
  const make = browser.newContext.bind(browser);
  browser.newContext = async (opts) => {
    const c = await make(opts);
    await c.addInitScript(fakeDate, offset);
    return c;
  };
  console.log('（模擬サーバーの今日 = ' + r.today + '）');
  return r;
}

/** 画面の中で動く：Date を、ずらした時計にする（模擬サーバーの FakeDate と同じ形） */
function fakeDate(off) {
  const R = Date;
  class D extends R {
    constructor(...a) { if (a.length) super(...a); else super(R.now() + off); }
    static now() { return R.now() + off; }
  }
  self.Date = D;
}

module.exports = { fixClock, TODAY };
