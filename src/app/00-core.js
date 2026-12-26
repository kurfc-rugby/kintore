/* KURFC 筋トレ管理アプリ — 画面 v2（ジャージ・背番号） */
/* この app.js は src/app/ の画面ごとのファイルを node dev/build.js でつないだもの。直すときは src/app/ を直して node dev/build.js を実行する（F-012） */
  // ===== src/app/00-core.js：土台（設定・小道具・通知・状態・通信・トースト・シート・期間） =====
(function () {
  'use strict';
  const L = window.KLogic;
  // 集計の作り置き（F-018）：同じデータ（S.idx）のあいだは、同じ集計をやり直さない（描き直すたびに全員の集計をしていた）。
  // データを読み直す（setData）と S.idx が新しくなるので、作り置きも捨てる。部員の履歴など、ほかの索引のときは覚えない
  const MEMO = { idx: null, m: new Map() };
  function memo(name, idx, key, fn) {
    if (!idx || idx !== S.idx) return fn();
    if (MEMO.idx !== idx) { MEMO.idx = idx; MEMO.m.clear(); }
    const k = name + '|' + key;
    if (!MEMO.m.has(k)) MEMO.m.set(k, fn());
    return MEMO.m.get(k);
  }
  const periodStats = (d, idx, from, to, today, opt) => memo('ps', idx, [from, to, today, JSON.stringify(opt || {})].join('|'), () => L.periodStats(d, idx, from, to, today, opt));
  const slipList = (d, idx, today, g, ts) => memo('slip', idx, [today, g, ts].join('|'), () => L.slipList(d, idx, today, g, ts));
  const pinchList = (d, idx, today, g, from) => memo('pinch', idx, [today, g, from].join('|'), () => L.pinchList(d, idx, today, g, from));
  const feedEvents = (d, idx, today, g, life, n) => memo('feed', idx, [today, g, n].join('|'), () => L.feedEvents(d, idx, today, g, life, n));
  const API = window.KINTORE_API;
  const VERSION = '2.34.2-t1';
  const WD = ['日', '月', '火', '水', '木', '金', '土'];
  const PERM = { admin: '管理者', manager: 'マネージャー', captain: '主将', leader: '副主将', member: '一般部員', guest: '見るだけ' };
  // 権限を選ぶ一覧の並び
  const PERM_OPTS = ['member', 'manager', 'leader', 'captain', 'admin'];
  // その人の権限の呼び方（名簿の役割が主将・副主将の選手は、自動でアプリの権限も主将・副主将）
  const permLabel = (m) => PERM[(m && m.perm) || 'member'] || '一般部員';
  const MODE = { leader: 'メニュー参加', self: '自主トレ' };
  const MGROUP = { FW: 'FW', BK: 'BK', ALL: '全体' };
  const GRADES = ['1年', '2年', '3年', '4年', 'M1', 'M2'];
  const CLUB_ROLES = ['部員', '主将', '副主将', '主務', '副務', 'マネージャー', 'トレーナー'];
  // ポジションの背番号（共通名簿から来なかったときの予備）
  const FALLBACK_POS = [
    { code: 'PR', group: 'FW', name: 'プロップ', numbers: [1, 3] }, { code: 'HO', group: 'FW', name: 'フッカー', numbers: [2] },
    { code: 'LO', group: 'FW', name: 'ロック', numbers: [4, 5] }, { code: 'FL', group: 'FW', name: 'フランカー', numbers: [6, 7] },
    { code: 'No.8', group: 'FW', name: 'ナンバーエイト', numbers: [8] }, { code: 'SH', group: 'BK', name: 'スクラムハーフ', numbers: [9] },
    { code: 'SO', group: 'BK', name: 'スタンドオフ', numbers: [10] }, { code: 'CTB', group: 'BK', name: 'センター', numbers: [12, 13] },
    { code: 'WTB', group: 'BK', name: 'ウイング', numbers: [11, 14] }, { code: 'FB', group: 'BK', name: 'フルバック', numbers: [15] }
  ];
  // フォーメーション図の置き場所（%）。上が相手ゴール側
  const FORMATION = {
    PR: [30, 8], HO: [70, 8], LO: [50, 23], FL: [20, 37], 'No.8': [80, 37],
    SH: [16, 53], SO: [37, 62], CTB: [60, 71], WTB: [84, 80], FB: [44, 91]
  };

  // ---------- 小道具 ----------
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** 数の欄（全角の数字も可）が lo〜hi の数か（まとめて入れる表の確かめ：B-010） */
  const bulkNumOk = (v, lo, hi) => { const t = String(v == null ? '' : v).trim().replace(/[０-９．]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)); const n = Number(t); return t !== '' && isFinite(n) && n >= lo && n <= hi; };
  const nl2br = (s) => esc(s).replace(/\n/g, '<br>');
  // 端末にしまう名前の頭。テスト環境は 'kintoreTest'（本番と同じ github.io なので混ざらないように）
  const SP = (window.KINTORE_STORE || 'kintore') + '.';
  // 端末の保存場所（localStorage・約5MB）は、同じ github.io の本番・テスト環境・会計アプリで分け合っている。
  // いっぱいで書けないときは、また取ってこられるもの（前に読み込んだ情報・アイコンの写真など）から消して書き直す（F-017）。
  // ログイン（token）・送れていない動画の一覧（clipQueue）・記録の下書きなどは消さない。会計アプリのものにはさわらない
  const SPARE = ['state2', 'icons', 'clipTimes', 'homeSeen'];
  const OTHER_SP = SP === 'kintore.' ? 'kintoreTest.' : 'kintore.'; // 同じ場所を使う、もう一方の環境（本番⇔テスト）
  const store = {
    get(k, d) { try { const v = localStorage.getItem(SP + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) {
      let s;
      try { s = JSON.stringify(v); } catch (e) { return false; }
      const put = () => { try { localStorage.setItem(SP + k, s); return true; } catch (e) { return false; } };
      if (put()) return true;
      const drops = SPARE.filter((x) => x !== k).map((x) => SP + x).concat(SPARE.map((x) => OTHER_SP + x));
      for (const d of drops) {
        try { if (localStorage.getItem(d) == null) continue; localStorage.removeItem(d); } catch (e) { continue; }
        if (put()) return true;
      }
      return false; // 保存できなくても動く（次に開いたときに読み込み直す）
    },
    del(k) { try { localStorage.removeItem(SP + k); } catch (e) { /* noop */ } }
  };
  const md = (s) => +s.slice(5, 7) + '/' + +s.slice(8, 10);
  const mdw = (s) => md(s) + '(' + WD[L.dow(s)] + ')';
  const ymLabel = (s) => s.slice(0, 4) + '年' + +s.slice(5, 7) + '月';
  const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** 画面の切り替えを滑らかにする（View Transitions。使えない端末・動きを減らす設定ではそのまま切り替える）
   *  kind: tab（タブ移動）/ push・pop（詳細へ進む・戻る）/ next・prev（期間を送る）/ swap（表示の切り替え） */
  function vt(fn, kind) {
    // 同じ画面の中の切り替え（週間・月間、期間送り、表示の切り替え、並べ替え）は動かさずにすぐ変える
    if (!kind || kind === 'swap' || kind === 'next' || kind === 'prev') { fn(); return; }
    if (!document.startViewTransition || reduceMotion() || document.hidden || !S.data) { fn(); return; }
    const root = document.documentElement;
    root.dataset.vt = kind || 'swap';
    // 区切りボタンの印が滑るのは同じ画面の中の切り替えだけ。画面ごと移るときは中身と一緒に動かす
    const morph = (kind || 'swap') === 'swap';
    if (morph) nameMorphs();
    try {
      const t = VTN = document.startViewTransition(() => { fn(); if (morph) nameMorphs(); });
      t.finished.catch(() => {}).then(() => { if (VTN !== t) return; VTN = null; clearMorphs(); delete root.dataset.vt; }); // もう次の切りかわりが始まっていたら触らない
      t.ready.catch(() => {});
    } catch (e) { VTN = null; delete root.dataset.vt; fn(); }
  }
  // ---------- 切りかわりの途中のタップ（2.34.0） ----------
  // 画面が切りかわる動き（約0.4秒）の間は、動きの絵が画面全体をおおっていて、押してもボタンに届かなかった（続けて押すと2つ目が効かない）。
  // 触ったらすぐ動きを終わらせて、新しい画面のボタンに届くようにする。
  // それでもクリックが届かない・動きの絵に当たったことになる端末のために、触った場所を覚えておき、代わりに押す（2回押したことにはしない）
  let VTN = null, vtap = null, vmute = null;
  const vtSkip = () => { try { VTN.skipTransition(); } catch (x) { /* もう終わった */ } };
  const vtPress = (v) => {
    const el = document.elementFromPoint(v.x, v.y), b = el && el.closest('[data-act], a[href], button, summary, label, input, select');
    if (!b || b.disabled) return;
    vmute = { x: v.x, y: v.y, until: Date.now() + 400 };
    if (isField(b)) b.focus();
    b.click();
  };
  window.addEventListener('pointerdown', (e) => { if (VTN && e.pointerType !== 'touch') vtSkip(); }, { capture: true, passive: true });
  window.addEventListener('touchstart', (e) => {
    vtap = vmute = null; // 新しく触った：ここから先のクリックは、遅れて届いた分ではない
    if (!VTN || e.touches.length > 1) return;
    const t = e.touches[0]; vtap = { x: t.clientX, y: t.clientY, at: Date.now(), timer: 0 }; vtSkip();
  }, { capture: true, passive: true });
  window.addEventListener('touchmove', (e) => { const v = vtap, t = e.touches[0]; if (v && t && (Math.abs(t.clientX - v.x) > 10 || Math.abs(t.clientY - v.y) > 10)) vtap = null; }, { capture: true, passive: true });
  window.addEventListener('touchcancel', () => { vtap = null; }, { capture: true, passive: true });
  window.addEventListener('touchend', () => {
    const v = vtap; if (!v) return;
    if (Date.now() - v.at > 500) { vtap = null; return; } // 長押しは、押したことにしない
    v.timer = setTimeout(() => { if (vtap === v) { vtap = null; vtPress(v); } }, 120); // ふつうは指を離してすぐ届く。iPhone は、触ったときと離したときで下にある物がちがうと、クリックを出さない
  }, { capture: true, passive: true });
  window.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    if (vmute) { const m = vmute; vmute = null; if (Date.now() < m.until && Math.abs(e.clientX - m.x) < 30 && Math.abs(e.clientY - m.y) < 30) { e.stopImmediatePropagation(); e.preventDefault(); return; } } // 代わりに押したあとで、遅れて届いた分
    const v = vtap; if (!v) return;
    vtap = null; clearTimeout(v.timer);
    if (e.target === document.documentElement) { e.stopImmediatePropagation(); vtPress(v); } // 動きの絵に当たった
  }, true);
  /** 触ったときの小さな手ごたえ（対応する Android だけ） */
  const tick = (ms) => { try { if (navigator.vibrate && !reduceMotion()) navigator.vibrate(ms || 8); } catch (e) { /* なし */ } };

  // ---------- 表示の設定（端末ごと） ----------
  const PREF = { theme: store.get('theme', 'light'), size: store.get('size', 'm'), self: store.get('self', '') };
  const SIZES = [['s', '小'], ['m', '標準'], ['l', '大'], ['xl', '特大']];
  const darkMQ = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function applyPrefs() {
    const dark = PREF.theme === 'dark' || (PREF.theme === 'auto' && darkMQ && darkMQ.matches);
    const root = document.documentElement;
    root.dataset.theme = dark ? 'dark' : 'light';
    root.dataset.size = PREF.size;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#2a1215' : '#6f3036');
  }
  if (darkMQ && darkMQ.addEventListener) darkMQ.addEventListener('change', () => { if (PREF.theme === 'auto') applyPrefs(); });
  applyPrefs();
  // 応援スタンプ用の端末の番号（ランダム。個人は特定しない）
  let DEVICE = store.get('device', '');
  if (!/^[0-9a-f]{24}$/.test(DEVICE)) {
    const a = new Uint8Array(12);
    (window.crypto || window.msCrypto).getRandomValues(a);
    DEVICE = Array.from(a).map((b) => ('0' + b.toString(16)).slice(-2)).join('');
    store.set('device', DEVICE);
  }
  /** ログインの一覧に出す端末の名前（例：iPhone・Safari） */
  function deviceName() {
    const u = navigator.userAgent || '';
    const os = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac OS X/.test(u) ? 'Mac' : /CrOS/.test(u) ? 'Chromebook' : 'その他';
    const br = / Line\//.test(u) ? 'LINE' : /EdgA?\//.test(u) ? 'Edge' : /CriOS|Chrome\//.test(u) ? 'Chrome' : /FxiOS|Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'ブラウザ';
    return os + '・' + br;
  }

  // ---------- ホーム画面に置くアプリ（PWA） ----------
  const PWA = { prompt: null, reg: null, waiting: null };
  const isStandalone = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); PWA.prompt = e; if (installGateOn() || (S.route && S.route.name === 'settings')) render(); });
  window.addEventListener('appinstalled', () => { PWA.prompt = null; PWA.installed = true; toast('ホーム画面に追加しました'); if (installGateOn()) render(); });
  // ---------- スマホはホーム画面に追加してから使う（ブラウザのままでは使わせない） ----------
  // 通知・ログインの保存（iPhone はホーム画面版と Safari で別）・1タップで開くために、部員みんなにホーム画面版を使ってもらう。
  // パソコン（幹部の作業用）はそのまま使える
  const isPhone = () => /Android|iPhone|iPod/.test(navigator.userAgent) || isIOS();
  const inAppBrowser = () => /\bLine\/|FBAN|FBAV|Instagram|MicroMessenger|KAKAOTALK/i.test(navigator.userAgent);
  const installGateOn = () => isPhone() && !isStandalone() && !store.get('gateOff', 0);
  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    // 開発用のサーバー（localhost）では、テストの邪魔にならないよう使わない（kintore.swdev を入れたときだけ使う）
    if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !store.get('swdev', 0)) return;
    navigator.serviceWorker.register('sw.js').then((reg) => {
      PWA.reg = reg;
      if (S.data && !gated()) loadPush().then(() => { if (S.route.name === 'settings') renderBg(); });
      const watch = (w) => { if (!w) return; w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) { PWA.waiting = w; showUpdate(); } }); };
      if (reg.waiting && navigator.serviceWorker.controller) { PWA.waiting = reg.waiting; showUpdate(); }
      watch(reg.installing);
      reg.addEventListener('updatefound', () => watch(reg.installing));
    }).catch(() => { /* 使えなくてもふつうに動く */ });
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (PWA.waiting && !reloaded) { reloaded = true; location.reload(); } });
  }
  // 開いた直後（まだ何も触っていない・送っている途中でない）なら、新しい版にすぐ切りかえる（裏で送る係も新しくなる）
  const BOOT_AT = Date.now();
  let touched = false;
  ['pointerdown', 'keydown'].forEach((t) => window.addEventListener(t, () => { touched = true; }, { once: true, capture: true }));
  function showUpdate() {
    const q = me() ? qMine() : qList(); // 送っている途中の動画（前にこの端末を使っていた人の分は、送らずに残してあるだけなので数えない：2.34.0）
    // カメラを開いているとき（アイコンの長押しからなど）も、自分では切りかえない（2.34.0）
    if (PWA.waiting && !touched && Date.now() - BOOT_AT < 8000 && !q.length && !$('#cam-root .cam')) { PWA.waiting.postMessage('skipWaiting'); return; }
    if ($('#update-bar')) return;
    const el = document.createElement('div');
    el.id = 'update-bar'; el.className = 'update-bar'; el.setAttribute('role', 'status');
    el.innerHTML = '<span>アプリの新しいバージョンがあります</span><button class="btn small" data-act="sw-update">更新する</button>';
    document.body.appendChild(el);
  }
  const VER_NEW = store.get('ranVer', '') !== VERSION; if (VER_NEW) store.set('ranVer', VERSION); // この端末で、この版を初めて動かしたか
  /** まもなく、新しい版に切りかえるために読み込み直すか（showUpdate が自分で切りかえるのは、開いてから8秒以内・まだ何も触っていないときだけ）。
   *  版を初めて動かしたときは、新しい Service Worker が見つかるまで1〜2秒かかるので、4秒までは「あるかもしれない」とみる */
  const swSoon = () => { const t = Date.now() - BOOT_AT; return !touched && t < 8000 && !!(PWA.reg && navigator.serviceWorker.controller && (PWA.reg.installing || PWA.waiting || (VER_NEW && t < 4000))); };
  // サーバーのほうが新しい版なら、画面（アプリ）も新しい版があるか見に行く（F-005：古い画面のまま使い続けない）。1回の起動で1回だけ
  let verAsked = false;
  function checkServerVersion(d) {
    if (verAsked || !d || !d.version || !L.newerVersion(d.version, VERSION)) return;
    verAsked = true;
    if (PWA.reg) PWA.reg.update().catch(() => { /* つながらなければ、次に開いたとき */ });
    if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') window.__verAsked = d.version;
  }
  // ---------- 通知 ----------
  const PUSH = { endpoint: null, ready: false };
  const PUSH_KINDS = [
    ['goal', '今週あと○回のお知らせ', '土曜18時・日曜9時。まだ届いていない週だけ', 'self'],
    ['cheer', '応援が届いたとき', '届いたらすぐ（続けて届いたときは1分に1回まで）', 'self'],
    ['milestone', '記録の節目', '連続達成が自己ベストに並んだ・更新した、通算○回になったとき', 'self'],
    ['menu', '新しいメニューが出たとき', '自分が対象のメニューだけ', 'self'],
    ['pinreq', '管理者へのお知らせ', '管理者だけ。部員の登録・暗証番号の再発行の依頼・要望や不具合が届いたらすぐ', 'admin'],
    ['clipq', '動画の確認', '幹部だけ。確認待ちの動画が届いたとき・部員が「審議」を押したとき', 'staff'],
    ['exreq', '免除の申し込み', '主将・副主将・管理者だけ。選手から免除の申し込みが届いたとき', 'judge'],
    ['clipnew', 'みんなの動画', 'だれかが今日の1本を出すたびに（自分の動画は来ません）', 'all']
  ];
  const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  function b64uBytes(s) {
    const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
    const out = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i); return out;
  }
  async function loadPush() {
    if (PUSH.loading) return PUSH.loading;
    PUSH.loading = loadPush0();
    try { await PUSH.loading; } finally { PUSH.loading = null; }
  }
  async function loadPush0() {
    if (!PWA.reg || !pushSupported()) { PUSH.ready = true; return; }
    try { const sub = await PWA.reg.pushManager.getSubscription(); PUSH.endpoint = sub ? sub.endpoint : ''; } catch (e) { PUSH.endpoint = ''; }
    PUSH.ready = true;
    // 1日1回、登録を新しくしておく（名前を変えたとき・サーバーで消えたとき用）
    if (PUSH.endpoint && store.get('pushSync', '') !== L.todayJST()) { store.set('pushSync', L.todayJST()); registerPush(store.get('pushKinds', []), true).catch(() => {}); }
  }
  async function registerPush(kinds, quiet) {
    let sub = await PWA.reg.pushManager.getSubscription();
    if (!sub) {
      try { sub = await PWA.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uBytes(S.data.pushKey) }); }
      catch (e) {
        if (Notification.permission === 'denied') throw { message: '通知が「許可しない」になっています。下の方法で許可してから、もう一度押してください。' };
        throw { message: '通知を登録できませんでした（' + (e && e.name || 'エラー') + '）。少し待ってもう一度試してください。' };
      }
    }
    const r = await api('pushRegister', { sub: sub.toJSON(), memberId: PREF.self || '', kinds: kinds, deviceName: deviceName() });
    PUSH.endpoint = sub.endpoint; store.set('pushKinds', r.push ? r.push.kinds : []); store.set('pushSync', L.todayJST()); // 種類が0ならサーバーは宛先を残さない（E-006）
    if (!quiet && S.route.name === 'settings') render();
    return r.push;
  }
  /** 通知が「許可しない」になっているときの直し方 */
  function pushDeniedHelp() {
    const name = isTestSite() ? '筋トレ試' : '筋トレ';
    return '<div class="form-err denied"><b>通知が「許可しない」になっています。</b>次の手順で許可してから、アプリを開き直してください。' +
      (isIOS() ? '<ol class="steps"><li>iPhone の<b>「設定」</b>アプリを開く</li><li><b>「通知」</b>→ 一覧から<b>「' + name + '」</b>を選ぶ</li><li><b>「通知を許可」</b>をオンにする</li></ol>'
        : '<ol class="steps"><li>ホーム画面の<b>「' + name + '」</b>のアイコンを<b>長押し</b></li><li><b>「アプリ情報」</b>（ⓘ）→<b>「通知」</b></li><li><b>「通知を許可」</b>（または「すべての通知」）をオンにする</li></ol>' +
          '<small>見つからないときは、Chrome の右上「⋮」→「設定」→「サイトの設定」→「通知」で、このアプリを「許可」に。</small>') + '</div>';
  }
  /** この人が受け取れる通知の種類 */
  function pushKindsFor() {
    return PUSH_KINDS.filter((k) => (k[3] !== 'admin' || can('admin')) && (k[3] !== 'staff' || (loginAll() && can('anyStaff'))) && (k[3] !== 'judge' || (loginAll() && S.data.exJudge)) && (k[3] !== 'all' || loginAll()));
  }
  function pushKindItems(cur, sw) {
    return pushKindsFor().map((k) => {
      const dis = k[3] === 'self' && !PREF.self;
      if (sw) { // 設定：種類ごとのスイッチ（押すとすぐ保存。全体がオフのときは押せない）
        const off = dis || sw === 'off';
        return '<li><label class="pk swk' + (dis ? ' dis' : '') + '"><span><b>' + k[1] + '</b><small>' + k[2] + '</small></span>' +
          '<input type="checkbox" class="sw" role="switch" name="kinds" value="' + k[0] + '" data-act-change="push-kind"' + (cur.indexOf(k[0]) >= 0 && !dis ? ' checked' : '') + (off ? ' disabled' : '') + '></label></li>';
      }
      return '<li><label class="pk' + (dis ? ' dis' : '') + '"><input type="checkbox" name="kinds" value="' + k[0] + '"' + (cur.indexOf(k[0]) >= 0 && !dis ? ' checked' : '') + (dis ? ' disabled' : '') + '><span><b>' + k[1] + '</b><small>' + k[2] + '</small></span></label></li>';
    }).join('');
  }
  /** 設定の通知：種類のスイッチは押した見た目をすぐ変え、続けて押せるようにする。
   *  最後に押してから少し待って、そのときの状態をまとめて1回だけ保存する（保存中に押されたら、終わってからもう1回） */
  const PKS = { tm: 0, busy: false, again: false, kinds: null };
  function pushKindSave() {
    PKS.kinds = $$('#push input[name="kinds"]:checked').map((x) => x.value); // 押したときの状態を覚える（画面を離れても、この内容で保存）
    clearTimeout(PKS.tm);
    PKS.tm = setTimeout(pushKindFlush, 700);
  }
  async function pushKindFlush() {
    if (PKS.busy) { PKS.again = true; return; }
    const kinds = (PKS.kinds || []).slice();
    const before = store.get('pushKinds', []);
    if (kinds.length && kinds.slice().sort().join() === before.slice().sort().join()) return; // 押して戻しただけ
    PKS.busy = true;
    try {
      if (!kinds.length) await pushOff('すべて外したので、通知をオフにしました');
      else { await registerPush(kinds, true); if (!PKS.again) toast('保存しました'); }
    } catch (e) {
      toast((e && e.message) || '保存できませんでした。もう一度押してください', 'err');
      PKS.again = false; if (S.route.name === 'settings') render(); // 保存できた内容に戻す
    } finally { PKS.busy = false; }
    if (PKS.again) { PKS.again = false; pushKindFlush(); }
  }
  /** この端末の通知の宛先（なければ ''） */
  async function myEndpoint() {
    try { const sub = PWA.reg && pushSupported() ? await PWA.reg.pushManager.getSubscription() : null; return sub ? sub.endpoint : ''; } catch (e) { return ''; }
  }
  /** 通知をオフにする（この端末の登録を消す） */
  async function pushOff(msg) {
    const sub = await PWA.reg.pushManager.getSubscription();
    if (sub) { await api('pushUnregister', { sub: { endpoint: sub.endpoint } }).catch(() => {}); await sub.unsubscribe(); }
    PUSH.endpoint = ''; store.del('pushKinds'); render(); toast(msg || '通知をオフにしました');
  }
  /** 通知をオンにする（設定と紹介の両方から）。許可の確認は押した直後に出す（iPhone は押した操作の中でないと出せない） */
  async function enablePush(f, btn, kinds, after) {
    if (!kinds.length) { sheetErrorIn(f, '受け取る通知を1つ以上選んでください。（すべてやめるときは、上の「通知を受け取る」をオフに）'); return; }
    if (Notification.permission === 'default') {
      let perm = 'default';
      try { perm = await Notification.requestPermission(); } catch (e) { perm = 'denied'; }
      if (perm !== 'granted') { sheetErrorIn(f, '通知が許可されませんでした。「許可」を押すと受け取れます。'); if (after) after(false); else render(); return; }
    }
    await busy(btn, async () => {
      try { const r = (await registerPush(kinds)) || { kinds: [] }; if (after) after(true, r); else toast(r.kinds.length ? '通知をオンにしました。「テスト通知を送る」で確かめられます' : '受け取れる通知がありません' + (loginAll() ? '' : '（自分の名前を選んでください）')); }
      catch (e) { sheetErrorIn(f, e.message); }
    });
  }
  function pushBlock() {
    let h = '<section class="block" id="push"><div class="block-h"><h2>通知</h2><span class="count">この端末</span></div>';
    if (!pushSupported()) {
      if (isIOS() && !isStandalone()) return h + '<p class="lead-line small">iPhone では、<b>ホーム画面に追加したアプリ</b>からだけ通知を受け取れます（iOS 16.4 以上）。上の手順で追加して、ホーム画面のアイコンから開き、ここで設定してください。</p></section>';
      return h + '<p class="lead-line small">このブラウザでは通知を受け取れません。LINE の中で開いているときは、Chrome か Safari で開き直してください。</p></section>';
    }
    if (!PWA.reg || !S.data.pushKey) return h + '<p class="lead-line small">準備中です。少し待ってから開き直してください。</p></section>';
    if (!PUSH.ready) { loadPush().then(() => { if (S.route.name === 'settings') render(); }); return h + '<p class="empty small">読み込み中…</p></section>'; }
    // ふつうのアプリと同じ形：上に全体のスイッチと今の状態、その下に種類ごとのスイッチ（押すとすぐ保存）
    const on = !!PUSH.endpoint, cur = on ? store.get('pushKinds', []) : pushKindsFor().map((k) => k[0]); // オフのときは、オンにすると届くもの（はじめはすべて）
    const denied = Notification.permission === 'denied';
    const state = denied ? 'スマホの設定で「許可しない」になっています' : on ? 'この端末で受け取っています' : 'オフ。オンにすると、下のものが届きます';
    h += '<div class="pmain"><label class="pk swk swmain"><span><b>通知を受け取る</b><small class="pstate' + (on ? ' on' : denied ? ' ng' : '') + '">' + state + '</small></span>' +
      '<input type="checkbox" class="sw" role="switch" data-act-change="push-main"' + (on ? ' checked' : '') + (denied ? ' disabled' : '') + ' aria-label="通知を受け取る"></label></div>' +
      (denied ? pushDeniedHelp() : '') + '<p class="form-err" hidden></p>';
    if (!PREF.self) h += '<p class="hint strong">「今週あと○回」「応援」は、' + (loginAll() ? '選手としてログインしている人だけが受け取れます。' : '上の「自分の名前」を選ぶと受け取れます。') + '</p>';
    h += '<ul class="pushk swl' + (on ? '' : ' off') + '" aria-label="受け取る通知">' + pushKindItems(cur, on ? 'on' : 'off') + '</ul>' +
      (on ? '<div class="toolbar"><button type="button" class="btn small" data-act="push-test">' + icon('bell') + 'テスト通知を送る</button></div>' : '') +
      '<p class="note">通知はこの端末だけの設定です。だれが何回やったかは本人にしか届きません（まだの人をみんなに知らせることはしません）。</p>';
    return h + '</section>';
  }

  function installBlock() {
    if (isStandalone()) return '<section class="block"><div class="block-h"><h2>ホーム画面のアプリ</h2></div><p class="lead-line small">' + icon('check') + 'ホーム画面から開いています。新しいバージョンが出ると、画面の下に「更新する」が出ます。</p></section>';
    let h = '<section class="block"><div class="block-h"><h2>ホーム画面に追加</h2></div><p class="lead-line small">ホーム画面にアイコンを置くと、アプリのように1タップで開けます（ストアからのインストールは要りません）。</p>';
    if (PWA.prompt) h += '<div class="toolbar"><button class="btn primary" data-act="pwa-install">' + icon('plus') + 'ホーム画面に追加</button></div>';
    else if (isIOS()) h += '<ol class="howto"><li><b>Safari</b> でこのページを開く（LINEの中で開いているときは、右下のメニューから「Safariで開く」）</li><li>下の<b>共有ボタン</b>（□に↑）を押す</li><li><b>「ホーム画面に追加」</b>→ 右上の「追加」</li></ol>' +
      '<p class="note">ホーム画面から開くと、ログイン' + (loginAll() ? '' : 'や自分の名前') + '・文字の大きさの設定はもう一度必要です（Safari とは別に保存されます）。</p>';
    else h += '<ol class="howto"><li><b>Chrome</b> でこのページを開く</li><li>右上の<b>⋮</b>を押す</li><li><b>「ホーム画面に追加」</b>または<b>「アプリをインストール」</b></li></ol>';
    return h + '<p class="note"><a class="tap" href="#help/install">くわしい手順（絵つき）</a></p></section>'; // 押せる高さを24px以上に（B-010）
  }

  const ICON = {
    cam: '<path d="M4 8h3l2-3h6l2 3h3v11H4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="13" r="3.5" fill="none" stroke="currentColor" stroke-width="2"/>',
    alert: '<path d="M12 3 2 20h20zM12 9v5M12 16.5v1" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    more: '<circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/>',
    // 2.32.0-t8：AIの画面（さがす・止める・直す・いちばん下へ）
    search: '<circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m16 16 4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2.5"/>',
    edit: '<path d="M4 20h4L19.5 8.5l-4-4L4 16zM13.5 6.5l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    // 2.32.0-t9：AIの入力欄（熟考・話して入力・付けたファイル：動画・音声・PDF やテキスト・外す）
    bulb: '<path d="M9.2 17.5h5.6M10 21h4M12 3a6 6 0 0 0-3.7 10.7c.6.5 1 1.2 1 2v.8h5.4v-.8c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    film: '<rect x="3" y="5" width="18" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 9.3v5.4l4.6-2.7z"/>',
    wave: '<path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    doc: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>',
    copy: '<path d="M9 9h10v12H9zM5 3h10v3H8v11H5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    share: '<path d="M12 3v12M8 7l4-4 4 4M6 11H5v10h14V11h-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    dots: '<circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/>',
    bell: '<path d="M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    help: '<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9.5 9.5a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2.2-2.5 3.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="17.3" r="1.2"/>',
    star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    spark: '<path d="M10 2.5 11.9 8 17.5 10 11.9 12 10 17.5 8.1 12 2.5 10 8.1 8z"/><path d="M18 13.5l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z"/>',
    // 2.32.0-t3：AIに聞く（履歴・自分・部全体・種目の説明）
    clock: '<circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 7.6V12l3 2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    person: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5c0-4.2 3.4-7 7.5-7s7.5 2.8 7.5 7z"/>',
    team: '<circle cx="12" cy="7.6" r="3.2"/><path d="M6 19.5c0-3.5 2.7-5.9 6-5.9s6 2.4 6 5.9z"/><circle cx="5" cy="9.6" r="2.4"/><path d="M.9 17.6c0-2.5 1.8-4.2 4.1-4.2 1 0 1.8.3 2.5.8A7.7 7.7 0 0 0 5 17.6z"/><circle cx="19" cy="9.6" r="2.4"/><path d="M23.1 17.6c0-2.5-1.8-4.2-4.1-4.2-1 0-1.8.3-2.5.8a7.7 7.7 0 0 1 2.5 3.4z"/>',
    book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v14H6.5A1.5 1.5 0 0 0 5 18.5zM5 18.5A1.5 1.5 0 0 0 6.5 20H19" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    play: '<path d="M8 5v14l11-7z"/>',
    scale: '<path d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm7 3a5 5 0 0 0-4.6 3h3.1l1.5-2 .5.4-1 1.6H16.6A5 5 0 0 0 12 7z" fill-rule="evenodd"/>',
    trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    image: '<path d="M4 5h16v14H4z M4 16l5-5 4 4 2-2 5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="15.5" cy="9" r="1.6"/>',
    home: '<path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    rank: '<path d="M4 20V10h4v10zm6 0V4h4v16zm6 0v-7h4v7z"/>',
    cal: '<path d="M7 2v3M17 2v3M3 9h18M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    menu: '<path d="M2 10h3V7h3v10H5v-3H2zm20 0h-3V7h-3v10h3v-3h3zM9 11h6v2H9z"/>',
    users: '<path d="M8.5 4.5 11 3.5q1 1.6 2 0l2.5 1 5 2.6-1.6 2.6-1.9-1.1V20H7V8.6l-1.9 1.1L3.5 7.1z"/>', // ジャージ。右の袖が短く、胴が左に寄っていたのを、左右対称に（2.34.0）
    check: '<path d="M4 12.5 9.5 18 20 6" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
    gear: '<path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm9 3.5-2.1-.8a7 7 0 0 0-.6-1.5l.9-2-1.9-1.9-2 .9a7 7 0 0 0-1.5-.6L13 4h-2l-.8 2.1a7 7 0 0 0-1.5.6l-2-.9-1.9 1.9.9 2a7 7 0 0 0-.6 1.5L3 12l2.1.8c.1.5.3 1 .6 1.5l-.9 2 1.9 1.9 2-.9c.5.3 1 .5 1.5.6L11 20h2l.8-2.1c.5-.1 1-.3 1.5-.6l2 .9 1.9-1.9-.9-2c.3-.5.5-1 .6-1.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
    back: '<path d="M15 5 8 12l7 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',
    next: '<path d="m9 5 7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',
    lock: '<path d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V7a3 3 0 0 0-6 0z"/>',
    plus: '<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    reload: '<path d="M19 12a7 7 0 1 1-2.05-4.95M19 4v4h-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>',
    send: '<path d="M4 12 20 4l-5 16-3.5-6.5zM11.5 13.5 20 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    grid: '<path d="M4 5h16v14H4zM4 10h16M4 14.5h16M9.3 5v14M14.7 5v14" fill="none" stroke="currentColor" stroke-width="1.8"/>',
    crown: '<path d="M4 18 3 8l5 4 4-6 4 6 5-4-1 10z" fill="currentColor"/><path d="M5 20.5h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    flag: '<path d="M6 21V4M6 4h11l-2 4 2 4H6" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>'
  };
  const icon = (n) => '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">' + ICON[n] + '</svg>';

  // ジャージ（背中側）。num に背番号の位置へ入れる文字、name に背中上部の名前
  // ジャージは部のユニホーム（2026年デザイン資料）をなぞった絵。index.html の #jk-front／#jk-back を使い回す
  const JK_VB = '0.6 4 132.1 106.2';
  function jersey(opt) {
    const kind = opt.kind || 'home';
    const front = kind === 'mark' || opt.front;
    const num = String(opt.num == null ? '' : opt.num);
    const fs = num.length >= 4 ? 20 : num.length === 3 ? 27 : 38;
    return '<svg class="jersey j-' + kind + (opt.cls ? ' ' + opt.cls : '') + '" viewBox="' + JK_VB + '" aria-hidden="true">' +
      '<use href="#jk-' + (front ? 'front' : 'back') + '"/>' +
      (!front && opt.name ? '<text x="66.6" y="27" class="jn-name" text-anchor="middle">' + esc(opt.name) + '</text>' : '') +
      (!front && num ? '<text x="66.6" y="' + (opt.name ? 64 : 60) + '" class="jn-num" text-anchor="middle" font-size="' + fs + '">' + esc(num) + (opt.suffix ? '<tspan class="jn-suf" font-size="' + Math.round(fs * 0.42) + '" dx="1">' + esc(opt.suffix) + '</tspan>' : '') + '</text>' : '') +
      (opt.shine ? '<g clip-path="url(#jk-clip)"><rect class="jk-shine" x="-70" y="0" width="56" height="112" fill="url(#jk-shine-g)"/></g>' : '') +
      '</svg>';
  }

  // ---------- 状態 ----------
  const S = {
    data: null, idx: null, loading: false, loadError: '', lastLoad: 0,
    token: store.get('token', ''), viewToken: store.get('viewToken', ''),
    kind: store.get('kind', 'week'), anchor: null,
    group: 'ALL', position: '', sort: 'count',
    menuTab: 'upcoming', menuGroup: 'ALL', exPart: '',
    rec: { date: null, edits: {}, group: 'ALL', position: '' },
    memberMonth: null, logs: null, route: { name: 'home', arg: '' }, counted: false,
    hist: {}, archive: null, recSort: store.get('recSort', 'pos')
  };
  const me = () => (S.data && S.data.me) || null;
  const STAFF_P = { admin: 1, manager: 1, captain: 1, leader: 1 };
  const can = (what) => {
    const m = me();
    if (!m) return false;
    const lead = m.perm === 'leader' || m.perm === 'captain'; // 主将・副主将（メニューを作れる）
    if (what === 'record') return m.perm === 'admin' || m.perm === 'manager';
    // 手で「実施した」を付ける（「記録」の画面）。2.30.1：動画で記録する形では管理者だけ
    if (what === 'mark') return m.perm === 'admin' || (m.perm === 'manager' && !loginAll());
    if (what === 'menu') return m.perm === 'admin' || lead;
    if (what === 'admin') return m.perm === 'admin';
    if (what === 'anyStaff') return m.perm === 'admin' || m.perm === 'manager' || lead;
    if (what === 'body') return m.perm === 'admin' || m.perm === 'manager' || lead;
    if (what === 'archive') return m.perm === 'admin' || m.perm === 'manager' || lead;
    return false;
  };
  // 下のメニューの並び（「撮る」「記録」があるか）と見出しの役割の表示だけに使う覚え書き（B-011）。
  // 開き直した直後（前の情報を出して、サーバーに確かめている間）も並びが変わらないように。権限はいつもサーバーで確かめる
  const tokTail = () => String(S.token || '').slice(-8);
  // 前に開いたときのホームの内容（2.34.0）：あとから届くカード（自分の今日のやったメニュー・幹部の「自己ベストを更新した人」）を、開いたときから出しておく。
  // 前は2〜8秒後に出て、下の物がずれていた。だれのログインで読んだか（tk）を付け、ログアウト・ログイン切れで消す（forgetSeen）
  function homeSeen(k) { const o = store.get('homeSeen', null); return o && o.tk === tokTail() ? o[k] : undefined; }
  function homeKeep(k, v) {
    const o = store.get('homeSeen', null), n = o && o.tk === tokTail() ? o : { tk: tokTail() };
    if (JSON.stringify(n[k]) === JSON.stringify(v)) return;
    n[k] = v; store.set('homeSeen', n);
  }
  function navHint() { const h = S.token ? store.get('navHint', null) : null; return h && h.tk === tokTail() ? h : null; }
  function saveNavHint(d) {
    const m = d && d.me;
    if (!m || !S.token) return;
    const x = (d.members || []).find((y) => y.id === m.id);
    const h = { tk: tokTail(), perm: m.perm, player: !!(x && x.player && x.active), who: permLabel(x || m) };
    const old = store.get('navHint', null);
    if (!old || old.tk !== h.tk || old.perm !== h.perm || old.player !== h.player || old.who !== h.who) store.set('navHint', h);
  }
  const goal = () => L.goalOf(S.data && S.data.weekGoal);
  const positions = () => (S.data && S.data.positions && S.data.positions.length ? S.data.positions : FALLBACK_POS);
  const posOf = (code) => positions().find((p) => p.code === code) || null;
  const memberById = (id) => (S.data.members || []).find((m) => m.id === id) || null;
  const nameOf = (id) => { const m = memberById(id); return m ? m.name : ''; };
  /** 「自分」の部員ID：全員ログイン版はログインした本人（見るだけの人を除く）、前の版は設定で選んだ名前。いなければ空 */
  const selfId = () => { if (!S.data || !S.data.members) return ''; const m = me(), id = loginAll() ? (m && m.perm !== 'guest' ? m.id : '') : PREF.self; return id && memberById(id) ? id : ''; };
  const posLabel = (m) => (m.position ? m.position + (m.subs && m.subs.length ? '<small>/' + m.subs.map(esc).join('/') + '</small>' : '') : (m.group || '－'));
  const posText = (m) => (m.position ? m.position + (m.subs && m.subs.length ? '/' + m.subs.join('/') : '') : (m.group || '未設定'));

  // ---------- 通信 ----------
  // 待つ時間の上限（電波が弱くて返事が来ないとき、ずっと待たない）。読むだけは15秒、保存などは30秒
  const READ_OPS = { workouts: 1, wkPRs: 1, state: 1, memberHistory: 1, logs: 1, feedbackList: 1, feedbackMine: 1, sessions: 1, trash: 1, menuArchive: 1, clips: 1, clipVideo: 1, aiChats: 1, aiUsage: 1, aiProgress: 1, perfStats: 1 };
  const RESEND_OK = { saveRecords: 1, saveRecordsWeek: 1, saveWorkout: 1 }; // 送り直しても二重にならない
  // 押し直しても二重にできない操作（作るもの：A-012）。同じ中身で送り直すときは同じ印（rid）を付け、サーバーは2回目に1回目の結果を返す。
  // 返事が来たら（うまくいった・中身のまちがい）印を捨てる。時間切れ・通信のエラー・混雑のときだけ残す（押し直しのため）。サーバーの ONCE_OPS と同じ
  // 2.28.1：書く操作は全部この印を付ける（対策③）。印があるので、時間切れ・混雑のときは自動で送り直す（二重にならない）
  const ONCE_OPS = { saveMenu: 1, copyMenu: 1, saveTemplate: 1, saveExempt: 1, saveExercise: 1, importExercises: 1, guestSave: 1, feedback: 1, exemptRequest: 1, saveBody: 1, saveMax: 1, deleteMax: 1,
    register: 1, login: 1, changePin: 1, unregister: 1, regsAck: 1, clipFlag: 1, clipCancel: 1, clipApprove: 1, setIcon: 1, resetIcon: 1,
    exemptDecide: 1, exemptCancel: 1, guestDelete: 1, deleteRecord: 1, restoreRecord: 1, deleteMenu: 1, deleteTemplate: 1, saveMember: 1, bulkMembers: 1,
    importMembers: 1, setMemberActive: 1, promote: 1, deleteExempt: 1, resetPin: 1, saveSettings: 1, deleteBody: 1, saveBodyGoal: 1, deleteExercise: 1,
    stamp: 1, pinRequest: 1, dismissPinRequest: 1, logoutSession: 1, bulkPerms: 1, feedbackDone: 1, aiSettings: 1, aiThread: 1 };
  const RIDS = new Map();
  // サーバーの時計とのずれ（D-013）。返事に now（サーバーの今の時刻）があれば、往復の真ん中の時刻と比べて覚える。
  // 「今日」と撮った時刻はサーバーの時計で決める（スマホの時計がずれていても、0時の前後に撮れない・日曜の夜の分が次の週に入る、にならないように）
  // 起動したときは、前回わかったずれを使う（返事が来るまでの間も、日付をサーバーにそろえる）
  const CLOCK = { off: +store.get('clockOff', 0) || 0, warned: false };
  const nowSrv = () => Date.now() + CLOCK.off;
  const todaySrv = () => L.todayJST(nowSrv());
  function clockSet(srvNow, t0, t1) {
    CLOCK.off = Math.round(srvNow - (t0 + t1) / 2);
    if (Math.abs(CLOCK.off - (+store.get('clockOff', 0) || 0)) > 5000) store.set('clockOff', Math.abs(CLOCK.off) < 5000 ? 0 : CLOCK.off); // 5秒より小さい違い（通信の時間など）は覚え直さない
    if (Math.abs(CLOCK.off) >= 60000 && !CLOCK.warned) { // 1分以上ずれているときは、1回だけ知らせる
      CLOCK.warned = true;
      const n = Math.round(Math.abs(CLOCK.off) / 60000), howMuch = n >= 60 ? Math.floor(n / 60) + '時間' + (n % 60 ? (n % 60) + '分' : '') : n + '分';
      setTimeout(() => toast('スマホの時計が' + howMuch + (CLOCK.off < 0 ? '進んで' : '遅れて') + 'います。撮った時刻と日付は、正しい時刻で記録します'), 600);
    }
  }
  const newRid = () => { const a = new Uint8Array(8); (window.crypto || window.msCrypto).getRandomValues(a); return Array.from(a).map((b) => ('0' + b.toString(16)).slice(-2)).join(''); };
  // 書いたあとに画面を読み直す操作。サーバーに「書いたあとの最新の情報」も一緒に返してもらい、読み直しの往復を省く
  const AFTER_OPS = { bulkMembers: 1, bulkPerms: 1, clipCancel: 1, copyMenu: 1, deleteExempt: 1, deleteMenu: 1, deleteTemplate: 1, dismissPinRequest: 1,
    exemptCancel: 1, exemptDecide: 1, exemptRequest: 1, guestDelete: 1, guestSave: 1, importMembers: 1, promote: 1, resetPin: 1, saveExempt: 1,
    saveMember: 1, saveMenu: 1, saveSettings: 1, saveTemplate: 1, setMemberActive: 1, unregister: 1 };
  const AFTER_FRESH_MS = 20000;
  function timeoutError(op) {
    return { code: 'timeout', message: READ_OPS[op] ? '読み込みに時間がかかったため、途中でやめました。少し待ってから、もう一度試してください。'
      : RESEND_OK[op] ? '時間内に返事がありませんでした。電波のよい所で、もう一度「保存」を押してください（同じ記録が二重になることはありません）。'
        : ONCE_OPS[op] ? '時間内に返事がありませんでした。電波のよい所で、もう一度同じボタンを押してください（二重にできることはありません）。'
        : '時間内に返事がありませんでした。保存できたかどうか、画面を読み込み直して確かめてから、もう一度試してください。' };
  }
  // 同時に送る本数（F-007）：ウェブアプリは持ち主1人の実行として数えられ、Google の「同時に動ける数」に上限がある。
  // 1台から一度に送るのは2本まで。裏の読み込み（サムネイル・アイコン・動画の先読み）は1本まで（押した操作を待たせない）
  const NET_MAX = 2, NET_BG_MAX = 1;
  // aiProgress（2.32.0-t17）：AIを待っている間の様子見も裏のもの（押した操作を先に）
  const BG_OPS = { clipThumbs: 1, icons: 1, aiProgress: 1 };
  /** READ_OPS のほかで、画面の中身を変えない操作 */
  const NO_CHANGE = { ping: 1, wkNames: 1, clientError: 1 };
  const NET = { n: 0, bg: 0, q: [] };
  function netNext() {
    while (NET.n < NET_MAX && NET.q.length) {
      let i = NET.q.findIndex((x) => !x.bg); // 押した操作を先に
      if (i < 0) { if (NET.bg >= NET_BG_MAX) return; i = 0; }
      const it = NET.q.splice(i, 1)[0];
      NET.n++; if (it.bg) NET.bg++;
      let done = false;
      it.go(() => { if (done) return; done = true; NET.n--; if (it.bg) NET.bg--; netNext(); });
    }
  }
  const netTake = (bg) => new Promise((go) => { NET.q.push({ bg: bg, go: go }); netNext(); });
  // 混んでいて断られたとき（Google のエラー画面・429・5xx・サーバーのロック待ち）に、少し待って自動でやり直してよい操作（F-007）
  // ＝読むだけ・同じ内容を送り直しても二重にならない操作。ほかの操作は、保存できたかどうかわからないので自動ではやり直さない
  const RETRY_OK = Object.assign({ clipThumbs: 1, icons: 1, clipStart: 1, clipDraft: 1, clipUpload: 1 }, READ_OPS, RESEND_OK);
  const RETRY_WAIT = [1200, 3000];
  // 時間切れのとき、すぐに1回だけ自動でやり直す操作（読むだけ。動画の再生は除く）。
  // スマホでアプリを裏から戻した直後などは、前のつながりが切れたままで返事が来ないことがある。新しく送り直すと、たいてい数秒で返る。
  // Google 側で、受け取った通信が動かないまま返事が来ないことがある（2026-12-01 の実測で4回に1回。実行数に「失敗・0秒」と出るもの）。
  // ふだんは4秒以内に返るので、8秒待って返事がなければ止まったとみなして送り直す。やり直しは2回まで（8秒→10秒→12秒）
  const TIMEOUT_RETRY = { workouts: 1, wkPRs: 1, state: 1, memberHistory: 1, logs: 1, feedbackList: 1, feedbackMine: 1, sessions: 1, trash: 1, menuArchive: 1, clips: 1, ping: 1 };
  const TRY_MS = [8000, 10000, 12000];
  // 書く操作（印つき・送り直しても二重にならないもの）の待ち時間と、やり直しの回数（2.28.1：対策③）。
  // 書く操作は読むより時間がかかる（登録は6〜8秒、ほかの人の保存を待つこともある）ので長めに待つ。
  // 1回目がサーバーでまだ動いているときは「処理中」と返るので、少し待って聞き直す（終わっていれば1回目の結果が返る）
  const W_TRY_MS = [15000, 15000, 20000];
  // 動画を送る通信（2.31.5）：Google 側で、受け取った通信が動かないまま返事が来ないことがある（本番の実行数に「失敗・0秒」。
  // 同時に動いている数が0〜1本の空いている時間にも起きていた：2026-12-13 調査）。前は①を30秒・動画を60秒待ってから「送れなかった」にしていた。
  // 止まったら早めに送り直す（同じ動画は二重にならない：サーバーが撮った時刻で見分ける）。ふつうは①が1〜3秒、動画が3〜8秒で返る
  // 下書き（clipDraft）は送り直さない：届かなくても「送る」のあとで動画を送るので困らない。20秒で見切って、「送る」を待たせない
  const CLIP_TRY = { clipStart: [12000, 15000, 20000], clipUpload: [25000, 30000, 45000] };
  /** 開発用サーバーのテストだけ：待ち時間を短くする（localStorage の clipTryScale。本物のサーバーでは使わない） */
  const clipTryScale = () => (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && +store.get('clipTryScale', 0)) || 1;
  const clipTries = (op) => CLIP_TRY[op].map((ms) => Math.round(ms * clipTryScale()));
  // ---------- アプリが裏に回ったら、途中の通信を残さない（2.28.1：スクリーンタイムが何時間も数えられる件） ----------
  // iPhone はアプリを裏で止める。途中の通信が残ったまま止まると、その間ずっと「使っている」と数えられることがある
  // （通知で一瞬起こされたときに始めた読み込みが、次に起こされるまで何時間も残っていた：2026-12-03 調査）。
  // 裏に回ったら打ち切り、表示に戻ったら送り直す（読むもの・印のある書く操作・上書きの保存は、送り直しても二重にならない）。
  // 動画を送る流れ（下書き・①・動画）は今までどおり（送り終わるまで画面を開いておく前提・自分でやり直す仕組みがある）
  const INFLIGHT = new Set();
  const KEEP_IN_BG = { clipStart: 1, clipDraft: 1, clipDraftDrop: 1, clipUpload: 1, clientError: 1, pushInbox: 1, aiFileStart: 1, aiFileChunk: 1 }; // aiFile〜：AIに付けるファイル（2.32.0-t9。送り直しは 22-ai.js）
  function abortInflight() { INFLIGHT.forEach((f) => { f.hidden = true; try { f.ctl.abort(); } catch (e) { /* noop */ } }); }
  /** その印（rid）の通信をやめる（AIの■。2.32.0-t17）。サーバーは続けている */
  function abortReq(rid) { INFLIGHT.forEach((f) => { if (rid && f.rid === rid) { f.stop = true; try { f.ctl.abort(); } catch (e) { /* noop */ } } }); }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') abortInflight(); });
  window.addEventListener('pagehide', abortInflight);
  /** 本当に画面に出ているか：表示中で、しかも画面の描き直し（requestAnimationFrame）が1秒以内に来る。
   *  ロック画面が点いただけ（通知）・止められる直前は描き直しが来ないので false */
  function onScreen(ms) {
    return new Promise((ok) => {
      if (document.visibilityState !== 'visible') { ok(false); return; }
      let done = false;
      const fin = (v) => { if (!done) { done = true; ok(v && document.visibilityState === 'visible'); } };
      requestAnimationFrame(() => requestAnimationFrame(() => fin(true)));
      setTimeout(() => fin(false), ms || 1000);
    });
  }
  /** 本当に画面に出るまで待つ（裏で打ち切った通信を送り直す前） */
  function whenOnScreen() {
    return new Promise((ok) => {
      const tryIt = async () => { if (await onScreen()) { document.removeEventListener('visibilitychange', h); ok(); } };
      const h = () => { if (document.visibilityState === 'visible') setTimeout(tryIt, 300); };
      document.addEventListener('visibilitychange', h);
      tryIt();
    });
  }
  const W_BUSY_WAIT = [2000, 3500, 5000, 7000];
  const autoResend = (op) => !!(RESEND_OK[op] || ONCE_OPS[op]);
  // だれのログインで始めた通信か（2.32.0-t20）。ログイン・登録・ログアウト・ログイン切れのたびに増える番号（暗証番号を変えただけでは増えない）。
  // 通信は始めたときの番号を覚えておき、待っている間に変わっていたら、送り直さない・返事も使わない（relogin）。動画を送る通信の返事だけは、届いたことを知るために受け取る
  let loginN = 0;
  const RELOGIN = 'ログインが変わりました。';
  /** ログイン・登録ができた：その人の印（トークン）で通信する */
  function loginAs(token) { S.token = token; store.set('token', token); loginN++; }
  async function api(op, payload, opt) {
    const ln = loginN;
    let ridKey = '';
    if (ONCE_OPS[op]) {
      ridKey = op + '|' + JSON.stringify(payload || {});
      if (!RIDS.has(ridKey)) RIDS.set(ridKey, newRid());
      payload = Object.assign({}, payload, { rid: RIDS.get(ridKey) });
    }
    // AIに聞く（答えまで何分もかかることがある）は「2本まで」に数えない（2.32.0-t17）：数えると、そのあいだ保存・動画・ページの読み込みが1本ずつになり、
    // ■で止めてすぐ次を聞くと、ほかの操作が全部待たされていた。AIは1台から1つずつ（AI.sending）で、サーバーでも同時に10人までにしている
    // 動画の「送る」の知らせ（clipStart）も待たせない（2.34.0）：小さくて1回だけ。前は、裏の読み込みが終わるまで最大2秒待っていた
    const free = op === 'aiAsk' || op === 'clipStart' ? () => {} : await netTake(!!(opt && opt.bg) || !!BG_OPS[op]);
    const W = autoResend(op) && !TIMEOUT_RETRY[op];
    const C = !!CLIP_TRY[op]; // 動画を送る通信（2.31.5）
    const tries = TIMEOUT_RETRY[op] ? TRY_MS : C ? clipTries(op) : W ? W_TRY_MS : null;
    const kind = W ? '書く操作・' : C ? '動画・' : '';
    /** あきらめるときのエラーに、かかった時間と送った回数をつける（動画を送れなかったときの記録に使う：2.31.5） */
    const giveUp = (e) => { if (e && typeof e === 'object') { e.ms = Date.now() - t0; e.n = timedOut + netErr + 1; } return e; };
    let timedOut = 0, netErr = 0;
    const t0 = Date.now();
    try {
      for (let k = 0; ; k++) {
        try {
          if (loginN !== ln) throw { code: 'relogin', message: RELOGIN };
          const r = await apiOnce(op, payload, tries ? tries[timedOut] : 0);
          if (ridKey) RIDS.delete(ridKey);
          if (timedOut || netErr) reportNet(op, kind + 'やり直しで' + (W || C ? 'できた' : '読めた'), Date.now() - t0);
          return r;
        } catch (e) {
          // 裏に回って打ち切った：表示に戻るまで待って送り直す（数えない）。送り直して二重になる操作は、ここでエラーにする
          if (e && e.code === 'hidden') {
            if (!(READ_OPS[op] || op === 'ping' || autoResend(op))) { if (ridKey) RIDS.delete(ridKey); throw { code: 'network', message: '通信が途中で止まりました（アプリが裏に回りました）。もう一度試してください。' }; }
            await whenOnScreen(); k--; continue;
          }
          if (ridKey && !(e && (e.code === 'network' || e.code === 'timeout' || e.busy))) RIDS.delete(ridKey);
          if (e && e.code === 'timeout' && tries && timedOut < tries.length - 1) { timedOut++; k--; continue; } // すぐに送り直す（待たない）
          if (e && e.code === 'timeout' && timedOut && !C) reportNet(op, kind + 'やり直してもだめだった', Date.now() - t0); // 動画は送る側（40-clips.js）がくわしく残す
          // 書く操作・動画：電波が一瞬切れた（届かなかった）ときは、1.5秒待って1回だけ送り直す（印があるので二重にならない）
          if ((W || C) && e && e.code === 'network' && !e.busy && !netErr) { netErr++; k--; await new Promise((ok) => setTimeout(ok, 1500)); continue; }
          // 1回目がまだサーバーで動いている（印の「処理中」）ときは長めに待つ。混雑・エラー画面はこれまでと同じ回数だけ
          const waits = W && e && /前に押した分/.test(e.message || '') ? W_BUSY_WAIT : RETRY_WAIT;
          if (!(e && e.busy) || !(RETRY_OK[op] || W) || k >= waits.length) throw giveUp(e);
          await new Promise((ok) => setTimeout(ok, waits[k] + Math.random() * 1500)); // みんなが同じ時刻にやり直さないよう、少しずらす
        }
      }
    } finally { free(); }
  }
  async function apiOnce(op, payload, waitMs) {
    const body = Object.assign({ op: op, device: DEVICE }, payload || {}), ln = loginN;
    if (S.token) body.token = S.token;
    if (S.viewToken) body.viewToken = S.viewToken;
    if (!(READ_OPS[op] || BG_OPS[op] || NO_CHANGE[op])) S.after = null; // 書く操作の返事に付いてきた最新の情報は、読むだけの操作では古くならない（2.34.0。前は消えて、もう1往復していた）
    if (op === 'login' || op === 'register') body.after = {}; // その人の最新の情報も、一緒にもらう（2.34.0。前は、ログインのあとにもう1往復していた）
    if (AFTER_OPS[op] && S.data && S.data.range && S.data.today === todaySrv()) body.after = { from: S.data.range.from, to: S.data.range.to };
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), waitMs || (op === 'aiAsk' ? 390000 : op === 'aiFileStart' || op === 'aiFileChunk' ? 180000 : op === 'clipUpload' || op === 'clipVideo' ? 60000 : op === 'clipDraft' ? 20000 : READ_OPS[op] || op === 'ping' ? 15000 : 30000)) : 0;
    const fl = ctl && !KEEP_IN_BG[op] ? { ctl: ctl, hidden: false, rid: op === 'aiAsk' ? body.rid : '' } : null;
    if (fl) INFLIGHT.add(fl);
    let res, j;
    const t0 = Date.now();
    try {
      try {
        res = await fetch(API, { method: 'POST', body: JSON.stringify(body), redirect: 'follow', signal: ctl ? ctl.signal : undefined });
      } catch (e) {
        if (fl && fl.stop) throw { code: 'stopped', message: '止めました。' };
        if (fl && fl.hidden) throw { code: 'hidden', message: 'アプリが裏に回ったので、通信を止めました。' };
        if (ctl && ctl.signal.aborted) throw timeoutError(op);
        throw { code: 'network', message: '通信できませんでした。電波の状態を確認して、もう一度試してください。' };
      }
      try { j = await res.json(); } catch (e) {
        if (fl && fl.stop) throw { code: 'stopped', message: '止めました。' };
        if (fl && fl.hidden) throw { code: 'hidden', message: 'アプリが裏に回ったので、通信を止めました。' };
        if (ctl && ctl.signal.aborted) throw timeoutError(op);
        // Google のエラー画面（HTML）：同時に動ける数の上限など、混んでいるとき（busy＝やり直してよいことがある）
        throw { code: 'network', busy: true, message: 'サーバーから正しい返事がありませんでした。少し待ってもう一度試してください。' };
      }
    } finally { clearTimeout(timer); if (fl) INFLIGHT.delete(fl); }
    if (j && typeof j.now === 'number') clockSet(j.now, t0, Date.now());
    else if (j && j._state && typeof j._state.now === 'number') clockSet(j._state.now, t0, Date.now());
    if (loginN !== ln && !CLIP_TRY[op]) throw { code: 'relogin', message: RELOGIN };
    if (!j.ok) throw { code: j.error, busy: j.error === 'busy', message: j.message || 'うまくいきませんでした。少し待ってもう一度試してください。' };
    if (j._state) { if (j._state.ok && loginN === ln) S.after = { d: j._state, at: Date.now() }; delete j._state; }
    return j;
  }

  // ---------- 画面のエラーを自動で記録（1回の起動で5件まで。通信のエラーなど、想定しているものは送らない） ----------
  let errSent = 0, clipErrSent = 0;
  /** clip：動画を送れなかった記録（2.31.5）。画面のエラーとは別に、1回の起動で5件まで */
  function reportError(message, src, line, clip) {
    if (!message) return;
    if (clip) { if (clipErrSent >= 5) return; clipErrSent++; } else { if (errSent >= 5) return; errSent++; }
    try {
      const body = { op: 'clientError', device: DEVICE, message: String(message).slice(0, 300), src: String(src || '').slice(0, 200), line: line || 0,
        page: (location.hash || '#home').split('/')[0], version: VERSION, ua: deviceName() };
      if (S.token) body.token = S.token;
      fetch(API, { method: 'POST', body: JSON.stringify(body), keepalive: true }).catch(() => {});
    } catch (e) { /* 記録できなくても画面は止めない */ }
  }
  // 通信の時間切れを、操作履歴に「画面のエラー」として残す（どのくらい起きているかを知るため。1回の起動で reportError と合わせて5件まで、
  // サーバー側でも同じ文は1日1回）。電波がまったく無いときは届かないが、それでよい
  function reportNet(op, what, ms) {
    reportError('通信の時間切れ：' + op + '・' + what + '（' + Math.round(ms / 1000) + '秒・' + (document.visibilityState === 'visible' ? '表示中' : '裏') +
      (navigator.connection && navigator.connection.effectiveType ? '・' + navigator.connection.effectiveType : '') + '）', 'net', 0);
  }
  window.addEventListener('error', (e) => {
    if (!e || !e.message || /ResizeObserver loop|^Script error\.?$/.test(e.message)) return;
    reportError(e.message, e.filename, e.lineno);
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e && e.reason;
    if (!r || r.code) return; // サーバーが返したエラー（想定内）は送らない
    reportError(r.message || String(r), r.stack ? String(r.stack).split('\n')[1] || '' : '', 0);
  });

  function setData(d) {
    const was = (me() || {}).id || '';
    if (was && !d.me && (d.needLogin || d.loginAll)) loginGone(); // 使っている途中で、ログインが切れていたとわかった（46-form.js）
    S.data = d;
    checkServerVersion(d);
    const gate = d.locked || d.needLogin || d.pinGate; // pinGate：最初の暗証番号のまま（変更するまで中身は来ない：D-002）
    S.idx = gate ? null : L.buildIndex(d);
    if (gate || (d.loginAll && !d.me)) camGate(was); else if (d.loginAll) camReady(); // カメラを開いている間に届いた（2.34.0。40-clips.js）
    if (!gate && d.loginAll) clipCacheSync(); // 読み込み済みの動画の一覧を、新しい state にそろえる
    // 全員ログイン（setlog）：「わたし」はログインした本人だけ。選手なら自分の名前を自動で選び、選手でない人（幹部・見るだけ）は、
    // 前の版でこの端末に選んでいた名前を消す（名前を選ぶ画面はもう無いので、残ると別の人が「わたし」になる）
    if (d.loginAll && d.me) {
      const self = d.me.perm !== 'guest' && d.members && d.members.some((x) => x.id === d.me.id && x.player) ? d.me.id : '';
      if (PREF.self !== self) { PREF.self = self; if (self) store.set('self', self); else store.del('self'); }
    }
    S.lastLoad = Date.now();
    S.stampMap = {};
    (d.stamps || []).forEach((x) => { S.stampMap[x.t + '|' + x.e] = x; });
    if (S.token && !d.me) forgetSeen(!!(d.loginAll || d.needLogin)); // ログインが切れた（期限切れ・登録を消された）
    saveNavHint(d);
    if (!gate) { d.savedAt = Date.now(); d.savedBy = tokTail(); store.set('state2', d); } // savedBy：どのログインの印で読んだか（次に開いたとき、同じ印なら「わたし」も使う）
  }
  /** 今の情報を端末にしまい直す（2.34.0）：自分の操作で変わった分（出した動画・つけた記録など）も、次に開いたときすぐ出るように。
   *  前は、サーバーから読んだときの分だけだったので、動画を出したあとに開き直すと、数秒のあいだ「まだ出していない」に見えることがあった。
   *  しまうのは、同じログインで、この起動でサーバーから読めている情報だけ */
  function stateKeep() {
    if (!S.data || !S.data.members || !S.lastLoad || S.data.savedBy !== tokTail() || gated() || S.data.pinGate) return;
    store.set('state2', S.data);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') stateKeep(); });
  window.addEventListener('pagehide', stateKeep);
  /** 画面と端末が覚えている中身を忘れる（ログアウトしたとき・ログインが切れたとき）。all：全員ログイン版（端末にしまった前の情報も消す：E-011）。
   *  2.32.0-t20：ログアウトとログイン切れで別々に書いてあったものを、ここ1つにまとめた。画面が新しく何かを覚えるようにしたら、ここにも足す。
   *  送り残しの動画・入れかけのやったメニュー・ほかの入力画面の入れかけ（15分）は、ここでは消さない（ログインが切れただけの人が、ログインし直して続けられるように。どれも部員ごとに分けてある） */
  function forgetSeen(all) {
    S.token = ''; store.del('token'); store.del('navHint'); store.del('homeSeen'); wkPressed.clear(); pendingOldPin = ''; S.after = null; S.clipSending = false; loginN++;
    if (all) { // 動画の絵・再生した動画も端末に残さない（F-004・F-005）
      store.del('state2'); store.del('thumbPrune'); THUMB.clear(); clipUrlsDrop();
      S.clipCache = {}; S.clipErr = {}; S.clipThumb = {}; S.clipWait = {};
    }
    aiReset(); // AIの会話・付けたファイル・入れかけの質問も
    Object.keys(WKP).forEach((k) => delete WKP[k]); S.wk = {}; S.wkErr = {}; S.wkPR = null; S.wkNames = null; S.hist = {}; S.logs = null; S.archive = null; S.fb = null; S.fbMine = null;
  }
  /** その日の記録を入れ替え、通算（life）もそろえる（「通算○回」のおめでとうがずれないように） */
  function replaceDay(date, recs) {
    const life = S.data.life || (S.data.life = {});
    S.data.records.filter((x) => x[1] === date && +x[2] === 1).forEach((x) => { const l = life[x[0]]; if (l && --l[0] <= 0) delete life[x[0]]; });
    recs.filter((x) => +x[2] === 1).forEach((x) => { const l = life[x[0]] || (life[x[0]] = [0, x[1]]); l[0]++; if (x[1] < l[1]) l[1] = x[1]; });
    S.data.records = S.data.records.filter((x) => x[1] !== date).concat(recs);
  }
  async function loadState(range) {
    // 直前に書いた操作の返事に、最新の情報が付いていた：読み直さずにそれを使う
    if (!range && S.after && Date.now() - S.after.at < AFTER_FRESH_MS && S.after.d.today === todaySrv()) {
      const d = S.after.d;
      S.after = null; S.loadError = ''; S.loadCode = '';
      setData(d); S.stale = false; S.loading = false;
      return;
    }
    S.after = null;
    S.loading = true; S.loadError = ''; S.loadCode = '';
    try {
      // 日付が変わっていたら、今日を中心にした範囲で読み直す（1回で済むよう、先に今日の日付で比べる）
      const dayChanged = S.data && S.data.today && S.data.today !== todaySrv();
      const d = await api('state', range || (!dayChanged && S.data && S.data.range ? { from: S.data.range.from, to: S.data.range.to } : {}));
      if (S.data && S.data.today && d.today !== S.data.today && !range && !dayChanged) setData(await api('state', {}));
      else setData(d);
      S.stale = false;
    } catch (e) {
      if (e && e.code === 'relogin') return; // 待っている間にログアウト・ログインした：そのあとの読み込みにまかせる
      S.loadError = e.message; S.loadCode = e.busy ? 'busy' : (e.code || ''); // busy：サーバーの混み合い（やり直してもだめだった）
      // もう画面に出ている情報があるときは、「前の情報のまま」と分かる文にする（電波のせいと決めつけない）
      const why = { timeout: '時間がかかったため', busy: 'サーバーが混み合っていたため', network: 'つながらなかったため' }[S.loadCode];
      if (S.data && why) S.loadError = '最新の情報を読み込めませんでした（' + why + '）。表示は前に読み込んだものです。';
    }
    S.loading = false;
  }
  async function ensureRange(from, to) {
    const r = S.data && S.data.range;
    if (!r || S.loading) return;
    if (from >= r.from && to <= r.to) return;
    await loadState({ from: from < r.from ? L.addDays(from, -14) : r.from, to: to > r.to ? L.addDays(to, 14) : r.to });
    renderBg();
  }

  // ---------- トースト・シート ----------
  /** 何もない画面：小さな絵と、次にやること */
  const EMPTY_ART = {
    menu: '<rect x="18" y="14" width="44" height="54" rx="5"/><path d="M30 10h20v9H30zM28 32h24M28 42h24M28 52h14"/><g class="ea-acc"><path d="M50 58h18M53 53v10M65 53v10"/></g>',
    rank: '<path d="M14 66V46h16v20M32 66V34h16v32M50 66V52h16v14M10 66h60"/><g class="ea-acc"><circle cx="40" cy="20" r="6"/></g>',
    list: '<rect x="14" y="16" width="52" height="48" rx="5"/><path d="M24 30h32M24 40h32M24 50h20"/><g class="ea-acc"><path d="M58 52l5 5 9-11"/></g>',
    send: '<path d="M12 40 66 16 54 66 40 46z"/><g class="ea-acc"><path d="M40 46 66 16"/></g>',
    people: '<circle cx="30" cy="30" r="9"/><path d="M14 62c2-12 9-17 16-17s14 5 16 17"/><g class="ea-acc"><circle cx="54" cy="28" r="7"/><path d="M48 46c8-2 16 3 18 14"/></g>'
  };
  function emptyState(art, title, text, action) {
    return '<div class="empty-st"><svg class="ea" viewBox="0 0 80 80" aria-hidden="true">' + (EMPTY_ART[art] || EMPTY_ART.list) + '</svg>' +
      '<p class="es-t">' + title + '</p>' + (text ? '<p class="es-s">' + text + '</p>' : '') + (action || '') + '</div>';
  }
  /** 達成の紙吹雪（えんじ・白・金・黒。1.6秒で消える。動きを減らす設定では出さない） */
  function confetti() {
    if (reduceMotion() || document.hidden) return;
    const box = document.createElement('div');
    box.className = 'confetti'; box.setAttribute('aria-hidden', 'true');
    const colors = ['var(--enji-bg)', '#ffffff', 'var(--gold)', '#1d1d1f', 'var(--enji-bg)'];
    let html = '';
    for (let i = 0; i < 42; i++) {
      const x = 50 + (Math.random() - 0.5) * 70, dx = (Math.random() - 0.5) * 60, rot = Math.round(Math.random() * 720 - 360);
      const dl = Math.random() * 0.25, dur = 1.1 + Math.random() * 0.6, w = 6 + Math.random() * 5;
      html += '<i style="left:' + x.toFixed(1) + '%;--dx:' + dx.toFixed(1) + 'vw;--rot:' + rot + 'deg;width:' + w.toFixed(1) + 'px;height:' + (w * 0.45).toFixed(1) + 'px;background:' + colors[i % colors.length] +
        ';animation-delay:' + dl.toFixed(2) + 's;animation-duration:' + dur.toFixed(2) + 's"></i>';
    }
    box.innerHTML = html;
    document.body.appendChild(box);
    tick(14);
    setTimeout(() => box.remove(), 2200);
  }
  /** 型を削除（keep：明日以降の繰り返しのメニューは残す） */
  async function deleteTemplate(el, t, keep) {
    await busy(el, async () => {
      try { const r = await api('deleteTemplate', { id: t.id, keepMenus: keep }); closeSheet(); await loadState(); render(); toast('型を消しました' + (r.removed ? '（メニュー ' + r.removed + '件も消しました）' : '')); }
      catch (e) { toast(e.message, 'err'); }
    });
  }
  function toast(msg, kind) {
    // 最初の暗証番号でログインした直後：「新しい暗証番号を決める」画面を出しているので、裏の読み込みで返る「先に変更して」は出さない（C-023）
    if (msg === '先に暗証番号を変更してください。' && me() && me().mustChange) return;
    // 同じ文のお知らせがまだ出ていれば、重ねずにそれを出し直す（通信できないとき、同時に何本も失敗して同じ文が並ばないように）
    const same = Array.from($('#toast-root').children).find((x) => x.textContent === String(msg) && !x.classList.contains('out'));
    if (same) { clearTimeout(same._t); same._t = setTimeout(() => { same.classList.add('out'); setTimeout(() => same.remove(), 300); }, kind === 'err' ? 5000 : 2600); return; }
    const el = document.createElement('div');
    el.className = 'toast' + (kind ? ' ' + kind : '');
    el.textContent = msg;
    $('#toast-root').appendChild(el);
    el._t = setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, kind === 'err' ? 5000 : 2600);
  }
  /** 待っている間の知らせ（2.34.0）：回る印と文を出し、終わったら同じ場所で結果の文にかえる。返り値＝終わったときに呼ぶ（文なしなら消すだけ）。6秒たったら先に消す（結果は新しい知らせで出す） */
  function toastWait(msg) {
    const el = document.createElement('div');
    el.className = 'toast wait'; el.innerHTML = '<span class="spin"></span>' + esc(msg);
    $('#toast-root').appendChild(el);
    const out = (ms) => { clearTimeout(el._t); el._t = setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, ms); };
    out(6000);
    return (text, kind) => {
      if (!text) { out(0); return; }
      if (!el.isConnected || el.classList.contains('out')) { toast(text, kind); return; }
      el.className = 'toast' + (kind ? ' ' + kind : ''); el.textContent = text; out(kind === 'err' ? 5000 : 2600);
    };
  }
  let sheetLocked = false;
  // 閉じるときの動きは「抜け殻」（操作できない複製）で見せる。中身はすぐ消すので、閉じた直後に次のシートを開いても混ざらない
  let sheetGhost = null, ghostAt = 0;
  function dropGhost() { if (sheetGhost) { sheetGhost.remove(); sheetGhost = null; } }
  function openSheet(title, html, opt) {
    opt = opt || {};
    const replacing = !!$('#sheet-root .sheet') || (sheetGhost && performance.now() - ghostAt < 120);
    formStash(); // 入れかけの画面の上に別のシートを開くとき（2.33.0）
    dropGhost();
    sheetLocked = !!opt.locked;
    $('#sheet-root').innerHTML =
      '<div class="sheet-bg' + (replacing ? ' still' : '') + '" data-act="sheet-bg"></div>' +
      '<section class="sheet' + (opt.wide ? ' wide' : '') + (opt.cls ? ' ' + opt.cls : '') + (replacing ? ' swap' : '') + (opt.locked ? ' locked' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(title) + '">' +
      '<header class="sheet-h"><h2>' + esc(title) + '</h2>' +
      (opt.locked ? '' : '<button class="xbtn" data-act="sheet-close" aria-label="閉じる">×</button>') + '</header>' +
      '<div class="sheet-b">' + html + '</div></section>';
    document.body.classList.add('sheet-open');
    const f = $('#sheet-root [autofocus]');
    if (f) setTimeout(() => f.focus(), 50);
  }
  function closeSheet(drag) {
    sheetLocked = false;
    const root = $('#sheet-root'), sh = $('.sheet', root);
    dropGhost();
    if (sh && !reduceMotion()) {
      const g = document.createElement('div');
      g.className = 'sheet-ghost'; g.setAttribute('aria-hidden', 'true'); g.inert = true;
      while (root.firstChild) g.appendChild(root.firstChild);
      // 複製がテストや操作に拾われないよう、目印をはずす
      $$('[id],[data-act],[data-form],[name],[autofocus]', g).forEach((el) => ['id', 'data-act', 'data-form', 'name', 'autofocus'].forEach((a) => el.removeAttribute(a)));
      $$('.sheet, .sheet-bg, .sheet-h, .sheet-b', g).forEach((el) => { el.className = el.className.replace(/\bsheet(-bg|-h|-b)?\b/g, 'g$&'); });
      if (drag) g.style.setProperty('--drag', drag + 'px');
      document.body.appendChild(g);
      sheetGhost = g; ghostAt = performance.now();
      setTimeout(() => { if (sheetGhost === g) dropGhost(); else g.remove(); }, 320);
    }
    root.innerHTML = '';
    FORM = null;
    if (!SETUP) S.iced = null; // アイコンを決めている途中で閉じた：選んだ写真も手放す（2.34.0）
    document.body.classList.remove('sheet-open');
  }
  // 下に引いて閉じる（スマホの縦長シートだけ。必ず入力してもらうシートは閉じない）
  (function sheetDrag() {
    let st = null;
    document.addEventListener('pointerdown', (ev) => {
      const h = ev.target.closest && ev.target.closest('#sheet-root .sheet-h');
      if (!h || ev.target.closest('button') || sheetLocked || innerWidth >= 560 || ev.button > 0) return;
      const sh = h.parentElement;
      st = { y: ev.clientY, t: performance.now(), sh, bg: $('#sheet-root .sheet-bg'), dy: 0, id: ev.pointerId };
      sh.classList.add('dragging');
      try { h.setPointerCapture(ev.pointerId); } catch (e) { /* なし */ }
    });
    document.addEventListener('pointermove', (ev) => {
      if (!st || ev.pointerId !== st.id) return;
      const raw = ev.clientY - st.y;
      st.dy = raw > 0 ? raw : -Math.pow(-raw, .6); // 上へはゴムのように少しだけ
      st.sh.style.transform = 'translateY(' + st.dy + 'px)';
      if (st.bg) st.bg.style.opacity = String(Math.max(0, 1 - Math.max(0, st.dy) / (st.sh.offsetHeight || 600)));
    });
    const end = (ev) => {
      if (!st || ev.pointerId !== st.id) return;
      const s = st; st = null;
      const v = s.dy / Math.max(1, performance.now() - s.t);
      s.sh.classList.remove('dragging');
      if (s.dy > Math.min(140, s.sh.offsetHeight * .3) || (s.dy > 24 && v > .5)) { tick(6); sheetDismiss(s.dy); return; }
      s.sh.style.transform = ''; if (s.bg) s.bg.style.opacity = '';
    };
    document.addEventListener('pointerup', end);
    document.addEventListener('pointercancel', end);
  })();
  // ---------- 引っぱって更新・横にはらって期間を送る（スマホ） ----------
  (function gestures() {
    let st = null, ind = null, busyPull = false;
    const PULL = 64;
    const indicator = () => {
      if (!ind) { ind = document.createElement('div'); ind.className = 'ptr'; ind.setAttribute('aria-hidden', 'true'); ind.innerHTML = '<span class="ptr-i">' + icon('reload') + '</span>'; document.body.appendChild(ind); }
      return ind;
    };
    const hide = () => { if (!ind) return; ind.classList.remove('loading', 'ready'); ind.classList.add('back'); ind.style.transform = ''; ind.style.opacity = ''; setTimeout(() => { if (ind) ind.classList.remove('back'); }, 300); };
    // 横に動かせる所（今日の動画の列・部位の切り替えなど）の上で指を動かしたときは、期間を送らない（2.31.2）
    const hScroll = (t) => {
      for (let e = t; e && e !== document.body; e = e.parentElement) {
        if (e.scrollWidth > e.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(e).overflowX)) return true;
      }
      return false;
    };
    const blocked = (t) => !!t.closest('input, textarea, select, .matrix-wrap, .wk-wrap, .poschips, .seg, .stamps, .podium, .guide, #sheet-root, .sheet-ghost, .clip-strip, .sr-list') || hScroll(t);
    document.addEventListener('touchstart', (ev) => {
      if (ev.touches.length !== 1 || !S.data || gated() || busyPull || $('#sheet-root').innerHTML || $('#guide-root').innerHTML || TOUR) { st = null; return; }
      const t = ev.touches[0];
      st = { x: t.clientX, y: t.clientY, t: performance.now(), top: window.scrollY <= 0, mode: '', d: 0, swipeOk: !blocked(ev.target), pullOk: !ev.target.closest('input, textarea, select, .wk-wrap, .guide') };
    }, { passive: true });
    document.addEventListener('touchmove', (ev) => {
      if (!st || ev.touches.length !== 1) return;
      const t = ev.touches[0], dx = t.clientX - st.x, dy = t.clientY - st.y;
      if (!st.mode) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        st.mode = Math.abs(dx) > Math.abs(dy) * 1.4 ? 'x' : (dy > 0 && st.top && st.pullOk ? 'pull' : 'none');
      }
      if (st.mode === 'pull') {
        st.d = Math.min(120, Math.max(0, dy) * 0.5);
        const el = indicator();
        el.style.transform = 'translate(-50%, ' + st.d + 'px) rotate(' + Math.round(st.d * 4) + 'deg)';
        el.style.opacity = String(Math.min(1, st.d / 40));
        el.classList.toggle('ready', st.d >= PULL);
      }
    }, { passive: true });
    document.addEventListener('touchend', async (ev) => {
      const s0 = st; st = null;
      if (!s0) return;
      if (s0.mode === 'pull') {
        if (s0.d < PULL || S.route.name === 'record' && recDirty()) { hide(); return; }
        busyPull = true;
        const el = indicator();
        el.classList.add('loading'); el.style.transform = 'translate(-50%, ' + PULL + 'px)'; el.style.opacity = '1';
        tick(8);
        // 通信が長引いても、くるくるが出たままにならないように（20秒で止める）
        const guard = setTimeout(() => { busyPull = false; hide(); }, 20000);
        try { clipsForget(); await loadState(); render(); }
        finally { clearTimeout(guard); busyPull = false; hide(); }
        toast(S.loadError ? S.loadError : '最新の情報に更新しました', S.loadError ? 'err' : '');
        return;
      }
      if (s0.mode !== 'x' || !s0.swipeOk) return;
      const t = ev.changedTouches[0], dx = t.clientX - s0.x, dy = t.clientY - s0.y, dt = performance.now() - s0.t;
      if (Math.abs(dx) < 70 || Math.abs(dy) > 50 || dt > 700) return;
      const v = dx < 0 ? '1' : '-1';
      const r = S.route.name;
      if (r === 'home' || r === 'rank' || r === 'cal') {
        const p = curPeriod();
        const n = v === '1' ? L.nextPeriod(S.kind, p.from) : L.prevPeriod(S.kind, p.from);
        if (n.from > S.data.today) { const m = $('#main'); if (m) { m.classList.remove('nudge'); void m.offsetWidth; m.classList.add('nudge'); } return; }
        tick(6); acts.period({ dataset: { v: v } });
      } else if (r === 'member' && S.memberMonth) {
        if (v === '1' && L.addMonths(S.memberMonth, 1) > S.data.today) return;
        tick(6); acts.mmonth({ dataset: { v: v } });
      }
    }, { passive: true });
    document.addEventListener('touchcancel', () => { if (st && st.mode === 'pull') hide(); st = null; }, { passive: true });
  })();

  function sheetErrorIn(f, msg) {
    if (msg) formNg = true; // 送ったものが、うまくいかなかった（入れかけを消さない：46-form.js）
    const el = f && $('.form-err', f);
    if (el) { el.textContent = msg; el.hidden = !msg; if (msg) formSeen(); } else if (msg) toast(msg, 'err');
  }
  function sheetError(msg) {
    if (msg) formNg = true;
    const el = $('#sheet-root .form-err');
    if (el) { el.textContent = msg; el.hidden = !msg; if (msg) formSeen(); } else if (msg) toast(msg, 'err');
  }
  async function busy(btn, fn) {
    if (btn && btn.disabled) return;
    const label = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span>' + label; }
    try { await fn(); } finally { if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = label; } }
  }

  // ---------- 期間・絞り込み ----------
  function curPeriod() {
    const a = S.anchor || S.data.today;
    return S.kind === 'week' ? L.weekRange(a) : L.monthRange(a);
  }
  function periodLabel(p) {
    const t = S.data.today;
    // 見出しは必ず2行（今週／先週／3週前、今月／先月／3か月前 ＋ 日付）。幅も固定して、切り替えで矢印が動かないように
    let tag;
    if (S.kind === 'week') {
      const n = Math.round((L.parse(L.weekStart(t)) - L.parse(p.from)) / (7 * 86400000));
      tag = n <= 0 ? '今週' : n === 1 ? '先週' : n + '週前';
    } else {
      const n = (+t.slice(0, 4) - +p.from.slice(0, 4)) * 12 + (+t.slice(5, 7) - +p.from.slice(5, 7));
      tag = n <= 0 ? '今月' : n === 1 ? '先月' : n + 'か月前';
    }
    return { tag: tag, text: S.kind === 'week' ? mdw(p.from) + '〜' + mdw(p.to) : ymLabel(p.from) };
  }
  function periodBar() {
    const p = curPeriod(), lb = periodLabel(p), t = S.data.today;
    const atNow = t >= p.from && t <= p.to;
    return '<div class="pbar">' +
      '<div class="seg" role="group" aria-label="集計の期間">' +
      '<button data-act="kind" data-v="week" aria-pressed="' + (S.kind === 'week') + '">週間</button>' +
      '<button data-act="kind" data-v="month" aria-pressed="' + (S.kind === 'month') + '">月間</button></div>' +
      '<div class="pnav"><button class="ibtn" data-act="period" data-v="-1" aria-label="前の' + (S.kind === 'week' ? '週' : '月') + '">' + icon('back') + '</button>' +
      '<div class="plabel"><b>' + lb.tag + '</b><span>' + lb.text + '</span></div>' +
      '<button class="ibtn" data-act="period" data-v="1" aria-label="次の' + (S.kind === 'week' ? '週' : '月') + '"' + (atNow ? ' disabled' : '') + '>' + icon('next') + '</button></div></div>';
  }
  /** 全体・FW・BK の絞り込み（v2.11 からポジションの絞り込みはなし）。act は data-act の前置き（例 'f' → f-group） */
  function filterBar(group, act) {
    return '<div class="fbar"><div class="seg small" role="group" aria-label="グループ">' +
      ['ALL', 'FW', 'BK'].map((g) => '<button data-act="' + act + '-group" data-v="' + g + '" aria-pressed="' + (group === g) + '">' + MGROUP[g] + '</button>').join('') + '</div></div>';
  }
  function filterOpt() { return { group: S.position ? 'ALL' : S.group, position: S.position, goal: goal() }; }


  function delta(cur, prev, unit) {
    const d = cur - prev;
    const cls = d > 0 ? 'up' : d < 0 ? 'down' : 'flat';
    return '<span class="delta ' + cls + '">' + (d > 0 ? '▲' : d < 0 ? '▼' : '±') + Math.abs(d) + unit + '</span>';
  }

