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
  const VERSION = '2.33.0-t2';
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
    b.click();
  };
  window.addEventListener('pointerdown', (e) => { if (VTN && e.pointerType !== 'touch') vtSkip(); }, { capture: true, passive: true });
  window.addEventListener('touchstart', (e) => {
    vtap = null;
    if (!VTN || e.touches.length > 1) return;
    const t = e.touches[0]; vtap = { x: t.clientX, y: t.clientY, at: Date.now(), timer: 0 }; vtSkip();
  }, { capture: true, passive: true });
  window.addEventListener('touchmove', (e) => { const v = vtap, t = e.touches[0]; if (v && t && (Math.abs(t.clientX - v.x) > 10 || Math.abs(t.clientY - v.y) > 10)) vtap = null; }, { capture: true, passive: true });
  window.addEventListener('touchcancel', () => { vtap = null; }, { capture: true, passive: true });
  window.addEventListener('touchend', () => {
    const v = vtap; if (!v) return;
    if (Date.now() - v.at > 500) { vtap = null; return; } // 長押しは、押したことにしない
    v.timer = setTimeout(() => { if (vtap === v) { vtap = null; vtPress(v); } }, 400);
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
    if (PWA.waiting && !touched && Date.now() - BOOT_AT < 8000 && !q.length) { PWA.waiting.postMessage('skipWaiting'); return; }
    if ($('#update-bar')) return;
    const el = document.createElement('div');
    el.id = 'update-bar'; el.className = 'update-bar'; el.setAttribute('role', 'status');
    el.innerHTML = '<span>アプリの新しいバージョンがあります</span><button class="btn small" data-act="sw-update">更新する</button>';
    document.body.appendChild(el);
  }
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
    users: '<path d="M8.5 4.5 11 3.5q1 1.6 2 0l2.5 1 3 2.6-1.6 2.6-1.9-1.1V20h-8V8.6l-1.9 1.1L3.5 7.1z"/>',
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
   *  送り残しの動画と入れかけのやったメニューは、ここでは消さない（ログインが切れただけの人が、ログインし直して続けられるように。どちらも部員ごとに分けてある） */
  function forgetSeen(all) {
    S.token = ''; store.del('token'); store.del('navHint'); store.del('homeSeen'); wkPressed.clear(); pendingOldPin = ''; S.after = null; S.clipSending = false; loginN++;
    if (all) { // 動画の絵・再生した動画も端末に残さない（F-004・F-005）
      store.del('state2'); store.del('thumbPrune'); THUMB.clear(); clipUrlsDrop();
      S.clipCache = {}; S.clipErr = {}; S.clipThumb = {}; S.clipWait = {};
    }
    aiReset(); // AIの会話・付けたファイル・入れかけの質問も
    formForget(); // 入れかけの入力（2.33.0）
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

  // ===== src/app/10-home.js：ホーム（表彰・応援・最近の達成・声をかけたい人・分析） =====
  // ---------- ホーム ----------
  function vHome() {
    const d = S.data, today = d.today, p = curPeriod(), pv = L.prevPeriod(S.kind, p.from);
    const cur = periodStats(d, S.idx, p.from, p.to, today, { goal: goal() });
    const isNow = today >= p.from && today <= p.to;
    // 途中の週・月は、前の期間も「同じ時点まで」で比べる（月の半ばに前の月まるごとと比べない）
    const span = Math.round((Date.parse(today) - Date.parse(p.from)) / 864e5);
    const pvTo = isNow && L.addDays(pv.from, span) < pv.to ? L.addDays(pv.from, span) : pv.to;
    const pre = periodStats(d, S.idx, pv.from, pvTo, today, { goal: goal() });
    const rk = L.rank(cur.rows, 'count');
    const ranked = rk.filter((r) => r.rank !== null);
    const prevWord = (S.kind === 'week' ? '前の週' : '前の月') + (pvTo !== pv.to ? 'の同じ時点' : '');
    const t = cur.team;
    let h = rosterDownBanner() + promoBanner() + backupErrBanner() + rateTripBanner() + pinReqBanner() + newRegBanner() + exReqBanner() + canceledBanner() + wkWaitBanner() + selfCard() + homeClips() + homeWkPR() + periodBar();
    h += '<section class="board" aria-label="部全体の状況"><svg class="board-streaks" viewBox="25 40 85 66" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><use href="#jk-streaks"/></svg>' +
      '<div class="board-main"><div class="board-k">部全体の実施回数</div>' +
      '<div class="board-v"><span class="num" data-count="' + t.done + '">' + t.done + '</span><span class="unit">回</span></div>' +
      '<div class="board-s">' + prevWord + ' ' + pre.team.done + '回 ' + delta(t.done, pre.team.done, '回') + '</div></div>' +
      '<div class="board-side">' +
      goalCell(t, p.from) +
      '</div></section>';
    // ホームは「いまの状況」だけ。くわしい分析はランキングの「分析」へ
    if (isNow) h += todayCard();
    if (S.kind === 'week') h += goalBlock(cur.rows, isNow, p);
    if (S.kind === 'week' && isNow) h += voiceBlock();
    h += '<section class="block"><div class="block-h"><h2>ランキング</h2><a class="more" href="#rank">すべて見る</a></div>';
    if (!ranked.length) h += emptyState('rank', 'この期間の記録はまだありません', can('mark') ? 'やった人の「実施した」を押すと、ここに順位が出ます。' : (loginAll() ? '動画を送ると、ここに順位が出ます。' : 'マネージャーが記録すると、ここに順位が出ます。'), can('record') ? '<div class="toolbar center"><a class="btn primary" href="#record">' + icon('check') + '記録をつける</a></div>' : '');
    else {
      const pod = podiumPeople(ranked);
      // ホームは表彰台だけ（4位から下はランキングで）。表彰台に乗せきれないときは上位3行
      if (pod.length) h += podium(pod);
      else h += '<ol class="rlist">' + ranked.slice(0, 3).map(rankRow).join('') + '</ol>';
    }
    h += '</section>';
    if (isNow) h += feedBlock();
    if (S.kind === 'month') h += awardsBlock(cur.rows, pre.rows, p, isNow);
    h += '<a class="to-stats" href="#rank" data-act="to-stats">' + icon('rank') + '<span><b>くわしい分析</b><small>FW対BK・ポジション別・達成率の分布' + (S.kind === 'month' ? '・週ごとの達成' : '') + '</small></span>' + icon('next') + '</a>';
    h += '<a class="to-stats exl-link" href="#exlist">' + icon('menu') + '<span><b>種目一覧</b><small>約970種目のフォームの動画・やり方を、部位・器具で探す</small></span>' + icon('next') + '</a>';
    return h;
  }

  // 週◯回（マスト）の達成。週間は人数、月間は「終わった週」の達成率
  function goalCell(t, pfrom) {
    // 週間・月間とも「週◯回の達成率」。％＋メーター＋内訳1行の同じ形（切り替えで高さが変わらない）
    const g = t.goalMax && t.goalMax !== t.goal ? t.goal + '〜' + t.goalMax : t.goal; // 期間の途中で目標回数が変わったら「週3〜4回」（D-007）
    let r, sub;
    if (S.kind === 'week') {
      const n = t.goalNow + t.goalClosed, ok = t.goalNowOk + t.goalHit;
      r = n ? Math.round(ok / n * 100) : null;
      const preWk = S.idx && S.idx.goalFrom && pfrom && L.weekStart(pfrom) < S.idx.goalFrom;
      sub = preWk ? '週の目標は' + mdw(S.idx.goalFrom) + 'の週から数えます' : n ? '達成 ' + ok + '/' + n + '人' + (t.goalNowEx ? '・免除' + t.goalNowEx + '人' : '') : (t.goalNowEx ? '今週は全員免除' : 'まだ対象の人がいません');
    } else {
      r = t.goalClosed ? Math.round(t.goalHit / t.goalClosed * 100) : null;
      sub = t.goalClosed ? '達成 のべ' + t.goalHit + '/' + t.goalClosed + '週' : 'まだ終わった週がありません';
    }
    return '<div class="board-cell"><div class="board-k">週' + g + '回の達成率（マスト）</div>' +
      '<div class="board-v2"><span class="num"' + (r === null ? '' : ' data-count="' + r + '"') + '>' + (r === null ? '－' : r) + '</span>' + (r === null ? '' : '<span class="unit">%</span>') + '</div>' +
      '<div class="meter" role="img" aria-label="' + (r || 0) + '%"><i style="width:' + (r || 0) + '%"></i></div>' +
      '<div class="board-s">' + sub + '</div></div>';
  }
  function goalBlock(rows, isNow, p) {
    const g = goalFor(p.from);
    const list = rows.filter((r) => r.goal.weeks.length).map((r) => Object.assign({ w: r.goal.weeks[0] }, r));
    if (!list.length) return '';
    const exempt = list.filter((r) => r.w.exempt).sort((a, b) => a.sort - b.sort);
    const miss = list.filter((r) => !r.w.exempt && !r.w.ok).sort((a, b) => (a.w.left - b.w.left) || (b.w.count - a.w.count) || (a.sort - b.sort));
    const okN = list.filter((r) => r.w.ok).length;
    let h = '<section class="block goal"><div class="block-h"><h2>週' + g + '回（マスト）' + (isNow ? 'まだの人' : '届かなかった人') + '</h2><span class="count">' + miss.length + '人</span></div>';
    if (!miss.length) h += '<p class="goal-all">' + icon('check') + '全員が週' + g + '回を達成' + (isNow ? 'しています' : 'しました') + '。</p>';
    else {
      const li = (r) => '<li><a href="#member/' + r.id + '">' + avatarOf(r.id, 'av-xs') + '<span class="goal-n">' + esc(r.name) + '</span>' +
        '<span class="goal-c"><b class="num">' + r.w.count + '</b>/' + r.w.need + '</span>' +
        '<span class="goal-s' + (isNow ? '' : ' ng') + '">' + (isNow ? 'あと' + r.w.left : '届かず') + '</span></a></li>';
      const FIRST = 8;
      h += '<ul class="goal-list">' + miss.slice(0, FIRST).map(li).join('') + '</ul>';
      if (miss.length > FIRST) h += '<details class="goal-more"><summary>ほか ' + (miss.length - FIRST) + '人を見る</summary><ul class="goal-list">' + miss.slice(FIRST).map(li).join('') + '</ul></details>';
    }
    if (exempt.length) h += '<p class="goal-ex"><b>今週は免除</b>' + exempt.map((r) => '<a href="#member/' + r.id + '">' + esc(r.name) + '</a>').join('、') + '</p>';
    if (can('record') || can('menu')) h += '<div class="share-row"><button class="btn small" data-act="goal-copy" data-from="' + p.from + '">' + icon('copy') + 'LINE用の文章をコピー</button>' +
      '<button class="btn small line" data-act="goal-line" data-from="' + p.from + '">LINEで送る</button></div>';
    return h + '</section>';
  }
  /** LINE に貼る文章（その週の「まだの人」） */
  function goalText(from) {
    const d = S.data, today = d.today, to = L.addDays(from, 6), g = goalFor(from);
    const st = periodStats(d, S.idx, from, to, today, { goal: g });
    const list = st.rows.filter((r) => r.goal.weeks.length).map((r) => Object.assign({ w: r.goal.weeks[0] }, r));
    const open = to >= today;
    const miss = list.filter((r) => !r.w.exempt && !r.w.ok);
    const okN = list.filter((r) => r.w.ok).length, n = list.filter((r) => !r.w.exempt).length;
    const sn = (r) => r.name.split(/\s+/)[0];
    const dup = {}; list.forEach((r) => { dup[sn(r)] = (dup[sn(r)] || 0) + 1; });
    const sur = (r) => (dup[sn(r)] > 1 ? r.name : sn(r)); // 同じ名字が2人以上いればフルネーム
    let t = '【筋トレ 週' + g + '回チェック】' + mdw(from) + '〜' + mdw(to) + '\n';
    t += '達成 ' + okN + '/' + n + '人' + (open ? '（' + mdw(to) + 'まで）' : '') + '\n';
    if (!miss.length) t += '\n全員達成！' + (open ? 'この調子で' : 'おつかれさま') + '\n';
    else if (open) {
      const by = {};
      miss.forEach((r) => { (by[r.w.left] = by[r.w.left] || []).push(r); });
      Object.keys(by).sort((a, b) => a - b).forEach((k) => { t += '\nあと' + k + '回：' + by[k].sort((a, b) => a.sort - b.sort).map(sur).join('、'); });
      t += '\n\n' + mdw(to) + 'までに週' + g + '回！\n' + (loginAll() ? '筋トレをしたら、アプリで「今日の1本」を撮って送ってください\n' : '');
    } else {
      t += '\nまだ：' + miss.sort((a, b) => a.sort - b.sort).map((r) => sur(r) + '(' + r.w.count + '/' + r.w.need + ')').join('、') + '\n';
    }
    return t + location.origin + location.pathname;
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (x) { ok = false; }
      ta.remove(); return ok;
    }
  }

  function todayCard() {
    const d = S.data, today = d.today;
    const ds = L.dayStatus(d, S.idx, today);
    const menus = menuOrder(S.idx.menusByDate[today] || []);
    if (!menus.length && !can('mark')) return '';
    let h = '<section class="todaycard"><div class="today-h"><h2><span>今日</span>' + mdw(today) + '</h2>' +
      (can('mark') ? '<a class="btn small primary" href="#record">' + icon('check') + '記録する</a>' : '') + '</div>';
    if (menus.length) {
      h += '<ul class="today-menus">' + menus.map((w) => '<li><button data-act="menu-open" data-id="' + w.id + '">' + targetChip(w) + '<b>' + esc(w.title) + '</b>' + menuMeTag(w) + '<span>対象' + w.targets.length + '人</span></button></li>').join('') + '</ul>';
      h += '<p class="today-s">メニュー対象者のうち <b>' + ds.targetDone + '/' + ds.targets + '人</b> が実施' + (ds.targets > ds.targetDone ? (loginAll() ? '。動画を出していない人は明日から「実施していない」になります' : '。記録のない人は明日から「実施していない」になります') : '') + '</p>';
    } else h += '<p class="today-s">今日のメニューはありません。</p>';
    if (ds.othersDone) h += '<p class="today-s">メニュー対象以外で実施 <b>' + ds.othersDone + '人</b></p>';
    return h + '</section>';
  }
  /** 自分が対象のメニューか・自分の分を先に（同じ日の中で。2.33.0：FWの人にも、いつもBKが先に出ていた） */
  const menuMine = (w) => { const id = selfId(); return !!id && (w.targets || []).indexOf(id) >= 0; };
  const menuOrder = (list) => list.map((w, i) => [w, i]).sort((a, b) => (menuMine(b[0]) - menuMine(a[0])) || (a[1] - b[1])).map((x) => x[0]);
  const menuMeTag = (w) => (menuMine(w) ? '<i class="me-tag">自分が対象</i>' : '');
  function targetChip(w) {
    if (w.positions && w.positions.length) return '<span class="chip g-' + w.group + '">' + w.positions.map(esc).join('・') + '</span>';
    return '<span class="chip g-' + w.group + '">' + MGROUP[w.group] + '</span>';
  }

  /** 表彰台に乗せる人：3位以内の人（同率はみんな）。5人をこえるときは1位の人だけ、それでも多ければ乗せない */
  function podiumPeople(ranked) {
    let top = ranked.filter((r) => r.rank !== null && r.rank <= 3);
    if (top.length > 5) top = ranked.filter((r) => r.rank === 1);
    return top.length > 5 ? [] : top;
  }
  function podium(top) {
    const tie = top.filter((r) => r.rank === 1).length > 1 || top.length > 3; // 1位が複数・4人以上のときだけ横並び
    // 同率がなければ 2位・1位・3位 の並び。同率があれば順位の順に同じ大きさで並べる
    const order = !tie && top.length === 3 ? [top[1], top[0], top[2]] : top;
    return '<ol class="podium n' + top.length + (tie ? ' tie' + (top.length > 3 ? ' many' : '') : '') + '">' + order.map((r) =>
      '<li class="pod r' + r.rank + (r.rank === 1 ? ' lead' : '') + '"><a href="#member/' + r.id + '" aria-label="' + r.rank + '位 ' + esc(r.name) + ' ' + (r.podLabel || r.done + '回') + '">' +
      '<span class="pod-j">' + jersey({ num: r.rank, suffix: '位', name: r.name.split(/\s+/)[0], shine: r.rank === 1 && top.filter((x) => x.rank === 1).length === 1 }) + avatarOf(r.id, 'av-badge') + '</span>' +
      '<span class="pod-name">' + esc(r.name) + '</span>' +
      '<span class="pod-val">' + (r.podVal || '<span class="num">' + r.done + '</span>回' + (r.rate !== null ? '<small>' + Math.round(r.rate * 100) + '%</small>' : '')) + '</span>' +
      '</a></li>').join('') + '</ol>';
  }
  const meTag = '<i class="me-tag" aria-hidden="true">自分</i><span class="sr">（自分）</span>';
  function rankRow(r) {
    const mine = r.id === selfId(); // 自分の行に色と「自分」（2.33.0）
    return '<li class="rrank' + (r.rank && r.rank <= 3 ? ' is-top' : '') + (mine ? ' is-me' : '') + '"><a href="#member/' + r.id + '">' +
      '<span class="rk">' + (r.rank === null ? '－' : r.rank + '<small>位</small>') + '</span>' +
      (iconsOn() ? '<span class="rname has-av">' + avatarOf(r.id, 'av-sm') + '<span>' : '<span class="rname">') + '<b>' + esc(r.name) + (mine ? meTag : '') + '</b><small><span class="pos-tag g-' + (r.group || 'X') + '">' + posLabel(r) + '</span>' + titleTag(r.id) + '</small></span>' + (iconsOn() ? '</span>' : '') +
      '<span class="rcount"><span class="num">' + r.done + '</span>回</span>' +
      '<span class="rrate">' + (r.rate === null ? '<span class="dash">－</span>' : '<span class="num">' + Math.round(r.rate * 100) + '</span>%') + '</span>' +
      '</a></li>';
  }

  function formationBlock(p) {
    const d = S.data;
    const ps = L.positionStats(d, S.idx, p.from, p.to, d.today, positions());
    const max = Math.max(1, ...positions().map((x) => (ps[x.code].members ? ps[x.code].done / ps[x.code].members : 0)));
    let h = '<section class="block"><div class="block-h"><h2>ポジション別</h2><span class="count">1人あたりの実施回数</span></div>' +
      '<div class="pitch" role="list">' +
      '<svg class="pitch-lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">' +
      '<rect x="1" y="1" width="98" height="98" rx="2"/><line x1="1" y1="16" x2="99" y2="16" class="dash"/><line x1="1" y1="46" x2="99" y2="46"/><line x1="1" y1="76" x2="99" y2="76" class="dash"/></svg>';
    positions().forEach((pos) => {
      const s = ps[pos.code];
      const xy = FORMATION[pos.code] || [50, 50];
      const per = s.members ? s.done / s.members : 0;
      const heat = s.members ? Math.max(0.15, per / max) : 0;
      h += '<div role="listitem" class="pnode' + (s.members ? '' : ' empty') + '" style="left:' + xy[0] + '%;top:' + xy[1] + '%;--heat:' + heat.toFixed(2) + '" aria-label="' + esc(pos.name) + ' ' + s.members + '人 実施' + s.done + '回">' +
        jersey({ num: pos.code, kind: s.members ? 'heat' : 'ghost', cls: 'pj' }) +
        '<span class="pn-num">' + pos.numbers.join('・') + '</span>' +
        '<span class="pn-val">' + (s.members ? '<b class="num">' + (Math.round(per * 10) / 10) + '</b>回<small>' + s.members + '人</small>' : '<small>0人</small>') + '</span></div>';
    });
    h += '</div>';
    const none = ps[''];
    h += '<p class="note">ジャージが濃いほど、1人あたりの実施回数が多いポジションです。' +
      (none.members ? '<br>ポジション未設定の部員が ' + none.members + '人います。' + (can('admin') ? '<a class="tap" href="#members">部員</a>の「まとめて編集」で設定できます。' : '') : '') + '</p></section>';
    return h;
  }

  // ---------- 月間の表彰（MVP・週◯回の皆勤・いちばん伸びた人） ----------
  function awardsOf(rows, preRows) {
    const top = Math.max(0, ...rows.map((r) => r.done));
    const mvp = top > 0 ? rows.filter((r) => r.done === top).sort((a, b) => a.sort - b.sort) : [];
    const perfect = rows.filter((r) => r.goal.every).sort((a, b) => (b.done - a.done) || (a.sort - b.sort));
    const prev = {};
    (preRows || []).forEach((r) => { prev[r.id] = r.done; });
    let best = 0;
    rows.forEach((r) => { if (prev[r.id] !== undefined) best = Math.max(best, r.done - prev[r.id]); });
    const up = best > 0 ? rows.filter((r) => prev[r.id] !== undefined && r.done - prev[r.id] === best).sort((a, b) => a.sort - b.sort) : [];
    return { top: top, mvp: mvp, perfect: perfect, up: up, best: best, closed: Math.max(0, ...rows.map((r) => r.goal.closed)) };
  }
  function awardsBlock(rows, preRows, p, isNow) {
    const a = awardsOf(rows, preRows), g = goalFor(p.from);
    if (!a.mvp.length && !a.perfect.length) return '';
    const names = (list) => list.map((r) => '<a href="#member/' + r.id + '">' + esc(r.name) + '</a>').join('、');
    let h = '<section class="block awards"><div class="block-h"><h2>' + ymLabel(p.from) + 'の表彰' + (isNow ? '<small>（途中）</small>' : '') + '</h2></div><ul class="award-list">';
    if (a.mvp.length) h += '<li><span class="award-k">MVP</span><span class="award-v">' + names(a.mvp) + '<small>実施 ' + a.top + '回</small></span></li>';
    if (a.perfect.length) h += '<li><span class="award-k">週' + g + '回 皆勤</span><span class="award-v">' + names(a.perfect.slice(0, 12)) + (a.perfect.length > 12 ? ' ほか' + (a.perfect.length - 12) + '人' : '') + '<small>終わった' + a.closed + '週すべて達成</small></span></li>';
    if (a.up.length) h += '<li><span class="award-k">いちばん伸びた</span><span class="award-v">' + names(a.up) + '<small>前の月より +' + a.best + '回</small></span></li>';
    h += '</ul><div class="share-row"><button class="btn small" data-act="award-copy" data-from="' + p.from + '">' + icon('copy') + 'LINE用の文章をコピー</button></div></section>';
    return h;
  }
  function monthAwards(from) {
    const d = S.data, today = d.today, p = L.monthRange(from), pv = L.prevPeriod('month', p.from);
    const cur = periodStats(d, S.idx, p.from, p.to, today, { goal: goal() });
    const pre = periodStats(d, S.idx, pv.from, pv.to, today, { goal: goal() });
    return { p: p, a: awardsOf(cur.rows, pre.rows), open: today <= p.to };
  }
  function awardText(from) {
    const x = monthAwards(from), a = x.a, g = goalFor(x.p.from);
    let t = '【筋トレ ' + ymLabel(x.p.from) + 'の表彰】' + (x.open ? '（途中）' : '') + '\n';
    if (a.mvp.length) t += '\nMVP：' + a.mvp.map((r) => r.name).join('、') + '（' + a.top + '回）';
    if (a.perfect.length) t += '\n週' + g + '回 皆勤：' + a.perfect.map((r) => r.name).join('、');
    if (a.up.length) t += '\nいちばん伸びた：' + a.up.map((r) => r.name).join('、') + '（+' + a.best + '回）';
    return t + '\n\n' + location.origin + location.pathname;
  }
  function continuityBlock(rows) {
    const g = goal();
    const list = rows.filter((r) => r.goal.weeks.length);
    if (!list.length) return '';
    list.sort((a, b) => (b.goal.hit - a.goal.hit) || (b.done - a.done) || (a.sort - b.sort));
    const closed = Math.max(...list.map((r) => r.goal.closed));
    const every = list.filter((r) => r.goal.every);
    let h = '<section class="block"><div class="block-h"><h2>週' + g + '回の達成（マスト）</h2></div>' +
      (closed ? '<p class="lead-line"><span class="num">' + every.length + '</span>人が、終わった' + closed + '週すべてで週' + g + '回を達成しています。</p>' : '<p class="lead-line small">この月はまだ終わった週がありません。</p>') + '<ul class="cont">';
    list.forEach((r) => {
      const gs = r.goal;
      h += '<li><a href="#member/' + r.id + '"><span class="cont-n">' + esc(r.name) + '</span>' +
        '<span class="cont-w" role="img" aria-label="' + gs.closed + '週のうち' + gs.hit + '週で達成">' + gs.weeks.map((w) => '<i class="' + (w.exempt ? 'ex' : w.ok ? 'on' : w.open ? 'open' : 'ng') + '" title="' + mdw(w.from) + '〜 ' + (w.exempt ? '免除' : w.count + '/' + w.need + '回') + '"></i>').join('') + '</span>' +
        '<span class="cont-v">' + gs.hit + '/' + gs.closed + '週</span></a></li>';
    });
    return h + '</ul><p class="note">月曜始まりの週ごとに、' + g + '回以上「実施した」なら ■（達成）、足りなければ赤枠、終わっていない週は点線、灰色は免除の週。月曜がその月にある週を、その月に数えます。</p></section>';
  }

  // ---------- 応援スタンプ・最近の達成・ピンチ ----------
  const STAMPS = [['clap', '👏', 'すごい'], ['fire', '🔥', '燃えてる'], ['muscle', '💪', 'ナイス筋トレ'], ['party', '🎉', 'おめでとう'], ['hundred', '💯', '完璧'],
    ['rugby', '🏉', 'ナイスラン'], ['crown', '👑', '王者'], ['star', '⭐', 'キラリ'], ['cheer', '📣', 'がんばれ']];
  const stampOf = (t, e) => (S.stampMap && S.stampMap[t + '|' + e]) || { t: t, e: e, c: {}, f: [], mine: [] };
  function stampBar(target, event, opt) {
    const x = stampOf(target, event);
    const own = PREF.self && PREF.self === target;
    const open = S.stampOpen && S.stampOpen[target + '|' + event];
    let extra = 0;
    // ふだんは押されたスタンプだけを見せる。「＋」で全部（9種類）を出す
    const btns = STAMPS.map((k) => {
      const n = x.c[k[0]] || 0, on = x.mine.indexOf(k[0]) >= 0;
      const ex = !n && !on;
      if (ex) extra++;
      return '<button class="stamp' + (on ? ' on' : '') + (n ? '' : ' zero') + (ex ? ' extra' : '') + '" data-act="stamp" data-k="' + k[0] + '" aria-pressed="' + on + '" aria-label="' + k[2] + (n ? ' ' + n : '') + '"' + (own ? ' disabled' : '') + '><span aria-hidden="true">' + k[1] + '</span>' + (n ? '<b class="num">' + n + '</b>' : '') + '</button>';
    }).join('');
    return '<div class="stamps' + (opt && opt.small ? ' small' : '') + (open ? ' open' : '') + '" data-t="' + esc(target) + '" data-e="' + esc(event) + '">' + btns +
      (extra && !own ? '<button class="stamp more' + (extra === STAMPS.length && !open ? ' first' : '') + '" data-act="stamp-more" aria-label="' + (open ? 'スタンプを閉じる' : '応援スタンプを送る') + '" aria-expanded="' + !!open + '"><span aria-hidden="true">' + (open ? '−' : '＋') + '</span>' + (extra === STAMPS.length && !open ? '<small>応援</small>' : '') + '</button>' : '') + '</div>';
  }
  function stampSum(list) {
    const c = {};
    list.forEach((x) => { Object.keys(x.c).forEach((k) => { c[k] = (c[k] || 0) + x.c[k]; }); });
    const total = Object.keys(c).reduce((a, k) => a + c[k], 0);
    return { c: c, total: total, html: STAMPS.filter((k) => c[k[0]]).map((k) => '<span class="ssum">' + k[1] + '<b class="num">' + c[k[0]] + '</b></span>').join('') };
  }
  /** その人あての応援（新しい順） */
  function cheersFor(id) {
    return (S.data.stamps || []).filter((x) => x.t === id && Object.keys(x.c).length).sort((a, b) => (a.at < b.at ? 1 : -1));
  }
  function eventLabel(e) {
    const k = e.split(':');
    if (k[0] === 'g') return mdw(k[1]) + 'の週 週' + goalFor(k[1]) + '回達成';
    if (k[0] === 'c') return '通算' + k[1] + '回';
    if (k[0] === 'f') return '初めての記録';
    if (k[0] === 'v') return mdw(k[1]) + 'の週のMVP';
    if (k[0] === 'b') { const b = L.badgeList(goal()).find((x) => x.key === k[1]); return '称号「' + (b ? b.name : k[1]) + '」'; }
    return '';
  }
  function fromNames(list) {
    const ids = [];
    list.forEach((x) => (x.f || []).forEach((id) => { if (ids.indexOf(id) < 0) ids.push(id); }));
    const names = ids.map(nameOf).filter(Boolean);
    return names.length ? names.slice(0, 3).map(esc).join('、') + (names.length > 3 ? 'ほか' : '') + ' から' : '';
  }

  /** 「わたし」：設定で自分の名前を選んだ人だけに出す */
  function selfCard() {
    const m = PREF.self && memberById(PREF.self);
    if (!m || !m.player || !m.active) return '';
    const today = S.data.today, ws = L.weekStart(today), g = goal();
    const c = L.weekCount(S.idx, m, ws), nd = L.weekNeed(S.idx, m, ws, g);
    const streak = L.streakWeeks(S.idx, m, today, S.data.range.from, g);
    const recent = cheersFor(m.id).filter((x) => x.at.slice(0, 10) >= L.addDays(today, -14));
    const sum = stampSum(recent);
    const hit = nd.need && c >= nd.need;
    // 連続は「いまいくつか」と分かる書き方に（未達のときの数は先週までの連続：C-004）
    const state = (nd.extra ? '今週' + c + '回（動画の特例）' : nd.pre ? '週の目標は' + mdw(S.idx.goalFrom) + 'の週から' : nd.need === 0 ? '今週は免除' : hit ? '今週の週' + nd.need + '回を達成' : '今週はあと' + (nd.need - c) + '回で達成') +
      (streak ? (hit ? '・' : '・いま') + streak + '週連続中' : '');
    if (hit && !store.get('cele:' + m.id + ':' + ws, 0)) S.celebrate = { key: 'cele:' + m.id + ':' + ws, text: '今週の週' + nd.need + '回を達成しました' };
    const ms = milestoneOf(m);
    if (ms && !store.get('cele:' + m.id + ':' + ms.key, 0)) S.celebrate = { key: 'cele:' + m.id + ':' + ms.key, text: '通算' + ms.n + '回になりました' };
    return '<a class="selfcard' + (ms ? ' mile' : '') + '" href="#member/' + m.id + '"><span class="self-j">' + jersey({ num: c, name: m.name.split(/\s+/)[0] }) + '</span>' +
      '<span class="self-t"><small>わたし</small>' + avatar(m, 'av-xs') + '<b>' + esc(m.name) + '</b>' + titleTag(m.id) + (ms ? '<span class="self-m">通算<b class="num">' + ms.n + '</b>回 達成！</span>' : '') +
      '<span class="self-s' + (hit ? ' ok' : '') + '">' + state + '</span>' +
      '<span class="self-p">' + vsLastWeek(c, lastWeekSoFar(m, today)) + '</span>' +
      (sum.total ? '<span class="self-c">' + fromNames(recent) + '応援が届いています ' + sum.html + '</span>' : '') + '</span>' + icon('next') + '</a>';
  }
  /** 最近7日に通算の節目（10・30・50・100回…）を迎えたか。迎えた日と回数 */
  function milestoneOf(m) {
    const lf = S.data.life && S.data.life[m.id];
    if (!lf) return null;
    const ds = L.doneDates(S.idx, m.id), before = lf[0] - ds.length, since = L.addDays(S.data.today, -7);
    let hit = null;
    ds.forEach((d, i) => { const n = before + i + 1; if (d >= since && L.TOTAL_MARKS.indexOf(n) >= 0) hit = { n: n, date: d, key: 'c:' + n }; });
    return hit;
  }
  function pinchBlock() {
    const list = pinchList(S.data, S.idx, S.data.today, goal(), S.data.range.from);
    if (!list.length) return '';
    const g = goal();
    return '<div class="pinch"><h3 class="sub3">連続記録がピンチ<small>' + list.length + '人</small></h3>' +
      '<ul class="pinch-list">' + list.map((r) => '<li class="' + (r.slack <= 0 ? 'hot' : r.slack <= 1 ? 'warm' : '') + '"><a href="#member/' + r.id + '">' +
        '<span class="pinch-n">' + esc(r.name) + '<small>' + r.streak + '週連続中</small></span>' +
        '<span class="pinch-v">あと<b class="num">' + r.left + '</b>回<small>' + (r.slack < 0 ? '今週は届かない' : '残り' + r.daysLeft + '日') + '</small></span></a></li>').join('') + '</ul></div>';
  }
  function feedBlock() {
    const ev = feedEvents(S.data, S.idx, S.data.today, goal(), S.data.life || {}, 10);
    if (!ev.length) return '';
    const FIRST = 4;
    const li = (e) => {
      const what = e.kind === 'goal' ? '週' + (e.goal || goal()) + '回を達成' + (e.streak >= 2 ? '<em>' + e.streak + '週連続</em>' : '')
        : e.kind === 'total' ? '通算<em>' + e.n + '回</em>' : '初めての記録';
      return '<li class="feed-i' + (e.mark || e.kind !== 'goal' ? ' big' : '') + '"><div class="feed-h"><a href="#member/' + e.id + '"><b>' + esc(e.name) + '</b></a><span>' + what + '</span><time>' + mdw(e.date) + '</time></div>' + stampBar(e.id, e.key, { small: true }) + '</li>';
    };
    let h = '<section class="block feed"><div class="block-h"><h2>最近の達成</h2><span class="count">10日間</span></div><ul class="feed-list">' + ev.slice(0, FIRST).map(li).join('') + '</ul>';
    if (ev.length > FIRST) h += '<details class="goal-more"><summary>ほか ' + (ev.length - FIRST) + '件を見る</summary><ul class="feed-list">' + ev.slice(FIRST).map(li).join('') + '</ul></details>';
    return h + '</section>';
  }
  // ---------- v2.9：MVP・FW対BK・落ちてきている人・分布・先週との比べ ----------
  /** 声をかけたい人：連続がピンチ（みんな）と、落ちてきている人（幹部だけ）をひとつに */
  function voiceBlock() {
    const pin = pinchBlock(), slip = slipBlock();
    if (!pin && !slip) return '';
    return '<section class="block voice"><div class="block-h"><h2>声をかけたい人</h2></div>' + pin + slip + '</section>';
  }
  /** FW対BK：1人あたりの実施回数で比べる（週の目標の達成率も添える） */
  function versusBlock(p) {
    const d = S.data;
    const side = (g) => {
      const st = periodStats(d, S.idx, p.from, p.to, d.today, { goal: goal(), group: g });
      const t = st.team, n = st.rows.length;
      const ach = S.kind === 'week' ? (t.goalNow + t.goalClosed ? (t.goalNowOk + t.goalHit) / (t.goalNow + t.goalClosed) : null) : (t.goalClosed ? t.goalHit / t.goalClosed : null);
      return { g: g, n: n, done: t.done, per: n ? t.done / n : 0, ach: ach };
    };
    const fw = side('FW'), bk = side('BK');
    if (!fw.n || !bk.n) return '';
    const sum = fw.per + bk.per, share = sum ? fw.per / sum : 0.5;
    const lead = Math.abs(fw.per - bk.per) < 0.05 ? '' : fw.per > bk.per ? 'FW' : 'BK';
    const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
    const col = (x) => '<div class="vs-side vs-' + x.g + (lead === x.g ? ' win' : '') + '"><span class="vs-g">' + x.g + '</span><span class="vs-v"><b class="num">' + f1(x.per) + '</b>回<small>1人あたり</small></span>' +
      '<span class="vs-s">' + x.n + '人・計' + x.done + '回' + (x.ach === null ? '' : '・達成' + Math.round(x.ach * 100) + '%') + '</span></div>';
    return '<section class="block versus"><div class="block-h"><h2>FW対BK</h2><span class="count">' + (lead ? lead + 'がリード' : '互角') + '</span></div>' +
      '<div class="vs">' + col(fw) + '<span class="vs-x" aria-hidden="true">VS</span>' + col(bk) + '</div>' +
      '<div class="vs-bar" role="img" aria-label="1人あたりの実施回数 FW ' + f1(fw.per) + '回・BK ' + f1(bk.per) + '回"><i style="width:' + (share * 100).toFixed(1) + '%"></i></div>' +
      '<p class="note">人数が違うので、1人あたりの実施回数で比べます。達成は週' + goal() + '回（マスト）を達成した割合です。</p></section>';
  }
  /** 落ちてきている人（幹部だけ）：終わった直近2週とも週の目標に届かなかった人 */
  /** 部で最初に「実施した」が記録された日（通算の最初の日の中でいちばん前） */
  function teamStart() {
    let st = '';
    Object.keys(S.data.life || {}).forEach((k) => { const f = S.data.life[k][1]; if (f && (!st || f < st)) st = f; });
    (S.data.records || []).forEach((r) => { if (+r[2] === 1 && (!st || r[1] < st)) st = r[1]; });
    return st;
  }
  function slipBlock() {
    if (!can('record') && !can('menu')) return '';
    const list = slipList(S.data, S.idx, S.data.today, goal(), teamStart());
    if (!list.length) return '';
    const FIRST = 6;
    const li = (r) => '<li><a href="#member/' + r.id + '"><span class="slip-n">' + esc(r.name) + '<small>先週' + r.weeks[1].count + '回・先々週' + r.weeks[0].count + '回・' +
      (r.last ? '最後の実施 ' + mdw(r.last) : 'まだ記録なし') + '</small></span>' + icon('next') + '</a></li>';
    return '<div class="slip"><h3 class="sub3">ペースが落ちている人<small>' + list.length + '人・幹部だけに表示</small></h3>' +
      '<ul class="slip-list">' + list.slice(0, FIRST).map(li).join('') + '</ul>' +
      (list.length > FIRST ? '<details class="goal-more"><summary>ほか ' + (list.length - FIRST) + '人を見る</summary><ul class="slip-list">' + list.slice(FIRST).map(li).join('') + '</ul></details>' : '') +
      '</div>';
  }
  /** 達成率の分布：週は「回数÷必要な回数」、月は「達成した週÷終わった週」で、何人がどのくらいか */
  function spreadBlock(rows) {
    const B = [['0%', (x) => x === 0], ['1〜49%', (x) => x > 0 && x < 0.5], ['50〜99%', (x) => x >= 0.5 && x < 1], ['100%', (x) => x >= 1]];
    const vals = [];
    rows.forEach((r) => {
      const gs = r.goal;
      if (!gs || !gs.weeks.length) return;
      if (S.kind === 'week') { const w = gs.weeks[0]; if (!w.exempt) vals.push(Math.min(1, w.count / w.need)); }
      else if (gs.closed) vals.push(gs.hit / gs.closed);
    });
    if (vals.length < 2) return '';
    const cnt = B.map((b) => vals.filter(b[1]).length), max = Math.max(...cnt, 1);
    return '<section class="block"><div class="block-h"><h2>達成率の分布</h2><span class="count">' + vals.length + '人</span></div>' +
      '<ul class="spread">' + B.map((b, i) => '<li class="sp-' + i + '"><span class="sp-k">' + b[0] + '</span><span class="sp-bar"><i style="width:' + (cnt[i] / max * 100).toFixed(1) + '%"></i></span><span class="sp-v"><b class="num">' + cnt[i] + '</b>人</span></li>').join('') + '</ul>' +
      '<p class="note">' + (S.kind === 'week' ? 'この週の「実施回数 ÷ 必要な回数（週' + goal() + '回。免除の日があれば減る）」' : 'この月の「週' + goal() + '回を達成した週 ÷ 終わった週」') + 'で分けています。免除の人は入りません。</p></section>';
  }
  /** 先週の同じ曜日までの回数（比べる用） */
  function lastWeekSoFar(m, today) {
    const ws = L.weekStart(today), off = (L.dow(today) + 6) % 7, pw = L.addDays(ws, -7);
    let n = 0;
    for (let i = 0; i <= off; i++) { const r = L.getRec(S.idx, m.id, L.addDays(pw, i)); if (r && r.s === 1) n++; }
    return n;
  }
  function vsLastWeek(cur, prev) {
    const d = cur - prev;
    return '前の週の同じ時点 ' + prev + '回' + '<span class="nw">' + (d > 0 ? '（<b class="up">▲' + d + '回</b>）' : d < 0 ? '（<b class="down">▼' + -d + '回</b>）' : '（±0回）') + '</span>'; // 狭い画面でも「▲2／回）」と割れない（B-006）
  }

  function pinReqBanner() {
    const list = can('admin') ? (S.data.pinRequests || []) : [];
    if (!list.length) return '';
    return '<a class="banner warn" href="#settings">' + icon('lock') + '<span>暗証番号の再発行の依頼が <b>' + list.length + '件</b>（' + list.map((x) => esc(x.name)).join('、') + '）</span>' + icon('next') + '</a>';
  }

  /** 管理者：会計アプリの名簿が読めず、最後に読めた控えで動いているとき（F-026） */
  function rosterDownBanner() {
    const d = can('admin') ? S.data.rosterDown : null;
    if (!d) return '';
    const at = String(d.at || '');
    return '<div class="banner warn draft rosterdown" role="alert">' + icon('alert') + '<span>会計アプリの名簿が読めません' +
      '<small>' + (at ? mdw(at.slice(0, 10)) + ' ' + at.slice(11, 16) + ' に読めた名簿で動いています（部員はそのまま使えます）。' : '') +
      '会計アプリの部員シートの見出し（名前・学年など）や共有を確かめてください。読めるようになると、このお知らせは自動で消えます。</small>' +
      (d.msg ? '<small class="rd-msg">' + esc(d.msg) + '</small>' : '') + '</span></div>';
  }
  /** 管理者：進級が途中で止まったまま（A-014）。続きを進めるか、やめるまで出す */
  function promoBanner() {
    const p = can('admin') ? S.data.promoPending : null;
    if (!p) return '';
    return '<div class="banner warn draft rosterdown" role="alert">' + icon('alert') + '<span>進級が途中で止まっています' +
      '<small>' + p.done + '人まで済み・残り ' + (p.total - p.done) + '人。「進級を開く」から、続きを進めるか、やめるかを選んでください。</small></span>' +
      '<button type="button" class="btn small primary" data-act="promote-open">進級を開く</button></div>';
  }
  /** 管理者：毎週のバックアップが取れなかったとき（F-014）。次に取れたら自動で消える */
  function backupErrBanner() {
    const d = can('admin') ? S.data.backupErr : null;
    if (!d) return '';
    const at = String(d.at || '');
    return '<div class="banner warn draft rosterdown" role="alert">' + icon('alert') + '<span>毎週のバックアップが取れませんでした' +
      '<small>' + (at ? mdw(at.slice(0, 10)) + ' ' + at.slice(11, 16) + ' ' : '') + esc(d.msg || '') + '。次に取れると、このお知らせは消えます。続くようなら知らせてください。</small></span></div>';
  }
  /** 管理者：今日、呼び出しが多すぎて一部を断ったとき（E-010） */
  function rateTripBanner() {
    const d = can('admin') ? S.data.rateTrip : null;
    if (!d) return '';
    return '<div class="banner warn draft rosterdown" role="status">' + icon('alert') + '<span>今日 ' + esc(String(d.at || '').slice(11, 16)) + ' ごろ、呼び出しが多すぎたため一部を断りました' +
      '<small>Google の1日の上限を使い切らないための仕組みです。だれかが機械で大量に呼んでいる（いたずら）可能性があります。何度も出るようなら知らせてください。</small></span></div>';
  }
  /** 管理者：新しい登録（だれでも自分で登録できるので、本人か確かめてもらう。E-001） */
  function newRegBanner() {
    const list = can('admin') && loginAll() ? (S.data.newRegs || []) : [];
    if (!list.length) return '';
    const staff = list.some((x) => x.perm !== 'member');
    const when = (at) => { const d = String(at).slice(0, 10); return mdw(d) + ' ' + String(at).slice(11, 16); };
    return '<div class="banner warn draft newregs' + (staff ? ' staff' : '') + '" role="status">' + icon('alert') +
      '<span>新しい登録が <b>' + list.length + '人</b>' +
      '<small class="nr-list">' + list.map((x) => (x.perm !== 'member' ? '<b class="nr-staff">' : '<span>') + esc(x.name) + '（' + (x.perm !== 'member' ? esc(PERM[x.perm] || '') + '・' : '') + when(x.at) + (x.dev ? '・' + esc(x.dev) : '') + '）' + (x.perm !== 'member' ? '</b>' : '</span>')).join('、') + '</small>' +
      '<small>本人の登録でなければ「部員の登録」から消してください。</small></span>' +
      '<button type="button" class="btn small" data-act="regs-open">部員の登録を開く</button><button type="button" class="btn small primary" data-act="regs-ack" data-upto="' + (+list[list.length - 1].n || 0) + '">確認した</button></div>';
  }

  // ===== src/app/11-rank-cal.js：ランキング・カレンダー =====
  // ---------- ランキング ----------
  function vRank() {
    const d = S.data, p = curPeriod();
    const tab = S.rankTab || 'list';
    const tabs = '<div class="fbar"><div class="seg wide3" role="group" aria-label="表示">' +
      [['list', '順位'], ['max', 'マックス'], ['stats', '分析']].map((x) => '<button data-act="rank-tab" data-v="' + x[0] + '" aria-pressed="' + (tab === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div>';
    if (tab === 'max') return tabs + vRankMax(); // 2.30.0：マックス測定のランキング（期間に関係なく、一人一人のベスト）
    let h = tabs + periodBar(); // 2.31.1：切り替えはどの表示でもいちばん上（マックスのときだけ上にずれないように：B-009）
    if (tab === 'stats') return h + rankStats(p);
    const cur = periodStats(d, S.idx, p.from, p.to, d.today, filterOpt());
    const rk = L.rank(cur.rows, S.sort);
    h += filterBar(S.group, 'f');
    if (!rk.length) return h + emptyState('people', '表示できる部員がいません', S.group !== 'ALL' || S.position ? '絞り込みを「全体」に戻してみてください。' : '');
    const ranked = rk.filter((r) => r.rank !== null), top = podiumPeople(ranked);
    h += '<section class="block">';
    if (top.length) h += podium(top);
    else if (ranked.length) h += '<p class="pod-skip">' + icon('crown') + '1位が ' + ranked.filter((r) => r.rank === 1).length + '人 並んでいます（同じ順位なので表彰台は省きます）</p>';
    // 並び順は表の見出しを押して変える（▼が今の並び順）
    const sh = (k, label, sub) => '<button class="rsort' + (S.sort === k ? ' on' : '') + '" data-act="sort" data-v="' + k + '" aria-pressed="' + (S.sort === k) + '" aria-label="' + label + 'の順に並べる">' + label + (S.sort === k ? '<i aria-hidden="true">▼</i>' : '') + (sub ? '<small>' + sub + '</small>' : '') + '</button>';
    h += '<div class="rhead"><span>順位</span><span>名前</span>' + sh('count', '実施回数') + sh('rate', '実施率') + '</div>' +
      '<ol class="rlist full">' + rk.map(rankRow).join('') + '</ol></section>';
    return h;
  }
  /** ランキングの「分析」：FW対BK・ポジション別・達成率の分布・週ごとの達成（月間）・集計のルール */
  function rankStats(p) {
    const d = S.data;
    const all = periodStats(d, S.idx, p.from, p.to, d.today, { goal: goal() });
    let h = versusBlock(p) + formationBlock(p) + spreadBlock(all.rows);
    if (S.kind === 'month') h += continuityBlock(all.rows);
    h += '<details class="rules"><summary><h3>集計のルール</h3></summary><ul>' +
      '<li><b>実施回数</b>：' + (loginAll() ? '動画を送った日（動画を送れなかった日に管理者がつけた分も入ります）' : 'マネージャーが「実施した」と記録した日数') + '。全員が同じ条件です。</li>' +
      '<li><b>実施率</b>：「メニュー参加」の人だけ。実施した対象日 ÷ 対象日。対象日に記録がなければ、翌日から「実施していない」になります（今日の分は、実施したときだけ数えます）。</li>' +
      '<li>自主トレの人は実施率を出さず「－」。実施回数で比べます。</li>' +
      '<li>回数（または実施率）が同じ人は<b>同じ順位</b>です。実施率が同じときの並びは、実施回数の多い人が先。表彰台にも同じ順位で並びます。</li>' +
      '<li>ポジションで絞ると、メインかサブがそのポジションの人が入ります。</li>' +
      '<li><b>週' + goal() + '回以上がマスト</b>：月曜〜日曜の週ごとに' + goal() + '回以上「実施した」で達成。週間ではその週の達成、月間では終わった週のうち達成した週の数を出します。</li>' +
      '<li>週は月曜〜日曜、月は1日〜月末（日本時間）。</li></ul></details>';
    return h;
  }

  // ---------- カレンダー ----------
  const CELL = {
    done: ['○', '実施した'], not: ['×', '実施していない'], today: ['・', '今日の対象（記録待ち）'],
    planned: ['・', '予定'], none: ['', '予定なし'], out: ['', '在籍期間外'], ex: ['免', '免除（けが・オフなど）'],
    pre: ['○', '集計を始める前の記録（数えない）']
  };
  const cellOf = (k) => (k === 'today' && loginAll() ? ['・', '今日の対象（動画待ち）'] : CELL[k]); // 全員ログイン版は、動画を送ると「実施した」
  function cellHtml(state) {
    const c = cellOf(state);
    return '<span class="cell s-' + state + '" title="' + c[1] + '"><span aria-hidden="true">' + c[0] + '</span><span class="sr">' + c[1] + '</span></span>';
  }
  function legend() {
    return '<ul class="legend">' + ['done', 'not', 'today', 'planned', 'ex', 'none'].concat(S.idx && S.idx.from ? ['pre'] : []).map((k) => '<li>' + cellHtml(k) + cellOf(k)[1] + '</li>').join('') + '</ul>';
  }
  function sortMembers(list) {
    const ord = {};
    positions().forEach((p, i) => { ord[p.code] = i; });
    // 2.30.2：退部した人（在籍が外れた人）は、現役の人より下にまとめる
    return list.slice().sort((a, b) => ((a.active === false) - (b.active === false)) || ((a.group === 'BK') - (b.group === 'BK')) || ((ord[a.position] ?? 99) - (ord[b.position] ?? 99)) || (a.sort - b.sort) || (a.name < b.name ? -1 : 1));
  }
  function vCal() {
    const d = S.data, p = curPeriod(), today = d.today;
    const dates = L.dateList(p.from, p.to);
    const opt = filterOpt();
    const members = sortMembers(d.members.filter((m) => L.inRosterRange(m, p.from, p.to) && (!opt.position ? (opt.group === 'ALL' || m.group === opt.group) : L.hasPosition(m, opt.position))));
    let h = periodBar() + filterBar(S.group, 'f');
    if (!members.length) return h + '<p class="empty">表示できる部員がいません。</p>';
    h += '<div class="matrix-wrap ' + S.kind + '"><table class="matrix"><thead><tr><th class="mname">名前</th>';
    dates.forEach((dt) => {
      const w = L.dow(dt), hasMenu = !!(S.idx.menusByDate[dt] || []).length;
      h += '<th class="' + (dt === today ? 'today ' : '') + (w === 0 ? 'sun ' : w === 6 ? 'sat ' : '') + (hasMenu ? 'has-menu' : '') + '"><span class="dn">' + +dt.slice(8, 10) + '</span><span class="dw">' + WD[w] + '</span></th>';
    });
    h += '<th class="msum">回</th></tr></thead><tbody>';
    members.forEach((m) => {
      let n = 0;
      h += '<tr' + (m.id === selfId() ? ' class="is-me"' : '') + '><th class="mname"><a href="#member/' + m.id + '"><span class="pos-tag g-' + (m.group || 'X') + '">' + esc(m.position || m.group || '－') + '</span>' + esc(m.name) + (m.id === selfId() ? '<span class="sr">（自分）</span>' : '') + '</a></th>';
      dates.forEach((dt) => {
        const st = L.cellState(S.idx, m, dt, today);
        if (st === 'done') n++;
        h += '<td class="' + (dt === today ? 'today' : '') + '">' + cellHtml(st) + '</td>';
      });
      h += '<td class="msum"><span class="num">' + n + '</span></td></tr>';
    });
    return h + '</tbody></table></div>' + legend() +
      '<p class="note">日付の下に線がある日は、メニューがある日です。名前を押すと、その人のカレンダーと履歴を見られます。</p>';
  }

  // ===== src/app/12-members.js：部員・部員のページ・免除・免除の申し込み =====
  // ---------- 部員 ----------
  function vMembers() {
    const d = S.data, mo = L.monthRange(d.today);
    const st = periodStats(d, S.idx, mo.from, mo.to, d.today);
    const cnt = {};
    st.rows.forEach((r) => { cnt[r.id] = r; });
    const act = d.members.filter((m) => m.active);
    const row = (m) => {
      const r = cnt[m.id];
      return '<li><a href="#member/' + m.id + '">' +
        '<span class="rec-pos g-' + (m.player && !m.extra ? (m.group || 'X') : 'X') + '">' + (m.player && !m.extra ? esc(m.position || m.group || '－') : 'MG') + '</span>' +
        '<span class="mrow-n">' + (iconsOn() ? '<b class="has-av">' + avatar(m, 'av-xs') + esc(m.name) + '</b>' : '<b>' + esc(m.name) + '</b>') + '<small>' + (m.grade ? esc(m.grade) + '・' : '') + (m.player && !m.extra ? posText(m) + '・' + MODE[m.mode] : esc(m.clubRole) + (m.extra ? '・動画の特例' : '')) +
        (m.perm !== 'member' && (m.player || m.clubRole !== permLabel(m)) ? '<span class="chip role">' + permLabel(m) + '</span>' : '') + '</small></span>' +
        (m.player ? '<span class="mrow-c">今月<span class="num">' + (r ? r.done : 0) + '</span>回</span>' : '<span class="mrow-c"></span>') + '</a></li>';
    };
    let h = '';
    const bodyBtn = can('body') ? '<button class="btn" data-act="body-bulk">' + icon('scale') + '体重をまとめて入れる</button>' : ''; // 2.33.0：いちばん下から上に移した
    if (bodyBtn && !can('admin')) h += '<div class="toolbar">' + bodyBtn + '</div>';
    if (can('admin')) {
      h += '<div class="toolbar"><button class="btn primary" data-act="bulk-open">まとめて編集</button>' +
        '<button class="btn" data-act="member-new">' + icon('plus') + '部員を追加</button>' +
        '<button class="btn" data-act="member-import">一覧を貼り付け</button>' +
        '<button class="btn" data-act="promote-open">進級（学年を上げる）</button>' + bodyBtn + '</div>' +
        '<p class="note is-top">名簿は会計アプリと共通です。学年・在籍・ポジションはどちらで変えても両方に反映されます。名前の変更と「財務」は会計アプリで行ってください。</p>';
    }
    // 自分をいちばん上に（2.32.0）
    const selfM = (() => { const id = loginAll() ? (me() && me().perm !== 'guest' ? me().id : '') : PREF.self; const x = id && memberById(id); return x && x.active ? x : null; })();
    if (selfM) h += '<section class="block self-block"><div class="block-h"><h2>自分</h2></div><ul class="mlist">' + row(selfM) + '</ul></section>';
    const groups = [['FW', 'FW（フォワード）'], ['BK', 'BK（バックス）'], ['', 'ポジション未設定']];
    groups.forEach((g) => {
      const list = sortMembers(act.filter((m) => m.player && !m.extra && (m.group || '') === g[0]));
      if (!list.length && !g[0]) return;
      h += '<section class="block"><div class="block-h"><h2>' + g[1] + '</h2><span class="count">' + list.length + '人</span></div>' +
        (list.length ? '<ul class="mlist">' + list.map(row).join('') + '</ul>' : '<p class="empty">まだいません。</p>') + '</section>';
    });
    const staff = act.filter((m) => !m.player || m.extra).sort((a, b) => a.sort - b.sort);
    if (staff.length) h += '<section class="block"><div class="block-h"><h2>マネージャーなど</h2><span class="count">' + staff.length + '人</span></div><ul class="mlist">' + staff.map(row).join('') + '</ul></section>';
    const gone = d.members.filter((m) => !m.active).sort((a, b) => a.sort - b.sort);
    if (can('admin') && gone.length) h += '<details class="block gone-box"><summary><h2>在籍していない部員</h2><span class="count">' + gone.length + '人</span></summary><ul class="mlist gone">' + gone.map(row).join('') + '</ul></details>';
    h += bodyOverview();
    h += '<p class="note">「メニュー参加」は主将・副主将のメニューに沿って取り組む人、「自主トレ」は自分でメニューを決める人です。変えたいときは管理者に伝えてください。</p>';
    return h;
  }

  function vMember(id) {
    const d = S.data, m = memberById(id), today = d.today;
    if (!m) return '<p class="empty">この部員は見つかりません。</p>';
    if (!S.memberMonth) S.memberMonth = L.monthRange(today).from;
    const mo = L.monthRange(S.memberMonth), wk = L.weekRange(today), tm = L.monthRange(today);
    const sw = L.memberStats(S.idx, m, wk.from, wk.to, today);
    const sm = L.memberStats(S.idx, m, tm.from, tm.to, today);
    const g = goal();
    const streak = m.player ? L.streakWeeks(S.idx, m, today, d.range.from, g) : 0;
    const wc = L.weekCount(S.idx, m, wk.from), wn = L.weekNeed(S.idx, m, wk.from, g);
    const pos = posOf(m.position);
    let h = '<div class="profile"><a class="ibtn back" href="#members" data-act="go-back" aria-label="戻る">' + icon('back') + '</a>' +
      '<div class="profile-j">' + jersey({ num: pos ? pos.numbers[0] : '', name: m.name.split(/\s+/)[0] }) + '</div>' +
      '<div class="profile-t"><h1>' + (iconsOn() ? avatar(m, 'av-md') : '') + esc(m.name) + '</h1>' +
      '<p class="profile-pos">' + (m.player && !m.extra ? (pos ? '<b>' + esc(pos.code) + '</b>' + esc(pos.name) : '<b>' + esc(m.group || '－') + '</b>ポジション未設定') + (m.subs && m.subs.length ? '<span>サブ ' + m.subs.map(esc).join('・') + '</span>' : '') : '<b>' + esc(m.clubRole) + '</b>') + '</p>' +
      '<div class="chips">' + (m.grade ? '<span class="chip">' + esc(m.grade) + '</span>' : '') + (m.player && !m.extra ? '<span class="chip mode-' + m.mode + '">' + MODE[m.mode] + '</span>' : '') + (m.extra ? '<span class="chip extra">動画の特例</span>' : '') + titleTag(m.id) +
      (m.perm !== 'member' && (m.player || m.clubRole !== permLabel(m)) ? '<span class="chip role">' + permLabel(m) + '</span>' : '') + ((m.clubRole === '主将' || m.clubRole === '副主将') && m.clubRole !== permLabel(m) ? '<span class="chip">' + esc(m.clubRole) + '</span>' : '') + (!m.active ? '<span class="chip">在籍なし</span>' : '') + '</div></div>' +
      (can('admin') ? '<button class="btn small" data-act="member-edit" data-id="' + m.id + '">編集</button>' : '') + '</div>';
    if (iconsOn() && me() && me().perm !== 'guest') {
      // 免除は、いちばん下の「免除」にもあるが、休む人がすぐ見つけられるように上にも出す（2.33.0）
      if (me().id === m.id) h += '<div class="toolbar icon-bar"><button class="btn small" data-act="icon-edit">' + avatar(m, 'av-xs') + (m.ic ? 'アイコンを変える' : 'アイコンを決める') + '</button>' +
        (loginAll() && m.player && !m.extra ? (can('record') ? '<button class="btn small ex-top" data-act="exempt-new" data-id="' + m.id + '">' + icon('plus') + '免除を追加</button>' : '<button class="btn small ex-top" data-act="exreq-new">' + icon('plus') + '免除を申し込む</button>') : '') + '</div>';
      else if (m.ic && (can('admin') || me().perm === 'manager')) h += '<div class="toolbar icon-bar"><button class="btn small" data-act="icon-reset" data-id="' + m.id + '">アイコンを元に戻す</button></div>';
    }
    if (!m.player) return h + '<p class="empty">選手ではないため、筋トレの記録はありません。</p>';
    const ms = milestoneOf(m);
    if (ms) h += '<section class="mile-card"><div class="mile-n"><span class="num">' + ms.n + '</span><small>回</small></div><div class="mile-t"><b>通算' + ms.n + '回 達成</b><small>' + mdw(ms.date) + '・これまでの「実施した」が' + ms.n + '回になりました</small>' +
      stampBar(m.id, ms.key, { small: true }) + '</div></section>';
    h += '<div class="tiles">' +
      (wn.need === 0
        ? '<div class="tile"><div class="tile-k">今週</div><div class="tile-v"><span class="num">' + sw.done + '</span>回</div><div class="tile-s">' + (wn.extra ? '週の目標はありません（動画の特例）' : wn.pre ? '週の目標は' + mdw(S.idx.goalFrom) + 'の週から' : '今週は免除') + '</div></div>'
        : '<div class="tile' + (wc >= wn.need ? ' t-ok' : '') + '"><div class="tile-k">今週</div><div class="tile-v"><span class="num">' + sw.done + '</span>回<small>/' + wn.need + '</small></div>' +
          '<div class="tile-s">' + (wc >= wn.need ? '週' + wn.need + '回 達成' : 'あと' + (wn.need - wc) + '回') + (wn.ex ? '（免除' + wn.ex + '日）' : '') + '</div>' +
          '<div class="tile-s cmp">' + vsLastWeek(wc, lastWeekSoFar(m, today)) + '</div></div>') +
      '<div class="tile"><div class="tile-k">今月</div><div class="tile-v"><span class="num">' + sm.done + '</span>回</div></div>' +
      '<div class="tile"><div class="tile-k">今月の実施率</div><div class="tile-v">' + (sm.rate === null ? '<span class="dash">－</span>' : '<span class="num">' + Math.round(sm.rate * 100) + '</span>%') + '</div>' +
      '<div class="tile-s">' + (sm.rate === null ? (m.mode === 'self' ? '自主トレは回数で見ます' : 'まだ対象日がありません') : sm.doneT + '/' + sm.targetDays + '日') + '</div></div>' +
      (m.extra ? '<div class="tile"><div class="tile-k">通算</div><div class="tile-v"><span class="num">' + ((S.data.life && S.data.life[m.id] && S.data.life[m.id][0]) || 0) + '</span>回</div></div></div>'
        : '<div class="tile"><div class="tile-k">週' + g + '回の連続達成</div><div class="tile-v"><span class="num">' + streak + '</span>週</div></div></div>');
    // 3つに分けて見せる：記録（カレンダー・履歴・免除）／実績（自己ベスト・称号・応援）／体（体重）
    // やった種目（任意のトレーニング内容）は、本人と幹部にだけタブを出す
    const tabs = [['rec', '記録']].concat(loginAll() && wkCanSee(m.id) ? [['wk', 'やった種目']] : [], [['best', '実績'], ['body', 'MAX・体重']]);
    const tab = tabs.some((x) => x[0] === S.memberTab) ? S.memberTab : 'rec';
    h += '<div class="fbar"><div class="seg wide3' + (tabs.length > 3 ? ' wide4' : '') + '" role="group" aria-label="表示">' + tabs.map((x) =>
      '<button data-act="member-tab" data-v="' + x[0] + '" aria-pressed="' + (tab === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div>';
    if (tab === 'wk') return h + wkBlock(m);
    if (tab === 'best') {
      const pers = personalOf(m);
      return h + bestsBlock(m, pers) + badgesBlock(m, pers) + cheerBlock(m);
    }
    if (tab === 'body') return h + ((maxBlock(m) + bodyBlock(m)) || emptyState('list', 'マックスと体重の記録はまだありません', '測定した値を入れると、ここに出ます。'));
    const atNow = mo.from === tm.from;
    // カレンダーを先に、その月の動画は下に（動画の一覧があとから読み込まれても、カレンダーが動かないように）
    h += '<section class="block"><div class="mcal-nav"><button class="ibtn" data-act="mmonth" data-v="-1" aria-label="前の月">' + icon('back') + '</button>' +
      '<b>' + ymLabel(mo.from) + '</b><button class="ibtn" data-act="mmonth" data-v="1" aria-label="次の月"' + (atNow ? ' disabled' : '') + '>' + icon('next') + '</button></div>' +
      '<div class="mcal"><div class="mcal-w">' + ['月', '火', '水', '木', '金', '土', '日'].map((w) => '<span>' + w + '</span>').join('') + '</div><div class="mcal-g">';
    const lead = (L.dow(mo.from) + 6) % 7;
    for (let i = 0; i < lead; i++) h += '<span class="mday blank"></span>';
    const hist = [], cmap = clipDayMap(m.id, mo);
    // 2.30.0：自分のページ（選手）は、日を押すとその日のこと（動画・やったメニューを入れる）。やったメニューを入れた日には印
    const myCal = loginAll() && !!me() && me().id === m.id && !!mePlayer();
    if (myCal && S.wk[m.id] === undefined && !S.wkErr[m.id]) loadWk(m.id).then(() => { if (S.route.name === 'member') renderBg(); });
    L.dateList(mo.from, mo.to).forEach((dt) => {
      const st = L.cellState(S.idx, m, dt, today);
      const menus = (S.idx.menusByDate[dt] || []).filter((w) => w.targets.indexOf(m.id) >= 0);
      const cl = cmap[dt], hasWk = myCal && !!wkOf(m.id, dt), cls = 'mday s-' + st + (dt === today ? ' today' : '') + (cl ? ' has-clip' : '') + (hasWk ? ' has-wk' : '') + (myCal && dt <= today ? ' my-day' : '');
      const inner = '<span class="mday-n">' + +dt.slice(8, 10) + '</span><span class="mday-m" aria-hidden="true">' + CELL[st][0] + '</span><span class="sr">' + cellOf(st)[1] + (hasWk ? '・やったメニューあり' : '') + '</span>' + (hasWk ? '<i class="mday-wk" aria-hidden="true"></i>' : '');
      // その日の動画があれば、押すと開く（動画は3か月で消えるので、それより前の日は出ない）
      h += myCal && dt <= today ? '<button type="button" class="' + cls + '" data-act="my-day" data-d="' + dt + '" aria-label="' + mdw(dt) + '：' + cellOf(st)[1] + (hasWk ? '・やったメニューあり' : '') + '。動画とやったメニュー">' + inner + (cl ? '<i class="mday-cam" aria-hidden="true"></i>' : '') + '</button>'
        : cl ? '<button type="button" class="' + cls + '" data-act="clip-open" data-id="' + cl.id + '" aria-label="' + mdw(dt) + '：' + cellOf(st)[1] + '。動画を見る">' + inner + '<i class="mday-cam" aria-hidden="true"></i></button>'
        : '<span class="' + cls + '">' + inner + '</span>';
      const r = L.getRec(S.idx, m.id, dt) || (st === 'pre' ? S.idx.pre[m.id + '|' + dt] : null);
      if (r || st === 'not' || st === 'today' || cl) hist.push({ dt: dt, st: st, r: r, menus: menus, clip: cl });
    });
    h += '</div></div>' + legend() + (myCal ? '<p class="note mcal-tip">日付を押すと、その日の動画を見たり、<b>やったメニュー</b>を入れたりできます（' + WK_PAST + '日前まで）。<span class="wk-dot-l"><i class="mday-wk" aria-hidden="true"></i>＝やったメニューを入れた日</span></p>' : '') + '</section>';
    // 履歴はカレンダーと同じ中身なので、押したら開く（だれが記録したか・その日のメニュー名を見たいとき用）
    if (!hist.length) return h + memberClips(m.id, mo) + exemptBlock(m);
    h += '<section class="block"><details class="goal-more hist-box"><summary>' + ymLabel(mo.from) + 'の履歴を見る（' + hist.length + '件）</summary>';
    h += '<ul class="hist">' + hist.reverse().map((x) =>
      '<li>' + cellHtml(x.st) + '<span class="hist-d">' + mdw(x.dt) + '</span>' +
      '<span class="hist-t">' + cellOf(x.st)[1] + (x.menus.length ? '<small>' + x.menus.map((w) => esc(w.title)).join('、') + '</small>' : '') + '</span>' +
      (x.clip ? '<button class="textbtn hist-v" data-act="clip-open" data-id="' + x.clip.id + '">' + icon('cam') + '動画</button>' : x.r && x.r.by ? '<span class="hist-b">記録：' + esc(nameOf(x.r.by)) + '</span>' : '') + '</li>').join('') + '</ul></details>';
    return h + '</section>' + memberClips(m.id, mo) + exemptBlock(m);
  }

  // ---------- 部員ページ：自己ベスト・称号・体組成・応援 ----------
  async function loadHistory(id) {
    if (S.hist[id] && (S.hist[id].loading || Date.now() - S.hist[id].at < 120000)) return;
    S.hist[id] = Object.assign(S.hist[id] || {}, { loading: true });
    try {
      const r = await api('memberHistory', { memberId: id });
      S.hist[id] = { at: Date.now(), records: r.records, exempts: r.exempts, xb: r.xb || null };
    } catch (e) { if (e && e.code === 'relogin') { delete S.hist[id]; return; } S.hist[id] = { at: Date.now(), err: e.message }; } // relogin：待っている間にログインが変わった（2.32.0-t20）
    if (S.route.name === 'member' && S.route.arg === id) renderBg();
  }
  function personalOf(m) {
    const h = S.hist[m.id];
    if (!h || !h.records) return null;
    const ix = L.buildIndex({ records: h.records, exempts: h.exempts, goalHist: S.data.goalHist });
    return L.personal(ix, m, S.data.today, goal(), L.badgeExtra(S.data.maxes, S.data.body, h.xb, m.id)); // 2.32.0：マックス・やったメニュー・応援などの称号も
  }
  function bestsBlock(m, p) {
    if (!p) return '<section class="block"><div class="block-h"><h2>自己ベスト</h2></div><p class="empty small">' + (S.hist[m.id] && S.hist[m.id].err ? esc(S.hist[m.id].err) : '読み込み中…') + '</p></section>';
    if (!p.total) return '';
    const ym = (k) => +k.slice(0, 4) + '年' + +k.slice(5, 7) + '月';
    return '<section class="block"><div class="block-h"><h2>自己ベスト</h2><span class="count">' + (p.first ? p.first.slice(0, 4) + '/' + md(p.first) + 'から' : '') + '</span></div>' +
      '<div class="bests">' +
      '<div class="best"><span class="best-k">通算</span><span class="best-v"><b class="num">' + p.total + '</b>回</span></div>' +
      '<div class="best"><span class="best-k">いちばん長い連続</span><span class="best-v"><b class="num">' + p.streakMax + '</b>週</span><small>週' + goal() + '回を続けた週数' + (p.streakNow ? '・いま' + p.streakNow + '週' : '') + '</small></div>' +
      '<div class="best"><span class="best-k">いちばん多い月</span><span class="best-v"><b class="num">' + p.bestMonth.count + '</b>回</span><small>' + ym(p.bestMonth.month) + '</small></div>' +
      '<div class="best"><span class="best-k">いちばん多い週</span><span class="best-v"><b class="num">' + p.bestWeek.count + '</b>回</span><small>' + mdw(p.bestWeek.from) + 'の週</small></div>' +
      '</div></section>';
  }
  /** 称号の名前と説明。取った称号は、取った週の目標回数で出す（D-007） */
  function badgeOf(p, key) {
    const g = p && p.earned[key] && p.earnedGoal && p.earnedGoal[key];
    return L.badgeList(g || goal()).find((x) => x.key === key);
  }
  // 2.32.0：称号の種類（すべての称号を種類ごとに並べる）
  const BADGE_CATS = [['count', '回数・連続'], ['time', '時間帯・曜日'], ['max', 'マックス'], ['wk', 'やったメニュー'], ['cheer', '応援'], ['hidden', '隠し称号']];
  function badgesBlock(m, p) {
    if (!p) return '';
    const list = L.badgeList(goal()).map((b) => Object.assign({}, b, badgeOf(p, b.key), { cat: b.cat, hidden: b.hidden }));
    const got = list.filter((b) => p.earned[b.key]);
    // 次の称号：まだ取っていない（隠し称号は除く）うち、いちばん近いもの3つ。「あと何回」のバーつき
    const next = list.filter((b) => !p.earned[b.key] && !b.hidden && p.prog && p.prog[b.key] && p.prog[b.key][1] > 0)
      .map((b) => ({ b: b, r: Math.min(1, p.prog[b.key][0] / p.prog[b.key][1]) }))
      .sort((a, b) => b.r - a.r || p.prog[a.b.key][1] - p.prog[b.b.key][1]).slice(0, 3);
    let h = '<section class="block"><div class="block-h"><h2>称号</h2><span class="count">' + got.length + '/' + list.length + '</span></div>';
    const tile = (b, on) => '<li class="badge' + (on ? ' on' : '') + (b.hidden && !on ? ' secret' : '') + '"><button data-act="badge-open" data-id="' + m.id + '" data-k="' + b.key + '">' + medal(b.key, !on, b.hidden && !on) + '<b>' + (b.hidden && !on ? '？？？' : esc(b.name)) + '</b>' +
      '<small>' + (on ? p.earned[b.key].slice(0, 4) + '/' + md(p.earned[b.key]) : 'まだ') + '</small></button></li>';
    if (got.length) h += '<ul class="badges">' + got.sort((a, b) => (p.earned[a.key] < p.earned[b.key] ? 1 : -1)).map((b) => tile(b, true)).join('') + '</ul>';
    if (next.length) {
      h += '<div class="badge-next"><h3>次の称号</h3><ul>' + next.map((x) => {
        const pr = p.prog[x.b.key], left = Math.max(0, pr[1] - pr[0]);
        return '<li><button data-act="badge-open" data-id="' + m.id + '" data-k="' + x.b.key + '">' + medal(x.b.key, true) + '<span class="bn-t"><b>' + esc(x.b.name) + '</b>' +
          '<span class="bn-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + pr[1] + '" aria-valuenow="' + Math.min(pr[0], pr[1]) + '"><i style="width:' + Math.round(x.r * 100) + '%"></i></span>' +
          '<small>' + progLabel(x.b.key, pr, left) + '</small></span></button></li>';
      }).join('') + '</ul></div>';
    }
    h += '<details class="badge-all"><summary>すべての称号（' + list.length + '）</summary>' + BADGE_CATS.map((c) => {
      const xs = list.filter((b) => b.cat === c[0]);
      return xs.length ? '<h3>' + c[1] + '<span>' + xs.filter((b) => p.earned[b.key]).length + '/' + xs.length + '</span></h3><ul class="badges">' + xs.map((b) => tile(b, !!p.earned[b.key])).join('') + '</ul>' : '';
    }).join('') + '</details>';
    h += '<p class="note">' + (got.length ? 'メダルを押すと、取った日と応援スタンプが見られます。' : '「実施した」がつくと、最初の称号がもらえます。') + '</p>';
    return h + '</section>';
  }
  /** 「あと何回」の書き方（種類ごとに単位を変える） */
  function progLabel(key, pr, left) {
    if (/^bp/.test(key)) return '今 体重の' + (pr[0] / 100).toFixed(2) + '倍・あと' + ((pr[1] - pr[0]) / 100).toFixed(2) + '倍';
    if (/^b3/.test(key)) return '今 ' + pr[0] + 'kg・あと' + left + 'kg';
    if (/^s\d/.test(key)) return '今 ' + pr[0] + '週連続・あと' + left + '週';
    if (/^m\d/.test(key)) return '今月 ' + pr[0] + '回・あと' + left + '回';
    if (key === 'w5') return '今週 ' + pr[0] + '回・あと' + left + '回';
    if (/^wk/.test(key)) return pr[0] + '日分・あと' + left + '日';
    if (key === 'am10') return pr[0] + '本・あと' + left + '本';
    return pr[0] + '回・あと' + left + '回';
  }
  /** 名前の横に出す、いちばん新しい称号（2.32.0。サーバーが1時間ごとに数え直す：2.33.0-t2） */
  function titleTag(id) {
    const k = S.data && S.data.titles && S.data.titles[id];
    const b = k && L.badgeList(goal()).find((x) => x.key === k);
    return b ? '<span class="ttag" title="いちばん新しい称号">' + medal(k, false) + esc(b.name) + '</span>' : '';
  }
  function openBadge(memberId, key) {
    const m = memberById(memberId), p = m && personalOf(m);
    const b = badgeOf(p, key);
    if (!m || !b) return;
    const on = !!(p && p.earned[key]), sec = !on && L.badgeList(goal()).some((x) => x.key === key && x.hidden);
    openSheet('称号：' + (sec ? '？？？' : b.name), '<div class="badge-detail">' + medal(key, !on, sec) + '<p class="bd-d">' + (sec ? '隠し称号です。取ると中身がわかります。' : esc(b.desc)) + '</p>' +
      (on ? '<p class="bd-w">' + esc(m.name) + ' さんが ' + p.earned[key].slice(0, 4) + '/' + mdw(p.earned[key]) + ' に取りました</p>' + stampBar(m.id, 'b:' + key) : '<p class="bd-w">まだ取っていません</p>') + '</div>');
  }
  /** 称号のメダル。中の文字（数字か短いことば）と、むずかしさで色（銅・銀・金・プラチナ）。secret：隠し称号のまだの分（？） */
  const MEDAL_FACE = { first: '1st', goal1: '✓', pm: '皆', back: '再', w5: '5', we10: '土日', am10: '朝', pr: 'PR', ton10: '10t', d7: '7日', night: '夜', ny: '元', xmas: '聖' };
  const MEDAL_CAP = { s: '週連続', t: '通算', m: '月', bp: 'ベンチ', b: 'BIG3', wk: '記録', cs: '送った', cg: 'もらった' };
  function medalTier(key) {
    const k = key.replace(/^([a-z]+)(\d*)$/, '$1'), n = +key.replace(/^\D+/, '') || 0;
    if ((k === 's' && n >= 52) || (k === 't' && n >= 500) || key === 'bp150' || key === 'b3500') return 'plat';
    if ((k === 's' && n >= 12) || (k === 't' && n >= 200) || (k === 'm' && n >= 20) || k === 'pm' || key === 'bp125' || key === 'b3400' || (k === 'wk' && n >= 50) || key === 'ton10' || ((k === 'cs' || k === 'cg') && n >= 100) || k === 'd7') return 'gold';
    if ((k === 's' && n >= 8) || (k === 't' && n >= 50) || (k === 'm' && n >= 15) || k === 'w5' || k === 'back' || key === 'bp100' || key === 'b3300' || (k === 'wk' && n >= 10) || ((k === 'cs' || k === 'cg') && n >= 50) || k === 'am10' || k === 'we10' || k === 'night' || k === 'ny' || k === 'xmas') return 'silver';
    return 'bronze';
  }
  function medal(key, locked, secret) {
    const k = key.replace(/^([a-z]+)(\d*)$/, '$1'), n = +key.replace(/^\D+/, '') || 0;
    let face = MEDAL_FACE[key] || String(n), cap = MEDAL_FACE[key] ? '' : (MEDAL_CAP[k] || '');
    if (k === 'bp') { face = '×' + (n / 100); cap = 'ベンチ'; }
    if (k === 'b') { face = String(n).slice(1); cap = 'BIG3'; } // b3300 → 300
    if (secret) { face = '？'; cap = ''; }
    const tier = secret ? 'bronze' : medalTier(key);
    return '<span class="medal m-' + tier + (locked ? ' locked' : '') + '" aria-hidden="true"><svg viewBox="0 0 40 40"><circle class="md-r" cx="20" cy="20" r="18"/><circle class="md-f" cx="20" cy="20" r="14"/>' +
      '<text class="md-t' + (face.length > 2 ? ' long' : '') + '" x="20" y="' + (cap ? 21 : 25) + '" text-anchor="middle">' + esc(face) + '</text>' + (cap ? '<text class="md-c" x="20" y="30" text-anchor="middle">' + cap + '</text>' : '') + '</svg></span>';
  }
  function cheerBlock(m) {
    const list = cheersFor(m.id);
    if (!list.length) return '';
    const sum = stampSum(list);
    return '<section class="block"><div class="block-h"><h2>届いた応援</h2><span class="count">最近' + 60 + '日</span></div>' +
      '<p class="cheer-sum">' + sum.html + '</p><ul class="cheers">' + list.slice(0, 8).map((x) =>
        '<li><span class="cheer-e">' + esc(eventLabel(x.e)) + '<small>' + fromNames([x]) + '</small></span><span class="cheer-c">' + stampSum([x]).html + '</span></li>').join('') + '</ul></section>';
  }
  // v2.11 から体重だけ（体脂肪率・筋肉量は入れない・見せない。前に入れた値はスプレッドシートに残る）
  const BODY_K = [['weight', '体重', 'kg', 3]];
  function bodyOf(id) { return (S.data.body || []).filter((b) => b[1] === id && b[3] !== null).sort((a, b) => (a[2] < b[2] ? -1 : 1)); }
  function bodyChart(list, col, unit, goalW) {
    const pts = list.filter((b) => b[col] !== null);
    if (pts.length < 2) return '';
    const W = 320, H = 110, P = 26;
    const v = pts.map((b) => b[col]).concat(goalW ? [goalW] : []), lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
    const t0 = L.parse(pts[0][2]).getTime(), t1 = L.parse(pts[pts.length - 1][2]).getTime(), ts = t1 - t0 || 1;
    const xy = pts.map((b) => [P + (L.parse(b[2]).getTime() - t0) / ts * (W - P * 2), 12 + (1 - (b[col] - lo) / span) * (H - 34)]);
    return '<svg class="bchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(unit) + 'の変化">' +
      '<polyline points="' + xy.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '"/>' +
      xy.map((p, i) => '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3"><title>' + md(pts[i][2]) + ' ' + pts[i][col] + unit + '</title></circle>').join('') +
      '<text x="' + P + '" y="' + (H - 4) + '">' + md(pts[0][2]) + '</text><text x="' + (W - P) + '" y="' + (H - 4) + '" text-anchor="end">' + md(pts[pts.length - 1][2]) + '</text>' +
      (goalW ? (function () { const y = (12 + (1 - (goalW - lo) / span) * (H - 34)).toFixed(1); return '<line class="goal" x1="' + P + '" x2="' + (W - 6) + '" y1="' + y + '" y2="' + y + '"/><text class="goal-t" x="' + (W - 6) + '" y="' + (y - 4) + '" text-anchor="end">目標 ' + goalW + unit + '</text>'; })() : '') +
      '<text x="2" y="14" class="ax">' + hi + '</text><text x="2" y="' + (H - 22) + '" class="ax">' + lo + '</text></svg>';
  }
  /** 体重（線）と、月ごとの実施回数（棒）を同じ時間でならべる。部員ページの全期間の記録を使う */
  function bodyVsCount(m, list) {
    const h = S.hist[m.id];
    const pts = list.filter((b) => b[3] !== null);
    if (!h || !h.records || pts.length < 2) return '';
    let from = pts[0][2].slice(0, 7), to = S.data.today.slice(0, 7);
    const months = [];
    for (let k = from; k <= to; k = L.addMonths(k + '-01', 1).slice(0, 7)) months.push(k);
    while (months.length > 12) months.shift();
    if (months.length < 2) return '';
    const cnt = {}, wsum = {}, wn = {};
    h.records.forEach((r) => { if (+r[2] === 1) cnt[r[1].slice(0, 7)] = (cnt[r[1].slice(0, 7)] || 0) + 1; });
    pts.forEach((b) => { const k = b[2].slice(0, 7); wsum[k] = (wsum[k] || 0) + b[3]; wn[k] = (wn[k] || 0) + 1; });
    const W = 320, H = 130, P = 26, bw = (W - P * 2) / months.length, barW = Math.min(bw * 0.64, 22);
    const cmax = Math.max(4, ...months.map((k) => cnt[k] || 0));
    const wv = months.filter((k) => wn[k]).map((k) => wsum[k] / wn[k]);
    const lo = Math.min(...wv), hi = Math.max(...wv), span = hi - lo || 1;
    const x = (i) => P + bw * i + bw / 2;
    const wy = (v) => 14 + (1 - (v - lo) / span) * (H - 44);
    const line = months.map((k, i) => (wn[k] ? x(i).toFixed(1) + ',' + wy(wsum[k] / wn[k]).toFixed(1) : null)).filter(Boolean);
    return '<h3 class="sub3">体重と月の実施回数</h3><svg class="bchart vs" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="月ごとの実施回数（棒）と体重（線）">' +
      months.map((k, i) => { const c = cnt[k] || 0, bh = c / cmax * (H - 44); return '<rect x="' + (x(i) - barW / 2).toFixed(1) + '" y="' + (H - 22 - bh).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="2"><title>' + +k.slice(5) + '月 ' + c + '回</title></rect>' +
        (i % Math.ceil(months.length / 6) === 0 || i === months.length - 1 ? '<text x="' + x(i).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + +k.slice(5) + '月</text>' : ''); }).join('') +
      (line.length > 1 ? '<polyline points="' + line.join(' ') + '"/>' : '') +
      line.map((pt) => '<circle cx="' + pt.split(',')[0] + '" cy="' + pt.split(',')[1] + '" r="3"/>').join('') +
      '<text x="2" y="16" class="ax">' + (Math.round(hi * 10) / 10) + 'kg</text><text x="2" y="' + (H - 26) + '" class="ax">' + (Math.round(lo * 10) / 10) + '</text>' +
      '<text x="' + (W - 2) + '" y="16" class="ax" text-anchor="end">' + cmax + '回</text></svg>' +
      '<p class="note">棒＝その月の実施回数、線＝その月に測った体重の平均。</p>';
  }
  /** 種目ごとの重さの目安（2.29.0）：ベンチプレス・スクワット・デッドリフトは ExRx の基準（18〜39歳の男性）で、最新の体重の 基本・目標・上級。
   *  ほかの種目は部で決めた体重×倍率（2.5kg きざみ）。自己ベストのカード（16-workout.js）・サーバーの「目安に届いた人」と同じ */
  function liftBlock(w) {
    if (!w) return '';
    const own = wkOwnLifts(), kg = (r) => Math.round(w * r / 2.5) * 2.5;
    return '<h3 class="sub3">重さの目安<small>体重 ' + w + 'kg のとき・1回を上げる重さ</small></h3>' +
      '<div class="lvwrap"><table class="lvtab"><thead><tr><th></th>' + L.EXRX_LV.map((x, i) => '<th' + (i === 1 ? ' class="mid"' : '') + '>' + x + '</th>').join('') + '</tr></thead><tbody>' +
      L.EXRX_LIFTS.map((n) => '<tr><th>' + n + '</th>' + L.exrxLevels(n, w).map((v, i) => '<td' + (i === 1 ? ' class="mid"' : '') + '><b class="num">' + v + '</b>kg</td>').join('') + '</tr>').join('') + '</tbody></table></div>' +
      (own.length ? '<ul class="lifts">' + own.map((x) =>
        '<li><span class="lf-n">' + esc(x.name) + '</span><span class="lf-v"><b class="num">' + kg(x.ratio) + '</b>kg</span><small>体重×' + x.ratio + '</small></li>').join('') + '</ul>' : '') +
      '<p class="note">ベンチプレス・スクワット・デッドリフトは、ExRx（18〜39歳の男性）の基準です。基本・目標・上級は、ExRx の初心者・中級・上級にあたります。' + (own.length ? 'ほかの種目は、部で決めた体重×倍率です。' : '') + '無理はせず、フォームを優先してください。</p>';
  }
  function bodyBlock(m) {
    const list = bodyOf(m.id), staff = can('body');
    if (!list.length && !staff) return '';
    let h = '<section class="block"><div class="block-h"><h2>体重</h2>' + (staff ? '<span class="bh-a"><button class="btn small" data-act="body-goal" data-id="' + m.id + '">' + icon('flag') + '目標</button><button class="btn small" data-act="body-new" data-id="' + m.id + '">' + icon('plus') + '入れる</button></span>' : '') + '</div>';
    if (!list.length) return h + (m.goalW ? '<p class="bgoal">' + icon('flag') + '<span>目標 <b class="num">' + m.goalW + '</b>kg' + (m.goalD ? '（' + md(m.goalD) + 'まで）' : '') + '</span></p>' : '') + '<p class="empty small">まだ記録がありません。測ったら入れてください（数値は部員みんなが見られます）。</p></section>';
    const last = list[list.length - 1];
    h += '<div class="bnow">' + BODY_K.map((k) => {
      const prev = list.slice(0, -1).reverse().find((b) => b[k[3]] !== null);
      const v = last[k[3]];
      if (v === null) return '';
      const d = prev ? Math.round((v - prev[k[3]]) * 10) / 10 : null;
      return '<div class="bv"><span class="best-k">' + k[1] + '</span><span class="best-v"><b class="num">' + v + '</b>' + k[2] + '</span>' +
        (d !== null ? '<small class="' + (d > 0 ? 'up' : d < 0 ? 'down' : '') + '">' + (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d) + k[2] + '</small><small>' + md(prev[2]) + 'から</small>' : '') + '</div>';
    }).join('') + '</div><p class="note is-top">' + mdw(last[2]) + ' に測定</p>';
    const latestW = (list.slice().reverse().find((b) => b[3] !== null) || [])[3] || null;
    if (m.goalW) {
      const diff = latestW !== null ? Math.round((m.goalW - latestW) * 10) / 10 : null;
      h += '<p class="bgoal">' + icon('flag') + '<span>目標 <b class="num">' + m.goalW + '</b>kg' + (m.goalD ? '（' + md(m.goalD) + 'まで）' : '') +
        (diff === null ? '' : diff === 0 ? '・<b>達成</b>' : '・あと <b class="num">' + (diff > 0 ? '+' : '−') + Math.abs(diff) + '</b>kg') + '</span></p>';
    }
    h += bodyChart(list, 3, 'kg', m.goalW || null);
    h += bodyVsCount(m, list);
    h += liftBlock(latestW);
    h += '<details class="goal-more"><summary>これまでの記録（' + list.length + '回）</summary><ul class="blist">' + list.slice().reverse().map((b) =>
      '<li><span class="ex-d">' + b[2].replace(/-/g, '/') + '</span><span>' + BODY_K.map((k) => (b[k[3]] === null ? '' : k[1] + ' ' + b[k[3]] + k[2])).filter(Boolean).join('・') + (b[6] ? '<small>' + esc(b[6]) + '</small>' : '') + '</span>' +
      (staff && (can('admin') || b[7] === me().id) ? '<button class="textbtn" data-act="body-del" data-id="' + esc(b[0]) + '">消す</button>' : '') + '</li>').join('') + '</ul></details>';
    return h + '</section>';
  }
  function bodyInputs(prefix, v) {
    return BODY_K.map((k) => '<label>' + k[1] + '<span class="opt">' + k[2] + '</span><input type="text" inputmode="decimal" name="' + prefix + k[0] + '" value="' + (v && v[k[3]] !== null && v[k[3]] !== undefined ? v[k[3]] : '') + '" autocomplete="off"></label>').join('');
  }
  function openBody(memberId) {
    const m = memberById(memberId);
    openSheet('体重（' + m.name + '）',
      '<form data-form="body1" class="form"><input type="hidden" name="memberId" value="' + esc(memberId) + '">' +
      '<label>測定日<input type="date" name="date" value="' + S.data.today + '" max="' + S.data.today + '" required></label>' +
      bodyInputs('', null) +
      '<label>メモ<span class="opt">任意・幹部だけに見える</span><input type="text" name="note" maxlength="100" placeholder="例：朝・練習前"></label>' +
      '<p class="hint">数値は部員みんなが見られます。同じ日にもう一度入れると、入れた項目だけ書きかえます（空の項目は前のまま）。</p><p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>');
  }
  function openBodyGoal(memberId) {
    const m = memberById(memberId);
    openSheet('目標体重（' + m.name + '）',
      '<form data-form="bodygoal" class="form"><input type="hidden" name="memberId" value="' + esc(memberId) + '">' +
      '<div class="two"><label>目標体重<span class="opt">kg</span><input type="text" inputmode="decimal" name="weight" value="' + (m.goalW || '') + '" autocomplete="off" placeholder="例：85"></label>' +
      '<label>期日<span class="opt">任意</span><input type="date" name="date" value="' + esc(m.goalD || '') + '"></label></div>' +
      '<p class="hint">増量・減量の目標です。体重のグラフに目標の線が引かれ、「あと何kg」が出ます。空にして保存すると外せます。数値は部員みんなが見られます。</p><p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>');
  }
  function openBodyBulk() {
    const list = sortMembers(S.data.members.filter((m) => m.active && m.player));
    openSheet('体重をまとめて入れる',
      '<form data-form="bodybulk" class="form"><label>測定日<input type="date" name="date" value="' + S.data.today + '" max="' + S.data.today + '" required data-act-change="bodybulk-date"></label>' +
      '<p class="hint">測った人だけ入れてください（空の人は保存しません）。<b>うすい数字は、その日にもう入れてある体重</b>です（直すときは上から入れてください）。数値は部員みんなが見られます。</p><p class="hint strong bb-n" hidden></p>' +
      '<div class="bulk bodyb"><div class="bulk-h"><span>名前</span><span>体重kg</span></div>' +
      list.map((m) => '<div class="bulk-r" data-id="' + m.id + '"><span class="bulk-n"><b>' + esc(m.name) + '</b><small>' + esc(m.position || m.group || '') + '</small></span>' +
        BODY_K.map((k) => '<input type="text" inputmode="decimal" name="' + k[0] + '_' + m.id + '" aria-label="' + esc(m.name) + 'の' + k[1] + '" autocomplete="off">').join('') + '</div>').join('') +
      '</div>' +
      '<div class="actions sticky"><p class="form-err" hidden role="alert"></p><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>', { wide: true });
    bodyBulkFill($('#sheet-root form[data-form="bodybulk"]'));
  }
  /** その日にもう入れてある体重を、うすく出す（だれまで入れたかがわかるように。2.33.0） */
  function bodyBulkFill(f) {
    const on = {}, d = f.date.value;
    (S.data.body || []).forEach((b) => { if (b[2] === d && b[3] !== null) on[b[1]] = b[3]; });
    let n = 0;
    $$('.bulk-r', f).forEach((el) => { const id = el.dataset.id, v = on[id], inp = f['weight_' + id]; if (v !== undefined) n++; inp.placeholder = v === undefined ? '' : v; el.classList.toggle('has', v !== undefined); });
    const p = $('.bb-n', f), all = $$('.bulk-r', f).length;
    p.hidden = !n; p.textContent = n ? mdw(d) + 'は、もう ' + n + '人分入っています（あと ' + (all - n) + '人）' : '';
  }
  /** 部員一覧の下：体重の最新（みんなが見られる） */
  function bodyOverview() {
    const latest = {};
    (S.data.body || []).forEach((b) => { if (b[3] !== null && (!latest[b[1]] || latest[b[1]][2] < b[2])) latest[b[1]] = b; });
    const list = sortMembers(S.data.members.filter((m) => m.active && m.player && latest[m.id]));
    if (!list.length && !can('body')) return '';
    let h = '<details class="block gone-box"' + (list.length ? '' : ' open') + '><summary><h2>体重（最新）</h2><span class="count">' + list.length + '人</span></summary>';
    if (!list.length) return h + '<p class="empty small">まだ記録がありません。</p></details>';
    h += '<table class="btable"><thead><tr><th>名前</th><th>体重</th><th>測定日</th></tr></thead><tbody>' + list.map((m) => {
      const b = latest[m.id];
      return '<tr><th><a href="#member/' + m.id + '">' + esc(m.name) + '</a></th>' + BODY_K.map((k) => '<td>' + (b[k[3]] === null ? '<span class="dash">－</span>' : '<b class="num">' + b[k[3]] + '</b>') + '</td>').join('') + '<td class="bd">' + md(b[2]) + '</td></tr>';
    }).join('') + '</tbody></table></details>';
    return h;
  }

  // ---------- 免除（部員ごと・部全体のオフ） ----------
  const EX_REASONS = ['けが', '病気・体調不良', '試験', '就活・実習', '家の用事', 'その他'];
  const OFF_REASONS = ['試験期間', '合宿・遠征', '年末年始', 'オフ', 'その他'];
  function exemptBlock(m) {
    if (m.extra) return ''; // 動画の特例の人は週の目標がないので、免除もない（2.32.0）
    const d = S.data, today = d.today;
    const mine = (d.exempts || []).filter((e) => e.memberId === m.id).sort((a, b) => (a.from < b.from ? 1 : -1));
    const staff = can('record');
    // 全員ログイン版：本人のページなら、自分で申し込める（主将・副主将が認める）。決まったもの（認められた分は下の免除に出る）は、認められなかったものだけ30日出す
    const own = loginAll() && me() && me().id === m.id && m.player;
    const reqs = own ? (d.exReqs || []).filter((r) => r.m === m.id && (r.st === 'pending' || r.st === 'no' || r.st === 'revoked')).sort((a, b) => (a.at < b.at ? 1 : -1)) : []; // revoked：認めたあとに幹部が取り消した（A-008）
    if (!mine.length && !staff && !own) return '';
    let h = '<section class="block exempt-sec"><div class="block-h"><h2>免除</h2>' + (staff ? '<button class="btn small" data-act="exempt-new" data-id="' + m.id + '">' + icon('plus') + '免除を追加</button>'
      : own ? '<button class="btn small" data-act="exreq-new">' + icon('plus') + '免除を申し込む</button>' : '') + '</div>';
    if (reqs.length) h += '<ul class="exlist exreq-mine">' + reqs.map(exReqMineRow).join('') + '</ul>';
    if (!mine.length) h += reqs.length ? '' : '<p class="empty small">' + (own && !staff ? 'けが・病気・試験などで筋トレできない期間は「免除を申し込む」から。主将・副主将（または管理者）が認めると、その期間は週' + goal() + '回の判定とメニューの対象から外れます。'
      : 'けが・病気などで筋トレできない期間を登録すると、その日は週' + goal() + '回の判定とメニューの対象から外れます。') + '</p>';
    else h += '<ul class="exlist">' + mine.map((e) => exRow(e, today)).join('') + '</ul>';
    return h + '</section>';
  }
  function exRow(e, today) {
    const state = e.to < today ? '終了' : e.from > today ? '予定' : '期間中';
    const canDel = can('admin') || (can('record') && e.memberId !== 'ALL' && (e.createdBy === me().id || e.req)); // e.req：選手の申し込みを主将・副主将が認めたもの
    return '<li><span class="ex-d">' + mdw(e.from) + '〜' + mdw(e.to) + '<small class="ex-st s-' + (state === '期間中' ? 'now' : state === '予定' ? 'next' : 'past') + '">' + state + '</small></span>' +
      '<span class="ex-r">' + esc((e.reason || '免除').replace('怪我', 'けが')) + (e.note ? '<small>' + esc(e.note) + '</small>' : '') + (e.req ? '<small>本人の申し込み（' + esc(nameOf(e.createdBy)) + 'が認めた）</small>' : '') + '</span>' +
      (canDel ? '<button class="textbtn" data-act="exempt-del" data-id="' + e.id + '">取り消す</button>' : '') + '</li>';
  }
  function openExempt(memberId) {
    const team = memberId === 'ALL';
    const m = team ? null : S.data.members.find((x) => x.id === memberId);
    const today = S.data.today;
    const reasons = team ? OFF_REASONS : EX_REASONS;
    openSheet(team ? '部全体のオフ期間を追加' : '免除を追加（' + m.name + '）',
      '<form data-form="exempt" class="form"><input type="hidden" name="memberId" value="' + esc(memberId) + '">' +
      '<p class="lead-line small">' + (team ? 'この期間は全員の「週' + goal() + '回」とメニューの対象から外れます（試験期間・合宿など）。' : 'この期間は「週' + goal() + '回」の判定とメニューの対象から外れます。期間中に筋トレした日は、ふつうに実施回数に入ります。') + '</p>' +
      '<div class="two"><label>開始日<input type="date" name="from" value="' + today + '" required></label><label>終了日<input type="date" name="to" value="' + L.addDays(today, 6) + '" required></label></div>' +
      '<label>理由<select name="reason" required>' + reasons.map((r) => '<option>' + r + '</option>').join('') + '</select></label>' +
      '<label>メモ（任意）<input type="text" name="note" maxlength="100" placeholder="' + (team ? '例：前期の試験' : '例：右足首の捻挫、全治2週間') + '"></label>' +
      (team ? '' : '<p class="hint">理由とメモは、幹部（管理者・マネージャー・主将・副主将）にだけ見えます（ほかの部員の画面には「免除」とだけ出ます）。</p>') +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">登録する</button></div></form>');
  }
  function openOffs() {
    const d = S.data, today = d.today;
    const offs = (d.exempts || []).filter((e) => e.memberId === 'ALL').sort((a, b) => (a.from < b.from ? 1 : -1));
    openSheet('部全体のオフ期間',
      '<p class="lead-line small">試験期間・合宿・年末年始など、部全体で筋トレの目標をなしにする期間です。この期間は全員の「週' + goal() + '回」とメニューの対象から外れます。</p>' +
      (offs.length ? '<ul class="exlist">' + offs.map((e) => exRow(e, today)).join('') + '</ul>' : '<p class="empty small">まだ登録されていません。</p>') +
      '<div class="actions"><button class="btn" data-act="sheet-close">閉じる</button><button class="btn primary" data-act="exempt-new" data-id="ALL">' + icon('plus') + 'オフ期間を追加</button></div>');
  }

  // ---------- 免除の申し込み（全員ログイン版）：選手が自分で申し込み、主将・副主将（権限か名簿の役割）か管理者が認める ----------
  const EXREQ_ST = { pending: '申し込み中', ok: '認められました', no: '認められませんでした', canceled: '取り消しました', revoked: '取り消されました' };
  const exReqsOthers = () => (S.data.exReqs || []).filter((r) => r.st === 'pending' && !(me() && r.m === me().id));
  const exReqSpan = (r) => mdw(r.from) + (r.to !== r.from ? '〜' + mdw(r.to) : '') + '（' + L.dateList(r.from, r.to).length + '日）';
  function exReqBanner() {
    if (!loginAll() || !S.data.exJudge) return '';
    const list = exReqsOthers();
    if (!list.length) return '';
    return '<button type="button" class="banner warn" data-act="exreqs-open">' + icon('alert') + '<span>免除の申し込みが <b>' + list.length + '件</b>（' + list.map((r) => esc(memberName(r.m))).join('、') + '）</span>' + icon('next') + '</button>';
  }
  function exReqMineRow(r) {
    return '<li class="exq-' + r.st + '"><span class="ex-d">' + exReqSpan(r) + '<small class="ex-st s-' + (r.st === 'pending' ? 'next' : 'past') + '">' + EXREQ_ST[r.st] + '</small></span>' +
      '<span class="ex-r">' + esc(r.reason) + (r.note ? '<small>' + esc(r.note) + '</small>' : '') +
      (r.st === 'no' ? '<small class="exq-ans">' + (r.by ? esc(nameOf(r.by)) + '：' : '') + esc(r.ans || '理由は書かれていません') + '</small>' : '') +
      (r.st === 'revoked' ? '<small class="exq-ans">いったん認められたあと、' + (r.by ? esc(nameOf(r.by)) + 'が' : '') + '取り消しました。この期間も週' + goal() + '回に数えます</small>' : '') + '</span>' +
      (r.st === 'pending' ? '<button class="textbtn" data-act="exreq-cancel" data-id="' + r.id + '">取り消す</button>' : '') + '</li>';
  }
  function openExReqForm() {
    const today = S.data.today;
    openSheet('免除を申し込む',
      '<form data-form="exreq" class="form">' +
      '<p class="lead-line small">けが・病気・試験などで筋トレできない期間を申し込みます。主将・副主将（または管理者）が認めると、その期間は「週' + goal() + '回」の判定とメニューの対象から外れます。</p>' +
      '<div class="two"><label>開始日<input type="date" name="from" value="' + today + '" min="' + L.addDays(today, -14) + '" required></label><label>終了日<input type="date" name="to" value="' + L.addDays(today, 6) + '" min="' + L.addDays(today, -14) + '" required></label></div>' +
      '<label>理由<select name="reason" required>' + EX_REASONS.map((r) => '<option>' + r + '</option>').join('') + '</select></label>' +
      '<label>メモ（任意）<input type="text" name="note" maxlength="100" placeholder="例：右足首の捻挫、全治2週間"></label>' +
      '<p class="hint">理由とメモは、幹部（管理者・マネージャー・主将・副主将）にだけ見えます（ほかの部員には「免除」とだけ出ます）。2週間前の分まで申し込めます。</p>' +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">申し込む</button></div></form>');
  }
  function openExReqs() {
    const list = exReqsOthers().sort((a, b) => (a.at < b.at ? -1 : 1));
    openSheet('免除の申し込み',
      '<p class="lead-line small">認めると、その期間は「週' + goal() + '回」の判定とメニューの対象から外れます。認めないときは、理由を書くと本人に届きます。</p>' +
      (list.length ? '<ul class="exreqs">' + list.map((r) => '<li data-id="' + r.id + '">' +
        '<div class="exq-h">' + avatarOf(r.m, 'av-sm') + '<b>' + esc(memberName(r.m)) + '</b><span class="exq-d">' + exReqSpan(r) + '</span></div>' +
        '<p class="exq-r"><b>' + esc(r.reason) + '</b>' + (r.note ? '：' + esc(r.note) : '') + '<small>申し込み ' + mdw(String(r.at).slice(0, 10)) + '</small></p>' +
        '<div class="form exq-f"><label>認めないときの理由<span class="opt">任意・本人に届きます</span><input type="text" maxlength="60" name="ans_' + r.id + '" autocomplete="off"></label></div>' +
        '<div class="actions"><button class="btn" data-act="exreq-no" data-id="' + r.id + '">認めない</button><button class="btn primary" data-act="exreq-ok" data-id="' + r.id + '">認める</button></div></li>').join('') + '</ul>'
        : '<p class="empty small">申し込みはありません。</p>') +
      '<div class="actions"><button class="btn" data-act="sheet-close">閉じる</button></div>');
  }
  /** 押すとすぐ本人に通知が行くので、2回押しで決める（2.33.0） */
  async function exReqDecide(el, ok) {
    const id = el.dataset.id, li = el.closest('li'), inp = li && li.querySelector('input[name="ans_' + id + '"]');
    if (!armTwice(el, ok ? 'もう一度押すと認める' : 'もう一度押すと認めない', ok ? '認める' : '認めない')) return;
    await armedRun(el, ok ? '認める' : '認めない', async () => {
      await api('exemptDecide', { id: id, ok: ok, answer: inp ? inp.value : '' });
      S.hist = {}; await loadState(); render();
      if (exReqsOthers().length) openExReqs(); else closeSheet();
      toast(ok ? '認めました（免除になりました）' : '認めませんでした（本人に知らせました）');
    });
  }

  // ===== src/app/13-menus.js：メニュー・部の種目の登録・まとめて登録 =====
  // ---------- メニュー ----------
  const WD_MON = [1, 2, 3, 4, 5, 6, 0];
  const repeatLabel = (t) => (t.repeat && t.repeat.length ? '毎週' + WD_MON.filter((d) => t.repeat.indexOf(d) >= 0).map((d) => WD[d]).join('・') : '');
  function vMenus() {
    const d = S.data, today = d.today;
    // 2.31.1：「種目の動画」は種目一覧にまとめた（F-009・ユーザーの決定）。前のタブを覚えていたら「今日から」に
    if (S.menuTab === 'exercises') S.menuTab = 'upcoming';
    const tabs = [['upcoming', '今日から'], ['past', 'これまで'], ['templates', '型']]; // 型は全員が見られる（作る・直すのは管理者・主将・副主将）
    let h = '<div class="fbar"><div class="seg menu-tabs" role="group" aria-label="表示">' +
      tabs.map((t) => '<button data-act="menu-tab" data-v="' + t[0] + '" aria-pressed="' + (S.menuTab === t[0]) + '">' + t[1] + '</button>').join('') +
      '<a class="seg-link" href="#exlist">種目一覧' + icon('next') + '</a></div>' +
      (S.menuTab === 'templates' ? '' : '<div class="seg small" role="group" aria-label="グループ">' + ['ALL', 'FW', 'BK'].map((g) => '<button data-act="menu-group" data-v="' + g + '" aria-pressed="' + (S.menuGroup === g) + '">' + MGROUP[g] + '</button>').join('') + '</div>') + '</div>';
    if (S.menuTab === 'templates') return h + vTemplates();
    const all = d.menus.filter((w) => S.menuGroup === 'ALL' || w.group === S.menuGroup || w.group === 'ALL');
    const list = all.filter((w) => (S.menuTab === 'upcoming' ? w.date >= today : w.date < today));
    list.sort((a, b) => (S.menuTab === 'upcoming' ? (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) : (a.date > b.date ? -1 : a.date < b.date ? 1 : 0)) || (menuMine(b) - menuMine(a)) || (a.group < b.group ? -1 : a.group > b.group ? 1 : 0)); // 同じ日の中では、自分が対象のものを先に（2.33.0）
    if (can('menu') || can('archive')) h += '<div class="toolbar">' + (can('menu') ? '<button class="btn primary" data-act="menu-new">' + icon('plus') + 'メニューを作成</button>' : '') +
      (can('archive') ? '<a class="btn" href="#archive">これまでのメニュー一覧（引き継ぎ）</a>' : '') + '</div>';
    if (S.menuTab === 'upcoming') h += selfRecBlock();
    if (!list.length) {
      if (S.menuTab !== 'upcoming') return h + emptyState('list', 'これまでのメニューはありません', '');
      return h + (can('menu')
        ? emptyState('menu', '今日からのメニューはまだありません', 'メニューを作ると、対象の人に通知で知らせます。よく使うメニューは「型」にすると曜日ごとに自動で作れます。', '<div class="toolbar center"><button class="btn primary" data-act="menu-new">' + icon('plus') + 'メニューを作成</button><button class="btn" data-act="menu-tab" data-v="templates">型</button></div>')
        : emptyState('menu', '今日からのメニューはまだありません', '主将・副主将がメニューを出したら、ここに出ます。' + (pushSupported() ? '通知をオンにすると、自分が対象のメニューが出たときに知らせます。' : ''), pushSupported() ? '<div class="toolbar center"><a class="btn" href="#settings/push">' + icon('bell') + '通知の設定</a></div>' : ''));
    }
    // 「今日から」は今週と来週だけ。その先はたたむ（繰り返しのメニューで長くならないように）
    const until = L.addDays(L.weekStart(today), 13);
    const near = S.menuTab === 'upcoming' ? list.filter((w) => w.date <= until) : list;
    const far = S.menuTab === 'upcoming' ? list.filter((w) => w.date > until) : [];
    h += near.length ? menuDays(near, today) : '<p class="empty small">今週と来週のメニューはまだありません。</p>';
    if (far.length) h += '<details class="goal-more menu-far"><summary>その先のメニューを見る（' + far.length + '件）</summary>' + menuDays(far, today) + '</details>';
    if (!near.length && !far.length) return h;
    return h + '<p class="note">メニューの対象は「メニュー参加」の人だけです（自主トレの人は入りません）。ポジションを指定したメニューは、メインかサブがそのポジションの人が対象です。</p>';
  }
  /** 日付の見出しごとにメニューのカードを並べる */
  function menuDays(list, today) {
    let h = '', last = '';
    list.forEach((w) => {
      if (w.date !== last) {
        if (last) h += '</ul>';
        h += '<h2 class="dayhead' + (w.date === today ? ' today' : '') + '">' + mdw(w.date) + (w.date === today ? '<span>今日</span>' : '') + '</h2><ul class="menus">';
        last = w.date;
      }
      h += '<li><button class="menu-card g-' + w.group + '" data-act="menu-open" data-id="' + w.id + '">' +
        '<span class="menu-top">' + targetChip(w) + '<b>' + esc(w.title) + '</b>' + menuMeTag(w) + vtagHtml(w) + '</span>' +
        '<span class="menu-body">' + esc(w.content.split('\n').slice(0, 3).join(' / ')) + '</span>' +
        '<span class="menu-foot">対象 ' + w.targets.length + '人' + (w.templateId ? '<small>繰り返し</small>' : '') + '</span></button></li>';
    });
    return h + (last ? '</ul>' : '');
  }
  /** 自主トレのおすすめ（主将・副主将が型に印を付けたもの。だれでも見られる） */
  function selfRecBlock() {
    const list = (S.data.selfRecs || []).filter((t) => S.menuGroup === 'ALL' || t.group === S.menuGroup || t.group === 'ALL');
    if (!list.length) return '';
    return '<section class="selfrec"><div class="block-h"><h2>自主トレのおすすめ</h2><span class="count">' + list.length + '件</span></div><ul class="sr-list">' +
      list.map((t) => '<li><button class="sr-card g-' + t.group + '" data-act="selfrec-open" data-id="' + t.id + '">' + targetChip(t) + '<b>' + esc(t.title) + '</b>' +
        '<span>' + esc(t.content.split('\n').slice(0, 2).join(' / ')) + '</span>' + vtagHtml(t) + '</button></li>').join('') + '</ul></section>';
  }
  function openSelfRec(id) {
    const t = (S.data.selfRecs || []).find((x) => x.id === id);
    if (!t) return;
    openSheet(t.title,
      '<div class="detail"><p class="detail-meta">' + targetChip(t) + '<small class="chip">自主トレのおすすめ</small></p>' +
      (t.video ? '<p>' + videoLink(t.video) + '</p>' : '') +
      '<h3>トレーニング内容</h3>' + contentHtml(t.content) +
      (t.detail ? '<h3>回数・セット数・重量</h3><p class="pre">' + nl2br(t.detail) + '</p>' : '') +
      (t.note ? '<h3>備考</h3><p class="pre">' + nl2br(t.note) + '</p>' : '') +
      '<p class="note">メニューがない日や自主トレの人向けに、主将・副主将がすすめているメニューです。' + (loginAll() ? 'やったら「撮る」で動画を送ってください（「実施した」になります）。' : 'やったらマネージャーに伝えてください（「実施した」がつきます）。') + '</p></div>');
  }
  // ---------- 部の種目（登録） ----------
  /** 種目の説明：「ポイント」が空の種目は、動画元（SAVAS・LIFE FIT）の説明の要約で補う（動画のIDで照合） */
  let CAT = null, catLoading = null;
  const exCache = { src: null, cat: null, out: null };
  function vidKey(u) {
    const m = String(u || '').match(/instagram\.com\/(?:reel|p|tv)\/([\w-]+)/) || String(u || '').match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/);
    return m ? m[1] : '';
  }
  function loadCat() {
    if (CAT) return Promise.resolve(CAT);
    if (!catLoading) {
      catLoading = Promise.all([['media/savas.json', 'SAVAS「筋トレ辞典」'], ['media/lifefit.json', 'LIFE FIT「マシンの使い方」']].map((f) =>
        fetch(f[0] + '?v=' + VERSION).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => [d, f[1]])))
        .then((ds) => {
          const m = new Map();
          ds.forEach((x) => { if (x[0]) x[0].items.forEach((o) => { if (o.t) m.set(o.v, { t: o.t, src: x[1] }); }); });
          CAT = m;
          if (S.route && S.route.name === 'exlist' && !$('#sheet-root').innerHTML) renderBg();
          return m;
        });
    }
    return catLoading;
  }
  function exList() {
    const a = (S.data && S.data.exercises) || [];
    if (!CAT || !a.length) return a;
    if (exCache.src === a && exCache.cat === CAT) return exCache.out;
    exCache.src = a; exCache.cat = CAT;
    exCache.out = a.map((x) => { if (x.points) return x; const c = CAT.get(vidKey(x.video)); return c ? Object.assign({}, x, { points: c.t, autoSrc: c.src }) : x; });
    return exCache.out;
  }
  /** メニューに動画があるか（メニューそのものの動画か、内容に動画のある種目が入っている） */
  function hasVideo(w) { return !!(w.video || L.exInText(exMenuList(), w.content).length); }
  function vtagHtml(w) { return hasVideo(w) ? '<span class="vtag">' + icon('play') + '動画</span>' : ''; }
  /** 1行の中の種目の書き方：「/」「、」区切りに加えて、かっこの中も（「Tバーロー(ベントオーバーロー)」→ Tバーロー・ベントオーバーロー） */
  function exTokens(parts) {
    const out = [];
    parts.forEach((p) => { out.push(p); (p.match(/[（(]([^）)]+)[）)]/g) || []).forEach((m) => out.push(m.slice(1, -1).trim())); });
    return out;
  }
  /** 「トレーニング内容」を1行ずつ。動画（SAVAS・LIFE FIT・部で登録）か SmartWorkout の解説か YouTube の動画がある種目には、その行に「フォーム」ボタン（2.29.0：種目辞典も使う。YouTube は 2.29.0-t8） */
  function contentHtml(text) {
    const ex = exMenuList();
    const lines = L.exLines(text).filter((l) => l.line.trim());
    if (!ex.length || !lines.some((l) => exTokens(l.parts).some((p) => L.exMatch(ex, p)))) return '<p class="pre">' + nl2br(text) + '</p>';
    return '<ul class="exlines">' + lines.map((l) => {
      const hit = [];
      exTokens(l.parts).forEach((p) => { const x = L.exMatch(ex, p); if (x && hit.indexOf(x) < 0) hit.push(x); });
      const gs = []; hit.forEach((x) => (x.gear || []).forEach((g) => { if (gs.indexOf(g) < 0) gs.push(g); }));
      return '<li><span>' + esc(l.line.trim()) + (gs.length ? ' ' + gearTag(gs) : '') + '</span>' + hit.map((x) => {
        const label = hit.length > 1 ? esc(x.name) : 'フォーム';
        return x.video ? '<a class="exbtn" href="' + esc(x.video) + '" target="_blank" rel="noopener noreferrer" data-act="ex-play" data-name="' + esc(x.name) + '" aria-label="' + esc(x.name) + 'のフォーム動画を見る">' + icon('play') + label + '</a>' :
          x.sw ? '<a class="exbtn sw" href="' + esc(x.sw) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(x.name) + 'の解説（SmartWorkout）を開く">' + icon('link') + label + '</a>' :
          '<a class="exbtn yt" href="' + esc(x.yt) + '" target="_blank" rel="noopener noreferrer" aria-label="' + esc(x.name) + 'のやり方の動画（YouTube' + (x.ytEn ? '・英語' : '') + '）を開く">' + icon('link') + label + '</a>';
      }).join('') + '</li>';
    }).join('') + '</ul>';
  }
  /** メニューや型に出てくるのに、まだ動画が登録されていない種目（登録の候補） */
  function exMissing() {
    const d = S.data, ex = exMenuList(), seen = {}, out = [];
    d.menus.filter((w) => w.date >= L.addDays(d.today, -28)).concat(d.templates || [], d.selfRecs || []).forEach((w) => {
      L.exLines(w.content).forEach((l) => l.parts.forEach((p) => {
        const name = p.replace(/[\s　]*[\d０-９].*$/, '').replace(/[（(].*$/, '').trim();
        const k = L.exKey(name);
        if (!name || name.length > 20 || seen[k] || L.exMatch(ex, p) || L.exMatch(ex, name)) return;
        seen[k] = 1; out.push(name);
      }));
    });
    return out.slice(0, 30);
  }
  // 部位（筋トレ辞典の部位別にならう。ラグビー部なので「首」も）
  const EX_PARTS = ['胸', '肩', '背中', '腕', '腹', '脚', '尻', '首', '全身'];
  // 器具（空なら自重）。器具を使う種目には目印を付ける
  const EX_GEAR = ['ダンベル', 'バーベル', 'ケトルベル', 'バランスボール', 'チューブ', 'メディシンボール', 'マシン', '鉄棒', 'ベンチ', '椅子', 'プレート', '台', 'テーブル', 'タオル', 'ロープ',
    'ケーブル', 'スミスマシン', 'EZバー', 'ランドマイン', 'トラップバー', 'サスペンション', 'アブローラー', 'ディップスタンド', 'スレッド', 'サンドバッグ', 'タイヤ']; // 2.29.0：種目辞典の器具（Code.gs・dev/exdict-build.js と同じ）
  function gearTag(g) { return g && g.length ? '<span class="gear" title="器具を使う">' + icon('menu') + g.map(esc).join('・') + '</span>' : ''; }
  /** 種目のライブラリの分け方から、部位の見当をつける（登録画面の最初の値） */
  function guessParts(name) {
    for (const c of LIB) {
      if (!c[1].some((x) => L.exKey(x[0]) === L.exKey(name))) continue;
      if (c[0] === '下半身') return ['脚', '尻'];
      if (c[0] === '胸・押す') return ['胸'];
      if (c[0] === '背中・引く') return ['背中'];
      if (c[0] === '肩・腕') return /カール|トライセプス|ディップ/.test(name) ? ['腕'] : ['肩'];
      if (c[0] === '体幹・首') return /首/.test(name) ? ['首'] : ['腹'];
      if (c[0] === 'パワー') return ['全身'];
    }
    return /首/.test(name) ? ['首'] : [];
  }
  /** 種目一覧の上に出す、幹部の道具（2.31.1：前はメニューの「種目の動画」にあった。F-009）：種目を登録・動画から選ぶ・動画がまだない種目・辞典にない種目 */
  /** 種目一覧のいちばん上の、幹部の道具のボタン（辞典を読む前から出す） */
  function exAdminBar() {
    if (!can('menu')) return '';
    if (!CAT) loadCat();
    return '<div class="toolbar"><button class="btn primary" data-act="ex-new">' + icon('plus') + '種目を登録</button><button class="btn" data-act="sv-open" data-v="savas">' + icon('play') + 'SAVASの動画から選ぶ</button><button class="btn" data-act="sv-open" data-v="lifefit">' + icon('play') + 'マシンの動画から選ぶ</button></div>';
  }
  /** 動画がまだない種目・辞典にない種目（辞典を読んでから） */
  function exAdminHtml() {
    if (!can('menu')) return '';
    let h = '';
    const miss = exMissing();
    if (miss.length) h += '<details class="block exmiss"><summary class="block-h"><h2>動画がまだない種目</h2><span class="count">' + miss.length + '</span></summary><p class="note">メニューに出てくるのに、部の動画も辞典の動画もない種目です。</p><div class="chips wrap">' +
      miss.map((n) => '<button class="chip-btn" data-act="ex-new" data-v="' + esc(n) + '">' + icon('plus') + esc(n) + '</button>').join('') + '</div></details>';
    h += exUnknownHtml();
    return h;
  }
  // ---------- まとめて登録：SAVAS「筋トレ辞典」（自重・ダンベルなど）と LIFE FIT「マシンの使い方」 ----------
  const SV_SRC = {
    savas: { title: 'SAVASの動画から選ぶ', file: 'media/savas.json',
      hint: (d) => '明治 SAVAS<a href="' + esc(d.url) + '" target="_blank" rel="noopener noreferrer">「筋トレ辞典」</a>の動画（Instagram）です。' },
    lifefit: { title: 'マシンの動画から選ぶ', file: 'media/lifefit.json',
      hint: (d) => 'ジム LIFE FIT の<a href="' + esc(d.url) + '" target="_blank" rel="noopener noreferrer">「マシンの使い方」</a>の動画（YouTube）です。メーカーや形が部のマシンと違うことはありますが、動きと効く部位は同じです。' },
  };
  let SV = null;
  async function openSavas(key) {
    const src = SV_SRC[key] || SV_SRC.savas;
    openSheet(src.title, '<p class="empty small">読み込み中…</p>', { wide: true });
    let d;
    try { d = await fetch(src.file + '?v=' + VERSION, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw new Error(); return r.json(); }); }
    catch (e) { sheetError(''); $('#sheet-root .sheet-b').innerHTML = '<p class="form-err">一覧を読み込めませんでした。通信を確かめて、もう一度開いてください。</p>'; return; }
    const items = d.items.map((o, i) => ({ i: i, name: o.n, video: d.video + o.v + (d.end != null ? d.end : '/'), parts: o.p || [], aliases: o.a || [], gear: o.g || [], points: o.t || '' }));
    const lib = items.map((o) => ({ id: o.i, name: o.name, aliases: o.aliases }));
    const has = exList();
    items.forEach((o) => { o.done = has.some((x) => [x.name].concat(x.aliases).some((n) => L.exKey(n) === L.exKey(o.name))); });
    // おすすめ：部のメニュー・型・自主トレ・種目のライブラリに出てくる種目（いちばん長い名前で合うもの）
    const rec = new Set();
    const toks = [];
    S.data.menus.filter((w) => w.date >= L.addDays(S.data.today, -28)).concat(S.data.templates || [], S.data.selfRecs || []).forEach((w) => L.exLines(w.content).forEach((l) => toks.push.apply(toks, l.parts)));
    LIB.forEach((c) => c[1].forEach((x) => toks.push(x[0])));
    toks.forEach((t) => { const m = L.exMatch(lib, t); if (m && !items[m.id].done) rec.add(m.id); });
    SV = { src: d, items: items, rec: rec, sel: new Set(rec), part: rec.size ? 'rec' : '', q: '' };
    $('#sheet-root .sheet-b').innerHTML =
      '<p class="hint">' + src.hint(d) + '選んだ種目を、部の種目としてまとめて登録します。<b>おすすめ</b>は部のメニューや「よく使う種目」に出てくる種目で、最初から選んであります。</p>' +
      '<input type="search" class="search sv-q" data-act-input="sv-q" placeholder="種目名でさがす（例：スクワット）" aria-label="種目名でさがす">' +
      '<div class="seg small exparts-bar sv-parts" role="group" aria-label="部位"></div>' +
      '<div id="sv-list"></div>' +
      '<p class="form-err" role="alert" hidden></p>' +
      '<div class="actions sticky"><button type="button" class="btn" data-act="sv-all">表示中をすべて選ぶ</button><button type="button" class="btn primary" data-act="sv-save"></button></div>';
    svRender();
  }
  function svShown() {
    const q = L.exKey(SV.q);
    return SV.items.filter((o) => (SV.part === 'rec' ? SV.rec.has(o.i) : !SV.part || o.parts.indexOf(SV.part) >= 0) &&
      (!q || [o.name].concat(o.aliases).some((n) => L.exKey(n).indexOf(q) >= 0)));
  }
  function svRender() {
    if (!SV || !$('#sv-list')) return;
    const bar = $('#sheet-root .sv-parts');
    bar.innerHTML = (SV.rec.size ? [['rec', 'おすすめ', SV.rec.size]] : []).concat([['', 'すべて', SV.items.length]], EX_PARTS.map((p) => [p, p, SV.items.filter((o) => o.parts.indexOf(p) >= 0).length]).filter((x) => x[2]))
      .map((x) => '<button type="button" data-act="sv-part" data-v="' + x[0] + '" aria-pressed="' + (SV.part === x[0]) + '">' + x[1] + '<small>' + x[2] + '</small></button>').join('');
    const list = svShown();
    $('#sv-list').innerHTML = list.length ? '<ul class="svlist">' + list.slice(0, 400).map((o) => '<li class="' + (o.done ? 'done' : '') + '"><label><input type="checkbox" name="sv" value="' + o.i + '"' + (o.done ? ' disabled' : SV.sel.has(o.i) ? ' checked' : '') + '>' +
      '<span class="sv-n"><b>' + esc(o.name) + '</b><span class="exparts">' + o.parts.map((p) => '<i>' + p + '</i>').join('') + gearTag(o.gear) + (o.done ? '<i class="sv-done">登録済み</i>' : '') + '</span></span></label>' +
      '<a class="sv-v" href="' + esc(o.video) + '" target="_blank" rel="noopener noreferrer" data-act="ex-play" data-name="' + esc(o.name) + '" aria-label="' + esc(o.name) + 'の動画を見る">' + icon('play') + '</a></li>').join('') + '</ul>' : '<p class="empty small">見つかりません。</p>';
    svCount();
  }
  function svCount() {
    const n = SV.sel.size, b = $('#sheet-root [data-act="sv-save"]');
    if (b) { b.textContent = n ? '選んだ ' + n + ' 件を登録' : '種目を選んでください'; b.disabled = !n; }
  }
  /** 種目のページ（部で登録した種目）：17-exdict.js の openExEntry（辞典の動画・SmartWorkout も出す） */
  function openExercise(id) {
    const e = exEntries().find((x) => x.reg && x.reg.id === id);
    if (e) openExEntry(e.key);
  }
  function openExerciseForm(id, name, preset) {
    const x = id ? exList().find((e) => e.id === id) : null;
    const pd = !x && !preset && name ? exResolve(name) : null; // 辞典にある名前なら、部位・器具・動画を入れておく
    const pe = pd && pd.dict ? exEntryByKey('d:' + pd.dict.id) : null;
    const v = x || Object.assign({ name: name || '', aliases: [], video: '', parts: guessParts(name || ''), points: '', gear: [] },
      pe ? { parts: pe.parts, gear: pe.gear, video: pe.videos.length ? pe.videos[0].url : '' } : {}, preset || {});
    openSheet(x ? '種目を編集' : '種目を登録',
      '<form data-form="exercise" class="form" novalidate>' + (x ? '<input type="hidden" name="id" value="' + x.id + '">' : '') +
      '<label>種目名<input type="text" name="name" maxlength="40" value="' + esc(v.name) + '" placeholder="例：スクワット" required' + (v.name ? '' : ' autofocus') + '></label>' +
      '<label>フォームの見本の動画<span class="opt">任意・あとで足せます</span><input type="url" name="video" maxlength="500" value="' + esc(v.video) + '" placeholder="https://youtu.be/..." inputmode="url" autocomplete="off"></label>' +
      '<fieldset><legend>部位<span class="opt">複数可</span></legend><div class="radios">' +
      EX_PARTS.map((p) => '<label><input type="checkbox" name="parts" value="' + p + '"' + (v.parts.indexOf(p) >= 0 ? ' checked' : '') + '><span>' + p + '</span></label>').join('') + '</div></fieldset>' +
      '<fieldset><legend>器具<span class="opt">使うものを選ぶ・なければ自重</span></legend><div class="radios small">' +
      EX_GEAR.map((g) => '<label><input type="checkbox" name="gear" value="' + g + '"' + ((v.gear || []).indexOf(g) >= 0 ? ' checked' : '') + '><span>' + g + '</span></label>').join('') + '</div></fieldset>' +
      '<label>やり方とポイント<span class="opt">任意・1行に1つ</span><textarea name="points" rows="3" maxlength="400" placeholder="例：&#10;膝とつま先の向きをそろえる&#10;背中を丸めない">' + esc(v.points) + '</textarea></label>' +
      '<label>別の書き方<span class="opt">任意・「、」で区切る</span><input type="text" name="aliases" maxlength="300" value="' + esc(v.aliases.join('、')) + '" placeholder="例：SQ、バックスクワット" autocomplete="off"></label>' +
      '<p class="hint">メニューの「トレーニング内容」で、行の頭がこの名前（か別の書き方）になっている種目に「フォーム」ボタンが出ます。「スクワット 5×5」も合います。「ブルガリアンスクワット」は別の種目として登録してください。</p>' +
      '<p class="form-err" role="alert" hidden></p>' +
      '<div class="actions">' + (x ? '<button type="button" class="btn danger" data-act="ex-del" data-id="' + x.id + '">消す</button>' : '<button type="button" class="btn" data-act="sheet-close">やめる</button>') +
      '<button type="submit" class="btn primary">保存</button></div></form>');
  }
  /** メニュー・型のフォーム：内容に入っている種目のうち、動画があるもの／ないもの */
  function updateExHint() {
    const f = $('#sheet-root form[data-form="menu"]') || $('#sheet-root form[data-form="template"]');
    const el = f && $('#ex-hint', f);
    if (!el) return;
    const ex = exMenuList(), yes = [], no = [];
    L.exLines(f.content.value).forEach((l) => l.parts.forEach((p) => { const x = L.exMatch(ex, p) || exTokens([p]).slice(1).map((t) => L.exMatch(ex, t)).find(Boolean); if (x) { if (yes.indexOf(x.name) < 0) yes.push(x.name); } else if (no.indexOf(p) < 0) no.push(p); }));
    el.innerHTML = yes.length || no.length ? (yes.length ? '<span class="ex-yes">' + icon('play') + '動画あり：' + yes.map(esc).join('、') + '</span>' : '') +
      (no.length && can('menu') ? '<span class="ex-no">動画なし：' + no.slice(0, 8).map(esc).join('、') + (no.length > 8 ? ' ほか' : '') + '（「種目一覧」の「種目を登録」で登録できます）</span>' : '') : '';
  }
  function videoLink(url) {
    return url ? '<a class="btn small vbtn" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" data-act="ex-play">' + icon('play') + 'フォームの見本（動画）を見る</a>' : '';
  }
  function openMenu(id) {
    const w = S.data.menus.find((x) => x.id === id);
    if (!w) return;
    const names = w.targets.map(nameOf).filter(Boolean);
    const tpl = w.templateId && (S.data.templates || []).find((t) => t.id === w.templateId);
    openSheet(w.title,
      '<div class="detail"><p class="detail-meta">' + targetChip(w) + mdw(w.date) + (tpl ? '<small class="chip">' + esc(repeatLabel(tpl) || '型') + '</small>' : '') + '</p>' +
      (w.video ? '<p>' + videoLink(w.video) + '</p>' : '') +
      '<h3>トレーニング内容</h3>' + contentHtml(w.content) +
      (w.detail ? '<h3>回数・セット数・重量</h3><p class="pre">' + nl2br(w.detail) + '</p>' : '') +
      (w.note ? '<h3>備考</h3><p class="pre">' + nl2br(w.note) + '</p>' : '') +
      '<h3>対象者（' + names.length + '人）</h3><p class="names">' + (names.length ? names.map(esc).join('、') : 'メニュー参加の人がいません。') + '</p>' +
      '<p class="note">対象は「メニュー参加」の人です。' + (w.createdBy ? '作成：' + esc(nameOf(w.createdBy)) : '') + (w.templateId && !w.edited ? '。型を直すと、このメニューもそろいます' : '') + '</p>' +
      (can('menu') ? '<div class="actions wrap"><button class="btn" data-act="menu-copy" data-id="' + w.id + '">' + icon('copy') + '別の日にコピー</button><button class="btn" data-act="tpl-from-menu" data-id="' + w.id + '">型にする</button></div>' +
        '<div class="actions"><button class="btn danger" data-act="menu-del" data-id="' + w.id + '">消す</button><button class="btn primary" data-act="menu-edit" data-id="' + w.id + '">編集</button></div>' : '') +
      '</div>');
  }
  // 種目のライブラリ（押すとトレーニング内容に足す。回数は目安）
  const LIB = [
    ['下半身', [['スクワット', '5回×5セット'], ['フロントスクワット', '5回×4セット'], ['デッドリフト', '5回×3セット'], ['ルーマニアンデッドリフト', '8回×3セット'], ['ブルガリアンスクワット', '左右8回×3セット'], ['ランジ', '左右10回×3セット'], ['レッグプレス', '10回×3セット'], ['ヒップスラスト', '10回×3セット'], ['カーフレイズ', '15回×3セット']]],
    ['胸・押す', [['ベンチプレス', '5回×5セット'], ['インクラインベンチプレス', '8回×3セット'], ['ダンベルプレス', '10回×3セット'], ['腕立て伏せ', '20回×3セット'], ['ディップス', '10回×3セット']]],
    ['背中・引く', [['懸垂', '限界まで×3セット'], ['ベントオーバーロウ', '8回×4セット'], ['ラットプルダウン', '10回×3セット'], ['ダンベルロウ', '左右10回×3セット'], ['シュラッグ', '12回×3セット']]],
    ['肩・腕', [['ショルダープレス', '8回×3セット'], ['サイドレイズ', '15回×3セット'], ['アームカール', '12回×3セット'], ['トライセプスエクステンション', '12回×3セット']]],
    ['体幹・首', [['プランク', '60秒×3セット'], ['サイドプランク', '左右45秒×3セット'], ['アブローラー', '10回×3セット'], ['首（前後左右）', '各15回×2セット']]],
    ['パワー', [['パワークリーン', '3回×5セット'], ['ハングクリーン', '3回×4セット'], ['ボックスジャンプ', '5回×4セット'], ['メディシンボール投げ', '8回×3セット']]]
  ];
  function libPicker() {
    return '<details class="lib"><summary>' + icon('plus') + 'よく使う種目から足す</summary><p class="hint">押すと「トレーニング内容」に種目、「回数・セット数・重量」に目安を足します。あとで直せます。</p>' +
      LIB.map((c, ci) => '<div class="lib-c"><span class="lib-k">' + c[0] + '</span><div class="lib-l">' + c[1].map((x, i) => '<button type="button" class="lib-b" data-act="lib-add" data-c="' + ci + '" data-i="' + i + '">' + esc(x[0]) + (L.exMatch(exList(), x[0]) ? '<span class="lib-v" aria-label="動画あり">' + icon('play') + '</span>' : '') + '</button>').join('') + '</div></div>').join('') + '</details>';
  }
  function menuFields(v, opt) {
    opt = opt || {};
    return '<fieldset><legend>対象</legend><div class="radios">' +
      ['ALL', 'FW', 'BK'].map((g) => '<label><input type="radio" name="group" value="' + g + '"' + (v.group === g && !(v.positions || []).length ? ' checked' : '') + '><span>' + MGROUP[g] + '</span></label>').join('') + '</div>' +
      '<p class="hint">ポジションで絞るときは、下から選んでください（複数可）。選ぶと上のグループより優先します。</p>' +
      posPicker('positions', v.positions || []) +
      '<p class="hint strong" id="tgt-hint"></p></fieldset>' +
      '<label>メニュー名<input type="text" name="title" maxlength="60" value="' + esc(v.title) + '" placeholder="例：下半身の日" required' + (opt.focus ? ' autofocus' : '') + '></label>' +
      libPicker() +
      '<label>トレーニング内容<textarea name="content" rows="5" maxlength="3000" placeholder="例：&#10;スクワット&#10;デッドリフト" required>' + esc(v.content) + '</textarea></label>' +
      '<p class="hint ex-hint" id="ex-hint"></p>' +
      '<label>回数・セット数・重量<span class="opt">任意</span><textarea name="detail" rows="3" maxlength="3000" placeholder="例：スクワット 5回×5セット（MAXの80%）">' + esc(v.detail) + '</textarea></label>' +
      // フォームの動画は部の種目（種目一覧で登録）へ。前に入れたメニューごとの動画は、消せるように残す
      (v.video ? '<label>メニュー全体の動画<span class="opt">任意・ふだんは種目ごとの動画で足ります</span><input type="url" name="video" maxlength="500" value="' + esc(v.video) + '" inputmode="url" autocomplete="off"></label>' : '') +
      '<label>備考<span class="opt">任意</span><textarea name="note" rows="2" maxlength="1000">' + esc(v.note) + '</textarea></label>';
  }
  function openMenuForm(id, prefill) {
    const w = id ? S.data.menus.find((x) => x.id === id) : null;
    const v = w || Object.assign({ date: S.data.today, group: 'FW', positions: [], title: '', content: '', detail: '', note: '', video: '' }, prefill || {});
    const tpls = (S.data.templates || []);
    openSheet(w ? 'メニューを編集' : 'メニューを作成',
      '<form data-form="menu" class="form">' + (w ? '<input type="hidden" name="id" value="' + w.id + '">' : '') +
      (!w && tpls.length ? '<label>型から作る<span class="opt">任意</span><select data-act-change="tpl-fill"><option value="">使わない</option>' + tpls.map((t) => '<option value="' + t.id + '">' + esc(t.title) + (t.repeat.length ? '（' + repeatLabel(t) + '）' : '') + '</option>').join('') + '</select></label>' : '') +
      '<label>実施予定日<input type="date" name="date" value="' + v.date + '"' + (w && w.date < S.data.today ? ' readonly' : ' min="' + S.data.today + '"') + ' required></label>' +
      (w && w.date < S.data.today ? '<p class="hint">過ぎた日のメニューは、名前や内容だけ直せます（日付・対象を変えると、その日に記録の無い人が「実施していない」になるため）。</p>' : '') + // A-011
      menuFields(v, { focus: !w && !prefill }) +
      (w && w.templateId && !w.edited ? '<p class="hint">このメニューは繰り返しの型から作られています。ここで直すと、型を直してもこの日はそろわなくなります。</p>' : '') +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">' + (w ? '変更を保存' : 'メニューを登録') + '</button></div></form>');
    updateTargetHint(); updateExHint();
  }
  // 型（テンプレート）と繰り返し
  function vTemplates() {
    const d = S.data, today = d.today;
    const list = (d.templates || []).slice().sort((a, b) => ((b.repeat.length > 0) - (a.repeat.length > 0)) || (a.title < b.title ? -1 : 1));
    const edit = can('menu');
    let h = edit ? '<div class="toolbar"><button class="btn primary" data-act="tpl-new">' + icon('plus') + '型を作る</button>' + (can('archive') ? '<a class="btn" href="#archive">これまでのメニュー一覧</a>' : '') + '</div>' +
      '<p class="note is-top">よく使うメニューを「型」にしておくと、作るときに選ぶだけで入ります。曜日を選ぶと、その曜日のメニューを4週間先まで自動で作ります（先の分は毎日、自動で足されます）。</p>'
      : '<p class="note is-top">部で使っているメニューの型です。曜日が書いてある型は、その曜日のメニューとして出ます。</p>';
    if (!list.length) return h + emptyState('menu', 'まだ型がありません', edit ? 'メニューの「型にする」からも作れます。「自主トレのおすすめ」にした型は、部員みんなのメニュー画面に出ます。' : '主将・副主将が型を作ると、ここに出ます。');
    return h + '<ul class="menus">' + list.map((t) => {
      const next = d.menus.filter((w) => w.templateId === t.id && w.date >= today).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
      return '<li><button class="menu-card g-' + t.group + '" data-act="tpl-open" data-id="' + t.id + '"><span class="menu-top">' + targetChip(t) + '<b>' + esc(t.title) + '</b>' + vtagHtml(t) + '</span>' +
        '<span class="menu-body">' + esc(t.content.split('\n').slice(0, 3).join(' / ')) + '</span>' +
        '<span class="menu-foot">' + (t.repeat.length ? repeatLabel(t) + (next ? '・次は ' + mdw(next.date) : '') + (t.repeatTo ? '・' + md(t.repeatTo) + 'まで' : '') : '繰り返しなし') + (t.selfRec ? '<small>自主トレのおすすめ</small>' : '') + '</span></button></li>';
    }).join('') + '</ul>';
  }
  function openTemplate(id) {
    const t = (S.data.templates || []).find((x) => x.id === id);
    if (!t) return;
    openSheet('型：' + t.title,
      '<div class="detail"><p class="detail-meta">' + targetChip(t) + (t.repeat.length ? repeatLabel(t) : '繰り返しなし') + (t.repeatFrom || t.repeatTo ? '<small>' + (t.repeatFrom ? md(t.repeatFrom) : '') + '〜' + (t.repeatTo ? md(t.repeatTo) : '') + '</small>' : '') + '</p>' +
      (t.video ? '<p>' + videoLink(t.video) + '</p>' : '') +
      '<h3>トレーニング内容</h3>' + contentHtml(t.content) +
      (t.detail ? '<h3>回数・セット数・重量</h3><p class="pre">' + nl2br(t.detail) + '</p>' : '') +
      (t.note ? '<h3>備考</h3><p class="pre">' + nl2br(t.note) + '</p>' : '') +
      '<p class="note">作成：' + esc(nameOf(t.createdBy)) + '</p>' +
      (can('menu') ? '<div class="actions wrap"><button class="btn" data-act="tpl-use" data-id="' + t.id + '">この型でメニューを作る</button></div>' +
      '<div class="actions"><button class="btn danger" data-act="tpl-del" data-id="' + t.id + '">消す</button><button class="btn primary" data-act="tpl-edit" data-id="' + t.id + '">編集</button></div>' : '') + '</div>');
  }
  function openTemplateForm(id, prefill) {
    const t = id ? (S.data.templates || []).find((x) => x.id === id) : null;
    const v = t || Object.assign({ group: 'FW', positions: [], title: '', content: '', detail: '', note: '', video: '', repeat: [], repeatFrom: '', repeatTo: '' }, prefill || {});
    openSheet(t ? '型を編集' : '型を作る',
      '<form data-form="template" class="form">' + (t ? '<input type="hidden" name="id" value="' + t.id + '">' : '') +
      menuFields(v, { focus: !t && !prefill }) +
      '<fieldset><legend>繰り返す曜日<span class="opt">任意</span></legend><div class="radios wd">' +
      WD_MON.map((d) => '<label><input type="checkbox" name="repeat" value="' + d + '"' + (v.repeat.indexOf(d) >= 0 ? ' checked' : '') + '><span>' + WD[d] + '</span></label>').join('') + '</div>' +
      '<p class="hint">選ぶと、その曜日のメニューを今日から4週間先まで自動で作ります（先の分は毎日、自動で足されます）。選ばなければ、型として保存するだけです。</p>' +
      '<div class="two"><label>開始日<span class="opt">任意</span><input type="date" name="repeatFrom" value="' + esc(v.repeatFrom || '') + '"></label><label>終了日<span class="opt">任意</span><input type="date" name="repeatTo" value="' + esc(v.repeatTo || '') + '"></label></div></fieldset>' +
      '<label class="check"><input type="checkbox" name="selfRec"' + (v.selfRec ? ' checked' : '') + '><span>自主トレのおすすめとして、部員みんなに見せる<small>メニュー画面の上に出ます。メニューがない日や自主トレの人向け</small></span></label>' +
      (t ? '<p class="hint">保存すると、今日以降の繰り返しのメニュー（手で直していないもの）も、この内容にそろえます。曜日を外した日の分は消えます。</p>' : '') +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">' + (t ? '変更を保存' : '型を保存') + '</button></div></form>');
    updateTargetHint(); updateExHint();
  }
  function openCopy(id) {
    const w = S.data.menus.find((x) => x.id === id);
    if (!w) return;
    const today = S.data.today, start = L.weekStart(today);
    let cal = '<div class="mcal-w">' + ['月', '火', '水', '木', '金', '土', '日'].map((x) => '<span>' + x + '</span>').join('') + '</div><div class="mcal-g copycal">';
    let first = true;
    for (let i = 0; i < 42; i++) {
      const d = L.addDays(start, i);
      const past = d < today, same = d === w.date;
      if (past) { cal += '<span class="mday blank"></span>'; continue; }
      cal += '<label class="cday' + (same ? ' src' : '') + '"><input type="checkbox" name="dates" value="' + d + '"' + (same ? ' disabled' : '') + '><span><b>' + +d.slice(8, 10) + '</b>' + (d.slice(8, 10) === '01' || first ? '<small>' + +d.slice(5, 7) + '月</small>' : '') + '</span></label>';
      first = false;
    }
    cal += '</div>';
    openSheet('別の日にコピー',
      '<form data-form="copy" class="form"><input type="hidden" name="id" value="' + w.id + '"><p class="lead-line small">「' + esc(w.title) + '」（' + mdw(w.date) + '）を、選んだ日にコピーします。対象者はその日の設定で決まります。</p>' +
      '<div class="mcal">' + cal + '</div><p class="hint" id="copy-n">日付を選んでください（6週間先まで・複数可）</p>' +
      '<p class="form-err" hidden></p><div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">コピーする</button></div></form>');
  }
  // これまでのメニュー（引き継ぎ用）
  async function loadArchive() {
    try { const r = await api('menuArchive', {}); S.archive = { list: r.menus, q: (S.archive && S.archive.q) || '', by: (S.archive && S.archive.by) || '' }; }
    catch (e) { if (e && e.code === 'relogin') return; S.archive = { list: [], q: '', by: '', err: e.message }; }
    if (S.route.name === 'archive') render();
  }
  function archiveFiltered() {
    const a = S.archive, q = (a.q || '').trim().toLowerCase();
    return a.list.filter((w) => (!a.by || w.createdBy === a.by) && (!q || (w.title + '\n' + w.content + '\n' + w.detail + '\n' + w.note).toLowerCase().indexOf(q) >= 0));
  }
  function vArchive() {
    let h = '<div class="sub-h"><a class="ibtn" href="#menus" aria-label="戻る">' + icon('back') + '</a><h1>これまでのメニュー</h1></div>';
    if (!can('archive')) return h + '<p class="empty">これまでのメニューは、管理者・マネージャー・主将・副主将だけが見られます。</p>';
    if (!S.archive) { loadArchive(); return h + '<p class="empty">読み込み中…</p>'; }
    if (S.archive.err) return h + '<p class="empty">' + esc(S.archive.err) + '</p>';
    const a = S.archive;
    const authors = []; a.list.forEach((w) => { if (w.createdBy && authors.indexOf(w.createdBy) < 0) authors.push(w.createdBy); });
    h += '<p class="note is-top">主将・副主将の交代のときの引き継ぎ用です。これまでに作られたメニュー（' + a.list.length + '件）を全部見られます。いいメニューは「型にする」で次の人も使えます。</p>' +
      '<div class="fbar arch-f"><input type="search" class="search" data-act-input="arch-q" value="' + esc(a.q) + '" placeholder="メニュー名・種目で探す" aria-label="探す">' +
      '<select data-act-change="arch-by" aria-label="作った人"><option value="">作った人：全員</option>' + authors.map((id) => '<option value="' + id + '"' + (a.by === id ? ' selected' : '') + '>' + esc(nameOf(id) || id) + '</option>').join('') + '</select>' +
      '<button class="btn small" data-act="arch-csv">' + icon('copy') + '表（CSV）で保存</button></div>';
    return h + '<div id="arch-list">' + archiveList() + '</div>';
  }
  /** 絞りこんだ一覧だけ（文字を打つたびに画面全部を作り直すと、変換が途中で決まってしまう：2.34.0） */
  function archiveList() {
    const list = archiveFiltered();
    if (!list.length) return '<p class="empty">見つかりません。</p>';
    let last = '', h = '';
    list.slice(0, 300).forEach((w) => {
      const mo = w.date.slice(0, 7);
      if (mo !== last) { if (last) h += '</ul>'; h += '<h2 class="dayhead">' + ymLabel(w.date) + '</h2><ul class="arch">'; last = mo; }
      h += '<li><details><summary><span class="arch-d">' + mdw(w.date) + '</span>' + targetChip(w) + '<b>' + esc(w.title) + '</b><small>' + esc(nameOf(w.createdBy)) + '・対象' + w.targetCount + '人</small></summary>' +
        (w.video ? '<p>' + videoLink(w.video) + '</p>' : '') +
        '<p class="pre">' + nl2br(w.content) + '</p>' + (w.detail ? '<p class="pre sub">' + nl2br(w.detail) + '</p>' : '') + (w.note ? '<p class="pre sub">' + nl2br(w.note) + '</p>' : '') +
        (can('menu') ? '<div class="share-row"><button class="btn small" data-act="arch-tpl" data-id="' + w.id + '">型にする</button><button class="btn small" data-act="arch-new" data-id="' + w.id + '">これを元に作る</button></div>' : '') + '</details></li>';
    });
    h += '</ul>';
    if (list.length > 300) h += '<p class="note">先頭の300件だけ表示しています。探す・作った人で絞るか、CSVで全部を保存してください。</p>';
    return h;
  }
  function archiveCsv() {
    const rows = [['日付', '対象', 'メニュー名', 'トレーニング内容', '回数・セット数・重量', '備考', '動画リンク', '作った人', '対象人数']];
    archiveFiltered().forEach((w) => rows.push([w.date, w.positions.length ? w.positions.join('・') : MGROUP[w.group], w.title, w.content, w.detail, w.note, w.video, nameOf(w.createdBy), w.targetCount]));
    const csv = '﻿' + rows.map((r) => r.map((c) => { const x = String(c == null ? '' : c); return /[",\n\r]/.test(x) || /^[=+\-@]/.test(x) ? '"' + (/^[=+\-@]/.test(x) ? "'" : '') + x.replace(/"/g, '""') + '"' : x; }).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    const el = document.createElement('a'); el.href = url; el.download = 'kintore-menus-' + S.data.today + '.csv'; document.body.appendChild(el); el.click(); el.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function previewTargets(group, poss, date) {
    return S.data.members.filter((m) => L.inRoster(m, date) && m.mode === 'leader' &&
      (poss.length ? poss.some((p) => L.hasPosition(m, p)) : (group === 'ALL' || m.group === group))).length;
  }
  function posPicker(name, selected, opt) {
    opt = opt || {};
    return '<div class="pospick">' + ['FW', 'BK'].map((g) => '<div class="pospick-row"><span class="pospick-g">' + g + '</span>' +
      positions().filter((p) => p.group === g).map((p) => '<label class="pchip-l"><input type="' + (opt.single ? 'radio' : 'checkbox') + '" name="' + name + '" value="' + esc(p.code) + '"' + (selected.indexOf(p.code) >= 0 ? ' checked' : '') + '><span class="pchip g-' + g + '">' + esc(p.code) + '</span></label>').join('') +
      '</div>').join('') + (opt.single ? '<div class="pospick-row"><label class="pchip-l"><input type="radio" name="' + name + '" value=""' + (!selected.length ? ' checked' : '') + '><span class="pchip">未設定</span></label></div>' : '') + '</div>';
  }
  function menuFormValues(f) {
    const poss = $$('input[name="positions"]:checked', f).map((x) => x.value);
    const gEl = $('input[name="group"]:checked', f);
    return { poss: poss, group: gEl ? gEl.value : 'ALL' };
  }
  function updateTargetHint() {
    const f = $('#sheet-root form[data-form="menu"]') || $('#sheet-root form[data-form="template"]');
    if (!f) return;
    const v = menuFormValues(f), dt = f.date ? f.date.value : S.data.today;
    if (!L.isDate(dt)) return;
    const n = previewTargets(v.group, v.poss, dt);
    $('#tgt-hint').textContent = '対象：' + (v.poss.length ? v.poss.join('・') : MGROUP[v.group]) + 'のメニュー参加者 ' + n + '人（自主トレの人は入りません）';
  }

  // ===== src/app/14-record.js：実施記録（1日・1週間）・記録の下書き =====
  // ---------- 実施記録（管理者・マネージャー） ----------
  function recRows() {
    const d = S.data, date = S.rec.date;
    const tgt = S.idx.tgt[date] || {};
    const rows = [];
    d.members.forEach((m) => {
      const r = L.getRec(S.idx, m.id, date);
      if (!r && !L.inRoster(m, date)) return;
      const saved = !!(r && r.s === 1);
      const isT = (r && r.t === 1) || !!tgt[m.id];
      const raw = d.records.find((x) => x[0] === m.id && x[1] === date) || [];
      const vid = saved && liveClip(m.id, date); // 動画でついた「実施した」（外すときは動画を取り消す）
      const locked = vid || (!!r && me().perm === 'manager' && raw[5] !== me().id);
      rows.push({ m: m, saved: saved, sec: isT ? 0 : (m.mode === 'self' ? 1 : 2), locked: locked, vid: vid, by: r ? r.by : '' });
    });
    const ord = recOrder(rows.map((x) => x.m), date);
    rows.sort((a, b) => (a.sec - b.sec) || (ord[a.m.id] - ord[b.m.id]));
    return rows;
  }
  const REC_SORTS = [['pos', 'ポジション'], ['grade', '学年'], ['name', '名前'], ['recent', '最近やった順']];
  /** 記録画面の並び順。recent は、その日までに最後に「実施した」日が新しい順 */
  function recOrder(list, date) {
    let arr;
    if (S.recSort === 'grade') {
      const gi = (g) => { const i = GRADES.indexOf(g || ''); return i < 0 ? 99 : i; };
      const base = sortMembers(list);
      arr = base.slice().sort((a, b) => (gi(a.grade) - gi(b.grade)) || (base.indexOf(a) - base.indexOf(b)));
    } else if (S.recSort === 'name') {
      arr = list.slice().sort((a, b) => a.name.localeCompare(b.name, 'ja'));
    } else if (S.recSort === 'recent') {
      const last = {};
      (S.data.records || []).forEach((r) => { if (+r[2] === 1 && r[1] <= date && (!last[r[0]] || last[r[0]] < r[1])) last[r[0]] = r[1]; });
      const base = sortMembers(list);
      arr = base.slice().sort((a, b) => ((last[b.id] || '') < (last[a.id] || '') ? -1 : (last[b.id] || '') > (last[a.id] || '') ? 1 : 0) || (base.indexOf(a) - base.indexOf(b)));
    } else arr = sortMembers(list);
    const o = {};
    arr.forEach((m, i) => { o[m.id] = i; });
    return o;
  }
  const recCur = (row) => (S.rec.edits[row.m.id] !== undefined ? S.rec.edits[row.m.id] : row.saved);
  function recVisible(row) {
    if (S.rec.position) return L.hasPosition(row.m, S.rec.position);
    return S.rec.group === 'ALL' || row.m.group === S.rec.group;
  }
  function recChanges() {
    const rows = recRows();
    const add = [], del = [];
    rows.forEach((r) => {
      const e = S.rec.edits[r.m.id];
      if (e === undefined || e === r.saved) return;
      (e ? add : del).push(r);
    });
    return { add: add, del: del, rows: rows };
  }
  function recRowHtml(row) {
    const cur = recCur(row), changed = cur !== row.saved, m = row.m;
    return '<li class="rec-row' + (cur ? ' on' : '') + (changed ? ' changed' : '') + (row.locked ? ' locked' : '') + '" data-id="' + m.id + '">' +
      '<span class="rec-pos g-' + (m.group || 'X') + '">' + esc(m.position || m.group || '－') + '</span>' +
      '<div class="rec-n"><b>' + esc(m.name) + (L.exemptOn(S.idx, m.id, S.rec.date) ? '<span class="ex-tag">免除</span>' : '') + '</b><small>' + (m.grade ? esc(m.grade) : '') +
      (changed ? '・<em>未保存</em>' : row.vid ? '・動画で記録' : (row.saved && row.by ? '・記録：' + esc(nameOf(row.by)) : '')) +
      (can('admin') && row.saved && !changed && !row.vid ? '・<button class="textbtn" data-act="rec-del" data-id="' + m.id + '">取り消す</button>' : '') + '</small></div>' +
      (row.locked
        ? '<div class="rec-lock" title="' + (row.vid ? (row.m.id === me().id ? '自分の動画でついた記録です。外すときは、ほかの幹部にその日の動画を取り消してもらいます' : '動画でついた記録です。外すときは、その日の動画を開いて「取り消す」を押します') : 'ほかのマネージャーがつけた記録です') + '">' + icon(row.vid ? 'cam' : 'lock') + '<span>実施した</span></div>'
        : '<button class="rec-btn" data-act="rec-toggle" data-id="' + m.id + '" aria-pressed="' + cur + '">' + icon('check') + '<span>実施した</span></button>') +
      '</li>';
  }
  function recBarHtml() {
    const ch = recChanges();
    const vis = ch.rows;
    const on = vis.filter((r) => recCur(r)).length;
    const tg = vis.filter((r) => r.sec === 0);
    const n = ch.add.length + ch.del.length;
    return '<div class="rec-sum"><span class="s-on">' + icon('check') + '<b class="num">' + on + '</b>人</span>' +
      (tg.length ? '<span class="s-t">対象 ' + tg.filter((r) => recCur(r)).length + '/' + tg.length + '</span>' : '') + '</div>' +
      '<button class="btn primary" data-act="rec-confirm"' + (n ? '' : ' disabled') + '>' + (n ? '保存する（' + n + '件）' : '変更なし') + '</button>';
  }
  function vRecord() {
    if (!can('mark') && !me() && navHint() && S.loading) return '<p class="empty">読み込んでいます…</p>'; // 開き直した直後（B-011）
    if (!can('mark')) return loginAll() ? '<p class="empty">実施記録を手でつけられるのは、管理者だけです。<br>選手は「撮る」で動画を送ると、自動で「実施した」になります。</p>' : '<p class="empty">実施記録をつけられるのは、管理者とマネージャーです。<br><button class="btn primary" data-act="login">ログイン</button></p>';
    const d = S.data, today = d.today;
    if (!S.rec.date) S.rec.date = today;
    const date = S.rec.date;
    const menus = S.idx.menusByDate[date] || [];
    const rows = recRows();
    let h = '<div class="rec-date"><button class="ibtn" data-act="rec-day" data-v="-1" aria-label="前の日">' + icon('back') + '</button>' +
      '<label class="rec-pick"><span>' + mdw(date) + (date === today ? '<small>今日</small>' : '') + '</span><input type="date" data-act-change="rec-date" value="' + date + '" max="' + today + '" aria-label="記録する日付"></label>' +
      '<button class="ibtn" data-act="rec-day" data-v="1" aria-label="次の日"' + (date >= today ? ' disabled' : '') + '>' + icon('next') + '</button></div>';
    h += '<div class="rec-menus">' + (menus.length
      ? menus.map((w) => '<button class="mini-menu" data-act="menu-open" data-id="' + w.id + '">' + targetChip(w) + esc(w.title) + '<small>対象' + w.targets.length + '人</small></button>').join('')
      : '<span>この日のメニューはありません。自主トレの実施を記録できます。</span>') + '</div>';
    // 上は2段：絞り込み＋「その他」（1週間まとめて・取り消した記録）／並び順
    h += '<div class="fbar rec-fbar">' + filterBar(S.rec.group, 'r').replace(/^<div class="fbar">|<\/div>$/g, '') +
      '<button class="btn small rec-more" data-act="rec-more" aria-haspopup="dialog">' + icon('more') + 'その他</button></div>' +
      '<div class="fbar"><div class="seg small" role="group" aria-label="並び順">' + REC_SORTS.map((x) => '<button data-act="rec-sort" data-v="' + x[0] + '" aria-pressed="' + (S.recSort === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div>';
    if (!rows.length) return h + emptyState('people', 'この日に記録できる部員がいません', '部員の在籍期間（開始日・退部日）を確認してください。');
    const secName = ['メニューの対象者', '自主トレの人', 'メニュー参加（この日は対象メニューなし）'];
    let sec = -1, shown = 0;
    rows.forEach((r) => {
      if (!recVisible(r)) return;
      if (r.sec !== sec) {
        if (sec >= 0) h += '</ul>';
        sec = r.sec;
        h += '<h2 class="rec-sec">' + secName[sec] + '<span>' + rows.filter((x) => x.sec === sec && recVisible(x)).length + '人</span></h2><ul class="rec-list">';
      }
      h += recRowHtml(r); shown++;
    });
    if (sec >= 0) h += '</ul>';
    if (!shown) h += '<p class="empty">絞り込みに合う部員がいません。</p>';
    h += '<p class="note">やった人の「実施した」を押すだけです。押していない人は「実施していない」になります（メニューの対象日だけ。翌日から集計に入ります）。もう一度押すと取り消せます。</p>' +
      '<div class="rec-bar" id="rec-bar">' + recBarHtml() + '</div>';
    return h;
  }
  // ---------- 1週間まとめて記録・修正（表） ----------
  function weekGrid() {
    const d = S.data, today = d.today, W = S.weekEd, ws = W.ws;
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => L.addDays(ws, i));
    const recOf = (id, dt) => d.records.find((x) => x[0] === id && x[1] === dt);
    const members = sortMembers(d.members.filter((m) => m.player && days.some((dt) => L.inRoster(m, dt) || recOf(m.id, dt))))
      .filter((m) => (S.rec.position ? L.hasPosition(m, S.rec.position) : S.rec.group === 'ALL' || m.group === S.rec.group));
    const n = Object.keys(W.edits).length;
    let h = '<div class="wk-nav"><button class="ibtn" data-act="week-move" data-v="-1" aria-label="前の週">' + icon('back') + '</button><b>' + mdw(ws) + '〜' + mdw(days[6]) + '</b>' +
      '<button class="ibtn" data-act="week-move" data-v="1" aria-label="次の週"' + (L.addDays(ws, 7) > today ? ' disabled' : '') + '>' + icon('next') + '</button></div>' +
      '<p class="hint">マスを押すと「実施した」⇔「なし」が切り替わります。保存するまで反映しません。' + (me().perm === 'manager' ? 'ほかの人が入れた記録（' + icon('lock') + '）は管理者だけが取り消せます。' : '') + '</p>' +
      '<div class="wk-wrap"><table class="wk"><thead><tr><th>名前</th>' + days.map((dt) => '<th class="' + (dt === today ? 'today' : '') + (dt > today ? ' fut' : '') + '"><small>' + WD[L.dow(dt)] + '</small>' + +dt.slice(8) + '</th>').join('') + '<th>計</th></tr></thead><tbody>';
    members.forEach((m) => {
      let total = 0;
      h += '<tr><th><b>' + esc(m.name) + '</b><small>' + esc(m.position || m.group || '') + '</small></th>';
      days.forEach((dt) => {
        const r = recOf(m.id, dt), saved = !!(r && +r[2] === 1), k = m.id + '|' + dt;
        const cur = W.edits[k] !== undefined ? W.edits[k] : saved;
        if (cur) total++;
        const off = dt > today || (!r && !L.inRoster(m, dt));
        const vid = saved && liveClip(m.id, dt); // 動画でついた「実施した」は、動画を取り消して外す
        const locked = vid || (saved && me().perm === 'manager' && r[5] !== me().id);
        const ex = L.exemptOn(S.idx, m.id, dt);
        h += '<td>' + (off ? '<span class="wk-off"></span>' : locked ? '<span class="wk-c on locked" title="' + (vid ? '動画でついた記録' : 'ほかの人の記録') + '">' + icon(vid ? 'cam' : 'lock') + '</span>'
          : '<button class="wk-c' + (cur ? ' on' : '') + (cur !== saved ? ' changed' : '') + (ex ? ' ex' : '') + '" data-act="week-cell" data-k="' + esc(k) + '" aria-pressed="' + cur + '" aria-label="' + esc(m.name) + ' ' + mdw(dt) + (ex ? '（免除）' : '') + '">' + (cur ? icon('check') : ex ? '免' : '') + '</button>') + '</td>';
      });
      const nd = L.weekNeed(S.idx, m, ws, goal()).need;
      h += '<td class="wk-t' + (nd && total >= nd ? ' ok' : '') + '"><b class="num">' + total + '</b></td></tr>';
    });
    if (!members.length) h += '<tr><td colspan="9">' + emptyState('people', '表示できる部員がいません', '絞り込みを確かめてください。') + '</td></tr>';
    h += '</tbody></table></div><p class="form-err" hidden></p>' +
      '<div class="actions sticky"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" data-act="week-save"' + (n ? '' : ' disabled') + '>' + (n ? '保存する（' + n + '件）' : '変更なし') + '</button></div>';
    return h;
  }
  function openWeek(ws) {
    S.weekEd = { ws: ws, edits: {} };
    openSheet('1週間まとめて記録', '<div class="wkbox">' + weekGrid() + '</div>', { wide: true });
  }
  function refreshWeek() { const b = $('#sheet-root .wkbox'); if (b) b.innerHTML = weekGrid(); }
  /** 保存の前後で、週の目標に届いた人（紙吹雪とお知らせ用） */
  function goalHitters(beforeIdx, afterIdx, weeks) {
    const out = [];
    S.data.members.filter((m) => m.player && m.active).forEach((m) => {
      weeks.forEach((ws) => {
        const nd = L.weekNeed(afterIdx, m, ws, goal()).need;
        if (nd && L.weekCount(beforeIdx, m, ws) < nd && L.weekCount(afterIdx, m, ws) >= nd && out.indexOf(m.name) < 0) out.push(m.name);
      });
    });
    return out;
  }
  function recRefreshRow(id) {
    const row = recRows().find((r) => r.m.id === id);
    const li = $('.rec-row[data-id="' + id + '"]');
    if (row && li) li.outerHTML = recRowHtml(row);
    const bar = $('#rec-bar');
    if (bar) bar.innerHTML = recBarHtml();
  }
  function recDirty() { const c = recChanges(); return c.add.length + c.del.length > 0; }
  function recLeaveOk() {
    if (!S.rec.date || !S.idx || !can('mark') || !recDirty()) return true;
    if (confirm('保存していない記録があります。保存しないで移動しますか？')) { S.rec.edits = {}; saveRecDraft(); return true; }
    return false;
  }
  // ---- 記録の下書き：押した分を端末に残す（スマホがアプリを閉じても消えない）。保存できたら消す ----
  function recDraft() {
    const d = store.get('recDraft', null), m = me();
    if (!d || !m || d.by !== m.id || !d.edits || !Object.keys(d.edits).length || Date.now() - (d.at || 0) > 7 * 86400000) return null;
    return d;
  }
  function saveRecDraft() {
    const m = me();
    if (m && S.rec.date && Object.keys(S.rec.edits).length) store.set('recDraft', { date: S.rec.date, edits: S.rec.edits, by: m.id, at: Date.now() });
    else store.del('recDraft');
  }
  function draftBanner() {
    if (!S.idx || !can('mark')) return '';
    const d = recDraft();
    if (!d) return '';
    if (S.rec.date === d.date && Object.keys(S.rec.edits).length) return ''; // いま開いている
    const n = Object.keys(d.edits).length;
    return '<div class="banner warn draft" role="status">' + icon('alert') + '<span>保存していない記録があります（' + mdw(d.date) + '・' + n + '人分）</span>' +
      '<button class="btn small primary" data-act="draft-resume">続ける</button><button class="btn small" data-act="draft-drop">捨てる</button></div>';
  }
  function openRecConfirm() {
    const ch = recChanges(), date = S.rec.date;
    const tgOff = ch.rows.filter((r) => r.sec === 0 && !recCur(r));
    const li = (r) => '<li><b>' + esc(r.m.name) + '</b><span>' + esc(r.m.position || r.m.group || '') + '</span></li>';
    openSheet(mdw(date) + ' の記録を保存',
      '<div class="confirm">' +
      (ch.add.length ? '<h3>「実施した」にする（' + ch.add.length + '人）</h3><ul class="clist">' + ch.add.map(li).join('') + '</ul>' : '') +
      (ch.del.length ? '<h3>取り消す（' + ch.del.length + '人）</h3><ul class="clist">' + ch.del.map(li).join('') + '</ul>' : '') +
      (tgOff.length ? '<p class="note">メニュー対象で押していない人：' + tgOff.length + '人（' + (date < S.data.today ? 'この日は「実施していない」になります' : '明日から「実施していない」になります') + '）</p>' : '') +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button class="btn" data-act="sheet-close">戻って直す</button><button class="btn primary" data-act="rec-save">この内容で保存</button></div></div>');
  }

  // ===== src/app/15-settings.js：設定 =====
  // ---------- 設定 ----------
  function vSettings() {
    const m = me();
    let h = '';
    if (can('admin') && (S.data.pinRequests || []).length) {
      h += '<section class="block warnbox"><div class="block-h"><h2>暗証番号の再発行の依頼</h2><span class="count">' + S.data.pinRequests.length + '件</span></div><ul class="exlist">' +
        S.data.pinRequests.map((x) => '<li><span class="ex-d">' + esc(x.at.slice(5, 16).replace('-', '/')) + '</span><span class="ex-r"><b>' + esc(x.name) + '</b><small>' + PERM[x.perm] + '</small></span>' +
          '<span class="pr-a"><button class="btn small primary" data-act="pin-reset" data-id="' + x.id + '">発行</button><button class="textbtn" data-act="pinreq-close" data-id="' + x.id + '">閉じる</button></span></li>').join('') + '</ul>' +
        '<p class="note">「発行」で新しい暗証番号が出ます。本人に直接伝えてください。心当たりのない依頼は「閉じる」。</p></section>';
    }
    // 1. 管理者メニュー（2つに分ける）。2.33.0：下のほうにあったので、管理者にはいちばん上に出す。届いた要望・不具合を先頭に
    if (can('admin')) {
      h += '<section class="block"><div class="block-h"><h2>管理者メニュー</h2></div><h3 class="sub3">部員と記録</h3><ul class="links">' +
        '<li><a href="#feedback">要望・不具合' + (S.data.feedbackOpen ? '<span class="badge-n">' + S.data.feedbackOpen + '</span>' : '') + '<small>部員から届いたもの。対応したら「対応済み」に</small></a></li>' +
        '<li><a href="#members">部員の追加・編集・権限<small>ポジション・取り組み方の設定は「まとめて編集」が便利です</small></a></li>' +
        '<li><button data-act="perms-open">役職をまとめて付け替え<small>' + (loginAll() ? '管理者の付け替え（主将・副主将・マネージャーは会計アプリの名簿の役割で決まります）。新しく管理者にした人だけ、最初の暗証番号を発行します' : '新年度の主将・副主将・マネージャーの交代。新しい人の暗証番号もまとめて発行します') + '</small></button></li>' +
        '<li><button data-act="trash-open">取り消した記録<small>まちがえて取り消した「実施した」を戻せます</small></button></li>' +
        (loginAll() ? '<li><button data-act="regs-open">部員の登録<small>だれが登録したか。本人ではない登録は消せます</small></button></li>' +
          '<li><button data-act="guests-open">見るだけの人<small>監督・コーチ・OB など。' + (S.data.guests || []).length + '人</small></button></li>' : '') +
        '<li><a href="#logs">操作履歴<small>だれが・いつ・何を変えたか。画面のエラーも自動で残ります。1年より前の分はスプレッドシートの別のシートへ移します</small></a></li>' +
        backupItem() +
        '</ul><h3 class="sub3">部のルール</h3><ul class="links">' +
        '<li><button data-act="goal-open">週の目標回数（マスト）<small>いまは週' + goal() + '回以上' + goalPlans().map((x) => '・' + mdw(x.from) + 'の週から週' + x.goal + '回（予定）').join('') + '</small></button></li>' +
        (can('admin') && loginAll() ? '<li><button data-act="ai-settings-open">AI（Gemini）<small>' + (S.data.ai ? 'オン：部員が「AIに聞く」を使えます' : 'オフ（キーの登録とオンにするのはここ）') + '</small></button></li>' : '') +
        (can('admin') ? '<li><button data-act="countfrom-open">集計を始める日<small>' + (S.data.countFrom ? mdw(S.data.countFrom) + 'から数えています' : 'はじめの記録から数えています') + '</small></button></li>' : '') +
        '<li><button data-act="offs-open">部全体のオフ期間<small>試験期間・合宿など、全員の目標をなしにする期間</small></button></li>' +
        '<li><button data-act="lifts-open">重さの目安<small>ベンチプレス・スクワット・デッドリフトは ExRx の基準。ほかの種目：' + esc(wkOwnLifts().map((x) => x.name + '×' + x.ratio).join('・') || 'なし') + '</small></button></li>' +
(loginAll() ? '' :         '<li><button data-act="viewlock">閲覧の合言葉<small>' + (S.data.viewLock ? '設定中：合言葉を知っている人だけ見られます' : '未設定：URLを知っていればだれでも見られます') + '</small></button></li>') +
        '</ul></section>';
    }
    const players = sortMembers(S.data.members.filter((x) => x.active && x.player));
    // 2. 自分の名前・見やすさ（この端末だけ）
    h += '<section class="block"><div class="block-h"><h2>' + (loginAll() ? '見やすさ' : '自分の名前・見やすさ') + '</h2><span class="count">この端末だけ</span></div>' +
      (loginAll() ? '' : '<label class="prefrow form"><span>自分の名前<small>ホームに「わたし」（今週あと何回・届いた応援）が出ます。応援を送るときの名前・通知にも使います</small></span>' +
      '<select data-act-change="pref-self"><option value="">選ばない</option>' + players.map((x) => '<option value="' + x.id + '"' + (PREF.self === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></label>') +
      '<div class="prefrow stack"><span>画面の明るさ</span><div class="seg small" role="group" aria-label="画面の明るさ">' +
      [['light', 'ライト'], ['dark', 'ダーク'], ['auto', 'スマホに<wbr>合わせる']].map((x) => '<button data-act="pref-theme" data-v="' + x[0] + '" aria-pressed="' + (PREF.theme === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div>' +
      '<div class="prefrow stack"><span>文字の大きさ</span><div class="seg small" role="group" aria-label="文字の大きさ">' +
      SIZES.map((x) => '<button data-act="pref-size" data-v="' + x[0] + '" aria-pressed="' + (PREF.size === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div></section>';
    // （テスト環境だけ）送った時間の内訳
    h += timesBlock();
    // 3. 通知・ホーム画面のアプリ
    h += pushBlock() + (isStandalone() ? '' : installBlock());
    // 4. ログイン（幹部。全員ログインのときは全員）
    h += '<section class="block"><div class="block-h"><h2>ログイン</h2><span class="count">' + (loginAll() ? 'ログイン中' : '管理者・マネージャー・主将・副主将') + '</span></div>';
    if (m) h += '<p class="acct"><b>' + esc(m.name) + '</b><span class="chip role">' + permLabel(memberById(m.id) || m) + '</span></p>' +
      '<div class="toolbar"><button class="btn" data-act="pin-change">暗証番号を変更</button>' + (STAFF_P[m.perm] || loginAll() ? '<button class="btn" data-act="sessions-open">ログインしている端末</button>' : '') + '<button class="btn" data-act="logout">ログアウト</button></div>' +
      (loginAll() ? '<p class="note">アプリを開くたびに、ログインの期限が半年のびます。iPhone はホーム画面に追加したアプリで使ってください（Safari とは別のログインです）。</p>' : '');
    else h += '<p class="lead-line small">見るだけならログインは不要です。記録やメニューを入力する人だけログインしてください。</p>' +
      '<div class="toolbar"><button class="btn primary" data-act="login">ログイン</button></div>';
    h += '</section>';
    // 5. サポート
    h += '<section class="block" id="feedback"><div class="block-h"><h2>サポート</h2></div><ul class="links">' +
      '<li><a href="#help">' + icon('help') + '使い方ガイド<small>' + howtoLen() + 'の動画と、立場ごとの使い方</small></a></li>' +
      (newsAny() ? '<li><button data-act="news-open">' + icon('star') + 'アップデート情報<small>最新 ' + esc(newsLatest().ver) + '</small></button></li>' : '') +
      '<li><button data-act="guide">' + icon('play') + '使い方の案内をもう一度<small>はじめて開いたときの紹介と、実際の画面を見ながらの案内（1分）</small></button></li>' +
      '<li><button data-act="fb-open">' + icon('send') + '要望・不具合を送る<small>「こうしてほしい」「ここがおかしい」を管理者に' + (loginAll() ? '' : '。ログインはいりません') + '</small></button></li></ul></section>';
    h +=
      '<p class="ver">KURFC 筋トレ管理 v' + VERSION + (S.data.version ? '（サーバー v' + esc(S.data.version) + '）' : '') + '</p>';
    return h;
  }
  async function openSessions() {
    openSheet('ログインしている端末', '<p class="empty small">読み込み中…</p>');
    try {
      const r = await api('sessions', {});
      const list = r.sessions;
      openSheet('ログインしている端末',
        '<p class="lead-line small">' + esc(me().name) + ' さんでログインしている端末です。心当たりのない端末や、なくしたスマホはログアウトさせてください。</p>' +
        '<ul class="exlist sess">' + list.map((x) => '<li><span class="ex-r"><b>' + esc(x.device || '名前のない端末') + (x.current ? '<small class="ex-st s-now">この端末</small>' : '') + '</b><small>ログイン ' + esc(x.createdAt.slice(0, 16).replace(/-/g, '/')) + '</small></span>' +
          (x.current ? '<span></span>' : '<button class="btn small" data-act="sess-out" data-k="' + esc(x.key) + '">ログアウト</button>') + '</li>').join('') + '</ul>' +
        (list.length > 1 ? '<div class="actions"><button class="btn danger" data-act="sess-out" data-k="others">この端末以外をすべてログアウト</button></div>' : '<p class="note">この端末だけです。</p>') +
        '<p class="note">暗証番号を変えると、ほかの端末は自動でログアウトします。</p>');
    } catch (e) { openSheet('ログインしている端末', '<p class="form-err">' + esc(e.message) + '</p>'); }
  }
  function openPerms() {
    const list = S.data.members.filter((m) => m.active);
    const rank = { admin: 0, captain: 1, leader: 2, manager: 3, member: 4 };
    const sorted = sortMembers(list).sort((a, b) => rank[a.perm] - rank[b.perm]);
    openSheet('役職をまとめて付け替え',
      '<form data-form="perms" class="form"><p class="lead-line small">主将・副主将・マネージャーは、会計アプリの名簿の役割で決まります（交代は名簿の役割を変えます）。ここでは管理者だけを付け替えます。変えた人だけ保存します。</p>' +
      '<p class="hint">' + (loginAll() ? '新しく管理者にした人で、まだ登録していない人には、最初の暗証番号を発行して次の画面に出します。もう自分で登録している人は、今の暗証番号のままです（管理者を付け外しした人は、いったんログアウトされます）。' : '新しくログインする人（一般部員から変えた人）には、最初の暗証番号をまとめて発行して、次の画面に出します。一般部員に戻した人はログインできなくなります。') + '自分自身はここでは変えられません。</p>' +
      '<ul class="pm-list">' + sorted.map((m) => '<li class="pm-top"><span><b>' + esc(m.name) + '</b><small>' + esc(m.grade || '') + (m.player ? '・' + esc(m.position || m.group || '') : '・' + esc(m.clubRole)) + (m.perm !== 'admin' && m.perm !== 'member' ? (!m.player && PERM[m.perm] === m.clubRole ? '' : '・' + esc(PERM[m.perm])) + '（名簿の役割）' : '') + '</small></span>' +
        '<select name="p_' + m.id + '" data-cur="' + (m.perm === 'admin' ? 'admin' : 'member') + '" aria-label="' + esc(m.name) + 'を管理者にするか"' + (m.id === me().id ? ' disabled' : '') + '>' +
        ['member', 'admin'].map((r) => '<option value="' + r + '"' + ((m.perm === 'admin' ? 'admin' : 'member') === r ? ' selected' : '') + '>' + (r === 'admin' ? '管理者' : '管理者でない') + '</option>').join('') + '</select></li>').join('') + '</ul>' +
      '<p class="form-err" hidden></p><div class="actions sticky"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">変更を保存</button></div></form>', { wide: true });
  }
  async function openTrash() {
    openSheet('取り消した記録', '<p class="empty small">読み込み中…</p>');
    try {
      const r = await api('trash', {});
      const mine = me();
      openSheet('取り消した記録',
        '<p class="lead-line small">「実施した」を取り消した記録です（新しい順・最大200件）。まちがえて取り消したものは「戻す」で元に戻せます。' + (mine.perm === 'manager' ? 'マネージャーは自分が取り消したものだけ戻せます。' : '') + '</p>' +
        (r.trash.length ? '<ul class="exlist">' + r.trash.map((x) => '<li><span class="ex-d">' + mdw(x.date) + '</span><span class="ex-r"><b>' + esc(x.name) + '</b><small>' + esc(x.removedByName) + 'が ' + esc(x.removedAt.slice(5, 16).replace('-', '/')) + ' に取り消し</small></span>' +
          ((mine.perm === 'admin' || x.removedBy === mine.id) ? '<button class="btn small" data-act="trash-restore" data-id="' + x.id + '">戻す</button>' : '<span></span>') + '</li>').join('') + '</ul>' : '<p class="empty small">取り消した記録はありません。</p>'));
    } catch (e) { openSheet('取り消した記録', '<p class="form-err">' + esc(e.message) + '</p>'); }
  }
  function openPinRequest() {
    // 全員ログイン版：ログイン画面で選んだ名前で頼む（名前の一覧は出さない。C-001）
    if (loginAll()) {
      const ppl = (S.data && S.data.people) || [], sel = ppl.find((x) => x.id === S.loginId);
      if (!sel) return;
      if (ppl.filter((x) => x.admin).length <= 1) {
        openSheet('暗証番号を忘れたとき', '<p class="lead-line small">管理者が ' + esc(sel.name) + ' さん1人だけなので、アプリからは頼めません。</p>' +
          '<p class="hint">部のスプレッドシート（KURFC 筋トレ管理アプリ（データ））のメニュー<b>「筋トレ管理」→「管理者を登録／暗証番号を出し直す」</b>で、新しい暗証番号を出してください。</p>' +
          '<div class="actions"><button class="btn primary" data-act="sheet-close">閉じる</button></div>');
        return;
      }
      openSheet('暗証番号を忘れたとき',
        '<form data-form="pinreq" class="form"><input type="hidden" name="memberId" value="' + esc(sel.id) + '"><p class="lead-line small"><b>' + esc(sel.name) + '</b> さんの暗証番号の出し直しを、ほかの管理者に頼みます。新しい暗証番号を出してもらったら、直接教えてもらってください。</p>' +
        '<p class="form-err" hidden></p><div class="actions"><button type="button" class="btn" data-act="sheet-close">戻る</button><button class="btn primary" type="submit">依頼を送る</button></div></form>');
      return;
    }
    const staff = (S.data && S.data.staff) || [];
    openSheet('暗証番号を忘れたとき',
      '<form data-form="pinreq" class="form"><p class="lead-line small">管理者に、暗証番号の出し直しを頼みます。新しい暗証番号を出してもらったら、直接教えてもらってください。</p>' +
      '<label>名前<select name="memberId" required><option value="">選んでください</option>' + staff.map((x) => '<option value="' + x.id + '">' + esc(x.name) + '（' + permLabel(memberById(x.id) || x) + '）</option>').join('') + '</select></label>' +
      '<p class="form-err" hidden></p><div class="actions"><button type="button" class="btn" data-act="' + (loginAll() ? 'sheet-close' : 'login') + '">戻る</button><button class="btn primary" type="submit">依頼を送る</button></div></form>');
  }

  // ===== src/app/16-workout.js：やったメニュー（任意の種目・重さ・回数・セット・自己ベスト・履歴のワンタップ・下書き・セットごと・総負荷量） =====
  // ---------- やったメニュー（トレーニング内容。任意） ----------
  // 選手が自分で、その日にやった種目・重さ・回数・セットを残す（入れなくても「実施した」は動画だけで付く）。
  // 見られるのは本人と幹部（管理者・マネージャー・主将・副主将）だけ。サーバーの workouts／saveWorkout（1人1日1行・上書き）
  // データの形（サーバーと同じ）：items＝[{n, w, r, s}] の「行」。2.29.0 からは1セット＝1行（s=1）で書く。
  //   同じ種目が続く行を1つの種目として扱う（入力画面では種目のカードにまとめる）。前の版の「80kg×5回×3セット（s=3）」もそのまま読める
  S.wk = {}; // 部員ID → [{d, items:[{n,w,r,s}], note, at}]（新しい順）。'loading' は読み込み中
  S.wkErr = {};
  S.wkVolMode = 'day'; // 総負荷量のグラフ：day（日ごと）／week（週ごと）
  const WK_PAST = 60, WK_MAX = 100, WK_MAX_EX = 30, WK_SPLIT_MAX = 20; // 行（セット）は100まで・種目は30まで（サーバーと同じ）
  const wkCanSee = (mid) => { const m = me(); return !!m && m.perm !== 'guest' && (m.id === mid || can('anyStaff')); };
  const WKP = {}; // 部員ID → 読み込み中の分。もう一度頼まれたら、終わるのを一緒に待つ（2.34.0。前は「読み込めませんでした」になった）
  function loadWk(mid, force) {
    if (WKP[mid]) return force ? WKP[mid].then(() => loadWk(mid, true)) : WKP[mid];
    if (!force && Array.isArray(S.wk[mid])) return Promise.resolve(S.wk[mid]);
    const p = loadWk1(mid).finally(() => { if (WKP[mid] === p) delete WKP[mid]; });
    WKP[mid] = p;
    return p;
  }
  async function loadWk1(mid) {
    S.wk[mid] = 'loading'; delete S.wkErr[mid];
    try {
      let n, r;
      do { n = wkWrote; r = await api('workouts', { memberId: mid }); } while (wkWrote !== n); // 読んでいる間に自分の分を保存していたら、読み直す（保存した分が入っていない一覧を使わない）
      S.wk[mid] = r.workouts || []; wkNoteToday();
    } catch (e) {
      if (e && e.code === 'relogin') return null; // 待っている間にログインが変わった（2.32.0-t20）：前の人の分は、もう片づけてある（forgetSeen）
      delete S.wk[mid]; S.wkErr[mid] = e.message || 'error';
    }
    return Array.isArray(S.wk[mid]) ? S.wk[mid] : null;
  }
  /** 自分の分を保存した回数（読み込みと行きちがったのを見分ける） */
  let wkWrote = 0;
  const wkSum = (items) => ({ ex: wkExCount(items), sets: wkTotals(items).sets });
  /** 今日の自分の分を覚えておく（次に開いたとき、ホームのカードをすぐ出す：2.34.0） */
  function wkNoteToday() {
    const m = me();
    if (!m || !Array.isArray(S.wk[m.id])) return;
    const cur = wkOf(m.id, S.data.today);
    homeKeep('wk', { d: S.data.today, v: cur ? wkSum(cur.items) : null });
  }
  /** 今日の自分のやったメニュー（ホームのカード用）：{ ex, sets }＝ある・null＝ない・undefined＝まだわからない。
   *  「保存」を押して裏で送っている間は入れた中身で、読み込む前は前に開いたときの内容で（2.34.0） */
  function wkToday() {
    const m = me(), d = S.data.today, dr = wkPressed.has(d) ? wkDraftAll()[wkDraftKey(d)] : null;
    if (dr && dr.q === 1) return wkSum(wkFromEx(dr.ex));
    if (Array.isArray(S.wk[m.id])) { const cur = wkOf(m.id, d); return cur ? wkSum(cur.items) : null; }
    const h = homeSeen('wk');
    return h && h.d === d ? h.v : undefined;
  }
  const wkList = (mid) => (Array.isArray(S.wk[mid]) ? S.wk[mid] : []);
  const wkOf = (mid, d) => wkList(mid).find((x) => x.d === d) || null;
  const wkNum = (v) => (v === null || v === undefined || v === '' ? '' : String(v));
  const wkN = (v) => (v === null || v === undefined || v === '' || !isFinite(+v) ? null : +v);
  /** 推定1RM（2.29.0：重さ×(1＋回数÷40)。部員が使っている記録アプリと同じ式）。重さと回数がそろっているときだけ */
  const wk1rm = (w, r) => { w = wkN(w); r = wkN(r); return w && r && r >= 1 ? w * (1 + r / 40) : null; };
  /** kg の書き方：10未満は小数2けた（1.56）、それ以上は1けた（75.0） */
  const wkKg = (v) => (v < 10 ? (Math.round(v * 100) / 100).toFixed(2) : (Math.round(v * 10) / 10).toFixed(1));
  /** 同じ種目が続く行をまとめる → [{k, n, its}] */
  function wkGroups(items) {
    const g = [];
    (items || []).forEach((it) => { const k = L.exKey(it.n), last = g[g.length - 1]; if (last && last.k === k) last.its.push(it); else g.push({ k: k, n: it.n, its: [it] }); });
    return g;
  }
  const wkExCount = (items) => wkGroups(items).filter((g) => g.n).length;
  /** その日の合計（2.29.0）：種目数・セット数・レップ数・総負荷量（重さ×回数の合計。重さのない種目は0） */
  function wkTotals(items) {
    let sets = 0, reps = 0, vol = 0;
    (items || []).forEach((it) => {
      if (!it.n) return;
      const n = wkN(it.s) || 1, w = wkN(it.w), r = wkN(it.r);
      sets += n; if (r) reps += r * n; if (w && r) vol += w * r * n;
    });
    return { ex: wkExCount(items), sets: sets, reps: reps, vol: Math.round(vol * 10) / 10 };
  }
  const wkVolText = (v) => Math.round(v).toLocaleString('ja-JP') + 'kg';
  const wkTotText = (t) => t.ex + '種目・' + t.sets + 'セット' + (t.reps ? '・' + t.reps + 'レップ' : '') + (t.vol ? '・総負荷量 ' + wkVolText(t.vol) : '');
  // ---- 種目の同じさ（2.29.0）：種目辞典（17-exdict.js）と「種目の動画」に名前・別の書き方・略語があれば、その種目として扱う（名前のゆれは L.exFold でそろえる） ----
  const wkCanon = (n) => exCanonKey(n);
  /** 部位を数えるときの種目（辞典か登録の種目。なければ前から合う種目） */
  const wkExForParts = (n) => exPartsDef(n);
  const wkAgo = (d) => Math.round((Date.parse(S.data.today + 'T00:00:00Z') - Date.parse(d + 'T00:00:00Z')) / 864e5);
  const wkAgoText = (d) => { const a = wkAgo(d); return a <= 0 ? '今日' : a === 1 ? '昨日' : a + '日前'; };
  // ---- 前回の数字（2.29.0 案1）：その日より前で、いちばん近い日のその種目 ----
  function wkPrevOf(n, d) {
    if (!n || !me()) return null;
    const k = wkCanon(n);
    const x = wkList(me().id).find((y) => y.d < d && y.items.some((it) => it.n && wkCanon(it.n) === k)); // 新しい順
    return x ? { d: x.d, its: x.items.filter((it) => it.n && wkCanon(it.n) === k) } : null;
  }
  /** 前回のセット（数の入っているものだけ。前の版の s=3 は3つに分ける） */
  function wkPrevSets(p) {
    const out = [];
    if (p) wkToEx(p.its).forEach((c) => c.sets.forEach((x) => { if (x.w !== null || x.r !== null) out.push({ w: x.w, r: x.r }); }));
    return out;
  }
  /** 前回とくらべた一言：推定1RM（いちばん高いセット）。重さのない種目はいちばん多い回数 */
  function wkCmp(c, p) {
    if (!p) return null;
    const now = (c.sets || []).filter((x) => x.w !== null || x.r !== null), ps = wkPrevSets(p);
    if (!now.length || !ps.length) return null;
    const best = (l) => Math.max(0, ...l.map((x) => wk1rm(x.w, x.r) || 0));
    const a = best(ps), b = best(now);
    if (a && b) {
      const d = Math.round((b - a) * 10) / 10;
      return d > 0 ? { up: true, t: '▲ 推定1RM ' + wkKg(a) + ' → ' + wkKg(b) + '（前回より +' + d.toFixed(1) + 'kg）' } : { up: false, t: d === 0 ? '推定1RM は前回と同じ（' + wkKg(b) + '）' : '推定1RM 前回 ' + wkKg(a) + ' → 今回 ' + wkKg(b) };
    }
    if (ps.some((x) => wkN(x.w)) || now.some((x) => wkN(x.w))) return null;
    const ra = Math.max(0, ...ps.map((x) => wkN(x.r) || 0)), rb = Math.max(0, ...now.map((x) => wkN(x.r) || 0));
    if (!ra || !rb) return null;
    return rb > ra ? { up: true, t: '▲ 回数 ' + ra + '回 → ' + rb + '回（前回より +' + (rb - ra) + '回）' } : { up: false, t: rb === ra ? '回数は前回と同じ（' + rb + '回）' : '回数 前回 ' + ra + '回 → 今回 ' + rb + '回' };
  }
  // ---- 重さの目安（2.29.0 案2）：ベンチプレス・スクワット・デッドリフトは ExRx の基準（18〜39歳の男性。logic.js の exrxLevels）で
  // 基本・目標・上級（初心者・中級・上級）。ほかの種目は部で決めた体重×倍率（2.5kg 単位）。12-members.js の liftBlock・サーバーの wkPRs と同じ。
  // 種目は名前か「種目の動画」の別の書き方で同じとみなす ----
  const wkLiftOf = (n) => {
    const k = wkCanon(n), x = L.EXRX_LIFTS.find((l) => wkCanon(l) === k);
    return x ? { name: x, ex: true } : ((S.data.liftRatios || []).find((y) => wkCanon(y.name) === k) || null);
  };
  /** その体重での目安（kg）：ExRx の種目は [基本, 目標, 上級]、ほかの種目は [体重×倍率] */
  const wkTargets = (lift, bw) => !lift || !(bw > 0) ? null : lift.ex ? L.exrxLevels(lift.name, bw) : [Math.round(bw * lift.ratio / 2.5) * 2.5];
  /** 体重の「重さの目安」に出す、部で決めたほかの種目（ExRx の3種目と同じ種目は出さない） */
  const wkOwnLifts = () => (S.data.liftRatios || []).filter((x) => { const l = wkLiftOf(x.name); return !(l && l.ex); });

  /** メニューの1行（「ベンチプレス 80kg 5回×3セット」「スクワット 5×5」）から、種目・重さ・回数・セットを取り出す。
   *  「5×3」のように単位がないときは「回×セット」と読む */
  function wkParse(part) {
    let t = String(part || '').normalize('NFKC');
    let w = null, r = null, s = null, m;
    if ((m = t.match(/(\d+(?:\.\d+)?)\s*kg/i))) { w = +m[1]; t = t.replace(m[0], ' '); }
    if ((m = t.match(/(\d+)\s*(?:セット|sets?\b)/i))) { s = +m[1]; t = t.replace(m[0], ' '); }
    if ((m = t.match(/(\d+)\s*(?:回|reps?\b)/i))) { r = +m[1]; t = t.replace(m[0], ' '); }
    if ((m = t.match(/(\d+)\s*[×xX*＊]\s*(\d+)/))) { if (r === null) r = +m[1]; if (s === null) s = +m[2]; t = t.replace(m[0], ' '); }
    const name = t.replace(/[（(][^）)]*[）)]/g, ' ').replace(/[×*＊]/g, ' ').replace(/\s+/g, ' ').replace(/^[\s・:：\-－]+|[\s・:：\-－]+$/g, '').trim();
    return { n: name, w: w, r: r, s: s };
  }
  /** メニュー（内容＋回数・セット数・重量）を、種目の行にする。種目名はライブラリの名前にそろえる */
  function wkFromMenu(content, detail) {
    const lib = exList(), def = detail ? wkParse(detail) : { w: null, r: null, s: null };
    const out = [];
    L.exLines(content).forEach((l) => l.parts.forEach((p) => {
      const x = wkParse(p);
      if (!x.n || x.n.length > 40) return;
      const hit = L.exMatch(lib, x.n);
      if (hit && L.exKey(hit.name).length >= L.exKey(x.n).length - 2) x.n = hit.name;
      out.push({ n: x.n, w: x.w !== null ? x.w : def.w, r: x.r !== null ? x.r : def.r, s: x.s !== null ? x.s : def.s });
    }));
    return out.slice(0, WK_MAX);
  }
  /** 1種目の書き方。同じ重さ・回数が続くセットはまとめる（「60kg × 10回 × 3セット → 70kg × 8回」） */
  function wkLinesText(its) {
    const runs = [];
    its.forEach((it) => {
      const w = wkN(it.w), r = wkN(it.r), n = wkN(it.s) || 1, last = runs[runs.length - 1];
      if (last && last.w === w && last.r === r) last.n += n; else runs.push({ w: w, r: r, n: n });
    });
    return runs.map((x) => { const a = []; if (x.w !== null) a.push(x.w + 'kg'); if (x.r !== null) a.push(x.r + '回'); if (x.n > 1) a.push(x.n + 'セット'); return a.join(' × '); }).filter(Boolean).join(' → ');
  }
  /** ワンタップで入れられるもの（2.28.1：履歴を「日ごと」と「種目ごと」の両方で）
   *  g='day'：前にやった日をまるごと（いちばん近い日は「前回と同じ」）・g='ex'：種目ごと（その種目を最後にやった日の分）・
   *  g='menu'：その日の部のメニュー（自分が対象のものが先）と自主トレのおすすめ */
  function wkSources(d) {
    const m = me(), out = [];
    const hist = wkList(m.id).filter((x) => x.d !== d && x.items.length);
    const before = hist.filter((x) => x.d < d);
    const days = (before.length ? before : []).concat(hist.filter((x) => x.d > d)).slice(0, 5);
    days.forEach((x, i) => out.push({ g: 'day', k: i === 0 && x.d < d ? 'prev' : 'd:' + x.d, label: i === 0 && x.d < d ? '前回と同じ' : mdw(x.d), sub: (i === 0 && x.d < d ? mdw(x.d) + '・' : '') + wkExCount(x.items) + '種目', items: x.items.map((y) => Object.assign({}, y)) }));
    const seen = new Set();
    hist.forEach((x) => { // 新しい順。種目ごとに、最後にやった日の行（同じ種目が何行もあれば全部）
      const groups = new Map();
      x.items.forEach((it) => { if (!it.n) return; const k = L.exKey(it.n); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); });
      groups.forEach((its, k) => {
        if (seen.has(k)) return; seen.add(k);
        const t = wkLinesText(its);
        out.push({ g: 'ex', k: 'e:' + k, label: its[0].n, sub: (t.length > 26 ? t.slice(0, 25) + '…' : t) || md(x.d), items: its.map((y) => Object.assign({}, y)) });
      });
    });
    const menus = ((S.idx && S.idx.menusByDate[d]) || []).slice().sort((a, b) => (b.targets.indexOf(m.id) >= 0) - (a.targets.indexOf(m.id) >= 0));
    menus.forEach((w) => { const its = wkFromMenu(w.content, w.detail); out.push({ g: 'menu', k: 'm:' + w.id, label: w.title || 'メニュー', sub: (w.targets.indexOf(m.id) >= 0 ? 'この日のメニュー' : 'この日のメニュー（ほかの人向け）') + '・' + wkExCount(its) + '種目', items: its }); });
    (S.data.selfRecs || []).forEach((t) => { const its = wkFromMenu(t.content, t.detail); out.push({ g: 'menu', k: 't:' + t.id, label: t.title || 'おすすめ', sub: '自主トレのおすすめ・' + wkExCount(its) + '種目', items: its }); });
    return out.filter((x) => x.items.length);
  }

  // ---- 自己ベストの判定（重いほう。同じ重さなら回数の多いほう。重さのない種目は回数）。サーバーの wkBetter_ と同じ ----
  const wkCand = (it) => {
    if (!it || !it.n) return null;
    const w = it.w === null || it.w === undefined || it.w === '' ? null : +it.w, r = it.r ? +it.r : null;
    return w === null && r === null ? null : { w: w, r: r };
  };
  function wkBetter(a, b) {
    if (!b) return true;
    if (a.w !== null) return b.w === null || a.w > b.w || (a.w === b.w && (a.r || 0) > (b.r || 0));
    return a.r !== null && b.w === null && a.r > (b.r || 0);
  }
  /** その日の種目ごとのいちばん（キー → {w, r, n}） */
  function wkDayBest(items) {
    const o = {};
    (items || []).forEach((it) => { const c = wkCand(it); if (!c) return; const k = wkCanon(it.n); if (wkBetter(c, o[k])) o[k] = Object.assign({ n: it.n }, c); }); // 別名も同じ種目（前回の数字と同じ数え方：A-008）
    return o;
  }
  /** d の日の items が、それより前の日のベストを超えた種目（初めての種目は数えない） */
  function wkPRsFor(list, d, items) {
    const best = {};
    list.filter((x) => x.d < d).forEach((x) => { const b = wkDayBest(x.items); Object.keys(b).forEach((k) => { if (wkBetter(b[k], best[k])) best[k] = b[k]; }); });
    const now = wkDayBest(items), out = [];
    Object.keys(now).forEach((k) => { if (best[k] && wkBetter(now[k], best[k])) out.push({ k: k, n: now[k].n, w: now[k].w, r: now[k].r, pw: best[k].w, pr: best[k].r }); });
    return out;
  }
  /** 「80→82.5kg」「80kg 5→6回」「10→12回」 */
  function wkPRText(x) {
    if (x.w !== null && x.pw !== null && x.w !== x.pw) return x.pw + '→' + x.w + 'kg' + (x.r ? '×' + x.r + '回' : '');
    if (x.w !== null && x.pw === null) return x.w + 'kg' + (x.r ? '×' + x.r + '回' : '');
    if (x.w !== null) return x.w + 'kg ' + (x.pr || 0) + '→' + x.r + '回';
    return (x.pr || 0) + '→' + x.r + '回';
  }
  /** これまでの記録のうち、その時点で自己ベストを更新した「日|種目」 */
  function wkPRSet(list) {
    const best = {}, set = new Set();
    list.slice().sort((a, b) => (a.d < b.d ? -1 : 1)).forEach((x) => {
      const b = wkDayBest(x.items);
      Object.keys(b).forEach((k) => { if (best[k] && wkBetter(b[k], best[k])) set.add(x.d + '|' + k); if (wkBetter(b[k], best[k])) best[k] = b[k]; });
    });
    return set;
  }
  /** 種目の一覧（同じ種目が続く行は1つにまとめて「60kg × 10回 → 70kg × 8回」） */
  function wkItemsHtml(items, d, prs) {
    return wkGroups(items).map((g) => { const t = wkLinesText(g.its); return '<li><b>' + esc(g.n) + '</b>' + (prs && g.n && prs.has(d + '|' + wkCanon(g.n)) ? '<em class="wk-pr">ベスト更新</em>' : '') + (t ? '<span>' + esc(t) + '</span>' : '') + '</li>'; }).join('');
  }

  // ---- 入れかけの下書き（2.28.1）：保存できなかったり閉じたりしても、このスマホに残しておく（14日・8件まで）。2.29.0 から種目カードのまま（ex）しまう ----
  const wkDraftKey = (d) => (me() ? me().id : '') + '|' + d;
  const wkDraftAll = () => { const o = store.get('wkDraft', {}); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; };
  function wkDraftGet(d) { const x = wkDraftAll()[wkDraftKey(d)]; return x && (Array.isArray(x.ex) || Array.isArray(x.items)) && Date.now() - (+x.t || 0) < 14 * 864e5 ? x : null; }
  /** 今の入力を下書きにしまう。しまえたら true */
  function wkDraftSave() {
    if (!WK || !me()) return false;
    const o = wkDraftAll(), old = o[wkDraftKey(WK.d)];
    o[wkDraftKey(WK.d)] = Object.assign({ ex: WK.ex, note: WK.note || '', t: Date.now() }, WK.aiKey ? { ai: WK.aiKey } : {}, // ai：どのAIの下書きから開いたか（2.32.0-t17）
      old && old.q ? { q: 2, msg: '', base: old.base || '', was: old.was || [] } : {}); // 保存できなかった分を、あとで直している途中：自動では保存しない（ホームのお知らせは残す。2.33.0）
    Object.keys(o).filter((k) => !o[k].q).sort((a, b) => (+o[b].t || 0) - (+o[a].t || 0)).slice(8).forEach((k) => delete o[k]); // 保存待ちの分は、数えずに残す
    return store.set('wkDraft', o);
  }
  function wkDraftDrop(d) { const o = wkDraftAll(), k = wkDraftKey(d); if (o[k]) { delete o[k]; store.set('wkDraft', o); } }
  const wkSig = (ex, note) => JSON.stringify([wkFromEx(ex).map((it) => [it.n || '', wkNum(it.w), wkNum(it.r), wkNum(it.s)]), String(note || '').trim()]);
  /** 保存する。base（2.33.0-t2）：元にした記録の時刻（at。なければ空）。そのあいだに変わっていたら、サーバーが断る（conflict）
   *  保存できたら、読み込み済みの一覧に入れて、新しい時刻を返す。待っている間にログインが変わっていたら null */
  async function wkSend(d, items, note, base) {
    const m = me(), ln = loginN;
    const r = await api('saveWorkout', { date: d, items: items.map((it) => ({ n: it.n, w: it.w, r: it.r, s: it.s })), note: note, base: base || '' });
    if (loginN !== ln) return null;
    wkWrote++;
    if (Array.isArray(S.wk[m.id])) { // まだ読んでいない（読んでいる途中）なら、入れない：この1日分だけの一覧を、全部だと思わないように
      const list = wkList(m.id).filter((x) => x.d !== d);
      if (r.workout) list.push(r.workout);
      S.wk[m.id] = list.sort((a, b) => (a.d < b.d ? 1 : -1));
      wkNoteToday();
    } else if (d === S.data.today) homeKeep('wk', { d: d, v: r.workout ? wkSum(items) : null });
    if (S.wkPR) S.wkPR.at = 0; // 幹部の「ベストを更新した人」を読み直す（読み終わるまでは、今の一覧を出しておく：2.34.0）
    return r.workout ? r.workout.at || '' : '';
  }
  /** 保存できたあとの下書き：送っている間に直していたら（送った中身 sent とちがえば）残し、そうでなければ片づける。
   *  直してもう一度「保存」を押してあれば（q：1）、今の記録を元にして、続けて送る */
  function wkSaved(d, sent, at) {
    const dr = wkDraftAll()[wkDraftKey(d)], left = !!dr && wkSig(dr.ex, dr.note) !== sent;
    if (left) wkDraftMark(d, { q: dr.q === 1 ? 1 : 2, msg: '', base: at, was: [] }); else wkDraftDrop(d);
    if (WK && WK.d === d) { WK.base = at; WK.had = true; wkNotice(d, left ? '前の内容は保存しました。直した分は、もう一度「保存」を押してください' : ''); }
  }
  /** 保存している途中の日を開いているとき：上の「いま保存しています」を、結果にあわせてかえる（空なら消す） */
  function wkNotice(d, text) {
    const n = wkOpenOn(d) && WK.restored && $('#sheet-root .wk-restored');
    if (!n || (text && !WK.sending)) return;
    WK.sending = false;
    if (text) $('span', n).textContent = text; else { WK.restored = false; n.remove(); }
  }
  let wkDraftTimer = 0;
  // 2.30.0：1セット目に入れた数を下のセットに写すのはやめた（セットごとに自分で入れる）
  document.addEventListener('input', (ev) => {
    if (!WK || !ev.target || !ev.target.closest || !ev.target.closest('form[data-form="workout"]')) return;
    wkLive(); // セットごとの推定1RMと、その日の合計をすぐ直す
    clearTimeout(wkDraftTimer);
    wkDraftTimer = setTimeout(() => { wkDraftTimer = 0; if (WK && $('#sheet-root form[data-form="workout"]')) { wkRead(); wkDraftSave(); } }, 300);
  });
  /** 閉じるとき：打った直後の分まで下書きに入れる。保存していない入れかけがあれば true（閉じたときに知らせる。2.33.0） */
  function wkKeep() {
    if (!WK || !$('#sheet-root form[data-form="workout"]')) return false;
    if (wkDraftTimer) { clearTimeout(wkDraftTimer); wkDraftTimer = 0; wkRead(); wkDraftSave(); }
    const dr = wkDraftGet(WK.d), cur = wkOf(me().id, WK.d);
    if (!dr || dr.q || !Array.isArray(dr.ex)) return false;
    const has = wkFromEx(dr.ex).length > 0 || !!String(dr.note || '').trim();
    return has && wkSig(dr.ex, dr.note) !== wkSig(cur ? wkToEx(cur.items) : [], cur ? cur.note : '');
  }

  // ---- 保存できなかった分（電波がない・サーバーが混んでいる・ログインが切れた）：下書きに「保存待ち」の印（q）を付けておき、つながったら自動で保存する（2.33.0） ----
  // 2.34.0：「保存」は、押したらこの保存待ちにしてすぐ閉じ、裏で送る（前は返事を待っていた。まん中で約3秒・1割は7秒以上）。送っている途中でアプリを閉じても、次に開いたときに送る
  // q：1＝保存待ち（自動で保存する）・2＝自分で確かめてもらう（その間にほかの端末で同じ日が変わった・中身のまちがい。msg にわけ）。base：保存を押したときの、サーバーの記録の時刻（at。なければ空）
  // was：送ったが、届いたかわからない中身（前の分も。断られたとき、サーバーにあるのが自分の分かを見分ける）
  const wkWaitErr = (e) => !!e && (e.busy || /^(network|timeout|auth)$/.test(e.code || ''));
  function wkDraftMark(d, x) { const o = wkDraftAll(), k = wkDraftKey(d); if (!o[k]) return false; o[k] = Object.assign({}, o[k], x); return store.set('wkDraft', o); }
  /** 「保存」を押して、送っている日 → 保存できたときの知らせの文。1回目の結果が出るまでは、ホームに「未保存」と出さない */
  const wkPressed = new Map();
  /** 今ログインしている人の、保存できていない日 [{ d, q, msg }]（新しい順） */
  function wkWaits() {
    const m = me(), o = m ? wkDraftAll() : {};
    return Object.keys(o).filter((k) => o[k] && o[k].q && k.indexOf(m.id + '|') === 0 && Date.now() - (+o[k].t || 0) < 14 * 864e5).map((k) => ({ d: k.slice(m.id.length + 1), q: o[k].q, msg: o[k].msg || '' })).sort((a, b) => (a.d < b.d ? 1 : -1));
  }
  const WK_CHANGED = 'そのあいだに、同じ日の記録がほかの端末で変わっています。';
  const wkOpenOn = (d) => !!(WK && WK.d === d && $('#sheet-root form[data-form="workout"]'));
  /** 下書きを1つ送る。だれかが（ほかの端末で）変えていたら conflict で断られる。ただし、今サーバーにあるのが自分の前に送った中身なら（返事だけ届かなかった分）、それを元にして送り直す */
  async function wkSendDraft(d, dr) {
    const note = String(dr.note || '').trim(), items = wkFromEx(dr.ex), sent = wkSig(dr.ex, note), was = Array.isArray(dr.was) ? dr.was : [];
    wkDraftMark(d, { was: [sent].concat(was.filter((x) => x !== sent)).slice(0, 3) });
    let at;
    try { at = await wkSend(d, items, note, dr.base); } catch (e) {
      if (!e || e.code !== 'conflict' || !was.length) throw e;
      const cur = ((await api('workouts', { memberId: me().id })).workouts || []).find((x) => x.d === d);
      if (!cur || was.indexOf(wkSig(wkToEx(cur.items), cur.note)) < 0) throw e;
      at = await wkSend(d, items, note, cur.at || '');
    }
    if (at !== null) wkSaved(d, sent, at);
  }
  const wkWhy = (e) => (e.code === 'auth' ? 'ログインが切れていて、まだ保存できていません。ログインし直すと、自動で保存します。'
    : (e.code === 'timeout' || e.busy ? 'サーバーから返事がなく、まだ保存できていません。' : '電波が弱くて、まだ保存できていません。') + 'つながったら自動で保存します。');
  let wkFlushing = false, wkMore = false, wkFlushT = 0, wkFlushN = 0;
  /** 保存待ちの分を保存する（「保存」を押したとき・開いたとき・表示に戻ったとき・電波がもどったとき・ホームの「保存する」）。上書きなので、2回送っても二重にはならない */
  async function wkFlush(byHand) {
    if (!me() || !S.data || !S.data.loginAll) return;
    if (wkFlushing) { wkMore = true; return; } // 送っている間に押した分は、終わったら続けて送る
    const days = wkWaits().filter((x) => x.q === 1 && !wkOpenOn(x.d)).map((x) => x.d);
    if (!days.length) return;
    if (!navigator.onLine) {
      if (byHand) toast('電波がありません。つながったら自動で保存します', 'err');
      else if (wkPressed.size) toast('電波がないので、まだ保存できていません。つながったら自動で保存します。', 'err');
      wkPressed.clear(); renderBg(); return;
    }
    clearTimeout(wkFlushT); wkFlushing = true; wkMore = false;
    const ln = loginN, ok = [], live = wkPressed.size ? toastWait('やったメニューを保存しています…') : null;
    let again = null, bad = '';
    if (S.route.name === 'home') renderBg();
    for (const d of days) {
      const dr = wkDraftAll()[wkDraftKey(d)];
      if (!dr || dr.q !== 1 || wkOpenOn(d)) continue;
      const text = wkPressed.get(d);
      try {
        await wkSendDraft(d, dr);
        if (loginN !== ln) break;
        ok.push([d, text]);
      } catch (e) {
        if (loginN !== ln) break;
        wkNotice(d, '前に保存できなかった内容です（まだ保存していません）');
        if (wkWaitErr(e)) { again = e; break; }
        const msg = e.code === 'conflict' ? WK_CHANGED : e.message || '';
        if (e.code === 'conflict') { await loadWk(me().id, true); if (loginN !== ln) break; } // 今の記録を読んでおく：開いてもう一度「保存」を押したら、それを元にして置きかえる
        wkDraftMark(d, { q: 2, msg: msg }); if (text) bad = mdw(d) + 'のやったメニューは、まだ保存していません。' + msg + 'ホームの「開く」から確かめてください。';
      }
      const now = wkDraftAll()[wkDraftKey(d)]; if (!(now && now.q === 1)) wkPressed.delete(d); // もう一度押してあれば、続けて送る
    }
    wkFlushing = false;
    if (loginN !== ln) { if (live) live(); return; }
    if (!again) wkFlushN = 0;
    const press = ok.filter((x) => x[1] && !wkPressed.has(x[0])), old = ok.filter((x) => !x[1]).map((x) => mdw(x[0]));
    if (again && wkPressed.size) { if (live) live(wkWhy(again), 'err'); wkPressed.clear(); }
    else if (bad) { if (live) live(bad, 'err'); else toast(bad, 'err'); }
    else if (press.length) { if (live) live(press[press.length - 1][1]); else toast(press[press.length - 1][1]); }
    else if (live) live();
    if (old.length) toast(old.join('・') + ' のやったメニューを保存しました'); else if (again && byHand) toast('まだ保存できませんでした。つながったら自動で保存します', 'err');
    if (!S.data || gated()) return;
    if (!$('#cam-root .cam')) renderBg();
    if (wkMore) { wkFlush(); return; }
    if (again && again.code !== 'auth' && navigator.onLine && wkFlushN < 6) wkFlushT = setTimeout(() => { wkFlushN++; wkFlush(); }, 30000 * (wkFlushN + 1)); // 電波はあるのに返事がなかった：間をあけて6回まで
  }
  /** ホームのお知らせ：まだ保存できていないやったメニュー */
  function wkWaitBanner() {
    if (!loginAll() || !mePlayer()) return '';
    return wkWaits().filter((x) => !(x.q === 1 && wkPressed.has(x.d))).map((x) => '<div class="banner warn draft clipnote wk-wait" role="status">' + (wkFlushing && x.q === 1 ? '<span class="spin"></span>' : icon('alert')) + '<span>' + mdw(x.d) + (wkFlushing && x.q === 1 ? 'のやったメニューを保存しています…' : 'のやったメニューが未保存です') +
      '<small>' + (x.q === 1 ? '電波がもどったら、自動で保存します。' : esc(x.msg) + '開いて確かめてから、「保存」を押してください。') + '</small></span>' +
      (x.q === 1 ? '<button class="btn small primary" data-act="wk-flush"' + (wkFlushing ? ' disabled' : '') + '>保存する</button>' : '') + '<button class="btn small' + (x.q === 1 ? '' : ' primary') + '" data-act="wk-open" data-d="' + x.d + '">開く</button></div>').join('');
  }

  // ---- 入力（シート）。2.29.0：種目ごとのカードに、セットを1行ずつ（↑↓で並べ替え）。2.30.0：空のセット3つから・＋は空のセットを足す ----
  let WK = null; // { d, ex:[{ n, sets:[{w, r}] }], note, had, moreEx, restored }
  const WK_DEF_SETS = 3; // 2.30.0：種目のカードは空のセット3つから
  const wkBlankSets = (k) => Array.from({ length: k }, () => ({ w: null, r: null }));
  // auto：セットの行が最初のまま（足す・消すをしていない）。数のないカードを保存するとき、この行の数は「◯セット」と数えない
  const wkBlank = (k) => ({ n: '', sets: wkBlankSets(k || WK_DEF_SETS), auto: true });
  const wkFilledSet = (x) => x.w !== null || x.r !== null;
  /** 行（サーバーの形）→ 種目カード。s が2以上の行は、その数だけセットの行に分ける（20まで） */
  function wkToEx(items) {
    const ex = [];
    (items || []).forEach((it) => {
      const n = String(it.n || ''), last = ex[ex.length - 1];
      let c = last && n && last.n && L.exKey(last.n) === L.exKey(n) ? last : null;
      if (!c) { c = { n: n, sets: [] }; ex.push(c); }
      const w = wkN(it.w), r = wkN(it.r), k = Math.min(Math.max(1, Math.round(wkN(it.s) || 1)), WK_SPLIT_MAX);
      for (let i = 0; i < k; i++) c.sets.push({ w: w, r: r });
    });
    // 数もセット数もない行（種目名だけ）は、空のセット3つのカードに
    ex.forEach((c) => { if (c.sets.length <= 1 && !c.sets.some(wkFilledSet)) { c.sets = wkBlankSets(WK_DEF_SETS); c.auto = true; } });
    return ex;
  }
  /** 種目カード → 行（保存する形）。空のセットは捨てる。数のないカードは「種目名（＋セット数）」の1行。空のカードは捨てる */
  function wkFromEx(ex) {
    const out = [];
    (ex || []).forEach((c) => {
      const n = String(c.n || '').trim(), filled = (c.sets || []).filter(wkFilledSet);
      if (!n && !filled.length) return;
      if (!filled.length) { out.push({ n: n, w: null, r: null, s: !c.auto && c.sets.length > 1 ? c.sets.length : null }); return; }
      const z = (v) => (v === 0 ? null : v), before = out.length; // 0kg・0回は「なし」（自重の種目など）
      filled.forEach((x) => { if (z(x.w) !== null || z(x.r) !== null) out.push({ n: n, w: z(x.w), r: z(x.r), s: 1 }); });
      if (out.length === before) out.push({ n: n, w: null, r: null, s: filled.length > 1 ? filled.length : null });
    });
    return out;
  }
  const wkSetCount = () => WK.ex.reduce((a, c) => a + c.sets.length, 0);
  /** pre：AIの下書き（2.32.0-t10）{ items, note, mode（add＝その日の分に足す・replace＝置きかえる・空＝その日はまだない） }。入れかけの下書きより先に使う。保存は本人が押す */
  async function openWorkout(d, pre) {
    const m = me();
    if (!m || !mePlayer()) return;
    d = d || S.data.today;
    openSheet('やったメニュー・' + mdw(d), '<p class="empty small loading">読み込んでいます…</p>', { wide: true });
    dictNeed(); // 種目を辞典から探す
    const list = await loadWk(m.id);
    if (!$('#sheet-root .sheet')) return;
    if (!list) { $('#sheet-root .sheet-b').innerHTML = '<p class="form-err">読み込めませんでした。' + esc(S.wkErr[m.id] || '') + '</p><div class="actions"><button type="button" class="btn" data-act="sheet-close">閉じる</button><button type="button" class="btn primary" data-act="wk-open" data-d="' + d + '">もう一度</button></div>'; return; }
    const cur = wkOf(m.id, d);
    WK = { d: d, ex: cur ? wkToEx(cur.items) : [], note: cur ? cur.note : '', had: !!cur, base: cur ? cur.at || '' : '', undo: null, wait: 0, moreEx: false, restored: false, ai: !!pre, aiKey: pre && pre.key ? pre.key + ':' + (pre.mode || 'new') : '', merged: '' };
    // 入れかけの下書き（まだ保存していないもの）：保存した中身と違えば dex に（2.28.1 の下書き＝行の形も読める）
    const dr = wkDraftGet(d);
    let dex = null;
    if (dr) {
      dex = Array.isArray(dr.ex) ? dr.ex.map((c) => ({ n: String(c.n || ''), sets: (Array.isArray(c.sets) && c.sets.length ? c.sets : [{}]).map((x) => ({ w: wkN(x.w), r: wkN(x.r) })), auto: !!c.auto })) : wkToEx(dr.items);
      if (wkSig(dex, dr.note) === wkSig(WK.ex, WK.note) || wkFromEx(dex).length + (String(dr.note || '').trim() ? 1 : 0) === 0) { dex = null; if (!pre) wkDraftDrop(d); }
    }
    const own = !!(pre && pre.key && dex && String(dr.ai || '').split(':')[0] === pre.key); // その入れかけは、同じAIの下書きを前に開いて直していたもの
    if (own && dr.ai === WK.aiKey) { WK.ex = dex; WK.note = dr.note || ''; WK.merged = 'again'; } // その続き
    else if (pre) {
      if (own) dex = null; // 「足す」「置きかえる」を選び直した：初めから作る（AIの分が二重に入らないように）
      // 手で入れかけていた内容があれば、それに足す（2.32.0-t17：前は、AIの下書きを保存すると、入れかけが消えていた）。「置きかえる」を選んだときだけ、入れかけは使わない
      const from = dex && pre.mode !== 'replace' ? { ex: dex.filter((c) => c.n || c.sets.some((x) => x.w !== null || x.r !== null)), note: dr.note || '', join: 1 } : pre.mode === 'add' ? { ex: WK.ex, note: WK.note, join: 1 } : { ex: [], note: WK.note, join: 0 };
      WK.ex = from.ex.concat(wkToEx(pre.items || []));
      WK.note = pre.note ? (from.join && from.note ? from.note + ' / ' + pre.note : pre.note) : from.note;
      WK.merged = dex ? (pre.mode === 'replace' ? 'drop' : 'add') : '';
    } else if (dex) { WK.ex = dex; WK.note = dr.note || ''; WK.restored = true; WK.wait = dr.q || 0; WK.sending = dr.q === 1 && wkPressed.has(d); WK.aiKey = dr.ai || ''; }
    if (!WK.ex.length) WK.ex.push(wkBlank());
    wkRender();
  }
  /** 空いているセットのうすい数（前回の同じ番号のセット。足りなければ前回の最後のセット） */
  const wkPh = (ps, si, k) => { const v = ps.length ? (ps[si] || ps[ps.length - 1])[k] : null; return v !== null && v !== undefined ? String(v) : (k === 'w' ? 'kg' : '回'); };
  function wkSetHtml(x, ci, si, ps) {
    const no = si + 1, rm = wk1rm(x.w, x.r);
    ps = ps || [];
    const pw = wkPh(ps, si, 'w'), pr = wkPh(ps, si, 'r');
    return '<li class="wk-set" data-s="' + si + '"><span class="wk-no num">' + no + '</span>' +
      '<input type="number" name="w" inputmode="decimal" step="any" min="0" max="1000" value="' + esc(wkNum(x.w)) + '" placeholder="' + esc(pw) + '"' + (pw !== 'kg' ? ' class="pv"' : '') + ' aria-label="' + no + 'セット目の重さ（kg）">' +
      '<input type="number" name="r" inputmode="numeric" step="1" min="0" max="1000" value="' + esc(wkNum(x.r)) + '" placeholder="' + esc(pr) + '"' + (pr !== '回' ? ' class="pv"' : '') + ' aria-label="' + no + 'セット目の回数">' +
      '<span class="wk-rm num' + (rm ? '' : ' none') + '" aria-label="推定1RM">' + (rm ? wkKg(rm) : '—') + '</span>' +
      '<button type="button" class="wk-sdel" data-act="wk-set-del" data-c="' + ci + '" data-s="' + si + '" aria-label="' + no + 'セット目を消す">' + icon('trash') + '</button></li>';
  }
  function wkPrevHtml(c, ci, p) {
    if (!p) return '<div class="wk-prev" hidden></div>';
    return '<div class="wk-prev"><span class="wk-pd">前回 ' + mdw(p.d) + '</span><b>' + esc(wkLinesText(p.its) || '種目だけ') + '</b>' +
      (wkPrevSets(p).length ? '<button type="button" class="wk-puse" data-act="wk-prev-use" data-c="' + ci + '">前回と同じを入れる</button>' : '') + '</div>';
  }
  function wkCmpHtml(c, p) {
    const x = wkCmp(c, p);
    return '<p class="wk-cmp' + (x && x.up ? ' up' : '') + '"' + (x ? '' : ' hidden') + '>' + (x ? esc(x.t) : '') + '</p>';
  }
  function wkCardHtml(c, ci, n) {
    const p = c.n ? wkPrevOf(c.n, WK.d) : null, ps = wkPrevSets(p);
    return '<li class="wk-ex" data-c="' + ci + '"' + (c.auto ? ' data-auto="1"' : '') + ' data-pk="' + esc(c.n ? wkCanon(c.n) : '') + '">' +
      '<div class="wk-exh"><input type="text" class="wk-n" name="n" maxlength="40" placeholder="種目（例：ベンチ・スクワット）" value="' + esc(c.n || '') + '" aria-label="種目名（辞典から探せます）" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false">' +
      '<button type="button" class="wk-mv up" data-act="wk-ex-up" data-c="' + ci + '" aria-label="この種目を上へ"' + (ci === 0 ? ' disabled' : '') + '>' + icon('next') + '</button>' +
      '<button type="button" class="wk-mv dn" data-act="wk-ex-down" data-c="' + ci + '" aria-label="この種目を下へ"' + (ci === n - 1 ? ' disabled' : '') + '>' + icon('next') + '</button>' +
      '<button type="button" class="xbtn wk-del" data-act="wk-ex-del" data-c="' + ci + '" aria-label="この種目を消す">×</button></div>' +
      '<div class="exs" hidden></div>' + wkFreeHtml(c) +
      wkPrevHtml(c, ci, p) +
      '<div class="wk-sh" aria-hidden="true"><span>セット</span><span>重さ（kg）</span><span>回数</span><span>推定1RM</span><span></span></div>' +
      '<ol class="wk-sets">' + c.sets.map((x, si) => wkSetHtml(x, ci, si, ps)).join('') + '</ol>' + (WK.undo && WK.undo.set && WK.undo.ci === ci ? wkUndoHtml(WK.undo) : '') + wkCmpHtml(c, p) +
      '<button type="button" class="wk-sadd" data-act="wk-set-add" data-c="' + ci + '">' + icon('plus') + 'セットを足す</button></li>';
  }
  function wkTotHtml() {
    const t = wkTotals(wkFromEx(WK.ex));
    const box = (l, v) => '<div><small>' + l + '</small><b class="num">' + v + '</b></div>';
    return box('種目', t.ex) + box('セット', t.sets) + box('レップ', t.reps) + box('総負荷量', wkVolText(t.vol));
  }
  /** 辞典にも登録にもない種目名のとき、名前の下に一言（そのまま保存できる） */
  const wkFreeHtml = (c) => '<p class="wk-nfree"' + (c.n && DICT && !exResolve(c.n) ? '' : ' hidden') + '>辞典にない種目です（このまま保存できます）</p>';
  function wkRender() {
    if (!WK || !$('#sheet-root .sheet')) return;
    const src = wkSources(WK.d);
    const chip = (x) => '<button type="button" class="wk-chip" data-act="wk-src" data-k="' + esc(x.k) + '"><b>' + esc(x.label) + '</b><small>' + esc(x.sub) + '</small></button>';
    const EXN = 10;
    const grp = (g, h, note) => {
      let l = src.filter((x) => x.g === g);
      if (!l.length) return '';
      const more = g === 'ex' && l.length > EXN ? l.length - EXN : 0;
      if (more && !WK.moreEx) l = l.slice(0, EXN);
      return '<div class="wk-sg"><p class="wk-src-h">' + h + (note ? '<small>' + note + '</small>' : '') + '</p><div class="wk-chips">' + l.map(chip).join('') +
        (more ? '<button type="button" class="wk-chip wk-more" data-act="wk-more-ex">' + (WK.moreEx ? '少なくする' : 'もっと見る（あと' + more + '）') + '</button>' : '') + '</div></div>';
    };
    const sc = wkSetCount();
    $('#sheet-root .sheet-b').innerHTML =
      (WK.ai ? aiBackHtml() : '') + // AIの下書きから開いた（2.32.0-t10）：AIの会話にもどれる
      '<form data-form="workout" class="form wk-form">' +
      (WK.ai ? aiDraftNote('', { add: '保存していなかった入れかけの内容に、足してあります。', drop: '保存していなかった入れかけの内容は、入れていません。', again: '前に開いて直していた続きです。' }[WK.merged] || '') : '<p class="lead-line small">やった種目を残しておくと、部員のページの「やった種目」に重さの推移と自己ベストが出ます。入れるかどうかは自由です（「実施した」は動画で付きます）。</p>') +
      (WK.restored ? '<p class="wk-restored" role="status">' + icon('alert') + '<span>' + (WK.sending ? 'いま保存しています。直したら、もう一度「保存」を押してください' : WK.wait ? '前に保存できなかった内容です（まだ保存していません）' : '前に入れかけた内容を戻しました（まだ保存していません）') + '</span>' + (WK.sending ? '' : '<button type="button" class="textbtn" data-act="wk-draft-drop">捨てる</button>') + '</p>' : '') +
      (src.length ? '<div class="wk-src"><p class="wk-src-t">ワンタップで入れる</p>' +
        grp('day', '日ごと', '前にやった日の種目をまるごと') + grp('ex', '種目ごと', '前回の重さ・回数で1種目') + grp('menu', '部のメニュー') + '</div>' : '') +
      '<div class="wk-tot" aria-live="polite" aria-label="この日の合計">' + wkTotHtml() + '</div>' +
      '<ul class="wk-exs">' + WK.ex.map((c, ci) => (WK.undo && WK.undo.card && WK.undo.ci === ci ? '<li>' + wkUndoHtml(WK.undo) + '</li>' : '') + wkCardHtml(c, ci, WK.ex.length)).join('') +
      (WK.undo && WK.undo.card && WK.undo.ci >= WK.ex.length ? '<li>' + wkUndoHtml(WK.undo) + '</li>' : '') + '</ul>' +
      '<button type="button" class="btn small wk-add" data-act="wk-add"' + (WK.ex.length >= WK_MAX_EX || sc >= WK_MAX ? ' disabled' : '') + '>' + icon('plus') + '種目を足す</button>' +
      '<label>メモ（任意）<textarea name="note" rows="2" maxlength="300" placeholder="例：ベンチが軽く感じた／肩に違和感">' + esc(WK.note || '') + '</textarea></label>' +
      '<p class="hint">重さ・回数は、わかるところだけで大丈夫です。空いているセットは保存しません（3つのうち2セットだけ入れれば2セット）。空いているセットのうすい数字は前回の分です（そのまま入れるときは「前回と同じを入れる」）。推定1RM は「重さ×(1＋回数÷40)」です。見られるのは自分と幹部（管理者・マネージャー・主将・副主将）だけです。</p>' +
      '<p class="form-err" role="alert" hidden></p>' +
      '<div class="actions">' + (WK.had ? '<button type="button" class="btn danger" data-act="wk-clear">この日の分を消す</button>' : '<button type="button" class="btn" data-act="sheet-close">やめる</button>') +
      '<button class="btn primary" type="submit">保存</button></div></form>';
    stickActions(); // 「保存」をいつも下に（46-form.js）
  }
  /** 画面の入力を WK に写す（足す・消す・並べ替え・ワンタップの前に、打ちかけの分を消さないように） */
  function wkRead() {
    if (!WK) return;
    const cards = $$('#sheet-root .wk-ex');
    if (!cards.length) return;
    const num = (x) => { x = String(x || '').trim(); return x === '' ? null : Number(x.normalize('NFKC')); };
    const val = (el, n) => { const x = el.querySelector('[name="' + n + '"]'); return x ? x.value : ''; };
    WK.ex = cards.map((li) => ({ n: val(li, 'n').trim(), sets: Array.from(li.querySelectorAll('.wk-set')).map((row) => ({ w: num(val(row, 'w')), r: num(val(row, 'r')) })), auto: li.dataset.auto === '1' }));
    const nt = $('#sheet-root textarea[name="note"]');
    if (nt) WK.note = nt.value;
  }
  /** 打っている間：セットごとの推定1RMと、その日の合計だけ書き直す（入力欄は作り直さない） */
  function wkLive() {
    if (!WK || !$('#sheet-root .wk-ex')) return;
    wkRead();
    $$('#sheet-root .wk-ex').forEach((li, ci) => {
      const c = WK.ex[ci];
      if (!c) return;
      li.querySelectorAll('.wk-set').forEach((row, si) => { const x = c.sets[si], el = row.querySelector('.wk-rm'); if (x && el) { const rm = wk1rm(x.w, x.r); el.textContent = rm ? wkKg(rm) : '—'; el.classList.toggle('none', !rm); } });
      // 種目名が変わったら、前回の行と、空いているセットのうすい数を作り直す（入力欄は作り直さない）
      const pk = c.n ? wkCanon(c.n) : '', p = c.n ? wkPrevOf(c.n, WK.d) : null;
      if (li.dataset.pk !== pk) {
        li.dataset.pk = pk;
        const old = li.querySelector('.wk-prev'), tmp = document.createElement('div');
        tmp.innerHTML = wkPrevHtml(c, ci, p);
        if (old && tmp.firstChild) old.replaceWith(tmp.firstChild);
        const ps = wkPrevSets(p);
        li.querySelectorAll('.wk-set').forEach((row, si) => ['w', 'r'].forEach((k) => { const inp = row.querySelector('input[name="' + k + '"]'); if (!inp) return; const ph = wkPh(ps, si, k); inp.placeholder = ph; inp.classList.toggle('pv', ph !== (k === 'w' ? 'kg' : '回')); }));
      }
      const nf = li.querySelector('.wk-nfree');
      if (nf) nf.hidden = !(c.n && DICT && !exResolve(c.n) && !(EXS && EXS.input === li.querySelector('.wk-n')));
      const cm = li.querySelector('.wk-cmp'), x = wkCmp(c, p);
      if (cm) { cm.textContent = x ? x.t : ''; cm.hidden = !x; cm.classList.toggle('up', !!(x && x.up)); }
    });
    const t = $('#sheet-root .wk-tot');
    if (t) t.innerHTML = wkTotHtml();
  }
  const wkAfter = () => { wkRender(); wkDraftSave(); };
  function wkAdd() {
    wkRead();
    if (WK.ex.length >= WK_MAX_EX) { toast('種目は' + WK_MAX_EX + '個までです', 'err'); return; }
    const room = WK_MAX - wkSetCount();
    if (room < 1) { toast('セットは全部で' + WK_MAX + 'セットまでです', 'err'); return; }
    WK.ex.push(wkBlank(Math.min(WK_DEF_SETS, room))); wkAfter();
    const l = $$('#sheet-root .wk-n'); if (l.length) l[l.length - 1].focus();
  }
  /** セットを足す：空のセットを1つ（2.30.0。前は前のセットの数を写していた）。うすい数字は前回の分 */
  function wkSetAdd(ci) {
    wkRead();
    const c = WK.ex[ci];
    if (!c) return;
    if (wkSetCount() >= WK_MAX) { toast('セットは全部で' + WK_MAX + 'セットまでです', 'err'); return; }
    c.sets.push({ w: null, r: null }); c.auto = false;
    wkAfter();
  }
  function wkSetDel(ci, si) {
    wkRead();
    const c = WK.ex[ci];
    if (!c) return;
    const x = c.sets[si], last = c.sets.length === 1;
    if (last) c.sets = [{ w: null, r: null }]; else c.sets.splice(si, 1);
    c.auto = false;
    wkUndoSet(x && wkFilledSet(x) ? { ci: ci, si: si, set: x, last: last, t: (c.n || '種目') + 'の' + (si + 1) + 'セット目' } : null);
    wkAfter();
  }
  // 消したものを、すぐ戻せるように（2.33.0）：消した所に「○○を消しました［元に戻す］」を10秒出す。中身のないカード・セットのときは出さない
  let wkUndoT = 0;
  function wkUndoSet(u) {
    clearTimeout(wkUndoT); WK.undo = u;
    if (u) wkUndoT = setTimeout(() => { if (WK && WK.undo === u) { WK.undo = null; const el = $('#sheet-root .wk-undo'); if (el) el.remove(); } }, 10000);
  }
  function wkUndo() {
    const u = WK && WK.undo;
    if (!u) return;
    wkRead();
    if (u.card) {
      if (WK.ex.length === 1 && !WK.ex[0].n && !WK.ex[0].sets.some(wkFilledSet)) WK.ex = []; // 全部消したときに出る、空のカード
      WK.ex.splice(Math.min(u.ci, WK.ex.length), 0, u.card);
    } else {
      const c = WK.ex[u.ci];
      if (c) { if (u.last && c.sets.length === 1 && !wkFilledSet(c.sets[0])) c.sets = [u.set]; else c.sets.splice(Math.min(u.si, c.sets.length), 0, u.set); }
    }
    wkUndoSet(null);
    wkAfter(); toast('元に戻しました');
  }
  const wkUndoHtml = (u) => '<div class="wk-undo" role="status"><span>' + esc(u.t) + 'を消しました</span><button type="button" class="btn small" data-act="wk-undo">元に戻す</button></div>';
  /** 「前回と同じを入れる」：空いているセットに前回の数を入れ、前回のほうが多ければセットを足す（入れてあるセットはそのまま） */
  function wkPrevUse(ci) {
    wkRead();
    const c = WK.ex[ci];
    if (!c || !c.n) return;
    const p = wkPrevOf(c.n, WK.d), ps = wkPrevSets(p);
    if (!ps.length) { toast('前回は重さ・回数を入れていませんでした'); return; }
    const n = Math.max(c.sets.length, ps.length), out = [];
    for (let i = 0; i < n; i++) { const x = c.sets[i]; out.push(x && wkFilledSet(x) ? x : ps[i] ? { w: ps[i].w, r: ps[i].r } : x || { w: null, r: null }); }
    while (out.length > ps.length && out.length > 1 && !wkFilledSet(out[out.length - 1])) out.pop();
    if (wkSetCount() - c.sets.length + out.length > WK_MAX) { toast('セットは全部で' + WK_MAX + 'セットまでです', 'err'); return; }
    const same = JSON.stringify(out) === JSON.stringify(c.sets);
    c.sets = out; c.auto = false;
    wkAfter();
    toast(same ? '前回の分は、もう入っています' : '前回（' + mdw(p.d) + '）と同じ数を入れました。違うところは直してください');
  }
  function wkExDel(ci) {
    wkRead();
    const c = WK.ex.splice(ci, 1)[0], n = c ? c.sets.filter(wkFilledSet).length : 0;
    if (!WK.ex.length) WK.ex.push(wkBlank());
    wkUndoSet(c && (c.n || n) ? { ci: ci, card: c, t: (c.n || '種目') + (n ? '（' + n + 'セット）' : '') } : null);
    wkAfter();
  }
  function wkExMove(ci, dir) {
    wkRead();
    const j = ci + dir;
    if (j < 0 || j >= WK.ex.length) return;
    const t = WK.ex[ci]; WK.ex[ci] = WK.ex[j]; WK.ex[j] = t;
    wkUndoSet(null); // 並びが変わると、戻す場所がわからなくなる
    wkAfter();
    const b = $('#sheet-root .wk-ex[data-c="' + j + '"] .wk-mv.' + (dir < 0 ? 'up' : 'dn'));
    if (b && !b.disabled) b.focus(); // 続けて押せるように
  }
  function wkMoreEx() { wkRead(); WK.moreEx = !WK.moreEx; wkRender(); }
  function wkDraftThrow() {
    wkDraftDrop(WK.d);
    const cur = wkOf(me().id, WK.d);
    WK.ex = cur ? wkToEx(cur.items) : [wkBlank()];
    WK.note = cur ? cur.note : ''; WK.restored = false; WK.wait = 0; WK.aiKey = ''; wkUndoSet(null);
    wkRender(); toast('入れかけの内容を捨てました');
  }
  /** ワンタップ：中身の種目をカードで足す（空のカードは置きかえる）。もう入っている種目は足さない（数のないカードなら数を入れる） */
  function wkUseSource(k) {
    wkRead();
    const x = wkSources(WK.d).find((y) => y.k === k);
    if (!x) return;
    const keep = WK.ex.filter((c) => c.n || c.sets.some(wkFilledSet));
    let added = 0;
    wkToEx(x.items).forEach((c) => {
      const same = keep.find((e) => e.n && L.exKey(e.n) === L.exKey(c.n));
      if (same) { if (!same.sets.some(wkFilledSet) && c.sets.some(wkFilledSet)) { same.sets = c.sets; same.auto = false; added++; } return; }
      if (keep.length < WK_MAX_EX && keep.reduce((a, e) => a + e.sets.length, 0) + c.sets.length <= WK_MAX) { keep.push(c); added++; }
    });
    WK.ex = keep.length ? keep : [wkBlank()];
    wkAfter();
    toast(added ? '「' + x.label + '」を入れました。重さや回数を直せます' : '「' + x.label + '」の種目は、もう入っています');
  }
  async function wkSave(btn, clear) {
    wkRead();
    const items = clear ? [] : wkFromEx(WK.ex);
    if (items.some((it) => !it.n)) { sheetError('種目名が空のカードがあります。種目名を入れるか、×で消してください。'); return; }
    if (items.some((it) => [it.w, it.r, it.s].some((v) => v !== null && (!isFinite(v) || v < 0)))) { sheetError('重さ・回数は数で入れてください。'); return; }
    if (items.length > WK_MAX || wkExCount(items) > WK_MAX_EX) { sheetError('セットは全部で' + WK_MAX + 'セット、種目は' + WK_MAX_EX + '個までです。'); return; }
    const note = clear ? '' : (WK.note || '').trim();
    if (!clear && !items.length && !note) { sheetError(WK.had ? '空にするときは「この日の分を消す」を押してください。' : '種目を1つ以上入れてください（ワンタップでも入れられます）。'); return; }
    const m = me(), d = WK.d;
    clearTimeout(wkDraftTimer); wkDraftTimer = 0;
    // 先にこのスマホへしまえたら、待たずに閉じて、裏で送る（2.34.0）。しまえないとき（空きがない など）と「この日の分を消す」は、返事を待つ
    if (!clear && wkDraftSave() && wkDraftMark(d, { q: 1, msg: '', base: WK.base || '' })) {
      const prs = wkPRsFor(wkList(m.id), d, items);
      wkPressed.set(d, 'やったメニューを残しました（' + wkTotText(wkTotals(items)) + '）');
      WK = null; closeSheet(); render();
      if (prs.length) wkCelebrate(prs);
      wkFlush();
      return;
    }
    const sent = wkSig(WK.ex, note), base = WK.base || '', wk0 = WK;
    const here = () => WK === wk0 && wkOpenOn(d); // 待っている間に閉じたり、ほかの画面を開いたりしていないか
    const say = (t) => { if (here()) sheetError(t); else toast(t, 'err'); };
    await busy(btn, async () => {
      try {
        const prs = clear ? [] : wkPRsFor(wkList(m.id), d, items);
        const at = await wkSend(d, items, note, base);
        if (at === null) return;
        if (clear) wkDraftDrop(d);
        else if (here()) {
          wkRead(); wkDraftDrop(d);
          if (wkSig(WK.ex, WK.note) !== sent) { // 待っている間に直していた（2.33.0-t2）：閉じずに残す。前は、直した分が消えていた
            WK.base = at; WK.had = true; wkDraftSave(); render();
            sheetError('ここまでの内容は保存しました。そのあと直した分は、もう一度「保存」を押してください。');
            return;
          }
        } else wkSaved(d, sent, at); // 閉じたあとに直した分があれば、下書きに残す
        if (here()) { WK = null; closeSheet(); }
        render();
        if (prs.length && !$('#sheet-root .sheet')) wkCelebrate(prs);
        else toast(clear ? mdw(d) + 'のやったメニューを消しました' : 'やったメニューを残しました（' + wkTotText(wkTotals(items)) + '）');
      } catch (e) {
        if (e.code === 'conflict') { // そのあいだに、同じ日の記録が変わっていた：今の記録を読んでおく（もう一度押すと、この内容に置きかわる）
          await loadWk(m.id, true);
          const cur = wkOf(m.id, d);
          if (WK && WK.d === d) { WK.base = cur ? cur.at || '' : ''; WK.had = !!cur; }
          say(e.message); return;
        }
        if (clear || !wkWaitErr(e)) { say(e.message + (clear ? '' : '（入れた内容はこのスマホに残してあります）')); return; }
        // つながらない・混んでいる・ログインが切れた：保存待ちにする（2.33.0）。このあと直したら、直した分をもう一度「保存」してもらう（下書きを書き直すと印が消える）
        const dr = wkDraftAll()[wkDraftKey(d)];
        wkDraftMark(d, { q: dr && wkSig(dr.ex, dr.note) === sent ? 1 : 2, msg: '', base: base }); // 送っている間に直していたら、直した分は自動では保存しない
        const why = wkWhy(e);
        if (S.route.name === 'home') render(); // うしろのホームに「まだ保存できていません」を出しておく
        if (here()) sheetError(why + '入れた内容は残してあるので、このまま閉じても大丈夫です。'); else toast(why, 'err');
        if (e.code !== 'auth' && navigator.onLine) { clearTimeout(wkFlushT); wkFlushT = setTimeout(wkFlush, 30000); }
      }
    });
  }
  /** 自己ベストを更新したお祝い（2.28.1） */
  function wkCelebrate(prs) {
    openSheet('自己ベスト更新！', '<div class="wk-cele"><p class="wk-cele-i" aria-hidden="true">🎉</p><ul class="wk-cele-l">' + prs.slice(0, 6).map((x) =>
      '<li><b>' + esc(x.n) + '</b><span class="num">' + esc(wkPRText(x)) + '</span></li>').join('') + '</ul>' +
      '<p class="lead-line small">部員のページの「やった種目」で推移を見られます。</p>' +
      '<div class="actions"><button type="button" class="btn primary" data-act="sheet-close">閉じる</button></div></div>');
  }

  // ---- ホーム：入れる入口。2.30.0：その日の動画を出したあとに「今日のトレーニング」のカード（やったメニュー・マックス） ----
  function homeWkCta(posted) {
    const m = me();
    if (!m || !mePlayer() || !loginAll() || !posted) return '';
    const today = S.data.today;
    // カメラの裏では読まない（2.34.0）：「送る」と重なって遅くなる。閉じて描き直したときに読む
    if (S.wk[m.id] === undefined && !S.wkErr[m.id] && !$('#cam-root .cam')) loadWk(m.id).then(() => { if (S.route.name === 'home') renderBg(); });
    // 読み込む前でも、カードは出しておく（2.34.0）：前に開いたときの内容で。わからなければ「まだない」として出す（動画を出した直後は、ふつうまだない）。届いてちがっていたら、そこで直る
    const cur = wkToday(), skip = !cur && store.get('wkSkip', '') === today;
    const maxBtn = '<button type="button" class="textbtn wk-max" data-act="max-new" data-id="' + m.id + '">' + icon('plus') + 'マックスを入れる</button>';
    if (skip) return '<div class="wk-cta-row"><button type="button" class="textbtn wk-cta" data-act="wk-open" data-d="' + today + '">' + icon('plus') + 'やったメニューを残す（任意）</button>' + maxBtn + '</div>';
    let body;
    if (cur) {
      body = '<p><b>今日のトレーニング</b>やったメニュー：' + cur.ex + '種目・' + cur.sets + 'セット</p>' +
        '<div class="wk-ask-b"><button type="button" class="btn small" data-act="wk-open" data-d="' + today + '">見る・直す</button></div>';
    } else if (wkWaits().some((x) => x.d === today)) { // 入れたのに、まだ保存できていない：もう一度入れるように聞かない（2.33.0）
      body = '<p><b>今日のトレーニング</b>やったメニューは入れてあります（未保存）</p>' +
        '<div class="wk-ask-b"><button type="button" class="btn small" data-act="wk-open" data-d="' + today + '">開く</button></div>';
    } else {
      body = '<p><b>今日のトレーニング</b>今日の1本、おつかれさまでした！今日やったメニューも記録しますか？<small>種目・重さ・回数を残すと、自己ベストと重さの推移が見られます（任意）</small></p>' +
        '<div class="wk-ask-b"><button type="button" class="btn small" data-act="wk-skip">今日はしない</button><button type="button" class="btn primary small" data-act="wk-open" data-d="' + today + '">' + icon('plus') + '記録する</button></div>';
    }
    return '<div class="wk-ask" role="group" aria-label="今日のトレーニング">' + body + '<div class="wk-max-row"><small>マックスを測った日は</small>' + maxBtn + '</div></div>';
  }

  // ---- 自分のページのカレンダー：日を押すと、その日のこと（動画・やったメニュー）。2.30.0 ----
  /** やったメニューを入れられる日か（今日から WK_PAST 日前まで） */
  const wkDayOk = (d) => d <= S.data.today && d >= L.addDays(S.data.today, -WK_PAST);
  /** やったメニューの入口（その日の分があれば「見る・直す」） */
  function wkDayBtn(mid, d, cls) {
    if (!wkDayOk(d)) return '';
    const cur = wkOf(mid, d);
    return '<button type="button" class="btn' + (cls || '') + (cur ? '' : ' primary') + '" data-act="wk-open" data-d="' + d + '">' + icon(cur ? 'check' : 'plus') +
      (cur ? 'やったメニュー（' + wkExCount(cur.items) + '種目）を見る・直す' : 'この日のやったメニューを入れる') + '</button>';
  }
  function openMyDay(d) {
    const m = me();
    if (!m) return;
    const st = L.cellState(S.idx, memberById(m.id), d, S.data.today);
    const cl = clipDayMap(m.id, { from: d, to: d })[d];
    let h = '<p class="lead-line">' + cellOf(st)[1] + '</p>';
    if (cl) h += '<div class="toolbar"><button class="btn" data-act="clip-open" data-id="' + esc(cl.id) + '">' + icon('cam') + 'この日の動画を見る</button></div>';
    if (!Array.isArray(S.wk[m.id])) h += '<p class="empty small loading">やったメニューを読み込んでいます…</p>';
    else if (wkDayOk(d)) {
      const cur = wkOf(m.id, d);
      h += '<h3 class="myday-h">やったメニュー</h3>' + (cur ? '<p>' + wkGroups(cur.items).filter((g) => g.n).map((g) => esc(g.n)).join('、') + '</p>' : '<p class="hint">まだ入れていません（任意）。</p>') +
        '<div class="toolbar">' + wkDayBtn(m.id, d) + '</div>';
    } else h += '<p class="hint">やったメニューを入れられるのは、今日から' + WK_PAST + '日前までです。</p>';
    openSheet(mdw(d), h + '<div class="actions"><button type="button" class="btn" data-act="sheet-close">閉じる</button></div>');
    if (!Array.isArray(S.wk[m.id])) loadWk(m.id).then(() => { if ($('#sheet-root .sheet') && S.sheetDay === d) openMyDay(d); });
    S.sheetDay = d;
  }
  // ---- ホーム（幹部）：この7日で自己ベストを更新した人（2.28.1） ----
  S.wkPR = null; // { at, list, goals, err }
  let wkPRBusy = false;
  function loadWkPR() {
    if (wkPRBusy) return;
    wkPRBusy = true;
    const old = S.wkPR; // 読んでいる間も、今の一覧を出しておく（2.34.0。前は消えて、下の物がずれていた）
    api('wkPRs', { days: 7 }, { bg: true }).then((r) => { S.wkPR = { at: Date.now(), list: r.prs || [], goals: r.goals || [] }; homeKeep('pr', { list: S.wkPR.list, goals: S.wkPR.goals }); })
      .catch((e) => { if (e && e.code === 'relogin') return; S.wkPR = { at: Date.now(), list: old && old.list ? old.list : [], goals: old && old.goals ? old.goals : [], err: e.message || 'error' }; })
      .then(() => { wkPRBusy = false; if (S.route.name === 'home') renderBg(); });
  }
  function homeWkPR() {
    const m = me();
    if (!m || !loginAll() || m.perm === 'guest' || !can('anyStaff')) return '';
    if (!S.wkPR) { const h = homeSeen('pr'); if (h) S.wkPR = { at: 0, list: h.list || [], goals: h.goals || [] }; } // 前に開いたときの一覧（2.34.0）
    if (!S.wkPR || Date.now() - S.wkPR.at > 300000) loadWkPR();
    const st = S.wkPR;
    if (!st) return '';
    return homeWkGoals(st) + homeWkPRList(st);
  }
  /** 目安に届いた人（2.29.0 案2）：重さの目安（ExRx の3種目は 基本・目標・上級、ほかは部で決めた体重×倍率）に、推定1RM がこの7日ではじめて届いた人（サーバーの wkPRs の goals） */
  function homeWkGoals(st) {
    const g = (st.goals || []).filter((x) => memberById(x.m));
    if (!g.length) return '';
    const by = new Map();
    g.forEach((x) => { if (!by.has(x.m)) by.set(x.m, []); by.get(x.m).push(x); });
    const ids = Array.from(by.keys());
    return '<section class="block wk-goals"><div class="block-h"><h2>目安に届いた人</h2><span class="count">この7日・' + ids.length + '人</span></div><ul class="wk-prl">' +
      ids.slice(0, 10).map((id) => { const l = by.get(id);
        return '<li><button type="button" class="wk-prb" data-act="wk-goto" data-id="' + esc(id) + '" data-k="' + esc(L.exKey(l[0].en || l[0].n)) + '"><span class="wk-prn">' + esc(nameOf(id)) + '</span><span class="wk-prx">' +
          l.slice(0, 3).map((x) => '<span><b>' + esc(x.n) + '</b> 推定1RM ' + wkKg(x.rm) + 'kg（' + (x.lv >= 0 && L.EXRX_LV[x.lv] ? L.EXRX_LV[x.lv] : '目安') + ' ' + x.t + 'kg）</span>').join('') + (l.length > 3 ? '<span>ほか' + (l.length - 3) + '種目</span>' : '') + '</span>' + icon('next') + '</button></li>'; }).join('') +
      (ids.length > 10 ? '<li class="more-n">ほか' + (ids.length - 10) + '人</li>' : '') + '</ul><p class="note">推定1RM が、重さの目安にはじめて届いた人です（ベンチプレス・スクワット・デッドリフトは ExRx の基準の 基本・目標・上級。いまの体重で出します）。幹部だけに見えています。</p></section>';
  }
  function homeWkPRList(st) {
    if (!st.list.length) return '';
    const by = new Map();
    st.list.forEach((x) => { if (!memberById(x.m)) return; if (!by.has(x.m)) by.set(x.m, []); const l = by.get(x.m); if (!l.some((y) => L.exKey(y.n) === L.exKey(x.n))) l.push(x); });
    const ids = Array.from(by.keys());
    return '<section class="block wk-prs"><div class="block-h"><h2>自己ベストを更新した人</h2><span class="count">この7日・' + ids.length + '人</span></div><ul class="wk-prl">' +
      ids.slice(0, 10).map((id) => { const l = by.get(id);
        return '<li><button type="button" class="wk-prb" data-act="wk-goto" data-id="' + esc(id) + '" data-k="' + esc(L.exKey(l[0].n)) + '"><span class="wk-prn">' + esc(nameOf(id)) + '</span><span class="wk-prx">' +
          l.slice(0, 3).map((x) => '<span><b>' + esc(x.n) + '</b> ' + esc(wkPRText(x)) + '</span>').join('') + (l.length > 3 ? '<span>ほか' + (l.length - 3) + '種目</span>' : '') + '</span>' + icon('next') + '</button></li>'; }).join('') +
      (ids.length > 10 ? '<li class="more-n">ほか' + (ids.length - 10) + '人</li>' : '') + '</ul><p class="note">やったメニューを残した人の分だけです（幹部だけに見えています）。</p></section>';
  }

  // ---- 部員のページ：やった種目（重さの推移・自己ベスト・総負荷量・これまで） ----
  /** 種目ごとにまとめる。自己ベスト＝いちばん重い重さ（同じ重さなら回数の多い方）。重さのない種目は回数。推定1RM はいちばん高いセット */
  function wkByEx(list) {
    const map = new Map();
    list.slice().sort((a, b) => (a.d < b.d ? -1 : 1)).forEach((x) => x.items.forEach((it) => {
      if (!it.n) return;
      const k = L.exKey(it.n);
      let g = map.get(k);
      if (!g) { g = { name: it.n, n: 0, days: new Set(), pts: {}, best: null, rm: null }; map.set(k, g); }
      g.name = it.n; g.n++; g.days.add(x.d);
      const w = wkN(it.w), r = wkN(it.r);
      const p = g.pts[x.d];
      if (w !== null) { if (!p || p.w === null || w > p.w) g.pts[x.d] = { w: w, r: r }; }
      else if (r !== null && (!p || (p.w === null && r > (p.r || 0)))) g.pts[x.d] = { w: null, r: r };
      const b = g.best, cand = { w: w, r: r, d: x.d };
      if (w !== null ? (!b || b.w === null || w > b.w || (w === b.w && (r || 0) > (b.r || 0))) : (r !== null && (!b || (b.w === null && r > (b.r || 0))))) g.best = cand;
      const rm = wk1rm(w, r);
      if (rm && (!g.rm || rm > g.rm.v)) g.rm = { v: rm, d: x.d };
    }));
    return Array.from(map.values()).filter((g) => g.best).sort((a, b) => b.days.size - a.days.size || (a.name < b.name ? -1 : 1));
  }
  /** 総負荷量（重さ×回数の合計）の棒グラフ。日ごと＝記録した日（新しい14日分）・週ごと＝この週までの10週 */
  function wkVolChart(list, mode) {
    const byD = {};
    list.forEach((x) => { const v = wkTotals(x.items).vol; if (v > 0) byD[x.d] = (byD[x.d] || 0) + v; });
    let bars;
    if (mode === 'week') {
      const ws0 = L.weekStart(S.data.today);
      bars = [];
      for (let i = 9; i >= 0; i--) {
        const ws = L.addDays(ws0, -7 * i);
        let v = 0;
        for (let k = 0; k < 7; k++) v += byD[L.addDays(ws, k)] || 0;
        bars.push({ lab: md(ws) + '〜', v: v, t: md(ws) + '〜の週' });
      }
    } else bars = Object.keys(byD).sort().slice(-14).map((d) => ({ lab: md(d), v: byD[d], t: mdw(d) }));
    if (!bars.some((b) => b.v > 0)) return '<p class="empty small">重さと回数を入れた日の分が、ここに出ます。</p>';
    const W = 320, H = 136, P = 6, top = 18, bot = 22, bw = (W - P * 2) / bars.length, barW = Math.min(bw * 0.66, 24);
    const max = Math.max(...bars.map((b) => b.v)), step = Math.ceil(bars.length / 7);
    const x = (i) => P + bw * i + bw / 2;
    return '<svg class="bchart wk-vol" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="総負荷量の' + (mode === 'week' ? '週ごと' : '日ごと') + 'の推移">' +
      bars.map((b, i) => { const bh = b.v / max * (H - top - bot);
        return '<rect x="' + (x(i) - barW / 2).toFixed(1) + '" y="' + (H - bot - bh).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(bh, b.v ? 1 : 0).toFixed(1) + '" rx="2"><title>' + b.t + ' ' + wkVolText(b.v) + '</title></rect>' +
          ((bars.length - 1 - i) % step === 0 ? '<text x="' + x(i).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + b.lab + '</text>' : ''); }).join('') +
      '<text x="2" y="12" class="ax">' + wkVolText(max) + '</text></svg>';
  }
  function wkBlock(m) {
    if (!wkCanSee(m.id)) return '';
    dictNeed(); // 種目の同じさ・部位・重さの目安に使う
    const st = S.wk[m.id], mine = me().id === m.id;
    if (st === undefined && !S.wkErr[m.id]) loadWk(m.id).then(() => { if (S.route.name === 'member') renderBg(); });
    const head = '<section class="block wk-block"><div class="block-h"><h2>やった種目</h2>' + (mine && mePlayer() ? '<span class="bh-a"><button class="btn small" data-act="wk-open" data-d="' + S.data.today + '">' + icon('plus') + '今日の分</button><button class="btn small" data-act="wk-pick">日付を選ぶ</button></span>' : '') + '</div>';
    if (S.wkErr[m.id]) return head + '<p class="empty small clip-err" role="alert">読み込めませんでした。<button type="button" class="btn small" data-act="wk-retry" data-id="' + m.id + '">もう一度</button></p></section>';
    if (!Array.isArray(st)) return head + '<p class="empty small loading">読み込んでいます…</p></section>';
    const note = '<p class="note">' + (mine ? '自分と幹部（管理者・マネージャー・主将・副主将）だけが見られます。' : '本人と幹部だけが見られます。') + '推定1RM は「重さ×(1＋回数÷40)」です。</p>';
    if (!st.length) return head + '<p class="empty small">' + (mine ? 'まだ残していません。やった日に「今日の分」から種目・重さ・回数を入れると、ここに重さの推移と自己ベストが出ます。' : 'まだ残していません。') + '</p>' + note + '</section>';
    const ex = wkByEx(st);
    const sel = ex.find((g) => L.exKey(g.name) === S.wkEx) || ex[0];
    const prs = wkPRSet(st);
    // 体重比（2.28.1）：自己ベストの日かそれより前のいちばん近い体重（なければいちばん新しい体重）
    const bw = (typeof bodyOf === 'function' ? bodyOf(m.id) : []).filter((b) => b[3]);
    const bwAt = (d) => { let v = null; bw.forEach((b) => { if (b[2] <= d) v = b[3]; }); return v || (bw.length ? bw[bw.length - 1][3] : null); };
    let h = head;
    if (ex.length) {
      // 重さの目安とくらべる（2.29.0 案2）：いまの体重での目安（体重の「重さの目安」と同じ）と、推定1RM のいちばん高いセット。
      // ExRx の種目は 基本・目標・上級 の3つに分けた棒（届いた段階は塗りつぶし、いまの段階は途中まで）と「次の段階まで あと○kg」
      const bwNow = bw.length ? bw[bw.length - 1][3] : null;
      const shown = ex.slice(0, 12), lifts = new Map(shown.map((g) => [g, wkLiftOf(g.name)]));
      const hasEx = shown.some((g) => (lifts.get(g) || {}).ex), hasOwn = shown.some((g) => lifts.get(g) && !lifts.get(g).ex);
      const goalHtml = (g) => {
        const lift = lifts.get(g), ts = wkTargets(lift, bwNow);
        if (!ts || !g.rm) return '';
        const v = Math.round(g.rm.v * 10) / 10, kg = (x) => (Math.round(x * 10) / 10).toFixed(1);
        if (!lift.ex) {
          const t = ts[0], ok = v >= t, d = Math.abs(v - t);
          return '<span class="wk-goal' + (ok ? ' ok' : '') + '"><span class="wk-gbar"><i style="width:' + Math.min(100, Math.round(v / t * 100)) + '%"></i></span>' +
            '<small>目安 ' + t + 'kg（体重×' + lift.ratio + '）</small><b>' + (ok ? '達成' + (d >= 0.05 ? '（+' + kg(d) + 'kg）' : '') : 'あと ' + kg(d) + 'kg（' + Math.floor(v / t * 100) + '%）') + '</b></span>';
        }
        const lv = ts.filter((t) => v >= t).length, LV = L.EXRX_LV;
        const segs = ts.map((t, i) => { const lo = i ? ts[i - 1] : 0, f = Math.max(0, Math.min(1, (v - lo) / (t - lo)));
          return '<span' + (i < lv ? ' class="on"' : '') + '><span class="sb"><i style="width:' + Math.round(f * 100) + '%"></i></span><em>' + LV[i] + '</em></span>'; }).join('');
        const st = lv ? LV[lv - 1] + ' 達成' : 'あと ' + kg(ts[0] - v) + 'kg で' + LV[0];
        const nw = (x) => '<span class="nw">' + x + '</span>';
        const next = !lv ? LV[0] + ' ' + ts[0] + 'kg' : lv < 3 ? nw(LV[lv] + ' ' + ts[lv] + 'kg まで') + ' ' + nw('あと ' + kg(ts[lv] - v) + 'kg') : LV[2] + ' ' + ts[2] + 'kg' + (v - ts[2] >= 0.05 ? '（+' + kg(v - ts[2]) + 'kg）' : '');
        return '<span class="wk-goal wk-lv' + (lv ? ' ok' : '') + '" title="' + ts.map((t, i) => LV[i] + ' ' + t + 'kg').join('・') + '"><span class="wk-segs">' + segs + '</span>' +
          '<b>' + st + '</b><small>' + next + '</small></span>';
      };
      h += '<h3 class="sub3">自己ベスト</h3>' +
        (hasEx || hasOwn ? '<p class="wk-goal-note">' + (bwNow ? '推定1RM を、体重 ' + bwNow + 'kg での重さの目安とくらべます' + (hasEx ? '（ベンチプレス・スクワット・デッドリフトは ExRx の基準の 基本・目標・上級）' : '（部で決めた体重×倍率）') + '。' : '体重を入れると、重さの目安とくらべられます。') + '</p>' : '') +
        '<ul class="lifts wk-best">' + shown.map((g) => {
        const b = g.best;
        return '<li class="' + (g === sel ? 'on' : '') + '"><button type="button" class="wk-exbtn" data-act="wk-ex" data-k="' + esc(L.exKey(g.name)) + '" aria-pressed="' + (g === sel) + '">' +
          '<span class="lf-n">' + esc(g.name) + '</span><span class="lf-v">' + (b.w !== null ? '<b class="num">' + b.w + '</b>kg' + (b.r ? '×' + b.r + '回' : '') : '<b class="num">' + b.r + '</b>回') + '</span>' +
          '<small>' + md(b.d) + (g.rm ? '・推定1RM ' + wkKg(g.rm.v) + 'kg' : '') + (b.w && bwAt(b.d) ? '・体重の' + (b.w / bwAt(b.d)).toFixed(2) + '倍' : '') + '・' + g.days.size + '日</small>' + goalHtml(g) + '</button></li>';
      }).join('') + '</ul>';
      if (sel) {
        const days = Object.keys(sel.pts).sort();
        const useW = days.some((d) => sel.pts[d].w !== null);
        const rows = days.filter((d) => (useW ? sel.pts[d].w !== null : sel.pts[d].r !== null)).map((d) => [0, 0, d, useW ? sel.pts[d].w : sel.pts[d].r]);
        h += '<h3 class="sub3">' + esc(sel.name) + 'の' + (useW ? '重さ' : '回数') + 'の推移<small>その日のいちばん' + (useW ? '重い重さ' : '多い回数') + '</small></h3>' +
          (rows.length >= 2 ? bodyChart(rows, 3, useW ? 'kg' : '回', null) : '<p class="empty small">2日分以上残すと、推移のグラフが出ます。</p>');
      }
    }
    h += wkPartsHtml(st);
    // 総負荷量の推移（2.29.0）：日ごと・週ごと
    const vm = S.wkVolMode === 'week' ? 'week' : 'day';
    h += '<div class="wk-volh"><h3 class="sub3">総負荷量の推移<small>重さ×回数の合計</small></h3><div class="seg small wk-volseg" role="group" aria-label="総負荷量のまとめ方">' +
      [['day', '日ごと'], ['week', '週ごと']].map((x) => '<button type="button" data-act="wk-vol" data-v="' + x[0] + '" aria-pressed="' + (vm === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div>' +
      wkVolChart(st, vm);
    h += '<details class="goal-more"><summary>これまでのやったメニュー（' + st.length + '日）</summary><ul class="wk-hist">' + st.map((x) =>
      '<li><div class="wk-hd"><span class="ex-d">' + mdw(x.d) + '</span>' + (mine && x.d >= L.addDays(S.data.today, -WK_PAST) ? '<button type="button" class="textbtn" data-act="wk-open" data-d="' + x.d + '">直す</button>' : '') + '</div>' +
      '<p class="wk-dt">' + esc(wkTotText(wkTotals(x.items))) + '</p>' +
      '<ul class="wk-items">' + wkItemsHtml(x.items, x.d, prs) + '</ul>' +
      (x.note ? '<p class="wk-note">' + esc(x.note) + '</p>' : '') + '</li>').join('') + '</ul></details>';
    return h + note + '</section>';
  }
  /** 部位ごとのセット数（2.29.0 案3）：この7日。種目の部位は「種目の動画」に登録した部位（1つの種目を、登録したすべての部位で数える） */
  const WK_PARTS = ['胸', '肩', '背中', '腕', '腹', '脚', '尻', '首'];
  function wkPartsHtml(list) {
    const today = S.data.today, from = L.addDays(today, -6);
    const cnt = {}, last = {}, unknown = [];
    let any = 0;
    list.forEach((x) => {
      if (x.d > today) return;
      const inWeek = x.d >= from;
      x.items.forEach((it) => {
        if (!it.n) return;
        const n = wkN(it.s) || 1, def = wkExForParts(it.n), parts = def && Array.isArray(def.parts) ? def.parts : [];
        if (inWeek) any += n;
        if (!parts.length) { if (inWeek && unknown.indexOf(it.n) < 0) unknown.push(it.n); return; }
        parts.forEach((p) => { if (inWeek) cnt[p] = (cnt[p] || 0) + n; if (!last[p] || x.d > last[p]) last[p] = x.d; });
      });
    });
    const head = '<h3 class="sub3">部位ごとのセット数<small>この7日（' + md(from) + '〜' + md(today) + '）</small></h3>';
    if (!any) return '<div class="wk-parts-box">' + head + '<p class="empty small">この7日は、まだ記録がありません。</p></div>';
    const parts = WK_PARTS.concat(cnt['全身'] ? ['全身'] : []);
    const max = Math.max(1, ...parts.map((p) => cnt[p] || 0));
    const zero = WK_PARTS.filter((p) => !cnt[p]);
    return '<div class="wk-parts-box">' + head + '<ul class="wk-parts">' + parts.map((p) => {
      const c = cnt[p] || 0;
      return '<li class="' + (c ? '' : 'zero') + '"><span class="pn">' + p + '</span><span class="pb"><i style="width:' + Math.round(c / max * 100) + '%"></i></span><b class="num">' + c + '</b>' +
        '<small>' + (last[p] ? '最後 ' + wkAgoText(last[p]) : 'まだなし') + '</small></li>';
    }).join('') + '</ul>' +
      (zero.length && zero.length < WK_PARTS.length ? '<p class="wk-pwarn">' + zero.join('・') + ' は、この7日 0セットです</p>' : '') +
      (unknown.length ? '<p class="note">部位がわからない種目：' + esc(unknown.slice(0, 6).join('・')) + (unknown.length > 6 ? 'ほか' + (unknown.length - 6) + '種目' : '') + '（辞典にない種目です。幹部が「種目一覧」で部の種目として登録すると数えます）</p>' : '') +
      '<p class="note">種目辞典の部位で数えます（部の種目は、登録した部位）。1つの種目を、そのすべての部位で数えます。</p></div>';
  }
  function wkPick() {
    const today = S.data.today;
    openSheet('日付を選ぶ', '<form data-form="wkpick" class="form"><label>どの日のやったメニューを入れますか<input type="date" name="d" value="' + today + '" min="' + L.addDays(today, -WK_PAST) + '" max="' + today + '" required></label>' +
      '<p class="hint">' + WK_PAST + '日前の分まで入れられます。</p><p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">次へ</button></div></form>');
  }
  // ===== src/app/17-exdict.js：種目辞典（約970種目・探す・記録の種目選び・種目のページ・辞典にない種目） =====
  // ---------- 種目辞典（2.29.0）：部の独自の約970種目（media/exdict.json。作り方は dev/exdict-build.js） ----------
  // 1種目＝日本語名・英語名・別名（略語）・部位・器具・動画（SAVAS・LIFE FIT）・SmartWorkout のページ・YouTube のやり方の動画（2.29.0-t8。どれもない種目に。リンクで開くだけ）。
  // 使う所：記録の種目選び（探して選ぶ。なければ自由に入れる）・種目一覧（全員が全部見られる）・メニューの「フォーム」・部位ごとのセット数・前回の数字・重さの目安。
  // 部で登録した種目（S.data.exercises。シート「種目の動画」）があれば、そちらが先（名前→別の書き方→動画の順で、同じ辞典の種目につなぐ）
  let DICT = null, dictLoading = null, DICT_ERR = 0; // DICT_ERR：読めなかった時刻（F-010）
  const EXD_SW = 'https://smartworkout.app/ja/exercise-library/';
  const exdVideoUrl = (k) => (k.slice(0, 3) === 'lf:' ? 'https://www.youtube.com/watch?v=' + k.slice(3) : 'https://www.instagram.com/reel/' + k.slice(3) + '/');
  /** 辞典の YouTube の動画（yt＝ID、ショートは shorts/ID）。アプリの中では流さず、YouTube で開く */
  const exdYtUrl = (y) => 'https://www.youtube.com/' + (y.indexOf('shorts/') === 0 ? y : 'watch?v=' + y);
  /** 動画も解説もない種目：YouTube の検索結果を開くだけ（「種目名 やり方」） */
  const exdYouTube = (name) => 'https://www.youtube.com/results?search_query=' + encodeURIComponent(name + ' やり方');
  function loadDict() {
    if (DICT) return Promise.resolve(DICT);
    if (!dictLoading) {
      DICT_ERR = 0;
      dictLoading = fetch('media/exdict.json?v=' + VERSION).then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .then((d) => {
          DICT = d.items.map((o) => ({ id: o.id, name: o.n, en: o.e || '', aliases: o.a || [], parts: o.p || [], gear: o.g || [],
            videos: (o.v || []).map((k) => ({ key: k, vid: k.slice(3), url: exdVideoUrl(k) })), sw: o.sw ? EXD_SW + o.sw : '',
            yt: o.yt ? exdYtUrl(o.yt) : '', ytEn: o.yl === 'en' }));
          exdAfterLoad();
          return DICT;
        })
        .catch(() => { dictLoading = null; DICT_ERR = Date.now(); exdAfterLoad(); return null; }); // 読めなかった：「読み込んでいます…」のまま止めず、［もう一度］を出す（F-010）
    }
    return dictLoading;
  }
  /** 画面が辞典を使うとき：まだ無ければ読む。読めなかった直後（30秒）は、勝手に何度も読み直さない（［もう一度］で読む） */
  function dictNeed() { if (!DICT && !dictLoading && (!DICT_ERR || Date.now() - DICT_ERR > 30000)) loadDict(); }
  /** 辞典がまだ無いときの文：読み込み中か、読めなかった（［もう一度］） */
  function dictWait(cls) {
    return DICT_ERR && !dictLoading ? '<p class="' + (cls || 'empty small') + ' dict-err" role="alert">種目辞典を読み込めませんでした。<button type="button" class="btn small" data-act="dict-retry">もう一度</button></p>'
      : '<p class="' + (cls || 'empty small') + '">種目辞典を読み込んでいます…</p>';
  }
  // ---------- 種目の説明（部で書いたもの）と「効く筋肉」の図（2.30.0・第7弾） ----------
  // media/exguide.json（作り方は dev/exguide-build.js）：辞典の ID → { m: {筋肉のキー: 2（メイン）| 1（サブ）}, s: やり方, p: ポイント, c: 気をつけること }
  // 図：muscle-base.webp（ChatGPT で作った前と後ろの体。灰色の筋肉）＋ muscle-map.png（どの画素がどの筋肉か。値＝番号×9、255＝筋肉でない）。
  // どちらも 1280×1212（2.31.1 で2倍にして、筋肉の線にそって作り直した。作り方は dev/muscle-map-build.py）。
  // 効く筋肉だけ、灰色の濃さ（筋の線）を残したまま、メイン＝赤・サブ＝うすい赤にぬる（画面の canvas で）。白い線は白いまま、黒い線は黒いまま
  const MUSCLES = [['neck', '首'], ['traps_u', '僧帽筋（上部）'], ['traps_m', '僧帽筋（中部・下部）'], ['delt_f', '三角筋（前部）'], ['delt_s', '三角筋（中部）'], ['delt_r', '三角筋（後部）'],
    ['chest_u', '大胸筋（上部）'], ['chest_l', '大胸筋（中部・下部）'], ['serratus', '前鋸筋'], ['biceps', '上腕二頭筋'], ['brachialis', '上腕筋'], ['triceps', '上腕三頭筋'],
    ['forearm_f', '前腕（手のひら側）'], ['forearm_e', '前腕（手の甲側）'], ['abs', '腹直筋'], ['obliques', '腹斜筋'], ['lats', '広背筋'], ['teres', '棘下筋・大円筋'], ['erectors', '脊柱起立筋'],
    ['glute_max', '大殿筋'], ['glute_med', '中殿筋'], ['hipflex', '腸腰筋・大腿筋膜張筋'], ['adductors', '内転筋'], ['quads', '大腿四頭筋'], ['hams', 'ハムストリングス'],
    ['calves', '腓腹筋'], ['soleus', 'ヒラメ筋'], ['tibialis', '前脛骨筋']];
  const MUSCLE_IX = {}; MUSCLES.forEach((m, i) => { MUSCLE_IX[m[0]] = i; });
  // 同じ筋肉の部分が全部そろったら、まとめた名前で書く（例：大胸筋（上部）＋（中部・下部）→ 大胸筋）
  const MUSCLE_JOIN = [[['chest_u', 'chest_l'], '大胸筋'], [['traps_u', 'traps_m'], '僧帽筋'], [['delt_f', 'delt_s', 'delt_r'], '三角筋'], [['forearm_f', 'forearm_e'], '前腕'], [['calves', 'soleus'], 'ふくらはぎ（腓腹筋・ヒラメ筋）']];
  /** 筋肉のキーの並び → 「大胸筋・上腕三頭筋」 */
  function muscleNames(keys) {
    const left = keys.slice(), out = [];
    MUSCLE_JOIN.forEach((j) => { if (j[0].every((k) => left.indexOf(k) >= 0)) { out.push({ at: Math.min.apply(null, j[0].map((k) => MUSCLE_IX[k])), t: j[1] }); j[0].forEach((k) => left.splice(left.indexOf(k), 1)); } });
    left.forEach((k) => out.push({ at: MUSCLE_IX[k], t: MUSCLES[MUSCLE_IX[k]][1] }));
    return out.sort((a, b) => a.at - b.at).map((x) => x.t).join('・');
  }
  let EXGUIDE = null, exGuideLoading = null, MIMG = null, GUIDE_ERR = 0;
  function loadGuide() {
    if (EXGUIDE) return Promise.resolve(EXGUIDE);
    if (!exGuideLoading) {
      GUIDE_ERR = 0;
      exGuideLoading = fetch('media/exguide.json?v=' + VERSION).then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .then((d) => { EXGUIDE = d.items || {}; const k = $('#sheet-root .exguide-wait'); if (k) openExEntry(k.dataset.k); return EXGUIDE; })
        .catch(() => { exGuideLoading = null; GUIDE_ERR = 1; const k = $('#sheet-root .exguide-wait'); if (k) openExEntry(k.dataset.k); if (S.route.name === 'exlist' && !$('#sheet-root').innerHTML) exl2Render(); return null; });
    }
    return exGuideLoading;
  }
  /** 図の2枚を読み、画素の値を覚える（1回だけ） */
  function muscleImgs() {
    if (!MIMG) {
      const one = (src) => new Promise((ok, ng) => { const im = new Image(); im.onload = () => ok(im); im.onerror = ng; im.src = src; });
      MIMG = Promise.all([one('muscle-base.webp?v=2'), one('muscle-map.png?v=2')]).then((a) => {
        const w = a[0].naturalWidth, h = a[0].naturalHeight, c = document.createElement('canvas');
        c.width = w; c.height = h;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(a[0], 0, 0); const base = x.getImageData(0, 0, w, h);
        x.clearRect(0, 0, w, h); x.drawImage(a[1], 0, 0, w, h); const map = x.getImageData(0, 0, w, h).data;
        const lab = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i++) { const v = map[i * 4]; lab[i] = v >= 250 ? 255 : Math.round(v / 9); }
        return { w: w, h: h, base: base, lab: lab };
      }).catch((e) => { MIMG = null; throw e; });
    }
    return MIMG;
  }
  /** 効く筋肉をぬった図を canvas に描く */
  function paintMuscles(cv) {
    let lv = {};
    try { lv = JSON.parse(cv.dataset.lv || '{}'); } catch (e) { /* 空のまま */ }
    const want = new Uint8Array(MUSCLES.length);
    Object.keys(lv).forEach((k) => { if (MUSCLE_IX[k] != null) want[MUSCLE_IX[k]] = lv[k]; });
    muscleImgs().then((M) => {
      if (!cv.isConnected) return;
      cv.width = M.w; cv.height = M.h;
      const x = cv.getContext('2d'), img = x.createImageData(M.w, M.h), o = img.data, b = M.base.data;
      const C2 = [208, 24, 44], C1 = [240, 140, 150];
      for (let i = 0; i < M.w * M.h; i++) {
        const g = b[i * 4], l = M.lab[i], w = l < want.length ? want[l] : 0, j = i * 4;
        o[j] = o[j + 1] = o[j + 2] = g;
        if (w) {
          // 筋肉の灰色（100〜236）だけをぬる。白い線（236より明るい）と黒い線（100より暗い）は元のまま、そのあいだはなめらかに
          const a = Math.max(0, Math.min(1, (236 - g) / 46)) * Math.max(0, Math.min(1, (g - 100) / 40));
          if (a > 0) {
            const f = g / 188, c = w === 2 ? C2 : C1;
            o[j] = g + (Math.min(255, c[0] * f) - g) * a; o[j + 1] = g + (Math.min(255, c[1] * f) - g) * a; o[j + 2] = g + (Math.min(255, c[2] * f) - g) * a;
          }
        }
        o[j + 3] = 255;
      }
      x.putImageData(img, 0, 0);
      cv.classList.add('ready');
    }).catch(() => { cv.closest('.mfig') && cv.closest('.mfig').classList.add('nofig'); });
  }
  /** 種目のページに出す「効く筋肉」「やり方」「ポイント」「気をつけること」 */
  function exGuideHtml(g) {
    const keys = (lv) => MUSCLES.map((m) => m[0]).filter((k) => g.m[k] === lv);
    const main = keys(2), sub = keys(1);
    return '<h3>効く筋肉</h3><figure class="mfig"><canvas class="mfig-c" width="640" height="606" data-lv="' + esc(JSON.stringify(g.m)) + '" role="img" aria-label="効く筋肉の図：メイン ' + esc(muscleNames(main)) + (sub.length ? '、サブ ' + esc(muscleNames(sub)) : '') + '"></canvas>' +
      '<figcaption><span class="mf-k"><i class="mf-main"></i>メイン</span>' + esc(muscleNames(main)) + (sub.length ? '<br><span class="mf-k"><i class="mf-sub"></i>サブ</span>' + esc(muscleNames(sub)) : '') + '</figcaption></figure>' +
      '<h3>やり方</h3><ol class="exsteps">' + g.s.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ol>' +
      (g.p && g.p.length ? '<h3>ポイント</h3><ul class="dots exgpoints">' + g.p.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') +
      (g.c && g.c.length ? '<h3>気をつけること</h3><ul class="dots excaution">' + g.c.map((t) => '<li>' + esc(t) + '</li>').join('') + '</ul>' : '') +
      '<p class="hint exgnote">部で書いた説明です。体に合わないときは無理をせず、幹部に相談してください。</p>';
  }

  /** 辞典が届いたら、使っている所を新しくする（入力中のシートは作り直さない） */
  function exdAfterLoad() {
    if (EXS) exsRender();
    if (WK && $('#sheet-root form[data-form="workout"]')) wkLive();
    if (!$('#sheet-root').innerHTML && S.data && ['menus', 'member', 'exlist'].indexOf(S.route.name) >= 0) renderBg();
  }

  // ---- 同じ種目かどうか ----
  let EXI = null;
  function exIndex() {
    const reg = S.data ? exList() : []; // 部で登録した種目（ポイントが空なら動画元の説明で補ったもの）
    if (EXI && EXI.reg === reg && EXI.dict === DICT) return EXI;
    const dk = new Map(), dv = new Map(), rk = new Map(), link = new Map(), linked = new Set();
    (DICT || []).forEach((d) => {
      [d.name].concat(d.aliases).forEach((n) => { const k = L.exFold(n); if (k && !dk.has(k)) dk.set(k, d); });
      d.videos.forEach((v) => { if (!dv.has(v.vid)) dv.set(v.vid, d); });
    });
    reg.forEach((x) => {
      const names = [x.name].concat(x.aliases || []);
      let d = null;
      for (const n of names) { d = dk.get(L.exFold(n)) || null; if (d) break; }
      if (!d) d = dv.get(vidKey(x.video)) || null;
      if (d) { link.set(x.id, d); linked.add(d.id); }
      names.forEach((n) => { const k = L.exFold(n); if (k && !rk.has(k)) rk.set(k, x); });
    });
    EXI = { reg: reg, dict: DICT, dk: dk, dv: dv, rk: rk, link: link, linked: linked, all: null, byKey: null, match: null };
    return EXI;
  }
  /** その名前の種目：{reg: 部で登録した種目, dict: 辞典の種目}（名前のゆれは exFold でそろえる）。どちらにもなければ null */
  function exResolve(n) {
    const ix = exIndex(), k = L.exFold(n);
    if (!k) return null;
    const r = ix.rk.get(k);
    if (r) return { reg: r, dict: ix.link.get(r.id) || null };
    const d = ix.dk.get(k);
    return d ? { reg: null, dict: d } : null;
  }
  /** くらべるときの鍵：辞典の種目なら d:ID、部で登録しただけの種目なら x:ID、どちらでもなければ名前（k:） */
  function exCanonKey(n) { const x = exResolve(n); return x ? (x.dict ? 'd:' + x.dict.id : 'x:' + x.reg.id) : 'k:' + L.exFold(n); }

  // ---- 一覧（部で登録した種目＋辞典。1つの種目は1つにまとめる） ----
  function exEntry(r, d) {
    const name = r ? r.name : d.name, fk = L.exFold(name);
    const videos = [];
    if (r && r.video) videos.push({ url: r.video, vid: vidKey(r.video), reg: true });
    (d ? d.videos : []).forEach((v) => { if (!videos.some((y) => y.vid && y.vid === v.vid)) videos.push({ url: v.url, vid: v.vid }); });
    const aliases = [];
    (r ? r.aliases || [] : []).concat(d ? [d.name].concat(d.aliases) : []).forEach((a) => { const k = L.exFold(a); if (k && k !== fk && !aliases.some((b) => L.exFold(b) === k)) aliases.push(a); });
    return {
      key: d ? 'd:' + d.id : 'x:' + r.id, reg: r, dict: d, name: name, en: d ? d.en : '', aliases: aliases,
      parts: r && r.parts && r.parts.length ? r.parts : d ? d.parts : [], gear: r && r.gear && r.gear.length ? r.gear : d ? d.gear : [],
      videos: videos, sw: d ? d.sw : '', yt: d ? d.yt : '', ytEn: !!(d && d.ytEn), points: (r && r.points) || '', psrc: (r && r.points && r.autoSrc) || '', // psrc：ポイントを動画元の説明で補ったときの出どころ
      fk: fk, ak: aliases.map(L.exFold), ek: d ? L.exFold(d.en) : ''
    };
  }
  function exEntries() {
    const ix = exIndex();
    if (ix.all) return ix.all;
    const out = ix.reg.map((x) => exEntry(x, ix.link.get(x.id) || null));
    (DICT || []).forEach((d) => { if (!ix.linked.has(d.id)) out.push(exEntry(null, d)); });
    ix.all = out;
    ix.byKey = new Map(out.map((e) => [e.key, e]));
    return out;
  }
  const exEntryByKey = (key) => { exEntries(); return exIndex().byKey.get(key) || null; };
  const exEntryOf = (n) => { const x = exResolve(n); return x ? exEntryByKey(x.dict ? 'd:' + x.dict.id : 'x:' + x.reg.id) : null; };
  /** 部位を数えるときの種目：名前・別名が同じ種目。なければ前から合う種目（「ベンチプレス（ナロー）」→ ベンチプレス） */
  function exPartsDef(n) {
    const e = exEntryOf(n);
    if (e) return e;
    const ix = exIndex();
    if (!ix.match) ix.match = exEntries().map((x) => ({ name: x.name, aliases: x.aliases, parts: x.parts, e: x }));
    const m = L.exMatch(ix.match, n);
    return m ? m.e : null;
  }
  /** メニューの「フォーム」に使う種目（動画か SmartWorkout のページか YouTube の動画があるもの）。L.exMatch・exInText の形 */
  function exMenuList() {
    const ix = exIndex();
    if (!ix.menu) ix.menu = exEntries().filter((e) => e.videos.length || e.sw || e.yt).map((e) => ({ id: e.key, name: e.name, aliases: e.aliases, video: e.videos.length ? e.videos[0].url : '', sw: e.sw, yt: e.yt, ytEn: e.ytEn, gear: e.gear, parts: e.parts }));
    return ix.menu;
  }

  // ---- 探す：名前がぴったり → 別名がぴったり → 名前のお尻 → 名前の頭 → 別名のお尻 → 別名の頭 → 名前の途中 → 別名の途中 → 英語名 ----
  // 種目名は後ろが「何の種目か」なので、お尻で合う名前を頭で合う名前より先に
  //（「スクワット」→ ワイドスクワット・ブルガリアンスクワット が スクワットアブダクション より先、「ロウ」→ ベントオーバーロウ が ロウワーバックアーチ より先）
  const exEnds = (s, k) => s.length > k.length && s.lastIndexOf(k) === s.length - k.length;
  function exRank(e, k) {
    if (!k) return 9;
    if (e.fk === k) return 0;
    if (e.ak.indexOf(k) >= 0) return 1;
    if (exEnds(e.fk, k)) return 2;
    if (e.fk.indexOf(k) === 0) return 2.5;
    if (e.ak.some((a) => exEnds(a, k))) return 3;
    if (e.ak.some((a) => a.indexOf(k) === 0)) return 3.5;
    if (e.fk.indexOf(k) > 0) return 4;
    if (e.ak.some((a) => a.indexOf(k) > 0)) return 5;
    if (e.ek && e.ek.indexOf(k) >= 0) return 6;
    return 99;
  }
  /** よく使う種目を先に：自分が前にやった（mine）・部で登録した・動画がある */
  const exPop = (e, mine) => (mine && mine.get(e.key) ? 100 + mine.get(e.key) : 0) + (e.reg ? 20 : 0) + (e.videos.length ? 5 : 0) + (e.sw ? 2 : 0);
  function exSearch(q, part, mine) {
    const k = L.exFold(q), res = [];
    exEntries().forEach((e) => {
      if (part && e.parts.indexOf(part) < 0) return;
      const r = exRank(e, k);
      if (r < 99) res.push({ e: e, r: r, p: exPop(e, mine) });
    });
    res.sort((a, b) => a.r - b.r || b.p - a.p || a.e.name.length - b.e.name.length || (a.e.name < b.e.name ? -1 : a.e.name > b.e.name ? 1 : 0));
    return res.map((x) => x.e);
  }
  /** 記録に入れる名前：辞典の名前。その名前が部で登録した別の種目の書き方になっているときは、この種目に合う別名を使う */
  function exPickName(e) {
    const ok = (n) => { const x = exResolve(n); return x && (x.dict ? 'd:' + x.dict.id : 'x:' + x.reg.id) === e.key; };
    if (ok(e.name)) return e.name;
    return e.aliases.find(ok) || e.name;
  }
  const exMetaText = (e) => e.parts.join('・') + (e.gear.length ? '｜' + e.gear.join('・') : '');

  // ---- 記録の種目選び（入力欄の下に出る一覧）。2.29.0：辞典から探して選ぶ。なければ打った名前のまま ----
  let EXS = null; // { input, box, part, sel, mine }
  let exsQuiet = null; // 一覧を閉じたあとに送る input（前回の数字などを直すため）では、一覧を開き直さない
  function exsMine() {
    const m = new Map();
    wkList(me().id).forEach((x) => x.items.forEach((it) => { if (it.n) { const k = exCanonKey(it.n); m.set(k, (m.get(k) || 0) + 1); } }));
    return m;
  }
  function exsOpen(input) {
    const box = input.closest('.wk-ex') && input.closest('.wk-ex').querySelector('.exs');
    if (!box) return;
    if (EXS && EXS.input !== input) exsClose();
    if (!EXS) EXS = { input: input, box: box, part: '', sel: -1, mine: exsMine() };
    dictNeed();
    exsRender();
  }
  function exsClose() {
    if (!EXS) return;
    EXS.box.hidden = true; EXS.box.innerHTML = '';
    if (EXS.input) EXS.input.setAttribute('aria-expanded', 'false');
    EXS = null;
  }
  function exsList() {
    const q = EXS.input.value.trim();
    if (!q && !EXS.part) {
      // 何も打っていない：自分が前にやった種目（多い順）
      const keys = Array.from(EXS.mine.entries()).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
      return { head: keys.length ? '前にやった種目' : '', list: keys.map(exEntryByKey).filter(Boolean).slice(0, 8) };
    }
    return { head: '', list: exSearch(q, EXS.part, EXS.mine).slice(0, q ? 20 : 40) };
  }
  function exsRender() {
    if (!EXS || !document.body.contains(EXS.input)) { EXS = null; return; }
    const q = EXS.input.value.trim(), x = exsList();
    EXS.items = x.list;
    if (EXS.sel >= x.list.length) EXS.sel = -1;
    const exact = q && x.list.some((e) => e.fk === L.exFold(q) || e.ak.indexOf(L.exFold(q)) >= 0);
    EXS.box.innerHTML = '<div class="exs-parts seg small" role="group" aria-label="部位で絞る">' + [''].concat(EX_PARTS).map((p) =>
      '<button type="button" data-act="exs-part" data-v="' + p + '" aria-pressed="' + (EXS.part === p) + '">' + (p || 'すべて') + '</button>').join('') + '</div>' +
      (x.head ? '<p class="exs-h">' + x.head + '</p>' : '') +
      (x.list.length ? '<ul class="exs-l" role="listbox" aria-label="種目の候補">' + x.list.map((e, i) =>
        '<li role="option" aria-selected="' + (i === EXS.sel) + '"><button type="button" class="exs-i' + (i === EXS.sel ? ' on' : '') + '" data-act="exs-pick" data-k="' + esc(e.key) + '">' +
        '<span class="exs-n">' + esc(e.name) + (e.reg ? '<i class="exs-club">部</i>' : '') + '</span><small>' + esc(exMetaText(e)) + '</small>' +
        (e.videos.length ? '<span class="exs-v" aria-label="動画あり">' + icon('play') + '</span>' : '') + '</button></li>').join('') + '</ul>' :
        (DICT ? '<p class="exs-none">' + (q ? '辞典に見つかりません。' : '') + '</p>' : dictWait('exs-none'))) +
      (q && !exact ? '<button type="button" class="exs-free" data-act="exs-close">「' + esc(q) + '」のまま入れる<small>辞典にない種目として残します</small></button>' : '') +
      (!q && !EXS.part ? '<p class="exs-hint">名前・略語（ベンチ、RDL など）を打つか、部位を選ぶと、約' + (DICT ? Math.floor(DICT.length / 10) * 10 : 970) + '種目の辞典から探せます。</p>' : '');
    EXS.box.hidden = false;
    EXS.input.setAttribute('aria-expanded', 'true');
  }
  function exsPick(key) {
    if (!EXS) return;
    const e = exEntryByKey(key), input = EXS.input;
    if (!e) return;
    input.value = exPickName(e);
    exsClose();
    exsQuiet = input; input.dispatchEvent(new Event('input', { bubbles: true })); exsQuiet = null; // 前回の数字・推定1RM・下書き
    const card = input.closest('.wk-ex'), w = card && card.querySelector('.wk-set input[name="w"]');
    if (w && String(w.value).trim() === '') w.focus();
  }
  document.addEventListener('focusin', (ev) => { const t = ev.target; if (t && t.classList && t.classList.contains('wk-n')) exsOpen(t); });
  // 「のまま入れる」・Esc で一覧を閉じたあとも、入力欄のまま打ち直す・押し直すと、また一覧が出る
  const exsAgain = (t) => !EXS && t && t !== exsQuiet && t.classList && t.classList.contains('wk-n') && document.activeElement === t;
  document.addEventListener('input', (ev) => { const t = ev.target; if (EXS && t === EXS.input) { EXS.sel = -1; exsRender(); } else if (exsAgain(t)) exsOpen(t); });
  document.addEventListener('click', (ev) => { if (exsAgain(ev.target)) exsOpen(ev.target); });
  document.addEventListener('focusout', (ev) => {
    if (!EXS || ev.target !== EXS.input) return;
    const to = ev.relatedTarget;
    if (to && EXS.box.contains(to)) return; // 一覧のボタンを押したとき
    setTimeout(() => { if (EXS && document.activeElement !== EXS.input && !(document.activeElement && EXS.box.contains(document.activeElement))) exsClose(); }, 150);
  });
  document.addEventListener('keydown', (ev) => {
    if (!EXS || ev.target !== EXS.input) return;
    const n = (EXS.items || []).length;
    if (ev.key === 'ArrowDown' && n) { ev.preventDefault(); EXS.sel = (EXS.sel + 1) % n; exsRender(); }
    else if (ev.key === 'ArrowUp' && n) { ev.preventDefault(); EXS.sel = EXS.sel <= 0 ? n - 1 : EXS.sel - 1; exsRender(); }
    else if (ev.key === 'Enter') { if (EXS.sel >= 0 && EXS.items[EXS.sel]) { ev.preventDefault(); exsPick(EXS.items[EXS.sel].key); } else { ev.preventDefault(); exsClose(); } }
    else if (ev.key === 'Escape') { ev.stopImmediatePropagation(); exsClose(); } // シートは閉じない
  });
  // 一覧のボタンを押しても入力欄から外れないように（スマホで一覧が消えないように）
  document.addEventListener('mousedown', (ev) => { if (EXS && ev.target.closest && ev.target.closest('.exs') === EXS.box) ev.preventDefault(); });

  // ---- 種目のページ（辞典の種目・部で登録した種目のどちらも） ----
  function exVideoButtons(e) {
    const vs = e.videos;
    return (vs.length ? vs.map((v, i) => '<a class="btn ' + (i ? 'small' : 'primary exgo') + '" href="' + esc(v.url) + '" target="_blank" rel="noopener noreferrer" data-act="ex-play" data-name="' + esc(e.name) + '">' + icon('play') + (i ? '別の動画' + (vs.length > 2 ? i : '') : 'フォームの動画を見る') + '</a>').join('') : '') +
      (e.sw ? '<a class="btn' + (vs.length ? ' small' : ' primary exgo') + ' exsw" href="' + esc(e.sw) + '" target="_blank" rel="noopener noreferrer">' + icon('link') + 'SmartWorkout で見る</a>' : '') +
      (e.yt ? '<a class="btn' + (vs.length || e.sw ? ' small' : ' primary exgo') + ' exytv" href="' + esc(e.yt) + '" target="_blank" rel="noopener noreferrer">' + icon('link') + 'YouTube で見る' + (e.ytEn ? '（英語）' : '') + '</a>' : '') +
      (!vs.length && !e.sw && !e.yt ? '<a class="btn exyt" href="' + esc(exdYouTube(e.name)) + '" target="_blank" rel="noopener noreferrer">' + icon('link') + 'YouTube で探す</a>' : '');
  }
  /** 一覧の行の小さい字（動画のない種目）：SmartWorkout の解説／YouTube の動画／動画なし */
  const exNoVidLabel = (e) => (e.sw ? 'SmartWorkout の解説' : e.yt ? 'YouTube の動画' + (e.ytEn ? '（英語）' : '') : '動画なし（YouTube で探す）');
  function openExEntry(key) {
    const e = exEntryByKey(key);
    if (!e) return;
    const d = S.data, list = [{ id: e.key, name: e.name, aliases: e.aliases }];
    const menus = d.menus.filter((w) => w.date >= d.today && L.exInText(list, w.content).length).sort((a, b) => (a.date < b.date ? -1 : 1)).slice(0, 5);
    const guide = e.dict && EXGUIDE ? EXGUIDE[e.dict.id] || null : null;
    if (e.dict && !EXGUIDE && !GUIDE_ERR) loadGuide();
    const cat = !e.points && !guide && e.videos.length && CAT ? e.videos.map((v) => CAT.get(v.vid)).find(Boolean) : null; // 部で書いた説明があれば、動画元の説明の要約は出さない
    const own = guide && e.psrc ? '' : e.points; // 部で書いた説明があれば、動画元の説明で補ったポイントも出さない（部で書いたポイントだけ「部のポイント」に）
    const points = own || (cat ? cat.t : ''), psrc = cat ? cat.src : own ? e.psrc : '';
    openSheet(e.name,
      '<div class="detail"><p class="detail-meta exparts">' + e.parts.map((p) => '<i>' + p + '</i>').join('') + (e.gear.length ? gearTag(e.gear) : '<span class="nogear">器具なし（自重）</span>') +
      (e.reg ? '<i class="exs-club">部で登録</i>' : '') + '</p>' +
      (e.en ? '<p class="exen">' + esc(e.en) + '</p>' : '') +
      '<div class="exbtns">' + exVideoButtons(e) + (aiOn() ? '<button type="button" class="btn ai-exbtn" data-act="ai-ex" data-k="' + esc(e.key) + '">' + icon('spark') + 'この種目をAIに聞く</button>' : '') + '</div>' +
      (!e.videos.length && !e.sw && e.yt ? '<p class="hint exythint">YouTube にある、この種目のやり方の動画です（' + (e.ytEn ? '英語。日本語の動画は見つかりませんでした' : '日本語') + '）。部で作った動画ではありません。</p>' :
        !e.videos.length && !e.sw ? '<p class="hint">この種目はまだ部の動画がないので、YouTube の検索を開きます。</p>' : '') +
      (guide ? exGuideHtml(guide) : e.dict && !EXGUIDE ? (GUIDE_ERR && !exGuideLoading ? '<p class="hint" role="alert">説明を読み込めませんでした。<button type="button" class="btn small" data-act="guide-retry" data-k="' + esc(e.key) + '">もう一度</button></p>' : '<p class="hint exguide-wait" data-k="' + esc(e.key) + '">説明を読み込んでいます…</p>') : '') +
      (points ? '<h3>' + (guide ? '部のポイント' : 'やり方とポイント') + '</h3><ul class="dots expoints">' + points.split('\n').filter((t) => t.trim()).map((t) => '<li>' + esc(t.trim()) + '</li>').join('') + '</ul>' +
        (psrc ? '<p class="hint exsrc">' + esc(psrc) + 'の説明を短くまとめたものです。</p>' : '') : '') +
      exlMineHtml(e) +
      (e.aliases.length ? '<h3>別の書き方・略語</h3><p>' + e.aliases.map(esc).join('、') + '</p>' : '') +
      (menus.length ? '<h3>この種目が入っているメニュー</h3><ul class="exmenus">' + menus.map((w) => '<li><button data-act="menu-open" data-id="' + w.id + '">' + mdw(w.date) + '<b>' + esc(w.title) + '</b></button></li>').join('') + '</ul>' : '') +
      (can('menu') ? '<div class="actions">' + (e.reg ? '<button class="btn" data-act="ex-edit" data-id="' + e.reg.id + '">編集</button>' :
        '<button class="btn" data-act="exd-reg" data-k="' + esc(e.key) + '">部の種目として登録</button>') + '</div>' +
        (e.reg ? '' : '<p class="hint">部の種目にすると、部の動画・やり方・別の書き方を決められます（動画は任意）。</p>') : '') + '</div>');
    $$('#sheet-root .mfig-c').forEach(paintMuscles);
  }
  /** 辞典の種目を、部の種目として登録する画面（名前・部位・器具・別名・動画を入れておく） */
  function exdRegister(key, alias) {
    const e = exEntryByKey(key);
    if (!e) return;
    const aliases = e.aliases.filter((a) => !e.dict || a !== e.dict.name).slice(0, 8);
    if (alias && !aliases.some((a) => L.exFold(a) === L.exFold(alias))) aliases.unshift(alias);
    openExerciseForm('', e.name, { aliases: aliases.slice(0, 10), parts: e.parts, gear: e.gear, video: e.videos.length ? e.videos[0].url : '', points: '' });
  }

  // 2.31.1：メニューの「種目の動画」の一覧（exlHtml・exlRow）は、種目一覧（18-exlist.js）にまとめたので消した（F-009）

  // ---- 記録に出てくるのに、辞典にも登録にもない種目（幹部だけ。サーバーの wkNames） ----
  function loadWkNames() {
    if (S.wkNames === 'loading') return;
    S.wkNames = 'loading';
    api('wkNames', {}, { bg: true }).then((r) => { S.wkNames = { at: Date.now(), list: r.names || [] }; })
      .catch((e) => { S.wkNames = e && e.code === 'relogin' ? null : { at: Date.now(), list: [], err: true }; })
      .then(() => { if (S.route.name === 'exlist' && !$('#sheet-root').innerHTML) renderBg(); }); // 2.31.1：幹部の道具は種目一覧に（F-009）
  }
  function exUnknownHtml() {
    if (!can('menu') || !loginAll()) return '';
    if (!S.wkNames || (S.wkNames !== 'loading' && Date.now() - S.wkNames.at > 300000)) loadWkNames();
    if (!S.wkNames || S.wkNames === 'loading' || !DICT) return '';
    const list = S.wkNames.list.filter((x) => !exResolve(x.n));
    if (!list.length) return '';
    return '<details class="block exmiss exunk"><summary class="block-h"><h2>記録に出てくる、辞典にない種目</h2><span class="count">' + list.length + '</span></summary>' +
      '<p class="note">部員が自分で打った種目名です。押すと、部の種目として登録するか、ある種目の「別の書き方」にできます（どちらも、それまでの記録も同じ種目として数えます）。</p><div class="chips wrap">' +
      list.slice(0, 40).map((x) => '<button class="chip-btn" data-act="exn-open" data-v="' + esc(x.n) + '">' + esc(x.n) + '<small>' + x.c + '回・' + x.m + '人</small></button>').join('') + '</div></details>';
  }
  /** 辞典にない名前：部の種目として登録するか、ある種目の別の書き方にする */
  let EXN = null;
  function openExUnknown(name) {
    EXN = { name: name, q: '' };
    openSheet('「' + name + '」',
      '<p class="lead-line small">記録に出てくる、辞典にも登録にもない名前です。</p>' +
      '<div class="actions"><button class="btn primary" data-act="ex-new" data-v="' + esc(name) + '">新しい種目として登録</button></div>' +
      '<h3>ある種目の「別の書き方」にする</h3><p class="hint">略し方や打ちまちがいのときは、こちら。選んだ種目の別の書き方に「' + esc(name) + '」を足します。</p>' +
      '<input type="search" class="search exn-q" data-act-input="exn-q" placeholder="種目名・略語で探す" aria-label="別の書き方にする種目を探す" value="">' +
      '<div id="exn-l"></div><p class="form-err" role="alert" hidden></p>');
    exnRender();
  }
  function exnRender() {
    const el = $('#exn-l');
    if (!el || !EXN) return;
    const q = EXN.q.trim() || EXN.name.replace(/[\s　]*[\d０-９].*$/, '').slice(0, 3);
    const list = exSearch(q, '', null).slice(0, 12);
    el.innerHTML = list.length ? '<ul class="exs-l">' + list.map((e) => '<li><button type="button" class="exs-i" data-act="exn-alias" data-k="' + esc(e.key) + '"><span class="exs-n">' + esc(e.name) + (e.reg ? '<i class="exs-club">部</i>' : '') + '</span><small>' + esc(exMetaText(e)) + '</small></button></li>').join('') + '</ul>' : '<p class="empty small">見つかりません。</p>';
  }
  async function exnAlias(btn, key) {
    const e = exEntryByKey(key), name = EXN && EXN.name;
    if (!e || !name) return;
    if (!e.reg) { closeSheet(); exdRegister(key, name); return; } // 辞典の種目：部の種目として登録する画面に、別の書き方を入れて開く
    const x = e.reg;
    await busy(btn, async () => {
      try {
        const r = await api('saveExercise', { exercise: { id: x.id, name: x.name, aliases: (x.aliases || []).concat([name]).join('、'), video: x.video, parts: x.parts, points: x.points, gear: x.gear } });
        S.data.exercises = r.exercises; EXN = null; closeSheet(); render(); toast('「' + x.name + '」の別の書き方に「' + name + '」を足しました');
      } catch (err) { sheetError(err.message); }
    });
  }
  // ===== src/app/18-exlist.js：種目一覧（2.29.0）。種目辞典の約970種目＋部で登録した種目を、探す・部位・器具で絞る・並べ替える。自分がやった種目に印 =====
  // 開く所：ホームのいちばん下・メニューの「種目一覧」。種目を押すと、種目のページ（17-exdict.js の openExEntry）。2.31.1 でメニューの「種目の動画」をここにまとめた（F-009）
  // 並べ替え：名前順（行ごとの見出し）・部のメニューによく出る順（S.data.menus）・自分がよくやる順（自分のやったメニュー。本人と幹部だけが見られるので、自分のだけ）
  S.exl = { q: '', part: '', gear: '', club: false, sort: store.get('exlSort', 'name'), n: 100, from: '#home' }; // club：部で登録した種目だけ（2.31.1）
  /** 器具の絞り方：辞典の器具の名前をまとめる（ベンチ・椅子・台は「ほかの器具の補助」なので、絞るときは見ない） */
  const EXL_GEAR = [
    ['none', '器具なし', (g) => !g.some((x) => EXL_MAIN.indexOf(x) >= 0 || EXL_OTHER(x))],
    ['ダンベル', 'ダンベル', (g) => g.indexOf('ダンベル') >= 0],
    ['バーベル', 'バーベル', (g) => g.some((x) => ['バーベル', 'EZバー', 'トラップバー'].indexOf(x) >= 0)],
    ['マシン', 'マシン', (g) => g.some((x) => ['マシン', 'スミスマシン'].indexOf(x) >= 0)],
    ['ケーブル', 'ケーブル', (g) => g.indexOf('ケーブル') >= 0],
    ['ケトルベル', 'ケトルベル', (g) => g.indexOf('ケトルベル') >= 0],
    ['チューブ', 'チューブ', (g) => g.indexOf('チューブ') >= 0],
    ['鉄棒', '鉄棒', (g) => g.indexOf('鉄棒') >= 0],
    ['other', 'そのほか', (g) => g.some(EXL_OTHER)]
  ];
  const EXL_MAIN = ['ダンベル', 'バーベル', 'EZバー', 'トラップバー', 'マシン', 'スミスマシン', 'ケーブル', 'ケトルベル', 'チューブ', '鉄棒'];
  const EXL_AID = ['ベンチ', '椅子', '台', 'テーブル', 'タオル']; // これだけなら「器具なし」に入れる（自重の種目の補助）
  const EXL_OTHER = (x) => EXL_MAIN.indexOf(x) < 0 && EXL_AID.indexOf(x) < 0;
  const EXL_SORT = [['name', '名前順'], ['menu', 'メニューに多い順'], ['mine', '自分がよくやる順']];
  const exlGearOk = (e, gk) => { const f = EXL_GEAR.find((x) => x[0] === gk); return !f || f[2](e.gear || []); };
  const exlMineOn = () => { const m = me(); return !!m && m.perm !== 'guest' && wkCanSee(m.id); };

  // ---- 自分がやった種目（日数・最後の日・いちばん重い／多い回）。自分のやったメニューから。種目の同じさは exCanonKey ----
  let EXL_MINE = null;
  function exlMine() {
    if (!exlMineOn()) return null;
    const list = S.wk[me().id];
    if (!Array.isArray(list)) return null;
    if (EXL_MINE && EXL_MINE.list === list && EXL_MINE.dict === DICT && EXL_MINE.reg === exList()) return EXL_MINE.map;
    const map = new Map();
    list.forEach((x) => {
      const seen = new Set();
      (x.items || []).forEach((it) => {
        if (!it || !it.n) return;
        const k = exCanonKey(it.n);
        let o = map.get(k);
        if (!o) { o = { days: 0, last: '', best: null }; map.set(k, o); }
        if (!seen.has(k)) { seen.add(k); o.days++; if (x.d > o.last) o.last = x.d; }
        const c = wkCand(it);
        if (c && wkBetter(c, o.best)) o.best = c;
      });
    });
    EXL_MINE = { list: list, dict: DICT, reg: exList(), map: map };
    return map;
  }
  /** 部のメニュー（S.data.menus）に出てきた回数（種目のキー → 回数） */
  let EXL_MENU = null;
  function exlMenuCount() {
    const menus = (S.data && S.data.menus) || [];
    if (EXL_MENU && EXL_MENU.menus === menus && EXL_MENU.dict === DICT && EXL_MENU.reg === exList()) return EXL_MENU.map;
    const lib = exEntries().map((e) => ({ id: e.key, name: e.name, aliases: e.aliases })), map = new Map();
    menus.forEach((w) => { L.exInText(lib, w.content || '').forEach((x) => map.set(x.id, (map.get(x.id) || 0) + 1)); });
    EXL_MENU = { menus: menus, dict: DICT, reg: exList(), map: map };
    return map;
  }
  /** 「80kg×5回」「12回」 */
  const exlBestText = (b) => !b ? '' : b.w !== null ? b.w + 'kg' + (b.r ? '×' + b.r + '回' : '') : b.r ? b.r + '回' : '';

  // ---- 名前順の見出し（ア行・カ行…）。カタカナ・ひらがな以外（英字・漢字）は「そのほか」で最後 ----
  const EXL_ROWS = ['ア', 'カ', 'サ', 'タ', 'ナ', 'ハ', 'マ', 'ヤ', 'ラ', 'ワ'];
  const exlColl = (typeof Intl !== 'undefined' && Intl.Collator) ? new Intl.Collator('ja') : null;
  function exlRowOf(name) {
    let c = String(name || '').normalize('NFD').charAt(0);
    const cp = c.charCodeAt(0);
    if (cp >= 0x3041 && cp <= 0x3096) c = String.fromCharCode(cp + 0x60); // ひらがな → カタカナ
    const k = c.charCodeAt(0);
    if (!(k >= 0x30A1 && k <= 0x30F4)) return EXL_ROWS.length; // そのほか
    let i = 0;
    while (i + 1 < EXL_ROWS.length && k >= EXL_ROWS[i + 1].charCodeAt(0)) i++;
    return i;
  }
  const exlRowName = (i) => (i < EXL_ROWS.length ? EXL_ROWS[i] + '行' : 'そのほか（英字・漢字）');

  /** 絞った種目（探す文字・部位・器具）。数は「絞ったあと」 */
  function exlFiltered(withQ) {
    const x = S.exl, q = withQ ? x.q.trim() : '';
    let list = q ? exSearch(q, x.part, null) : exEntries().filter((e) => !x.part || e.parts.indexOf(x.part) >= 0);
    if (x.gear) list = list.filter((e) => exlGearOk(e, x.gear));
    if (x.club) list = list.filter((e) => e.reg);
    return list;
  }
  /** 並べた種目。「メニューに多い順」「自分がよくやる順」は、回数のある種目（_hit）を多い順に上へ、
   *  残りは名前順（ア行・カ行…。探しているときは探す順）で下へ（2.31.0：前は回数0の種目が文字コード順で並び、でたらめに見えた） */
  function exlSorted() {
    const x = S.exl, q = x.q.trim(), list = exlFiltered(true).slice();
    const mine = exlMine(), menu = x.sort === 'menu' ? exlMenuCount() : null;
    const byName = (a, b) => (exlColl ? exlColl.compare(a.name, b.name) : a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    const byRow = (a, b) => a._row - b._row || byName(a, b);
    list.forEach((e) => { e._row = exlRowOf(e.name); e._hit = false; });
    const v = x.sort === 'mine' && mine ? (e) => (mine.get(e.key) || {}).days || 0 : x.sort === 'menu' ? (e) => menu.get(e.key) || 0 : null;
    if (v) {
      const hit = list.filter((e) => v(e) > 0), rest = list.filter((e) => !(v(e) > 0));
      hit.forEach((e) => { e._hit = true; });
      hit.sort((a, b) => v(b) - v(a) || (q ? 0 : byName(a, b)));
      if (!q) rest.sort(byRow);
      return hit.concat(rest);
    }
    if (!q) list.sort(byRow); // 名前順で探しているときは、探す順（合うものが先）のまま
    return list;
  }
  /** 一覧の説明の1行：部で書いた説明の「やり方」の最初（読み込む前・部で登録した種目は、ポイントの1行目） */
  function exlDesc(e) {
    const g = e.dict && EXGUIDE ? EXGUIDE[e.dict.id] : null, st = g && Array.isArray(g.s) ? g.s[0] : g && g.s ? String(g.s) : '';
    if (st) return String(st).replace(/\s+/g, ' ');
    const c = !e.points && CAT && e.videos.length ? CAT.get(e.videos[0].vid) : null;
    return (e.points || (c ? c.t : '')).split('\n')[0];
  }
  function exlRowHtml(e, mine, menu) {
    const pts = exlDesc(e);
    const my = mine && mine.get(e.key), mc = menu ? menu.get(e.key) || 0 : 0;
    // 動画があるか：丸いアイコンをやめて、文字で出す（2.31.0）
    const media = e.videos.length ? '<span class="exl-media vid">' + icon('play') + 'フォームの動画</span>' : e.sw || e.yt ? '<span class="exl-media">' + icon('link') + esc(exNoVidLabel(e)) + '</span>' : '';
    return '<li' + (my ? ' class="exl-did"' : '') + '><button class="exlib-v exl-v" ' + (e.reg ? 'data-act="ex-open" data-id="' + esc(e.reg.id) + '"' : 'data-act="exe-open" data-k="' + esc(e.key) + '"') + '>' +
      '<span class="exlib-t"><b>' + esc(e.name) + '</b>' +
      '<span class="exparts">' + e.parts.map((p) => '<i>' + p + '</i>').join('') + gearTag(e.gear) + (e.reg ? '<i class="exs-club">部</i>' : '') +
      (my ? '<i class="exl-mine" title="自分が記録した日数">' + icon('check') + my.days + '日</i>' : '') + (mc ? '<i class="exl-menu">メニュー' + mc + '回</i>' : '') + '</span>' +
      (pts ? '<small class="exl-desc">' + esc(pts) + '</small>' : '') + media + '</span>' + icon('next') + '</button></li>';
  }
  /** 名前順の一覧（ア行・カ行…の見出しつき）。grouped でなければ見出しなし */
  function exlRowsHtml(list, mine, menu, grouped) {
    if (!list.length) return '';
    if (!grouped) return '<ul class="exlib">' + list.map((e) => exlRowHtml(e, mine, menu)).join('') + '</ul>';
    let h = '', cur = -1, open = false;
    list.forEach((e) => {
      if (e._row !== cur) { if (open) h += '</ul>'; cur = e._row; h += '<h3 class="sub3 exl-row">' + exlRowName(cur) + '</h3><ul class="exlib">'; open = true; }
      h += exlRowHtml(e, mine, menu);
    });
    return h + (open ? '</ul>' : '');
  }
  /** 「胸・ダンベルで 52種目」 */
  function exlCountText(n) {
    const x = S.exl, g = EXL_GEAR.find((y) => y[0] === x.gear), q = x.q.trim();
    const conds = [x.club ? '部の種目' : '', x.part, g ? g[1] : '', q ? '「' + q + '」' : ''].filter(Boolean);
    return (conds.length ? esc(conds.join('・')) + 'で ' : '') + n + '種目';
  }
  function exlListHtml() {
    if (!DICT) return dictWait();
    if (!EXGUIDE && !GUIDE_ERR) loadGuide().then((d) => { if (d && S.route.name === 'exlist' && !$('#sheet-root').innerHTML) exl2Render(); }); // 説明の1行のため
    const x = S.exl, q = x.q.trim(), list = exlSorted();
    const mine = exlMine(), menu = x.sort === 'menu' ? exlMenuCount() : null;
    if (!list.length) return '<p class="empty small">' + (q ? '見つかりません。別の書き方（例：ベンチ→ベンチプレス、RDL）でも探せます。' : 'この組み合わせの種目はありません。') + '</p>';
    let h = '<p class="exl-count">' + exlCountText(list.length) + '</p>';
    const shown = list.slice(0, x.n);
    const ranked = (x.sort === 'mine' && mine) || x.sort === 'menu';
    if (ranked) {
      const isMine = x.sort === 'mine', nHit = list.filter((e) => e._hit).length;
      const hit = shown.filter((e) => e._hit), rest = shown.filter((e) => !e._hit);
      if (!nHit) h += '<div class="exl-none" role="note"><span class="exl-none-i" aria-hidden="true">' + icon(isMine ? 'check' : 'menu') + '</span><div><b>' + (isMine ? 'まだ記録した種目がありません' : 'まだメニューに出た種目がありません') + '</b>' +
        '<p>' + (isMine ? 'やったメニューを記録すると、ここに多い順に並びます。' : 'メニューに種目が出ると、ここに多い順に並びます。') + '下は名前順です。</p></div></div>';
      if (hit.length) h += '<h3 class="sub3 exl-sec">' + (isMine ? 'よくやる種目' : 'メニューに出た種目') + '<small>' + nHit + '</small></h3>' + exlRowsHtml(hit, mine, menu, false);
      if (rest.length) {
        if (nHit) h += '<h3 class="sub3 exl-sec">' + (isMine ? 'まだやっていない種目' : 'メニューに出ていない種目') + (q ? '' : '<small>名前順</small>') + '</h3>';
        h += exlRowsHtml(rest, mine, menu, !q);
      }
    } else h += exlRowsHtml(shown, mine, menu, x.sort === 'name' && !q);
    if (list.length > x.n) h += '<button type="button" class="btn small exl-more" data-act="exl2-more">もっと見る（あと' + (list.length - x.n) + '）</button>';
    if (x.sort === 'mine' && !mine) h = (exlMineOn() ? '<p class="note">' + (S.wkErr[me().id] ? '自分の記録を読み込めませんでした。通信を確かめて、開き直してください。' : '自分の記録を読み込んでいます…') + '</p>' : '') + h;
    return h;
  }
  function exl2Render() { const el = $('#exl2'); if (el) el.innerHTML = exlListHtml(); }

  function vExList() {
    dictNeed();
    if (!CAT) loadCat();
    if (exlMineOn() && !Array.isArray(S.wk[me().id]) && S.wk[me().id] !== 'loading' && !S.wkErr[me().id]) {
      loadWk(me().id).then(() => { if (S.route.name === 'exlist' && !$('#sheet-root').innerHTML) exl2Render(); });
    }
    const x = S.exl, back = x.from && x.from !== '#exlist' ? x.from : '#home';
    if (x.sort === 'mine' && !exlMineOn()) x.sort = 'name';
    let h = '<div class="sub-h"><a class="ibtn" href="' + esc(back) + '" data-act="go-back" aria-label="戻る">' + icon('back') + '</a><h1>種目一覧</h1></div>';
    h += exAdminBar(); // 幹部：種目を登録・動画から選ぶ（前はメニューの「種目の動画」にあった：F-009）
    if (!DICT) return h + (DICT_ERR && !dictLoading ? dictWait() : emptyState('menu', '種目辞典を読み込んでいます', ''));
    const all0 = exEntries(), nReg = all0.filter((e) => e.reg).length;
    if (x.club && !nReg) x.club = false;
    const all = x.club ? all0.filter((e) => e.reg) : all0;
    h += '<p class="note is-top">部で作った種目辞典の ' + all0.length + ' 種目です。押すと、フォームの動画・やり方・この種目が入っているメニュー' + (exlMineOn() ? '・自分の記録' : '') + 'が見られます。</p>';
    h += exAdminHtml(); // 幹部：動画がまだない種目・記録に出てくる辞典にない種目
    // 部で登録した種目だけにする（前のメニューの「種目の動画」の一覧の代わり）
    if (nReg) h += '<div class="fbar"><div class="seg small exl-club" role="group" aria-label="種目の範囲"><button data-act="exl2-club" data-v="" aria-pressed="' + !x.club + '">すべての種目</button><button data-act="exl2-club" data-v="1" aria-pressed="' + !!x.club + '">部の種目<small>' + nReg + '</small></button></div></div>';
    h += '<div class="fbar exq-bar"><input type="search" class="search exl-q" data-act-input="exl2-q" value="' + esc(x.q) + '" placeholder="種目名・略語で探す（例：ベンチ、RDL、懸垂）" aria-label="種目を探す"></div>';
    // 部位の数は器具で絞ったあと、器具の数は部位で絞ったあと（探す文字は数に入れない）
    const byGear = all.filter((e) => !x.gear || exlGearOk(e, x.gear)), byPart = all.filter((e) => !x.part || e.parts.indexOf(x.part) >= 0);
    const pc = {}; byGear.forEach((e) => e.parts.forEach((p) => { pc[p] = (pc[p] || 0) + 1; }));
    h += '<div class="fbar"><div class="seg small exparts-bar exl-parts" role="group" aria-label="部位で絞る"><button data-act="exl2-part" data-v="" aria-pressed="' + !x.part + '">部位：すべて</button>' +
      EX_PARTS.filter((p) => pc[p] || x.part === p).map((p) => '<button data-act="exl2-part" data-v="' + p + '" aria-pressed="' + (x.part === p) + '">' + p + '<small>' + (pc[p] || 0) + '</small></button>').join('') + '</div></div>';
    h += '<div class="fbar"><div class="seg small exparts-bar exl-gear" role="group" aria-label="器具で絞る"><button data-act="exl2-gear" data-v="" aria-pressed="' + !x.gear + '">器具：すべて</button>' +
      EXL_GEAR.map((g) => { const n = byPart.filter((e) => g[2](e.gear || [])).length; return n || x.gear === g[0] ? '<button data-act="exl2-gear" data-v="' + g[0] + '" aria-pressed="' + (x.gear === g[0]) + '">' + g[1] + '<small>' + n + '</small></button>' : ''; }).join('') + '</div></div>';
    h += '<div class="fbar"><div class="seg small exl-sort" role="group" aria-label="並べ替え">' +
      EXL_SORT.filter((s) => s[0] !== 'mine' || exlMineOn()).map((s) => '<button data-act="exl2-sort" data-v="' + s[0] + '" aria-pressed="' + (x.sort === s[0]) + '">' + s[1] + '</button>').join('') + '</div></div>';
    return h + '<div id="exl2">' + exlListHtml() + '</div>' +
      '<p class="note exdict-note">動画は SAVAS「筋トレ辞典」と LIFE FIT「マシンの使い方」。ほかに SmartWorkout の解説ページか、YouTube にあるやり方の動画（できるだけ日本語）があるものは、そのページを開きます。どれもない種目は YouTube の検索を開きます。「メニューに多い順」は、アプリに入っている部のメニューで数えます。</p>';
  }
  /** 種目のページの「自分の記録」（本人だけ。記録がなければ出さない） */
  function exlMineHtml(e) {
    const mine = exlMine(), my = mine && mine.get(e.key);
    if (!my) return '';
    return '<h3>自分の記録</h3><p class="exl-myrec">' + my.days + '日' + (my.last ? '・最後 ' + mdw(my.last) + '（' + wkAgoText(my.last) + '）' : '') + (my.best ? '・いちばん ' + esc(exlBestText(my.best)) : '') + '</p>';
  }
  // ===== src/app/19-max.js：マックス測定（2.30.0） =====
  // 入れる・直す・消すのは本人と幹部。数値とランキングはログインした人みんなが見られる。メモは本人と幹部だけ
  // S.data.maxes の1行：[id, 部員ID, 測定日, ベンチプレス, スクワット, デッドリフト, メモ, 記録者ID]
  const MAX_K = [['bp', 'ベンチプレス', 3], ['sq', 'スクワット', 4], ['dl', 'デッドリフト', 5]];
  const maxCanEdit = (mid) => { const m = me(); return !!m && m.perm !== 'guest' && (m.id === mid || can('anyStaff')); };
  function maxOf(id) { return (S.data.maxes || []).filter((x) => x[1] === id).sort((a, b) => (a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0)); }
  /** 一人一人の種目ごとのベスト（いちばん重い記録。同じ重さなら早い日）→ { bp:{v,d}, sq, dl, total } */
  function maxBests(list) {
    const b = {};
    MAX_K.forEach((k) => {
      list.forEach((x) => { const v = x[k[2]]; if (v !== null && v !== undefined && (!b[k[0]] || v > b[k[0]].v)) b[k[0]] = { v: v, d: x[2] }; });
    });
    if (MAX_K.every((k) => b[k[0]])) b.total = { v: Math.round(MAX_K.reduce((a, k) => a + b[k[0]].v, 0) * 10) / 10, d: MAX_K.map((k) => b[k[0]].d).sort().pop() };
    return b;
  }
  const maxKg = (v) => (Math.round(v * 10) / 10).toLocaleString('ja-JP', { maximumFractionDigits: 1 });
  // ---------- 部員のページ（「MAX・体重」のタブ） ----------
  function maxBlock(m) {
    const list = maxOf(m.id), edit = maxCanEdit(m.id);
    if (!list.length && !edit) return '';
    let h = '<section class="block maxb"><div class="block-h"><h2>マックス</h2>' + (edit ? '<span class="bh-a"><button class="btn small" data-act="max-new" data-id="' + m.id + '">' + icon('plus') + '入れる</button></span>' : '') + '</div>';
    if (!list.length) return h + '<p class="empty small">まだ記録がありません。測ったら「入れる」から入れてください。</p></section>';
    const b = maxBests(list);
    h += '<div class="bnow">' + MAX_K.concat([['total', '合計']]).map((k) => {
      const x = b[k[0]];
      return '<div class="bv"><span class="best-k">' + k[1] + '</span><span class="best-v">' + (x ? '<b class="num">' + maxKg(x.v) + '</b>kg' : '<span class="dash">－</span>') + '</span>' +
        (x && k[0] !== 'total' ? '<small>' + md(x.d) + '</small>' : '') + '</div>';
    }).join('') + '</div><p class="note is-top">種目ごとのいちばん重い記録です。合計は3種目のベストを足した数（3種目そろったときだけ）。</p>';
    h += '<details class="goal-more"' + (list.length <= 3 ? ' open' : '') + '><summary>これまでの測定（' + list.length + '回）</summary><ul class="blist">' + list.slice().reverse().map((x) =>
      '<li><span class="ex-d">' + x[2].replace(/-/g, '/') + '</span><span>' + MAX_K.map((k) => (x[k[2]] === null ? '' : k[1] + ' ' + maxKg(x[k[2]]) + 'kg')).filter(Boolean).join('・') + (x[6] ? '<small>' + esc(x[6]) + '</small>' : '') + '</span>' +
      (edit ? '<span class="mx-a"><button class="textbtn" data-act="max-edit" data-id="' + esc(x[0]) + '">直す</button><button class="textbtn" data-act="max-del" data-id="' + esc(x[0]) + '">消す</button></span>' : '') + '</li>').join('') + '</ul></details>';
    return h + '</section>';
  }
  const maxOn = (memberId, date) => (S.data.maxes || []).find((r) => r[1] === memberId && r[2] === date) || null;
  /** その日の記録の値を入れる（無ければ空）。記録があるときは「直す」として保存する（空にした種目は消える） */
  function maxFill(f, memberId, date) {
    const x = maxOn(memberId, date);
    MAX_K.forEach((k) => { f[k[0]].value = x && x[k[2]] !== null && x[k[2]] !== undefined ? x[k[2]] : ''; });
    f.note.value = x ? x[6] || '' : '';
    f.replace.value = x ? '1' : '';
  }
  function openMax(memberId, id) {
    // その日の記録がもうあれば、その値を出して「直す」形で開く（日付を変えたら、その日の値に入れかえる：A-004）
    const m = memberById(memberId), x = id ? (S.data.maxes || []).find((r) => r[0] === id) : maxOn(memberId, S.data.today);
    const v = (i) => (x && x[i] !== null && x[i] !== undefined ? x[i] : '');
    openSheet('マックス（' + m.name + '）',
      '<form data-form="max1" class="form"><input type="hidden" name="memberId" value="' + esc(memberId) + '"><input type="hidden" name="replace" value="' + (x ? '1' : '') + '">' +
      '<label>測定日<input type="date" name="date" value="' + (x ? x[2] : S.data.today) + '" max="' + S.data.today + '" required data-act-change="max-date"></label>' +
      MAX_K.map((k) => '<label>' + k[1] + '<span class="opt">kg・測った種目だけ</span><input type="text" inputmode="decimal" name="' + k[0] + '" value="' + v(k[2]) + '" autocomplete="off" aria-label="' + k[1] + '（kg）"></label>').join('') +
      '<label>メモ<span class="opt">任意・本人と幹部だけに見える</span><input type="text" name="note" maxlength="100" value="' + esc(x ? x[6] || '' : '') + '" placeholder="例：ベルトあり"></label>' +
      '<p class="hint">数値とランキングは部員みんなが見られます。その日の記録があるときは、今の値を出しています。</p><p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>');
  }
  /** 幹部：測定の日に、全員分をまとめて入れる */
  /** まとめて入れる表に、その日にもう入っている値を入れておく（data-orig に元の値。変えた人の分だけ送る：A-004） */
  function maxBulkFill(f) {
    const date = f.date.value;
    $$('.bulk-r', f).forEach((el) => {
      const x = maxOn(el.dataset.id, date);
      MAX_K.forEach((k) => { const inp = f[k[0] + '_' + el.dataset.id], v = x && x[k[2]] !== null && x[k[2]] !== undefined ? String(x[k[2]]) : ''; inp.value = v; inp.dataset.orig = v; inp.removeAttribute('aria-invalid'); });
    });
  }
  function openMaxBulk() {
    const list = sortMembers(S.data.members.filter((m) => m.active && m.player));
    openSheet('マックスをまとめて入れる',
      '<form data-form="maxbulk" class="form"><label>測定日<input type="date" name="date" value="' + S.data.today + '" max="' + S.data.today + '" required data-act-change="maxbulk-date"></label>' +
      '<p class="hint">測った人・測った種目だけ入れてください。その日にもう入っている値は出しています（空の欄は今の値のまま残ります。消すときは部員のページの「直す」から）。数値は部員みんなが見られます。</p>' +
      '<div class="bulk maxbk"><div class="bulk-h"><span>名前</span>' + MAX_K.map((k) => '<span>' + k[1].replace('リフト', '').replace('プレス', '') + '</span>').join('') + '</div>' +
      list.map((m) => '<div class="bulk-r" data-id="' + m.id + '"><span class="bulk-n"><b>' + esc(m.name) + '</b><small>' + esc(m.position || m.group || '') + '</small></span>' +
        MAX_K.map((k) => '<input type="text" inputmode="decimal" name="' + k[0] + '_' + m.id + '" aria-label="' + esc(m.name) + 'の' + k[1] + '（kg）" autocomplete="off" data-orig="">').join('') + '</div>').join('') +
      '</div>' +
      '<div class="actions sticky"><p class="form-err" hidden role="alert"></p><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>', { wide: true });
    const f = $('#sheet-root form[data-form="maxbulk"]');
    if (f) maxBulkFill(f);
  }
  // ---------- ランキング（「マックス」のタブ） ----------
  const MAX_EV = [['bp', 'ベンチプレス', 'ベンチ'], ['sq', 'スクワット', 'スクワット'], ['dl', 'デッドリフト', 'デッド'], ['total', '合計', '合計']]; // [鍵, 名前, ボタンの短い名前]
  /** その種目のランキング：在籍中の選手で、記録のある人だけ。同じ重さは同じ順位 */
  function maxRank(ev, grp) {
    const by = {};
    (S.data.maxes || []).forEach((x) => { (by[x[1]] || (by[x[1]] = [])).push(x); });
    const rows = S.data.members.filter((m) => m.active && m.player && by[m.id] && (grp === 'ALL' || m.group === grp)).map((m) => {
      const b = maxBests(by[m.id])[ev];
      return b ? { id: m.id, name: m.name, group: m.group, position: m.position, subs: m.subs, v: b.v, d: b.d } : null;
    }).filter(Boolean).sort((a, b) => b.v - a.v || (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
    rows.forEach((r, i) => { r.rank = i && rows[i - 1].v === r.v ? rows[i - 1].rank : i + 1; });
    return rows;
  }
  function vRankMax() {
    const ev = S.maxEv || 'bp', grp = S.maxGrp || 'ALL';
    let h = '<div class="fbar"><div class="seg wide3 wide4" role="group" aria-label="種目">' + MAX_EV.map((x) => '<button data-act="max-ev" data-v="' + x[0] + '" aria-pressed="' + (ev === x[0]) + '" aria-label="' + x[1] + '">' + x[2] + '</button>').join('') + '</div></div>' +
      '<div class="fbar"><div class="seg small" role="group" aria-label="グループ">' + [['ALL', '全体'], ['FW', 'FW'], ['BK', 'BK']].map((x) => '<button data-act="max-grp" data-v="' + x[0] + '" aria-pressed="' + (grp === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div>';
    if (can('anyStaff')) h += '<div class="toolbar"><button class="btn" data-act="max-bulk">' + icon('plus') + 'マックスをまとめて入れる</button></div>';
    const rk = maxRank(ev, grp), evName = MAX_EV.find((x) => x[0] === ev)[1];
    if (!rk.length) return h + emptyState('people', 'まだ' + evName + 'の記録がありません', ev === 'total' ? '3種目そろった人が出ます。' : '部員のページの「MAX・体重」から入れられます。');
    const top = podiumPeople(rk).map((r) => Object.assign({}, r, { podVal: '<span class="num">' + maxKg(r.v) + '</span>kg', podLabel: maxKg(r.v) + 'kg' }));
    h += '<section class="block maxrk">';
    if (top.length) h += podium(top);
    h += '<div class="rhead"><span>順位</span><span>名前</span><span>' + MAX_EV.find((x) => x[0] === ev)[2] + '</span><span>測定日</span></div><ol class="rlist full">' + rk.map((r) =>
      '<li class="rrank' + (r.rank <= 3 ? ' is-top' : '') + (r.id === selfId() ? ' is-me' : '') + '"><a href="#member/' + r.id + '">' +
      '<span class="rk">' + r.rank + '<small>位</small></span>' +
      (iconsOn() ? '<span class="rname has-av">' + avatarOf(r.id, 'av-sm') + '<span>' : '<span class="rname">') + '<b>' + esc(r.name) + (r.id === selfId() ? meTag : '') + '</b><small><span class="pos-tag g-' + (r.group || 'X') + '">' + posLabel(r) + '</span>' + titleTag(r.id) + '</small></span>' + (iconsOn() ? '</span>' : '') +
      '<span class="rcount"><span class="num">' + maxKg(r.v) + '</span>kg</span><span class="rrate"><small>' + md(r.d) + '</small></span></a></li>').join('') + '</ol>' +
      '<p class="note">一人一人のいちばん重い記録で並べます（同じ重さは同じ順位）。合計は3種目のベストを足した数で、3種目そろった人だけ出ます。在籍中の選手だけです。</p></section>';
    return h;
  }
  // ===== src/app/20-guide.js：使い方ガイド・はじめのガイド・ツアー・はじめの設定 =====
  // ---------- 使い方（くわしいガイド） ----------
  const HELP_ROLES = [['all', 'みんな'], ['manager', 'マネージャー'], ['leader', '主将・副主将'], ['admin', '管理者']];
  const kbd = (t) => '<span class="kbd">' + t + '</span>';
  const steps = (list) => '<ol class="steps">' + list.map((x) => '<li>' + x + '</li>').join('') + '</ol>';
  const tip = (t) => '<p class="tip">' + icon('star') + '<span>' + t + '</span></p>';
  const goBtn = (href, label) => '<a class="btn small" href="' + href + '">' + label + icon('next') + '</a>';
  function helpInstall() {
    const ios = isIOS();
    const iosSteps = steps([
      '<b>Safari</b> でこのページを開く。LINE の中で開いているときは、右下の ' + kbd('…') + ' や ' + kbd('⤴') + ' から「Safariで開く」',
      '画面の下（iPad は上）の <b>共有ボタン</b> ' + kbd(icon('share')) + ' を押す',
      '下へ動かして <b>「ホーム画面に追加」</b> を押す（なければいちばん下の「アクションを編集」から追加できます）',
      '右上の <b>「追加」</b> を押す → ホーム画面に「筋トレ」のアイコンができます',
      '<b>これからはアイコンから開く</b>（ホーム画面のアプリは Safari と別なので、' + (loginAll() ? '' : '自分の名前・') + 'ログイン・文字の大きさはもう一度設定します）'
    ]);
    const andSteps = steps([
      '<b>Chrome</b> でこのページを開く。LINE の中で開いているときは、右上の ' + kbd('⋮') + ' から「ブラウザで開く」',
      '右上の ' + kbd(icon('dots')) + ' を押す',
      '<b>「ホーム画面に追加」</b>または<b>「アプリをインストール」</b>を押す',
      '<b>「インストール」</b>（または「追加」）を押す → ホーム画面に「筋トレ」のアイコンができます'
    ]);
    let h = '';
    if (isStandalone()) h += '<p class="okline">' + icon('check') + 'いまホーム画面のアプリから開いています。設定は済んでいます。</p>';
    else if (PWA.prompt) h += '<div class="toolbar"><button class="btn primary" data-act="pwa-install">' + icon('plus') + 'いますぐホーム画面に追加</button></div>';
    h += '<div class="devtabs">' + (ios ? '<h4>iPhone・iPad（あなたの端末）</h4>' + iosSteps + '<h4>Android</h4>' + andSteps : '<h4>Android' + (/Android/.test(navigator.userAgent) ? '（あなたの端末）' : '') + '</h4>' + andSteps + '<h4>iPhone・iPad</h4>' + iosSteps) + '</div>';
    return h + tip('ホーム画面から開くと、アドレスバーなしの全画面で、起動も速くなります。電波が弱くても、前に読み込んだ情報は見られます。') +
      '<p class="small-note">新しいバージョンが出ると、画面の下に「アプリの新しいバージョンがあります［更新する］」が出ます。押すだけで最新になります（入れ直しは不要）。</p>';
  }
  function helpPush() {
    const iosNeedsHome = isIOS() && !isStandalone();
    return (iosNeedsHome ? '<p class="warnline">' + icon('lock') + '<span>iPhone では、<b>ホーム画面に追加したアプリから</b>でないと通知を受け取れません（iOS 16.4 以上）。先に「ホーム画面に追加」をしてください。</span></p>' : '') +
      steps((loginAll() ? [] : ['先に <b>自分の名前</b> を選ぶ（「今週あと○回」「応援」は、選んだ名前の人に届きます）']).concat([ // 今の設定の画面の形（スイッチ）にそろえる（C-012）
        '「設定」→<b>「通知」</b>の<b>「通知を受け取る」</b>をオン → スマホの確認で <b>「許可」</b>',
        'いらない種類は、その下のスイッチで外す（押すとすぐ保存）',
        '<b>「テスト通知を送る」</b> で、数秒で届けばOK'
      ])) +
      '<table class="htable"><thead><tr><th>通知</th><th>いつ</th></tr></thead><tbody>' +
      '<tr><td><b>今週あと○回</b><small>まだ週' + goal() + '回に届いていない本人だけ</small></td><td>土曜18時・日曜9時</td></tr>' +
      '<tr><td><b>応援が届いた</b><small>だれからか・どのスタンプか</small></td><td>届いたらすぐ（続けて届いたときは1分に1回まで）</td></tr>' +
      (loginAll() ? '<tr><td><b>動画が取り消された</b><small>本人だけ。理由つき</small></td><td>取り消されたらすぐ</td></tr>' +
        '<tr><td><b>動画の確認</b><small>幹部だけ。確認待ちの動画・「審議」</small></td><td>届いたらすぐ</td></tr>' +
        '<tr><td><b>免除の申し込み</b><small>主将・副主将・管理者だけ</small></td><td>届いたらすぐ</td></tr>' +
        '<tr><td><b>みんなの動画</b><small>通知をオンにすると届きます（数が多いので、いらなければ「設定」→「通知」で外す）。だれが出したか（自分の動画は来ない）</small></td><td>だれかが出すたびにすぐ</td></tr>' +
        '<tr><td><b>免除が認められた・認められなかった</b><small>申し込んだ本人</small></td><td>決まったらすぐ</td></tr>' : '') +
      '<tr><td><b>記録の節目</b><small>本人だけ。連続達成が自己ベストに並んだ・更新した、通算○回になった</small></td><td>記録がついたとき</td></tr>' + // 設定に出る種類とそろえる（C-013）
      '<tr><td><b>新しいメニュー</b><small>自分が対象のメニューだけ</small></td><td>メニューが出たらすぐ</td></tr>' +
      '<tr><td><b>管理者へのお知らせ</b><small>管理者だけ。部員の登録・暗証番号の再発行の依頼・要望や不具合</small></td><td>届いたらすぐ</td></tr></tbody></table>' +
      '<div class="toolbar">' + goBtn('#settings/push', '通知の設定を開く') + '</div>' +
      '<details class="faq"><summary>通知が来ないとき</summary><ul class="dots">' +
      '<li>「テスト通知を送る」で届くか確かめる。届かなければ「通知を受け取る」をいったんオフにして、もう一度オン</li>' +
      '<li>「許可しない」を押してしまった：<b>Android</b> はホーム画面の「筋トレ」のアイコンを長押し →「アプリ情報」→「通知」で許可。<b>iPhone</b> は「設定」アプリ →「通知」→「筋トレ」で許可</li>' +
      '<li>省電力モード・おやすみモード（集中モード）だと遅れたり出なかったりします</li>' +
      '<li>iPhone でホーム画面のアイコンを消すと、通知の設定も消えます（追加し直して、もう一度オン）</li>' +
      '<li>機種変更したら、新しいスマホでもう一度オンにしてください</li></ul></details>';
  }
  function helpSelf() {
    const players = sortMembers(S.data.members.filter((x) => x.active && x.player));
    return '<p>自分の名前を選んでおくと、こうなります。</p><ul class="dots">' +
      '<li>ホームのいちばん上に <b>「わたし」</b>（今週あと何回・何週連続・届いた応援）が出る</li>' +
      '<li>応援スタンプを送ると、<b>あなたから届いた</b>ことが相手に伝わる</li>' +
      '<li>「今週あと○回」「応援が届いた」の <b>通知</b> を受け取れる</li></ul>' +
      '<label class="guide-self">自分の名前<span>（この端末だけ・あとで変えられます）</span><select data-act-change="pref-self"><option value="">選ばない</option>' +
      players.map((x) => '<option value="' + x.id + '"' + (PREF.self === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></label>' +
      tip('ログインとは関係ありません。見るだけの部員も選べます。');
  }
  function helpSections() {
    const g = goal();
    return [
      ['about', 'all', 'このアプリでできること', '全体の流れ',
        (loginAll() ? '<ul class="dots"><li>選手は、筋トレをしたらアプリで <b>2秒の動画</b> を撮って送ります。送るとその日は <b>「実施した」</b> になります</li>' +
        '<li>全員が <b>自分の名前と暗証番号でログイン</b> して使います。ログインした本人が「わたし」です</li>' +
        '<li>みんなの動画は、ホームの<b>「今日の動画」→「すべて見る」</b>で見られます。応援スタンプを送れます。筋トレしているように見えない動画があったら、動画を開いた画面の下の<b>「審議」</b>を押してください。幹部が動画を見て判断します。理由も書けます（任意）。押した人の名前と理由は幹部にだけ見えます（本人には伝わりません）。幹部は確認して取り消すこともできます</li>' +
        '<li><b>週' + g + '回以上（月曜〜日曜）がマスト</b>。ホームで「まだの人」、ランキングで回数がわかります</li>' +
        '<li>主将・副主将のメニュー・自己ベスト・称号・体重の変化・通知もあります</li></ul>' +
        '<div class="flow"><span>筋トレ<small>アプリで2秒撮る</small></span>' + icon('next') + '<span>送る<small>自動で「実施した」</small></span>' + icon('next') + '<span>みんな<small>動画・ランキングで見る</small></span></div>' :
        '<ul class="dots"><li>マネージャーが、Setlog などを見て <b>筋トレをした人に「実施した」</b>をつけます</li>' +
        '<li>部員は <b>見るだけ</b>。ログインはいりません（URLを知っていれば見られます）</li>' +
        '<li><b>週' + g + '回以上（月曜〜日曜）がマスト</b>。ホームで「まだの人」、ランキングで回数がわかります</li>' +
        '<li>主将・副主将のメニュー・自己ベスト・称号・体重の変化・応援スタンプ・通知もあります</li></ul>' +
        '<div class="flow"><span>筋トレ<small>Setlog で撮る</small></span>' + icon('next') + '<span>マネージャー<small>「実施した」を押す</small></span>' + icon('next') + '<span>みんな<small>アプリで見る</small></span></div>')],
      loginAll() ? ['shoot', 'all', '今日の1本を撮る（選手）', '2秒の動画で「実施した」・送れないとき',
        steps(['筋トレをしたら、ホームの<b>「今日の1本を撮る」</b>か下の<b>「撮る」</b>', '赤いボタンを押すと<b>2秒</b>撮ります（音なし）。日時と<b>今日の数字</b>は自動で入ります', '見返して<b>「送る」</b>（撮り直すときは「撮り直す」）。押すとすぐ、その日は<b>「実施した」</b>になります', 'メーターが「送り終わりました」になれば完了']) +
        '<ul class="dots"><li><b>iPhone</b>：送り終わるまでアプリを開いたままにしてください（閉じると、次にアプリを開いたときに続きを送ります）</li>' +
        '<li><b>Android</b>：「待たずに戻る」で閉じても、裏で送ります</li>' +
        '<li>電波が弱くて送れないと、画面の上に<b>「送れていない動画」</b>が出ます。電波のよいところで<b>「送る」</b>を押すと送り直せます</li>' +
        '<li>動画は<b>3か月</b>で消えます。みんなの動画は、ホームの<b>「今日の動画」→「すべて見る」</b>で見られます</li>' +
        '<li>幹部に取り消されると「実施した」が外れます。<b>その日のうちに</b>撮り直すと<b>確認待ち</b>になり、幹部が確認すると「実施した」に戻ります。次の日からはその日の分を撮り直せないので、筋トレしていたら管理者に伝えてください</li>' +
        '<li>動画が24時間届かないときも、「実施した」は自動で外れます</li></ul>' +
        tip('「今日の数字」は毎日変わる数字です。アプリのカメラで、その日に撮ったことがわかるようにしています。')] : null,
      loginAll() ? ['icon', 'all', '自分のアイコン', '絵文字・写真',
        steps(['上のバーの<b>自分のアイコン</b>（またはホームの<b>「わたし」</b>）を押して自分のページを開く → <b>「アイコンを決める」</b>', '<b>絵文字</b>と背景の色を選ぶ、または<b>写真</b>（撮る／アルバムから）を選んで、指で動かして丸に合わせる', '<b>「これにする」</b>']) +
        '<ul class="dots"><li>ランキング・動画・まだの人・部員の一覧などで、名前の横に出ます</li><li>決めていない人は、名前の頭文字が出ます</li>' +
        '<li>部のみんなが見ます。ふさわしくない写真は、管理者・マネージャーが元に戻すことがあります</li></ul>'] : null,
      ['install', 'all', 'ホーム画面に追加する', 'アプリのように1タップで開ける', helpInstall()],
      loginAll() ? null : ['self', 'all', '自分の名前を選ぶ', '「わたし」・応援・通知に使う', helpSelf()],
      ['push', 'all', '通知を受け取る', '今週あと○回・応援が届いた', helpPush()],
      ['home', 'all', 'ホームの見かた', '部全体の数字・まだの人・声をかけたい人・最近の達成',
        '<dl class="defs">' +
        '<dt>部全体の数字（赤い欄）</dt><dd>部全体の実施回数と、<b>週' + g + '回の達成率</b>。途中の週・月は、前の週・月の<b>同じ時点まで</b>と比べます。上の「週間／月間」と ' + kbd('‹') + kbd('›') + ' で期間を変えられます</dd>' +
        '<dt>週' + g + '回（マスト）まだの人</dt><dd>今週まだ届いていない人と、あと何回か。週は<b>月曜〜日曜</b>で、日曜までに' + g + '回以上で達成。<b>けがなどで免除の日</b>がある人は、免除の日数に合わせて必要な回数が減ります' + '（例：3日免除なら週' + Math.ceil(g * 4 / 7) + '回、7日とも免除ならその週は数えません）' + '</dd>' +
        '<dt>声をかけたい人</dt><dd>「連続記録がピンチ」は、先週まで週' + g + '回を2週以上続けていて、今週まだ届いていない人のうち、残りの日数に余裕がなくなってきた人（余裕が2日以下。週の初めは出ません）。幹部には「ペースが落ちている人」（先々週・先週と2週続けて届かなかった人。免除の週がある人と、部で記録を始める前の週は入りません）も出ます</dd>' +
        '<dt>ランキング</dt><dd>上位3人の表彰台（ジャージの背番号が順位）。4位から下は「すべて見る」で</dd>' +
        '<dt>最近の達成</dt><dd>この10日間に週' + g + '回を達成した人・通算○回になった人。「＋応援」から<b>応援スタンプ</b>を送ると、その人に応援が届きます' + (loginAll() ? '' : '（ログイン不要。設定で自分の名前を選ぶと、だれからかも伝わります）') + '</dd>' +
        '<dt>くわしい分析</dt><dd>FW対BK・ポジション別・達成率の分布は、ランキングの<b>「分析」</b>にあります</dd></dl>'],
      ['rank', 'all', 'ランキング・カレンダー', '並べ替え・FW／BKで絞る・○×の意味',
        '<ul class="dots"><li>上の <b>全体／FW／BK</b> で絞れます。自分の行には色が付きます</li>' +
        '<li>表の見出しの<b>「実施回数」「実施率」を押す</b>と並べ替え。<b>実施率</b>はメニュー参加の人だけ（自主トレの人は「－」）</li>' +
        '<li>上の<b>「分析」</b>で、FW対BK・ポジション別（ジャージが濃いほど1人あたりの回数が多い）・達成率の分布・集計のルール</li></ul>' +
        '<div class="legend-h">' + ['done', 'not', 'today', 'planned', 'ex', 'none'].map((k) => '<span>' + cellHtml(k) + cellOf(k)[1] + '</span>').join('') + '</div>' +
        tip('「×（実施していない）」はメニューの対象日に記録がなかった日です。翌日から×になります。')],
      ['member', 'all', '部員のページ', '記録・自己ベスト・称号・マックス・体重・届いた応援',
        '<p>ランキングやカレンダーの<b>名前を押す</b>と開きます。</p><ul class="dots">' +
        '<li>上に<b>今週・今月</b>の回数と、週' + g + '回の連続達成。その下をタブで分けています</li>' +
        '<li><b>記録</b>：月ごとのカレンダーと履歴、免除</li>' +
        (loginAll() ? '<li><b>やった種目</b>：残したやったメニューの、種目ごとの重さの推移と自己ベスト（本人と幹部だけに出ます）</li>' : '') +
        '<li><b>実績</b>：自己ベスト（通算・いちばん長い連続・いちばん多い月／週）、<b>称号のメダル</b>（全' + L.badgeList(g).length + '種。押すと取った日と応援）、届いた応援</li>' +
        '<li><b>MAX・体重</b>：ベンチプレス・スクワット・デッドリフトのマックス（自分で入れられます）、体重のグラフ（入力は幹部）、目標体重、重さの目安（ExRx の基準の 基本・目標・上級）</li></ul>'],
      ['cheer', 'all', '応援スタンプを送る', loginAll() ? '「＋」から9種類' : '「＋」から9種類。ログインなしでOK',
        steps(['ホームの<b>「最近の達成」</b>の「＋応援」、または部員ページの<b>称号</b>の下のスタンプを押す', '数字が増えれば送れています。<b>もう一度押すと取り消し</b>', '相手が通知をオンにしていれば、すぐに「応援が届きました」が届きます']) +
        tip((loginAll() ? 'ログインした人の名前で「○○さんから」と伝わります（見るだけの人は名前なし）。' : '自分の名前を選んでおくと「○○さんから」と伝わります。') + '自分あてのスタンプは押せません。')],
      loginAll() ? ['new', 'all', '新しくなったところ', '動画で記録・全員ログイン・アイコン・免除の申し込み',
        '<ul class="dots"><li><b>動画で「実施した」</b>：選手は筋トレをしたらアプリで2秒の動画を送ります。送るとその日は「実施した」になります（マネージャーが押さなくてよくなりました）</li>' +
        '<li><b>全員ログイン</b>：自分の名前と暗証番号で登録して使います。ログインした本人が「わたし」です</li>' +
        '<li><b>みんなの動画</b>：ホームの「今日の動画」→「すべて見る」で、その日の動画が見られます。応援スタンプを送れます。筋トレしているように見えない動画があったら「審議」を押してください。幹部が動画を見て判断します</li>' +
        '<li><b>アイコン</b>：自分のページで、絵文字か写真のアイコンを決められます</li>' +
        '<li><b>免除の申し込み</b>：けが・病気・試験で休むときは、自分のページから申し込めます。主将・副主将（または管理者）が認めると免除になります</li>' +
        '<li><b>カレンダーから動画</b>：自分のページのカレンダーで、印のある日を押すと、その日の動画が開きます</li>' +
        '<li><b>見るだけの人</b>：監督・コーチ・OB などは「見るだけ」でログインできます</li>' +
        '<li>フォームの動画・やり方とポイント・応援スタンプ・画面の案内は、これまでどおり使えます</li></ul>'] :
      ['new', 'all', '新しくなったところ', '画面の案内・フォーム動画・やり方とポイント',
        '<ul class="dots"><li><b>画面で案内</b>：実際の画面の上で、場所を光らせて使い方を案内します。この「使い方ガイド」の上の<b>「画面で案内を見る」</b>から、立場ごとに見られます</li>' +
        '<li><b>フォームの動画</b>：メニューの種目の横の<b>「フォーム」</b>で、アプリの中で動画が流れます。<b>「種目一覧」</b>（「メニュー」の上の切り替えの右・ホームのいちばん下）で、部位や器具で絞って探せます</li>' +
        '<li><b>やり方とポイント</b>：種目を押すと、動画と一緒に短い説明が出ます（SAVAS・LIFE FIT の説明をまとめたもの）</li>' +
        '<li><b>マシンの動画</b>：ジムのマシン37台の使い方の動画を登録できるようになりました（主将・副主将）</li>' +
        '<li><b>器具の目印</b>：ダンベル・ベンチなどを使う種目に目印。目印がなければ自重でできます</li>' +
        '<li>ホームの<b>「最近の達成」</b>の<b>「＋応援」</b>から、スタンプで応援できます</li>' +
        '<li>「こうしてほしい」「おかしい」は、<b>「設定」→「要望・不具合を送る」</b>から</li></ul>'],
      ['view', 'all', '見やすくする', '文字の大きさ・ダークモード',
        '<p>「設定」→「' + (loginAll() ? '' : '自分の名前・') + '見やすさ」で変えられます（この端末だけ）。</p><ul class="dots"><li><b>文字の大きさ</b>：小・標準・大・特大</li><li><b>画面の明るさ</b>：ライト（はじめはこれ）・ダーク・スマホに合わせる</li></ul>' +
        '<div class="toolbar">' + goBtn('#settings', '設定を開く') + '</div>'],
      loginAll() ? ['ops', 'all', '戻る・入れかけ・電波がないとき', '開いた画面の閉じ方・続きから入れる・動画を続けて見る',
        '<ul class="dots"><li><b>スマホの「戻る」</b>：開いている入力画面や動画だけが閉じます。一覧に戻ると、見ていた場所のままです</li>' +
        '<li><b>入れかけ</b>：保存しないで閉じても、<b>15分</b>は同じ画面を開くと続きから入れられます（やったメニューは2週間）。いらないときは「捨てる」</li>' +
        '<li><b>動画を続けて見る</b>：開いた動画を<b>左に払う</b>と次の人、右に払うと前の人</li>' +
        '<li><b>電波がないとき</b>：やったメニューは「保存」を押しておくと、つながったときに自動で保存します（それまではホームに「未保存」と出ます）</li>' +
        '<li><b>消しまちがえたとき</b>：やったメニューの種目・セットは、消したすぐあとに「元に戻す」が出ます</li></ul>'] : null,
      // AIに聞く（2.32.0-t17）。この文はAIにも「アプリの使い方」として送るので、AI自身の使い方（熟考・履歴・ファイルなど）を聞かれても答えられる
      aiOn() ? ['ai', 'all', 'AIに聞く', '聞き方・記録の下書き・熟考・履歴',
        steps(['どの画面からでも、上のバーの<b>「AI」</b>を押す', '聞きたいことを書いて送る（<b>「たとえば」「次に聞くなら」</b>のボタンでも聞けます）', 'わからないところは AI が聞き返すので、ボタンか文で答える']) +
        '<ul class="dots"><li><b>記録の下書き</b>：「今日ベンチ80kgを5回3セット」のように伝えるか、記録の写真を付けると、やったメニュー・マックスの下書きができます。開いた画面で確かめて「保存」を押すまで、記録には入りません</li>' +
        '<li><b>免除・要望</b>：「来週の月〜水は試験で休む」で免除の申し込み、「ここがおかしい」で要望・不具合の下書きができます。確かめてから申し込む・送ります</li>' +
        '<li><b>グラフ・画面の案内</b>：「マックスの伸びを見せて」でグラフ、「○○はどこ？」でその画面を開いて場所を光らせます</li>' +
        '<li><b>熟考</b>：入力欄の「熟考」を押すと、時間をかけて深く考えます（3〜5分かかることがあります）</li>' +
        (aiFilesOk() ? '<li><b>ファイル</b>：入力欄の「＋」で、写真・動画（3分まで）・音声・PDF・テキストを1回3つまで付けられます。Google に48時間置かれます</li>' : '') +
        '<li><b>直す・作り直す</b>：質問の左の ✎ で質問を直す、答えの下の「作り直す」で短く・くわしく・やさしくできます。前の答えは新しいものに置きかわります</li>' +
        '<li><b>止める</b>：待っている間は、送るボタンが■になります。止めても、できた答えは「履歴」に入ります</li>' +
        '<li><b>履歴</b>：前の会話を見返す・さがす・題を変える・消す（「…」から）。消すと中身も消えます</li>' +
        '<li><b>「Google 側が混んでいる」</b>と出ても、自分が使った回数とは関係ありません。別の AI に切りかえて答えます。<b>「今日の上限」</b>は部全体で使い切ったときで、夕方5時ごろ（夏は4時ごろ）戻ります</li></ul>' +
        tip('質問と一緒に、自分の記録と部のメニューを Google の Gemini に送ります。名前は「部員A」などにかえ、免除は期間だけ送ります（理由は送りません）。アプリで会話を見られるのは自分だけですが、部のスプレッドシートを開ける人は記録を見られます。')] : null,
      loginAll() ? ['exempt', 'all', 'けが・病気・試験で休むとき', '免除を申し込む',
        steps(['自分のページ（上のバーの<b>自分のアイコン</b>）の上にある<b>「免除を申し込む」</b>', '期間・理由（けが・病気・試験など）・メモを入れて<b>「申し込む」</b>', '<b>主将・副主将</b>が認めると「免除」になります（通知が届きます）']) +
        '<p>免除の日数に合わせて、その週に必要な回数が減ります' + '（例：3日免除なら週' + Math.ceil(g * 4 / 7) + '回、7日とも免除ならその週は数えません）' + '。免除の日はメニューの×にもなりません。</p>' +
        '<ul class="dots"><li>2週間前の分まで申し込めます。それより前や、幹部に直接頼みたいときは、マネージャーに伝えてください</li>' +
        '<li>申し込み中なら<b>「取り消す」</b>で取り消せます。認められなかったときは、理由が届きます</li></ul>' +
        tip('理由とメモは、幹部（管理者・マネージャー・主将・副主将）にしか見えません（みんなの画面には「免除」とだけ出ます）。')] :
      ['exempt', 'all', 'けが・病気で休むとき', '免除してもらう',
        '<p>けが・病気・就活などで筋トレできない期間は、<b>マネージャーに伝えてください</b>。「免除」に登録されると、免除の日数に合わせてその週に必要な回数が減ります' + '（例：3日免除なら週' + Math.ceil(g * 4 / 7) + '回、7日とも免除ならその週は数えません）' + '。免除の日はメニューの×にもなりません。</p>' +
        tip('免除の理由やメモは、幹部にしか見えません（みんなの画面には「免除」とだけ出ます）。')],
      loginAll() ? ['exjudge', 'all', '免除の申し込みを認める（主将・副主将）', '主将・副主将と管理者',
        steps(['申し込みが届くと、ホームに<b>「免除の申し込みが○件」</b>が出ます（通知の「免除の申し込み」をオンにすると、通知も届きます。押すと、申し込みの画面がそのまま開きます）', '期間・理由・メモを見て<b>「認める」</b>か<b>「認めない」</b>（まちがい防止で、2回押すと決まります）', '認めないときは理由を書くと、本人に届きます']) +
        '<ul class="dots"><li>主将・副主将は、会計アプリの名簿の<b>役割</b>が「主将」「副主将」の人です（交代は、名簿の役割を変えるとそのまま反映されます）</li>' +
        '<li>自分の申し込みは、ほかの主将・副主将（または管理者）が認めます</li>' +
        '<li>認めた免除を外すときは、マネージャーか管理者に頼んでください（その人のページの免除の「取り消す」）</li></ul>'] : null,
      ['faq', 'all', 'よくある質問', '記録がちがう・数え方・古いまま',
        '<dl class="defs"><dt>自分の記録がちがう</dt><dd>管理者に伝えてください（「実施した」の追加・取り消しは管理者ができます）</dd>' +
        (loginAll() ? '<dt>動画を送ったのに「実施した」にならない</dt><dd>画面の上に「送れていない動画」が出ていれば<b>「送る」</b>。取り消された日に撮り直した動画は、幹部が確認するまで<b>確認待ち</b>です</dd>' +
          '<dt>動画が取り消された</dt><dd>通知かホームに理由が出ます。その日のうちなら撮り直せます（確認待ちになります）</dd>' +
          '<dt>暗証番号を忘れた</dt><dd>選手は管理者に「登録を消して」と伝えると、もう一度登録できます</dd>' +
          '<dt>要望や不具合を伝えたい</dt><dd>「設定」→ <b>「要望・不具合を送る」</b>。同じ画面の下で、前に送ったものが「対応済み」になったか見られます</dd>' : '') +
        '<dt>週' + g + '回の「週」はいつから？</dt><dd>月曜〜日曜です。月曜にその週の回数が0に戻ります</dd>' +
        '<dt>自主トレの人の実施率が「－」</dt><dd>実施率は主将・副主将のメニューに参加している人だけ。自主トレの人は回数で見ます</dd>' +
        '<dt>情報が古いまま</dt><dd>画面を<b>いちばん上で下に引っぱる</b>と最新になります。ホーム画面のアプリで「アプリの新しいバージョンがあります」が出たら「更新する」</dd>' +
        '<dt>機種変更した</dt><dd>新しいスマホでホーム画面に追加し直して、' + (loginAll() ? 'ログイン' : '自分の名前') + '・通知をもう一度</dd></dl>'],
      // 幹部
      loginAll() ? ['login', 'all', 'ログイン・暗証番号', 'はじめての登録・忘れたとき',
        steps(['アプリを開くと<b>ログインの画面</b>。名前の一覧から<b>自分</b>を選ぶ', 'はじめての人は、自分だけの<b>暗証番号</b>（半角6文字以上）を決めて<b>「登録してはじめる」</b>。2回目からはその暗証番号でログイン', 'マネージャー・主将・副主将も同じ。<b>管理者</b>と<b>見るだけの人</b>だけは、管理者からもらった暗証番号でログインし、最初に自分の暗証番号に変える']) +
        '<ul class="dots"><li>アプリを開くたびに、ログインの期限が<b>半年</b>のびます</li>' +
        '<li>忘れたとき：管理者に<b>「登録を消して」</b>と伝える → もう一度登録できます（マネージャー・主将・副主将も同じ）。管理者はログイン画面の<b>「出し直しを頼む」</b></li>' +
        '<li>5回まちがえると15分ログインできません（続けてまちがえると、1時間・1日と長くなります）</li><li>ほかの人の名前で登録しないでください（管理者が消します）</li>' +
        '<li>iPhone は、ホーム画面に追加したアプリと Safari でログインが別です</li></ul>'] :
      ['login', 'staff', 'ログインする', '暗証番号・忘れたとき',
        steps(['「設定」→ <b>「ログイン」</b>', '自分の名前を選び、<b>暗証番号</b>を入れる（最初は管理者からもらった番号）', '最初のログインでは、<b>自分だけの暗証番号（半角6文字以上）</b>に変える']) +
        '<ul class="dots"><li>忘れたとき：ログイン画面の<b>「暗証番号を忘れたとき」</b>→ 名前を選んで依頼 → 管理者が新しい番号を出してくれます</li>' +
        '<li>5回まちがえると15分ログインできません（続けてまちがえると、1時間・1日と長くなります）</li><li>なくしたスマホは「設定」→「ログインしている端末」からログアウトできます</li></ul>'],
      loginAll() ? ['clipcheck', 'manager', '動画を確認する', '確認待ち・審議・取り消す',
        steps(['ホームの<b>「確認が要る動画」</b>を押す（または「今日の動画」→「すべて見る」→上の<b>「確認」</b>。数字は確認が要る本数）', '<b>確認待ち</b>（取り消された日に撮り直した動画）は、見て<b>「確認して『実施した』に」</b>', '部員が<b>「審議」</b>を押した動画は、見て<b>「問題なし」</b>か<b>「取り消す」</b>（理由は本人に届きます）。だれが押したかと、書いてあれば審議の理由が、動画を開いた画面に出ます', '1本終わると、<b>次の動画</b>がそのまま開きます']) +
        '<ul class="dots"><li>取り消すと、その日の「実施した」が外れます</li><li>動画が24時間届かなかった日は、自動で取り消されます</li></ul>'] : null,
      ['record', loginAll() ? 'admin' : 'manager', '実施記録をつける', '押すだけ・まとめて・確認して保存',
        steps(['下の <b>「記録」</b> を開く（日付は今日。' + kbd('‹') + ' で前の日にもつけられます）', 'やった人の <b>「実施した」</b> を押す（もう一度押すと戻る）', '<b>「保存する」</b>→ 内容を確かめて <b>「この内容で保存」</b>']) +
        '<ul class="dots"><li>押していない人は「実施していない」になります（メニューの対象日だけ。翌日から）</li>' +
        '<li>並び順：ポジション・学年・名前・<b>最近やった順</b>（よくやる人が上）</li>' +
        '<li>ほかのマネージャーがつけた記録は鍵マーク（変えるのは管理者）</li>' + (loginAll() ? '<li>動画を送った人は自動で「実施した」になっています（<b>動画</b>の印）。ここでは、動画を送れなかった人の分などをつけます。動画の「実施した」を外すときは、動画を取り消します</li>' : '') + '</ul>'],
      ['week', loginAll() ? 'admin' : 'manager', '1週間まとめて記録・修正', '表で7日分を一度に',
        steps(['「記録」の画面の <b>' + icon('more') + 'その他</b> →<b>「1週間まとめて記録」</b>', '部員×7日の表のマスを押すと「実施した」⇔「なし」が切り替わる（青い枠は未保存）', '<b>保存する</b>。週' + g + '回に届いた人がいると紙吹雪が出ます']) +
        tip('記録し忘れた日をあとからまとめて入れるときに便利です。左右の矢印で前の週に移れます。')],
      ['trash', loginAll() ? 'admin' : 'manager', 'まちがえて取り消したとき', '取り消した記録を戻す',
        steps(['「記録」の上の <b>「その他」</b>→<b>「取り消した記録」</b>', '戻したい記録の <b>「戻す」</b>']) + tip('マネージャーは自分が取り消したものだけ戻せます。ほかは管理者へ。')],
      ['exreg', 'manager', '免除を登録する', 'けが・病気の期間',
        steps(['部員のページを開く →「免除」の <b>「免除を追加」</b>', '開始日・終了日・理由（メモは任意）を入れて <b>「登録する」</b>']) +
        (loginAll() ? '<ul class="dots"><li>選手は自分で免除を申し込めます。<b>主将・副主将</b>（または管理者）が認めると、ここに「本人の申し込み」と出ます</li><li>申し込みから決まった免除は、マネージャーも「取り消す」で外せます</li></ul>' : '') +
        tip('部全体のオフ（試験期間・合宿など）は管理者が「設定」から登録します。')],
      ['body', 'staff', '体重を入れる', 'まとめて／1人ずつ',
        steps(['「部員」のいちばん上の <b>「体重をまとめて入れる」</b>（1人だけなら部員ページの「入れる」）', '測定日を選び、測った人だけ体重を入れる → <b>「保存」</b>']) + tip('うすい数字は、その日にもう入れてある体重です。同じ日にもう一度入れると、入れた項目だけ書きかえます（空の項目は前のまま）。数値は部員みんなが見られます（メモは幹部だけ）。')],
      ['line', 'manager', 'LINEで「まだの人」を送る', '文章を自動で作る',
        steps(['ホーム（週間・今週）の「週' + g + '回（マスト）まだの人」の下', '<b>「LINE用の文章をコピー」</b>→ LINEに貼る、または <b>「LINEで送る」</b>']) + tip('月間のホームでは、MVP・皆勤などの<b>表彰の文章</b>もコピーできます。')],
      ['menu', 'leader', 'メニューを作る', '対象・よく使う種目・動画',
        steps(['「メニュー」→ <b>「メニューを作成」</b>', '実施予定日と <b>対象</b>（全体／FW／BK、またはポジション）を選ぶ。対象人数の目安が出ます', 'メニュー名と内容を書く。<b>「よく使う種目から足す」</b>で押すだけで種目と回数の目安が入ります', '<b>「メニューを登録」</b>。内容に入れた種目にフォームの動画（部の種目か辞典）があれば、自動で「フォーム」ボタンが付きます（内容の下に「動画あり／なし」が出ます）']) +
        tip('対象は「メニュー参加」の人だけ。自主トレの人は入りません。')],
      ['exvideo', 'all', '種目のフォーム動画', '部位別に探す・やり方とポイント・登録（主将・副主将）',
        '<ul class="dots"><li>メニューを開くと、動画のある種目の行に <b>' + icon('play') + 'フォーム</b> ボタンがあります。押すと<b>アプリの中で</b>動画が流れます（Instagram・YouTube。ほかのサイトの動画はそのサイトで開きます）</li>' +
        '<li>器具（ダンベル・バーベル・ケトルベル・チューブ・ベンチ・椅子など）を使う種目には <span class="gear">' + icon('menu') + 'ダンベル</span> のような目印が付きます。目印がなければ自重でできます</li>' +
        '<li><b>「種目一覧」</b>で、<b>部位別</b>（胸・肩・背中・腕・腹・脚・尻・首・全身）に探せます。種目を押すと、動画・<b>効く筋肉の図</b>・<b>やり方・ポイント・気をつけること</b>（部で書いた説明）・その種目が入っている今後のメニューが見られます。SAVAS・マシンの動画から登録した種目には、動画元の説明を短くまとめたものが最初から入っています</li>' +
        '<li><b>「種目一覧」</b>（「メニュー」の上の切り替えの右・ホームのいちばん下）：種目辞典の約970種目を、<b>部位・器具</b>で絞ったり、<b>名前順・メニューに多い順・自分がよくやる順</b>に並べたりできます。自分が記録したことのある種目には、記録した日数の印が付きます。種目のページには<b>自分の記録</b>（日数・最後の日・いちばん重い回）も出ます</li></ul>' +
        '<h4>登録する（主将・副主将・管理者）</h4>' +
        steps(['<b>「種目一覧」</b>のいちばん上の <b>「SAVASの動画から選ぶ」</b>で、明治 SAVAS「筋トレ辞典」の動画（365本）からまとめて登録できます。同じ名前で別の動画があるものは「②」「③」が付いています。部のメニューに出てくる種目は最初から選んであります', 'ジムのマシン（チェストプレス・ラットプルダウン・レッグプレス・ハックスクワットなど37台）は <b>「マシンの動画から選ぶ」</b>で、LIFE FIT「マシンの使い方」の動画と、やり方とポイントをまとめて登録できます', '1つずつ入れるときは <b>「種目を登録」</b>（「動画がまだない種目」を押すと名前が入ります）', '種目名・動画のURL・<b>部位</b>・<b>器具</b>・<b>やり方とポイント</b>（1行に1つ）を入れて保存。「SQ」などの <b>別の書き方</b> も入れておくと、その書き方のメニューにも出ます']) +
        tip('1回登録すれば、その種目が入っているメニュー（これまで・これからの全部、型も）に出ます。メニューの「トレーニング内容」で、行の頭が種目名になっていれば合います（「スクワット 5×5」もOK）。')],
      ['tpl', 'leader', '型と繰り返し', '毎週のメニューを自動で作る',
        steps(['「メニュー」→ <b>「型」</b>→ <b>「型を作る」</b>（今あるメニューの「型にする」からも）', '<b>繰り返す曜日</b>を選ぶ → 4週間先まで自動で作られます（先の分は毎日、自動で足されます）', '型を直すと、手で直していない今日以降の分もそろいます']) +
        '<ul class="dots"><li>曜日を選ばなければ、作るときに「型から作る」で選ぶだけの型になります</li><li>1回だけ別の日にしたいとき：メニューを開いて <b>「別の日にコピー」</b></li></ul>'],
      ['selfrec', 'leader', '自主トレのおすすめ', '型に印を付けて、みんなに見せる',
        steps(['「メニュー」→ <b>「型」</b>で型を作る（または開いて編集）', '<b>「自主トレのおすすめとして、部員みんなに見せる」</b>に印を付けて保存', 'メニュー画面の上に、横に並んで出ます' + (loginAll() ? '（部員みんなに見えます）' : '（ログインしていない部員にも見えます）') + ''])],
      ['archive', 'leader', '主将・副主将の引き継ぎ', 'これまでのメニューを全部見る',
        steps(['「メニュー」→ <b>「これまでのメニュー一覧（引き継ぎ）」</b>', '種目名で探す・作った人で絞る。いいメニューは <b>「型にする」</b>', '<b>「表（CSV）で保存」</b>で、Excel やスプレッドシートに残せます'])],
      ['members', 'admin', '部員の管理', '追加・まとめて編集・進級',
        '<ul class="dots"><li><b>まとめて編集</b>：ポジション（メイン・サブ）と取り組み方を一度に</li><li><b>一覧を貼り付け</b>：「名前, PR, 参加」の形で何人でも</li>' +
        '<li><b>進級</b>：新年度に1回。1年→2年…、4年・M2は卒業／進学／そのままを選ぶ（留年は「そのまま」）</li><li>名簿は会計アプリと共通です</li></ul>'],
      loginAll() ? ['regs', 'admin', '部員の登録・主将と副主将・見るだけの人', 'だれが登録したか・登録を消す・免除を認める人・監督やOB',
        '<ul class="dots"><li>「設定」→ <b>「部員の登録」</b>：だれが登録したか（人数とまだの人）。本人ではない登録や、暗証番号を忘れた人は<b>「登録を消す」</b>→ 本人がもう一度登録できます（部員の編集画面にもあります）</li>' +
        '<li>会計アプリの名簿の<b>役割</b>が「主将」「副主将」の人は、メニューを作れて、選手の免除の申し込みを認められます（ログインは選手と同じく、本人が暗証番号を決めて登録）</li>' +
        '<li>「設定」→ <b>「見るだけの人」</b>：監督・コーチ・OB などを追加すると、最初の暗証番号が出ます。本人に直接伝えてください</li>' +
        '<li>アイコンがふさわしくないときは、その人のページで<b>「アイコンを元に戻す」</b></li></ul>'] : null,
      ['roles', 'admin', '役職の交代・暗証番号', '新年度の主将・副主将・マネージャー',
        (loginAll()
          ? steps(['主将・副主将・マネージャーの交代は、<b>会計アプリの名簿の「役割」</b>を変える（筋トレアプリにもそのまま反映。本人は自分の暗証番号のまま）', '管理者を変えるときは「設定」→ <b>「役職をまとめて付け替え」</b>で選んで保存 → 新しく管理者にした人で、まだ登録していない人には<b>最初の暗証番号</b>が出るので本人に伝える'])
          : steps(['「設定」→ <b>「役職をまとめて付け替え」</b>', '新しい主将・副主将・マネージャーを選んで保存 → <b>最初の暗証番号</b>がまとめて出るので本人に伝える'])) +
        '<ul class="dots"><li>暗証番号の<b>再発行の依頼</b>はホームと設定に出ます →「発行」</li><li>通知の「暗証番号の再発行の依頼」をオンにすると、スマホにも届きます</li></ul>'],
      ['settings', 'admin', '部のルールの設定', loginAll() ? '週の目標回数・オフ期間' : '週の目標回数・オフ期間・合言葉',
        '<ul class="dots"><li><b>週の目標回数</b>：いまは週' + g + '回（1〜7回）</li><li><b>部全体のオフ期間</b>：試験期間・合宿など、全員の目標をなしに</li>' +
        (loginAll() ? '' : '<li><b>閲覧の合言葉</b>：設定すると、知っている人だけ見られる</li>') + '<li><b>操作履歴</b>：だれが・いつ・何を変えたか</li></ul>']
    ];
  }
  /** 使い方ガイドの上：その立場の「画面で案内」 */
  function tourCard(role) {
    const key = role === 'all' ? 'all' : role, t = TOURS[key];
    if (!t) return '';
    const ok = !t.perm || can(t.perm);
    const what = (loginAll()
      ? { all: 'わたし・今日の1本・みんなの動画と審議・今日のメニュー・まだの人・ランキング・応援・免除の申し込み・フォームの動画', manager: '動画の確認・LINEで知らせる・免除', leader: 'メニューの作り方・型・部の種目の登録', admin: '部員・部員の登録・見るだけの人・役職の付け替え・要望・部のルール・操作履歴' }
      : { all: 'ホーム・ランキング・メニューとフォーム動画・応援・要望の送り方', manager: '記録のつけ方・1週間まとめて・免除・LINEで知らせる', leader: 'メニューの作り方・型・部の種目の登録', admin: '部員・役職の付け替え・要望・部のルール・操作履歴' })[key];
    return '<div class="tourcard"><span class="tourcard-i" aria-hidden="true">' + icon('play') + '</span><span class="tourcard-t"><b>画面で案内を見る（1分）</b><small>' + what + '</small></span>' +
      (ok ? '<button class="btn small primary" data-act="tour-start" data-v="' + key + '">はじめる</button>' : '<span class="tourcard-n">' + t.name + 'でログインすると見られます</span>') + '</div>';
  }
  function vHelp() {
    if (!S.helpRole) { const m = me(), p = m && m.perm === 'captain' ? 'leader' : m && m.perm; S.helpRole = p && HELP_ROLES.some((x) => x[0] === p) ? p : 'all'; } // 選手・見るだけの人は「みんな」
    const role = S.helpRole, open = S.route.arg || '';
    const show = (r) => role === 'all' ? r === 'all' : (r === role || r === 'staff' || (role === 'admin' && r !== 'all'));
    let h = '<div class="sub-h"><a class="ibtn" href="#settings" data-act="go-back" aria-label="戻る">' + icon('back') + '</a><h1>使い方ガイド</h1></div>' +
      '<div class="fbar"><div class="seg small help-seg" role="group" aria-label="だれ向け">' + HELP_ROLES.map((x) => '<button data-act="help-role" data-v="' + x[0] + '" aria-pressed="' + (role === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div>' +
      // 使い方動画：全員ログイン版は1分（ログイン・撮る・見る・自分のページ。howto-login）、前の版は40秒
      '<button class="howvid" data-act="video-open" aria-label="' + howtoLen() + 'でわかる使い方の動画を全画面で再生"><span class="hv-thumb"><img src="' + howtoSrc('jpg') + '" alt="" width="132" height="235"><span class="hv-play" aria-hidden="true">' + icon('play') + '</span></span>' +
      '<span class="howvid-t"><b>' + howtoLen() + 'でわかる使い方</b><small>' + (loginAll() ? 'ログイン・今日の1本を撮る・みんなの動画とランキング・自分のページ' : 'ホーム・ランキング・自分の名前・応援・フォーム動画・要望の送り方') + '（音はありません）</small><span class="hv-go">' + icon('play') + '全画面で見る</span></span></button>' +
      (aiOn() ? aiVidBtn(true) : '') +
      (role === 'all' ? '<p class="note is-top">知りたいところを押すと開きます。マネージャー・主将・副主将・管理者の使い方は、上で切り替えてください。</p>' : '<p class="note is-top">ログインしてできることです。みんな向けの使い方は「みんな」にあります。</p>') +
      tourCard(role) +
      '<div class="help">';
    // マネージャー・主将・副主将の画面は、その立場だけの使い方を先に（幹部共通のものはあと）
    const secs = helpSections().filter((x) => x && show(x[1]));
    if (role === 'manager' || role === 'leader') secs.sort((a, b) => (a[1] === role ? 0 : 1) - (b[1] === role ? 0 : 1));
    secs.forEach((x, i) => {
      h += '<details class="hsec" id="h-' + x[0] + '"' + (open === x[0] ? ' open' : '') + '><summary><span class="hnum">' + (i + 1) + '</span><span class="ht"><b>' + x[2] + '</b><small>' + x[3] + '</small></span></summary><div class="hb">' + x[4] + '</div></details>';
    });
    h += '</div><div class="toolbar center"><button class="btn" data-act="guide">はじめの紹介をもう一度見る</button></div>';
    return h;
  }

  /** 使い方の動画を全画面で再生する（黒い画面いっぱい。×・画面の外・戻るボタン・Esc で閉じる） */
  const howtoSrc = (ext) => (loginAll() ? 'media/howto-login.' + ext + '?v=4' : 'media/howto.' + ext + '?v=3');
  function howtoLen() { return loginAll() ? '1分' : '40秒'; }
  // 2.32.0-t16：AIでできること（2分14秒・字幕＋BGM。dev/ai-howto-*.js/py で作る）。こちらは音あり（開くと音が出る。消すのは動画の消音ボタン）
  const AI_VID = { src: (ext) => 'media/ai-howto.' + ext + '?v=2', len: '2分', t: 'AIでできること' };
  /** AIの動画を開くボタン（使い方ガイド・AIの画面）。wide：使い方ガイドの大きいカード */
  function aiVidBtn(wide) {
    if (!wide) return '<button type="button" class="ai-vid" data-act="video-open" data-v="ai">' + icon('play') + '<span>' + AI_VID.len + 'の動画で、できることを見る</span></button>';
    return '<button class="howvid" data-act="video-open" data-v="ai" aria-label="' + AI_VID.len + 'でわかる、' + AI_VID.t + 'の動画を全画面で再生"><span class="hv-thumb"><img src="' + AI_VID.src('jpg') + '" alt="" width="132" height="235" loading="lazy"><span class="hv-play" aria-hidden="true">' + icon('play') + '</span></span>' +
      '<span class="howvid-t"><b><span class="nw">' + AI_VID.len + 'でわかる、</span><span class="nw">' + AI_VID.t + '</span></b><small>聞き方・熟考・ファイルを付ける・記録や免除の下書き・グラフ・画面の案内（音楽が流れます）</small><span class="hv-go">' + icon('play') + '全画面で見る</span></span></button>';
  }
  function openVideo(kind) {
    closeVideo();
    const ai = kind === 'ai';
    const src = ai ? AI_VID.src : howtoSrc, label = ai ? AI_VID.len + 'でわかる、' + AI_VID.t : howtoLen() + 'でわかる使い方';
    const el = document.createElement('div');
    el.className = 'vplayer'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', label);
    el.innerHTML = '<video src="' + src('mp4') + '" poster="' + src('jpg') + '" controls autoplay playsinline' + (ai ? '' : ' muted') + '></video>' +
      '<button class="vp-x" data-act="video-close" aria-label="閉じる">×</button>';
    el.addEventListener('click', (ev) => { if (ev.target === el) closeVideo(); });
    document.body.appendChild(el);
    document.body.classList.add('sheet-open');
    const v = el.querySelector('video');
    v.addEventListener('ended', () => { setTimeout(() => { if (el.isConnected) closeVideo(); }, 600); });
    const p = v.play(); if (p && p.catch) p.catch(() => { if (ai && !v.muted) { v.muted = true; const q = v.play(); if (q && q.catch) q.catch(() => {}); } }); // 音つきで始められないときは、音なしで始める（消音ボタンで音を出せる）
  }
  function closeVideo() {
    const el = $('.vplayer:not(.out)');
    if (!el) return;
    const v = el.querySelector('video'); if (v) v.pause();
    const fr = el.querySelector('iframe'); if (fr) fr.src = 'about:blank';
    el.classList.add('out');
    setTimeout(() => el.remove(), reduceMotion() ? 0 : 200);
    // うしろの画面を動かさない印は、ほかの画面（シート・「新しくなったところ」）が出ていれば残す（2.32.0-t17：お知らせから動画を開いて閉じると、うしろが動いていた）
    if (!$('#sheet-root').innerHTML && !$('#guide-root').innerHTML) document.body.classList.remove('sheet-open');
    naviWatch(); // 「戻る」でも閉じる：45-back.js（2.33.0 から、ほかのシートなどと同じ仕組み）
  }
  /** アプリの中で再生できる形（埋め込み）に直す。Instagram と YouTube。ほかは null（外で開く） */
  function embedUrl(url) {
    const s = String(url || '');
    let m = s.match(/^https:\/\/(?:www\.)?instagram\.com\/(reel|p|tv)\/([A-Za-z0-9_-]+)/);
    if (m) return { kind: 'ig', src: 'https://www.instagram.com/' + (m[1] === 'tv' ? 'p' : m[1]) + '/' + m[2] + '/embed/' };
    m = s.match(/^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/);
    if (m) return { kind: 'yt', src: 'https://www.youtube-nocookie.com/embed/' + m[1] + '?autoplay=1&playsinline=1&rel=0' };
    return null;
  }
  /** フォームの動画をアプリの中で再生（全画面の黒い画面）。埋め込めないリンクは今までどおり外で開く */
  function playForm(url, name, ev) {
    const e = embedUrl(url);
    if (!e) return false;
    if (ev) ev.preventDefault();
    closeVideo();
    const el = document.createElement('div');
    el.className = 'vplayer fplayer ' + e.kind; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', (name || 'フォーム') + 'の動画');
    el.innerHTML = '<div class="fp-h"><b>' + esc(name || 'フォームの動画') + '</b></div>' +
      '<div class="fp-box"><iframe src="' + esc(e.src) + '" title="' + esc(name || 'フォーム') + 'の動画" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen loading="eager" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>' +
      '<a class="fp-out" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + (e.kind === 'ig' ? 'Instagram' : 'YouTube') + 'で開く</a>' +
      '<button class="vp-x" data-act="video-close" aria-label="閉じる">×</button>';
    el.addEventListener('click', (ev2) => { if (ev2.target === el || ev2.target.classList.contains('fp-box')) closeVideo(); });
    document.body.appendChild(el);
    if (e.kind === 'ig') fitInsta(el);
    document.body.classList.add('sheet-open');
    return true;
  }
  /** Instagram の埋め込みから「動画だけ」を切り抜いて見せる。
   *  埋め込みの中身：上に約54pxの名前の帯、その下に幅W×高さ1.25Wの枠があり、9:16の動画が真ん中に入っている（下は「いいね」など）。
   *  外からは中身をさわれないので、iframe をずらして、動画の部分だけが見える窓をつくる */
  const IG_HEAD = 54, IG_MIN = 326, IG_MAX = 540;
  let sbW = -1;
  /** 画面の横に場所をとるスクロールバーの幅（スマホは0。パソコンは15pxほど。埋め込みの中にも出るので、そのぶん枠が細くなる） */
  function scrollbarW() {
    if (sbW >= 0) return sbW;
    const d = document.createElement('div');
    d.style.cssText = 'position:absolute;top:-999px;width:100px;height:100px;overflow:scroll';
    document.body.appendChild(d); sbW = d.offsetWidth - d.clientWidth; d.remove();
    return sbW;
  }
  function fitInsta(el) {
    const box = $('.fp-box', el), fr = $('iframe', el);
    if (!box || !fr) return;
    const sb = scrollbarW();
    const availH = Math.max(240, window.innerHeight - 150), availW = Math.max(200, window.innerWidth - 24);
    // 中身の幅 Wc（= W − スクロールバー）に対して、枠の高さ = 1.25Wc、動画の幅 = 高さ × 9/16。画面に収まる中でいちばん大きく
    let Wc = Math.min(IG_MAX - sb, availH / 1.25, availW / (1.25 * 9 / 16));
    Wc = Math.max(IG_MIN - sb, Math.floor(Wc));
    const mh = Wc * 1.25, mw = mh * 9 / 16;
    const vw = Math.floor(mw) - 4, vh = Math.floor(mh) - 4;
    box.classList.add('igcrop');
    box.style.width = vw + 'px'; box.style.height = vh + 'px';
    Object.assign(fr.style, { width: (Wc + sb) + 'px', height: (IG_HEAD + Math.ceil(mh) + 320) + 'px', left: -Math.round((Wc - mw) / 2 + 2) + 'px', top: -(IG_HEAD + 2) + 'px' });
  }
  window.addEventListener('resize', () => { const el = $('.fplayer.ig'); if (el) fitInsta(el); });

  // ---------- はじめて開いた人への使い方ガイド（30秒） ----------
  // 30秒の紹介（初めて開いたとき）。それぞれの画面で、その場で設定もできる
  const GUIDE = [
    { t: 'KURFC 筋トレへようこそ', i: 'home', p: () => '部員みんなの筋トレの記録を見るアプリです。<b>見るだけならログインは不要</b>。<b>月曜〜日曜に週{g}回以上</b>がマストです。<br>このあと、<b>実際の画面を見ながら</b>使い方を案内します（1分）。' },
    { t: '自分の名前を選ぶ', i: 'users', p: () => '選ぶと、ホームに<b>「わたし」</b>（今週あと何回・届いた応援）が出て、通知も受け取れます。応援スタンプを送るときの名前にもなります。', x: 'self', tour: 'all' },
    { t: '通知を受け取る', i: 'bell', p: () => PUSH.endpoint ? 'この端末で通知を受け取っています。いらないものは、いつでも<b>「設定」→「通知」</b>で外せます。' : '「今週あと○回」や「応援が届いた」などを、スマホに通知します。<b>はじめはすべてオン</b>です。いらないものだけチェックを外して、下の<b>「オンにして次へ」</b>を押してください（あとで「設定」→「通知」でも変えられます）。', x: 'push' },
    { t: '見やすく・くわしく', i: 'gear', p: () => '文字の大きさと明るさは、いつでも「設定」で変えられます。わからないときは、上の ' + kbd('?') + ' の<b>「使い方ガイド」</b>を見てください。マネージャー・主将・副主将の使い方もあります。', x: 'view' }
  ];
  // 全員ログイン（setlog）：ログインした本人が「わたし」なので名前は選ばない。代わりに「今日の1本」を紹介する
  /** 紹介の版。上げると、前に見た人にも次に開いたとき1回だけもう一度出る */
  const GUIDE_REV = 2;
  const guideDue = () => (+store.get('guided', 0) || 0) < GUIDE_REV;
  function guideList() {
    const l = guideList0(), again = +store.get('guided', 0) > 0 && guideDue();
    // 前に紹介を見た人には、新しくなったことを1枚目で伝える
    return again ? l.map((g, k) => (k ? g : Object.assign({}, g, { t: '使い方の案内が新しくなりました', p: () => '使い方の案内を新しくしたので、もう一度だけ見てください（1分）。<br>' + g.p() }))) : l;
  }
  function guideList0() {
    if (!loginAll()) return GUIDE;
    return guideList1().filter((g) => !(store.get('setupDone', 0) && (g.x === 'push' || g.x === 'view'))); // はじめの設定で聞いたものは聞かない
  }
  function guideList1() {
    const pl = !!mePlayer();
    return GUIDE.map((g) => {
      if (g.x === 'self') return { intro: 1, t: '画面で使い方を見る', i: 'cam', tour: g.tour, p: () => { const l = guideList0(), last = !l.length || !!l[l.length - 1].intro; return 'このあと、<b>実際の画面を光らせながら</b>、' + (pl ? '動画の撮り方・応援スタンプ・免除の申し込み' : '選手の動画・応援スタンプ・ランキング') + 'などの場所を順に案内します（10か所ほど・1分）。' +
        (last ? '途中で<b>「閉じる」</b>を押してもかまいません。あとから「設定」→<b>「使い方の案内をもう一度」</b>で見られます。' : '途中で<b>「閉じる」</b>を押しても、紹介の続きに戻ります。'); } }; // 案内が最後の1枚なら、戻る「続き」は無い（C-005）
      if (g.i === 'home' && /ようこそ/.test(g.t)) return Object.assign({}, g, { p: () => '筋トレをしたら<b>2秒の動画</b>を送って記録し、部員みんなの記録と動画を見るアプリです。<br><b>ルールは3つ</b><br>① <b>月曜〜日曜に週{g}回以上</b>がマスト<br>② 筋トレをしたら、<b>その日のうちにアプリで2秒の動画を撮って送る</b>と「実施した」になる<br>③ けがや試験でできないときは<b>免除</b>を申し込む' });
      return g;
    });
  }
  let guideStep = 0;
  function guideExtra(x) {
    if (x === 'self') {
      const players = S.data && S.data.members ? sortMembers(S.data.members.filter((m) => m.active && m.player)) : [];
      return players.length ? '<label class="guide-self">自分の名前<span>（あとで設定で変えられます）</span><select data-act-change="pref-self"><option value="">選ばない</option>' + players.map((m) => '<option value="' + m.id + '"' + (PREF.self === m.id ? ' selected' : '') + '>' + esc(m.name) + '</option>').join('') + '</select></label>' : '';
    }
    if (x === 'push') {
      if (!pushSupported()) return '<p class="hint">この端末・ブラウザでは通知を受け取れません。</p>';
      if (!PWA.reg || !S.data.pushKey) return '<div class="guide-acts"><button class="btn" data-act="guide-push">' + icon('bell') + '通知の設定を開く</button></div>';
      if (!PUSH.ready) { loadPush().then(() => { if ($('#guide-root').innerHTML && guideList()[guideStep].x === 'push') openGuide(guideStep); }); return '<p class="empty small">読み込み中…</p>'; }
      if (PUSH.endpoint) return '<p class="okline">' + icon('check') + '通知はオンです</p>';
      const denied = Notification.permission === 'denied';
      return '<form data-form="gpush" class="form guide-push"><ul class="pushk">' + pushKindItems(pushKindsFor().map((k) => k[0])) + '</ul>' +
        (denied ? pushDeniedHelp() + '<p class="form-err" hidden></p>' : '<p class="form-err" hidden></p>') +
        (denied ? '' : '<div class="guide-acts"><button type="button" class="linkbtn" data-act="guide-next">通知はいらない（あとで「設定」から）</button></div>') + '</form>';
    }
    if (x === 'view') {
      return '<div class="guide-prefs"><div class="seg small" role="group" aria-label="文字の大きさ">' + SIZES.map((z) => '<button data-act="pref-size" data-v="' + z[0] + '" aria-pressed="' + (PREF.size === z[0]) + '">' + z[1] + '</button>').join('') + '</div>' +
        '<div class="seg small" role="group" aria-label="画面の明るさ">' + [['light', 'ライト'], ['dark', 'ダーク'], ['auto', 'スマホに<wbr>合わせる']].map((z) => '<button data-act="pref-theme" data-v="' + z[0] + '" aria-pressed="' + (PREF.theme === z[0]) + '">' + z[1] + '</button>').join('') + '</div></div>' +
        '<div class="guide-acts">' + (PUSH.endpoint ? '<button class="btn" data-act="push-test">' + icon('bell') + 'テスト通知を送る</button>' : '') + '<button class="btn" data-act="guide-help" data-v="">くわしい使い方ガイドを開く</button></div>';
    }
    return '';
  }
  /** 紹介の通知の説明で、まだオフ・いまオンにできる状態か（そのときは「次へ」を「オンにして次へ」にする） */
  const guidePushOff = () => pushSupported() && !!PWA.reg && !!(S.data && S.data.pushKey) && PUSH.ready && !PUSH.endpoint && Notification.permission !== 'denied';
  function openGuide(step) {
    const GL = guideList();
    guideStep = Math.max(0, Math.min(GL.length - 1, step || 0));
    const g = GL[guideStep], last = guideStep === GL.length - 1;
    const sub = (t) => t.replace(/\{g\}/g, goal());
    $('#guide-root').innerHTML = '<div class="guide-bg"></div><section class="guide" role="dialog" aria-modal="true" aria-label="使い方の紹介">' +
      '<div class="guide-i" aria-hidden="true">' + icon(g.i) + '</div><h2>' + esc(sub(g.t)) + '</h2><p>' + sub(g.p()) + '</p>' + guideExtra(g.x) +
      '<div class="guide-dots" aria-hidden="true">' + GL.map((x, i) => '<i class="' + (i === guideStep ? 'on' : '') + '"></i>').join('') + '</div>' +
      '<div class="actions">' + (guideStep ? '<button class="btn" data-act="guide-prev">戻る</button>' : '<button class="btn" data-act="guide-close">スキップ</button>') +
      (g.x === 'push' && guidePushOff() ? '<button class="btn primary" data-act="guide-push-next" autofocus>' + icon('bell') + 'オンにして次へ</button></div>'
        : '<button class="btn primary" data-act="' + (last && !g.tour ? 'guide-close' : 'guide-next') + '" autofocus>' + (g.tour ? '画面で案内を見る' : last ? 'はじめる' : '次へ') + '</button></div>') +
      '<p class="guide-n">' + (guideStep + 1) + ' / ' + GL.length + (guideStep ? '・<button class="linkbtn inline" data-act="guide-close">閉じる</button>' : '') + '</p></section>';
    document.body.classList.add('sheet-open');
    const b = $('#guide-root [autofocus]'); if (b) b.focus();
  }
  function closeGuide() { $('#guide-root').innerHTML = ''; if (!+store.get('guided', 0)) store.set('newsSeen', NEWS_REV); store.set('guided', GUIDE_REV); if (!$('#sheet-root').innerHTML) document.body.classList.remove('sheet-open'); if (S.data && !S.data.locked) render(); }

  // ---------- 実際の画面を指して案内する（ツアー） ----------
  // 1ステップ = { r: 画面, prep: 画面を開く前の準備, sel: 光らせる所（CSSセレクタ・配列・関数）, t: 見出し, p: 説明 }
  // 光らせる所がない（データがない・権限がない）ステップは飛ばす
  const firstPlayer = () => { const m = S.data && sortMembers(S.data.members.filter((x) => x.active && x.player))[0]; return m ? m.id : ''; };
  const segOf = (sel) => () => { const b = $(sel); return b ? b.closest('.seg') || b : null; };
  const TOURS = {
    all: { name: 'みんな', steps: [
      { r: 'home', sel: '.selfcard', t: 'わたし', p: '自分の今週の回数と、<b>あと何回で達成</b>かが出ます。届いた応援もここ。押すと自分のページ（自己ベスト・称号・体重の変化）。上のバーの<b>自分のアイコン</b>からも、どの画面からでも開けます。' },
      { r: 'home', sel: '.home-clips', login: 1, t: '今日の1本を撮る', p: () => (mePlayer() ? '筋トレをしたら' : '選手は筋トレをしたら') + '<b>「今日の1本を撮る」</b>（または下の<b>「撮る」</b>）で<b>2秒の動画</b>を送ります。日時と今日の数字は自動で入り、送るとその日は<b>「実施した」</b>になります。みんなの動画もここで見られます。' },
      { r: 'clips', login: 1, sel: () => $('.view-clips .clip-grid') || $('.view-clips .clip-unit') || $('.view-clips .toolbar'), t: 'みんなの動画・審議',
        p: () => 'ここが<b>みんなの動画</b>です（ホームの「今日の動画」→「すべて見る」で来られます）。部員みんなのその日の動画が見られます（日・週で切り替え）。押すと大きく見られて（左右に払うと次の人）、応援スタンプも送れます。' +
          (me() && me().perm !== 'guest' ? '<br>筋トレしているように見えない動画があったら、<b>動画を押して開いた画面の下</b>の<b>「審議」</b>を押してください。幹部が動画を見て判断します。理由も書けます（任意）。<b>押した人の名前と理由は幹部にだけ見えます</b>（本人には伝わりません）。' +
            ($('.view-clips .clip-grid .clip-card') ? '' : '（この日はまだ動画がありません。動画が出たら、押して開くと下に「審議」があります）') : '') },
      { r: 'home', sel: '.todaycard', t: '今日のメニュー', p: '主将・副主将が出した今日のメニューです。押すと内容と、種目ごとの<b>フォームの動画</b>が見られます。' },
      { r: 'home', sel: '.board', t: '部全体の数字', p: '部全体の実施回数と、<b>週{g}回（マスト）</b>を達成した人の割合です。すぐ上で<b>週間・月間</b>を切り替えられ、矢印で前の週・月も見られます。' },
      { r: 'home', sel: '.block.goal', t: 'まだの人', p: '今週まだ週{g}回に届いていない人です。名前を押すとその人のページ。その下の<b>「声をかけたい人」</b>は、連続達成がピンチの人です（幹部には、ペースが落ちている人も出ます）。' }, // 選手にはペースの欄は出ない（C-010）
      { r: 'home', sel: () => { const e = $('.view-home .podium') || $('.view-home .rlist'); return e ? e.closest('.block') || e : null; }, t: 'ランキング', p: 'この期間の実施回数の上位です。<b>「すべて見る」</b>で全員の順位と、FW対BK・ポジション別などの<b>分析</b>が見られます。' },
      { r: 'home', sel: '.block.feed', t: '応援スタンプを送る', p: () => '週{g}回の達成や節目が出ます。<b>「＋応援」</b>から9種類のスタンプを送れます（もう一度押すと取り消し）。' + (loginAll() ? 'あなたの名前で届きます。<b>動画</b>や<b>部員のページ</b>からも送れます。' : '自分の名前を選んでおくと、だれからか伝わります。') },
      { r: 'member', prep: () => { S.memberTab = 'rec'; }, arg: () => (loginAll() && mePlayer() ? me().id : ''), sel: () => { const b = $('#app [data-act="exreq-new"]') || $('#app [data-act="exempt-new"]'); return b ? b.closest('.block') || b : null; }, t: '免除を申し込む',
        p: () => 'けが・病気・試験などで筋トレできない期間は、自分のページのここから<b>免除</b>を' + (can('record') ? '入れます。幹部は<b>「免除を追加」</b>で、そのまま登録できます（選手は「免除を申し込む」から申し込み、主将・副主将（または管理者）が認めます）。' : '申し込みます。主将・副主将（または管理者）が認めると、') + '日数に合わせて<b>その週に必要な回数が減ります</b>（1週間まるごとなら、その週は数えません）。' },
      { r: 'exlist', sel: () => $('.view-exlist .exl-parts') || $('.view-exlist .exq-bar') || $('.view-exlist .sub-h'), t: 'フォームの動画', p: '種目の<b>フォームの動画</b>と<b>やり方・ポイント</b>は<b>「種目一覧」</b>（「メニュー」の上の切り替えの右・ホームのいちばん下）で、部位（胸・背中・脚など）や器具から探せます。メニューの種目の横の<b>「フォーム」</b>からも見られます。' },
      { r: 'home', sel: '.top-help', t: '使い方ガイド', p: () => 'わからないときはここ。<b>' + howtoLen() + 'の動画</b>と、立場ごとの使い方があります。この案内ももう一度見られます。「こうしてほしい」「ここがおかしい」は、<b>「設定」→「要望・不具合を送る」</b>から管理者に送れます。' }
    ] },
    manager: { name: 'マネージャー', perm: 'record', steps: [
      { r: 'clips', arg: () => 'queue', login: 1, sel: '.view-clips .seg', t: '動画の確認', p: '取り消された日に撮り直した<b>確認待ち</b>と、部員が<b>「審議」</b>を押した動画はここ。見て「問題なし」か「取り消す」を押すと、次の動画に進みます。動画を開くと、審議を押した人と理由（書いてあれば）も見られます。' },
      { r: 'home', need: 'mark', sel: ['.nav a.rec', '.nav a[href="#record"]'], t: '記録をつける', p: () => '記録はここから。' + (loginAll() ? '手で記録できるのは管理者だけです。' : 'マネージャーと管理者にだけ出ます。') + (loginAll() ? '動画を送った人は自動で「実施した」なので、ここは<b>動画を送れなかった人の分</b>などです。' : '') },
      { r: 'record', need: 'mark', sel: '.rec-date', t: '記録する日', p: 'ふだんは<b>今日</b>。矢印や日付を押すと、前の日の分もつけられます。' },
      { r: 'record', need: 'mark', sel: '.rec-menus', t: 'その日のメニュー', p: 'その日のメニューです。対象の人が上にまとまって出ます。' },
      { r: 'record', need: 'mark', sel: '.rec-list .rec-btn', t: '「実施した」を押すだけ', p: 'やった人の<b>「実施した」</b>を押します。もう一度押すと取り消せます。押していない対象者は「実施していない」になります。' },
      { r: 'record', need: 'mark', sel: '.rec-bar', t: '保存する', p: '押し終わったら<b>「保存する」</b>。保存するまでは反映されません。' },
      { r: 'record', need: 'mark', sel: '.rec-more', t: 'その他', p: '<b>1週間まとめて記録・修正</b>（表）と、<b>取り消した記録</b>はここです。' },
      { r: 'record', need: 'mark', sel: segOf('[data-act="rec-sort"]'), t: '並び順', p: '名前順・ポジション順などに並べ替えられます。FW・BKの絞り込みも上にあります。' },
      { r: 'home', sel: '.share-row', t: 'LINEで知らせる', p: '「まだの人」の一覧を、<b>LINE用の文章</b>にしてコピー・送信できます。' },
      { r: 'member', arg: firstPlayer, sel: '[data-act="exempt-new"][data-id]', t: '免除', p: () => 'けが・試験などで今週休む人は、その人のページで<b>「免除を追加」</b>。免除の日数に合わせて、その週に必要な回数が減ります（例：3日免除なら週' + Math.ceil(goal() * 4 / 7) + '回）。' }
    ] },
    leader: { name: '主将・副主将', perm: 'menu', steps: [
      { r: 'menus', prep: () => { S.menuTab = 'upcoming'; }, sel: '[data-act="menu-new"]', t: 'メニューを作る', p: '日付・対象（全体・FW・BK・ポジション）・内容を入れて保存すると、対象の人に<b>通知</b>が届きます。' },
      { r: 'menus', prep: () => { S.menuTab = 'upcoming'; }, sel: '.menus [data-act="menu-open"]', t: 'メニューを編集', p: 'メニューを押すと、編集・別の日にコピー・型にする・消すができます。' },
      { r: 'menus', sel: '[data-act="menu-tab"][data-v="templates"]', t: '型', p: 'よく使うメニューは<b>「型」</b>にしておくと、曜日ごとにすぐ作れます。' },
      { r: 'exlist', sel: () => { const b = $('.view-exlist [data-act="ex-new"]'); return b ? b.closest('.toolbar') || b : null; }, t: '部の種目を登録', p: '<b>「種目一覧」</b>のいちばん上の<b>「種目を登録」</b>で、種目ごとにフォームの動画を1本登録すると、メニューの種目の横に<b>「フォーム」</b>が出ます。' },
      { r: 'exlist', sel: '.view-exlist [data-act="sv-open"][data-v="savas"]', t: 'SAVASの動画から選ぶ', p: '自重・ダンベルなど<b>365本</b>から、まとめて選んで登録できます。やり方・ポイントも一緒に入ります。' },
      { r: 'exlist', sel: '.view-exlist [data-act="sv-open"][data-v="lifefit"]', t: 'マシンの動画から選ぶ', p: 'ジムのマシン<b>37台</b>の使い方の動画から選べます。' },
      { r: 'exlist', sel: '.view-exlist .exmiss', t: '動画がない種目', p: 'メニューに出てくるのに動画がない種目が、候補として出ます。押すと、名前が入った登録の画面が開きます。' },
      { r: 'home', login: 1, sel: '[data-act="exreqs-open"]', t: '免除の申し込み', p: '選手から免除の申し込みが届くと、ホームのいちばん上に出ます。押して、期間と理由を見て<b>「認める」</b>か<b>「認めない」</b>（2回押すと決まります）。' },
      { r: 'home', sel: '.share-row', t: 'LINEで知らせる', p: '「まだの人」の一覧を、<b>LINE用の文章</b>にしてコピー・送信できます。' }
    ] },
    admin: { name: '管理者', perm: 'admin', steps: [
      { r: 'settings', sel: '.links a[href="#members"]', t: '部員', p: '部員の追加・編集・権限。ポジションや取り組み方は<b>「まとめて編集」</b>が便利です。' },
      { r: 'members', sel: '[data-act="bulk-open"]', t: 'まとめて編集', p: '学年・ポジション・取り組み方を、表でまとめて直せます。' },
      { r: 'settings', sel: '[data-act="perms-open"]', t: '役職の付け替え', p: () => (loginAll() ? '<b>管理者</b>の付け替えはここ（主将・副主将・マネージャーは、会計アプリの名簿の役割で決まります）。新しく管理者にした人だけ、最初の<b>暗証番号</b>を発行します。' : '新年度の主将・副主将・マネージャーの交代はここ。新しい人の<b>暗証番号</b>もまとめて発行します。') },
      { r: 'settings', sel: '[data-act="regs-open"]', login: 1, t: '部員の登録', p: 'だれがいつ登録したか。本人ではない登録や、暗証番号を忘れた選手は<b>「登録を消す」</b>→ 本人がもう一度登録できます。' },
      { r: 'settings', sel: '[data-act="guests-open"]', login: 1, t: '見るだけの人', p: '監督・コーチ・OB などを追加すると、<b>最初の暗証番号</b>が出ます。本人に直接伝えてください。' },
      { r: 'settings', sel: '[data-act="trash-open"]', t: '取り消した記録', p: 'まちがえて取り消した「実施した」を戻せます。' },
      { r: 'settings', sel: '.links a[href="#feedback"]', t: '届いた要望・不具合', p: '部員から届いた要望です。対応したら<b>「対応済み」</b>に。' },
      { r: 'settings', sel: '[data-act="goal-open"]', t: '部のルール', p: () => '<b>週の目標回数</b>、試験や合宿の<b>オフ期間</b>、重さの目安' + (loginAll() ? '' : '、閲覧の合言葉') + 'はこの下で設定します。' },
      { r: 'settings', sel: '.links a[href="#logs"]', t: '操作履歴', p: 'だれが・いつ・何を変えたかが残ります。画面のエラーも自動で記録されます。' }
    ] }
  };
  const TOUR_FOR = { manager: 'manager', leader: 'leader', captain: 'leader', admin: 'admin' };
  let TOUR = null;
  function tourSteps(key) { return ((TOURS[key] && TOURS[key].steps) || []).filter((st) => (!st.login || loginAll()) && (!st.need || can(st.need)) && (!st.arg || st.arg())); } // need：その権限がある人だけ（2.30.1：手で記録するのは管理者だけ）
  function tourFind(st) {
    const list = typeof st.sel === 'function' ? [st.sel()] : [].concat(st.sel).map((q) => $(q));
    return list.find((el) => el && el.getClientRects().length) || null;
  }
  function tourBlock(ev) { if (TOUR && ev.cancelable) ev.preventDefault(); }
  function startTour(key, opt) {
    if (!TOURS[key]) return;
    closeSheet(); closeVideo();
    $('#guide-root').innerHTML = ''; document.body.classList.remove('sheet-open');
    TOUR = { key: key, i: -1, dir: 1, then: opt && opt.then, from: opt && opt.home ? '#home' : location.hash || '#home', el: null,
      saved: { menuTab: S.menuTab, rankTab: S.rankTab, exPart: S.exPart, memberTab: S.memberTab } };
    document.body.classList.add('touring'); document.documentElement.classList.add('touring');
    // 案内の間は「閉じる」「戻る」「次へ」だけ：画面のスクロール・ほかの所のタップはできない
    document.addEventListener('touchmove', tourBlock, { passive: false }); document.addEventListener('wheel', tourBlock, { passive: false });
    if (window.ResizeObserver) { let tm = 0; TOUR.ro = new ResizeObserver(() => { clearTimeout(tm); tm = setTimeout(tourRefit, 120); }); TOUR.ro.observe($('#app')); }
    $('#tour-root').innerHTML = '<div class="tour-bg" data-act="tour-noop"></div><div class="tour-probe" aria-hidden="true"></div><div class="tour-hole" aria-hidden="true"></div><section class="tour-tip" role="dialog" aria-modal="true" aria-live="polite"></section>';
    window.addEventListener('resize', tourPlace); window.addEventListener('scroll', tourPlace, { passive: true });
    tourGo(0, 1);
  }
  async function tourGo(i, dir) {
    if (!TOUR) return;
    const steps = tourSteps(TOUR.key);
    if (i < 0) i = 0;
    if (i >= steps.length) { endTour(true); return; }
    const st = steps[i], my = TOUR;
    if (TOUR.skip && TOUR.skip.has(i)) { tourGo(i + dir < 0 ? i + 1 : i + dir, i + dir < 0 ? 1 : dir); return; }
    TOUR.i = i; TOUR.dir = dir;
    $('#tour-root').classList.add('moving');
    if (st.prep) st.prep();
    if (st.arg && !st.arg()) { tourGo(i + dir, dir); return; }
    const hash = '#' + st.r + (st.arg ? '/' + st.arg() : '');
    TOUR.hash = hash === '#home' ? '' : hash;
    const moved = location.hash !== hash && !(hash === '#home' && (location.hash === '' || location.hash === '#'));
    if (moved) { $('#tour-root').classList.add('wait'); goHash(hash); } // 別の画面へ：中身がそろうまで、全体を暗くして待つ（途中の画面を見せない）
    else render();
    // 画面が描かれるのを待って探す（ないときは飛ばす）
    let el = null;
    for (let k = 0; k < 25 && !el; k++) { await new Promise((r) => setTimeout(r, 80)); if (TOUR !== my) return; el = S.route.name === st.r ? tourFind(st) : null; }
    if (el && moved) {
      // 後から読み込まれる中身（動画の一覧など）がそろい、場所が動かなくなるまで待つ（長くても4秒）
      const t0 = Date.now(); let last = null, still = 0;
      while (Date.now() - t0 < 4000) {
        await new Promise((r) => setTimeout(r, 100)); if (TOUR !== my) return;
        if (!el.isConnected) el = tourFind(st);
        if (!el) break;
        const y = el.getBoundingClientRect().top + window.scrollY;
        still = (!$('#app .loading') && last !== null && Math.abs(y - last) < 1) ? still + 1 : 0; last = y;
        if (still >= 2) break;
      }
    }
    $('#tour-root').classList.remove('wait');
    if (!el) { (TOUR.skip = TOUR.skip || new Set()).add(i); if (i + dir < 0) { tourGo(i + 1, 1); return; } tourGo(i + dir, dir); return; }
    TOUR.el = el;
    // 同じ画面の、まだ見ていない所で、いま無いものは先に数から外す（番号と合計が途中で変わらないように）
    steps.forEach((x, k) => { if (k > i && x.r === st.r && !x.prep && !x.arg && !st.arg && !tourFind(x)) (TOUR.skip = TOUR.skip || new Set()).add(k); });
    const fixed = (() => { for (let n = el; n && n !== document.body; n = n.parentElement) { const p = getComputedStyle(n).position; if (p === 'fixed' || p === 'sticky') return true; } return false; })();
    // 番号は、その画面に無くて飛ばした所を数えない（「7 / 10」の次が「9 / 10」にならないように）
    const skip = TOUR.skip || new Set(), total = steps.length - skip.size, no = steps.slice(0, i).filter((x, k) => !skip.has(k)).length + 1, sub = (t) => (typeof t === 'function' ? t() : String(t || '')).replace(/\{g\}/g, goal()); // 文が版で変わるものは関数
    $('.tour-tip').innerHTML = '<p class="tour-k">' + esc(TOURS[TOUR.key].name) + 'の使い方<span>' + no + ' / ' + total + '</span></p>' +
      '<h2>' + esc(sub(st.t)) + '</h2><p>' + sub(st.p) + '</p>' +
      '<div class="tour-acts"><button class="linkbtn" data-act="tour-close">閉じる</button><span></span>' +
      (i > 0 ? '<button class="btn small" data-act="tour-prev">戻る</button>' : '') +
      '<button class="btn small primary" data-act="tour-next" autofocus>' + (i === steps.length - 1 ? '終わる' : '次へ') + '</button></div>';
    let wait = 30;
    TOUR.fixed = fixed;
    if (!fixed && tourScroll(el, !reduceMotion())) wait = reduceMotion() ? 60 : 420;
    setTimeout(() => { if (TOUR === my) { tourPlace(); $('#tour-root').classList.remove('moving'); const b = $('.tour-tip [autofocus]'); if (b) b.focus({ preventScroll: true }); } }, wait);
  }
  /** 光らせる所と吹き出しが一緒に収まるようにスクロール（収まらない大きさなら、上をそろえる）。動かしたら true */
  function tourScroll(el, smooth) {
    const b = tourBounds(), r = el.getBoundingClientRect(), th = $('.tour-tip').getBoundingClientRect().height;
    const room = b.floor - b.head - 20, need = r.height + 12 + 14 + th;
    const want = need <= room ? b.head + 10 + (room - need) / 2 + 6 : b.head + 16;
    const dy = r.top - want;
    if (Math.abs(dy) <= 2) return false;
    window.scrollBy({ top: dy, behavior: smooth ? 'smooth' : 'auto' });
    return true;
  }
  /** 案内の途中で画面の中身が後から読み込まれて場所がずれたら（動画の一覧など）、光らせる所が見える位置に合わせ直す */
  function tourRefit() {
    if (!TOUR || !TOUR.el || $('#tour-root').classList.contains('moving')) return;
    if (!TOUR.el.isConnected) { const st = tourSteps(TOUR.key)[TOUR.i]; TOUR.el = st && tourFind(st); if (!TOUR.el) return; }
    if (!TOUR.fixed) {
      const b = tourBounds(), r = TOUR.el.getBoundingClientRect(), th = $('.tour-tip').getBoundingClientRect().height;
      const fits = r.height + 26 + th <= b.floor - b.head - 20;
      // 見えなくなった・吹き出しと一緒に収まらなくなったときだけ動かす（少しのずれは枠だけ合わせる）
      if (r.top < b.head || (fits ? r.bottom + 26 + th > b.floor : r.top > b.head + 40)) tourScroll(TOUR.el, false);
    }
    tourPlace();
  }
  /** 画面の使える範囲：上の見出し（固定）の下端・下のタブ（固定）の上端と、body の zoom の倍率 */
  function tourBounds() {
    const vh = window.innerHeight, probe = $('.tour-probe');
    const k = (probe && probe.getBoundingClientRect().left / 100) || 1; // 倍率は動かない目印で測る
    const top = $('.top'), tr = top && getComputedStyle(top).position.match(/sticky|fixed/) ? top.getBoundingClientRect() : null;
    const nav = $('.nav'), nr = nav ? nav.getBoundingClientRect() : null;
    return { k: k, vw: window.innerWidth, vh: vh, head: tr && tr.bottom > 0 && tr.bottom < vh / 3 ? tr.bottom : 0, floor: nr && nr.top > vh / 2 && nr.width > nr.height ? nr.top : vh };
  }
  /** 光らせる枠と吹き出しの位置（文字の大きさで body に zoom がかかっていても合うように、実際の倍率で割る） */
  function tourPlace() {
    if (!TOUR || !TOUR.el) return;
    const hole = $('.tour-hole'), tip = $('.tour-tip');
    if (!hole || !tip) return;
    if (!TOUR.el.isConnected) { const st = tourSteps(TOUR.key)[TOUR.i]; TOUR.el = st && tourFind(st); if (!TOUR.el) return; }
    const b = tourBounds(), k = b.k, vw = b.vw, vh = b.vh, pad = 6;
    const r = TOUR.el.getBoundingClientRect();
    const top = Math.max(4, r.top - pad), bot = Math.min(vh - 4, r.bottom + pad);
    const left = Math.max(4, r.left - pad), right = Math.min(vw - 4, r.right + pad);
    hole.classList.remove('cut');
    hole.style.left = left / k + 'px'; hole.style.top = top / k + 'px';
    hole.style.width = Math.max(0, right - left) / k + 'px'; hole.style.height = Math.max(0, bot - top) / k + 'px';
    const tw = Math.min(380 * k, vw - 24);
    tip.style.width = tw / k + 'px';
    const th = tip.getBoundingClientRect().height, gap = 12;
    // 光らせる所が下のタブの中なら、その上に出す
    const inNav = TOUR.el.closest('.nav');
    const floor = inNav ? Math.min(b.floor, top) : b.floor, ceil = b.head + 8;
    const cx = Math.min(Math.max(12, (left + right) / 2 - tw / 2), vw - tw - 12);
    let tx = cx, ty;
    if (!inNav && bot + gap + th <= floor - 8) ty = bot + gap; // 下
    else if (top - gap - th >= ceil) ty = top - gap - th; // 上
    else if (vw - right >= tw + gap + 12) { tx = right + gap; ty = Math.min(Math.max(ceil, top), floor - th - 8); } // 右
    else if (left >= tw + gap + 12) { tx = left - gap - tw; ty = Math.min(Math.max(ceil, top), floor - th - 8); } // 左
    else {
      // 画面に収まらない大きさ：吹き出しを下に置き、枠は吹き出しの上までにする
      ty = Math.max(ceil, floor - th - 8);
      const lim = ty - gap;
      if (lim > top + 40 && bot > lim) {
        // 行の途中で切らないように、吹き出しより上で終わる中身の区切りにそろえ、下はぼかす
        // 区切りの候補：一覧の1件（li・表の行）と、光らせる所のすぐ下の要素。なければ幅の広い要素
        const pick = (list, wide) => {
          let c = 0;
          for (let n = 0; n < list.length && n < 600; n++) {
            const rb = list[n].getBoundingClientRect();
            if (rb.height < 8 || (wide && rb.width < r.width * 0.6) || rb.bottom + pad > lim || rb.bottom <= c) continue;
            c = rb.bottom;
          }
          return c;
        };
        let cut = pick(TOUR.el.querySelectorAll(':scope > *, li, tr'), false);
        if (cut <= top + 40) cut = pick(TOUR.el.querySelectorAll('*'), true);
        const end = cut > top + 40 ? Math.min(lim, cut + pad) : lim;
        hole.style.height = Math.max(0, end - top) / k + 'px';
        hole.classList.add('cut');
        ty = end + gap; // 吹き出しは枠のすぐ下に
      }
    }
    tip.style.left = tx / k + 'px'; tip.style.top = ty / k + 'px';
  }
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) { window.__tourEl = () => TOUR && TOUR.el; window.__clipCacheClear = () => { S.clipCache = {}; S.clipErr = {}; }; window.__guideOpen = (i, fakePush) => { if (fakePush && !PUSH.endpoint) PUSH.endpoint = 'https://example.invalid/dev'; openGuide(i); return guideList().length; }; window.__setupOpen = (i) => { openSetup(() => {}); if (SETUP && i) setupGo(i); return SETUP ? SETUP.list.length : 0; }; window.__clipThumbReset = () => { S.clipThumb = {}; THUMB.asked = {}; }; window.__api = (op, payload, opt) => api(op, payload, opt); window.__net = () => ({ n: NET.n, bg: NET.bg, q: NET.q.length }); window.__render = () => { const t = performance.now(); render(); return performance.now() - t; }; window.__reload = async () => { await loadState(); render(); }; window.__wkFromMenu = (t, d) => wkFromMenu(t, d); window.__wkToEx = (x) => wkToEx(x); window.__wkFromEx = (x) => wkFromEx(x); window.__wk1rm = (w, r) => { const v = wk1rm(w, r); return v ? wkKg(v) : null; }; window.__wkTotals = (x) => wkTotals(x); window.__wkLines = (x) => wkLinesText(x); window.__lastLoadAgo = (ms) => { S.lastLoad = Date.now() - ms; }; window.__camState = () => ({ stream: !!CAM.stream, live: !!(CAM.stream && CAM.stream.getTracks().some((t) => t.readyState === 'live')), paused: !!document.querySelector('[data-act="cam-resume"]') }); } // 開発時のテスト用
  function endTour(done) {
    if (!TOUR) return;
    const t = TOUR; TOUR = null;
    if (t.ro) t.ro.disconnect();
    Object.assign(S, t.saved); // 案内で切り替えたタブは元に戻す
    $('#tour-root').innerHTML = ''; $('#tour-root').classList.remove('moving', 'wait');
    document.body.classList.remove('touring'); document.documentElement.classList.remove('touring');
    document.removeEventListener('touchmove', tourBlock, { passive: false }); document.removeEventListener('wheel', tourBlock, { passive: false });
    window.removeEventListener('resize', tourPlace); window.removeEventListener('scroll', tourPlace);
    store.set('tour:' + t.key, 1);
    if (location.hash !== t.from) goHash(t.from); else render();
    if (t.then) setTimeout(t.then, 350);
    else if (done) toast('案内は「使い方ガイド」からいつでも見られます');
  }
  /** はじめてその役割でログインしたとき：画面で案内するかを聞く（1回だけ） */
  /** ログインした直後：初めてなら紹介（30秒）、見たことがあれば役職の案内 */
  function afterLogin() {
    openDeep(); // 通知から開いて、ログインが切れていたとき：ログインしたら、その画面を開く（2.33.0）
    setTimeout(() => {
      if (gated() || TOUR || $('#guide-root').innerHTML || $('#sheet-root').innerHTML) return;
      if (guideDue()) openGuide(0); else if (!maybeNews() && !maybeIconAsk()) maybeRoleTour();
    }, 900);
  }

  // ---------- はじめの設定（登録した直後・もらった暗証番号を変えた直後に1回）：アイコン → 文字の大きさと明るさ → 通知 ----------
  // どれも「あとで」で飛ばせる。済んだら紹介へ（紹介では、ここで聞いた通知・見やすさは聞かない）
  let SETUP = null; // { i, list, then, wait }
  function setupSteps() {
    const m = me(), l = [];
    if (iconsOn() && m && m.perm !== 'guest' && memberById(m.id)) l.push('icon');
    l.push('view');
    if (pushSupported()) l.push('push');
    return l;
  }
  function openSetup(then) {
    if (!me()) { if (then) then(); return; }
    SETUP = { i: 0, list: setupSteps(), then: then || null, wait: 0 };
    store.set('iconAsk', 1); // ここで聞くので、「アイコンを決めませんか？」はもう出さない
    setupGo(0);
  }
  function setupGo(d) {
    if (!SETUP) return;
    SETUP.i = Math.max(0, SETUP.i + d);
    if (SETUP.i >= SETUP.list.length) { setupEnd(); return; }
    if (SETUP.list[SETUP.i] === 'icon') { const m = memberById(me().id); if (m && !S.iced) iconEditInit(m); } else S.iced = null;
    renderSetup();
    const b = $('#guide-root .setup'); if (b) b.scrollTop = 0;
  }
  function setupEnd() {
    const then = SETUP && SETUP.then;
    SETUP = null; S.iced = null;
    store.set('setupDone', 1);
    $('#guide-root').innerHTML = '';
    if (!$('#sheet-root').innerHTML) document.body.classList.remove('sheet-open');
    render();
    if (then) then();
  }
  const SETUP_HEAD = {
    icon: ['自分のアイコン', 'ランキング・応援・動画の一覧で、<b>名前の横</b>に出ます。<b>絵文字</b>か<b>写真</b>で決めてください。'],
    view: ['文字の大きさと明るさ', '押すとすぐ変わります。見やすいものを選んでください。'],
    // 選手でない人（幹部・見るだけ）には「今週あと○回」「応援」は届かないので、その人に届く種類で書く（C-022）
    push: ['通知', () => PREF.self ? '「今週あと○回」や「応援が届いた」などを、スマホに知らせます。'
      : pushKindsFor().filter((k) => k[3] !== 'self').slice(0, 2).map((k) => '「' + k[1] + '」').join('や') + 'などを、スマホに知らせます。']
  };
  function renderSetup() {
    if (!SETUP) return;
    const k = SETUP.list[SETUP.i], n = SETUP.list.length, last = SETUP.i === n - 1, m = me();
    let body = '', acts = '';
    if (k === 'icon') body = iconEditorHtml(); // 「あとで」「これにする」は中にある
    else if (k === 'view') body = setupViewHtml();
    else body = setupPushHtml();
    if (k !== 'icon') acts = '<div class="actions">' + (SETUP.i ? '<button class="btn" data-act="setup-prev">戻る</button>' : '') +
      '<button class="btn primary" data-act="setup-next" autofocus>' + (last ? 'はじめる' : '次へ') + '</button></div>';
    $('#guide-root').innerHTML = '<div class="guide-bg"></div><section class="guide setup" role="dialog" aria-modal="true" aria-label="はじめの設定">' +
      '<p class="setup-n">はじめの設定<span><b>' + (SETUP.i + 1) + '</b> / ' + n + '</span></p>' +
      (SETUP.i === 0 ? '<p class="setup-hi">ようこそ、<b>' + esc(m ? m.name : '') + '</b> さん。はじめに' + n + 'つだけ決めましょう（' + (SETUP.list.indexOf('icon') >= 0 ? 'どれもあとから変えられます。アイコンは自分のページ、ほかは「設定」から' : 'あとで「設定」からいつでも変えられます') + '）。</p>' : '') +
      '<h2>' + SETUP_HEAD[k][0] + '</h2><p>' + (typeof SETUP_HEAD[k][1] === 'function' ? SETUP_HEAD[k][1]() : SETUP_HEAD[k][1]) + '</p>' +
      '<div class="setup-b">' + body + '</div>' + acts +
      '<div class="guide-dots" aria-hidden="true">' + SETUP.list.map((x, i) => '<i class="' + (i === SETUP.i ? 'on' : '') + '"></i>').join('') + '</div></section>';
    document.body.classList.add('sheet-open');
    if (k === 'icon') iconEditorWire();
    const b = $('#guide-root [autofocus]'); if (b) b.focus();
  }
  function setupViewHtml() {
    return '<div class="setup-view">' +
      '<p class="ice-h">文字の大きさ</p><div class="seg small" role="group" aria-label="文字の大きさ">' + SIZES.map((z) => '<button data-act="pref-size" data-v="' + z[0] + '" aria-pressed="' + (PREF.size === z[0]) + '">' + z[1] + '</button>').join('') + '</div>' +
      '<p class="ice-h">画面の明るさ</p><div class="seg small" role="group" aria-label="画面の明るさ">' + [['light', 'ライト'], ['dark', 'ダーク'], ['auto', 'スマホに<wbr>合わせる']].map((z) => '<button data-act="pref-theme" data-v="' + z[0] + '" aria-pressed="' + (PREF.theme === z[0]) + '">' + z[1] + '</button>').join('') + '</div>' +
      '<div class="setup-sample" aria-hidden="true"><b>今週 2回</b><small>/3</small><span>あと1回で週3回 達成</span></div></div>';
  }
  function setupPushHtml() {
    if (!PWA.reg || !S.data.pushKey) {
      // アプリの準備（数秒）が終わるのを少し待つ
      if (SETUP.wait < 6) { SETUP.wait++; setTimeout(() => { if (SETUP && SETUP.list[SETUP.i] === 'push') renderSetup(); }, 1000); return '<p class="empty small">準備しています…</p>'; }
      return '<p class="hint">いまは通知の準備ができませんでした。あとで「設定」→「通知」でオンにしてください。</p>';
    }
    if (!PUSH.ready) { loadPush().then(() => { if (SETUP && SETUP.list[SETUP.i] === 'push') renderSetup(); }); return '<p class="empty small">読み込み中…</p>'; }
    const on = !!PUSH.endpoint, denied = Notification.permission === 'denied';
    const state = denied ? 'スマホの設定で「許可しない」になっています' : on ? 'この端末で受け取っています' : 'オフ';
    const kinds = pushKindsFor().filter((k) => !(k[3] === 'self' && !PREF.self));
    return '<div class="pmain setup-push"><label class="pk swk swmain"><span><b>通知を受け取る</b><small class="pstate' + (on ? ' on' : denied ? ' ng' : '') + '">' + state + '</small></span>' +
      '<input type="checkbox" class="sw" role="switch" data-act-change="setup-push"' + (on ? ' checked' : '') + (denied ? ' disabled' : '') + ' aria-label="通知を受け取る"></label>' +
      (denied ? pushDeniedHelp() : '') + '<p class="form-err" hidden></p></div>' +
      '<p class="hint">' + (on ? '届くもの' : 'オンにすると届くもの') + '：' + kinds.map((k) => k[1]).join('・') + '。いらないものは「設定」→「通知」で外せます。' + (kinds.some((k) => k[0] === 'clipnew') ? '<b>みんなの動画</b>は、だれかが出すたびに届くので数が多くなります。多いと感じたら、これだけ外してください。' : '') + '</p>';
  }
  /** もう登録している人で、アイコンがまだの人に1回だけ聞く（この端末で1回） */
  // ---------- アップデート情報（2.28.1。2.31.0 で「新しくなったこと」から名前を変えた）：本番に新しい機能を出したとき、前から使っている人に1回だけ知らせる ----------
  // 新しい機能を出すたびに NEWS の先頭に1つ足して NEWS_REV を上げる。はじめて使う人（紹介を見る人）には出さない
  // who：'player'＝選手だけ・'staff'＝幹部だけ・'all'＝全員（見るだけの人を除く）
  const NEWS_REV = 8;
  const NEWS = [
    { rev: 8, ver: '2.33.0', date: '2026-12', title: '操作しやすくなりました', items: [
      { who: 'all', i: 'back', t: '「戻る」で閉じられます', p: '開いた画面だけが閉じます。一覧に戻ると、<b>見ていた場所のまま</b>です。' },
      { who: 'all', i: 'check', t: '入れかけが残ります', p: '保存しないで閉じても、<b>15分</b>は続きから入れられます。' },
      { who: 'all', i: 'cam', t: '動画を続けて見られます', p: '開いた動画を<b>左右に払う</b>と、次の人に移ります。' },
      { who: 'player', i: 'plus', t: '電波がなくても大丈夫', p: 'やったメニューは「保存」を押しておくと、<b>つながったときに自動で保存</b>します。保存の途中で直した分が消えることがあったのも直しました。' },
      { who: 'staff', i: 'users', t: '確認が早くなりました', p: '動画の確認は、<b>次の動画へ自動で</b>進みます。免除の申し込みは、通知を押すと認める画面が開きます。' },
      { who: 'all', i: 'send', t: '要望の「対応済み」が見られます', p: '「要望・不具合を送る」の下に、<b>自分が送ったもの</b>が出ます。' }
    ] },
    { rev: 7, ver: '2.32.0', date: '2026-12', title: 'AIに聞く・称号が43種類に・自分のページへの入口', items: [
      { who: 'all', i: 'spark', on: 'ai', t: 'AIに聞く', p: '上のバーの<b>「AI」</b>から、筋トレ・食事・アプリの使い方など<b>何でも</b>聞けます。写真や動画も付けられます。「今日ベンチ80kgを5回3セット」と送ると、<b>記録の下書き</b>も作ります。自分の記録も Google に送って答えます（名前は送りません）。<button type="button" class="linkbtn inline news-vid" data-act="video-open" data-v="ai">▶ 2分の動画で見る</button>' },
      { who: 'staff', i: 'users', on: 'ai', t: 'AIに部全体の相談', p: '「今週、声をかけたほうがいい人は？」のように、<b>部全体の記録</b>を見て答えます。名前は「部員A」などにかえて送ります。' },
      { who: 'all', i: 'users', t: '自分のページは上のアイコンから', p: '上のバーの<b>自分のアイコン</b>を押すと、いつでも自分のページが開きます。' },
      { who: 'all', i: 'crown', t: '称号が43種類に', p: '<b>隠し称号</b>も増えました。自分のページの「実績」で、次の称号まであと何回かが見られます。' },
      { who: 'staff', i: 'cam', t: '選手でない人の「動画の特例」', p: '管理者が部員の「編集」で設定すると、マネージャーなど<b>選手でない人も動画を出せます</b>。' }
    ] },
    { rev: 6, ver: '2.31.6', date: '2026-12', title: '「審議」に理由を書けるようになりました', items: [
      { who: 'all', i: 'flag', t: '「審議」に理由を書けます（任意）', p: '動画の「審議」を押すと、<b>理由を書く欄</b>が出ます。書かなくても押せます。' },
      { who: 'staff', i: 'users', t: '審議を押した人と理由が見られます', p: '審議が押された動画を開くと、<b>押した人と理由</b>が並んで出ます。幹部への通知にも理由が入ります。' },
      { who: 'player', i: 'send', t: '動画が送れないときの直し', p: '電波が弱いときなどに送信が止まっても、<b>早めに自動で送り直す</b>ようにしました。それでも送れなかったときは、そのわけ（電波・時間切れなど）が出ます。' },
      { who: 'all', i: 'menu', t: '種目の説明を直しました', p: '動画がある<b>85種目</b>の説明を、動画の中身に合わせて直しました。' }
    ] },
    { rev: 5, ver: '2.31.1', date: '2026-12', title: 'マックスの直し方・種目の説明の見直しなど', items: [
      { who: 'all', i: 'crown', t: 'マックスは今の値を見ながら直せます', p: 'その日の記録があるときは、入れる画面に<b>今の値</b>が出ます。幹部がまとめて入れるときは<b>入れた種目だけ</b>を書きかえ、空の欄は前の値のまま残ります（体重も同じ）。' },
      { who: 'all', i: 'lock', t: '暗証番号のまちがいが続いたとき', p: '同じ名前で5回まちがえると15分、さらに続けてまちがえると<b>1時間・1日</b>とログインできない時間が長くなります。ほかの人のログインは止まりません。' },
      { who: 'all', i: 'menu', t: '種目の説明を見直しました', p: '約460種目の<b>やり方・ポイント・気をつけること</b>の間違いや言い方を直しました。12種目は名前も直しました（前の名前でも探せます）。' },
      { who: 'all', i: 'menu', t: '効く筋肉の図をぬり直しました', p: '筋肉の形からはみ出したり、ぎざぎざになったりしていた所を、<b>28か所すべて</b>、前と後ろの両方で筋肉の線にそってぬり直しました。' },
      { who: 'staff', i: 'menu', t: '部の種目は種目一覧に', p: 'メニューの「種目の動画」は<b>種目一覧</b>にまとめました（メニューの上の切り替えの右）。「部の種目」を押すと、部で登録した種目だけが出ます。主将・副主将は、種目一覧のいちばん上の「種目を登録」から登録します。', go: ['#exlist', '種目一覧を開く'] },
      { who: 'staff', i: 'cal', t: '週の途中で入部した人', p: '入部した週は、退部した週と同じく<b>週の目標（マスト）の回数に数えません</b>。次の週から数えます。' }
    ] },
    { rev: 4, ver: '2.31.0', date: '2026-12', title: '動画は1日1本に・種目一覧のご案内', items: [
      { who: 'player', i: 'check', t: '動画は1日1本', p: '<b>動画は1日1本だけ</b>出せます（「実施した」は1日1回なので）。出したあとに「撮る」を押しても、カメラは開きません。幹部に動画を取り消された日だけは、撮り直せます。' },
      { who: 'player', i: 'cal', t: '夜中（0時〜4時）の動画は前の日の分', p: '夜0時〜朝4時に撮った動画は、<b>前の日の分</b>になります。夜の筋トレが0時をまたいでも、その日の1回として数えます。撮る画面の上にも「12/5の分」のように出ます。' },
      { who: 'all', i: 'menu', t: '種目一覧で種目を探せます', p: 'ホームのいちばん下にあります。約970種目を、部位や器具で絞ったり、<b>自分がよくやる順</b>に並べたりできます。種目を押すと、<b>効く筋肉の図</b>ややり方が見られます。', go: ['#exlist', '種目一覧を開く'] }
    ] },
    { rev: 3, ver: '2.30.0', date: '2026-12', title: 'マックス測定と、種目の「効く筋肉」の図が入りました', items: [
      { who: 'all', i: 'crown', t: 'マックス測定とランキング', p: 'ベンチプレス・スクワット・デッドリフトのマックスを、自分のページの「<b>MAX・体重</b>」から入れられます（幹部は全員分をまとめて入れられます）。「ランキング」の「<b>マックス</b>」で、種目ごと・合計の順位が見られます（全体・FW・BK）。' },
      { who: 'all', i: 'menu', t: '効く筋肉の図・やり方・気をつけること', p: '辞典の約970種目すべてに、<b>効く筋肉の図</b>（メインは赤・サブはうすい赤）と、部で書いた<b>やり方・ポイント・気をつけること</b>が付きました。「種目一覧」や記録の種目名から開けます。' }
    ] },
    { rev: 2, ver: '2.29.0', date: '2026-12', title: 'やったメニューと種目辞典が新しくなりました', items: [
      { who: 'player', i: 'check', t: '1セットずつ記録・前回の数字・推定1RM', p: 'やったメニューは<b>1セットずつ</b>重さと回数を入れられます。<b>前回の数字</b>がうすく出て、「前回と同じを入れる」でまとめて入ります。<b>推定1RM</b>・合計・総負荷量も出ます。' },
      { who: 'player', i: 'rank', t: '重さの目安', p: 'ベンチプレス・スクワット・デッドリフトなどは、体重から<b>基本・目標・上級</b>の目安（ExRx の基準）が出ます。' },
      { who: 'player', i: 'cal', t: '部位ごとのセット数', p: '自分のページで、<b>この7日</b>に胸・背中・脚などを何セットやったかが見られます。' },
      { who: 'all', i: 'menu', t: '種目辞典と「種目一覧」', p: '記録の種目は約970種目の<b>辞典から選べます</b>（「ベンチ」「RDL」などの略し方でも出ます）。ホームのいちばん下の<b>「種目一覧」</b>で、部位・器具で絞ったり、自分がよくやる順に並べたりできます。' },
      { who: 'staff', i: 'users', t: '目安に届いた人・辞典にない種目', p: 'ホームに<b>「目安に届いた人」</b>が出ます。種目一覧のいちばん上に、記録に出てくる<b>辞典にない種目</b>が出て、新しい種目として登録するか「別の書き方」にできます。' }
    ] },
    { rev: 1, ver: '2.28.1', date: '2026-12', title: 'やったメニューを残せるようになりました', items: [
      { who: 'player', i: 'plus', t: 'やったメニューを残せます（任意）', p: '今日の動画を出したあと、ホームに<b>「今日やったメニューも記録しますか？」</b>が出ます。種目・重さ・回数・セットを入れられます。入れなくても「実施した」は動画で付きます。見られるのは<b>自分と幹部だけ</b>です。' }
    ] }
  ];
  function newsItems(n) {
    const m = me(), pl = !!mePlayer(), st = !!(m && m.perm !== 'guest' && can('anyStaff'));
    return n.items.filter((x) => (!x.on || (x.on === 'ai' && aiOn())) && (x.who === 'all' ? !!(m && m.perm !== 'guest') : x.who === 'player' ? pl : st));
  }
  /** 前から使っている人に、まだ見ていない「アップデート情報」を出す。出したら true */
  function maybeNews() {
    const m = me();
    if (!loginAll() || !m || m.perm === 'guest' || m.mustChange || TOUR || SETUP || gated() || $('#guide-root').innerHTML || $('#sheet-root').innerHTML) return false;
    if (!+store.get('guided', 0)) return false; // はじめて使う人には出さない（紹介を閉じたときに見たことにする）
    const seen = +store.get('newsSeen', 0) || 0;
    if (seen >= NEWS_REV) return false;
    // まだ見ていない回を、まとめて1枚で出す（2.31.0。前は いちばん新しい回だけで、間の回を見ないままになっていた）
    const list = NEWS.filter((x) => x.rev > seen && newsItems(x).length);
    if (!list.length) { store.set('newsSeen', NEWS_REV); return false; }
    openNews(list);
    return true;
  }
  const newsList = (items) => '<ul class="news-l">' + items.map((x) => '<li><span class="news-ic" aria-hidden="true">' + icon(x.i) + '</span><div><b>' + esc(x.t) + '</b><p>' + x.p + '</p>' +
    (x.go ? '<button class="btn small news-go" data-act="news-go" data-v="' + esc(x.go[0]) + '">' + icon('next') + esc(x.go[1]) + '</button>' : '') + '</div></li>').join('') + '</ul>';
  /** n：1回分、または まだ見ていない回の並び（新しい順） */
  function openNews(n) {
    const list = Array.isArray(n) ? n : [n || newsLatest() || NEWS[0]];
    const one = list.length === 1, n0 = list[0];
    $('#guide-root').innerHTML = '<div class="guide-bg"></div><section class="guide news" role="dialog" aria-modal="true" aria-label="アップデート情報">' +
      '<div class="guide-i" aria-hidden="true">' + icon('star') + '</div><h2>アップデート情報</h2>' +
      (one ? '<p class="news-v">バージョン ' + esc(n0.ver) + '</p>' + newsList(newsItems(n0))
        : '<p class="news-v">前に開いてから、' + list.length + '回アップデートしました</p>' + list.map((x) => '<h3 class="news-h">バージョン ' + esc(x.ver) + '</h3>' + newsList(newsItems(x))).join('')) +
      '<div class="actions"><button class="btn primary" data-act="news-close" autofocus>わかりました</button></div>' +
      '<p class="guide-n">あとからでも「設定」→「アップデート情報」で見られます</p></section>';
    document.body.classList.add('sheet-open');
    store.set('newsSeen', NEWS_REV);
    const b = $('#guide-root [autofocus]'); if (b) b.focus({ preventScroll: true }); // 長いときも、上（見出し）から読めるように
    const g = $('#guide-root .guide'); if (g) g.scrollTop = 0;
  }
  window.__news = () => openNews();
  /** 設定に「アップデート情報」を出すか（その人に見せる中身があるときだけ） */
  /** その人に見せる中身がある、いちばん新しい「アップデート情報」（選手だけ向けの回は、マネージャーには前の回を出す） */
  const newsLatest = () => NEWS.find((x) => newsItems(x).length) || null;
  const newsAny = () => !!(loginAll() && me() && me().perm !== 'guest' && newsLatest());
  function maybeIconAsk() {
    const m = me(), mm = m && memberById(m.id);
    if (!iconsOn() || !m || m.perm === 'guest' || !mm || mm.ic || store.get('iconAsk', 0) || TOUR || SETUP || gated() || $('#guide-root').innerHTML || $('#sheet-root').innerHTML) return false;
    store.set('iconAsk', 1);
    $('#guide-root').innerHTML = '<div class="guide-bg"></div><section class="guide icon-ask" role="dialog" aria-modal="true" aria-label="自分のアイコン">' +
      '<div class="guide-av">' + avatar(mm, 'av-lg') + '</div><h2>自分のアイコンを決めませんか？</h2>' +
      '<p>ランキング・応援・動画の一覧で、<b>名前の横</b>に出ます。<b>絵文字</b>か<b>写真</b>で決められます（1分）。</p>' +
      '<div class="actions"><button class="btn" data-act="icon-ask-later">あとで</button><button class="btn primary" data-act="icon-ask-go" autofocus>アイコンを決める</button></div>' +
      '<p class="guide-n">あとからでも、上のバーの自分のアイコン → 自分のページで決められます</p></section>';
    document.body.classList.add('sheet-open');
    const b = $('#guide-root [autofocus]'); if (b) b.focus();
    return true;
  }
  function clearGuideRoot() { $('#guide-root').innerHTML = ''; if (!$('#sheet-root').innerHTML) document.body.classList.remove('sheet-open'); }
  function maybeRoleTour() {
    const m = me(), key = m && TOUR_FOR[m.perm];
    if (!key || store.get('tour:' + key, 0) || store.get('tourAsk:' + key, 0) || TOUR || $('#guide-root').innerHTML || $('#sheet-root').innerHTML || !store.get('guided', 0)) return;
    store.set('tourAsk:' + key, 1);
    const what = { manager: loginAll() ? '動画の確認と免除の登録' : '記録のつけ方', leader: 'メニューの作り方と部の種目', admin: '部員・役職・部のルールの設定' }[key];
    $('#guide-root').innerHTML = '<div class="guide-bg"></div><section class="guide" role="dialog" aria-modal="true" aria-label="' + esc(TOURS[key].name) + 'の使い方">' +
      '<div class="guide-i" aria-hidden="true">' + icon(key === 'manager' ? 'check' : key === 'leader' ? 'menu' : 'gear') + '</div><h2>' + esc(TOURS[key].name) + 'の使い方</h2>' +
      '<p>' + esc(m.name) + ' さん、ようこそ。<b>' + what + '</b>を、実際の画面で案内します（1分）。</p>' +
      '<div class="actions"><button class="btn" data-act="tour-later">あとで</button><button class="btn primary" data-act="tour-start" data-v="' + key + '" autofocus>画面で案内を見る</button></div>' +
      '<p class="guide-n">あとからでも「使い方ガイド」で見られます</p></section>';
    document.body.classList.add('sheet-open');
    const b = $('#guide-root [autofocus]'); if (b) b.focus();
  }

  function vLogs() {
    if (!can('admin')) return '<p class="empty">操作履歴を見られるのは管理者だけです。</p>';
    let h = '<div class="sub-h"><a class="ibtn" href="#settings" aria-label="戻る">' + icon('back') + '</a><h1>操作履歴</h1></div>' +
      '<div class="toolbar"><button class="btn small" data-act="perf-open">アプリの速さ（部員のスマホ）</button></div>';
    if (!S.logs) { loadLogs(0); return h + '<p class="empty">読み込み中…</p>'; }
    if (!S.logs.list.length) return h + emptyState('list', 'まだ履歴がありません', '');
    h += '<ul class="logs">' + S.logs.list.map((x) =>
      '<li><div class="log-h"><b>' + esc(x.action) + '</b><time>' + esc(x.at.slice(5, 16).replace('-', '/')) + '</time></div>' +
      (x.detail ? '<p>' + esc(x.detail) + '</p>' : '') + '<small>' + esc(x.name || 'スプレッドシート') + (x.role ? '（' + esc(x.role) + '）' : '') + '</small></li>').join('') + '</ul>';
    if (S.logs.list.length < S.logs.total) h += '<div class="toolbar"><button class="btn" data-act="logs-more">もっと見る</button></div>';
    return h;
  }
  async function loadLogs(offset) {
    try {
      const r = await api('logs', { limit: 100, offset: offset });
      S.logs = { list: (offset && S.logs ? S.logs.list : []).concat(r.logs), total: r.total };
    } catch (e) { if (e && e.code === 'relogin') return; S.logs = { list: [], total: 0 }; toast(e.message, 'err'); }
    if (S.route.name === 'logs') render();
  }

  // ===== src/app/21-account.js：要望・不具合・ログイン・部員の編集 =====
  // ---------- 要望・不具合 ----------
  const FB_KINDS = [['idea', '要望・アイデア'], ['bug', '不具合・おかしいところ'], ['other', 'その他']];
  function openFeedback() {
    const self = PREF.self && memberById(PREF.self);
    openSheet('要望・不具合を送る',
      '<form data-form="feedback" class="form"><fieldset><legend>種類</legend><div class="radios">' +
      FB_KINDS.map((k, i) => '<label><input type="radio" name="kind" value="' + k[0] + '"' + (i === 0 ? ' checked' : '') + '><span>' + k[1] + '</span></label>').join('') + '</div></fieldset>' +
      '<label>内容<textarea name="text" rows="5" maxlength="1000" required autofocus placeholder="例：ランキングで、FWだけの順位も見たい／記録の画面で名前が2行になる"></textarea></label>' +
      '<p class="hint">' + (me() ? esc(me().name) + ' さんとして送ります。' : self ? esc(self.name) + ' さんとして送ります（設定で選んだ名前）。' : '名前なしで送ります（設定で自分の名前を選ぶと、名前つきになります）。') +
      '管理者に届きます。不具合は「どの画面で・何をしたら・どうなったか」があると早く直せます。</p><p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">' + icon('send') + '送る</button></div></form>' +
      (loginAll() && me() ? '<div class="fb-mine" id="fb-mine">' + fbMineHtml() + '</div>' : ''));
    loadFbMine();
  }
  // ---- 自分が送ったもの（2.33.0）：前は、送ったあとどうなったかを本人が見られなかった ----
  function fbMineHtml() {
    const x = S.fbMine;
    if (!x || !x.list || !x.list.length) return '';
    return '<h3>前に送ったもの</h3><ul class="fb-list">' + x.list.map((f) => '<li class="fb-i' + (f.done ? ' done' : '') + '"><div class="fb-h"><span class="chip fb-' + f.kind + '">' + (FB_KINDS.find((k) => k[0] === f.kind) || ['', 'その他'])[1] + '</span>' +
      '<time>' + mdw(f.at.slice(0, 10)) + '</time><span class="fb-st' + (f.done ? ' ok' : '') + '">' + (f.done ? icon('check') + '対応済み' + (f.doneAt ? '（' + md(f.doneAt.slice(0, 10)) + '）' : '') : 'まだ') + '</span></div><p class="pre">' + nl2br(f.text) + '</p></li>').join('') + '</ul>' +
      '<p class="note">管理者が「対応済み」にすると、ここに出ます。見られるのは自分だけです（送った中身は管理者も見られます）。</p>';
  }
  async function loadFbMine() {
    if (!loginAll() || !me() || (S.fbMine && Date.now() - S.fbMine.at < 60000)) return;
    try { const r = await api('feedbackMine', {}); S.fbMine = { at: Date.now(), list: r.items || [] }; } catch (e) { return; } // 読めなくても、送ることはできる
    const el = $('#fb-mine'); if (el) el.innerHTML = fbMineHtml();
  }
  function vFeedback() {
    if (!can('admin')) return '<p class="empty">要望・不具合の一覧を見られるのは管理者だけです。</p>';
    let h = '<div class="sub-h"><a class="ibtn" href="#settings" data-act="go-back" aria-label="戻る">' + icon('back') + '</a><h1>要望・不具合</h1></div>';
    if (!S.fb) { loadFeedback(); return h + '<p class="empty">読み込み中…</p>'; }
    if (S.fb.err) return h + '<p class="empty">' + esc(S.fb.err) + '</p>';
    if (!S.fb.list.length) return h + emptyState('send', 'まだ届いていません', '部員が「設定」→「要望・不具合を送る」から送ると、ここに出ます。');
    const open = S.fb.list.filter((x) => !x.done), done = S.fb.list.filter((x) => x.done);
    const li = (x) => '<li class="fb-i' + (x.done ? ' done' : '') + '"><div class="fb-h"><span class="chip fb-' + x.kind + '">' + (FB_KINDS.find((k) => k[0] === x.kind) || ['', 'その他'])[1] + '</span><time>' + esc(x.at.slice(5, 16).replace('-', '/')) + '</time></div>' +
      '<p class="pre">' + nl2br(x.text) + '</p><small>' + esc(x.from || '名前なし') + (x.page ? '・' + esc(x.page) : '') + (x.version ? '・v' + esc(x.version) : '') + '</small>' +
      '<button class="btn small' + (x.done ? '' : ' primary') + '" data-act="fb-done" data-id="' + esc(x.id) + '" data-v="' + (x.done ? '0' : '1') + '">' + (x.done ? '未対応に戻す' : icon('check') + '対応済みにする') + '</button></li>';
    h += '<section class="block"><div class="block-h"><h2>未対応</h2><span class="count">' + open.length + '件</span></div>' + (open.length ? '<ul class="fb-list">' + open.map(li).join('') + '</ul>' : '<p class="empty small">ありません。</p>') + '</section>';
    if (done.length) h += '<details class="block gone-box"><summary><h2>対応済み</h2><span class="count">' + done.length + '件</span></summary><ul class="fb-list">' + done.map(li).join('') + '</ul></details>';
    return h + '<p class="note">画面のエラーは自動で「操作履歴」に残ります（「画面のエラー」）。</p>';
  }
  async function loadFeedback() {
    try { const r = await api('feedbackList', {}); S.fb = { list: r.feedback }; S.data.feedbackOpen = r.open; }
    catch (e) { if (e && e.code === 'relogin') return; S.fb = { list: [], err: e.message }; }
    if (S.route.name === 'feedback') render();
  }
  function openLifts() {
    const list = wkOwnLifts().slice();
    while (list.length < 5) list.push({ name: '', ratio: '' });
    openSheet('重さの目安（ほかの種目）',
      '<form data-form="lifts" class="form"><p class="lead-line small">ベンチプレス・スクワット・デッドリフトは、ExRx の基準（18〜39歳の男性）で 基本・目標・上級 を出します（ここでは変えません）。ほかの種目は、ここで 体重×倍率 を決めると、部員ページの体重の下に「何kgが目安」と出ます（2.5kg きざみ）。</p>' +
      '<div class="lift-rows">' + list.map((x, i) => '<div class="two"><label>種目' + (i + 1) + '<input type="text" name="ln" maxlength="20" value="' + esc(x.name) + '" placeholder="例：パワークリーン"></label>' +
        '<label>倍率<input type="text" inputmode="decimal" name="lr" value="' + esc(x.ratio) + '" placeholder="例：0.9"></label></div>').join('') + '</div>' +
      '<p class="hint">空の行は保存しません（12種目まで）。倍率は部のS&Cの方針に合わせてください。</p><p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>');
  }

  // ---------- ログイン・暗証番号 ----------
  function openLogin() {
    if (loginAll()) { closeSheet(); render(); return; } // 全員ログイン版のログインは、最初の画面（名前を選んで暗証番号）だけ
    const staff = (S.data && S.data.staff) || [];
    if (!staff.length) {
      openSheet('ログイン', '<p class="lead-line small">ログインできる人がまだいません。スプレッドシートのメニュー「筋トレ管理」→「管理者を登録」を実行してください。</p>');
      return;
    }
    openSheet('ログイン',
      '<form data-form="login" class="form"><label>名前<select name="memberId" required><option value="">選んでください</option>' +
      staff.map((s) => '<option value="' + s.id + '">' + esc(s.name) + '（' + permLabel(memberById(s.id) || s) + '）</option>').join('') + '</select></label>' +
      '<label>暗証番号<input type="password" name="pin" autocomplete="current-password" required></label>' +
      '<p class="form-err" hidden></p><p class="hint">一般部員はログイン不要です。<button type="button" class="linkbtn inline" data-act="pinreq-open">暗証番号を忘れたとき</button></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">ログイン</button></div></form>');
  }
  function openPinChange(forced, oldPin) {
    openSheet(forced ? '新しい暗証番号を決める' : '暗証番号を変更',
      '<form data-form="pin" class="form">' +
      (forced ? '<p class="lead-line small">最初のログインです。自分だけが知っている暗証番号に変えてください。</p>' : '') +
      // 最初の番号でログインした直後は、その番号を覚えているので聞かない。アプリを開き直したあと（覚えていない）は、もらった番号を入れてもらう（2.31.1：前は空のまま送って「違います」になり、先へ進めなかった）
      (forced && oldPin ? '<input type="hidden" name="oldPin" value="' + esc(oldPin) + '">'
        : '<label>今の暗証番号' + (forced ? '<span class="opt">管理者からもらった最初の番号</span>' : '') + '<input type="password" name="oldPin" autocomplete="current-password" required autofocus></label>') +
      '<label>新しい暗証番号<span class="opt">半角6文字以上（123456 のような番号は不可）</span><input type="password" name="newPin" autocomplete="new-password" minlength="6" required' + (forced && oldPin ? ' autofocus' : '') + '></label>' +
      '<label>もう一度<input type="password" name="newPin2" autocomplete="new-password" minlength="6" required></label>' +
      '<p class="form-err" hidden></p>' +
      '<div class="actions">' + (forced ? '<button type="button" class="btn" data-act="logout">ログアウト</button>' : '<button type="button" class="btn" data-act="sheet-close">やめる</button>') +
      '<button class="btn primary" type="submit">暗証番号を変更</button></div></form>', { locked: forced });
  }

  // ---------- 部員の編集（管理者） ----------
  function openMemberForm(id) {
    const m = id ? memberById(id) : null;
    const v = m || { name: '', grade: '', clubRole: '部員', player: true, group: '', position: '', subs: [], mode: 'self', perm: 'member', start: '' };
    const radio = (name, val, label, cur) => '<label><input type="radio" name="' + name + '" value="' + val + '"' + (cur === val ? ' checked' : '') + '><span>' + label + '</span></label>';
    const gradeOpts = GRADES.concat(v.grade && GRADES.indexOf(v.grade) < 0 ? [v.grade] : []);
    const roleOpts = CLUB_ROLES.concat(v.clubRole && CLUB_ROLES.indexOf(v.clubRole) < 0 ? [v.clubRole] : []);
    openSheet(m ? '部員を編集' : '部員を追加',
      '<form data-form="member" class="form">' + (m ? '<input type="hidden" name="id" value="' + m.id + '">' : '') +
      (m ? '<div class="ro"><span>名前</span><b>' + esc(m.name) + '</b><small>名前の変更は会計アプリで行います（取引・集金の名前もそろえるため）</small></div>'
        : '<label>名前<input type="text" name="name" maxlength="30" required autofocus placeholder="例：山田 太郎"></label>') +
      '<div class="two"><label>学年<select name="grade"><option value="">－</option>' + gradeOpts.map((g) => '<option' + (v.grade === g ? ' selected' : '') + '>' + esc(g) + '</option>').join('') + '</select></label>' +
      '<label>役割' + (v.finance ? '<input type="text" value="財務" disabled><input type="hidden" name="clubRole" value="財務">' :
        '<select name="clubRole">' + roleOpts.map((g) => '<option' + (v.clubRole === g ? ' selected' : '') + '>' + esc(g) + '</option>').join('') + '</select>') + '</label></div>' +
      (v.finance ? '<p class="hint">「財務」の付け外しは会計アプリで行います。</p>' : '<p class="hint">役割がマネージャー・トレーナーの人は選手ではないので、筋トレの記録の対象外です。</p>') +
      '<fieldset><legend>メインのポジション</legend>' + posPicker('position', v.position ? [v.position] : [], { single: true }) + '</fieldset>' +
      '<fieldset><legend>サブのポジション<span class="opt">複数可</span></legend>' + posPicker('subs', v.subs || []) + '</fieldset>' +
      '<fieldset><legend>取り組み方</legend><div class="radios">' + radio('mode', 'leader', 'メニュー参加', v.mode) + radio('mode', 'self', '自主トレ', v.mode) + '</div>' +
      '<p class="hint">ポジションと取り組み方の変更は今日から反映され、昨日までの記録や集計は変わりません。</p></fieldset>' +
      (m && loginAll() && (!m.player || m.extra) ? '<fieldset class="extra-set"><legend>動画の特例</legend><label class="check"><input type="checkbox" name="clipOk"' + (m.extra ? ' checked' : '') + '><span>選手ではないが、動画を出せるようにする</span></label>' +
        '<p class="hint">付けると、動画を出せて「実施した」が回数・ランキング・称号に入ります。週の目標（マスト）・落ちてきている人・免除には入りません。</p></fieldset>' : '') +
      '<div class="perm-now"><span>筋トレアプリの権限</span><b>' + (m ? (v.perm === 'admin' ? '管理者' : permLabel(v)) : '名簿の役割どおり') + '</b></div>' +
      '<label class="check"><input type="checkbox" name="admin"' + (v.perm === 'admin' ? ' checked' : '') + (m && m.id === me().id ? ' disabled' : '') + '><span>管理者にする</span></label>' +
      '<p class="hint">主将・副主将・マネージャーの権限は、上の「役割」（会計アプリの名簿と同じ）で決まります。ここで付けられるのは管理者だけです。' + (loginAll() ? '一般部員は自分で登録してログインし、動画を送ります。' : '') + (loginAll() ? 'マネージャーは動画の確認・免除・体重' : 'マネージャーは実施記録') + '、主将・副主将はメニュー作り' + (loginAll() ? 'と免除の申し込みの確認' : '') + '、管理者はすべてを操作できます。</p>' +
      '<details class="adv"><summary>くわしい設定</summary><label>記録の開始日<span class="opt">任意</span><input type="date" name="start" value="' + esc(v.start || (m ? '' : S.data.today)) + '"></label><p class="hint">' + (m ? '' : '新しく入る人は、はじめは今日です（入部前の週は週の目標に数えません）。') + '入れると、この日より前は記録の対象になりません（途中入部など）。</p></details>' +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">' + (m ? '変更を保存' : '部員を追加') + '</button></div>' +
      (m ? '<div class="danger-zone">' +
        (loginAll() && m.active && m.perm !== 'admin' && (m.player || m.perm !== 'member') ? '<div class="reg-st"><span>アプリの登録：<b>' + ((S.data.regs || {})[m.id] ? '登録済み' : 'まだ') + '</b></span>' +
          ((S.data.regs || {})[m.id] ? '<button type="button" class="btn" data-act="unreg" data-id="' + m.id + '" data-back="member">登録を消す</button>' : '') + '</div>' +
          '<p class="hint">本人ではない人が登録していたときや、本人が暗証番号を忘れたときに消すと、本人がもう一度登録できます。</p>' : '') +
        (m.active && m.perm !== 'member' && (!loginAll() || m.perm === 'admin') ? '<button type="button" class="btn" data-act="pin-reset" data-id="' + m.id + '">暗証番号を発行' + (m.pinSet ? 'し直す' : '') + '</button>' +
          '<p class="hint">' + (m.pinSet ? (m.locked ? 'いまロック中です。出し直すと解除されます。' : (m.mustChange ? '発行済み（本人がまだ変更していません）' : '設定済み')) : 'まだ発行していないので、この人はログインできません。') + '</p>' : '') +
        (m.active ? (m.finance ? '<p class="hint">財務の人の在籍は会計アプリで外します。</p>' : '<button type="button" class="btn danger" data-act="member-del" data-id="' + m.id + '">在籍を外す（卒業・退部）</button><p class="hint">会計アプリの名簿でも在籍なしになります。これまでの記録は残り、あとで戻せます。</p>')
          : '<button type="button" class="btn" data-act="member-restore" data-id="' + m.id + '">在籍に戻す</button>') + '</div>' : '') +
      '</form>', { wide: true });
  }
  function openBulk() {
    const list = sortMembers(S.data.members.filter((m) => m.active && m.player));
    const opts = (cur) => '<option value="">－</option>' + positions().map((p) => '<option' + (cur === p.code ? ' selected' : '') + '>' + esc(p.code) + '</option>').join('');
    openSheet('まとめて編集',
      '<form data-form="bulk" class="form"><p class="lead-line small">メインのポジション・サブ（「FL/No.8」のように / で区切る）・取り組み方を一度に設定できます。変えた人だけ保存します。</p>' +
      '<div class="bulk"><div class="bulk-h"><span>名前</span><span>メイン</span><span>サブ</span><span>メニュー参加</span></div>' +
      list.map((m) => '<div class="bulk-r" data-id="' + m.id + '"><span class="bulk-n"><b>' + esc(m.name) + '</b><small>' + esc(m.grade || '') + '</small></span>' +
        '<select name="p_' + m.id + '" aria-label="' + esc(m.name) + 'のメインのポジション">' + opts(m.position) + '</select>' +
        '<input type="text" name="s_' + m.id + '" value="' + esc((m.subs || []).join('/')) + '" placeholder="なし" aria-label="' + esc(m.name) + 'のサブ" autocomplete="off">' +
        '<label class="sw"><input type="checkbox" name="m_' + m.id + '"' + (m.mode === 'leader' ? ' checked' : '') + '><span aria-hidden="true"></span><span class="sr">' + esc(m.name) + 'はメニュー参加</span></label></div>').join('') +
      '</div><p class="form-err" hidden></p>' +
      '<div class="actions sticky"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">変更を保存</button></div></form>', { wide: true });
  }
  // 進級：1年→2年→3年→4年、M1→M2。4年・M2は卒業／進学／そのままを選ぶ（サーバーの opPromote_ と同じ決まり）
  const GRADE_NEXT = { '1年': '2年', '2年': '3年', '3年': '4年', 'M1': 'M2' };
  /** 途中で止まった進級の続き（A-014）。残りの人だけを進める */
  function openPromoteResume(p) {
    const at = String(p.at || '');
    const rows = p.left.map((x) => '<li class="pm-top"><span><b>' + esc(x.name) + '</b></span><span class="pm-to">' + esc(x.from || '') + ' → ' + esc(x.to || '') + '</span></li>').join('');
    openSheet('進級の続き',
      '<form data-form="promoteResume" class="form">' +
      '<p class="lead-line small">' + (at ? mdw(at.slice(0, 10)) + ' ' + at.slice(11, 16) + ' に' : '') + (p.byName ? esc(p.byName) + ' さんが始めた' : '') + '進級が、途中で止まっています。<b>' + p.done + '人まで済み</b>・残り <b>' + (p.total - p.done) + '人</b>です。</p>' +
      (p.err ? '<p class="hint">止まった原因：' + esc(p.err) + '</p>' : '') +
      '<p class="hint">「続きを進める」は、下の残りの人だけを進めます（済んだ人がもう一度上がることはありません）。止まっているあいだに会計アプリで学年や在籍が変わった人は、飛ばします。</p>' +
      '<h3 class="pm-h">残りの人（' + p.left.length + '人）</h3><ul class="pm-list">' + rows + '</ul>' +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="promo-discard">続きをやめる</button><button class="btn primary" type="submit">続きを進める</button></div></form>');
  }
  function openPromote() {
    if (S.data.promoPending) return openPromoteResume(S.data.promoPending);
    const me0 = me();
    const list = S.data.members.filter((m) => m.active).sort((a, b) => (a.id < b.id ? -1 : 1));
    const sig = list.map((m) => m.id + ':' + (m.grade || '')).join(',');
    const ORDER = ['1年', '2年', '3年', '4年', 'M1', 'M2'];
    const byGrade = {};
    list.forEach((m) => { (byGrade[m.grade || ''] = byGrade[m.grade || ''] || []).push(m); });
    const row = (m) => {
      const g = m.grade;
      let opts, def = 'up', note = '';
      if (GRADE_NEXT[g]) opts = [['up', GRADE_NEXT[g] + 'へ'], ['stay', g + 'のまま']];
      else {
        const lock = m.id === me0.id ? '自分自身は卒業にできません' : m.finance ? '財務の人の卒業は会計アプリで' : '';
        opts = (g === '4年' ? [['grad', '卒業'], ['M1', 'M1へ（進学）'], ['stay', '4年のまま']] : [['grad', '卒業'], ['stay', 'M2のまま']]).filter((o) => !(lock && o[0] === 'grad'));
        def = lock ? 'stay' : 'grad'; note = lock;
      }
      return '<li class="pm-top"><span><b>' + esc(m.name) + '</b>' + (note ? '<small>' + note + '</small>' : '') + '</span>' +
        '<select name="c_' + m.id + '" aria-label="' + esc(m.name) + 'の進級">' + opts.map((o) => '<option value="' + o[0] + '"' + (o[0] === def ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></li>';
    };
    let body = '';
    ORDER.forEach((g) => {
      const arr = (byGrade[g] || []).sort((a, b) => a.sort - b.sort);
      if (!arr.length) return;
      body += '<h3 class="pm-h">' + g + '（' + arr.length + '人）<small>' + (GRADE_NEXT[g] ? 'ふつうは ' + GRADE_NEXT[g] + ' へ' : 'ふつうは卒業') + '</small></h3><ul class="pm-list">' + arr.map(row).join('') + '</ul>';
    });
    const other = list.filter((m) => ORDER.indexOf(m.grade || '') < 0);
    openSheet('進級（学年をまとめて上げる）',
      '<form data-form="promote" class="form"><input type="hidden" name="sig" value="' + esc(sig) + '">' +
      '<p class="lead-line small">在籍している全員の学年を1つ上げます。<b>新年度に1回だけ</b>押してください。名簿は会計アプリと共通なので、会計アプリの学年も変わります。</p>' +
      '<p class="hint">留年などで学年が変わらない人は「○年のまま」を選んでください。4年・M2で「卒業」にすると在籍が外れます（記録は残り、あとで戻せます。集金も今までどおり集められます）。</p>' +
      body +
      (other.length ? '<p class="hint">学年が「1年〜4年・M1・M2」以外の ' + other.length + '人（' + other.map((m) => esc(m.name)).join('、') + '）は、そのままです。</p>' : '') +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">進級する</button></div></form>');
  }
  function promoteDone(r) {
    return (r.resumed ? '進級の続きが終わりました：' : '進級しました：') + '学年を上げた ' + r.up + '人・卒業 ' + r.grad + '人・そのまま ' + r.stay + '人' +
      (r.notGrad.length ? '（卒業にできなかった人：' + r.notGrad.join('、') + '）' : '') +
      (r.skipped && r.skipped.length ? '（会計アプリで変わっていたため飛ばした人：' + r.skipped.join('、') + '）' : '');
  }
  /** 進級が途中で止まった・前の進級が残っている：続きの画面を出して、そこに理由を書く */
  async function promoteFailed(e) {
    if (e.code !== 'promo_partial' && e.code !== 'promo_pending') { sheetError(e.message); return; }
    closeSheet();
    try { await loadState(); } catch (x) { /* 読み直せなくても、理由は出す */ }
    render();
    if (S.data.promoPending) { openPromote(); sheetError(e.message); } else toast(e.message, 'err');
  }
  function openImport() {
    openSheet('一覧を貼り付け',
      '<form data-form="import" class="form"><p class="lead-line small">1行に1人、「名前, ポジション, 取り組み方」の順に書いてください。名簿にいる人は更新、いない人は追加します。スプレッドシートからの貼り付け（タブ区切り）も使えます。</p>' +
      '<label>一覧<textarea name="rows" rows="10" placeholder="山田 太郎, PR, 参加&#10;鈴木 次郎, FL/No.8, 自主&#10;佐藤 三郎, CTB" required autofocus></textarea></label>' +
      '<p class="hint">ポジションは PR・HO・LO・FL・No.8・SH・SO・CTB・WTB・FB（背番号でも可）。「FL/No.8」のように書くと、最初がメイン・後ろがサブ。取り組み方は「参加」か「自主」。書いていない項目は変えません。新しい人は会計アプリの名簿にも入ります。</p>' +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">反映する</button></div></form>');
  }
  function normPos(s) {
    const t = String(s || '').trim().toUpperCase().replace(/[．。]/g, '.').replace(/\s/g, '');
    if (!t) return '';
    if (/^(NO\.?8|N8|8番?)$/.test(t)) return 'No.8';
    const num = parseInt(t, 10);
    if (num >= 1 && num <= 15 && String(num) === t.replace('番', '')) { const p = positions().find((x) => x.numbers.indexOf(num) >= 0); return p ? p.code : null; }
    const p = positions().find((x) => x.code.toUpperCase() === t || x.name === s.trim());
    return p ? p.code : null;
  }
  function parsePosList(s) {
    const parts = String(s || '').split(/[\/／・、]+/).map((x) => x.trim()).filter(Boolean);
    const codes = parts.map(normPos);
    return codes.indexOf(null) >= 0 ? null : codes;
  }
  function parseImport(text) {
    const rows = [], errs = [];
    text.split(/\n/).forEach((line, i) => {
      const t = line.trim();
      if (!t) return;
      const c = t.split(/[,\t，]/).map((x) => x.trim());
      if (!c[0]) { errs.push((i + 1) + '行目'); return; }
      const r = { name: c[0] };
      if (c[1]) {
        const g = c[1].toUpperCase();
        if (g === 'FW' || g === 'BK') r.group = g;
        else { const codes = parsePosList(c[1]); if (!codes) { errs.push((i + 1) + '行目（ポジション）'); return; } r.position = codes[0]; r.subs = codes.slice(1); }
      }
      if (c[2]) r.mode = /参加|リーダー|メニュー|leader/i.test(c[2]) ? 'leader' : 'self';
      rows.push(r);
    });
    return { rows: rows, errs: errs };
  }
  /** 自動バックアップ（管理者だけ）：最後に取った日と、ファイルを開くリンク */
  function backupItem() {
    const b = S.data.backup;
    if (!b) return '';
    const text = '毎週1回、別のスプレッドシートに写しを取ります。2か月より古い分（ファイルがいっぱいのときはもっと前から）は自動で消えます。' + (b.last ? '最後：' + mdw(b.last) : 'まだ取っていません（1時間以内に取ります）') +
      (b.err ? '　⚠️ ' + mdw(String(b.err.at).slice(0, 10)) + ' に取れませんでした（' + String(b.err.msg || '') + '）' : '');
    return b.url ? '<li><a href="' + esc(b.url) + '" target="_blank" rel="noopener noreferrer">自動バックアップ<small>' + text + '</small></a></li>'
      : '<li><span class="links-static">自動バックアップ<small>' + text + '</small></span></li>';
  }
  /** 週の目標回数の移り変わり（古い順） */
  function goalHist() { return (S.data && S.data.goalHist && S.data.goalHist.length) ? S.data.goalHist : [{ from: '2000-01-01', goal: goal() }]; }
  /** その週（月曜）の目標回数。過ぎた週の見出しはその週の回数で出す */
  function goalFor(ws) { return L.goalAt(goalHist(), L.weekStart(ws), goal()); }
  /** 予定している目標回数の変更（来週以降の分）：A-024 */
  function goalPlans() { const ws = L.weekStart(S.data.today); return goalHist().filter((x) => x.from > ws); }
  function openGoal() {
    const g = goal(), ws = L.weekStart(S.data.today), next = L.addDays(ws, 7);
    const hist = goalHist().slice().reverse(), plans = goalPlans();
    const histHtml = hist.length > 1 || hist[0].from > '2000-01-01'
      ? '<ul class="goal-hist">' + hist.map((x, i) => '<li><b>週' + x.goal + '回</b><span>' + (x.from <= '2000-01-01' ? 'はじめから' : mdw(x.from) + 'の週から') + (i === 0 && x.from > ws ? '（予定）' : '') + '</span></li>').join('') + '</ul>' : '';
    openSheet('週の目標回数',
      '<form data-form="goal" class="form"><p class="lead-line small">月曜〜日曜の1週間に、何回以上の筋トレをマストにするか。変える前の週は、そのときの回数のまま数えます（達成・連続・称号は変わりません）。</p>' +
      (plans.length ? '<p class="note goal-plan"><b>予定：' + plans.map((x) => mdw(x.from) + 'の週から週' + x.goal + '回').join('・') + '</b><br>「今週から」で保存しても、この予定はそのままです。予定をやめるときは、「来週から」で今と同じ週' + g + '回を保存してください。</p>' : '') +
      '<label>週の回数<select name="goal">' + [1, 2, 3, 4, 5, 6, 7].map((n) => '<option value="' + n + '"' + (n === g ? ' selected' : '') + '>' + n + '回以上</option>').join('') + '</select></label>' +
      '<fieldset><legend>いつから</legend><div class="radios">' +
      '<label><input type="radio" name="from" value="this" checked><span>今週から（' + mdw(ws) + '〜）</span></label>' +
      '<label><input type="radio" name="from" value="next"><span>来週から（' + mdw(next) + '〜）</span></label></div></fieldset>' +
      (histHtml ? '<p class="lead-line small">これまでの回数</p>' + histHtml : '') +
      '<p class="form-err" role="alert" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>');
  }
  /** 集計を始める日（管理者）。それより前の記録は数えない（消さない）。週の目標は、その日のあとの最初の月曜の週から */
  function openCountFrom() {
    const cur = S.data.countFrom || '';
    openSheet('集計を始める日',
      '<form data-form="countfrom" class="form"><p class="lead-line small">この日より前の記録は、ランキング・回数・通算・称号・週の目標などに<b>数えません</b>（記録は消えません。カレンダーと履歴には薄く出ます）。</p>' +
      '<label>集計を始める日<span class="opt">空にすると、はじめの記録から</span><input type="date" name="from" value="' + esc(cur) + '"></label>' +
      '<p class="hint">週の目標（週' + goal() + '回）は、この日のあとの最初の月曜の週から数えます（例：12/1(火) なら 12/7 の週から）。</p>' +
      '<p class="form-err" role="alert" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>');
  }
  function openViewLock() {
    openSheet('閲覧の合言葉',
      '<form data-form="viewlock" class="form"><p class="lead-line small">' + (S.data.viewLock
        ? 'いまは合言葉を知っている人だけが見られます。新しい合言葉を入れると変更、空のまま保存すると解除になります。'
        : 'いまはURLを知っていればだれでも見られます。合言葉を設定すると、最初に1回だけ入力を求めます。') + '</p>' +
      '<label>合言葉<span class="opt">4文字以上</span><input type="text" name="pass" autocomplete="off" autofocus></label>' +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>');
  }

  // ===== src/app/22-ai.js：AIに聞く（2.32.0。Google の Gemini の無料枠） =====
  // どの画面からでも上のバーの「AI」で開く。2.32.0-t4：何でも聞ける（何について聞くかは選ばない）
  // 送るもの（毎回ぜんぶ：ユーザーの決定 12/21）：質問・自分の記録・部のメニュー・使い方ガイドの要点・種目の説明（種目の画面から／質問に種目名があるとき）・
  // 幹部は部全体の記録。名前は送らない（サーバーの aiMasker_ で「部員A」などにかえる）
  // 画面（2.32.0-t3）：チャットの形。上に会話の題（最初の質問）と「履歴」「新しい会話」、まん中に会話（ここだけ動く）、下に入力欄（固定）
  // 2.32.0-t8（ユーザーの希望 12/21「ChatGPT・Claude・Gemini を参考に徹底的にブラッシュアップ」。選んだもの）：
  // 止める（待っている間は送るボタンが■）・作り直す（もう一度／短く／くわしく／やさしく）・質問を直す（その質問から先を置きかえる）・表・
  // 続きの候補（AIが答えと同じ1回で出す）・いちばん下へ・少しずつ表示（届いた答えを上から順に見せる演出）・履歴の検索・会話の題（AIが付ける／変えられる）・
  // 会話を消す（行は残して「消した日時」。回数はそのまま）・答えの中の種目名から種目の画面へ（「AIの会話にもどる」で戻れる）
  // 2.32.0-t9（ユーザーの希望 12/21「少しずつ表示ができてないので直して」「文字・画像・動画・音声・PDFすべてに対応したい」「普段は考える深さ中・熟考ボタンで高」）：
  // 少しずつ表示を、文字が流れて出る形に（届いた答えを先頭から1秒に60字ずつ。■で最後まですぐ出す）・熟考ボタン（押している間は考える深さを高に。3.8 Flash・3.6 Flash だけ）・
  // ＋でファイルを付ける（写真・動画・音声・PDF・テキスト。1回3つまで。サーバーが Google の Files API に置く：48時間で消える）・話して入力（ブラウザの音声入力）
  // 2.32.0-t17（ユーザーの依頼 12/22「全て直して欲しい」）：ログアウトで会話を忘れる・閉じても入れかけの文と付けたファイルが残る（見える）・■で止めてもほかの操作を待たせない・
  // 順番待ち（同時に10人まで）・届かなかったら早めに知らせる・免除の下書きで固まらない・ふだんは Helium → Flash-Lite・「混雑」は Google 側のことと分かる言葉に
  // 「たとえば」：立場で変える（選手・幹部・種目の画面から）。押すとそのまま聞く
  const AI_EG = {
    player: ['胸のメニューを作って', '最近の調子はどう？', 'ベンチプレスを伸ばすコツは？', '通知を受け取るには？'],
    staff: ['今週、声をかけたほうがいい人は？', 'FW 向けに来週のメニューの案を出して', '最近がんばっている人は？', '胸のメニューを作って'],
    other: ['胸のメニューを作って', 'ベンチプレスを伸ばすコツは？', '筋肉痛のときは休むべき？', '通知を受け取るには？'],
    ex: ['よくあるまちがいは？', '代わりになる種目は？', '何回・何セットがいい？']
  };
  // 2.32.0-t15：けがで休む申し込みも AI でできるので、「けがは書かない」をやめて「病名・くわしい症状は書かない」に（ユーザー 12/21）
  const AI_FINE = 'Google の Gemini（無料枠）が答えます。答えはまちがうことがあります。送った内容は Google のサービスの改善に使われ、人が読むこともあります。名前や、病名・くわしい症状など人に知られたくないことは書かないでください（けがで休むときは「けが」と書けば十分です）。けがや痛みの手当ては、トレーナーや病院に相談してください。';
  // 見たもの（サーバーが「me+menu+team+ex+guide」の形で残す。guide はいつも送るので出さない）。2.32.0-t3 までの会話は general・me・ex・menu・team のどれか
  const AI_SAW = { me: '自分の記録', menu: '部のメニュー', team: '部全体の記録（名前なし）' };
  const AI_MODEL_LABEL = { 'gemini-helium': 'Gemini Helium', 'gemini-4-hydrogen': 'Gemini 4 Hydrogen', // 2.32.0-t12：まず Helium
    'gemini-3.8-flash': 'Gemini 3.8 Flash', 'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite', 'gemini-3.1-flash-lite': 'Gemini 3.1 Flash-Lite', 'gemini-flash-latest': 'Gemini Flash（最新）', 'gemini-3.6-flash': 'Gemini 3.6 Flash' };
  /** 使ったモデルの名前。Google が版の番号つき（gemini-helium-001 など）で返したときも、知っている名前で出す。知らないものは単語の頭を大文字に */
  const aiModelName = (id) => {
    const k = String(id || '').replace(/^models\//, ''), base = k.replace(/-\d{3}$/, '');
    if (AI_MODEL_LABEL[k]) return AI_MODEL_LABEL[k];
    if (AI_MODEL_LABEL[base]) return AI_MODEL_LABEL[base];
    return k.replace(/^gemini-/, 'Gemini ').replace(/-flash-lite/i, ' Flash-Lite').replace(/-flash/i, ' Flash').replace(/-pro/i, ' Pro').replace(/-preview.*$/i, '（プレビュー）')
      .replace(/-(?=[a-z0-9])/g, ' ').replace(/\b([a-z])/g, (m) => m.toUpperCase());
  };
  const aiOn = () => !!(loginAll() && S.data && S.data.ai && S.data.ai.on && me() && me().perm !== 'guest');
  // view：chat（会話）・hist（履歴）。threads：履歴の会話（null は読み込み中）。ref・ctx：種目の画面から開いたときの種目名と説明。guide：使い方ガイドの要点（開くたびに作る）
  // edit：直している質問の番号（-1 はなし）・redoOpen：「作り直す」の選び方を出しているか・hq：履歴をさがす言葉・thMenu／thRen／thDel：履歴で操作を出している会話・
  // keepTop：種目の画面へ行く前の会話の位置（もどったら同じところを見せる）
  // deep：熟考（押している間）・att：入力欄に付けたファイル（送ると質問に移る）
  // recAsk：記録の下書きで「足す・置きかえる」を聞いている答えの番号・draft：入力欄の入れかけの文（閉じても残す）・editText：直している途中の質問・who：だれの会話か（2.32.0-t17）
  const AI0 = () => ({ th: '', items: [], ref: '', ctx: '', used: null, lim: null, sending: false, view: 'chat', threads: null, histErr: '', guide: null,
    edit: -1, editText: null, redoOpen: false, hq: '', thMenu: '', thRen: '', thDel: '', keepTop: null, deep: false, att: [], recAsk: -1, draft: '', who: '' });
  const AI = AI0();
  const aiDropUrls = (fs) => (fs || []).forEach((f) => { if (f.url) { try { URL.revokeObjectURL(f.url); } catch (e) { /* noop */ } } });
  /** AIのことを全部忘れる：会話・付けたファイル・入れかけの文・履歴（ログアウト・ログインが切れた・ちがう人がログインした。2.32.0-t17：前は残っていて、同じ端末の次の人に見えていた） */
  function aiReset() {
    AI.items.forEach((x) => { if (x.quit) x.quit(); clearTimeout(x.timer); if (x.unfollow) x.unfollow(); x.shown = null; aiDropUrls(x.files); });
    AI.att.forEach((a) => { a.gone = true; }); aiDropUrls(AI.att);
    if (aiRec) { try { aiRec.abort(); } catch (e) { /* noop */ } }
    Object.assign(AI, AI0()); S.aiChats = null;
  }
  // 付けられるファイル（2.32.0-t9）。大きさの上限（MB）・長さの上限（秒）はサーバー（AI_FILE_KINDS）と同じ
  const AI_KIND = { image: '写真', video: '動画', audio: '音声', pdf: 'PDF', text: 'テキスト' };
  const AI_KIND_ICON = { image: 'image', video: 'film', audio: 'wave', pdf: 'doc', text: 'doc' };
  const AI_KIND_MB = { image: 20, video: 50, audio: 30, pdf: 30, text: 2 };
  const AI_ATT_MAX = 3, AI_VIDEO_SEC = 180, AI_AUDIO_SEC = 600, AI_IMG_PX = 1600, AI_ONE_SHOT = 4 * 1048576;
  const AI_ACCEPT = 'image/*,video/*,audio/*,application/pdf,text/plain,text/csv,text/markdown,.txt,.md,.csv,.json,.heic,.heif,.mov,.m4a';
  const aiFilesOk = () => !!(S.data && S.data.ai && S.data.ai.files);
  // 話して入力（ブラウザの音声入力。使えない端末ではボタンを出さない）
  const AI_SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  // 作り直すときの答え方（サーバーの AI_STYLE と同じ）
  const AI_REDO = [['', 'もう一度'], ['short', '短く'], ['long', 'くわしく'], ['easy', 'やさしく']];
  const AI_STYLE_LABEL = { short: '短く', long: 'くわしく', easy: 'やさしく' };
  /** この人について送る記録の説明（画面の案内に使う。サーバーの opAiAsk_ と同じ決め方） */
  function aiSends() {
    const out = [];
    if (mePlayer()) out.push('自分の記録（回数・マックス・体重・免除の期間など）'); // 免除の理由は送らない（2.32.0-t17：ユーザーの決定 12/22）
    out.push('部のメニュー');
    if (can('anyStaff')) out.push('部全体の記録');
    return out;
  }
  /**
   * opt：{ ref（種目名）, ctx（種目の説明）, th（続ける会話）, items }
   * 何も指定せずに開いたときは、さっきの会話の続きを出す（閉じてしまっても消えない）。「新しい会話」で消す
   */
  function openAi(opt) {
    opt = opt || {};
    const who = (me() || {}).id || '';
    if (AI.who !== who) { if (AI.who) aiReset(); AI.who = who; } // 前の人の会話が残っていたら忘れる（ログアウトのときにも忘れている。念のため）
    if (opt.ref || opt.th || !AI.items.length) {
      AI.ref = opt.ref || ''; AI.ctx = opt.ctx || '';
      AI.th = opt.th || ''; AI.items = opt.items || []; AI.keepTop = null;
    }
    AI.view = 'chat'; AI.guide = null; AI.edit = -1; AI.editText = null; AI.redoOpen = false; AI.recAsk = -1;
    openSheet('AIに聞く', '<div class="ai-wrap">' + aiTop() + '<div class="ai-scroll">' + aiMain() + '</div>' + aiCompose() + '</div>', { wide: true, cls: 'chat' });
    aiAttPaint(); // 付けておいたファイルを出す（2.32.0-t17：前は、閉じて開くと見えないのに、次の質問で送られていた）
    const ta0 = $('#sheet-root .ai-compose textarea');
    if (ta0 && AI.draft) aiGrow(ta0);
    aiViewportWatch();
    if (AI.keepTop != null) { const sc = $('#sheet-root .ai-scroll'); if (sc) sc.scrollTop = AI.keepTop; AI.keepTop = null; } // 種目の画面からもどった：同じところ
    else if (AI.items.length) aiScroll('end'); // 会話の前は上から見せる
    aiDownSync();
    // 質問に種目名があれば、その種目の説明も送る（辞典と説明を、まだなら読んでおく。読めなくても聞ける）
    dictNeed();
    if (!EXGUIDE && !exGuideLoading && !GUIDE_ERR) loadGuide();
  }
  /** 上の帯：会話の題（最初の質問。会話の前は「新しい会話」）と、「履歴」「新しい会話」 */
  function aiTop() {
    if (AI.view === 'hist') {
      return '<div class="ai-top"><button type="button" class="ai-tool" data-act="ai-back" aria-label="もどる">' + icon('back') + '<span class="ai-tl">もどる</span></button>' +
        '<span class="ai-ctx"><b>これまでの会話</b></span></div>';
    }
    const conv = AI.items.length > 0;
    return '<div class="ai-top"><span class="ai-ctx">' + (conv ? '<b>' + esc(aiThTitle(AI.items)) + '</b>' : '<span>新しい会話</span>') + '</span>' +
      '<button type="button" class="ai-tool" data-act="ai-hist" aria-label="履歴"' + (AI.sending ? ' disabled' : '') + '>' + icon('clock') + '<span class="ai-tl">履歴</span></button>' +
      (conv ? '<button type="button" class="ai-tool" data-act="ai-new" aria-label="新しい会話"' + (AI.sending ? ' disabled' : '') + '>' + icon('plus') + '<span class="ai-tl">新しい会話</span></button>' : '') + '</div>';
  }
  function aiMain() {
    if (AI.view === 'hist') return aiHistHtml();
    if (!AI.items.length) return aiWelcome();
    // 文字が流れて出ている間は、読み上げを待ってもらう（出し終わってからまとめて）
    return '<ol class="ai-log" role="log" aria-live="polite" aria-label="AIとの会話"' + (AI.items.some((x) => x.shown != null) ? ' aria-busy="true"' : '') + '>' + AI.items.map(aiItemHtml).join('') + '</ol>';
  }
  /** 会話の前：何でも聞ける・何を一緒に送るか・「たとえば」 */
  function aiWelcome() {
    const eg = AI.ref ? AI_EG.ex : can('anyStaff') ? AI_EG.staff : mePlayer() ? AI_EG.player : AI_EG.other;
    return '<div class="ai-hello">' +
      '<div class="ai-hello-h"><span class="ai-mark" aria-hidden="true">' + icon('spark') + '</span><h3>' + (AI.ref ? esc(AI.ref) + 'について聞く' : '何でも聞いてください') + '</h3></div>' +
      '<p class="ai-desc">' + (AI.ref ? 'この種目のやり方・ポイントも一緒に送って答えます。ほかのことも聞けます。' : '筋トレのやり方・メニュー作り・食事や休み方・アプリの使い方など、何でも聞けます。') + '</p>' +
      (AI.ref ? '' : aiVidBtn()) +
      '<p class="ai-desc ai-sends">' + icon('lock') + '<span>' + aiSends().join('・') + 'も一緒に送って答えます。名前は送らず「部員A」などにかえます。</span></p>' +
      '<div class="ai-eg"><p class="ai-label">たとえば</p><ul class="ai-sugg">' + eg.map((t) =>
        '<li><button type="button" data-act="ai-eg" data-v="' + esc(t) + '"><span>' + esc(t) + '</span>' + icon('send') + '</button></li>').join('') + '</ul></div>' +
      '<p class="ai-fine">' + AI_FINE + (aiFilesOk() ? '付けたファイル（写真・動画など）は Google に48時間置かれます。写真・動画・音声の顔や声・名前は「部員A」にかえられません。' : '') +
      'やりとりは「履歴」から見返せます。アプリで見られるのは自分だけですが、部のスプレッドシートを開ける人は記録を見られます。</p></div>';
  }
  /** 答えの下の「見たもの」：自分の記録・部のメニュー・部全体の記録（名前なし）・○○の説明 */
  function aiSaw(x) {
    const k = String(x.kind || ''), keys = k.indexOf('+') >= 0 || /^(me|menu|team|ex|guide)$/.test(k) ? k.split('+') : [];
    const out = keys.filter((y) => AI_SAW[y]).map((y) => AI_SAW[y]);
    if (keys.indexOf('ex') >= 0 && x.ref) out.push(x.ref + 'の説明');
    return out.length ? '見たもの：' + out.join('・') : '';
  }
  /** 会話の題：AIが付けた題（変えたもの）。なければ最初の質問 */
  function aiThTitle(list) { const x = list.find((y) => y.title); return x ? x.title : (list[0] && list[0].q) || ''; }
  /** 自分の質問。保存された質問は、左の ✎ で直せる（その質問から先を新しい答えに置きかえる）。直している間は、その場で書きかえる */
  function aiQHtml(x, i) {
    const fs = x.files || [];
    if (AI.edit === i) {
      return '<li class="ai-msg me editing"><form data-form="ai-editq" data-i="' + i + '" class="ai-edit">' + (fs.length ? aiQFiles(fs) : '') +
        '<textarea name="q" rows="3" maxlength="500" aria-label="質問を直す">' + esc(AI.editText != null ? AI.editText : x.q) + '</textarea>' +
        '<p class="ai-edit-note">送ると、この質問から先の答えは新しいものに置きかわります（1回と数えます）。' + (fs.length ? '付けたファイルは、そのまま一緒に送ります。' : '') + '</p>' +
        '<div class="ai-edit-b"><button type="button" class="btn small" data-act="ai-edit-x">やめる</button>' +
        '<button type="submit" class="btn small primary">' + icon('send') + '送る</button></div></form></li>';
    }
    const can = !!x.id && !AI.sending && !x.wait && x.shown == null;
    return '<li class="ai-msg me">' + (can ? '<button type="button" class="ai-qedit" data-act="ai-edit" data-i="' + i + '" aria-label="この質問を直す">' + icon('edit') + '</button>' : '') +
      '<div class="ai-qcol">' + (fs.length ? aiQFiles(fs) : '') + (x.q ? '<div class="ai-bub">' + esc(x.q) + '</div>' : '') + '</div></li>';
  }
  /** 質問に付けたファイル（2.32.0-t9）：写真はその場の絵（この画面で付けたものだけ）、ほかは種類の絵と名前・長さか大きさ */
  function aiQFiles(fs) {
    return '<ul class="ai-qfiles" aria-label="付けたファイル">' + fs.map((f) => {
      const pic = f.url && f.k === 'image' ? f.url : f.thumb || '';
      return '<li class="ai-qf' + (pic ? ' pic' : '') + '">' + (pic ? '<img src="' + esc(pic) + '" alt="' + esc(AI_KIND[f.k] || '') + '：' + esc(f.n || '') + '">' + (f.k === 'video' ? '<span class="ai-play" aria-hidden="true">' + icon('play') + '</span>' : '')
        : '<span class="ai-qf-ic" aria-hidden="true">' + icon(AI_KIND_ICON[f.k] || 'doc') + '</span><span class="ai-qf-t"><b>' + esc(f.n || AI_KIND[f.k] || 'ファイル') + '</b><small>' +
          esc((AI_KIND[f.k] || 'ファイル') + (f.dur ? '・' + aiClock(f.dur * 1000) : f.s ? '・' + aiSize(f.s) : '')) + '</small></span>') + '</li>';
    }).join('') + '</ul>';
  }
  /** 1.2MB・340KB */
  const aiSize = (b) => (b >= 1048576 ? (Math.round(b / 104857.6) / 10) + 'MB' : Math.max(1, Math.round(b / 1024)) + 'KB');
  function aiItemHtml(x, i) {
    const q = aiQHtml(x, i), last = i === AI.items.length - 1, idle = !AI.sending;
    const av = '<span class="ai-av" aria-hidden="true">' + icon('spark') + '</span>';
    // この画面で聞いたものだけ、かかった時間と流れを出す（履歴から開いた会話にはない）。すぐ断られたエラー（段階がない）には出さない
    const flow = x.wid && x.took != null && (x.a || (x.steps && x.steps.length)) ? aiFlowHtml(x) : '';
    if (x.a && x.shown != null) { // 少しずつ表示の途中（2.32.0-t9）：文字が流れて出る。操作・モデル・次に聞くならは、出し終わってから
      return q + '<li class="ai-msg ai" data-i="' + i + '">' + av + '<div class="ai-body">' + flow + '<div class="ai-ans streaming" data-s="' + esc(x.wid || '') + '">' + aiStreamHtml(x) + '</div></div></li>';
    }
    if (x.a) {
      const saw = aiSaw(x);
      const redoOk = last && idle && !!x.id;
      const tags = [x.think === 'high' ? '熟考' : '', AI_STYLE_LABEL[x.style] || ''].filter(Boolean); // 熟考（2.32.0-t9）・作り直した答え方
      // 答えのすぐ下に操作（コピー・作り直す）、そのあとに使ったモデル（せまいときは次の行）
      const meta = '<div class="ai-meta"><span class="ai-acts"><button type="button" class="ai-act" data-act="ai-copy" data-i="' + i + '">' + icon('copy') + 'コピー</button>' +
        (redoOk ? '<button type="button" class="ai-act" data-act="ai-redo-open" aria-expanded="' + AI.redoOpen + '">' + icon('reload') + '作り直す</button>' : '') + '</span>' +
        '<span class="ai-model">' + esc(aiModelName(x.model)) + ' で回答' + (tags.length ? '（' + tags.join('・') + '）' : '') + '</span>' +
        (saw ? '<span class="ai-saw">' + esc(saw) + '</span>' : '') +
        (x.note ? '<span class="ai-switch">' + esc(x.note) + '</span>' : '') +
        (x.nosave ? '<span class="ai-switch">' + (x.nosave === 2 ? 'この会話はほかの画面で消されたので、この答えは「履歴」に残していません' : '混み合っていて、この答えは「履歴」に残せませんでした') + '（とっておくときは、コピーしてください）</span>' : '') + '</div>';
      const redo = redoOk && AI.redoOpen ? '<div class="ai-redo" role="group" aria-label="作り直す">' +
        AI_REDO.map((r) => '<button type="button" class="ai-pill" data-act="ai-redo" data-v="' + r[0] + '">' + r[1] + '</button>').join('') + '<span class="ai-redo-n">1回と数えます</span></div>' : '';
      // 2.32.0-t10：AIの提案（聞き返したときの答えの候補・記録の下書き・グラフ）。答えの候補を出すときは「次に聞くなら」は出さない
      const act = x.act || {}, choices = last && idle && act.choices && act.choices.length ? aiChoicesHtml(act.choices) : '';
      const extra = (act.rec ? aiRecHtml(act.rec, i) : '') + (act.chart ? aiChartHtml(act.chart, i) : '') + (act.go ? aiGoHtml(act.go) : ''); // go：画面の案内（2.32.0-t11）
      const next = !choices && last && idle && x.next && x.next.length ? '<div class="ai-next"><p class="ai-label">次に聞くなら</p><ul>' +
        x.next.map((t) => '<li><button type="button" data-act="ai-eg" data-v="' + esc(t) + '">' + esc(t) + '</button></li>').join('') + '</ul></div>' : '';
      return q + '<li class="ai-msg ai" data-i="' + i + '">' + av + '<div class="ai-body">' + flow + '<div class="ai-ans">' + aiText(x.a) + '</div>' +
        extra + choices + meta + redo + next + '</div></li>';
    }
    if (x.err) {
      // 熟考のモデルが使えなかった（2.32.0-t9）：熟考をオフにして送り直せる
      const light = x.code === 'ai_deep' && last && idle ? '<button type="button" class="btn small" data-act="ai-retry-light" data-i="' + i + '">' + icon('send') + '熟考をオフにして送る</button>' : '';
      return q + '<li class="ai-msg ai err" data-i="' + i + '">' + av + '<div class="ai-body">' + flow + '<div class="ai-ans" role="alert"><p>' + esc(x.err) + '</p>' +
        (light || x.retry ? '<div class="ai-err-b">' + light + (x.retry ? '<button type="button" class="btn small" data-act="ai-retry" data-i="' + i + '">' + icon('reload') + 'もう一度送る</button>' : '') + '</div>' : '') + '</div></div></li>';
    }
    if (x.parked) { // 止めた：サーバーは続けているので、できた答えは「履歴」に入る。順番待ちの間に止めたら、まだ始まっていない
      return q + '<li class="ai-msg ai parked" data-i="' + i + '">' + av + '<div class="ai-body"><div class="ai-ans"><p>' + (x.parked === 'queue' ? '止めました（順番を待っているところだったので、まだ聞いていません）。' :
        '止めました。答えができたら「履歴」に入ります（この会話の続きにも入ります。今日の回数には入ります）。') + '</p>' +
        '<button type="button" class="btn small" data-act="ai-hist">' + icon('clock') + '履歴を見る</button></div></div></li>';
    }
    return q + '<li class="ai-msg ai wait" data-i="' + i + '" data-w="' + esc(x.wid || '') + '">' + av + '<div class="ai-body">' + aiFlowHtml(x) + '</div></li>';
  }
  // ---------- どう進んでいるか（2.32.0-t6：ユーザーの希望 12/21「何をやっているかを詳しく・折りたたむ・時間はカウント式」） ----------
  // ふだんは1行（いま何をしているか・送ってからの時間 0:12 が数えて進む・›）。押すと時刻つきの流れが開き、もう一度押すと閉じる。
  // 答えが出たあとも「✓ 0:34 で答えました ›」として答えの上に残る（この画面で聞いたものだけ）。
  // 流れの中身は、サーバーが書く段階（aiProgress を2〜4秒ごとに見る）と、画面で起きたこと（送った・通信が切れた・送り直した・届いた）。
  // 時間では打ち切らない（12/21「制限時間を無制限に」）。裏に回っても、戻ったら続きを見て受け取る
  // 混雑は、自分が使った回数とは関係ないと分かるように「Google 側が」と書く（2.32.0-t17：ユーザーの質問 12/22「最初の質問なのに弾かれるのは何で？」）
  const AI_WHY_TEXT = { day: '今日の上限（部全体で使い切った）', min: '1分あたりの上限', zero: 'このキーでは無料枠なし', lim: '上限', '404': '使えないモデル', busy: 'Google 側が混んでいて使えない', gerr: 'Google 側のエラー', slow: '時間内に返事がない',
    net: 'つながらない', empty: '答えが空', safe: '安全のため答えない', conf: '設定が合わない', bad: '受け付けない頼み方', deny: '使えない状態' }; // conf・bad：2.32.0-t9（考える深さがそのモデルに合わない・添付の形式など）。deny：2.32.0-t12（Google がそのモデルを断った）
  const aiClock = (ms) => { const sec = Math.max(0, Math.floor((ms || 0) / 1000)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
  const aiNum = (n) => Number(n || 0).toLocaleString('ja-JP');
  const aiMD = (d) => { const m = /^\d{4}-(\d\d)-(\d\d)$/.exec(d || ''); return m ? Number(m[1]) + '/' + Number(m[2]) : ''; };
  /** 流れの行 { t：送ってから何ミリ秒, s：ok｜ng｜note, text }。サーバーの段階の t は、画面の時計に合わせた off を足す */
  function aiRows(x) {
    // 同じ時刻のときの順：「質問を送った」→ サーバーの段階 → 画面で起きたこと（答えが届いた など）
    const st = x.steps || [], off = Math.max(0, x.off || 0), rows = (x.ev || []).map((e, i) => Object.assign({ o: i ? 2 : 0 }, e));
    const send = st.find((y) => y.k === 'send'), asks = st.filter((y) => y.k === 'ask' && !y.skip);
    st.forEach((y) => {
      const t = off + (y.t || 0), nm = aiModelName(y.m);
      const add = (sx, text, tt) => rows.push({ t: tt != null ? tt : t, s: sx, text: text, o: 1 });
      if (y.k === 'recv') {
        add('ok', '質問を受け取った' + (y.prev ? '（前のやりとり' + y.prev + 'つも一緒に' + (y.all > y.prev ? '。古い' + (y.all - y.prev) + 'つは長いので送らない' : '') + '）' : ''));
      }
      else if (y.k === 'me') {
        add('ok', '自分の記録を集めた（' + [(y.weeks || 12) + '週分の回数', y.max ? 'マックス' + y.max + '回分' : '', y.bw ? '体重' + y.bw + '回分' : '',
          y.titles ? '称号' + y.titles + '個' : '', y.wk ? 'やったメニュー' + y.wk + '日分' : ''].filter(Boolean).join('・') + '）');
      } else if (y.k === 'menu') add('ok', y.n ? '部のメニューを集めた（' + y.n + '件・' + aiMD(y.from) + '〜' + aiMD(y.to) + '）' : '部のメニューを見た（この時期はなし）');
      else if (y.k === 'team') add('ok', '部全体の記録を集めた（' + y.n + '人分）');
      else if (y.k === 'ex') add('ok', '種目の説明を入れた（' + (y.names || []).join('・') + '）');
      else if (y.k === 'guide') add('ok', '使い方ガイドを入れた（約\u2060' + aiNum(y.n) + '字）'); // \u2060：「約」と数のあいだでは折らない
      else if (y.k === 'mask') add('ok', '名前を「部員A」などにかえた（部員' + y.n + '人分）');
      else if (y.k === 'file' && y.d != null) { // 2.32.0-t9：付けたファイルを Google が読めるようになるまで
        const kinds = (y.kinds || []).map((k) => AI_KIND[k] || 'ファイル').filter((k, j, a) => a.indexOf(k) === j).join('・') || 'ファイル';
        add(y.why ? 'ng' : 'ok', y.why ? '付けた' + kinds + 'を Google が' + (y.why === 'slow' ? '読み込み終わらなかった' : '読めなかった') : '付けた' + kinds + '（' + y.n + 'つ）を Google が読み込んだ', t + (y.d || 0));
      }
      else if (y.k === 'ask' && y.skip) add('note', nm + ' は、さっき' + (y.why === 'busy' ? ' Google 側が混んでいた' : '時間がかかりすぎた') + 'ので、とばした（あと' + (y.left > 90 ? Math.ceil(y.left / 60) + '分' : (y.left || 60) + '秒') + 'ほど）');
      else if (y.k === 'refile') add('note', '前に付けたファイルが Google から消えていたので、外して聞き直した');
      else if (y.k === 'ask') {
        add('ok', nm + ' に送った' + (y === asks[0] && send ? '（約\u2060' + aiNum(send.n) + '字' + (send.files ? '・ファイル' + send.files + 'つ' : '') + (send.deep ? '・熟考' : '') + '）' : ''));
        if (y.why) {
          const nx = asks[asks.indexOf(y) + 1];
          add('ng', nm + '：' + (AI_WHY_TEXT[y.why] || '使えなかった') + (y.code ? '（Googleの返事 ' + y.code + '）' : '') + (nx ? ' → ' + aiModelName(nx.m) + ' へ' : ''), t + (y.d || 0));
        }
      } else if (y.k === 'answer') add('ok', nm + ' から答えを受け取った（' + aiNum(y.n) + '字）');
      else if (y.k === 'save') add(y.ng ? 'ng' : 'ok', y.ng === 2 ? 'この会話はほかの画面で消されたので、履歴には残さなかった' : y.ng ? '混み合っていて、履歴に保存できなかった' : '名前をもとにもどして保存した');
    });
    return rows.map((r, k) => Object.assign({ k: k }, r)).sort((a, b) => a.t - b.t || a.o - b.o || a.k - b.k);
  }
  /** いま何をしているか（たたんだ1行と、流れのいちばん下） */
  function aiNow(x) {
    const st = x.steps || [], has = (k) => st.some((y) => y.k === k);
    if (!st.length) return x.queued ? '順番を待っています（いま聞いている人が多いため）' : x.lost ? 'つながるのを待っています' : '送っています';
    if (has('save')) return '答えを受け取っています';
    if (has('answer')) return '名前をもとにもどして保存しています';
    const a = st.filter((y) => y.k === 'ask' && !y.skip).pop();
    if (a && !a.ok && !a.why) return aiModelName(a.m) + ' が答えを書いています';
    if (a) return '次のモデルに切りかえています';
    const f = st.find((y) => y.k === 'file');
    if (f && f.d == null) return '付けたファイルを Google が読み込んでいます';
    return has('send') ? 'Gemini に送っています' : '記録とメニューをまとめています';
  }
  function aiRowsHtml(x) {
    const out = aiRows(x).map((r) => '<li class="' + r.s + '"><span class="ai-t">' + aiClock(r.t) + '</span>' +
      (r.s === 'ok' ? icon('check') : r.s === 'ng' ? '<span class="ai-ng" aria-hidden="true">×</span>' : '<span class="ai-dot" aria-hidden="true"></span>') + '<span class="ai-tx">' + esc(r.text) + '</span></li>');
    if (x.wait) out.push('<li class="run"><span class="ai-t"></span><span class="spin" aria-hidden="true"></span><span class="ai-tx">' + esc(aiNow(x)) + '…</span></li>');
    return out.join('');
  }
  /** たたんだ1行（押すと開く）と、時刻つきの流れ。時計は読み上げない（毎秒変わるため） */
  function aiFlowHtml(x) {
    const wait = !!x.wait, open = !!x.open, id = 'ai-fl-' + esc(x.wid || '');
    const head = wait ? '<span class="spin" aria-hidden="true"></span><span class="ai-now" aria-live="polite">' + esc(aiNow(x)) + '</span><span class="ai-clock" aria-hidden="true">' + aiClock(Date.now() - x.t0) + '</span>'
      : x.err ? '<span class="ai-ng" aria-hidden="true">×</span><span class="ai-now">' + aiClock(x.took) + ' で止まりました</span>'
        : icon('check') + '<span class="ai-now">' + aiClock(x.took) + ' で答えました</span>';
    return '<div class="ai-flow ' + (wait ? 'run' : x.err ? 'ng' : 'ok') + '">' +
      '<button type="button" class="ai-fh" data-act="ai-flow" data-w="' + esc(x.wid || '') + '" aria-expanded="' + open + '" aria-controls="' + id + '">' + head +
      '<span class="ai-chev" aria-hidden="true">' + icon('next') + '</span></button>' +
      '<ol class="ai-steps" id="' + id + '"' + (open ? '' : ' hidden') + '>' + (open ? aiRowsHtml(x) : '') + '</ol>' +
      (wait ? '<p class="ai-slow"' + (Date.now() - x.t0 < 30000 ? ' hidden' : '') + '>' + (x.deep ? '熟考は、3〜5分かかることがあります。' : '混んでいるときは、数分かかることがあります。') +
        '閉じても止めても、できた答えは「履歴」に入ります。</p>' : '') + '</div>';
  }
  /** 開く・閉じる（その吹き出しだけ。ボタンは作り直さない） */
  function aiFlowToggle(el) {
    const it = AI.items.find((y) => y.wid && y.wid === el.dataset.w), list = el.nextElementSibling;
    if (!it || !list) return;
    it.open = !it.open;
    el.setAttribute('aria-expanded', String(it.open));
    const h = it.open ? aiRowsHtml(it) : '';
    list.innerHTML = h; list.dataset.h = h;
    list.hidden = !it.open;
  }
  /**
   * 待っている吹き出しを書きかえる。clock：毎秒（時計と「2〜3分かかる」だけ）。そうでなければ、いま何をしているかと流れも（変わったときだけ）。
   * ボタンは作り直さない（押したところ・読み上げを保つ）。下まで見ていたら下のまま
   */
  function aiPaintWait(x, clock) {
    const box = $('#sheet-root .ai-msg.wait[data-w="' + x.wid + '"]');
    if (!box) return;
    const sc = $('#sheet-root .ai-scroll'), atEnd = sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 60, ms = Date.now() - x.t0;
    $('.ai-clock', box).textContent = aiClock(ms);
    $('.ai-slow', box).hidden = ms < 30000;
    if (!clock) {
      const now = aiNow(x), n = $('.ai-now', box), list = $('.ai-steps', box);
      if (n.textContent !== now) n.textContent = now;
      if (x.open) { const h = aiRowsHtml(x); if (list.dataset.h !== h) { list.innerHTML = h; list.dataset.h = h; } }
    }
    if (atEnd) sc.scrollTop = sc.scrollHeight;
  }
  /** 終わったあとに段階が届いたとき（エラーのあと）：開いていれば流れを書きかえる。まだ出していなければ会話を作り直す */
  function aiFlowRepaint(x) {
    const b = $('#sheet-root [data-act="ai-flow"][data-w="' + x.wid + '"]');
    if (b) { if (x.open && b.nextElementSibling) b.nextElementSibling.innerHTML = aiRowsHtml(x); } else if (AI.items.indexOf(x) >= 0 && AI.view === 'chat') aiRefresh();
  }
  // 答えの中の種目名（辞典の名前・別名。3文字以上・長いものを先に）。押すとその種目の画面が開く（2.32.0-t8）。辞典がまだなら付けない
  let aiExIx = null, aiExIxN = -1;
  function aiExIndex() {
    if (!DICT || !S.data) return null;
    const list = exEntries();
    if (aiExIxN === list.length) return aiExIx;
    const map = {}, names = [];
    list.forEach((e) => [e.name].concat(e.aliases || []).forEach((n) => { if (n && n.length >= 3 && !map[n]) { map[n] = e; names.push(n); } }));
    names.sort((a, b) => b.length - a.length);
    aiExIx = names.length ? { re: new RegExp(names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g'), map: map } : null;
    aiExIxN = list.length;
    return aiExIx;
  }
  /**
   * AIの答え（かんたんな Markdown）を画面の形に：見出し・箇条書き・番号つき・太字・表（2.32.0-t8）・リンク・種目名（押すと種目の画面）。
   * 中身は必ず esc してから。番号つき（1. 2. …）は番号のまま出す。項目のあいだの空行では並びを切らない。区切り線（---）・*強調*・`コード` の記号は出さない。
   */
  const AI_ROW = /^\s*\|.*\|\s*$/, AI_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  function aiText(t) {
    const out = [], seen = new Set(), ix = aiExIndex();
    let list = null;
    const linkEx = (raw) => {
      if (!ix) return esc(raw);
      let h = '', at = 0, m;
      ix.re.lastIndex = 0;
      while ((m = ix.re.exec(raw))) {
        const e = ix.map[m[0]];
        h += esc(raw.slice(at, m.index));
        if (e && !seen.has(e.key)) { seen.add(e.key); h += '<button type="button" class="ai-exl" data-act="ai-exopen" data-k="' + esc(e.key) + '">' + esc(m[0]) + '</button>'; } else h += esc(m[0]);
        at = m.index + m[0].length;
      }
      return h + esc(raw.slice(at));
    };
    const inl = (s) => linkEx(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1$2').replace(/`([^`]+)`/g, '$1')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)"<]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/(^|[\s\u3000（(])(https?:\/\/[^\s<"）)\u3000]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
    const row = AI_ROW, sep = AI_SEP;
    const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    const lines = String(t || '').split('\n');
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n];
      if (!line.trim()) continue;
      if (row.test(line) && n + 1 < lines.length && sep.test(lines[n + 1])) { // 表（1行目が見出し、2行目が |---|）
        const head = cells(line), body = [];
        for (n += 2; n < lines.length && row.test(lines[n]); n++) body.push(cells(lines[n]));
        n--; list = null;
        out.push('<div class="ai-tbl" role="region" aria-label="表" tabindex="0"><table><thead><tr>' + head.map((c) => '<th>' + inl(c) + '</th>').join('') + '</tr></thead><tbody>' +
          body.map((r) => '<tr>' + head.map((c, j) => '<td data-label="' + esc(c.replace(/\*\*|`/g, '')) + '">' + inl(r[j] || '') + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>');
        continue;
      }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { list = null; continue; }
      const m = /^\s*(?:[-*・•]|(\d+)[.)．])\s+(.*)$/.exec(line);
      if (m) {
        const tag = m[1] ? 'ol' : 'ul';
        if (!list || list.tag !== tag) { list = { tag: tag, start: m[1] ? Number(m[1]) : 1, li: [] }; out.push(list); }
        list.li.push('<li>' + inl(m[2]) + '</li>');
        continue;
      }
      list = null;
      const h = /^\s*#{1,6}\s*(.*)$/.exec(line);
      out.push(h ? '<h4>' + inl(h[1]) + '</h4>' : '<p>' + inl(line) + '</p>');
    }
    return out.map((x) => (typeof x === 'string' ? x : '<' + x.tag + (x.tag === 'ol' && x.start > 1 ? ' start="' + x.start + '"' : '') + '>' + x.li.join('') + '</' + x.tag + '>')).join('');
  }
  // ---------- 少しずつ表示（2.32.0-t9：ユーザーの希望 12/21「少しずつ表示ができてないので直して」「ChatGPTのように書かれている様子が見たい」「1秒で何文字出すとかにして」） ----------
  // 前（t8）は、かたまりごとに0.6秒ほどで出し終わり、同時に画面も動くので、一度に出たように見えていた。
  // いまは ChatGPT のように、届いた答えを先頭から1秒に AI_CPS 字ずつ、文字が流れて出す（長い答えでも速めない。40ミリ秒ごとに書きかえる）。答えはもう全部届いているので、見せ方だけ。
  // 画面は、書いているところについていく（いちばん下を見せる）。自分で上へ動かしたら、ついていくのをやめる（いちばん下にもどせば、またついていく）。
  // ■（送るボタン）・次の質問を送る・会話を閉じると、すぐ最後まで出す。動きを減らす設定では、はじめから全部出す
  const AI_CPS = 60;
  /** 先頭から n 字（表は1行ずつ・太字の途中は閉じる・記号だけの行や途中のリンクは、まだ出さない） */
  function aiCut(t, n) {
    t = String(t || '');
    if (n >= t.length) return t;
    if (n > 0 && /[\ud800-\udbff]/.test(t.charAt(n - 1))) n++; // 絵文字などの途中で切らない
    const ls = t.lastIndexOf('\n', n - 1) + 1;
    let le = t.indexOf('\n', ls);
    if (le < 0) le = t.length;
    if (/^\s*\|/.test(t.slice(ls, le))) { // 表の行は1行ずつ（途中で切ると表にならない）。見出しの行なら、次の |---| の行まで
      const ne = le < t.length ? t.indexOf('\n', le + 1) : -1, next = le < t.length ? t.slice(le + 1, ne < 0 ? t.length : ne) : '';
      return t.slice(0, AI_SEP.test(next) ? (ne < 0 ? t.length : ne) : le);
    }
    let s = t.slice(0, n);
    const tail = s.slice(ls);
    if (/^\s*([-*_#>]+|\d+[.)．]?)\s*$/.test(tail)) return s.slice(0, ls); // 「-」「##」「1.」だけは、次の字が来るまで出さない
    const lk = tail.lastIndexOf('[');
    if (lk >= 0 && !/\]\([^)]*\)/.test(tail.slice(lk))) s = s.slice(0, ls + lk); // [リンク](… の途中
    s = s.replace(/(^|[^*])\*$/, '$1');
    if (((s.slice(ls).match(/\*\*/g) || []).length) % 2) s = /\*\*$/.test(s) ? s.slice(0, -2) : s + '**'; // 太字の途中：閉じておく（「**」だけなら、まだ出さない）
    return s;
  }
  const AI_CARET = '<span class="ai-caret" aria-hidden="true"></span>';
  /** 流れている答え：いまの分と、その終わりに丸い印 */
  function aiStreamHtml(x) {
    const h = aiText(aiCut(x.a, x.shown || 0)), m = /<\/(p|h4|li)>(<\/[ou]l>)?$/.exec(h);
    return m ? h.slice(0, m.index) + AI_CARET + h.slice(m.index) : h + '<p class="ai-cb">' + AI_CARET + '</p>';
  }
  function aiStream(x) {
    if (x.shown == null) return;
    const len = x.a.length, t0 = performance.now(), sc = $('#sheet-root .ai-scroll');
    let follow = true, touched = 0;
    const off = () => { follow = false; touched = performance.now(); };
    const evs = ['wheel', 'touchmove', 'keydown', 'mousedown'];
    if (sc) evs.forEach((e) => sc.addEventListener(e, off, { passive: true }));
    x.unfollow = () => { if (sc) evs.forEach((e) => sc.removeEventListener(e, off)); };
    const step = () => {
      if (x.shown == null) return;
      const el = $('#sheet-root .ai-ans[data-s="' + x.wid + '"]'), n = Math.min(len, Math.floor((performance.now() - t0) / 1000 * AI_CPS));
      if (!el || n >= len) { aiStreamEnd(x, follow); return; }
      if (!follow && sc && performance.now() - touched > 800 && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 40) follow = true; // 自分でいちばん下にもどした
      if (n > x.shown) { x.shown = n; el.innerHTML = aiStreamHtml(x); if (follow && sc) sc.scrollTop = sc.scrollHeight; }
      x.timer = setTimeout(step, 40);
    };
    x.timer = setTimeout(step, 40);
  }
  /** 最後まで出す（操作・モデル・次に聞くならも出す）。follow：ついていっていたら、出し終わった分（次に聞くなら など）も見せる */
  function aiStreamEnd(x, follow) {
    if (!x || x.shown == null) return;
    clearTimeout(x.timer); x.shown = null;
    if (x.unfollow) { x.unfollow(); x.unfollow = null; }
    const sc = $('#sheet-root .ai-scroll'), top = sc ? sc.scrollTop : 0;
    if (AI.view !== 'chat' || !sc) return;
    aiRefresh();
    sc.scrollTop = follow ? sc.scrollHeight : top;
  }
  /** 流れている答えを、すぐ最後まで出す（■・次を送る・新しい会話・履歴） */
  function aiStreamAll() { AI.items.filter((x) => x.shown != null).forEach((x) => aiStreamEnd(x, false)); }
  // ---------- AIの提案（2.32.0-t10：ユーザーの決定 12/21「不明なところはAIが聞き返してくる」「やったことを話して・写真から記録」「グラフで見せる」） ----------
  /** 聞き返したときの答えの候補（押すと、その言葉で答える。書いて答えてもよい） */
  function aiChoicesHtml(list) {
    return '<div class="ai-choices" role="group" aria-label="答えを選ぶ">' + list.map((t) => '<button type="button" class="ai-pill ai-choice" data-act="ai-eg" data-v="' + esc(t) + '">' + esc(t) + '</button>').join('') +
      '<span class="ai-redo-n">書いて答えても大丈夫です</span></div>';
  }
  /** 記録の下書きの日付：AIが言った日（なければ今日）。未来・やったメニューの60日より前は入れられない（bad に理由） */
  function aiRecDate(r) {
    const t = S.data.today, d = aiDay(r.date) ? r.date : t;
    if (d > t) return { d: t, bad: '未来の日には入れられません' };
    if (r.type === 'workout' && d < L.addDays(t, -WK_PAST)) return { d: d, bad: WK_PAST + '日より前の日には入れられません' };
    return { d: d, bad: '' };
  }
  /** 1種目のセットの書き方：同じ重さ・回数が続くところはまとめる（60kg×8回 ×3セット） */
  function aiSetsText(its) {
    const runs = [];
    its.forEach((it) => {
      const k = (it.w == null ? '' : it.w) + '|' + (it.r == null ? '' : it.r), n = Math.max(1, it.s || 1), last = runs[runs.length - 1];
      if (last && last.k === k) last.n += n; else runs.push({ k: k, w: it.w, r: it.r, n: n });
    });
    return runs.map((x) => (x.w != null ? maxKg(x.w) + 'kg' : x.r != null ? '自重' : '') + (x.r != null ? '×' + x.r + '回' : '') + (x.n > 1 || (x.w == null && x.r == null) ? (x.w != null || x.r != null ? ' ×' : '') + x.n + 'セット' : '')).join('・');
  }
  /** その日にもう入っているもの：「ベンチプレス 60kg×8回 ×3セット、スクワット 100kg×5回 ほか2種目」（2.32.0-t17：前は種目名が出ていなかった） */
  function aiCurText(items) {
    const g = wkGroups(items).map((x) => { const t = aiSetsText(x.its.map((it) => ({ w: wkN(it.w), r: wkN(it.r), s: wkN(it.s) || 1 }))); return x.n + (t ? ' ' + t : ''); });
    return g.slice(0, 3).join('、') + (g.length > 3 ? ' ほか' + (g.length - 3) + '種目' : '');
  }
  /** 記録の下書きのカード：中身と「入れる」（押すと、いつもの画面が中身入りで開く。保存は本人が押す） */
  function aiRecHtml(r, i) {
    if (r.type === 'exempt') return aiExRecHtml(r, i);
    if (r.type === 'feedback') return aiFbRecHtml(r, i);
    if (r.type === 'body') return aiBodyRecHtml(r, i);
    const max = r.type === 'max', dd = aiRecDate(r), can = max ? !!me() && me().perm !== 'guest' : mePlayer();
    const body = max ? '<ul class="ai-rec-l">' + MAX_K.map((k) => '<li><span>' + k[1] + '</span><b>' + (r[k[0]] != null ? '<span class="num">' + maxKg(r[k[0]]) + '</span>kg' : '<span class="dash">－</span>') + '</b></li>').join('') + '</ul>'
      : '<ul class="ai-rec-l">' + wkGroups(r.items).map((g) => '<li><span>' + esc(g.n) + '</span><b>' + esc(aiSetsText(g.its) || '種目だけ') + '</b></li>').join('') + '</ul>';
    let foot;
    if (!can) foot = '<p class="ai-rec-hint">' + (max ? 'マックスを入れられるのは部員だけです。' : 'やったメニューを入れられるのは選手だけです。') + '</p>';
    else if (dd.bad) foot = '<p class="ai-rec-hint err">' + esc(dd.bad) + '。日付を言い直してください。</p>';
    else if (AI.recAsk === i) {
      const cur = wkOf(me().id, dd.d);
      foot = '<div class="ai-rec-ask" role="alert"><p>' + mdw(dd.d) + 'には、もう' + (cur ? '「' + esc(aiCurText(cur.items)) + '」' : 'やったメニュー') + 'が入っています。</p><div class="ai-rec-b">' +
        '<button type="button" class="btn small primary" data-act="ai-rec-open" data-i="' + i + '" data-mode="add">足して開く</button>' +
        '<button type="button" class="btn small" data-act="ai-rec-open" data-i="' + i + '" data-mode="replace">置きかえて開く</button>' +
        '<button type="button" class="btn small" data-act="ai-rec-x">やめる</button></div></div>';
    } else {
      foot = '<button type="button" class="btn small primary ai-rec-go" data-act="ai-rec-open" data-i="' + i + '">' + icon('plus') + (max ? 'マックスに入れる' : 'やったメニューに入れる') + '</button>' +
        '<p class="ai-rec-hint">押すと、いつもの画面がこの中身で開きます。確かめてから「保存」を押してください（まだ保存していません）。</p>';
    }
    return '<div class="ai-rec" role="group" aria-label="記録の下書き"><p class="ai-rec-h">' + icon('edit') + '<b>' + (max ? 'マックス' : 'やったメニュー') + 'の下書き</b><span>' + mdw(dd.d) +
      (r.mode === 'add' ? '・前の分に足す' : r.mode === 'replace' ? '・前の分と置きかえる' : '') + '</span></p>' + body +
      (r.note ? '<p class="ai-rec-note">メモ：' + esc(r.note) + '</p>' : '') + foot + '</div>';
  }
  /** 「入れる」：やったメニュー・マックスの画面を、下書きを入れて開く（上に「AIの会話にもどる」）。その日にもう記録があって、足すか置きかえるかが決まっていなければ先に聞く */
  async function aiRecOpen(i, mode) {
    const x = AI.items[i], r = x && x.act && x.act.rec, m = me();
    if (!r || !m) return;
    const sc = $('#sheet-root .ai-scroll');
    // 2.32.0-t11：免除の申し込み・要望・不具合・体重をまとめて
    const other = { exempt: [aiExCheck, aiExDraft], feedback: [() => '', aiFbDraft], body: [aiBodyCheck, aiBodyDraft] }[r.type];
    if (other) {
      const bad = other[0](r);
      if (bad) { toast(bad); return; }
      AI.keepTop = sc ? sc.scrollTop : null;
      other[1](r);
      return;
    }
    const dd = aiRecDate(r);
    if (dd.bad) { toast(dd.bad); return; }
    AI.keepTop = sc ? sc.scrollTop : null;
    if (r.type === 'max') { aiMaxDraft(r, dd.d); return; }
    if (!mePlayer()) { toast('やったメニューを入れられるのは選手だけです'); return; }
    const list = await loadWk(m.id);
    if (!list) { toast('やったメニューを読み込めませんでした。少し待ってもう一度押してください'); return; }
    const cur = wkOf(m.id, dd.d), md = mode || r.mode;
    if (cur && !md) { AI.recAsk = i; aiRefresh(); if (sc && AI.keepTop != null) sc.scrollTop = AI.keepTop; return; }
    AI.recAsk = -1;
    openWorkout(dd.d, { items: r.items, note: r.note || '', mode: cur ? md : '', key: x.id || x.wid || '' });
  }
  /** マックスの画面を、下書きの数を入れて開く（その日の記録があれば、その値に下書きの種目だけ重ねる） */
  function aiMaxDraft(r, d) {
    const m = me();
    openMax(m.id);
    const f = $('#sheet-root form[data-form="max1"]');
    if (!f) return;
    f.date.value = d; maxFill(f, m.id, d);
    MAX_K.forEach((k) => { if (r[k[0]] != null) f[k[0]].value = r[k[0]]; });
    if (r.note && !f.note.value) f.note.value = r.note;
    f.aiRec = r; // 日付を変えても、下書きの数を残す（aiMaxKeep）
    aiDraftMark(f);
  }
  /** マックスの日付を変える前に呼ぶ：下書きで入れた種目の、いまの数（手で直した数も）とメモを覚えて、もどす関数を返す（2.32.0-t17：前は、日付を直すと下書きの数が消えていた） */
  function aiMaxKeep(f) {
    const r = f.aiRec, vals = MAX_K.filter((k) => r[k[0]] != null).map((k) => [k[0], f[k[0]].value]), note = r.note ? f.note.value : '';
    return () => { vals.forEach((v) => { f[v[0]].value = v[1]; }); if (note) f.note.value = note; };
  }
  /** 下書きを入れた画面の上に：「AIの下書きを入れました」と「AIの会話にもどる」。btn：押すボタンの名前（保存・申し込む・送る・登録する）。extra：ほかに伝えること */
  function aiDraftMark(f, btn, extra) {
    f.insertAdjacentHTML('afterbegin', aiDraftNote(btn, extra));
    const b = $('#sheet-root .sheet-b');
    if (b) b.insertAdjacentHTML('afterbegin', aiBackHtml());
  }
  const aiDraftNote = (btn, extra) => '<p class="ai-draft" role="status">' + icon('spark') + '<span>AIの下書きを入れました（まだ' + (btn === '送る' ? '送って' : btn === '申し込む' ? '申し込んで' : btn === '登録する' ? '登録して' : '保存して') + 'いません）。' +
    '確かめてから「' + esc(btn || '保存') + '」を押してください。' + (extra ? '<br>' + extra : '') + '</span></p>';
  const aiBackHtml = () => '<button type="button" class="btn small ai-backto" data-act="ai-open">' + icon('back') + 'AIの会話にもどる</button>';
  /** 下書きのカードの形（見出し・中身・下の操作） */
  const aiCard = (label, sub, body, foot) => '<div class="ai-rec" role="group" aria-label="' + esc(label) + '"><p class="ai-rec-h">' + icon('edit') + '<b>' + esc(label) + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</p>' + body + foot + '</div>';
  const aiGoBtn = (i, label, hint) => '<button type="button" class="btn small primary ai-rec-go" data-act="ai-rec-open" data-i="' + i + '">' + icon('plus') + esc(label) + '</button><p class="ai-rec-hint">' + hint + '</p>';
  // ---------- 免除の申し込み（2.32.0-t11）：選手は「免除を申し込む」、管理者・マネージャーは自分のページと同じく「免除を追加」（そのまま登録）の画面を開く ----------
  const AI_EX_BACK = 14, AI_EX_AHEAD = 180, AI_EX_DAYS = 120; // サーバーの EXREQ_BACK_DAYS・EXREQ_AHEAD_DAYS・EXREQ_MAX_DAYS と同じ
  const aiExDirect = () => can('record');
  /** YYYY-MM-DD で、ほんとうにある日付か（2000〜2100年）。AIが 9999-12-31 などを返しても、日数を数えて固まらないように（2.32.0-t17） */
  const aiDay = (d) => /^(20\d\d|2100)-\d\d-\d\d$/.test(d || '') && L.isDate(d);
  const aiExOk = (r) => aiDay(r.from) && aiDay(r.to) && r.from <= r.to;
  const aiExDays = (r) => Math.round((L.parse(r.to) - L.parse(r.from)) / 864e5) + 1;
  /** 入れられないわけ（なければ空） */
  function aiExCheck(r) {
    const t = S.data.today, direct = aiExDirect();
    if (!mePlayer()) return '免除は選手だけです（週の目標がある人）';
    if (!aiExOk(r)) return '日付を読み取れませんでした。いつからいつまでかを、もう一度伝えてください';
    if (!direct && r.from < L.addDays(t, -AI_EX_BACK)) return AI_EX_BACK + '日より前の分は申し込めません。マネージャーに伝えてください';
    if (!direct && r.to > L.addDays(t, AI_EX_AHEAD)) return '半年より先の分は申し込めません';
    if (!direct && aiExDays(r) > AI_EX_DAYS) return '一度に申し込めるのは' + AI_EX_DAYS + '日までです';
    if (direct && aiExDays(r) > 366) return '一度に登録できるのは1年までです';
    return '';
  }
  function aiExRecHtml(r, i) {
    const direct = aiExDirect(), bad = aiExCheck(r), okD = aiExOk(r);
    const body = '<ul class="ai-rec-l"><li><span>期間</span><b>' + (okD ? '<span class="nw">' + mdw(r.from) + (r.to !== r.from ? '〜</span><span class="nw">' + mdw(r.to) : '') + '</span><span class="nw">（' + aiExDays(r) + '日）</span>' : '<span class="dash">－</span>') + '</b></li>' +
      '<li><span>理由</span><b>' + esc(r.reason || 'その他') + '</b></li>' + (r.note ? '<li><span>メモ</span><b>' + esc(r.note) + '</b></li>' : '') + '</ul>';
    const foot = (r.cut && okD ? '<p class="ai-rec-hint">終わりの日が先すぎたので、1年先までにしてあります。</p>' : '') + (bad ? '<p class="ai-rec-hint err">' + esc(bad) + '。</p>'
      : aiGoBtn(i, direct ? '免除に入れる' : '免除の申し込みに入れる', '押すと、いつもの画面がこの中身で開きます。確かめてから「' + (direct ? '登録する' : '申し込む') + '」を押してください（まだ' + (direct ? '登録して' : '申し込んで') + 'いません）。' +
        (direct ? '' : '主将・副主将（または管理者）が認めると免除になります。')));
    return aiCard(direct ? '免除の下書き' : '免除の申し込みの下書き', '', body, foot);
  }
  function aiExDraft(r) {
    const m = me(), direct = aiExDirect();
    if (direct) openExempt(m.id); else openExReqForm();
    const f = $('#sheet-root form[data-form="' + (direct ? 'exempt' : 'exreq') + '"]');
    if (!f) return;
    f.from.value = r.from; f.to.value = r.to;
    const why = Array.from(f.reason.options).find((o) => o.value === r.reason) || Array.from(f.reason.options).find((o) => o.value === 'その他');
    if (why) f.reason.value = why.value;
    f.note.value = r.note || '';
    aiDraftMark(f, direct ? '登録する' : '申し込む');
  }
  // ---------- 要望・不具合（2.32.0-t11）：いつもの「要望・不具合を送る」を中身入りで開く ----------
  function aiFbRecHtml(r, i) {
    const k = (FB_KINDS.find((x) => x[0] === r.kind) || FB_KINDS[2])[1];
    return aiCard('要望・不具合の下書き', esc(k), '<p class="ai-rec-text">' + nl2br(r.text) + '</p>',
      aiGoBtn(i, '送る画面に入れる', '押すと、いつもの画面がこの中身で開きます。確かめてから「送る」を押してください（まだ送っていません）。管理者に届きます。'));
  }
  function aiFbDraft(r) {
    openFeedback();
    const f = $('#sheet-root form[data-form="feedback"]');
    if (!f) return;
    const k = $('input[name="kind"][value="' + (FB_KINDS.some((x) => x[0] === r.kind) ? r.kind : 'other') + '"]', f);
    if (k) k.checked = true;
    f.text.value = r.text;
    aiDraftMark(f, '送る');
  }
  // ---------- 体重をまとめて入れる（2.32.0-t11。幹部）：名前を名簿の選手に合わせて、いつもの「体重をまとめて入れる」を中身入りで開く ----------
  /** 名前を在籍の選手に合わせる：サーバーが決めた部員ID → 同じ名前 → 空白を除いて同じ → 名字か名前だけで1人。合わなければ miss */
  function aiBodyMatch(r) {
    const list = S.data.members.filter((m) => m.active && m.player), hit = [], miss = [], seen = {};
    const one = (f) => { const h = list.filter(f); return h.length === 1 ? h[0] : null; };
    r.people.forEach((x) => {
      const t = String(x.n || '').replace(/(さん|くん|君)$/, '').trim(), tight = t.replace(/\s+/g, '');
      const m = (x.id && list.find((y) => y.id === x.id)) || one((y) => y.name.trim() === t) || one((y) => y.name.replace(/\s+/g, '') === tight) || (tight ? one((y) => y.name.trim().split(/\s+/).indexOf(tight) >= 0) : null);
      if (m && !seen[m.id]) { seen[m.id] = 1; hit.push({ id: m.id, name: m.name, w: x.w }); } else miss.push(x);
    });
    return { hit: hit, miss: miss };
  }
  const aiBodyDate = (r) => (aiDay(r.date) ? r.date : S.data.today);
  function aiBodyCheck(r) {
    if (!can('body')) return '体重をまとめて入れられるのは、管理者・マネージャー・主将・副主将です';
    if (aiBodyDate(r) > S.data.today) return '未来の日には入れられません';
    if (!aiBodyMatch(r).hit.length) return '名簿の選手と合う名前がありません。名前を確かめてください';
    return '';
  }
  function aiBodyRecHtml(r, i) {
    const mt = aiBodyMatch(r), bad = aiBodyCheck(r), kg = (w) => '<span class="num">' + w + '</span>kg';
    const body = '<ul class="ai-rec-l">' + mt.hit.map((x) => '<li><span>' + esc(x.name) + '</span><b>' + kg(x.w) + '</b></li>').join('') +
      mt.miss.map((x) => '<li class="miss"><span>' + esc(x.n) + '<small>名簿に見つかりません</small></span><b>' + kg(x.w) + '</b></li>').join('') + '</ul>';
    const foot = bad ? '<p class="ai-rec-hint err">' + esc(bad) + '。</p>'
      : aiGoBtn(i, '体重をまとめて入れる', '押すと、いつもの画面が' + mt.hit.length + '人分の体重入りで開きます。確かめてから「保存」を押してください（まだ保存していません）。' +
        (mt.miss.length ? '名簿に見つからない名前は入りません（画面で入れてください）。' : ''));
    return aiCard('体重の下書き', mdw(aiBodyDate(r)) + '・' + mt.hit.length + '人', body, foot);
  }
  function aiBodyDraft(r) {
    openBodyBulk();
    const f = $('#sheet-root form[data-form="bodybulk"]');
    if (!f) return;
    const mt = aiBodyMatch(r);
    f.date.value = aiBodyDate(r); bodyBulkFill(f);
    mt.hit.forEach((x) => { const inp = f['weight_' + x.id]; if (inp) inp.value = x.w; });
    aiDraftMark(f, '保存', mt.miss.length ? '名簿に見つからず入れていない名前：' + mt.miss.map((x) => esc(x.n) + ' ' + x.w + 'kg').join('、') : '');
  }
  // ---------- 画面の案内（2.32.0-t11）：AIが選んだ画面を開いて、その場所を光らせる。記号はサーバーの AI_PLACES と同じ ----------
  const aiSelf = () => (me() ? me().id : '');
  const aiIn = (q, up) => () => { const b = $('#app ' + q); return b ? (up && b.closest(up)) || b : null; };
  const AI_GO = {
    self: { t: '自分のページ', r: 'member', arg: aiSelf, tab: 'rec' },
    wk: { t: 'やった種目', r: 'member', arg: aiSelf, tab: 'wk', ok: () => mePlayer() },
    best: { t: '自己ベスト・称号', r: 'member', arg: aiSelf, tab: 'best' },
    maxbody: { t: 'マックス・体重', r: 'member', arg: aiSelf, tab: 'body' },
    exreq: { t: '免除', r: 'member', arg: aiSelf, tab: 'rec', ok: () => mePlayer(), sel: () => { const b = $('#app [data-act="exreq-new"]') || $('#app [data-act="exempt-new"]'); return b ? b.closest('.block') || b : null; } },
    shoot: { t: '今日の動画', r: 'home', sel: aiIn('.home-clips'), ok: () => mePlayer() },
    clips: { t: 'みんなの動画', r: 'clips' },
    today: { t: '今日のメニュー', r: 'home', sel: aiIn('.todaycard') },
    menus: { t: 'メニュー', r: 'menus', prep: () => { S.menuTab = 'upcoming'; } },
    rank: { t: 'ランキング', r: 'rank' },
    cal: { t: 'カレンダー', r: 'cal' },
    exlist: { t: '種目一覧', r: 'exlist' },
    members: { t: '部員', r: 'members' },
    push: { t: '通知の設定', r: 'settings', sel: aiIn('#push') },
    feedback: { t: '要望・不具合を送る', r: 'settings', sel: aiIn('[data-act="fb-open"]', 'li') },
    help: { t: '使い方ガイド', r: 'help' },
    menunew: { t: 'メニューを作る', r: 'menus', prep: () => { S.menuTab = 'upcoming'; }, sel: aiIn('[data-act="menu-new"]'), ok: () => can('menu') },
    exreqs: { t: '免除の申し込み', r: 'home', sel: aiIn('[data-act="exreqs-open"]'), ok: () => !!S.data.exJudge, miss: 'いま認める申し込みはありません' },
    bodybulk: { t: '体重をまとめて入れる', r: 'members', sel: aiIn('[data-act="body-bulk"]'), ok: () => can('body') },
    queue: { t: '動画の確認', r: 'clips', arg: () => 'queue', ok: () => can('anyStaff') },
    record: { t: '記録をつける', r: 'record', ok: () => can('mark') },
    logs: { t: '操作履歴', r: 'logs', ok: () => can('admin') }
  };
  /** 答えの下の「○○を開く」（その人が使えない画面なら出さない） */
  function aiGoHtml(g) {
    const p = AI_GO[g.to];
    if (!p || (p.ok && !p.ok())) return '';
    return '<div class="ai-go"><button type="button" class="btn small ai-go-b" data-act="ai-go" data-v="' + esc(g.to) + '">' + esc(p.t) + 'を開く' + icon('next') + '</button></div>';
  }
  /** 開いて、その場所を光らせる（3秒ほど）。会話は残る（上の「AI」でもどれる） */
  async function aiGo(to) {
    const p = AI_GO[to];
    if (!p || !me() || (p.ok && !p.ok())) return;
    const sc = $('#sheet-root .ai-scroll');
    AI.keepTop = sc ? sc.scrollTop : null;
    aiStreamAll(); closeSheet();
    if (p.prep) p.prep();
    if (p.tab) S.memberTab = p.tab;
    const hash = '#' + p.r + (p.arg ? '/' + p.arg() : '');
    if (location.hash !== hash && !(hash === '#home' && (location.hash === '' || location.hash === '#'))) goHash(hash); else render();
    toast('上の「AI」で、さっきの会話にもどれます');
    if (!p.sel) return;
    const wait = () => new Promise((ok) => setTimeout(ok, 100));
    for (let k = 0; k < 30; k++) {
      await wait();
      if (S.route.name !== p.r) return; // ほかの画面へ移った
      let el = p.sel();
      if (!el || !el.getClientRects().length) continue;
      // あとから読み込まれる中身（カレンダー・動画の一覧など）がそろって、場所が動かなくなるまで待つ（長くても2秒。使い方の案内と同じ）
      let last = null, still = 0;
      for (const t0 = Date.now(); Date.now() - t0 < 2000;) {
        await wait();
        if (S.route.name !== p.r) return;
        if (!el.isConnected) el = p.sel();
        if (!el) break;
        const y = el.getBoundingClientRect().top + window.scrollY;
        still = !$('#app .loading') && last !== null && Math.abs(y - last) < 1 ? still + 1 : 0; last = y;
        if (still >= 2) break;
      }
      if (el && el.isConnected) aiSpotOn(p, el);
      return;
    }
    if (p.miss) toast(p.miss);
  }
  // 光らせている所（3秒）。そのあいだに画面が描き直されても（読み込みが終わったときなど）、描き直したあとでまた光らせる（render の最後の aiSpotKeep）
  let AI_SPOT = null;
  function aiSpotOn(p, el) {
    AI_SPOT = { r: p.r, sel: p.sel, until: Date.now() + 3000 };
    el.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
    el.classList.add('ai-spot');
    setTimeout(() => { AI_SPOT = null; $$('#app .ai-spot').forEach((x) => x.classList.remove('ai-spot')); }, 3000);
  }
  function aiSpotKeep() {
    if (!AI_SPOT || Date.now() > AI_SPOT.until || S.route.name !== AI_SPOT.r) return;
    const el = AI_SPOT.sel();
    if (el) el.classList.add('ai-spot');
  }
  // ---------- グラフ（2.32.0-t10）：AIはグラフの種類だけを返し、数はアプリの記録（本人の分）から描く ----------
  const AI_CHART_TITLE = { max: 'マックスの推移', count: '週ごとの実施回数', body: '体重の推移', lift: '重さの推移', volume: '総負荷量（週ごと）' };
  const AI_LIFT = { bench: 'bp', squat: 'sq', dead: 'dl' };
  function aiChartHtml(c, i) {
    const m = me();
    if (!m) return '';
    let body = '', src = '';
    if (c.kind === 'max') {
      const key = AI_LIFT[c.ex] || (MAX_K.find((k) => c.ex && k[1].indexOf(c.ex.slice(0, 3)) === 0) || [])[0] || '', rows = maxOf(m.id);
      const ser = MAX_K.filter((k) => !key || k[0] === key).map((k) => ({ name: k[1], pts: rows.filter((x) => x[k[2]] != null).map((x) => ({ d: x[2], v: x[k[2]] })) })).filter((x) => x.pts.length);
      body = ser.length ? aiLineChart(ser, 'kg') : ''; src = 'マックス測定';
    } else if (c.kind === 'body') {
      body = aiLineChart([{ name: '体重', pts: bodyOf(m.id).map((b) => ({ d: b[2], v: b[3] })) }], 'kg'); src = '体重の記録';
    } else if (c.kind === 'count') {
      const mm = memberById(m.id), g = goal(), from = L.weekStart(S.data.range.from), ws0 = L.weekStart(S.data.today), bars = [];
      if (mm && mm.player) for (let k = 11; k >= 0; k--) { const ws = L.addDays(ws0, -7 * k); if (ws >= from) bars.push({ lab: md(ws), v: L.weekCount(S.idx, mm, ws), need: L.weekNeed(S.idx, mm, ws, g).need || 0, t: md(ws) + '〜の週' }); }
      body = bars.length ? aiBarChart(bars, '回') : ''; src = '実施記録・' + bars.length + '週分';
    } else {
      const st = mePlayer() ? S.wk[m.id] : []; // やったメニューは選手だけ
      src = 'やったメニュー';
      if (!Array.isArray(st)) {
        // 読み込んでから描く（読めなかったときは、もう読みに行かない：書き直すたびに読みに行かないように）
        if (S.wkErr[m.id]) return '<figure class="ai-chart"><figcaption>' + icon('rank') + esc(c.title || AI_CHART_TITLE[c.kind]) + '</figcaption><p class="empty small">やったメニューを読み込めませんでした。</p></figure>';
        if (st !== 'loading') loadWk(m.id).then(() => { if (AI.view === 'chat') aiRefresh(); });
        else { const wait = () => setTimeout(() => { if (S.wk[m.id] === 'loading') wait(); else if (AI.view === 'chat') aiRefresh(); }, 800); wait(); }
        return '<figure class="ai-chart"><figcaption>' + icon('rank') + esc(c.title || AI_CHART_TITLE[c.kind]) + '</figcaption><p class="empty small loading">読み込んでいます…</p></figure>';
      }
      if (c.kind === 'volume') body = st.length ? wkVolChart(st, 'week') : '';
      else {
        const k = c.ex ? wkCanon(c.ex) : '', pts = [];
        st.slice().reverse().forEach((x) => {
          const its = x.items.filter((it) => it.n && k && wkCanon(it.n) === k), ws = its.map((it) => wkN(it.w)).filter((v) => v !== null);
          if (ws.length) pts.push({ d: x.d, v: Math.max(...ws) });
        });
        body = pts.length ? aiLineChart([{ name: c.ex + '（その日のいちばん重いセット）', pts: pts }], 'kg') : '';
      }
    }
    return '<figure class="ai-chart"><figcaption>' + icon('rank') + esc(c.title || (c.kind === 'lift' && c.ex ? c.ex + 'の重さ' : AI_CHART_TITLE[c.kind])) + '</figcaption>' +
      (body || '<p class="empty small">まだグラフにできる記録がありません。</p>') + '<p class="ai-chart-n">アプリの記録（' + esc(src) + '）から描いています。</p></figure>';
  }
  /** 折れ線（3本まで）。横は日付の間隔どおり。点を押すと日付と数 */
  function aiLineChart(ser, unit) {
    const all = [].concat(...ser.map((x) => x.pts));
    if (!all.length) return '';
    const W = 320, H = 156, PL = 36, PR = 12, PT = 12, PB = 24;
    const tt = all.map((p) => L.parse(p.d).getTime()), t0 = Math.min(...tt), t1 = Math.max(...tt), vs = all.map((p) => p.v);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    const pad = (hi - lo) * 0.12 || Math.max(1, hi * 0.05);
    // 目盛りはきりのいい数（5・10・25・50…）で3〜5本
    const nice = (x) => { const e = Math.pow(10, Math.floor(Math.log10(x))), f = x / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; };
    const step = nice((hi - lo + pad * 2) / 3);
    lo = Math.max(0, Math.floor((lo - pad) / step) * step); hi = Math.ceil((hi + pad) / step) * step;
    const fx = (d) => (t1 === t0 ? (PL + W - PR) / 2 : PL + (L.parse(d).getTime() - t0) / (t1 - t0) * (W - PL - PR)), fy = (v) => PT + (1 - (v - lo) / (hi - lo)) * (H - PT - PB);
    const r1 = (v) => Math.round(v * 10) / 10, grid = [];
    for (let v = lo; v <= hi + step / 2; v += step) grid.push(v);
    const last = ser.map((x) => x.name + ' ' + r1(x.pts[x.pts.length - 1].v) + unit + '（' + md(x.pts[x.pts.length - 1].d) + '）').join('、');
    return '<svg class="bchart ai-line" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc('いちばん新しい記録：' + last) + '">' +
      grid.map((v) => '<line class="gl" x1="' + PL + '" x2="' + (W - PR) + '" y1="' + fy(v).toFixed(1) + '" y2="' + fy(v).toFixed(1) + '"/><text class="ax" x="' + (PL - 4) + '" y="' + (fy(v) + 4).toFixed(1) + '" text-anchor="end">' + r1(v) + '</text>').join('') +
      ser.map((x, si) => (x.pts.length > 1 ? '<polyline class="s' + si + '" points="' + x.pts.map((p) => fx(p.d).toFixed(1) + ',' + fy(p.v).toFixed(1)).join(' ') + '"/>' : '') +
        x.pts.map((p) => '<circle class="s' + si + '" cx="' + fx(p.d).toFixed(1) + '" cy="' + fy(p.v).toFixed(1) + '" r="3.2"><title>' + esc(x.name) + ' ' + md(p.d) + ' ' + r1(p.v) + unit + '</title></circle>').join('')).join('') +
      '<text x="' + PL + '" y="' + (H - 6) + '">' + md(all.reduce((a, p) => (p.d < a ? p.d : a), all[0].d)) + '</text>' +
      '<text x="' + (W - PR) + '" y="' + (H - 6) + '" text-anchor="end">' + md(all.reduce((a, p) => (p.d > a ? p.d : a), all[0].d)) + '</text></svg>' +
      (ser.length > 1 ? '<p class="ai-legend">' + ser.map((x, si) => '<span class="s' + si + '"><i></i>' + esc(x.name) + '</span>').join('') + '</p>' : '') +
      '<p class="ai-last">いちばん新しい記録：' + esc(last) + '</p>';
  }
  /** 棒（週ごとの実施回数など）。need があれば目標の印 */
  function aiBarChart(bars, unit) {
    const W = 320, H = 150, P = 8, PT = 16, PB = 22, bw = (W - P * 2) / bars.length, barW = Math.min(bw * 0.62, 22);
    const max = Math.max(1, ...bars.map((b) => Math.max(b.v, b.need || 0))), fy = (v) => PT + (1 - v / max) * (H - PT - PB), step = Math.ceil(bars.length / 6);
    const x = (k) => P + bw * k + bw / 2;
    return '<svg class="bchart ai-bars" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(bars.map((b) => b.t + ' ' + b.v + unit).join('、')) + '">' +
      bars.map((b, k) => '<rect class="' + (b.need && b.v >= b.need ? 'hit' : '') + '" x="' + (x(k) - barW / 2).toFixed(1) + '" y="' + fy(b.v).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + (H - PB - fy(b.v)).toFixed(1) + '" rx="2"><title>' + esc(b.t) + ' ' + b.v + unit + (b.need ? '（目標' + b.need + unit + '）' : '') + '</title></rect>' +
        (b.need ? '<line class="need" x1="' + (x(k) - bw / 2 + 1).toFixed(1) + '" x2="' + (x(k) + bw / 2 - 1).toFixed(1) + '" y1="' + fy(b.need).toFixed(1) + '" y2="' + fy(b.need).toFixed(1) + '"/>' : '') +
        (b.v ? '<text class="v" x="' + x(k).toFixed(1) + '" y="' + (fy(b.v) - 3).toFixed(1) + '" text-anchor="middle">' + b.v + '</text>' : '') +
        ((bars.length - 1 - k) % step === 0 ? '<text x="' + x(k).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(b.lab) + '</text>' : '')).join('') + '</svg>' +
      (bars.some((b) => b.need) ? '<p class="ai-legend"><span class="hit"><i></i>目標に届いた週</span><span class="need"><i></i>その週の目標</span></p>' : '');
  }
  /**
   * 下の入力欄（会話を書きかえても、これは作り直さない：入れかけの文・付けたファイル・キーボードを残すため）。
   * 2.32.0-t9：1つの枠の中に、付けたファイル・文・道具の行（＋ファイル・熟考・話して入力・送る）
   */
  function aiCompose() {
    return '<form data-form="ai" class="ai-compose" novalidate>' +
      '<button type="button" class="ai-down" data-act="ai-down" aria-label="いちばん下へ" hidden>' + icon('down') + '</button>' +
      '<p class="ai-chip" hidden><span>' + icon('book') + '<b></b>の説明つき</span><button type="button" data-act="ai-unref" aria-label="種目の説明を外す">×</button></p>' +
      '<div class="ai-box"><ul class="ai-atts" aria-label="付けたファイル" hidden></ul><p class="ai-att-note" hidden></p>' +
      '<textarea name="q" rows="1" maxlength="500" placeholder="' + esc(aiPlaceholder()) + '" aria-label="AIへの質問">' + esc(AI.draft) + '</textarea>' +
      '<div class="ai-tools">' +
      '<button type="button" class="ai-tb ai-add" data-act="ai-add" aria-label="ファイルを付ける（写真・動画・音声・PDF・テキスト）" hidden>' + icon('plus') + '</button>' +
      '<input type="file" class="ai-file" multiple accept="' + AI_ACCEPT + '" tabindex="-1" aria-hidden="true" hidden>' +
      '<button type="button" class="ai-think" data-act="ai-think" aria-pressed="false" title="深く考えて答えます（時間がかかります）">' + icon('bulb') + '<span>熟考</span></button>' +
      '<span class="ai-sp"></span>' +
      (AI_SR ? '<button type="button" class="ai-tb ai-mic" data-act="ai-mic" aria-label="話して入力" aria-pressed="false">' + icon('mic') + '</button>' : '') +
      '<button class="ai-send" type="submit" aria-label="送る" disabled>' + icon('send') + '</button></div></div>' +
      '<p class="ai-foot"><span class="ai-used"></span><span class="ai-cnt"></span></p></form>';
  }
  // 入力欄の案内は短く（せまい画面で文字を大きくしても1行に入るように）
  function aiPlaceholder() { return AI.items.length ? '続けて聞く' : '何でも聞く'; }
  function aiLim() { return AI.lim != null ? AI.lim : (S.data && S.data.ai && S.data.ai.lim) || 0; }
  function aiUsedText() {
    const lim = aiLim();
    if (AI.used != null) return '今日 ' + AI.used + (lim ? '/' + lim : '') + '回';
    return lim ? '1日' + lim + '回まで' : '';
  }
  /** 入力欄まわり（送るボタン・回数・字数）をいまの状態に合わせる */
  function aiCompSync() {
    const f = $('#sheet-root .ai-compose');
    if (!f) return;
    f.hidden = AI.view !== 'chat';
    const ta = f.q, b = $('.ai-send', f), n = ta.value.length;
    ta.placeholder = aiPlaceholder();
    // 待っている間は「■ 止める」（2.32.0-t8。サーバーは止まらないので、できた答えは「履歴」に入る）。文字が流れている間は「■ 最後まで出す」（2.32.0-t9）
    const wait = AI.sending && AI.items.some((x) => x.wait), flowing = !wait && AI.items.some((x) => x.shown != null), stop = wait || flowing;
    const busy = AI.att.some((a) => a.st !== 'ok'), has = !!ta.value.trim() || AI.att.some((a) => a.st === 'ok'); // 付けたファイルを送り終わるまでは送れない
    b.type = stop ? 'button' : 'submit';
    if (stop) b.dataset.act = 'ai-stopwait'; else delete b.dataset.act;
    b.disabled = stop ? false : AI.sending || busy || !has;
    b.classList.toggle('stop', stop);
    b.innerHTML = icon(stop ? 'stop' : 'send');
    b.setAttribute('aria-label', wait ? '止める' : flowing ? '最後まですぐ出す' : '送る');
    const th = $('.ai-think', f), add = $('.ai-add', f);
    th.setAttribute('aria-pressed', String(AI.deep)); th.classList.toggle('on', AI.deep);
    add.hidden = !aiFilesOk(); add.disabled = AI.att.length >= AI_ATT_MAX;
    aiMicSync();
    $('.ai-used', f).textContent = aiUsedText();
    const chip = $('.ai-chip', f);
    chip.hidden = !AI.ref;
    $('b', chip).textContent = AI.ref;
    $('.ai-cnt', f).textContent = n > 400 ? 'あと' + (500 - n) + '字' : '';
  }
  /** 入力欄の高さを文の長さに合わせる（5行くらいまで） */
  function aiGrow(ta) {
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight + 3, 140) + 'px';
  }
  function aiRefresh() {
    const w = $('#sheet-root .ai-wrap');
    if (!w) return;
    // 質問を直している途中に書き直すとき（グラフの読み込みが終わったなど）：書きかけの文とカーソルを残す（2.32.0-t17）
    const ed = $('.ai-edit textarea', w), cur = ed && document.activeElement === ed && AI.edit >= 0 ? [ed.selectionStart, ed.selectionEnd] : null;
    const top = $('.ai-top', w);
    if (top) top.outerHTML = aiTop();
    const sc = $('.ai-scroll', w);
    if (sc) sc.innerHTML = aiMain();
    if (cur) { const t = $('.ai-edit textarea', w); if (t) { t.focus({ preventScroll: true }); try { t.setSelectionRange(cur[0], cur[1]); } catch (e) { /* noop */ } } }
    aiCompSync();
    aiDownSync();
    naviWatch(); // 「これまでの会話」と会話は「戻る」で行き来できる（45-back.js）
  }
  /** 「いちばん下へ」：会話の上のほうを見ているときだけ出す */
  function aiDownSync() {
    const sc = $('#sheet-root .ai-scroll'), b = $('#sheet-root .ai-down');
    if (!sc || !b) return;
    b.hidden = !(AI.view === 'chat' && AI.items.length && AI.edit < 0 && sc.scrollHeight - sc.scrollTop - sc.clientHeight > 240); // 質問を直している間は出さない（ボタンに重なる）
  }
  document.addEventListener('scroll', (ev) => { const t = ev.target; if (t && t.matches && t.matches('#sheet-root .ai-scroll')) aiDownSync(); }, true);
  /** end：いちばん下へ。answer：答えが長いときは、その質問が上に来るところまで（答えを頭から読めるように） */
  function aiScroll(mode) {
    const sc = $('#sheet-root .ai-scroll');
    if (!sc || mode === 'none') return;
    const behavior = reduceMotion() || mode === 'end' ? 'auto' : 'smooth'; // down：「いちばん下へ」を押した（なめらかに）
    if (mode === 'answer') {
      const qs = $$('.ai-msg.me', sc), last = qs[qs.length - 1];
      if (last && sc.scrollHeight - (last.offsetTop - 12) > sc.clientHeight) { sc.scrollTo({ top: last.offsetTop - 12, behavior }); return; }
    }
    sc.scrollTo({ top: sc.scrollHeight, behavior });
  }
  /**
   * redo：{ from（この行から先を置きかえる）, style（答え方）, undo（はずしたやりとり。うまくいかなければもどす） }（質問を直す・作り直す：2.32.0-t8）
   * opt：{ fx（付けたファイルの印。送り直し）, show（質問に出すファイル） }（2.32.0-t9）。入力欄から送るときは、入力欄に付けたファイルも一緒に
   */
  async function aiSend(f, text, redo, opt) {
    if (AI.sending || AI.view !== 'chat') return;
    aiStreamAll(); // 流れている答えは、先に最後まで出す
    if (aiRec) { try { aiRec.abort(); } catch (e) { /* noop */ } }
    const ta = $('#sheet-root .ai-compose textarea'), fromBox = text == null && !opt;
    if (fromBox && AI.att.some((a) => a.st !== 'ok')) { toast(AI.att.some((a) => a.st === 'err') ? '送れなかったファイルを外すか、もう一度送ってください' : 'ファイルを送り終わるまで、少し待ってください'); return; }
    const q = String(text != null ? text : ta ? ta.value : '').trim(), att = fromBox ? AI.att.slice() : [];
    opt = opt || {};
    const fx = opt.fx || att.map((a) => a.meta), show = opt.show || att.map((a) => ({ k: a.kind, n: a.name, s: a.size, url: a.url, thumb: a.thumb, dur: a.dur }));
    if (!q && !fx.length && !(redo && show.length)) { if (ta) ta.focus(); return; }
    redo = redo || null;
    const item = { q: q, a: '', err: '', wait: true, wid: newRid(), rid: newRid(), steps: [], t0: Date.now(), ev: [{ t: 0, s: 'ok', text: redo ? (redo.style || redo.same ? '作り直しを頼んだ' : '直した質問を送った') : '質問を送った' }],
      undo: redo ? redo.undo : null, files: show, fx: fx, deep: AI.deep };
    if (!AI.th) AI.th = 't' + newRid().slice(0, 10); // 会話IDは画面で決める（2.32.0-t17：最初の質問を止めて次を聞いても、同じ会話になるように）
    AI.items.push(item); AI.sending = true; AI.edit = -1; AI.editText = null; AI.redoOpen = false; AI.recAsk = -1;
    if (fromBox) { AI.att = []; aiAttPaint(); } // 付けたファイルは質問に移る（絵は質問の吹き出しで使うので、まだ捨てない）
    if (text == null) { AI.draft = ''; if (ta) { ta.value = ''; aiGrow(ta); } }
    aiRefresh(); aiScroll('end');
    aiWaitFor(item, Object.assign({ q: q, thread: AI.th, ref: AI.ref, ctx: AI.ref ? AI.ctx : '', exs: aiExMentioned(q), guide: aiGuideText(), deep: AI.deep ? 1 : 0 },
      fx.length && !redo ? { files: fx } : {}, redo ? { from: redo.from, style: redo.style || '' } : {}));
  }
  /** i 番目のやりとりから先を置きかえて聞き直す（質問を直す・作り直す）。サーバーは答えができてから前の分を消す（付けたファイルはサーバーがそのまま使う） */
  function aiRedo(i, q, style, same) {
    const old = AI.items[i];
    if (!old || !old.id || AI.sending) return;
    const kept = AI.items.splice(i);
    aiSend(null, q, { from: old.id, style: style, undo: kept, same: same }, { fx: [], show: old.files || [] });
  }
  /**
   * 答えを待つ（2.32.0-t5）。aiAsk の返事か、aiProgress の「できた」の早いほうで受け取る。
   * aiAsk が時間切れ・通信が止まった・アプリが裏に回った（network）ときも、サーバーは続けているので、様子を見て待ち続ける。
   * サーバーに着いた様子がない（段階が出ない）まま40秒（aiAsk が先に切れたときは15秒）たったら、届かなかったとみなして1回だけ送り直す。
   * 2.32.0-t17：それでも届かなければ、そこで「届きませんでした」と出す（前は最長7分「送っています」のまま）。同時に10人をこえているとき（ai_wait）は、空くまで待って送り直す。
   * サーバーは5分半ほどで必ず答えかエラーを返す。7分たっても何も来なければ、やめる
   */
  const AI_GIVEUP_MS = 7 * 60000, AI_QUEUE_MS = 5 * 60000;
  function aiWaitFor(item, payload) {
    const first = Date.now();
    let at = first, fin = false, seen = false, polls = 0, dead = false, resent = false, inq = false, timer = 0; // at：いまの回を送った時刻・dead：その回の通信が切れた・inq：順番待ちで、まだ送り直していない
    const tick = setInterval(() => { if (!fin) aiPaintWait(item, true); }, 1000);
    const note = (text) => { item.ev.push({ t: Date.now() - item.t0, s: 'note', text: text }); };
    // サーバーの時刻を画面の時計に合わせる：受け取った時刻 −（サーバーで経った時間 now − at）＝ サーバーが始めた時刻。
    // 通信にかかった分だけ遅めに出るので、いちばん早い（小さい）値を使う。端末とサーバーの時計のずれには左右されない
    const align = (sAt, now, got) => {
      if (!sAt || !now) return;
      if (item.offAt !== sAt) { item.offAt = sAt; item.off = null; } // サーバーの別の回（送り直しなど）なら、合わせ直す
      const o = got - (now - sAt) - item.t0;
      item.off = Math.max(0, item.off == null ? o : Math.min(item.off, o));
    };
    const end = (fn) => {
      if (fin) return;
      fin = true; clearInterval(tick); clearTimeout(timer);
      item.wait = false; item.stop = null; item.quit = null; AI.sending = false; item.took = Date.now() - item.t0;
      fn();
      // 質問を直す・作り直すがうまくいかなかった（止めた）：前のやりとりにもどす（サーバーでも前のまま）
      let back = false;
      if (item.undo && !item.a) {
        const k = AI.items.indexOf(item);
        if (k >= 0) { AI.items.splice.apply(AI.items, [k, 1].concat(item.undo)); back = true; }
        if (item.err) toast(item.err); else if (item.parked) toast('止めました。前の答えのままです');
      }
      item.undo = null;
      aiRefresh(); aiScroll(item.a ? 'answer' : back ? 'none' : 'end');
      if (item.shown === 0) { if (AI.items.indexOf(item) >= 0 && AI.view === 'chat') aiStream(item); else item.shown = null; }
    };
    const ok = (r) => end(() => {
      if (AI.items.indexOf(item) >= 0) { // 待っている間に「新しい会話」にしたときは、前の会話に入れない
        const keep = item.files; // 付けたファイルは、この画面の絵があるほうを出す
        Object.assign(item, r.item);
        if (keep && keep.length) item.files = keep;
        if (r.item.th) AI.th = r.item.th;
      }
      AI.used = r.used; AI.lim = r.lim;
      item.ev.push({ t: item.took, s: 'ok', text: '答えが届いた' });
      item.open = false; // 答えが出たら流れはたたむ（答えを読めるように。押せばまた開く）
      item.shown = reduceMotion() || !item.a ? null : 0; // 少しずつ表示（2.32.0-t9：文字が流れて出る。届いたときの1回だけ）
    });
    const bad = (e) => {
      const redo = !!item.undo, th = AI.th;
      end(() => {
        item.code = (e && e.code) || '';
        item.err = (e && e.message) || 'うまくいきませんでした。少し待ってもう一度試してください。';
        item.retry = !(e && /^(ai_limit|ai_off|ai_key|forbidden|not_player)$/.test(e.code || ''));
        if (e && e.code === 'ai_limit' && aiLim()) AI.used = aiLim(); // 下の回数も「今日 5/5回」に
      });
      if (redo && e && e.code === 'not_found') aiReload(th); // 作り直す相手が、もう置きかわっていた：会話を読み直す
    };
    /** ログアウトなど：何も出さずに待つのをやめる */
    item.quit = () => { fin = true; clearInterval(tick); clearTimeout(timer); abortReq(item.rid); };
    /** ■：つかんでいた通信をはなす（サーバーは続けている）。作り直し・質問の直しは、できても置きかえないように伝える（2.32.0-t17）。
     *  もう新しい答えを書いたあとだったとき（late）は、会話を読み直して、本当の中身を出す（2.32.0-t20：精査 12/22 の3番） */
    item.stop = () => {
      const rid = item.rid, th = AI.th, redo = !!item.undo && !inq;
      abortReq(rid);
      end(() => { item.parked = inq ? 'queue' : true; });
      if (redo) api('aiStop', { rid: rid }).then((r) => { if (r && r.late) aiReload(th, '止めるのが間に合わず、新しい答えに置きかわりました'); },
        () => toast('「止める」がサーバーに届きませんでした。新しい答えに置きかわることがあります', 'err'));
    };
    const send = () => {
      const rid = item.rid;
      at = Date.now(); seen = false; polls = 0; dead = false; inq = false;
      api('aiAsk', Object.assign({}, payload, { rid: rid })).then((r) => {
        if (item.rid !== rid) return;
        if (!fin && r && r.prog) { item.steps = r.prog.steps || item.steps; align(r.prog.at, r.prog.now, Date.now()); }
        ok(r);
      }, (e) => {
        if (fin || item.rid !== rid) return;
        const code = (e && e.code) || '';
        if (code === 'ai_wait') { // いま聞いている人が多い：空くまで待って送り直す
          if (Date.now() - first > AI_QUEUE_MS) { bad({ code: code, message: 'いま聞いている人が多く、順番が来ませんでした。少ししてから、もう一度送ってください。' }); return; }
          inq = true;
          if (!item.queued) { item.queued = true; note('いま聞いている人が多いので、順番を待っている（空いたら自動で始まる）'); }
          aiPaintWait(item);
          timer = setTimeout(() => { if (!fin) send(); }, 4000 + Math.random() * 2000); // みんなが同じ時刻に送らないよう、少しずらす
          return;
        }
        if (code === 'timeout' || code === 'network' || code === 'hidden') {
          if (!dead) { note('通信が切れた（アプリが裏に回ったなど）。サーバーは続けているので、できるのを待つ'); dead = true; item.lost = true; aiPaintWait(item); }
          return;
        }
        bad(e);
        // 使えなかったときの段階（どのモデルがなぜ）を、もう1回だけ見に行って流れに入れる
        api('aiProgress', { rid: rid }).then((r) => { if (r && r.p) { item.steps = r.p.steps || item.steps; align(r.p.at, r.now, Date.now()); aiFlowRepaint(item); } }, () => {});
      });
    };
    const poll = async () => {
      if (fin) return;
      let p = null, got = false, now = 0;
      const rid = item.rid;
      try { const r = await api('aiProgress', { rid: rid }); p = r ? r.p : null; now = (r && r.now) || 0; got = true; } catch (e) { /* 読めないときは次にまた見る */ }
      if (fin) return;
      const age = Date.now() - at;
      if (got && item.rid === rid) {
        polls++;
        if (p) {
          seen = true; item.lost = false; item.queued = false; item.steps = p.steps || []; align(p.at, now, Date.now());
          if (p.done) { ok(p.done); return; }
          if (p.err) { bad({ code: p.err.code, message: p.err.message }); return; }
        } else if (!seen && !inq && polls >= 3 && age > (dead ? 15000 : 40000)) { // 届かなかった（Google 側で止まった・電波が切れた）
          // 送った分が、あとから届いて動き出しても、Google に聞かずに終わるように止める（同じ質問に2回答えない・Helium の1日20回をむだに使わない。2.32.0-t20：精査 12/22 の16番）
          api('aiStop', { rid: rid }).catch(() => {});
          if (resent) { bad({ code: 'not_sent', message: 'サーバーに届きませんでした。電波のよい所で、もう一度送ってください。' }); return; }
          resent = true; item.rid = newRid(); item.lost = false; item.steps = []; item.off = null; // 1回だけ送り直す
          note('サーバーに届いていなかったので、送り直した'); send();
        }
        aiPaintWait(item);
      }
      if (!inq && age > AI_GIVEUP_MS) {
        bad(got ? { code: 'server_timeout', message: '時間がたっても答えができませんでした。質問を短くするか、少し待ってからもう一度送ってください。' }
          : { code: 'not_sent', message: 'つながらないまま時間がたちました。電波のよい所で「履歴」を見てください（答えができていれば入っています）。' });
        return;
      }
      setTimeout(poll, polls < 12 ? 2500 : 4000);
    };
    send();
    setTimeout(poll, 1500);
  }
  /** 会話を読み直す（作り直す・質問を直す相手が「見つからない」とき：ほかの画面で変えた。止めるのが間に合わなかったとき。2.32.0-t17）。msg：出す知らせ */
  async function aiReload(th, msg) {
    try { const r = await api('aiChats', {}); S.aiChats = r.items || []; AI.used = r.used; AI.lim = r.lim; } catch (e) { return; }
    if (!th || AI.th !== th || AI.sending) return;
    AI.items = aiThItems(th).map((x) => Object.assign({}, x));
    AI.edit = -1; AI.editText = null; AI.redoOpen = false; AI.recAsk = -1;
    aiRefresh(); aiScroll('end');
    toast(!AI.items.length ? 'この会話は、ほかの画面で消されていました' : msg || '会話を最新にしました。もう一度押してください');
  }
  /** 送り直す（付けたファイルも一緒に）。light：熟考をオフにして（2.32.0-t9：熟考のモデルが使えなかったとき） */
  function aiRetry(i, light) {
    const it = AI.items[i];
    if (!it || AI.sending) return;
    if (light) AI.deep = false;
    AI.items.splice(i, 1);
    aiSend(null, it.q, null, { fx: it.fx || [], show: it.files || [] });
  }
  function aiCopy(i) {
    const it = AI.items[i];
    if (!it || !it.a) return;
    const done = () => toast('答えをコピーしました');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(it.a).then(done, () => aiCopyOld(it.a, done));
    else aiCopyOld(it.a, done);
  }
  function aiCopyOld(t, done) {
    const x = document.createElement('textarea');
    x.value = t; x.setAttribute('readonly', ''); x.style.position = 'fixed'; x.style.opacity = '0';
    document.body.appendChild(x); x.select();
    try { if (document.execCommand('copy')) done(); } catch (e) { /* noop */ }
    x.remove();
  }
  // ---------- ファイルを付ける（2.32.0-t9：ユーザーの希望 12/21「文字・画像・動画・音声・PDFすべてに対応したい」） ----------
  // ＋で選ぶ（スマホではカメラ・写真・ファイルから）。選んだらすぐ、1つずつサーバーへ送る（サーバーが Google の Files API に置く）。
  // 写真は長い辺1600pxの JPEG にしてから送る。4MBより大きいもの（動画など）は4MBくらいずつ分けて送る（途中で切れたら、その分から送り直す）。
  // 送り終わるまでは「送る」を押せない。送った印（署名つき）は質問と一緒に送り、サーバーが確かめる
  /** ファイルの種類（形式か拡張子で決める。付けられないものは ''） */
  function aiKindOf(f) {
    const t = String(f.type || '').toLowerCase(), ext = ((/\.([a-z0-9]{1,5})$/i.exec(f.name || '') || [])[1] || '').toLowerCase();
    if (/^image\//.test(t) || /^(jpe?g|png|webp|heic|heif|gif|bmp)$/.test(ext)) return 'image';
    if (/^video\//.test(t) || /^(mp4|m4v|mov|webm|3gp|mpe?g|avi|wmv)$/.test(ext)) return 'video';
    if (/^audio\//.test(t) || /^(wav|mp3|aiff?|aac|ogg|oga|opus|flac|m4a|weba)$/.test(ext)) return 'audio';
    if (t === 'application/pdf' || ext === 'pdf') return 'pdf';
    if (/^text\//.test(t) || t === 'application/json' || /^(txt|md|csv|tsv|json)$/.test(ext)) return 'text';
    return '';
  }
  async function aiAddFiles(list) {
    for (const f of Array.from(list || [])) {
      if (AI.att.length >= AI_ATT_MAX) { toast('ファイルは1回に' + AI_ATT_MAX + 'つまでです'); break; }
      const kind = aiKindOf(f);
      if (!kind) { toast('「' + (f.name || 'ファイル') + '」は付けられません（写真・動画・音声・PDF・テキストだけ）'); continue; }
      const a = { lid: newRid(), kind: kind, name: String(f.name || AI_KIND[kind]).slice(0, 80), size: f.size, mime: f.type || '', src: f, st: 'prep', pct: 0 };
      if (kind === 'image') { try { a.url = URL.createObjectURL(f); } catch (e) { /* 絵なしで出す */ } }
      AI.att.push(a); aiAttPaint();
      try { await aiPrep(a); a.st = 'wait'; } catch (e) { a.st = 'err'; a.fatal = true; a.err = (e && e.message) || '読み込めませんでした'; }
      if (a.gone) continue;
      aiAttPaint(); aiUpNext();
    }
  }
  /** 送る前の準備：写真は小さく・動画と音声は長さ（と動画の最初の絵）を見る・大きさの上限 */
  async function aiPrep(a) {
    const f = a.src, mb = AI_KIND_MB[a.kind];
    a.blob = (a.kind === 'image' && await aiShrink(f).catch(() => null)) || f;
    if (a.kind === 'video' || a.kind === 'audio') {
      const md = await aiMediaInfo(f, a.kind === 'video');
      if (md.dur) a.dur = md.dur;
      if (md.thumb) a.thumb = md.thumb;
      const lim = a.kind === 'video' ? AI_VIDEO_SEC : AI_AUDIO_SEC;
      if (a.dur > lim + 1) throw { message: AI_KIND[a.kind] + 'は' + lim / 60 + '分までです（これは' + aiClock(a.dur * 1000) + '）。短く切ってから付けてください' };
    }
    a.size = a.blob.size;
    if (!a.size) throw { message: '空のファイルです' };
    if (a.size > mb * 1048576) throw { message: AI_KIND[a.kind] + 'は' + mb + 'MBまでです（これは' + aiSize(a.size) + '）' + (a.kind === 'video' ? '。短く切るか、画質を下げて撮ってください' : '') };
    a.mime = a.blob.type || a.mime;
  }
  /** 写真を長い辺1600pxの JPEG に（小さい JPEG・PNG・WebP はそのまま。読めない形式は null：そのまま送る） */
  async function aiShrink(f) {
    if (typeof createImageBitmap !== 'function') return null;
    let bmp = null;
    try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch (e) { try { bmp = await createImageBitmap(f); } catch (e2) { return null; } }
    const w = bmp.width, h = bmp.height, k = Math.min(1, AI_IMG_PX / Math.max(w, h, 1));
    if (k === 1 && f.size <= 1.5 * 1048576 && /^image\/(jpeg|png|webp)$/.test(f.type)) { if (bmp.close) bmp.close(); return null; }
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    if (bmp.close) bmp.close();
    return new Promise((ok) => c.toBlob((b) => ok(b && b.size ? b : null), 'image/jpeg', 0.86));
  }
  /** 動画・音声の長さ（秒）と、動画の最初のほうの絵（小さい JPEG。真っ黒なら使わない）。読めなければ {} */
  function aiMediaInfo(f, video) {
    return new Promise((ok) => {
      let url = '', done = false;
      try { url = URL.createObjectURL(f); } catch (e) { ok({}); return; }
      const el = document.createElement(video ? 'video' : 'audio');
      const fin = (o) => {
        if (done) return;
        done = true; clearTimeout(tm);
        try { el.removeAttribute('src'); el.load(); } catch (e) { /* noop */ }
        URL.revokeObjectURL(url); ok(o || {});
      };
      const dur = () => (isFinite(el.duration) && el.duration > 0 ? el.duration : 0);
      const tm = setTimeout(() => fin({ dur: dur() }), 6000);
      el.preload = 'metadata'; el.muted = true; el.playsInline = true;
      el.onerror = () => fin({});
      el.onloadedmetadata = () => {
        if (!video || !el.videoWidth) { fin({ dur: dur() }); return; }
        el.onseeked = () => {
          let thumb = '';
          try {
            const k = Math.min(1, 240 / Math.max(el.videoWidth, el.videoHeight)), c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(el.videoWidth * k)); c.height = Math.max(1, Math.round(el.videoHeight * k));
            const g = c.getContext('2d');
            g.drawImage(el, 0, 0, c.width, c.height);
            const px = g.getImageData(0, 0, c.width, c.height).data;
            let sum = 0;
            for (let j = 0; j < px.length; j += 4 * 97) sum += px[j] + px[j + 1] + px[j + 2];
            if (sum > 0) thumb = c.toDataURL('image/jpeg', 0.7);
          } catch (e) { thumb = ''; }
          fin({ dur: dur(), thumb: thumb });
        };
        try { el.currentTime = Math.min(0.5, dur() / 2); } catch (e) { fin({ dur: dur() }); }
      };
      el.src = url;
    });
  }
  /** Blob → base64（「data:…;base64,」のあと） */
  function aiB64(blob) {
    return new Promise((ok, ng) => {
      const r = new FileReader();
      r.onload = () => { const t = String(r.result || ''); ok(t.slice(t.indexOf(',') + 1)); };
      r.onerror = () => ng({ message: 'ファイルを読めませんでした' });
      r.readAsDataURL(blob);
    });
  }
  /** 待っているファイルを1つずつ送る */
  async function aiUpNext() {
    if (AI.att.some((a) => a.st === 'up')) return;
    const a = AI.att.find((x) => x.st === 'wait');
    if (!a) { aiCompSync(); return; }
    a.st = 'up'; a.pct = 0; aiAttPaint();
    try {
      a.meta = await aiUpload(a);
      a.st = 'ok'; a.pct = 100; a.src = null; a.blob = null;
    } catch (e) {
      if (a.gone) return;
      a.st = 'err'; a.err = (e && e.message) || '送れませんでした';
      a.fatal = !!(e && /^(ai_file|ai_file_big|ai_file_many|ai_files_off|ai_off|ai_key)$/.test(e.code || '')); // 送り直してもだめなもの
    }
    if (!a.gone) aiAttPaint();
    aiUpNext();
  }
  async function aiUpload(a) {
    const blob = a.blob, size = blob.size, base = { kind: a.kind, mime: a.mime, name: a.name, size: size };
    if (size <= AI_ONE_SHOT) { // 小さいものは1回で
      const data = await aiB64(blob);
      if (a.gone) throw { gone: 1 };
      return (await aiFileApi('aiFileStart', Object.assign({ data: data }, base))).file;
    }
    const s = await aiFileApi('aiFileStart', base);
    let off = 0;
    for (;;) {
      if (a.gone) throw { gone: 1 };
      const data = await aiB64(blob.slice(off, Math.min(size, off + s.chunk)));
      const r = await aiFileApi('aiFileChunk', { up: s.up, off: off, data: data });
      if (r.file) return r.file;
      off = r.off; a.pct = Math.min(99, Math.round(off / size * 100)); aiAttPaint();
    }
  }
  /** 送る（つながらない・時間切れ・混雑は、少し待って2回まで送り直す。同じ分を送り直しても、サーバーが二重にしない） */
  async function aiFileApi(op, payload) {
    for (let k = 0; ; k++) {
      try { return await api(op, payload); } catch (e) {
        if (!(e && (e.busy || /^(network|timeout|busy|ai_file_busy)$/.test(e.code || ''))) || k >= 2) throw e;
        await new Promise((ok) => setTimeout(ok, k ? 5000 : 1500));
      }
    }
  }
  /** 入力欄の上の、付けたファイル（絵か種類・名前・大きさか送っている様子・×） */
  function aiAttHtml(a) {
    const run = a.st === 'up' || a.st === 'wait' || a.st === 'prep';
    const ic = a.kind === 'image' && a.url ? '<img src="' + esc(a.url) + '" alt="">' : a.thumb ? '<img src="' + esc(a.thumb) + '" alt=""><span class="ai-play">' + icon('play') + '</span>' : icon(AI_KIND_ICON[a.kind]);
    const sub = a.st === 'err' ? a.err : a.st === 'prep' ? '準備しています…' : a.st === 'wait' ? '待っています…' : a.st === 'up' ? '送っています…' + (a.pct ? a.pct + '%' : '')
      : AI_KIND[a.kind] + (a.dur ? '・' + aiClock(a.dur * 1000) : '') + '・' + aiSize(a.size);
    return '<li class="ai-att" data-st="' + a.st + '"><span class="ai-att-ic" aria-hidden="true">' + ic + (run ? '<span class="spin"></span>' : '') + '</span>' +
      '<span class="ai-att-t"><b>' + esc(a.name) + '</b><small' + (a.st === 'err' ? ' role="alert"' : '') + '>' + esc(sub) + '</small></span>' +
      (a.st === 'err' && !a.fatal ? '<button type="button" class="ai-att-re" data-act="ai-att-re" data-v="' + a.lid + '">もう一度</button>' : '') +
      '<button type="button" class="ai-att-x" data-act="ai-att-x" data-v="' + a.lid + '" aria-label="' + esc(a.name) + 'を外す">' + icon('x') + '</button>' +
      (a.st === 'up' ? '<i class="ai-att-bar" style="--p:' + (a.pct || 0) + '%"></i>' : '') + '</li>';
  }
  function aiAttPaint() {
    const f = $('#sheet-root .ai-compose');
    if (!f) return;
    const ul = $('.ai-atts', f), note = $('.ai-att-note', f), media = AI.att.some((a) => a.kind === 'image' || a.kind === 'video' || a.kind === 'audio');
    ul.hidden = !AI.att.length;
    ul.innerHTML = AI.att.map(aiAttHtml).join('');
    note.hidden = !media;
    note.textContent = media ? '写真・動画・音声の顔・声・名前は「部員A」にかえられません。入っていないか確かめてから送ってください。' : '';
    aiCompSync();
  }
  function aiAttRemove(lid) {
    const i = AI.att.findIndex((a) => a.lid === lid);
    if (i < 0) return;
    const a = AI.att.splice(i, 1)[0];
    a.gone = true;
    if (a.url) { try { URL.revokeObjectURL(a.url); } catch (e) { /* noop */ } }
    aiAttPaint(); aiUpNext();
    const b = $('#sheet-root .ai-add');
    if (b && !b.hidden) b.focus();
  }
  function aiAttRetry(lid) {
    const a = AI.att.find((x) => x.lid === lid);
    if (!a || a.st !== 'err' || a.fatal) return;
    a.st = 'wait'; a.err = '';
    aiAttPaint(); aiUpNext();
  }
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (!t || !t.matches || !t.matches('#sheet-root .ai-file')) return;
    const fl = Array.from(t.files || []);
    t.value = ''; // 同じファイルをもう一度選べるように
    if (fl.length) aiAddFiles(fl);
  });
  // パソコン：写真などを入力欄に貼り付けても付けられる
  document.addEventListener('paste', (ev) => {
    const t = ev.target;
    if (!t || !t.matches || !t.matches('#sheet-root .ai-compose textarea') || !aiFilesOk() || !ev.clipboardData) return;
    const fl = Array.from(ev.clipboardData.files || []);
    if (!fl.length) return;
    ev.preventDefault();
    aiAddFiles(fl);
  });
  // ---------- 熟考・話して入力（2.32.0-t9） ----------
  function aiThink() {
    AI.deep = !AI.deep;
    aiCompSync();
    toast(AI.deep ? '熟考：深く考えて答えます（時間がかかります。Flash-Lite は使いません）' : '熟考をオフにしました');
  }
  let aiRec = null;
  const AI_MIC_ERR = { 'not-allowed': 'マイクが使えません。ブラウザの設定でマイクを許可してください', 'service-not-allowed': 'この端末では話して入力が使えません',
    'no-speech': '声が聞こえませんでした。もう一度押して話してください', network: '話して入力には通信が必要です', 'audio-capture': 'マイクが見つかりません' };
  function aiMicSync() {
    const b = $('#sheet-root .ai-mic');
    if (!b) return;
    b.setAttribute('aria-pressed', String(!!aiRec)); b.classList.toggle('on', !!aiRec);
    b.setAttribute('aria-label', aiRec ? '話して入力を止める' : '話して入力');
  }
  /** 押すと聞き始め、もう一度押すか、話し終わると止まる。聞いた言葉は入力欄の後ろに足す（送る前に直せる） */
  function aiMic() {
    if (aiRec) { try { aiRec.stop(); } catch (e) { /* noop */ } return; }
    const ta = $('#sheet-root .ai-compose textarea');
    if (!AI_SR || !ta) return;
    const base = ta.value, rec = new AI_SR();
    rec.lang = 'ja-JP'; rec.interimResults = true; rec.continuous = false;
    let fin = '';
    rec.onresult = (ev) => {
      let mid = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) fin += r[0].transcript; else mid += r[0].transcript; }
      ta.value = (base + fin + mid).slice(0, 500); AI.draft = ta.value; aiGrow(ta); aiCompSync();
    };
    rec.onerror = (ev) => { const m = AI_MIC_ERR[ev && ev.error]; if (m) toast(m); };
    rec.onend = () => { if (aiRec === rec) aiRec = null; aiMicSync(); };
    try { rec.start(); aiRec = rec; } catch (e) { aiRec = null; toast('話して入力を始められませんでした'); }
    aiMicSync();
  }
  /** 履歴：同じシートの中で、会話ごと（新しい順・日ごとにまとめる）。2.32.0-t8：さがす・題を変える・消す */
  async function aiHistory() {
    if (AI.sending) return;
    AI.view = 'hist'; AI.threads = null; AI.histErr = ''; AI.thMenu = ''; AI.thRen = ''; AI.thDel = '';
    aiRefresh();
    try {
      const r = await api('aiChats', {});
      S.aiChats = r.items || [];
      AI.used = r.used; AI.lim = r.lim;
      aiThreadsBuild();
    } catch (e) { if (e && e.code === 'relogin') return; AI.histErr = (e && e.message) || '読み込めませんでした。'; AI.threads = []; }
    if (AI.view === 'hist') { aiRefresh(); const sc = $('#sheet-root .ai-scroll'); if (sc) sc.scrollTop = 0; }
  }
  function aiThreadsBuild() {
    const by = {};
    (S.aiChats || []).forEach((x) => { by[x.th] = 1; });
    AI.threads = Object.keys(by).map((k) => aiThItems(k)).sort((a, b) => { const x = a[a.length - 1].at, y = b[b.length - 1].at; return x < y ? 1 : x > y ? -1 : 0; });
  }
  /** 会話1つ分のやりとり（古い順）。サーバーは新しい順に返すので、逆にしてから並べる（同じ秒に入ったものが入れかわらないように：2.32.0-t17） */
  function aiThItems(th) { return (S.aiChats || []).filter((x) => x.th === th).reverse().sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)); }
  function aiHistHtml() {
    if (AI.threads === null) return '<p class="ai-loading"><span class="spin"></span>読み込み中…</p>';
    if (AI.histErr) return '<p class="empty small" role="alert">' + esc(AI.histErr) + '</p>';
    if (!AI.threads.length) return '<div class="ai-none"><span class="ai-mark" aria-hidden="true">' + icon('clock') + '</span><p>まだ会話はありません。</p></div>';
    return '<div class="ai-hist"><label class="ai-hs">' + icon('search') +
      '<input type="search" name="aihq" value="' + esc(AI.hq) + '" placeholder="会話をさがす" aria-label="会話をさがす" enterkeyhint="search" autocomplete="off"></label>' +
      '<div class="ai-hlist">' + aiHistList() + '</div>' +
      '<p class="ai-fine">アプリで見られるのは自分だけです（管理者の画面に出るのは回数だけ）。ただ、部のスプレッドシートを開ける人は記録を見られます。会話を消すと、その記録からも質問と答えが消えます（今日の回数には入ったままです）。</p></div>';
  }
  /** 会話の一覧（さがす言葉があれば、題・質問・答えに入っているものだけ） */
  function aiHistList() {
    const w = AI.hq.trim().toLowerCase();
    const list = w ? AI.threads.filter((t) => (aiThTitle(t) + '\n' + t.map((x) => x.q + '\n' + x.a).join('\n')).toLowerCase().indexOf(w) >= 0) : AI.threads;
    if (!list.length) return '<p class="empty small">「' + esc(AI.hq.trim()) + '」が入った会話はありません。</p>';
    const pad = (n) => (n < 10 ? '0' : '') + n, ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    const now = new Date(), today = ymd(now), yest = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
    let h = w ? '<p class="ai-hcount" role="status">' + list.length + '件</p>' : '', cur = '';
    list.forEach((t) => {
      const d = String(t[t.length - 1].at).slice(0, 10);
      if (d !== cur) {
        h += (cur ? '</ul>' : '') + '<h3>' + (d === today ? '今日' : d === yest ? 'きのう' : mdw(d)) + '</h3><ul class="ai-threads">';
        cur = d;
      }
      h += aiThRow(t);
    });
    return h + '</ul>';
  }
  /** 会話1つ：押すと開く。「…」で「題を変える」「消す」 */
  function aiThRow(t) {
    const th = t[0].th, last = t[t.length - 1], title = aiThTitle(t), ref = (t.find((x) => x.ref) || {}).ref || '';
    if (AI.thRen === th) {
      return '<li class="ai-th"><form data-form="ai-rename" data-v="' + esc(th) + '" class="ai-th-ren">' +
        '<input name="t" maxlength="30" value="' + esc(title.slice(0, 30)) + '" aria-label="会話の題" enterkeyhint="done">' +
        '<div class="ai-th-b"><button type="button" class="btn small" data-act="ai-th-x">やめる</button><button type="submit" class="btn small primary">保存</button></div></form></li>';
    }
    const del = AI.thDel === th ? '<div class="ai-th-del" role="alert"><p>「' + esc(title) + '」を消しますか？ 質問も答えも消えて、元にもどせません（今日の回数はそのままです）。</p>' +
      '<div class="ai-th-b"><button type="button" class="btn small" data-act="ai-th-x">やめる</button><button type="button" class="btn small danger" data-act="ai-th-delok" data-v="' + esc(th) + '">' + icon('trash') + '消す</button></div></div>' : '';
    const menu = AI.thMenu === th && !del ? '<div class="ai-th-acts"><button type="button" class="ai-act" data-act="ai-th-ren" data-v="' + esc(th) + '">' + icon('edit') + '題を変える</button>' +
      '<button type="button" class="ai-act danger" data-act="ai-th-del" data-v="' + esc(th) + '">' + icon('trash') + '消す</button></div>' : '';
    return '<li class="ai-th' + (menu || del ? ' on' : '') + '"><div class="ai-th-row"><button type="button" class="ai-th-open" data-act="ai-thread" data-v="' + esc(th) + '">' +
      '<span class="ai-th-q">' + esc(title) + '</span><span class="ai-th-m">' + icon('spark') + t.length + '回・' + esc(String(last.at).slice(11, 16)) + (ref ? '・' + esc(ref) : '') + '</span></button>' +
      '<button type="button" class="ai-th-more" data-act="ai-th-menu" data-v="' + esc(th) + '" aria-label="この会話の操作" aria-expanded="' + (AI.thMenu === th || AI.thDel === th) + '">' + icon('more') + '</button></div>' +
      menu + del + '</li>';
  }
  /** 一覧だけ書きかえる（さがす欄は作り直さない：入れかけの言葉とキーボードを残す） */
  function aiHistRepaint() {
    const l = $('#sheet-root .ai-hlist');
    if (!l) { aiRefresh(); return; }
    l.innerHTML = aiHistList();
    const ren = $('.ai-th-ren input', l);
    if (ren) { ren.focus(); ren.select(); }
  }
  async function aiThRename(th, title, btn) {
    const t = String(title || '').trim();
    if (!t) { toast('題を入れてください'); return; }
    if (btn) btn.disabled = true;
    try { await api('aiThread', { thread: th, act: 'rename', title: t }); } catch (e) { if (btn) btn.disabled = false; toast((e && e.message) || '題を変えられませんでした'); return; }
    const rows = aiThItems(th);
    rows.forEach((x, k) => { x.title = k ? '' : t; });
    if (AI.th === th) AI.items.forEach((x, k) => { x.title = k ? '' : t; });
    AI.thRen = ''; AI.thMenu = '';
    aiHistRepaint();
    toast('題を変えました');
  }
  async function aiThDelete(th, btn) {
    if (btn) btn.disabled = true;
    try { await api('aiThread', { thread: th, act: 'delete' }); } catch (e) { if (btn) btn.disabled = false; toast((e && e.message) || '消せませんでした'); return; }
    S.aiChats = (S.aiChats || []).filter((x) => x.th !== th);
    aiThreadsBuild();
    if (AI.th === th) { AI.th = ''; AI.items = []; } // いま開いていた会話なら、新しい会話に
    AI.thDel = ''; AI.thMenu = '';
    if (AI.threads.length) aiHistRepaint(); else aiRefresh();
    toast('会話を消しました');
  }
  function aiOpenThread(th) {
    const items = aiThItems(th);
    if (!items.length) return;
    const last = items[items.length - 1];
    AI.items = items.map((x) => Object.assign({}, x)); AI.th = th; AI.edit = -1; AI.editText = null; AI.redoOpen = false; AI.recAsk = -1;
    AI.ref = ''; AI.ctx = ''; AI.view = 'chat'; // 続きでは、種目の説明はもう送らない（前の答えに入っている）。質問に種目名があれば送る
    aiRefresh(); aiScroll('end');
  }
  /** 答えの中の種目名から：種目の画面を開く。上に「AIの会話にもどる」（もどると同じところを見せる） */
  async function aiExOpen(key) {
    const sc = $('#sheet-root .ai-scroll');
    AI.keepTop = sc ? sc.scrollTop : null;
    if (!CAT) await Promise.race([loadCat(), new Promise((r) => setTimeout(r, 1500))]);
    openExEntry(key);
    const b = $('#sheet-root .sheet-b');
    if (b && $('#sheet-root .detail')) b.insertAdjacentHTML('afterbegin', '<button type="button" class="btn small ai-backto" data-act="ai-open">' + icon('back') + 'AIの会話にもどる</button>');
  }
  /** 種目の画面から：その種目の説明（辞典と部で書いた説明から作る。なければ画面に出ている文）を一緒に送る */
  function aiFromEx(key) {
    // 前の質問の答えを待っている間は、その会話を出す（2.32.0-t17：前は、送るボタンも「たとえば」も効かない画面が開いていた）
    if (AI.sending) { openAi(); toast('前の質問に答えているところです。終わってから、もう一度種目の画面で「この種目をAIに聞く」を押してください'); return; }
    const e = key ? exEntryByKey(key) : null, h = $('#sheet-root .sheet-h h2'), d = $('#sheet-root .detail');
    const name = e ? e.name : h ? h.textContent.trim() : '';
    const ctx = (e && aiExText(e)) || (d ? d.innerText.replace(/\n{2,}/g, '\n').slice(0, 2800) : '');
    openAi({ ref: name, ctx: ctx });
  }
  /** 1種目の説明（AIに送る文）：部位・器具・効く筋肉・やり方・ポイント・気をつけること */
  function aiExText(e) {
    const g = e.dict && EXGUIDE ? EXGUIDE[e.dict.id] || null : null, lines = [];
    if (e.parts && e.parts.length) lines.push('部位：' + e.parts.join('・'));
    lines.push('器具：' + (e.gear && e.gear.length ? e.gear.join('・') : 'なし（自重）'));
    if (g) {
      const lv = (n) => MUSCLES.map((m) => m[0]).filter((k) => g.m && g.m[k] === n), main = lv(2), sub = lv(1);
      if (main.length) lines.push('効く筋肉：' + muscleNames(main) + (sub.length ? '（サブ：' + muscleNames(sub) + '）' : ''));
      if (g.s && g.s.length) lines.push('やり方：' + g.s.join(' / '));
      if (g.p && g.p.length) lines.push('ポイント：' + g.p.join(' / '));
      if (g.c && g.c.length) lines.push('気をつけること：' + g.c.join(' / '));
    }
    if (e.points && !(g && e.psrc)) lines.push('部のポイント：' + String(e.points).replace(/\n+/g, ' / '));
    return lines.join('\n').slice(0, 1500);
  }
  /** 質問に出てきた種目（名前か別名。3文字以上・長い名前を先に・重ならないもの）の説明を2つまで。辞典がまだなら送らない */
  function aiExMentioned(q) {
    if (!DICT || !S.data) return [];
    const t = String(q || ''), hits = [];
    exEntries().forEach((e) => {
      [e.name].concat(e.aliases || []).forEach((n) => { const at = n && n.length >= 3 ? t.indexOf(n) : -1; if (at >= 0) hits.push({ e: e, n: n, at: at }); });
    });
    hits.sort((a, b) => b.n.length - a.n.length || a.at - b.at);
    const spans = [], out = [];
    hits.forEach((h) => {
      if (out.length >= 2 || out.some((o) => o.e === h.e) || (AI.ref && h.e.name === AI.ref)) return;
      if (spans.some((u) => h.at < u[1] && u[0] < h.at + h.n.length)) return;
      spans.push([h.at, h.at + h.n.length]); out.push(h);
    });
    return out.map((h) => ({ n: h.e.name, t: aiExText(h.e) }));
  }
  /**
   * 使い方ガイドの要点（AIに送る文）：使い方ガイドの文を、その人の立場の分だけ文字にする（AI_GUIDE_N 字まで。サーバーの AI_GUIDE_MAX と同じ）。開くたびに一度だけ作る
   * 幹部：みんな向け＋幹部向け＋自分の立場向け。管理者はぜんぶ
   */
  const AI_GUIDE_N = 12000;
  function aiGuideText() {
    if (AI.guide != null) return AI.guide;
    let out = '';
    try {
      const m = me(), r = m && m.perm === 'captain' ? 'leader' : (m && m.perm) || '', staff = can('anyStaff');
      const show = (k) => k === 'all' || (staff && (k === 'staff' || k === r || r === 'admin'));
      const toText = (h) => {
        const doc = new DOMParser().parseFromString('<div>' + String(h).replace(/<li\b[^>]*>/gi, '\n・').replace(/<\/(p|h3|h4|li|ol|ul|div|summary)>|<br\s*\/?>/gi, '\n') + '</div>', 'text/html');
        return (doc.body.textContent || '').replace(/[ \t\u00a0]+/g, ' ').replace(/ *\n[ \n]*/g, '\n').trim();
      };
      // 幹部は、自分の立場の使い方を先に（長いと切れるので）
      const secs = helpSections().filter((x) => x && show(x[1]));
      if (staff) secs.sort((a, b) => (a[1] === 'all' ? 1 : 0) - (b[1] === 'all' ? 1 : 0));
      secs.forEach((x) => {
        if (out.length < AI_GUIDE_N) out += '【' + x[2] + '】' + toText(x[4]) + '\n';
      });
    } catch (e) { out = ''; }
    AI.guide = out.slice(0, AI_GUIDE_N).trim();
    return AI.guide;
  }
  // スマホのキーボード：見えている高さに合わせて、シートをキーボードの上にのせる（入力欄が隠れないように）
  let aiVv = false;
  function aiViewportWatch() {
    const vv = window.visualViewport;
    if (vv && !aiVv) {
      aiVv = true;
      const f = () => aiViewport();
      vv.addEventListener('resize', f); vv.addEventListener('scroll', f);
    }
    aiViewport();
  }
  function aiViewport() {
    const sh = $('#sheet-root .sheet.chat'), vv = window.visualViewport;
    if (!sh || !vv) return;
    if (innerWidth >= 560) { sh.style.removeProperty('--kb'); sh.style.removeProperty('--vvh'); return; }
    const z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--zoom')) || 1;
    const kb = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
    // 会話を下まで見ていたら、キーボードが出ても下のまま（会話の前は上から見せるので動かさない）
    const sc = $('.ai-scroll', sh), atEnd = AI.items.length > 0 && AI.view === 'chat' && sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 40;
    sh.style.setProperty('--kb', kb / z + 'px');
    sh.style.setProperty('--vvh', vv.height / z + 'px');
    if (atEnd) sc.scrollTop = sc.scrollHeight;
  }
  document.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t && t.matches && t.matches('#sheet-root .ai-compose textarea')) { AI.draft = t.value; aiGrow(t); aiCompSync(); } // draft：閉じて開いても残す（2.32.0-t17）
    if (t && t.matches && t.matches('#sheet-root .ai-edit textarea')) AI.editText = t.value;
    if (t && t.matches && t.matches('#sheet-root input[name="aihq"]')) { AI.hq = t.value; AI.thMenu = ''; AI.thRen = ''; AI.thDel = ''; const l = $('#sheet-root .ai-hlist'); if (l) l.innerHTML = aiHistList(); }
  });
  // パソコンは Enter で送る（Shift+Enter で改行）。スマホの Enter は改行のまま。日本語の変換中は送らない
  document.addEventListener('keydown', (ev) => {
    const t = ev.target;
    if (ev.key !== 'Enter' || ev.shiftKey || ev.isComposing || ev.keyCode === 229 || !t || !t.matches || !t.matches('#sheet-root .ai-compose textarea')) return;
    if (!(window.matchMedia && matchMedia('(hover: hover) and (pointer: fine)').matches) && !(ev.ctrlKey || ev.metaKey)) return;
    ev.preventDefault();
    aiSend(t.form);
  });

  // ---------- 管理者：AIの設定と、使った回数 ----------
  // 管理者の「モデルごとの、前回の結果」（2.32.0-t17）：Google は、いま使えるかどうかを教えてくれないので、前に聞いたときの結果を出す（前は、上限に来ていても「使える」と出ていた）
  // last：前回（いつ・理由・秒数・Google の言葉。6時間。1日の上限は、戻る時刻まで）・skip：いま飛ばしている（あと何秒）
  function aiStatHtml(x, reset) {
    const l = x.last, st = !l ? 'まだ使っていません' : l.why === 'ok' ? '答えた' : l.why === 'day' ? '今日の上限（' + (reset || '夕方5時ごろ') + 'に戻る）' : AI_WHY_TEXT[l.why] || l.why;
    const sub = l ? [l.at, l.sec != null ? l.sec + '秒' : '', x.skip ? 'あと' + (x.skip.left > 90 ? Math.ceil(x.skip.left / 60) + '分' : x.skip.left + '秒') + 'ほど飛ばす' : '', l.why !== 'ok' && l.msg ? l.msg : ''].filter(Boolean).join('・') : '';
    return '<li><span>' + esc(x.name) + '</span><b>' + esc(st) + '</b>' + (sub ? '<small class="ai-u-msg">' + esc(sub) + '</small>' : '') + '</li>';
  }
  async function aiSettingsOpen() {
    openSheet('AI（Gemini）', '<p class="empty small"><span class="spin"></span>読み込み中…</p>');
    let r;
    try { r = await api('aiSettings', {}); } catch (e) { openSheet('AI（Gemini）', '<p class="empty small" role="alert">' + esc(e.message) + '</p>'); return; }
    if (!$('#sheet-root .sheet')) return;
    const a = r.ai;
    openSheet('AI（Gemini）',
      '<form data-form="aisettings" class="form">' +
      '<p class="lead-line small">部員が「AIに聞く」で使う、Google の Gemini（無料枠）の設定です。お金はかかりません（支払いの設定をしないかぎり）。</p>' +
      '<p class="hint">送るもの：質問と、その人の記録（免除は期間だけ。理由は送りません）・部のメニュー・使い方ガイドの要点（幹部が聞くときは部全体の記録も）。名前は送らず「部員A」などにかえます。無料枠では、送った内容が Google のサービスの改善に使われ、人が読むこともあります。</p>' +
      '<label class="check"><input type="checkbox" name="on"' + (a.on ? ' checked' : '') + '><span>AIに聞くを使えるようにする</span></label>' +
      '<label>APIキー<span class="opt">' + (a.keySet ? '登録済み（…' + esc(a.keyTail) + '）。変えるときだけ貼る' : 'まだ登録していません') + '</span>' +
      '<input type="password" name="key" autocomplete="off" spellcheck="false" placeholder="' + (a.keySet ? '変えないときは空のまま' : 'Google AI Studio で作ったキーを貼る') + '"></label>' +
      '<p class="hint">部のアカウントで Google AI Studio を開き、<b>筋トレアプリ用の新しいプロジェクト</b>でキーを作ってください（会計アプリ・練習休みアプリと分けると、無料枠の上限も分かれます）。キーは画面にも操作履歴にも出しません。</p>' +
      (a.keySet ? '<label class="check"><input type="checkbox" name="clearKey"><span>登録したキーを消す</span></label>' : '') +
      '<label class="check"><input type="checkbox" name="files"' + (a.files !== false ? ' checked' : '') + '><span>ファイル（写真・動画・音声・PDF・テキスト）を付けられるようにする</span></label>' +
      '<p class="hint">付けたファイルは Google に48時間置かれ、AI がそれを見て答えます。写真・動画・音声の顔や声・名前は「部員A」にかえられません（付けるときに注意を出します）。1回3つまで・動画は3分（50MB）まで。</p>' +
      '<div class="two"><label>部員の1日の回数<span class="opt">空なら無制限</span><input type="number" name="perDay" min="1" max="1000" inputmode="numeric" value="' + (a.perDay || '') + '"></label>' +
      '<label>幹部の1日の回数<span class="opt">空なら無制限</span><input type="number" name="staffPerDay" min="1" max="1000" inputmode="numeric" value="' + (a.staffPerDay || '') + '"></label></div>' +
      '<p class="hint">無料枠の上限は部全体で分け合います。1人が使いすぎてほかの人が使えなくなるときは、回数を決めてください。</p>' +
      '<p class="form-err" role="alert" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>' +
      '<div class="ai-usage"><p class="empty small"><span class="spin"></span>使った回数を読み込み中…</p></div>');
    aiUsageLoad();
  }
  async function aiUsageLoad() {
    let u;
    try { u = await api('aiUsage', {}); } catch (e) { const el = $('#sheet-root .ai-usage'); if (el) el.innerHTML = '<p class="empty small" role="alert">' + esc(e.message) + '</p>'; return; }
    const el = $('#sheet-root .ai-usage');
    if (!el) return;
    const days = Object.keys(u.byDay).sort();
    const models = Object.keys(u.byModel);
    el.innerHTML = '<h3>使った回数</h3>' +
      '<p class="ai-u-sum">今日 <b class="num">' + (u.byDay[u.today] || 0) + '</b>回・この7日 <b class="num">' + days.reduce((s, d) => s + u.byDay[d], 0) + '</b>回</p>' +
      '<h4>今日のモデルごと</h4>' + (models.length ? '<ul class="ai-u-list">' + models.map((k) => '<li><span>' + esc(aiModelName(k)) + '</span><b><span class="num">' + u.byModel[k] + '</span>回</b></li>').join('') + '</ul>' : '<p class="empty small">まだ使っていません。</p>') +
      '<h4>モデルごとの、前回の結果（使う順）</h4><ul class="ai-u-list">' + u.models.map((x) => aiStatHtml(x, u.reset)).join('') + '</ul>' +
      '<p class="hint">' + esc(u.hint) + '。Google は残りの回数を教えてくれないので、上限は目安です。</p>' +
      '<h4>人ごと（今日・7日）</h4>' + (u.members.length ? '<ul class="ai-u-list">' + u.members.slice(0, 30).map((x) => '<li><span>' + esc(x.name) + '</span><b class="num">' + x.today + '・' + x.week + '</b></li>').join('') + '</ul>' : '<p class="empty small">まだいません。</p>') +
      '<p class="note">ここで見られるのは回数だけです。質問と答えの中身は、アプリでは本人しか見られません（部のスプレッドシートの「AIとの会話」には残ります。本人が会話を消すと、中身も消えます）。</p>';
  }
  // ===== src/app/30-render.js：全体の描画（render） =====
  // ---------- 全体の描画 ----------
  const NAV = [['home', 'ホーム', 'home'], ['rank', 'ランキング', 'rank'], ['record', '記録', 'check'], ['cal', 'カレンダー', 'cal'], ['menus', 'メニュー', 'menu'], ['members', '部員', 'users']];
  const TITLE = { clips: '動画', home: 'ホーム', rank: 'ランキング', record: '実施記録', cal: 'カレンダー', menus: 'メニュー', members: '部員', member: '部員', settings: '設定', exlist: '種目一覧', logs: '操作履歴', archive: 'これまでのメニュー', help: '使い方', feedback: '要望・不具合' };
  // 長い画面名は、狭いときに区切りの所で2行にする（切れて「これまでの…」にならないように：B-006）
  const TITLE_WRAP = { archive: 'これまでの<wbr>メニュー', feedback: '要望・<wbr>不具合' };
  // 右上の役割（管理者・マネージャーなど）。長い名前（マネージャー）は、幅が足りない画面では隠す（2.32.0：上のバーに自分のアイコン・AI が増えたため。設定の画面には出ている）
  const whoChip = (t) => '<span class="who' + (String(t).length > 4 ? ' long' : '') + '">' + esc(t) + '</span>';
  /** 保存した時刻を「今日 10:36」「11/16 21:05」の形に */
  function savedLabel(ms) {
    const j = new Date(ms + 9 * 3600 * 1000).toISOString();
    return (L.dayOfAt(j.slice(0, 19).replace('T', ' ')) === todaySrv() ? '今日 ' : (+j.slice(5, 7)) + '/' + (+j.slice(8, 10)) + ' ') + j.slice(11, 16);
  }
  function shell(inner) {
    const r = S.route.name, m = me(), hint = m ? null : navHint(); // 確かめている間は、前回の並びのまま（B-011）
    const navOn = r === 'member' ? 'members' : (r === 'logs' || r === 'help' || r === 'feedback') ? 'settings' : r === 'archive' ? 'menus' : r === 'exlist' ? (/^#menus/.test(S.exl.from || '') ? 'menus' : 'home') : r;
    // 自分のページへの入口（2.32.0）：上のバーの自分のアイコン。全員ログイン版はログインした本人（見るだけの人を除く）、前の版は設定で選んだ名前
    const self = selfId();
    const shoot = loginAll() && (m ? !!mePlayer() : !!(hint && hint.player));
    const canRec = m ? can('mark') : !!(hint && (hint.perm === 'admin' || (hint.perm === 'manager' && !loginAll())));
    // 選手は真ん中が「撮る」。記録もつける人（選手でもある管理者・マネージャー）は「記録」も残す（「撮る」を真ん中に）
    const items = shoot ? (canRec ? NAV.slice(0, 2).concat([['record', '記録', 'check'], ['shoot', '撮る', 'cam']], NAV.slice(3)) : NAV.map((n) => (n[0] === 'record' ? ['shoot', '撮る', 'cam'] : n)))
      : NAV.filter((n) => n[0] !== 'record' || canRec);
    return '<header class="top"><a class="brand" href="#home" aria-label="ホーム"><img class="mark" src="crest.webp?v=1" alt="" width="30" height="32"><span class="brand-t"><b>KURFC</b>筋トレ</span></a>' +
      '<span class="top-title">' + (TITLE_WRAP[r] ? '<span class="two">' + TITLE_WRAP[r] + '</span>' : '<span>' + (TITLE[r] || '') + '</span>') + '</span>' +
      '<a class="top-help' + (r === 'help' ? ' on' : '') + '" href="#help" aria-label="使い方ガイド">' + icon('help') + '</a>' +
      (aiOn() ? '<button class="top-ai" data-act="ai-open" aria-label="AIに聞く">' + icon('spark') + '<span>AI</span></button>' : '') +
      (self ? '<a class="top-me' + (r === 'member' && S.route.arg === self ? ' on' : '') + '" href="#member/' + self + '" aria-label="自分のページ"' + (r === 'member' && S.route.arg === self ? ' aria-current="page"' : '') + '>' + (avatar(memberById(self), 'av-sm') || icon('users')) + '</a>' : '') +
      '<a class="top-acct' + (navOn === 'settings' ? ' on' : '') + '" href="#settings" aria-label="設定">' + (m && (STAFF_P[m.perm] || !loginAll()) ? whoChip(permLabel(memberById(m.id) || m)) : hint && hint.who && (STAFF_P[hint.perm] || !loginAll()) ? whoChip(hint.who) : '') + icon('gear') + '</a></header>' +
      '<div class="hoops" aria-hidden="true"></div>' +
      '<nav class="nav n' + items.length + '" aria-label="画面の切り替え">' + items.map((n) =>
        (n[0] === 'shoot' ? '<button class="rec shoot" data-act="cam-open" aria-label="動画を撮る">' + icon(n[2]) + '<span>' + n[1] + '</span></button>' :
        '<a href="#' + n[0] + '" class="' + (navOn === n[0] ? 'on' : '') + (n[0] === 'record' && !shoot ? ' rec' : '') + '"' + (navOn === n[0] ? ' aria-current="page"' : '') + '>' + (navOn === n[0] ? '<i class="nav-ind" aria-hidden="true"></i>' : '') + icon(n[2]) + '<span>' + n[1] + '</span></a>')).join('') +
      '<a href="#settings" class="nav-set ' + (navOn === 'settings' ? 'on' : '') + '">' + (navOn === 'settings' ? '<i class="nav-ind" aria-hidden="true"></i>' : '') + icon('gear') + '<span>設定</span></a></nav>' +
      (S.stale && S.loading ? '<div class="refreshing" role="status"><span class="rf-bar" aria-hidden="true"></span><span class="rf-t">' + (S.data && S.data.savedAt ? '前回 ' + savedLabel(S.data.savedAt) + ' の情報・' : '') + '更新中…</span></div>' : '') +
      '<main class="main view-' + r + '" id="main">' +
      (S.loadError ? '<div class="banner err">' + esc(S.loadError) + '<button class="btn small" data-act="reload">再読み込み</button></div>' : '') +
      draftBanner() + queueBanner() +
      inner + '</main>';
  }
  /** ホームの数字を 0 から数え上げる（画面に入ったときだけ） */
  function countUp() {
    if (reduceMotion()) return;
    $$('.board .num[data-count]').forEach((el, i) => {
      const to = +el.dataset.count;
      if (!(to > 0)) return;
      const t0 = performance.now() + i * 60, dur = 760;
      const step = (t) => {
        if (!el.isConnected) return;
        const k = Math.max(0, Math.min(1, (t - t0) / dur));
        el.textContent = Math.round(to * (1 - Math.pow(1 - k, 4)));
        if (k < 1) requestAnimationFrame(step);
      };
      el.textContent = '0';
      requestAnimationFrame(step);
    });
  }
  /** 区切りボタンの「選んでいる印」と下のタブの印に名前を付け、切り替えで滑って移るようにする */
  function clearMorphs() { $$('.seg button').forEach((b) => { if (b.style.viewTransitionName) b.style.viewTransitionName = ''; }); }
  function nameMorphs() {
    if (!document.startViewTransition) return;
    clearMorphs();
    // 画面ごとに名前を変える（別の画面の区切りボタンへ飛んでいかないように）
    const r = S.route.name.replace(/[^a-z]/g, '');
    $$('.seg').forEach((s, i) => { const on = $('[aria-pressed="true"]', s); if (on) on.style.viewTransitionName = 'seg-' + r + '-' + i; });
  }
  // ---- 裏で届いた情報での描き直し（2.34.0） ----
  // 画面を作り直すと、文字を打っている欄も作り直される（続きの文字が入らない・変換が途中で決まる・入れかけの暗証番号が消える）。
  // 押した操作の結果は render()。頼んでいないのに届いた情報（読み込みの返事・通知・電波の回復など）は renderBg() で、打ち終わるまで待つ
  let bgDraw = 0, typedAt = 0, shownKind = '';
  /** 画面の種類。ログイン切れなどで変わるときは、打っている途中でも待たない */
  const screenKind = () => (installGateOn() ? 'install' : !S.data ? 'boot' : S.data.locked ? 'locked' : S.data.needLogin ? 'login' : S.data.pinGate ? 'pin' : 'app');
  const isField = (el) => !!(el && el.matches && el.matches('input, textarea, select') && !/^(checkbox|radio|button|submit)$/.test(el.type));
  /** 画面の欄に入れている途中か（最後に打ってから30秒まで。暗証番号は、入れかけがある間ずっと） */
  function typing() {
    const app = $('#app'), a = document.activeElement;
    return (isField(a) && app.contains(a) && Date.now() - typedAt < 30000) || $$('input[type="password"]', app).some((x) => x.value);
  }
  function renderBg() {
    clearTimeout(bgDraw); bgDraw = 0;
    if (shownKind !== screenKind() || !typing()) { render(); return; }
    bgDraw = setTimeout(renderBg, 3000);
  }
  ['focusin', 'input', 'compositionupdate'].forEach((k) => document.addEventListener(k, (e) => { if (isField(e.target)) typedAt = Date.now(); }));
  // 欄から離れた：少し待ってから（すぐ作り直すと、いま押したボタンが消えて効かない）
  document.addEventListener('focusout', () => { if (bgDraw) { clearTimeout(bgDraw); bgDraw = setTimeout(renderBg, 400); } });
  function render() {
    clearTimeout(bgDraw); bgDraw = 0; shownKind = screenKind();
    const app = $('#app');
    if (installGateOn()) { app.innerHTML = installGateView(); document.title = 'ホーム画面に追加｜KURFC 筋トレ'; return; }
    if (!S.data) {
      app.innerHTML = '<div class="boot"><img class="boot-crest" src="crest.webp?v=1" alt="" width="84" height="90"><span class="boot-hoops" aria-hidden="true"></span><p>' + (S.loadError ? esc(S.loadError) : '読み込み中…') + '</p>' +
        (S.loadError ? '<button class="btn primary" data-act="reload">もう一度読み込む</button>' : '') + '</div>';
      return;
    }
    if (S.data.locked) { app.innerHTML = lockedView(); return; }
    if (S.data.needLogin) { app.innerHTML = loginView(); document.title = 'ログイン｜KURFC 筋トレ'; return; }
    if (S.data.pinGate) { // 最初の暗証番号のまま：変えるまでほかの画面は出さない（D-002）
      app.innerHTML = '<div class="boot pin-gate"><img class="boot-crest" src="crest.webp?v=1" alt="" width="84" height="90"><p>最初の暗証番号のままです。<br>自分だけが知っている暗証番号に変えると使えるようになります。</p>' +
        '<button class="btn primary" data-act="pin-gate">暗証番号を変更</button><button class="btn" data-act="logout">ログアウト</button></div>';
      document.title = '暗証番号の変更｜KURFC 筋トレ';
      if (!$('#sheet-root form[data-form="pin"]')) openPinChange(true, pendingOldPin);
      return;
    }
    const r = S.route;
    const fn = { clips: vClips, home: vHome, rank: vRank, cal: vCal, menus: vMenus, members: vMembers, record: vRecord, settings: vSettings, logs: vLogs, archive: vArchive, help: vHelp, feedback: vFeedback, exlist: vExList };
    app.innerHTML = shell(r.name === 'member' ? vMember(r.arg) : (fn[r.name] || vHome)());
    document.title = (TITLE[r.name] ? TITLE[r.name] + '｜' : '') + 'KURFC 筋トレ';
    const entering = S.enter !== false;
    S.enter = false;
    if (entering) {
      const main = $('#main');
      if (main && !reduceMotion()) { main.classList.add('enter'); setTimeout(() => main.classList.remove('enter'), 1200); }
      if (r.name === 'home') countUp();
    }
    if (S.celebrate && r.name === 'home') {
      const c = S.celebrate; S.celebrate = null; store.set(c.key, 1);
      setTimeout(() => { if (S.route.name === 'home') { confetti(); toast(c.text + ' 🎉'); } }, 500);
    }
    S.celebrate = null;
    if (TOUR) requestAnimationFrame(tourPlace);
    setTimeout(wantThumbs, 0);
    if ((r.name === 'help' || r.name === 'settings') && r.arg) {
      const el = document.getElementById(r.name === 'help' ? 'h-' + r.arg : r.arg);
      if (el) setTimeout(() => el.scrollIntoView({ block: 'start', behavior: reduceMotion() ? 'auto' : 'smooth' }), 60);
    }
    if (r.name === 'home' || r.name === 'rank' || r.name === 'cal') {
      const p = curPeriod(), pv = L.prevPeriod(S.kind, p.from);
      ensureRange(r.name === 'home' ? pv.from : p.from, p.to > S.data.today ? S.data.today : p.to);
    } else if (r.name === 'member' && S.memberMonth) ensureRange(S.memberMonth, S.memberMonth);
    if (r.name === 'member' && memberById(r.arg) && memberById(r.arg).player) loadHistory(r.arg);
    else if (r.name === 'record' && S.rec.date) ensureRange(S.rec.date, S.rec.date);
    if (me() && me().mustChange && !$('#sheet-root form[data-form="pin"]')) openPinChange(true, pendingOldPin);
    const wrap = $('.matrix-wrap'), th = wrap && $('thead th.today', wrap);
    if (th) wrap.scrollLeft = Math.max(0, th.offsetLeft - wrap.clientWidth + th.offsetWidth + 48);
    aiSpotKeep(); // AIの「画面の案内」で光らせている所（描き直しても光らせたまま：2.32.0-t11）
  }

  // ===== src/app/40-clips.js：全員ログイン版：アイコン・撮る・送る・動画の一覧と再生 =====
  // ======================= setlog（v3・テスト環境だけ）：全員ログイン・アプリの中で撮る2秒の動画 =======================
  const gated = () => installGateOn() || !!(S.data && (S.data.locked || S.data.needLogin));
  const loginAll = () => !!(S.data && (S.data.loginAll || S.data.needLogin));
  /** その日、その人の動画（取り消されていない・まだ消えていない）があるか。あれば「実施した」は動画でついたもの（外すのは動画の取り消しから） */
  // state の動画は最近7日分。それより前の日は、サーバーが付けた印（clipDays：動画でついた「実施した」がある部員と日）で見る（2.31.1）
  const liveClip = (mid, date) => loginAll() && (date < clipWin() ? (S.data.clipDays || []).indexOf(mid + '|' + date) >= 0
    : (S.data.clips || []).some((c) => c.m === mid && c.d === date && c.st === 'ok' && !c.gone && !c.local));
  const mePlayer = () => { const m = me(); if (!m || !S.data.members) return null; const x = S.data.members.find((y) => y.id === m.id); return x && x.player && x.active ? x : null; };

  // ---------- アイコン（一人一人が決める。絵文字と背景の色、または写真） ----------
  // 部員の ic：「e:色:絵文字」か「p:版」。写真は op icons でまとめて取り、端末に版ごとにしまう（localStorage の icons）
  const ICON_COLORS = ['#8c1d2f', '#1b1b1b', '#1f3a68', '#2b7bb9', '#1f7a4d', '#b8860b', '#c2185b', '#6b7280'];
  const ICON_EMOJIS = ['🔥', '💪', '🏉', '⚡', '🌟', '😎', '🦁', '🐯', '🐻', '🐺', '🦍', '🦅', '🐉', '🦈', '🐗', '🐂', '🥩', '🍙', '👊', '🛡️', '⚔️', '🎯', '🚀', '👑', '💯', '🌊', '🌸', '🍀', '☀️', '🌙', '🎸', '🐶'];
  S.icons = store.get('icons', {});
  // 写真のデータ（base64）は形を確かめてから画面に入れる（細工した文字で画面の中にスクリプトを入れられないように）
  const b64ok = (s) => typeof s === 'string' && s.length > 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(s);
  let iconWant = null;
  const iconsOn = () => !!(S.data && S.data.loginAll);
  function iconPhoto(m) {
    const c = S.icons[m.id];
    if (c && c.v === m.ic) return b64ok(c.d) ? c.d : '';
    if (!iconWant) { iconWant = new Set(); setTimeout(fetchIcons, 0); }
    iconWant.add(m.id);
    return '';
  }
  async function fetchIcons() {
    const ids = [...(iconWant || [])]; iconWant = null;
    if (!ids.length) return;
    try {
      const r = await api('icons', { ids: ids });
      ids.forEach((id) => { const m = memberById(id); const d = r.icons && r.icons[id]; S.icons[id] = { v: (r.vers && r.vers[id]) || (m && m.ic) || '', d: b64ok(d) ? d : '' }; });
      saveIcons();
      if (!$('#cam-root .cam')) render();
    } catch (e) { /* 次に開いたときにもう一度 */ }
  }
  function saveIcons() {
    const keep = {};
    (S.data.members || []).forEach((m) => { if (m.ic && m.ic.slice(0, 2) === 'p:' && S.icons[m.id] && S.icons[m.id].v === m.ic) keep[m.id] = S.icons[m.id]; });
    S.icons = keep;
    store.set('icons', keep);
  }
  const iconInitial = (name) => Array.from(String(name || '').trim())[0] || '？';
  /** 部員のアイコン。cls：av-xs（20px）・av-sm（28px）・av-md（36px）・av-lg（72px）・av-badge（ジャージの上） */
  function avatar(m, cls) {
    if (!m || !iconsOn()) return '';
    const c = 'av' + (cls ? ' ' + cls : ''), ic = m.ic || '';
    if (ic.slice(0, 2) === 'p:') {
      const d = iconPhoto(m);
      if (b64ok(d)) return '<img class="' + c + '" src="data:image/jpeg;base64,' + d + '" alt="" loading="lazy" decoding="async">';
    }
    if (ic.slice(0, 2) === 'e:') {
      const i = ic.indexOf(':', 2), col = ic.slice(2, i), em = ic.slice(i + 1);
      if (ICON_COLORS.indexOf(col) >= 0) return '<span class="' + c + ' av-e" style="--av:' + col + '" aria-hidden="true">' + esc(em) + '</span>';
    }
    return '<span class="' + c + ' av-i" aria-hidden="true">' + esc(iconInitial(m.name)) + '</span>';
  }
  const avatarOf = (id, cls) => avatar(memberById(id), cls);
  // 自分のアイコンを決めるシート
  function iconEditInit(m) {
    const ic = m.ic || '', isE = ic.slice(0, 2) === 'e:', i = isE ? ic.indexOf(':', 2) : -1;
    S.iced = { kind: ic.slice(0, 2) === 'p:' ? 'p' : 'e', emoji: isE ? ic.slice(i + 1) : '🔥', color: isE ? ic.slice(2, i) : ICON_COLORS[0], img: null, zoom: 1, x: 0, y: 0, had: !!ic };
  }
  function openIconEditor() {
    const m = me() && memberById(me().id);
    if (!m) return;
    iconEditInit(m);
    openSheet('自分のアイコン', iconEditorHtml());
    iconEditorWire();
  }
  /** アイコンを決める画面が入っている所（ふだんはシート、はじめの設定では紹介の枠） */
  const iceRoot = () => (SETUP ? $('#guide-root .setup-b') : $('#sheet-root .sheet-b'));
  function iconEditorHtml() {
    const E = S.iced, m = memberById(me().id);
    const prev = E.kind === 'e' ? '<span class="av av-xl av-e" style="--av:' + E.color + '">' + esc(E.emoji) + '</span>' :
      E.img ? '<canvas class="ice-crop" id="ice-crop" width="256" height="256" aria-label="写真の位置と大きさ（指で動かせます）"></canvas>' : avatar(m, 'av-xl');
    return '<div class="ice"><div class="ice-prev">' + prev + '</div>' +
      '<div class="seg ice-tabs" role="group" aria-label="アイコンの種類"><button data-act="ice-kind" data-v="e" aria-pressed="' + (E.kind === 'e') + '">絵文字</button><button data-act="ice-kind" data-v="p" aria-pressed="' + (E.kind === 'p') + '">写真</button></div>' +
      (E.kind === 'e' ?
        '<p class="ice-h">絵文字</p><div class="ice-emojis">' + ICON_EMOJIS.map((x) => '<button class="ice-em' + (x === E.emoji ? ' on' : '') + '" data-act="ice-emoji" data-v="' + esc(x) + '" aria-pressed="' + (x === E.emoji) + '">' + esc(x) + '</button>').join('') + '</div>' +
        '<label class="ice-other">ほかの絵文字<input id="ice-other" maxlength="8" inputmode="text" autocomplete="off" placeholder="キーボードの絵文字を1つ" value="' + (ICON_EMOJIS.indexOf(E.emoji) < 0 ? esc(E.emoji) : '') + '"></label>' +
        '<p class="ice-h">背景の色</p><div class="ice-colors">' + ICON_COLORS.map((c) => '<button class="ice-col' + (c === E.color ? ' on' : '') + '" style="--av:' + c + '" data-act="ice-color" data-v="' + c + '" aria-label="色 ' + c + '" aria-pressed="' + (c === E.color) + '"></button>').join('') + '</div>' :
        '<div class="ice-photo-btns"><label class="btn">' + icon('cam') + '写真を撮る<input type="file" accept="image/*" capture="user" id="ice-cam" hidden></label>' +
        '<label class="btn">アルバムから選ぶ<input type="file" accept="image/*" id="ice-file" hidden></label></div>' +
        (E.img ? '<label class="ice-zoom">大きさ<input type="range" id="ice-zoom" min="1" max="3" step="0.01" value="' + E.zoom + '"></label><p class="hint">写真を指で動かして、丸の中に顔を合わせてください。</p>' :
          '<p class="hint">顔が写った写真がおすすめです。丸く切り抜いて使います。部のみんなが見るので、自分の写真か、人に見せてよいものにしてください。</p>')) +
      '<p class="form-err" id="ice-err" role="alert" hidden></p>' +
      '<div class="actions">' + (SETUP ? '<button class="btn" data-act="setup-next">あとで</button>' : E.had ? '<button class="btn" data-act="ice-clear">アイコンを外す</button>' : '') +
      '<button class="btn primary" data-act="ice-save"' + (E.kind === 'p' && !E.img ? ' disabled' : '') + '>これにする</button></div></div>';
  }
  function iconEditorRedraw() {
    const b = iceRoot();
    if (!b || !S.iced) return;
    b.innerHTML = iconEditorHtml();
    iconEditorWire();
  }
  function iconEditorWire() {
    const E = S.iced;
    const other = $('#ice-other');
    if (other) other.addEventListener('input', () => {
      const v = Array.from(other.value.trim()).slice(0, 4).join('');
      if (!v || /^[\x20-\x7e]+$/.test(v)) return;
      E.emoji = v;
      const rt = iceRoot(), pv = rt && $('.ice-prev .av', rt); if (pv) pv.textContent = v;
      if (rt) rt.querySelectorAll('.ice-em.on').forEach((x) => { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); });
    });
    ['ice-cam', 'ice-file'].forEach((idn) => {
      const f = $('#' + idn);
      if (f) f.addEventListener('change', () => { if (f.files && f.files[0]) iconLoadPhoto(f.files[0]); });
    });
    const z = $('#ice-zoom');
    if (z) z.addEventListener('input', () => { E.zoom = Number(z.value) || 1; iconClamp(); iconDrawCrop(); });
    const cv = $('#ice-crop');
    if (cv && E.img) {
      iconDrawCrop();
      let drag = null;
      cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, ox: E.x, oy: E.y, k: 256 / cv.getBoundingClientRect().width }; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', (e) => { if (!drag) return; E.x = drag.ox + (e.clientX - drag.x) * drag.k; E.y = drag.oy + (e.clientY - drag.y) * drag.k; iconClamp(); iconDrawCrop(); });
      const end = () => { drag = null; };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    }
  }
  function iconLoadPhoto(file) {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { S.iced.img = img; S.iced.zoom = 1; S.iced.x = 0; S.iced.y = 0; iconEditorRedraw(); };
    img.onerror = () => { URL.revokeObjectURL(url); const e = $('#ice-err'); if (e) { e.hidden = false; e.textContent = 'この写真は読み込めませんでした。別の写真を選んでください。'; } };
    img.src = url;
  }
  // 写真は丸の中を必ずうめる（すき間ができない範囲でだけ動かせる）
  function iconScale() { const E = S.iced; return Math.max(256 / E.img.naturalWidth, 256 / E.img.naturalHeight) * E.zoom; }
  function iconClamp() {
    const E = S.iced, k = iconScale(), mx = Math.max(0, (E.img.naturalWidth * k - 256) / 2), my = Math.max(0, (E.img.naturalHeight * k - 256) / 2);
    E.x = Math.max(-mx, Math.min(mx, E.x)); E.y = Math.max(-my, Math.min(my, E.y));
  }
  function iconDraw(ctx, size) {
    const E = S.iced, k = iconScale() * size / 256, w = E.img.naturalWidth * k, h = E.img.naturalHeight * k;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
    ctx.drawImage(E.img, size / 2 - w / 2 + E.x * size / 256, size / 2 - h / 2 + E.y * size / 256, w, h);
  }
  function iconDrawCrop() { const cv = $('#ice-crop'); if (cv && S.iced.img) iconDraw(cv.getContext('2d'), 256); }
  async function iconSave(btn, clear) {
    const E = S.iced, m = memberById(me().id);
    const err = (t) => { const e = $('#ice-err'); if (e) { e.hidden = false; e.textContent = t; } };
    let req;
    if (clear) req = { kind: '' };
    else if (E.kind === 'e') req = { kind: 'e', emoji: E.emoji, color: E.color };
    else {
      if (!E.img) return err('写真を選んでください。');
      const c = document.createElement('canvas'); c.width = 128; c.height = 128;
      iconDraw(c.getContext('2d'), 128);
      req = { kind: 'p', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] || '' };
    }
    await busy(btn, async () => {
      try {
        const r = await api('setIcon', req);
        m.ic = r.ic || '';
        if (b64ok(r.data)) S.icons[m.id] = { v: r.ic, d: r.data };
        saveIcons();
        if (E.img && E.img.src) URL.revokeObjectURL(E.img.src);
        S.iced = null;
        if (SETUP) { render(); toast('アイコンを決めました'); setupGo(1); return; }
        closeSheet(); render();
        toast(clear ? 'アイコンを外しました' : 'アイコンを変えました');
      } catch (e) { err(e.message); }
    });
  }
  const GRADE_ORDER = ['4年', '3年', '2年', '1年', 'M2', 'M1'];
  /** ログインの画面（ログインしていない人に出すのはこれだけ） */
  function loginView() {
    const d = S.data, ppl = d.people || [], guests = d.guests || [];
    const tab = S.loginTab || 'member';
    const list = tab === 'guest' ? guests : ppl;
    const sel = list.find((x) => x.id === S.loginId) || null;
    const groups = {};
    ppl.forEach((p) => { (groups[p.grade || 'その他'] = groups[p.grade || 'その他'] || []).push(p); });
    const order = GRADE_ORDER.filter((g) => groups[g]).concat(Object.keys(groups).filter((g) => GRADE_ORDER.indexOf(g) < 0));
    const opts = tab === 'guest'
      ? guests.map((g) => '<option value="' + esc(g.id) + '"' + (sel && sel.id === g.id ? ' selected' : '') + '>' + esc(g.name) + '</option>').join('')
      : order.map((g) => '<optgroup label="' + esc(g) + '">' + groups[g].map((p) => '<option value="' + esc(p.id) + '"' + (sel && sel.id === p.id ? ' selected' : '') + '>' + esc(p.name) + (p.reg ? '' : '（未登録）') + '</option>').join('') + '</optgroup>').join('');
    let form = '';
    if (sel && (tab === 'guest' || sel.reg)) {
      form = '<form data-form="mlogin" class="form"><input type="hidden" name="memberId" value="' + esc(sel.id) + '">' +
        '<label>暗証番号<input type="password" name="pin" autocomplete="current-password" required autofocus></label>' +
        '<p class="form-err" role="alert" hidden></p><button class="btn primary wide" type="submit">ログイン</button></form>' +
        '<p class="hint">' + (tab === 'guest' ? '暗証番号を忘れたら、管理者に出し直してもらってください。' : sel.admin ? '暗証番号を忘れたら<button type="button" class="linkbtn inline" data-act="pinreq-open">出し直しを頼む</button>' : '暗証番号を忘れたら、管理者に「登録を消して」と頼んでください。もう一度登録できます。') + '</p>';
    } else if (sel && sel.admin) { // 管理者だけは、ほかの管理者が出した暗証番号で（マネージャー・主将・副主将は選手と同じく自分で登録）
      form = '<p class="lead-line small">管理者は、ほかの管理者からもらった暗証番号でログインします。まだもらっていなければ、管理者に頼んでください。</p>';
    } else if (sel) {
      form = '<form data-form="register" class="form"><input type="hidden" name="memberId" value="' + esc(sel.id) + '">' +
        '<p class="lead-line small"><b>' + esc(sel.name) + '</b> さん、はじめての登録です。自分だけが知っている暗証番号を決めてください。次からはこの暗証番号でログインします。</p>' +
        '<label>暗証番号<span class="opt">半角6文字以上（123456 のような番号は不可）</span><input type="password" name="pin" autocomplete="new-password" minlength="6" required autofocus></label>' +
        '<label>もう一度<input type="password" name="pin2" autocomplete="new-password" minlength="6" required></label>' +
        '<p class="form-err" role="alert" hidden></p><button class="btn primary wide" type="submit">登録してはじめる</button>' +
        '<p class="hint">自分の名前で登録してください。ほかの人の名前で登録すると、管理者が消します。</p></form>';
    }
    return '<div class="gate login-gate"><div class="boot-mark" aria-hidden="true">' + jersey({ num: '', front: true }) + '</div><h1>KURFC 筋トレ</h1>' +
      (isTestSite() ? '<p class="test-tag">テスト環境</p>' : '') +
      (guests.length ? '<div class="seg" role="group" aria-label="ログインする人">' +
        '<button data-act="login-tab" data-v="member" aria-pressed="' + (tab !== 'guest') + '">部員・幹部</button>' +
        '<button data-act="login-tab" data-v="guest" aria-pressed="' + (tab === 'guest') + '">見るだけの人</button></div>' : '') +
      '<label class="form login-name">名前<select data-act-change="login-pick"><option value="">' + (tab === 'guest' ? '選んでください' : '自分の名前を選んでください') + '</option>' + opts + '</select></label>' +
      form +
      (S.loginErr ? '<p class="form-err">' + esc(S.loginErr) + '</p>' : '') + '</div>';
  }
  function isTestSite() { return (window.KINTORE_STORE || '') === 'kintoreTest'; }
  /** スマホでブラウザのまま開いたとき：ホーム画面に追加してもらう画面（ここから先へは進めない） */
  function installGateView() {
    const ios = isIOS(), name = isTestSite() ? '筋トレ試' : '筋トレ';
    let body;
    if (PWA.installed) {
      body = '<p class="okline">' + icon('check') + '追加できました。</p><p class="lead-line">ホーム画面の<b>「' + name + '」のアイコン</b>から開いてください。このページは閉じてかまいません。</p>';
    } else if (inAppBrowser()) {
      body = '<p class="lead-line">LINE などのアプリの中では追加できません。' + (ios ? '右下の ' + kbd('…') + ' や ' + kbd('⤴') + ' から <b>「Safariで開く」</b>' : '右上の ' + kbd('⋮') + ' から <b>「ブラウザで開く」</b>（Chrome）') + 'を押して、もう一度このページを開いてください。</p>';
    } else if (ios) {
      body = '<ol class="steps">' +
        '<li>このページを <b>Safari</b> で開く（ほかのアプリの中なら「Safariで開く」）</li>' +
        '<li>画面の下（iPad は上）の <b>共有ボタン</b> ' + kbd(icon('share')) + ' を押す</li>' +
        '<li>下へ動かして <b>「ホーム画面に追加」</b>（なければいちばん下の「アクションを編集」から）</li>' +
        '<li>右上の <b>「追加」</b> → ホーム画面の <b>「' + name + '」</b> のアイコンから開く</li></ol>' +
        '<p class="hint">ホーム画面のアプリは Safari と別なので、ログインはアイコンから開いたほうでしてください。</p>';
    } else {
      body = (PWA.prompt ? '<div class="toolbar"><button class="btn primary wide" data-act="pwa-install">' + icon('plus') + 'ホーム画面に追加</button></div><p class="hint">押したら「インストール」（または「追加」）→ ホーム画面の「' + name + '」のアイコンから開いてください。</p>' : '') +
        '<ol class="steps">' +
        '<li>このページを <b>Chrome</b> で開く</li>' +
        '<li>右上の ' + kbd(icon('dots')) + ' を押す</li>' +
        '<li><b>「ホーム画面に追加」</b>または<b>「アプリをインストール」</b> → 「インストール」</li>' +
        '<li>ホーム画面の <b>「' + name + '」</b> のアイコンから開く</li></ol>' +
        '<p class="hint">もう追加してある人は、ホーム画面のアイコンから開いてください。</p>';
    }
    return '<div class="gate install-gate"><img class="boot-crest" src="crest.webp?v=1" alt="" width="72" height="77"><h1>ホーム画面に追加して使います</h1>' +
      (isTestSite() ? '<p class="test-tag">テスト環境</p>' : '') +
      '<p class="lead-line">このアプリは、スマホの<b>ホーム画面に追加したアイコン</b>から使います。通知が届き、ログインもそのまま残ります。</p>' +
      body + '</div>';
  }

  // ---- 撮る（アプリの中のカメラだけ。音なし2秒。日時と今日の数字を動画に入れる） ----
  const CAM = { stream: null, facing: 'environment', raf: 0, rec: null, blob: null, url: '', thumb: '', at: '', mime: '', busy: false, idle: 0, keepUntil: 0 };
  const CLIP_SEC = 2;
  const CLIP_KEEP = 90; // 動画は3か月で消える（サーバーの CLIP_KEEP_DAYS と同じ）
  // 画質。縦3:横4（スマホのカメラ（4:3）をほぼ切らずに使える）。使うのは std（720×960・30fps・1.5Mbps・約400KB）に決めた。ほかは見比べたときの記録として残す
  const CLIP_Q = {
    xlo: { w: 480, h: 640, bps: 500000, cam: [1280, 960], label: 'かなり軽く', spec: '480×640・0.5Mbps' },
    lo: { w: 540, h: 720, bps: 800000, cam: [1280, 960], label: '軽く', spec: '540×720・0.8Mbps' },
    lo1: { w: 720, h: 960, bps: 1000000, cam: [1280, 960], label: '少し軽く', spec: '720×960・1.0Mbps' },
    std: { w: 720, h: 960, bps: 1500000, cam: [1280, 960], label: '今のまま', spec: '720×960・1.5Mbps' },
    hi: { w: 720, h: 960, bps: 2500000, cam: [1280, 960], label: 'ビットレートだけ上げる', spec: '720×960・2.5Mbps' },
    fhd: { w: 1080, h: 1440, bps: 3500000, cam: [1920, 1440], label: '1080p', spec: '1080×1440・3.5Mbps' }
  };
  const clipQ = () => 'std'; // 見比べた結果、「今のまま」（720×960・1.5Mbps）に決めた（2026-11-18）。ほかは比べたときの記録として残す
  let CW = 720, CH = 960, CU = 2, CLIP_BPS = 1500000, CAM_IDEAL = [1280, 960]; // CU：文字や帯は幅360のつもりで描いて、この倍率で大きくする
  function applyClipQ() { const q = CLIP_Q[clipQ()]; CW = q.w; CH = q.h; CU = CW / 360; CLIP_BPS = q.bps; CAM_IDEAL = q.cam; }
  function pickMime() {
    if (typeof MediaRecorder === 'undefined') return '';
    const list = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    for (const t of list) { try { if (MediaRecorder.isTypeSupported(t)) return t; } catch (e) { /* 次へ */ } }
    return '';
  }
  const jstStamp = () => new Date(nowSrv() + 9 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19); // サーバーの時計で（D-013）
  async function openCamera() {
    if (!me() && (navHint() || {}).player) { // だれかを、まだ確かめていない（前の版から切りかわった直後など。ふだんは前回の「わたし」で開ける）
      toast(S.loading ? '読み込んでいます。少し待ってから、もう一度押してください' : 'つながらないため、まだ撮れません。電波のよい所で「再読み込み」を押してください', S.loading ? '' : 'err'); return;
    }
    if (!mePlayer()) { toast('動画を出せるのは選手だけです', 'err'); return; }
    if (dayTaken(S.data.today)) { toast(clipDayLabel(S.data.today) + 'の1本はもう出しました。動画は1日1本です'); return; } // 正しい状態なので、エラーの赤ではなくふつうの知らせ（B-008） // 2.31.0
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !pickMime()) {
      toast('このブラウザでは撮影できません。iPhone は Safari、Android は Chrome を最新にして開いてください', 'err'); return;
    }
    camMeterStop();
    applyClipQ();
    CAM.blob = null; CAM.thumb = ''; CAM.at = '';
    // 撮っている間にサーバーを起こしておく（ログインの確認も済ませておく）→「送る」が速くなる
    api('ping').catch(() => {});
    // カメラを開いている間は、20秒ごとにサーバーを起こしておく（接続と起動を保つ）
    // ただし、画面に出ているときだけ・開いて（最後に操作して）から3分まで（放っておかれたまま通信し続けない：2.28.1）
    clearInterval(CAM.keep);
    CAM.keepUntil = Date.now() + CAM_KEEP_MS;
    CAM.keep = setInterval(() => {
      if (!$('#cam-root .cam')) { clearInterval(CAM.keep); return; }
      if (document.visibilityState === 'visible' && Date.now() < CAM.keepUntil) api('ping').catch(() => {});
    }, 20000);
    $('#cam-root').innerHTML = camHtml();
    document.body.classList.add('cam-open');
    camWait();
    await camStart();
  }
  // ---------- 開いてすぐカメラを開いたとき（2.34.0）：サーバーの返事が、あとから届く ----------
  /** 新しい情報が届いた：今日の数字を待っていたら、撮れるようにする。ほかの端末でもう今日の1本を出していたら、知らせて閉じる */
  function camReady() {
    if (!$('#cam-root .cam') || CAM.busy || CAM.blob || CAM.meter) return;
    if (dayTaken(S.data.today)) { camClose(); toast(clipDayLabel(S.data.today) + 'の1本はもう出しました。動画は1日1本です'); return; }
    if (S.data.clipCode && $('#cam-bottom [data-wait]')) $('#cam-bottom').innerHTML = camButtons('ready');
  }
  /** 今日の数字がまだない（日付が変わって最初の起動・電波がない所で開いた）：読みに行く。届けば camReady が撮れるようにする。だめなら「もう一度」を出す。
   *  前の日の数字のまま撮ると、サーバーに断られて動画が消えるので、届くまで撮らせない */
  let camWaiting = false;
  async function camWait() {
    if (camWaiting || !S.data || S.data.clipCode || !$('#cam-root .cam')) return;
    const draw = () => { if ($('#cam-bottom [data-wait]') && !(S.data && S.data.clipCode)) $('#cam-bottom').innerHTML = camButtons('ready'); };
    camWaiting = true; draw();
    try {
      while (S.loading) await new Promise((k) => setTimeout(k, 250));
      if (S.data && !S.data.clipCode && $('#cam-root .cam')) { await loadState(); renderBg(); }
    } finally { camWaiting = false; }
    draw();
  }
  window.addEventListener('online', () => camWait());
  /** ログインが切れていた：カメラを閉じる。もう撮ってあれば、撮った人（id）の分として端末に残す（その人がログインし直すと送る） */
  async function camGate(id) {
    if (!$('#cam-root .cam')) return;
    const keep = CAM.blob && !CAM.meter && id;
    if (keep) {
      const it = { at: CAM.at, m: id, mime: CAM.mime, buf: await CAM.blob.arrayBuffer(), thumb: CAM.thumb, code: CAM.code, token: '', device: DEVICE };
      if (await CLIPQ.put(it)) qSet(qList().filter((x) => x.at !== it.at).concat([{ at: it.at, m: id }]).slice(-3));
    }
    camMeterStop(); camClose();
    toast(keep ? 'ログインが切れていました。ログインし直すと、撮った動画を送ります' : 'ログインが切れていました。ログインしてから撮ってください', 'err');
  }
  /** 2.31.0：動画は1日1本。その日（4時区切り）に自分の動画（取り消されていないもの・送っている途中のもの）があるか */
  function dayTaken(day) {
    const id = me() && me().id;
    if (!id || (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && store.get('noOneClip', 0))) return false; // 開発用サーバーのテストで止めるとき（同じ人が何本も送る仕組みのテスト）
    return (S.data.clips || []).some((c) => c.m === id && c.d === day && c.st !== 'canceled') || qMine().some((x) => L.dayOfAt(x.at) === day);
  }
  /** 「今日」または、夜中（0〜3時台）なら「12/2（火）」 */
  const clipDayLabel = (day) => (L.dayOfAt(jstStamp()) !== jstStamp().slice(0, 10) ? mdw(day) : '今日');
  function camHtml() {
    const night = L.dayOfAt(jstStamp()) !== jstStamp().slice(0, 10); // 夜中に撮ると前の日の分（2.31.0）
    return '<div class="cam" role="dialog" aria-modal="true" aria-label="動画を撮る">' +
      '<div class="cam-top"><button class="cam-x" data-act="cam-close" aria-label="閉じる">×</button><b>' + (night ? mdw(S.data.today) + 'の分' : '今日の1本') + '<small>（' + CLIP_SEC + '秒・音なし）</small></b>' +
      '<button class="cam-flip" data-act="cam-flip" aria-label="カメラを切りかえる">' + icon('reload') + '</button></div>' +
      '<div class="cam-stage"><canvas id="cam-canvas" width="' + CW + '" height="' + CH + '"></canvas><video id="cam-preview" class="cam-preview" playsinline muted loop hidden></video>' +
      '<div class="cam-ring" aria-hidden="true"></div><p class="cam-msg" id="cam-msg"></p></div>' +
      '<div class="cam-bottom" id="cam-bottom">' + camButtons('ready') + '</div>' +
      '<video id="cam-v" playsinline muted autoplay hidden></video></div>';
  }
  function camButtons(stage) {
    if (stage === 'ready' && !S.data.clipCode) { // 今日の数字が届くまで撮れない（2.34.0）
      if (!camWaiting && !S.loading) return '<p class="cam-hint" data-wait="1">今日の数字を受け取れませんでした。電波のよい所で、もう一度押してください。</p><button class="btn primary" data-act="cam-wait">もう一度</button>';
      return '<p class="cam-hint" data-wait="1">' + (navigator.onLine === false ? '電波がつながると撮れます（今日の数字を受け取るため）' : '今日の数字を受け取っています…') + '</p><button class="cam-shoot" disabled aria-label="撮る（準備中）"><span></span></button>';
    }
    if (stage === 'ready') return '<p class="cam-hint">' + (L.dayOfAt(jstStamp()) !== jstStamp().slice(0, 10) ? '夜中の4時までに撮った動画は、前の日（' + mdw(S.data.today) + '）の分になります。' : '') + '押すと' + CLIP_SEC + '秒撮ります。日時と今日の数字は自動で入ります</p><button class="cam-shoot" data-act="cam-shoot" aria-label="撮る"><span></span></button>';
    if (stage === 'rec') return '<p class="cam-hint">撮っています…</p><button class="cam-shoot on" disabled aria-label="撮っています"><span></span></button>';
    if (stage === 'paused') return '<button class="btn primary cam-resume" data-act="cam-resume">' + icon('cam') + 'カメラをつける</button>';
    if (stage === 'done') return '<div class="cam-actions"><button class="btn" data-act="cam-retake">撮り直す</button><button class="btn primary" data-act="cam-send">送る</button></div>';
    return '';
  }
  async function camStart() {
    camStopStream();
    const v = $('#cam-v');
    try {
      // 4:3 で頼むと、センターの全体を使うので画角が広くなる（16:9 だと上下が切られて近く見える）
      CAM.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: CAM.facing, width: { ideal: CAM_IDEAL[0] }, height: { ideal: CAM_IDEAL[1] } }, audio: false });
    } catch (e) {
      camMsg('カメラを使えませんでした。カメラを許可してください（iPhone：「設定」アプリ →「Safari」→「カメラ」、Android：アイコンを長押し →「アプリ情報」→「権限」）。'); // どこで許可するかまで（C-028）
      return;
    }
    // ズームできる端末は、いちばん引いた状態にする
    try {
      const tr = CAM.stream.getVideoTracks()[0], caps = tr.getCapabilities ? tr.getCapabilities() : {};
      const cur = (tr.getSettings && tr.getSettings().zoom) || 1;
      if (caps.zoom && caps.zoom.min < cur) await tr.applyConstraints({ advanced: [{ zoom: caps.zoom.min }] });
    } catch (e) { /* できない端末はそのまま */ }
    v.srcObject = CAM.stream;
    try { await v.play(); } catch (e) { /* 自動で始まらない端末もある */ }
    camDraw();
    camIdleArm();
  }
  function camMsg(t) { const el = $('#cam-msg'); if (el) { el.textContent = t; el.hidden = !t; } }
  function camDraw() {
    cancelAnimationFrame(CAM.raf);
    const c = $('#cam-canvas'), v = $('#cam-v');
    if (!c || !v) return;
    const g = c.getContext('2d');
    const step = () => {
      if (!c.isConnected) return;
      const code = CAM.busy ? CAM.code : (S.data && S.data.clipCode) || '…'; // 開いたあとに届くことがあるので、毎コマ見る。撮っている間は、撮り始めの数字のまま
      const vw = v.videoWidth, vh = v.videoHeight;
      g.fillStyle = '#000'; g.fillRect(0, 0, CW, CH);
      if (vw && vh) {
        const k = Math.max(CW / vw, CH / vh), w = vw * k, h = vh * k;
        g.save();
        if (CAM.facing === 'user') { g.translate(CW, 0); g.scale(-1, 1); }
        g.drawImage(v, (CW - w) / 2, (CH - h) / 2, w, h);
        g.restore();
      }
      // 日時と今日の数字（動画に入る）。幅360・高さ CH/CU のつもりで描く
      const W = 360, H = CH / CU;
      g.save(); g.setTransform(CU, 0, 0, CU, 0, 0);
      const t = jstStamp(), lab = (+t.slice(5, 7)) + '/' + (+t.slice(8, 10)) + '(' + WD[L.dow(t.slice(0, 10))] + ') ' + t.slice(11, 16);
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, H - 56, W, 56);
      g.fillStyle = '#fff'; g.font = '700 19px system-ui, sans-serif'; g.textBaseline = 'middle';
      g.fillText(lab, 12, H - 28);
      const ct = '今日の数字 ' + code;
      g.font = '800 20px system-ui, sans-serif';
      const tw = g.measureText(ct).width;
      g.fillStyle = '#8c1d2f'; g.fillRect(W - tw - 26, H - 45, tw + 16, 34);
      g.fillStyle = '#fff'; g.fillText(ct, W - tw - 18, H - 28);
      g.font = '700 13px system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,.9)'; g.fillText('KURFC', 12, 20);
      g.restore();
      CAM.raf = requestAnimationFrame(step);
    };
    step();
  }
  // ---------- カメラを使いっぱなしにしない（2.28.1） ----------
  // iPhone はカメラを使っているページでは画面を自動で消さない。撮らずに置いておくと、画面が点いたまま電池とスクリーンタイムを使う。
  // 撮らずに2分たったら・アプリが裏に回ったら、カメラを止める（「カメラをつける」でまた使える）
  const CAM_IDLE_MS = 120000, CAM_KEEP_MS = 180000;
  function camIdleArm() { clearTimeout(CAM.idle); CAM.keepUntil = Math.max(CAM.keepUntil, Date.now() + CAM_KEEP_MS); CAM.idle = setTimeout(() => camPause('2分たったので'), CAM_IDLE_MS); }
  function camPause(why) {
    if (!CAM.stream || CAM.busy || CAM.blob || !$('#cam-root .cam')) return;
    camStopStream();
    camMsg('カメラを止めました（' + why + '）。下の「カメラをつける」で、また撮れます。');
    const b = $('#cam-bottom'); if (b) b.innerHTML = camButtons('paused');
  }
  function camResume() {
    camMsg('');
    CAM.keepUntil = Date.now() + CAM_KEEP_MS;
    const b = $('#cam-bottom'); if (b) b.innerHTML = camButtons('ready');
    camStart();
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') camPause('アプリが裏に回ったので'); });
  function camStopStream() {
    clearTimeout(CAM.idle);
    cancelAnimationFrame(CAM.raf);
    if (CAM.stream) { CAM.stream.getTracks().forEach((t) => t.stop()); CAM.stream = null; }
  }
  function camClose() {
    clearInterval(CAM.keep);
    camStopStream();
    if (CAM.rec && CAM.rec.state === 'recording') { try { CAM.rec.stop(); } catch (e) { /* noop */ } }
    if (CAM.url) { URL.revokeObjectURL(CAM.url); CAM.url = ''; }
    $('#cam-root').innerHTML = '';
    document.body.classList.remove('cam-open');
    setTimeout(() => { midnightTick(); }, 300); // カメラを開いている間に日付が変わっていたら、閉じたあとで読み直す（A-002）
  }
  function camShoot() {
    const c = $('#cam-canvas');
    if (!c || !CAM.stream || CAM.busy || !S.data.clipCode) return;
    clearTimeout(CAM.idle); CAM.keepUntil = Date.now() + CAM_KEEP_MS; // 撮った：止めない・送るまでサーバーを起こしておく
    if (S.data.today !== todaySrv()) { // カメラを開いている間に日付が変わった（朝4時）：読み直してから撮ってもらう（A-002・A-006）
      camClose(); toast('日付が変わりました（朝4時）。読み直したので、もう一度撮ってください', 'err');
      loadState().then(() => render()).catch(() => {});
      return;
    }
    const mime = pickMime();
    let stream;
    try { stream = c.captureStream(30); } catch (e) { stream = CAM.stream; } // 描いた画面を撮れない端末は、カメラをそのまま撮る
    let rec;
    try { rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: CLIP_BPS }); } catch (e) { rec = new MediaRecorder(stream); }
    const chunks = [];
    CAM.mime = (rec.mimeType || mime || 'video/webm').split(';')[0];
    CAM.at = jstStamp();
    CAM.code = S.data.clipCode; // 撮ったときの「今日の数字」（送るときに読み直しが入っても、この日の数字で送る：A-002）
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      CAM.busy = false;
      if (!$('#cam-root .cam')) return;
      CAM.blob = new Blob(chunks, { type: CAM.mime });
      startDraft();
      if (CAM.url) URL.revokeObjectURL(CAM.url);
      CAM.url = URL.createObjectURL(CAM.blob);
      camStopStream();
      const pv = $('#cam-preview');
      pv.src = CAM.url; pv.hidden = false; $('#cam-canvas').hidden = true;
      pv.play().catch(() => {});
      $('#cam-root .cam').classList.remove('rec');
      $('#cam-bottom').innerHTML = camButtons('done');
    };
    CAM.rec = rec; CAM.busy = true;
    rec.start(250);
    $('#cam-root .cam').classList.add('rec');
    $('#cam-bottom').innerHTML = camButtons('rec');
    // 真ん中あたりの絵をサムネイルにする
    setTimeout(() => {
      try {
        const t = document.createElement('canvas'); t.width = 180; t.height = 240; // 一覧は小さく出すので、これで足りる（軽いほど一覧が早い）
        t.getContext('2d').drawImage(c, 0, 0, 180, 240);
        CAM.thumb = t.toDataURL('image/jpeg', 0.62).split(',')[1] || '';
      } catch (e) { CAM.thumb = ''; }
    }, CLIP_SEC * 500);
    setTimeout(() => { if (rec.state === 'recording') rec.stop(); }, CLIP_SEC * 1000);
  }
  /** 撮り終わったらすぐ、動画を下書きとしてサーバーに送っておく（だれにも見えない）。
   *  「送る」を押したら小さい知らせだけで済む。撮り直す・閉じるで消す。消し損ねても1時間でサーバーが消す */
  S.drafts = {}; S.draftTimes = {}; S.tl = {};
  /** テスト環境の内訳用：スマホ側の時刻（撮り終わりからの流れ） */
  const tlMark = (at, k) => { if (!at) return; const t = S.tl[at] || (S.tl[at] = {}); if (t[k] == null) t[k] = Date.now(); };
  function startDraft() {
    const at = CAM.at, mime = CAM.mime, blob = CAM.blob, thumb = CAM.thumb, code = CAM.code || S.data.clipCode;
    if (!at || !blob) return;
    tlMark(at, 'stop');
    S.drafts[at] = (async () => {
      try {
        const data = await blobToB64(blob);
        tlMark(at, 'dSend');
        const t0 = Date.now();
        const r = await api('clipDraft', { mime: mime, data: data, thumb: thumb, recordedAt: at, code: code });
        tlMark(at, 'dDone');
        S.draftTimes[at] = { ms: Date.now() - t0, t: r.t || null, kb: Math.round(blob.size / 1024) };
        noteDraft(at, r.saved || r.attached || r.again ? 'have' : 'draft'); // saved：サーバーが動画を置いた（行につけるのはサーバーがあとでする）
        return true;
      } catch (e) { tlMark(at, 'dFail'); noteDraft(at, 'fail'); return false; }
    })();
  }
  /** 下書きの結果を、しまってある動画（裏で送る係も見る）に書いておく。have＝動画は出した行についた／draft＝下書きの行ができた／fail＝送れなかった */
  S.draftRes = {};
  async function noteDraft(at, res) {
    S.draftRes[at] = res;
    await CLIPQ.patch(at, (it) => Object.assign(it, { draftRes: res }));
    // 裏で送る係（Service Worker）が待っていれば、すぐ知らせる（0.3秒ごとに見に来るのを待たない）
    try { if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ draftRes: res, at: at }); } catch (e) { /* noop */ }
    camMeterTick();
  }
  function dropDraft(at) {
    const p = at && S.drafts[at];
    if (!p) return;
    delete S.drafts[at];
    p.then((okd) => { if (okd) api('clipDraftDrop', { recordedAt: at }).catch(() => {}); });
  }
  const blobToB64 = (blob) => new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = ng; r.readAsDataURL(blob); });
  /** 送る前の動画を端末にしまっておく場所（IndexedDB）。localStorage は本番と共用で小さいので使わない。
   *  一覧（撮った時刻 at と、撮った人 m だけ）は localStorage の clipQueue、中身はここ */
  const CLIPQ = {
    db: null, mem: {},
    open() {
      if (this.db) return Promise.resolve(this.db);
      return new Promise((ok) => {
        try {
          const r = indexedDB.open(SP + 'clips', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('q', { keyPath: 'at' });
          r.onsuccess = () => { this.db = r.result; ok(this.db); };
          r.onerror = () => ok(null);
        } catch (e) { ok(null); }
      });
    },
    /** 取引が失敗したら reject する（2.31.1：前は成功と同じに扱っていたので、しまえなかった動画を「送り終わった」と見ていた：F-001） */
    async run(mode, fn) {
      const db = await this.open();
      if (!db) return fn(null);
      return new Promise((ok, ng) => {
        try {
          const tx = db.transaction('q', mode), st = tx.objectStore('q');
          const r = fn(st);
          tx.oncomplete = () => ok(r && 'result' in r ? r.result : undefined);
          tx.onerror = tx.onabort = () => ng(tx.error || new Error('idb'));
        } catch (e) { ng(e); }
      });
    },
    // ふだんは IndexedDB だけを見る（Service Worker も同じ場所を読み書きする）。使えない端末と、しまえなかった動画だけメモリに置く
    /** しまう。IndexedDB に入れられたら true。入れられなかったらメモリに置いて false（画面から送る。閉じると消える） */
    async put(item) {
      if (await this.open()) { try { await this.run('readwrite', (st) => st.put(item)); delete this.mem[item.at]; return true; } catch (e) { /* 下でメモリに */ } }
      this.mem[item.at] = item; return false;
    },
    /** 1つの取引の中で読んで書く（Service Worker が同じ動画を書きかえていても、取り違えない） */
    async patch(at, fn) {
      if (this.mem[at]) { this.mem[at] = fn(this.mem[at]); return; }
      if (!await this.open()) return;
      await this.run('readwrite', (st) => { const g = st.get(at); g.onsuccess = () => { if (g.result) st.put(fn(g.result)); }; return null; }).catch(() => {});
    },
    /** 無ければ null。読めなかったときは reject（「無い」＝送り終わった、と取り違えないように） */
    async get(at) { if (this.mem[at]) return this.mem[at]; if (!await this.open()) return null; return (await this.run('readonly', (st) => st.get(at))) || null; },
    async del(at) { delete this.mem[at]; if (await this.open()) await this.run('readwrite', (st) => st.delete(at)).catch(() => {}); },
    /** しまってある動画の時刻の一覧。読めなかったときは reject */
    async keys() {
      const mem = Object.keys(this.mem);
      if (!await this.open()) return mem;
      const ks = (await this.run('readonly', (st) => st.getAllKeys())) || [];
      return ks.concat(mem.filter((k) => ks.indexOf(k) < 0));
    },
    /** その人の動画（と、だれのものか分からない前の版のもの）を全部消す。ほかの人の分は残す */
    async dropOf(id) {
      const own = (v) => !v.m || v.m === id;
      Object.keys(this.mem).forEach((k) => { if (own(this.mem[k])) delete this.mem[k]; });
      if (!await this.open()) return;
      await this.run('readwrite', (st) => { const g = st.openCursor(); g.onsuccess = () => { const c = g.result; if (!c) return; if (own(c.value)) c.delete(); c.continue(); }; return null; }).catch(() => {});
    }
  };
  /** 動画を送るのは1つずつ（画面と Service Worker が同時に送らないように） */
  const clipLock = (fn) => (navigator.locks && navigator.locks.request) ? navigator.locks.request(SP + 'clip-send', fn) : fn();
  /** Android（Chrome）は、閉じても Service Worker が送ってくれる（Background Sync）。使えたら true */
  async function bgSync() {
    try {
      if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return false;
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((ok) => setTimeout(() => ok(null), 1500))]);
      if (!reg || !reg.sync) return false;
      await reg.sync.register('clips');
      return true;
    } catch (e) { return false; }
  }
  /** 端末にしまってある動画と、一覧（clipQueue）を合わせる（Service Worker が送った分を消す） */
  async function syncQueueList() {
    if (!qList().length) return;
    const late = S.stale ? [] : qOther().filter((x) => clipAgeH(x.at) > 24).map((x) => x.at); // 前の人の動画で、もう受け付けないもの（サーバーの CLIP_LATE_HOURS）は消す。サーバーの時計に合わせてから
    if (late.length) { await dropQueued(late); renderBg(); }
    let keys;
    try { keys = await CLIPQ.keys(); } catch (e) { return; } // 読めないときは消さない
    const l = qList().filter((x) => keys.indexOf(x.at) >= 0);
    if (l.length !== qList().length) { qSet(l); renderBg(); }
  }
  const qList = () => store.get('clipQueue', []).filter((x) => x && x.at);
  const qSet = (l) => { if (l.length) store.set('clipQueue', l); else store.del('clipQueue'); };
  // 送る前の動画は、撮った人（m）ごとに分ける（2.32.0-t20）。m が無いもの（前の版でしまった分）は、今までどおり今ログインしている人の分とみる
  /** 今ログインしている人の、送れていない動画 */
  const qMine = () => { const m = me(); return qList().filter((x) => !x.m || (m && x.m === m.id)); };
  /** 前にログインしていた人の、送れていない動画。送らずに残しておく（その人が24時間以内にログインし直せば送れる） */
  const qOther = () => { const m = me(); return m ? qList().filter((x) => x.m && x.m !== m.id) : []; };
  /** 撮ってから何時間たったか */
  const clipAgeH = (at) => { const t = (s) => Date.parse(String(s).replace(' ', 'T') + 'Z'); return (t(jstStamp()) - t(at)) / 3600000; };
  /** 端末にしまってある動画を消す（ats：撮った時刻） */
  async function dropQueued(ats) {
    qSet(qList().filter((x) => ats.indexOf(x.at) < 0));
    for (const at of ats) await CLIPQ.del(at);
  }
  /** しまってある動画を、一覧とそろえてから送る（開いたとき・表示に戻ったとき・ログインしたとき）。保存できていないやったメニューも保存する（2.33.0） */
  function clipsResume() { if (S.data && S.data.loginAll) { syncQueueList().then(() => retryClips()); wkFlush(); } }
  /** 「送る」：端末にしまってすぐ閉じる。送るのは裏でやる（待たなくていい） */
  async function camSend() {
    if (!CAM.blob || CAM.sending) return;
    tlMark(CAM.at, 'press');
    S.qAt = S.qAt || {}; S.qAt[CAM.at] = clipQ();
    CAM.sending = true;
    let item, stored = false;
    try {
      // token・device も入れておく（Service Worker が画面なしで送るときに使う）
      item = { at: CAM.at, m: me() ? me().id : '', mime: CAM.mime, buf: await CAM.blob.arrayBuffer(), thumb: CAM.thumb, code: CAM.code || S.data.clipCode, token: S.token || '', device: DEVICE, drafting: !!S.drafts[CAM.at], draftRes: S.draftRes[CAM.at] || '', tryScale: clipTryScale() };
      stored = await CLIPQ.put(item);
      qSet(qList().filter((x) => x.at !== item.at).concat([{ at: item.at, m: item.m }]).slice(-3));
    } finally { CAM.sending = false; }
    // スマホの空きが無いなどで、端末にしまえなかった：裏の係（Service Worker）には頼めないので、この画面から送る（F-001）
    if (!stored) toast('この端末に動画をしまえませんでした（空きが少ないかもしれません）。送り終わるまで、この画面を閉じないでください', 'err');
    const pend = markLocal(item);
    const bg = stored ? await bgSync() : false;
    // カメラの画面のまま、送り終わるまでメーターを出す（Android は「待たずに戻る」もできる）
    camMeterStart(item, bg, pend);
    if (bg) {
      S.bgSync = true; S.clipSending = true; render();
      // 1分たっても Service Worker から返事が無ければ、画面から送る
      setTimeout(() => { if (S.clipSending && !clipRetrying && qMine().length) { S.clipSending = false; retryClips(); } }, 60000);
    } else {
      render();
      retryClips();
    }
  }
  // ---- 送っている間のメーター ----
  // 何％送れたかはそのまま取れない（Google の仕組み）ので、段階と、これまでにかかった時間の目安で進める。
  // 動画（下書き）と「送る」の2つを半分ずつ。両方が本当に届いたら100％。
  const CLIP_EST0 = { v: 5500, s: 3500 }; // 目安の初めの値（ミリ秒）：動画・「送る」
  const clipEst = () => Object.assign({}, CLIP_EST0, store.get('clipEst', {}));
  function camMeterStart(item, bg, pend) {
    clearInterval(CAM.keep);
    camStopStream();
    CAM.meter = { at: item.at, bg: bg, pend: pend, drafting: !!item.drafting, p: 0 };
    const b = $('#cam-bottom');
    if (!b) return;
    b.innerHTML = '<div class="cam-meter" id="cam-meter" role="status" aria-live="polite">' +
      '<div class="cam-meter-top"><b id="cam-meter-lab">動画を送っています</b><span id="cam-meter-left"></span></div>' +
      '<div class="cam-meter-bar"><span id="cam-meter-fill"></span></div>' +
      '<p class="cam-hint" id="cam-meter-note">' + (pend ? '取り消された日なので、幹部が確認すると「実施した」になります。' : '「実施した」はもう付いています。') +
      (bg ? '' : '<br>送り終わるまで、この画面のまま待ってください') + '</p>' +
      (bg ? '<button class="btn cam-meter-btn" data-act="cam-bg">待たずに戻る（あとは裏で送ります）</button>' : '') + '</div>';
    clearInterval(CAM.meterTimer);
    CAM.meterTimer = setInterval(camMeterTick, 200);
    camMeterTick();
  }
  function camMeterStop() { clearInterval(CAM.meterTimer); CAM.meterTimer = 0; CAM.meter = null; }
  function camMeterTick() {
    const M = CAM.meter;
    if (!M || M.end) return;
    const box = $('#cam-meter');
    if (!box) { camMeterStop(); return; }
    const t = S.tl[M.at] || {}, now = Date.now(), est = clipEst();
    const set = (id, v) => { const el = $('#' + id); if (el) el.textContent = v; };
    if (t.dropped || t.queued) {
      M.end = true; clearInterval(CAM.meterTimer);
      const w = CLIP_WHY[t.why || (t.busy ? 'busy' : 'network')] || CLIP_WHY.other;
      set('cam-meter-lab', t.dropped ? 'この動画は送れませんでした' : w[0]);
      set('cam-meter-left', '');
      set('cam-meter-note', t.dropped ? 'この日の「実施した」は元に戻しました。' : w[1]);
      const btn = box.querySelector('.cam-meter-btn');
      if (btn) btn.remove();
      box.insertAdjacentHTML('beforeend', '<button class="btn cam-meter-btn" data-act="cam-meter-close">閉じる</button>');
      return;
    }
    // 裏で送る係の「送れた」知らせを受け取り損ねても止まらないよう、しばらくしたら端末にまだあるか見る（無ければ送れている）
    if (M.bg && !t.done && now - (t.press || now) > 8000 && now - (M.peek || 0) > 3000) {
      M.peek = now;
      CLIPQ.get(M.at).then((x) => { if (!x && CAM.meter === M) { tlMark(M.at, 'done'); camMeterTick(); } }).catch(() => {}); // 読めなかったときは、まだ送っている途中と見る
    }
    const press = t.press || now;
    const viaDraft = M.drafting && S.draftRes[M.at] !== 'fail';
    const vStart = viaDraft ? (t.dSend || press) : (t.started || press);
    const recDone = !!(t.started || t.done);
    const vidDone = !!(t.done || S.draftRes[M.at] === 'have');
    const frac = (start, e) => Math.min(0.92, Math.max(0, (now - start) / e));
    const p = t.done ? 1 : 0.5 * (vidDone ? 1 : frac(vStart, est.v)) + 0.5 * (recDone ? 1 : frac(press, est.s));
    M.p = Math.max(M.p, p);
    const fill = $('#cam-meter-fill');
    if (fill) fill.style.width = Math.round(M.p * 100) + '%';
    if (t.done) {
      M.end = true; clearInterval(CAM.meterTimer);
      set('cam-meter-lab', M.pend ? '届きました（幹部の確認待ち）' : '送り終わりました');
      set('cam-meter-left', '');
      set('cam-meter-note', M.bg ? '' : 'アプリを閉じても大丈夫です。');
      { const btn = box.querySelector('.cam-meter-btn'); if (btn) btn.remove(); } // 終わったので「待たずに戻る」は要らない
      // かかった時間を覚えて、次の目安にする
      const e = clipEst(), mix = (old, v) => (v > 300 && v < 60000 ? Math.round(old * 0.5 + v * 0.5) : old);
      store.set('clipEst', { v: t.dDone && t.dSend ? mix(e.v, t.dDone - t.dSend) : e.v, s: t.started && t.press ? mix(e.s, t.started - t.press) : e.s });
      setTimeout(() => { if (CAM.meter === M) { camMeterStop(); camClose(); render(); } }, 900);
      return;
    }
    set('cam-meter-lab', !vidDone ? '動画を送っています' : !recDone ? '記録しています' : '仕上げています');
    const left = Math.max(vidDone ? 0 : vStart + est.v - now, recDone ? 0 : press + est.s - now);
    set('cam-meter-left', left > 600 ? 'あと約' + Math.ceil(left / 1000) + '秒' : 'もう少しです');
  }
  /** 「送る」を押したらすぐ、このスマホの画面では「実施した」にしておく（サーバーの返事を待たない）。
   *  送れない動画だったときは読み直して元に戻す。戻り値：取り消された日（確認待ちになる）なら true */
  S.marked = {};
  /** 読み込み済みの動画の一覧（その日・その人）に1本入れる／置きかえる。一覧は捨てない（捨てると「読み込んでいます」に戻ってしまう） */
  function cacheUpsert(c) {
    ['d:' + c.d, 'w:' + L.weekStart(c.d), 'm:' + c.m + ':' + c.d.slice(0, 7)].forEach((k) => {
      const l = S.clipCache[k];
      if (!Array.isArray(l)) return;
      const rest = l.filter((x) => x.id !== c.id && !(x.local && x.at === c.at && x.m === c.m));
      S.clipCache[k] = [c].concat(rest).sort((a, b) => (a.at < b.at ? 1 : -1));
    });
  }
  function cacheDrop(id) { Object.keys(S.clipCache).forEach((k) => { const l = S.clipCache[k]; if (Array.isArray(l)) S.clipCache[k] = l.filter((x) => x.id !== id); }); }
  /** 読み込み済みの動画の一覧（日・週・部員の月）を、新しく読んだ state の動画（最近7日）にそろえる。
   *  一覧は一度読むと作り直さないので、あとからほかの人が出した動画が「日」に出ず、あとで初めて開いた「週」には出ていた（2026-12-02）。
   *  7日より前の分（state に無い）と、送っている途中の自分の仮の行は残す */
  function clipCacheSync() {
    if (!S.clipCache || !S.data || !Array.isArray(S.data.clips) || !S.data.today) return;
    const win = clipWin();
    const src = S.data.clips.filter((c) => !c.local);
    Object.keys(S.clipCache).forEach((k) => {
      const l = S.clipCache[k];
      if (!Array.isArray(l)) return;
      let from, to, mid = '';
      if (/^d:\d{4}-\d\d-\d\d$/.test(k)) from = to = k.slice(2);
      else if (/^w:\d{4}-\d\d-\d\d$/.test(k)) { from = k.slice(2); to = L.addDays(from, 6); }
      else if (/^m:[^:]+:\d{4}-\d\d$/.test(k)) { const p = k.split(':'); mid = p[1]; from = p[2] + '-01'; to = p[2] + '-31'; }
      else return; // 確認の一覧（queue）は別に読み直す
      if (to < win) return;
      const lo = from < win ? win : from;
      const fresh = src.filter((c) => c.d >= lo && c.d <= to && (!mid || c.m === mid));
      const rest = l.filter((c) => c.d < lo || (c.local && !fresh.some((x) => x.m === c.m && x.at === c.at)));
      S.clipCache[k] = fresh.concat(rest).sort((a, b) => (a.at < b.at ? 1 : -1));
    });
  }
  function markLocal(item) {
    const m = me(); if (!m) return false;
    const d = L.dayOfAt(item.at), lid = 'local:' + item.at; // 2.31.0：夜中0〜3時台は前の日の分
    S.marked[item.at] = 1;
    const list = S.data.clips || (S.data.clips = []);
    const pend = list.some((c) => c.m === m.id && c.d === d && c.st === 'canceled');
    const ph = { id: lid, m: m.id, d: d, at: item.at, st: pend ? 'pending' : 'ok', nv: 1, local: 1 };
    if (!list.some((c) => c.id === lid)) list.unshift(ph);
    if (item.thumb) S.clipThumb[lid] = item.thumb;
    cacheUpsert(ph);
    if (!pend) {
      const day = S.data.records.filter((x) => x[1] === d);
      if (!day.some((x) => x[0] === m.id && +x[2] === 1)) { replaceDay(d, day.filter((x) => x[0] !== m.id).concat([[m.id, d, 1, 0, m.id, m.id]])); setData(S.data); }
    }
    stateKeep();
    return pend;
  }
  /** 送れない動画だった：画面の仮の「実施した」をやめて、サーバーの内容で読み直す */
  function unmarkLocal(at) {
    if (S.data && S.data.clips) S.data.clips = S.data.clips.filter((c) => c.id !== 'local:' + at);
    cacheDrop('local:' + at);
    loadState().catch(() => {});
  }
  /** テスト環境だけ：送った時間の内訳を5回分しまっておいて、設定の画面に出す */
  function saveTimes(tm) {
    if (!isTestSite()) return;
    if (tm.at && S.tl[tm.at]) tm.tl = Object.assign({}, S.tl[tm.at], { done: S.tl[tm.at].done || Date.now() });
    if (tm.at && S.draftTimes[tm.at] && !tm.draft) tm.draft = S.draftTimes[tm.at];
    if (!tm.q && S.qAt && S.qAt[tm.at]) tm.q = S.qAt[tm.at];
    store.set('clipTimes', [tm].concat(store.get('clipTimes', [])).slice(0, 5));
  }
  function timesBlock() {
    if (!isTestSite() || !loginAll()) return '';
    const l = store.get('clipTimes', []);
    const sec = (ms) => (ms == null ? '—' : (ms / 1000).toFixed(1) + '秒');
    const srvSum = (t) => t ? (t.start || 0) + (t.check || 0) + (t.drive || 0) + (t.save || 0) : null;
    const PRE = { schema: '準備', roster: '名簿の確認', maint: '毎日の片づけ', flush: 'ほかの人の「送る」をシートに書く', expire: '届かない動画の確認', session: 'ログインの確認', sesFind: '（うちログインの行を探す）' };
    const IN = { wait: '順番待ち', read: '一覧を読む', ins: '動画の行を足す', day: '「実施した」を書く', log: '操作の記録' };
    const srvRows = (t) => {
      if (!t) return '<li class="muted">サーバーの内訳なし（サーバーが古いバージョン）</li>';
      const pre = t.pre ? Object.keys(t.pre).map((k) => '<li>　' + esc(PRE[k] || k) + ' ' + sec(t.pre[k]) + '</li>').join('') : '';
      const inl = ['wait', 'read', 'ins', 'day', 'log'].filter((k) => t[k] != null).map((k) => '<li>　' + esc(IN[k]) + ' ' + sec(t[k]) + '</li>').join('');
      return '<li>受け付け（ログイン確認など）' + sec(t.start) + '</li>' + pre + '<li>中身の確認 ' + sec(t.check) + '</li>' +
        (t.drive ? '<li>ドライブに保存 ' + sec(t.drive) + '</li>' : '') + '<li>記録の書き込み ' + sec(t.save) + '</li>' + inl;
    };
    const flow = (tl) => {
      if (!tl || !tl.stop) return '';
      const at = (k) => (tl[k] == null ? null : (tl[k] - tl.stop) / 1000);
      const rows = [['stop', '撮り終わり'], ['dSend', '下書きを送り始め'], ['press', '「送る」を押した（画面は「実施した」）'], ['started', '①の返事（サーバーで「実施した」）'],
        ['dDone', '下書きの返事（動画が届いた）'], ['dFail', '下書きを送れなかった'], ['done', '完了']]
        .filter((r) => tl[r[0]] != null).sort((x, y) => tl[x[0]] - tl[y[0]]);
      return '<p>流れ（撮り終わりを0秒として）</p><ul>' + rows.map((r) => '<li>' + (at(r[0]) >= 0 ? '+' : '') + at(r[0]).toFixed(1) + '秒　' + esc(r[1]) + '</li>').join('') + '</ul>';
    };
    const one = (tm) => {
      const a = srvSum(tm.startSrv), b = srvSum(tm.uploadSrv);
      const q = CLIP_Q[tm.q];
      return '<div class="times"><b>' + esc((tm.at || '').slice(5, 16).replace('-', '/')) + '（' + esc(tm.by || '') + 'から・' + (tm.kb || '?') + 'KB）</b>' +
        (q ? '<p>画質：' + esc(q.label + '（' + q.spec + '）') + '</p>' : '') + flow(tm.tl) +
        (tm.start != null ? '<p>① 先に送る（「実施した」）：往復 ' + sec(tm.start) + '＝サーバー ' + sec(a) + '＋通信やGoogleの起動など ' + (a != null ? sec(tm.start - a) : '—') + '</p><ul>' + srvRows(tm.startSrv) + '</ul>' : '') +
        (tm.draft ? '<p>⓪ 下書き（撮り終わってすぐ・「送る」の前）：往復 ' + sec(tm.draft.ms) + '＝サーバー ' + sec(srvSum(tm.draft.t)) + '＋通信など ' + (tm.draft.t ? sec(tm.draft.ms - srvSum(tm.draft.t)) : '—') + '</p><ul>' + srvRows(tm.draft.t) + '</ul>' : '') +
        (tm.skip ? '<p>② 動画：下書きで届いていたので、「送る」のあとは送っていません</p>' :
        '<p>② 動画：スマホで変換 ' + sec(tm.prep) + '、往復 ' + sec(tm.upload) + '＝サーバー ' + sec(b) + '＋通信やGoogleの起動など ' + (b != null ? sec(tm.upload - b) : '—') + '</p><ul>' + srvRows(tm.uploadSrv) + '</ul>') + '</div>';
    };
    return '<section class="block"><div class="block-h"><h2>送った時間の内訳</h2><span class="count">テスト環境だけ</span></div>' +
      (l.length ? l.map(one).join('') : '<p class="empty small">まだありません。動画を送るとここに出ます。</p>') + '</section>';
  }
  /** 送れたあとの画面（自分で送ったとき・Service Worker が送ったとき）
   *  stage：start（先に送った小さいデータが届いた＝「実施した」）／ video（動画も届いた） */
  function clipSentUI(item, r, stage) {
    if (!S.data || !S.data.me) return;
    if (r.records) { replaceDay(L.dayOfAt(item.at), r.records); setData(S.data); }
    S.data.clips = (S.data.clips || []).filter((c) => c.id !== 'local:' + item.at); // 仮の行は、サーバーの行に置きかえる
    const list = S.data.clips;
    if (r.clip) {
      const i = list.findIndex((c) => c.id === r.clip.id);
      if (i >= 0) list[i] = Object.assign({}, list[i], r.clip); else list.unshift(r.clip);
      cacheUpsert(Object.assign({}, list[i >= 0 ? i : 0]));
      clipUpdated(r.clip);
    }
    if (r.clip && item.thumb) { S.clipThumb = S.clipThumb || {}; S.clipThumb[r.clip.id] = item.thumb; }
    stateKeep();
    const day = L.dayOfAt(item.at) === S.data.today ? '今日' : mdw(L.dayOfAt(item.at));
    if (stage === 'video') { if (!(CAM.meter && CAM.meter.at === item.at)) toast('動画も送り終わりました'); return; }
    // 「実施した」は押したときに画面で出してあるので、ここでは言わない（前に開いたときの動画を送り直したときだけ言う）
    if (r.again || S.marked[item.at]) return;
    toast(r.pending ? '届きました。取り消された日なので、幹部の確認待ちです（確認されると「実施した」になります）' : day + 'は「実施した」になりました');
  }
  // Service Worker からの知らせ（送れた・送れない動画だった・電波待ち）
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (e) => {
      const d = e.data || {};
      if (!d.clip || !S.data) return;
      const q0 = qList().find((x) => x.at === d.at), own = d.m || (q0 && q0.m) || ''; // だれの動画か
      if (own && !(me() && me().id === own)) { // 前にログインしていた人の分：一覧だけそろえる（2.32.0-t20）
        if (d.clip === 'sent' || d.clip === 'dropped') { qSet(qList().filter((x) => x.at !== d.at)); render(); }
        return;
      }
      qSet(qList().filter((x) => x.at !== d.at));
      if (d.clip === 'started') { tlMark(d.at, 'started'); clipSentUI({ at: d.at, thumb: d.thumb }, d.r || {}, 'start'); render(); return; }
      if (d.clip === 'sent') { tlMark(d.at, 'done'); if (d.tm) saveTimes(d.tm); clipSentUI({ at: d.at, thumb: d.thumb }, d.r || {}, 'video'); }
      else if (d.clip === 'dropped') { tlMark(d.at, 'dropped'); toast(d.message || 'この動画は送れませんでした', 'err'); unmarkLocal(d.at); }
      else if (d.clip === 'wait') { tlMark(d.at, 'queued'); S.tl[d.at].busy = !!d.busy; S.tl[d.at].why = d.why || (d.busy ? 'busy' : 'network'); qSet(qList().concat(qList().some((x) => x.at === d.at) ? [] : [q0 || { at: d.at, m: own || undefined }])); }
      S.clipSending = false;
      render();
    });
  }
  /** 動画を送れなかったわけ（2.31.5）。前は電波のせいと決めつけていた（Google 側で止まったときも「電波が弱くて」と出ていた）
   *  network＝つながらない／timeout＝返事が来ない（Google 側で止まる）／busy＝混み合い／auth＝ログインが切れた */
  const CLIP_WHY = {
    // [カメラの画面の見出し, その下の説明, 画面の下に出す知らせ]
    network: ['電波が弱くて、まだ送れていません', 'つながったら自動で送ります。', '電波が弱くて送れませんでした。つながったら自動で送ります'],
    timeout: ['サーバーから返事がなく、まだ送れていません', '少しあとで自動で送ります。', 'サーバーから返事がなく、送れませんでした。少しあとで自動で送ります'],
    busy: ['サーバーが混み合っています', '少しあとで自動で送ります。', 'サーバーが混み合っています。少しあとで自動で送ります'],
    auth: ['ログインが切れていて、まだ送れていません', 'ログインし直すと送ります。', 'ログインが切れていて送れませんでした。ログインし直すと送ります'],
    other: ['まだ送れていません', '少しあとで自動で送ります。', '動画を送れませんでした。少しあとで自動で送ります']
  };
  const clipWhy = (e) => (!navigator.onLine ? 'network' : e && e.busy ? 'busy' : e && e.code === 'auth' ? 'auth' : e && (e.code === 'timeout' || e.code === 'network') ? e.code : 'other');
  /** 動画を送れなかったことを操作履歴に残す（2.31.5）。だれが・いつ・どの段階で・どう失敗したかを、あとで調べられるように */
  function reportClip(item, stage, e, why, dropped) {
    const W = { network: 'つながらない', timeout: '返事が来ない', busy: '混み合い', auth: 'ログインが切れた', other: 'エラー' };
    const net = navigator.connection && navigator.connection.effectiveType ? '・' + navigator.connection.effectiveType : '';
    reportError('動画を送れなかった：' + stage + '・' + W[why] + '（' + String((e && e.code) || '?').slice(0, 20) + (e && e.n ? '・' + e.n + '回' : '') +
      (e && e.ms ? '・' + Math.round(e.ms / 1000) + '秒' : '') + '・' + (document.visibilityState === 'visible' ? '表示中' : '裏') + net + '）' +
      (dropped ? '・送れない動画として外した：' + String((e && e.message) || '').slice(0, 60) : '・あとで自動で送る') + '・撮影 ' + String(item.at || '').slice(5, 16), 'clip', 0, true);
  }
  /** 1本送る。結果：sent / queued（電波が悪い・ログインが切れた → あとで送り直す）/ dropped（送れない動画）/ relogin（送っている間にログインが変わった → ここでやめる。続きは、撮った人がログインし直したとき。2.32.0-t20） */
  async function sendClip(item) {
    const ln = loginN;
    let stage = '①（実施した）';
    try {
      // 1. 小さいデータだけ先に送る → すぐ「実施した」
      let one = false; // サーバーが古くて先に送れないときは、動画といっしょに1回で送る
      const TM = { at: item.at, by: '画面' };
      if (!item.started) {
        let r0 = null;
        const s0 = Date.now();
        try { r0 = await api('clipStart', { mime: item.mime, thumb: item.thumb, recordedAt: item.at, code: item.code }); } catch (e) { if (e.code !== 'unknown_op') throw e; one = true; }
        TM.start = Date.now() - s0; if (r0 && r0.t) TM.startSrv = r0.t;
        if (r0) {
          tlMark(item.at, 'started');
          item.started = true; item.startClip = r0.clip || null;
          if (S.draftRes[item.at]) item.draftRes = S.draftRes[item.at];
          // 下書きの結果（draftRes）を消さないよう、1つの取引の中で読んでから書く
          await CLIPQ.patch(item.at, (cur) => Object.assign(cur, { started: true, startClip: item.startClip, draftRes: cur.draftRes || item.draftRes || '' }));
          if (loginN !== ln) return 'relogin';
          clipSentUI(item, r0, 'start');
          render();
        }
      }
      if (S.draftTimes[item.at]) TM.draft = S.draftTimes[item.at];
      // 下書きで動画がもう届いていれば、送らなくてよい
      let have = !!(item.startClip && item.startClip.nv === 0) || item.draftRes === 'have' || S.draftRes[item.at] === 'have';
      if (!have && S.drafts[item.at]) { have = await S.drafts[item.at]; if (S.draftTimes[item.at]) TM.draft = S.draftTimes[item.at]; }
      if (loginN !== ln) return have && !one ? 'sent' : 'relogin';
      if (have) {
        TM.skip = true; TM.kb = Math.round(item.buf.byteLength / 1024);
        saveTimes(TM);
        delete S.drafts[item.at];
        if (!one) {
          const m = me(), c = m && (S.data.clips || []).find((x) => x.m === m.id && x.at === item.at);
          if (c) { c.nv = 0; clipUpdated(c); }
          tlMark(item.at, 'done');
          if (!(CAM.meter && CAM.meter.at === item.at)) toast('動画も送り終わりました');
          return 'sent';
        }
      }
      // 2. 動画を送る
      stage = '動画';
      const s1 = Date.now();
      const data = await blobToB64(new Blob([item.buf], { type: item.mime }));
      TM.prep = Date.now() - s1;
      if (loginN !== ln) return 'relogin';
      const s2 = Date.now();
      const r = await api('clipUpload', { mime: item.mime, data: data, thumb: item.thumb, recordedAt: item.at, code: item.code });
      TM.upload = Date.now() - s2; if (r.t) TM.uploadSrv = r.t; TM.kb = Math.round(item.buf.byteLength / 1024);
      if (loginN !== ln) return 'sent';
      tlMark(item.at, 'done');
      saveTimes(TM);
      clipSentUI(item, r, one ? 'start' : 'video');
      return 'sent';
    } catch (e) {
      if (loginN !== ln) return 'relogin';
      const why = clipWhy(e);
      if (/^(bad_|too_|not_|forbidden)/.test(String(e.code || ''))) { reportClip(item, stage, e, why, true); tlMark(item.at, 'dropped'); toast(e.message, 'err'); unmarkLocal(item.at); return 'dropped'; }
      const t = S.tl[item.at] || (S.tl[item.at] = {});
      t.busy = why === 'busy'; t.why = why; // 画面の言い方を、わけに合わせる（2.31.5）
      reportClip(item, stage, e, why, false);
      return 'queued';
    }
  }
  /** しまってある動画を順に送る（送ったとき・開いたとき・つながったとき） */
  let clipRetrying = false;
  async function retryClips(byHand) {
    if (clipRetrying || !S.data || !S.data.me) return;
    if (!qMine().length) return; // 送るのは、今ログインしている人の分だけ
    if (!navigator.onLine) { if (byHand) toast('電波がありません。つながったら自動で送ります', 'err'); return; }
    clipRetrying = true; S.clipSending = true; render();
    let left = false, leftWhy = '';
    const ln = loginN;
    try {
      await clipLock(async () => {
        let fresh = false;
        for (const q of qMine()) {
          if (loginN !== ln) break;
          let item;
          try { item = await CLIPQ.get(q.at); } catch (e) { left = true; leftWhy = 'other'; tlMark(q.at, 'queued'); break; } // 端末から読めない：消さずに、あとでもう一度
          let r = item ? await sendClip(item) : 'gone';
          if (r === 'relogin') break;
          if (r === 'gone') {
            // 端末にもう無い：ふつうは裏の係（Service Worker）が送り終えた。サーバーの一覧で確かめてから「送れた」にする（F-001）
            if (!clipOnServer(q.at) && !fresh) { fresh = true; await loadState().catch(() => {}); }
            if (loginN !== ln) break;
            if (clipOnServer(q.at) || !navigator.onLine) tlMark(q.at, 'done'); // 電波が無くて確かめられないときは、前と同じく送れたと見る
            else { r = 'dropped'; tlMark(q.at, 'dropped'); unmarkLocal(q.at); toast('送る前の動画が端末から消えていて、送れませんでした。撮り直してください', 'err'); }
          }
          if (r === 'queued') { left = true; leftWhy = (S.tl[q.at] && S.tl[q.at].why) || 'network'; tlMark(q.at, 'queued'); break; }
          await CLIPQ.del(q.at);
          qSet(qList().filter((x) => x.at !== q.at));
        }
      });
    } finally { clipRetrying = false; S.clipSending = false; renderBg(); }
    if (loginN !== ln) { clipsResume(); return; } // 送っている間にログインが変わった：新しい人の分があれば、それを送る
    if (left && !CAM.meter) toast((CLIP_WHY[leftWhy] || CLIP_WHY.other)[2], 'err');
    // 送れなかった動画は、電波があれば少しあとで自動で送り直す（サーバーが混んでいたときも）（F-007）。30秒・1分・…と間をあけて6回まで
    if (left && navigator.onLine && clipAgainN < 6) { clearTimeout(clipAgainT); clipAgainT = setTimeout(() => { clipAgainN++; retryClips(); }, 30000 * (clipAgainN + 1)); }
    if (!left) clipAgainN = 0;
  }
  let clipAgainT = 0, clipAgainN = 0;
  /** サーバーの一覧（state）に、自分のその時刻の動画があるか */
  function clipOnServer(at) {
    const m = me();
    return !!(m && (S.data.clips || []).some((c) => !c.local && c.at === at && c.m === m.id));
  }
  function queueBanner() {
    if (!S.data || !S.data.me) return '';
    const q = qMine();
    const other = qOther().length ? '<div class="banner warn draft clipnote clip-other" role="status">' + icon('alert') + '<span>前にログインしていた人の動画が残っています' +
      '<small>その人がこの端末でログインすると送れます（撮ってから24時間まで）。</small></span><button class="btn small" data-act="clip-drop-other">捨てる</button></div>' : '';
    if (!q.length) return other;
    if (S.clipSending) return other + '<div class="banner" role="status"><span class="spin"></span><span>動画を送っています…</span></div>';
    return other + '<div class="banner warn" role="status">' + icon('alert') + '<span>送れていない動画が' + q.length + '本あります</span>' +
      '<button class="btn small primary" data-act="clip-retry">送る</button><button class="btn small" data-act="clip-drop">捨てる</button></div>';
  }
  /** 動画が取り消されたことを、本人のホームに理由つきで出す（2.32.0-t20）。撮り直せるのはその日のうちだけなので、通知を切っている人も気づけるように。
   *  文は通知（サーバーの opClipCancel_）と同じ。出すのは今日と前の日の分だけ。その日にほかの動画（実施した・確認待ち・送る前）があるとき、手で「実施した」が付いているときは出さない */
  function canceledBanner() {
    const m = me();
    if (!loginAll() || !m) return '';
    const today = S.data.today;
    return [today, L.addDays(today, -1)].map((d) => {
      const day = (S.data.clips || []).filter((c) => c.m === m.id && c.d === d), rec = L.getRec(S.idx, m.id, d);
      if (!day.length || day.some((c) => c.st !== 'canceled') || qMine().some((x) => L.dayOfAt(x.at) === d) || (rec && rec.s === 1)) return '';
      const c = day.slice().sort((a, b) => (a.at < b.at ? 1 : -1)).find((x) => !/動画は1日1本/.test(x.why || '')) || day[0]; // 2本目を自動で外した分より、取り消された分の理由を先に
      const lab = d === today ? clipDayLabel(d) : mdw(d); // 夜中（0〜3時台）は、まだ前の日の分：日付で出す
      return '<div class="banner warn draft clipnote clip-canceled" role="status">' + icon('alert') + '<span>' + lab + 'の動画は取り消されました' + (c.why ? '<small class="why">理由：' + esc(c.why) + '</small>' : '') +
        '<small>' + (d !== today ? 'その日の分はもう撮り直せないので、筋トレしていたら管理者に伝えてください。' : (lab === '今日' ? '今日のうち' : '朝4時まで') + 'に撮り直すと、確認待ちになります。') + '</small></span>' +
        (d === today && mePlayer() ? '<button class="btn small primary" data-act="cam-open">撮り直す</button>' : '') + '</div>';
    }).join('');
  }

  // ---- 動画の一覧・再生 ----
  S.clipCache = {}; S.clipThumb = {}; S.clipUrl = {};
  // 読み込みに失敗した一覧（B-003）。失敗を「読み込み済み」として覚えない：ここに印を付けて［もう一度］を出し、押すか引っぱって更新で読み直す
  S.clipErr = {};
  /** 引っぱって更新・再読み込み：失敗した一覧の印と「確認」の一覧を忘れて、次に開いたときに読み直す */
  function clipsForget() {
    S.clipErr = {};
    if (S.clipCache.queue !== 'loading') delete S.clipCache.queue;
  }
  /** 一覧がまだ無いときの表示：読み込み中か、読み込めなかった（［もう一度］） */
  function clipsPending(key, small) {
    if (S.clipErr[key]) return '<p class="empty' + (small ? ' small' : '') + ' clip-err" role="alert">動画の一覧を読み込めませんでした。<button type="button" class="btn small" data-act="clips-retry" data-key="' + esc(key) + '">もう一度</button></p>';
    return '<p class="empty' + (small ? ' small' : '') + ' loading">読み込んでいます…</p>';
  }
  /** 動画の一覧を読む。opt.ahead：先読み（画面は描き直さない・エラーも出さない・動画は先に取らない） */
  /** 一覧をすぐ出す：読み込み済みならそれ。まだでも、最近7日の分はアプリを開いたときに届いている一覧（サムネイルなし）から作る。
   *  そのうえで裏で最新の一覧を取り直す（届いたら差しかえ）。7日より前で、まだ読んでいなければ undefined */
  const STATE_CLIP_DAYS = 7; // サーバーの state に入っている日数（今日を入れて。clipState_ と同じ）。2.31.1 で35日 → 7日（F-002）
  /** state に動画が入っているいちばん古い日 */
  function clipWin() { return L.addDays(S.data.today, -(STATE_CLIP_DAYS - 1)); }
  function clipsNow(key, from, to, extra) {
    const c = S.clipCache[key];
    if (Array.isArray(c)) return c;
    const own = from < clipWin() || (extra && extra.queue); // 手元に一覧が無い（読めないと何も出せない）
    // 最近7日の分は、手元の一覧（state）と同じもの。state を読んでいる途中・読んだばかり（10秒以内）なら、読みに行かない（2.34.0。前は開くたびに、同じ一覧をもう1回読んでいた）
    const same = !own && !THUMB.old && (S.loading || Date.now() - S.lastLoad < 10000);
    // 手元の一覧を出しておけるので、裏の読み直しに失敗しても知らせない
    if (c === undefined && !S.clipErr[key] && !same) loadClips(key, Object.assign({ from: from, to: to }, extra || {}), own ? null : { quiet: true });
    if (own) return c;
    const mid = extra && extra.memberId;
    const list = (S.data.clips || []).filter((x) => !x.local && x.d >= from && x.d <= to && (!mid || x.m === mid)).sort((a, b) => (a.at < b.at ? 1 : -1));
    if (same && !S.loading) prefetchClips(list);
    return list;
  }
  /** サムネイル：画面に出ている順に、まず端末にしまったもの、なければサーバーから8本ずつ取って、届いたものから絵を入れる */
  const THUMB = {
    db: null, asked: {}, none: {}, busy: 0, old: false,
    open() {
      if (this.db !== null) return Promise.resolve(this.db);
      return new Promise((ok) => {
        try {
          const r = indexedDB.open(SP + 'thumbs', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('t');
          r.onsuccess = () => { this.db = r.result; ok(this.db); };
          r.onerror = () => { this.db = false; ok(false); };
        } catch (e) { this.db = false; ok(false); }
      });
    },
    async getMany(ids) {
      const db = await this.open(), out = {};
      if (!db || !ids.length) return out;
      return new Promise((ok) => {
        try {
          const st = db.transaction('t').objectStore('t');
          let n = ids.length;
          // 2.31.1 から { t: 絵, d: 動画の日 } でしまう（古い端末の、文字だけのものも読む）
          ids.forEach((id) => { const r = st.get(id); r.onsuccess = () => { const v = r.result; if (v) out[id] = typeof v === 'string' ? v : v.t; if (!--n) ok(out); }; r.onerror = () => { if (!--n) ok(out); }; });
        } catch (e) { ok(out); }
      });
    },
    async putMany(map) {
      const db = await this.open();
      if (!db) return;
      try {
        const st = db.transaction('t', 'readwrite').objectStore('t');
        Object.keys(map).forEach((id) => { if (!map[id]) return; const c = findClip(id); st.put({ t: map[id], d: (c && c.d) || S.data.today }, id); });
      } catch (e) { /* しまえなくても動く */ }
    },
    /** 1日1回、90日より前の動画の絵（と、日付の無い古い形のもの）を消す。増え続けないように（F-004） */
    async prune() {
      const today = S.data && S.data.today;
      if (!today || store.get('thumbPrune', '') === today) return;
      const db = await this.open();
      if (!db) return;
      store.set('thumbPrune', today);
      const cut = L.addDays(today, -THUMB_KEEP_DAYS);
      try {
        const cur = db.transaction('t', 'readwrite').objectStore('t').openCursor();
        cur.onsuccess = () => { const c = cur.result; if (!c) return; const v = c.value; if (!v || typeof v === 'string' || !v.d || v.d < cut) c.delete(); c.continue(); };
      } catch (e) { /* 消せなくても動く */ }
    },
    /** ログアウトしたら、この端末の動画の絵を全部消す（ほかの人の動画の絵を残さない） */
    async clear() {
      this.asked = {}; this.none = {};
      const db = await this.open();
      if (!db) return;
      try { db.transaction('t', 'readwrite').objectStore('t').clear(); } catch (e) { /* 次に開いたときに上書き */ }
    }
  };
  const THUMB_KEEP_DAYS = 90;
  function thumbPaint(id) {
    const th = S.clipThumb[id];
    if (!b64ok(th)) return;
    $$('#app .clip-card[data-id="' + id + '"] .clip-ph').forEach((ph) => { const img = document.createElement('img'); img.src = 'data:image/jpeg;base64,' + th; img.alt = ''; img.className = 'th-in'; ph.replaceWith(img); });
  }
  async function wantThumbs() {
    if (!S.data || !loginAll() || THUMB.old) return;
    THUMB.prune();
    const ids = [];
    $$('#app .clip-card[data-id] .clip-ph').forEach((ph) => {
      const id = ph.closest('.clip-card').dataset.id, c = findClip(id);
      if (!id || ids.indexOf(id) >= 0 || S.clipThumb[id] || THUMB.asked[id] || THUMB.none[id] || !c || c.local || c.gone) return;
      ids.push(id);
    });
    if (!ids.length) return;
    ids.forEach((id) => { THUMB.asked[id] = 1; });
    const got = await THUMB.getMany(ids);
    Object.keys(got).forEach((id) => { S.clipThumb[id] = got[id]; thumbPaint(id); });
    const rest = ids.filter((id) => !got[id]);
    for (let i = 0; i < rest.length; i += 8) {
      const part = rest.slice(i, i + 8);
      const run = api('clipThumbs', { ids: part }).then((r) => {
        const put = {};
        part.forEach((id) => { const t = r.th && r.th[id]; if (t) { S.clipThumb[id] = put[id] = t; thumbPaint(id); } else THUMB.none[id] = 1; });
        THUMB.putMany(put);
      }).catch((e) => {
        part.forEach((id) => { delete THUMB.asked[id]; });
        // サーバーが古い（サムネイルだけを取る操作が無い）：前と同じく、一覧と一緒にサムネイルを取り直す
        if (e && e.code === 'unknown_op' && !THUMB.old) { THUMB.old = true; S.clipCache = {}; render(); }
      });
      if (i % 16 === 8 || i + 8 >= rest.length) await run; // 2つずつ並べて取りに行く
    }
  }
  // 先読みの途中でその一覧を開いた（画面が待っている）もの。先読みが終わったら描き直す
  S.clipWait = {};
  async function loadClips(key, payload, opt) {
    const ahead = !!(opt && opt.ahead), quiet = !!(opt && opt.quiet);
    if (S.clipCache[key] && S.clipCache[key] !== 'loading') return S.clipCache[key];
    if (S.clipCache[key] === 'loading') { if (!ahead) S.clipWait[key] = payload; return null; }
    S.clipCache[key] = 'loading';
    if (!ahead) delete S.clipErr[key];
    try {
      const r = await api('clips', THUMB.old ? payload : Object.assign({ nothumb: true }, payload)); // サムネイルは別に、見えるものから（サーバーが古ければ一覧と一緒に）
      r.clips.forEach((c) => { if (c.th) S.clipThumb[c.id] = c.th; });
      S.clipCache[key] = r.clips;
      if (!ahead || S.clipWait[key]) prefetchClips(r.clips);
    } catch (e) {
      delete S.clipCache[key];
      if (e && e.code === 'relogin') return null; // 待っている間にログインが変わった（2.32.0-t20）
      if (!ahead) { S.clipErr[key] = e.message || 'error'; if (!quiet) toast(e.message, 'err'); }
      // 先読みに失敗して、画面が待っていたら、もう一度取りに行く
      if (ahead && S.clipWait[key]) { const pl = S.clipWait[key]; delete S.clipWait[key]; return loadClips(key, pl); }
    }
    const waited = !!S.clipWait[key]; delete S.clipWait[key];
    if (!ahead || waited) renderBg();
    return S.clipCache[key];
  }
  /** 動画を取ってきて、再生できる形（Blob の URL）にする。同じ動画を2回取りに行かない */
  S.clipLoad = {};
  function clipVideoUrl(c, bg) {
    if (S.clipUrl[c.id]) return Promise.resolve(S.clipUrl[c.id]);
    if (S.clipLoad[c.id]) return S.clipLoad[c.id];
    const p = api('clipVideo', { id: c.id }, { bg: !!bg }).then((r) => {
      const bin = atob(r.data), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return clipUrlKeep(c.id, URL.createObjectURL(new Blob([u], { type: r.mime })));
    }).finally(() => { delete S.clipLoad[c.id]; });
    S.clipLoad[c.id] = p;
    return p;
  }
  /** 再生できる形（Blob の URL）は最近の10本だけ持つ。あふれたら古いものから手放す（今再生しているものは残す）（F-005） */
  const CLIP_URL_KEEP = 10;
  let clipUrlOrder = [];
  function clipUrlKeep(id, url) {
    S.clipUrl[id] = url;
    clipUrlOrder = clipUrlOrder.filter((x) => x !== id).concat([id]);
    const v = $('#clip-v'), playing = v ? v.getAttribute('src') : '';
    while (clipUrlOrder.length > CLIP_URL_KEEP) {
      const old = clipUrlOrder.find((x) => S.clipUrl[x] !== playing);
      if (!old) break;
      clipUrlOrder = clipUrlOrder.filter((x) => x !== old);
      try { URL.revokeObjectURL(S.clipUrl[old]); } catch (e) { /* もう手放した */ }
      delete S.clipUrl[old];
    }
    return url;
  }
  /** ログアウトしたときなど：持っている動画を全部手放す */
  function clipUrlsDrop() {
    Object.keys(S.clipUrl || {}).forEach((id) => { try { URL.revokeObjectURL(S.clipUrl[id]); } catch (e) { /* もう手放した */ } });
    S.clipUrl = {}; clipUrlOrder = [];
  }
  /** 一覧を見ていたら、いちばん上の動画を1本だけ裏で先に取っておく（押したらすぐ再生できる）（F-022）。
   *  通信量と「同時に動ける数」を使いすぎないよう、Wi‑Fi のときだけ・一覧を2秒見てから。データセーバーがオンならしない。
   *  Wi‑Fi かどうかがわからない端末（iPhone など）では先読みしない（押してから取る） */
  let prefetchT = 0;
  const onWifi = () => { const c = navigator.connection; return !!(c && !c.saveData && (c.type === 'wifi' || c.type === 'ethernet')); };
  function prefetchClips(list) {
    if (!onWifi()) return;
    const c = (list || []).find((x) => !x.nv && !x.gone && !x.local && x.st !== 'canceled' && !S.clipUrl[x.id]);
    if (!c) return;
    clearTimeout(prefetchT);
    prefetchT = setTimeout(() => {
      if (!$('#app .clip-card[data-id="' + c.id + '"]') || S.clipUrl[c.id] || S.clipLoad[c.id]) return; // 一覧をもう見ていない・もう取った
      clipVideoUrl(c, true).catch(() => { /* 押したときにもう一度 */ });
    }, 2000);
  }
  const memberName = (id) => { const m = (S.data.members || []).find((x) => x.id === id); return m ? m.name : ''; };
  function clipCard(c, opt) {
    const th = b64ok(S.clipThumb[c.id]) ? S.clipThumb[c.id] : '';
    const staff = !!(me() && can('anyStaff'));
    const tag = c.st === 'pending' ? '<span class="clip-tag wait">確認待ち</span>' : c.st === 'canceled' ? '<span class="clip-tag no">取り消し</span>' :
      c.nv ? '<span class="clip-tag wait">動画を送信中</span>' : (staff && c.nf ? '<span class="clip-tag flag">審議 ' + c.nf + '</span>' : '');
    return '<button class="clip-card" data-act="clip-open" data-id="' + esc(c.id) + '">' +
      '<span class="clip-th">' + (th ? '<img src="data:image/jpeg;base64,' + th + '" alt="" loading="lazy">' : '<span class="clip-ph" aria-hidden="true">' + icon('cam') + '</span>') + tag + '</span>' +
      '<span class="clip-meta">' + (opt && opt.noName ? '' : '<b>' + avatarOf(c.m, 'av-xs') + esc(memberName(c.m)) + '</b>') + '<small>' + (opt && opt.date ? mdw(c.d) + ' ' : '') + esc((c.at || '').slice(11, 16)) + '</small></span></button>';
  }
  function vClips() {
    const today = S.data.today, staff = can('anyStaff');
    const tab = S.route.arg === 'queue' && staff ? 'queue' : 'day';
    const day = S.clipDay && S.clipDay <= today ? S.clipDay : today;
    let h = '<div class="toolbar sticky-sub"><div class="seg" role="group" aria-label="動画">' +
      '<button data-act="clips-tab" data-v="day" aria-pressed="' + (tab === 'day') + '">みんなの動画</button>' +
      (staff ? '<button data-act="clips-tab" data-v="queue" aria-pressed="' + (tab === 'queue') + '">確認' + (S.data.clipQueue ? '<span class="badge-n">' + S.data.clipQueue + '</span>' : '') + '</button>' : '') + '</div>' +
      (mePlayer() ? '<button class="btn primary" data-act="cam-open">' + icon('cam') + '撮る</button>' : '') + '</div>';
    if (tab === 'queue') {
      const list = S.clipCache.queue;
      if (list === undefined && !S.clipErr.queue) loadClips('queue', { from: L.addDays(today, -CLIP_KEEP), to: today, queue: true }); // 動画が残っている間の確認待ち・審議すべて（A-003）
      h += '<section class="block"><div class="block-h"><h2>確認が要る動画</h2><span class="count">' + (Array.isArray(list) ? list.length + '本' : '') + '</span></div>' +
        '<p class="lead-line small">取り消された日に撮り直した「確認待ち」と、部員が「審議」を押した動画です。見て「問題なし」か「取り消す」を押してください。</p>' +
        (!Array.isArray(list) ? clipsPending('queue') : list.length ? '<div class="clip-grid">' + list.map((c) => clipCard(c, { date: true })).join('') + '</div>' : '<p class="empty">確認が要る動画はありません。</p>') + '</section>';
      return h;
    }
    const keep = L.addDays(today, -CLIP_KEEP);
    const unit = S.clipUnit || store.get('clipUnit', 'day');
    h += '<div class="clip-unit"><div class="seg" role="group" aria-label="見る単位"><button data-act="clip-unit" data-v="day" aria-pressed="' + (unit === 'day') + '">日</button><button data-act="clip-unit" data-v="week" aria-pressed="' + (unit === 'week') + '">週</button></div></div>';
    if (unit === 'week') {
      // 1週間（月〜日）分をまとめて読み、日ごとに見出しを付けて並べる
      const ws = L.weekStart(day), we = L.addDays(ws, 6), thisWs = L.weekStart(today);
      const from = ws < keep ? keep : ws, to = we > today ? today : we;
      const key = 'w:' + ws, list = clipsNow(key, from, to);
      const pws = L.addDays(ws, -7);
      if (Array.isArray(list) && S.clipCache['w:' + pws] === undefined && L.addDays(pws, 6) >= keep && pws < clipWin()) setTimeout(() => loadClips('w:' + pws, { from: pws < keep ? keep : pws, to: L.addDays(pws, 6) }, { ahead: true }), 300);
      const shown = Array.isArray(list) ? list.filter((c) => c.st !== 'canceled' || can('anyStaff') || (me() && c.m === me().id)) : [];
      const wk = ws === thisWs ? '今週' : ws === L.addDays(thisWs, -7) ? '先週' : (Math.round((L.parse(thisWs) - L.parse(ws)) / 6048e5)) + '週前';
      h += '<div class="pbar clip-pbar"><div class="pnav"><button class="ibtn" data-act="clip-week" data-v="-1" aria-label="前の週"' + (L.addDays(ws, -1) < keep ? ' disabled' : '') + '>' + icon('back') + '</button>' +
        '<div class="plabel"><b>' + wk + '</b><span>' + mdw(ws) + '〜' + mdw(we) + (Array.isArray(list) ? '・' + list.length + '本' : '') + '</span></div>' +
        '<button class="ibtn" data-act="clip-week" data-v="1" aria-label="次の週"' + (ws >= thisWs ? ' disabled' : '') + '>' + icon('next') + '</button></div></div>';
      if (!Array.isArray(list)) return h + '<section class="block">' + clipsPending(key) + '</section>';
      if (!list.length) return h + '<section class="block"><p class="empty">' + (ws === thisWs ? '今週はまだだれも出していません。' : 'この週の動画はありません。') + '</p></section>';
      const days = [];
      for (let d = to; d >= from; d = L.addDays(d, -1)) { const l = list.filter((c) => c.d === d); if (l.length) days.push([d, l]); }
      return h + days.map(([d, l]) => '<section class="block clip-wday"><div class="block-h"><h2>' + mdw(d) + (d === today ? '<small>今日</small>' : d === L.addDays(today, -1) ? '<small>昨日</small>' : '') + '</h2><span class="count">' + l.length + '本</span></div>' +
        '<div class="clip-grid">' + l.map((c) => clipCard(c)).join('') + '</div></section>').join('');
    }
    const list = clipsNow('d:' + day, day, day);
    // 前の日の一覧も先に取っておく（「＜」ですぐ出る）。最近7日の分は手元にあるので、それより前の日だけ
    const prev = L.addDays(day, -1);
    if (Array.isArray(list) && S.clipCache['d:' + prev] === undefined && prev >= keep && prev < clipWin()) setTimeout(() => loadClips('d:' + prev, { from: prev, to: prev }, { ahead: true }), 300);
    const n = Array.isArray(list) ? list.length : (S.data.clips || []).filter((c) => c.d === day && c.st !== 'canceled').length;
    h += '<div class="pbar clip-pbar"><div class="pnav"><button class="ibtn" data-act="clip-day" data-v="-1" aria-label="前の日"' + (prev < keep ? ' disabled' : '') + '>' + icon('back') + '</button>' +
      '<div class="plabel"><b>' + (day === today ? '今日' : day === L.addDays(today, -1) ? '昨日' : (Math.round((L.parse(today) - L.parse(day)) / 864e5)) + '日前') + '</b><span>' + mdw(day) + '・' + n + '本</span></div>' +
      '<button class="ibtn" data-act="clip-day" data-v="1" aria-label="次の日"' + (day >= today ? ' disabled' : '') + '>' + icon('next') + '</button></div></div>';
    h += '<section class="block">' + (!Array.isArray(list) ? clipsPending('d:' + day)
      : list.length ? '<div class="clip-grid">' + list.map((c) => clipCard(c)).join('') + '</div>'
        : '<p class="empty">' + (day === today ? 'まだだれも出していません。' + (mePlayer() ? '「撮る」から今日の1本を出そう。' : '') : 'この日の動画はありません。') + '</p>') + '</section>';
    return h;
  }
  /** ホームの「今日の動画」に並べるもの（送っている途中の自分の動画＝仮の行も先頭に） */
  function homeStrip() {
    const today = S.data.today, l = clipsNow('d:' + today, today, today), lst = Array.isArray(l) ? l : [];
    return (S.data.clips || []).filter((c) => c.local && c.d === today && !lst.some((x) => x.id === c.id)).concat(lst);
  }
  /** ホームの「今日の動画」 */
  function homeClips() {
    if (!loginAll()) return '';
    const today = S.data.today;
    const list = clipsNow('d:' + today, today, today);
    const own = me() ? (S.data.clips || []).filter((c) => c.m === me().id && c.d === today && c.st !== 'canceled') : [];
    const mine = own.some((c) => c.st === 'ok'), wait = !mine && own.length > 0;
    const held = !mine && !wait && qMine().some((x) => L.dayOfAt(x.at) === today);
    const strip = homeStrip();
    const q = can('anyStaff') && S.data.clipQueue ? '<a class="banner warn" href="#clips/queue">' + icon('alert') + '<span>確認が要る動画が' + S.data.clipQueue + '本あります</span></a>' : '';
    return q + '<section class="block home-clips"><div class="block-h"><h2>今日の動画</h2><a class="more" href="#clips">すべて見る</a></div>' +
      (mePlayer() ? (mine ? '<p class="clip-done">' + icon('check') + '今日の1本は出しました' + (qMine().some((x) => L.dayOfAt(x.at) === today) ? '<small>' + (S.clipSending ? '<span class="spin"></span>動画を送っています…' : '動画はまだ送れていません') + '</small>' : '') + '</p>' : wait ? '<p class="clip-done wait">確認待ちです。幹部が確認すると「実施した」になります</p>' : held ? '<p class="clip-done wait">' + (S.clipSending ? '<span class="spin"></span>今日の1本を送っています…' : '今日の1本はまだ送れていません。電波のよい所で「送る」を押してください') + '</p>' : '<button class="btn primary wide cam-cta" data-act="cam-open">' + icon('cam') + '今日の1本を撮る（' + CLIP_SEC + '秒）</button>') : '') +
      homeWkCta(mine || wait || held) +
      (strip.length ? '<div class="clip-strip">' + strip.slice(0, 12).map((c) => clipCard(c)).join('') + '</div>' : Array.isArray(list) ? '<p class="empty small">まだだれも出していません。</p>' : '') + '</section>';
  }
  /** 部員ページの動画：カレンダーで見ている月の分（動画は3か月で消える） */
  const memberClipKey = (id, mo) => 'm:' + id + ':' + mo.from.slice(0, 7);
  function memberClips(id, mo) {
    if (!loginAll()) return '';
    const today = S.data.today, key = memberClipKey(id, mo), keep = L.addDays(today, -CLIP_KEEP);
    const head = '<section class="block"><div class="block-h"><h2>動画（' + +mo.from.slice(5, 7) + '月）</h2><span class="count">3か月で消えます</span></div>';
    if (mo.to < keep) return head + '<p class="empty small">この月の動画は、もう消えています（3か月で消えます）。</p></section>';
    const list = clipsNow(key, mo.from < keep ? keep : mo.from, mo.to > today ? today : mo.to, { memberId: id });
    return head + (!Array.isArray(list) ? clipsPending(key, true) : list.length ? '<div class="clip-grid">' + list.map((c) => clipCard(c, { date: true, noName: true })).join('') + '</div>' : '<p class="empty small">この月の動画はありません。</p>') + '</section>';
  }
  /** その人の、日付ごとの動画（見られるもの：消えていない・下書きでない）。部員のページのカレンダーと履歴から開く。1日に何本かあれば、実施した＞確認待ち＞取り消し、同じなら新しい方 */
  function clipDayMap(mid, mo) {
    const out = {};
    if (!loginAll()) return out;
    const rank = (c) => (c.st === 'ok' ? 3 : c.st === 'pending' ? 2 : 1);
    const ck = mo ? S.clipCache[memberClipKey(mid, mo)] : null;
    const list = (Array.isArray(ck) ? ck : []).concat((S.data.clips || []).filter((c) => c.m === mid));
    list.forEach((c) => {
      if (c.m !== mid || c.gone || c.local || c.st === 'draft') return;
      const o = out[c.d];
      if (!o || rank(c) > rank(o) || (rank(c) === rank(o) && String(c.at) > String(o.at))) out[c.d] = c;
    });
    return out;
  }
  function findClip(id) {
    for (const k of Object.keys(S.clipCache)) { const l = S.clipCache[k]; if (Array.isArray(l)) { const c = l.find((x) => x.id === id); if (c) return c; } }
    return (S.data.clips || []).find((x) => x.id === id) || (CLIPSEQ && CLIPSEQ.list.find((x) => x.id === id)) || null;
  }
  // ---------- 続けて見る（2.33.0）：一覧から開いた動画は、横に払う・「＜」「＞」・←→キーで、一覧の並びのまま前後へ ----------
  // CLIPSEQ：いま見ている並び { list（動画）, id（いま出しているもの）, queue（「確認」の一覧か）, moved（1回でも次へ進んだか） }。1本だけ開いたとき（カレンダー・履歴）は null
  let CLIPSEQ = null;
  /** 押したカードから、その一覧の並びを作る。ホームは今日の全部（画面に出ている12本より後ろも）、動画の画面は出ている全部（週は日をまたいで続く） */
  function clipSeqOf(el) {
    if (!el || !el.closest) return null;
    let list = [];
    if (el.closest('.clip-strip')) list = homeStrip();
    else if (el.closest('.clip-grid')) list = $$('#main .clip-grid .clip-card[data-id]').map((x) => findClip(x.dataset.id));
    const seen = {}; list = list.filter((c) => c && !seen[c.id] && (seen[c.id] = 1));
    return list.length > 1 || (S.route.name === 'clips' && S.route.arg === 'queue') ? { list: list, id: '', queue: S.route.name === 'clips' && S.route.arg === 'queue', moved: false } : null;
  }
  const clipAt = (id) => (CLIPSEQ ? CLIPSEQ.list.findIndex((c) => c.id === id) : -1);
  /** d：1＝次・-1＝前。端なら、行き止まりとわかる小さな動きだけ */
  function clipMove(d) {
    if (!CLIPSEQ || !$('#sheet-root .clip-player')) return;
    const c = CLIPSEQ.list[clipAt(CLIPSEQ.id) + d];
    if (!c) { const p = $('#sheet-root .clip-player'); p.classList.remove('nudge'); void p.offsetWidth; p.classList.add('nudge'); return; }
    CLIPSEQ.moved = true; tick(5);
    openClip(c.id, CLIPSEQ, d);
  }
  /** 次の1本を裏で取っておく：確認のときと、続けて見ているとき。はじめの1本のときは Wi‑Fi だけ（1本しか見ない人の通信を増やさない）。データセーバーではしない */
  function clipAhead() {
    const n = CLIPSEQ && CLIPSEQ.list[clipAt(CLIPSEQ.id) + 1], net = navigator.connection;
    if (!n || n.nv || n.gone || n.local || S.clipUrl[n.id] || S.clipLoad[n.id] || (net && net.saveData) || !(CLIPSEQ.queue || CLIPSEQ.moved || onWifi())) return;
    clipVideoUrl(n, true).catch(() => { /* 開いたときにもう一度 */ });
  }
  /** 「確認」の一覧で1本終わったら、次の動画へ。なければ閉じる。戻り値：次があれば true（自分の動画は判断できないので飛ばす） */
  function clipQueueNext(id) {
    const i = clipAt(id), my = (me() || {}).id;
    if (!CLIPSEQ || !CLIPSEQ.queue || i < 0) { closeSheet(); return false; }
    const n = CLIPSEQ.list.slice(i + 1).find((c) => c.m !== my);
    CLIPSEQ.list.splice(i, 1);
    if (!n) { closeSheet(); return false; }
    openClip(n.id, CLIPSEQ, 1);
    return true;
  }
  (function clipSwipe() { // 指で横に払う（動画の上で）。動画は指についてくる
    let st = null;
    const player = (t) => (CLIPSEQ && CLIPSEQ.list.length > 1 && t.closest ? t.closest('#sheet-root .clip-player') : null);
    document.addEventListener('touchstart', (ev) => {
      const p = ev.touches.length === 1 && player(ev.target);
      st = p ? { p: p, x: ev.touches[0].clientX, y: ev.touches[0].clientY, t: performance.now(), dx: 0, on: false } : null;
    }, { passive: true });
    document.addEventListener('touchmove', (ev) => {
      if (!st) return;
      const dx = ev.touches[0].clientX - st.x, dy = ev.touches[0].clientY - st.y;
      if (!st.on) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { st = null; return; } if (Math.abs(dx) < 10) return; st.on = true; st.p.classList.add('dragging'); }
      const end = !CLIPSEQ.list[clipAt(CLIPSEQ.id) + (dx < 0 ? 1 : -1)];
      st.dx = dx; st.p.style.transform = 'translateX(' + (end ? dx / 5 : dx) + 'px)';
    }, { passive: true });
    const end = (ev) => {
      const s = st; st = null;
      if (!s || !s.on) return;
      s.p.classList.remove('dragging'); s.p.style.transform = '';
      if (ev.type === 'touchend' && (Math.abs(s.dx) > 70 || (Math.abs(s.dx) > 24 && Math.abs(s.dx) / Math.max(1, performance.now() - s.t) > .4))) clipMove(s.dx < 0 ? 1 : -1);
    };
    document.addEventListener('touchend', end); document.addEventListener('touchcancel', end);
    document.addEventListener('keydown', (ev) => {
      if ((ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') || !CLIPSEQ || !$('#sheet-root .clip-player') || $('.vplayer') || /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) return;
      ev.preventDefault(); clipMove(ev.key === 'ArrowRight' ? 1 : -1);
    });
  })();
  /** 審議を押す・外す。押したらすぐ画面に出す（サーバーには裏で送る。送れなかったら元に戻す）。reason：審議の理由（任意。2.31.6） */
  async function flagSend(c, el, reason) {
    const want = !c.mine;
    clipUpdated({ id: c.id, mine: want });
    if (el) { el.classList.toggle('on', want); el.setAttribute('aria-pressed', String(want)); el.textContent = want ? '審議を取り消す' : '審議'; }
    toast(want ? '審議にしました。幹部が動画を確認します' : '審議を取り消しました');
    S.flagBusy = true;
    try { const r = await api('clipFlag', { id: c.id, on: want, reason: want ? reason || '' : '' }); clipUpdated(r.clip); }
    catch (e) {
      clipUpdated({ id: c.id, mine: !want });
      toast('審議を送れませんでした：' + e.message, 'err');
      if (e.code === 'canceled' || e.code === 'gone') { closeSheet(); S.clipCache = {}; await loadState(); render(); } // ほかの幹部が先に取り消した・消えた：一覧を読み直す（A-022）
      else if ($('.sheet [data-act="clip-flag"][data-id="' + c.id + '"]')) openClip(c.id, CLIPSEQ);
    } finally { S.flagBusy = false; }
  }
  /** 幹部に見せる「審議を押した人」（2.31.3）。理由を書いた人は、名前のあとに理由も出す（2.31.6） */
  function flagByHtml(c) {
    const fw = c.fw && typeof c.fw === 'object' ? c.fw : {};
    const nm = (id) => esc(memberName(id) || '名簿にいない人');
    if (!c.fb.some((id) => fw[id])) return '<p class="clip-flag-by">審議を押した人：' + c.fb.map(nm).join('・') + '<small>（幹部にだけ見えます）</small></p>';
    return '<div class="clip-flag-by"><p>審議を押した人<small>（名前と理由は幹部にだけ見えます）</small></p><ul class="clip-flag-why">' +
      c.fb.map((id) => '<li><b>' + nm(id) + '</b>' + (fw[id] ? '<span>' + esc(fw[id]) + '</span>' : '<span class="none">理由なし</span>') + '</li>').join('') + '</ul></div>';
  }
  /** seq：続けて見る並び（clipSeqOf）。dir：次へ（1）・前へ（-1）で開いたとき */
  async function openClip(id, seq, dir) {
    const c = findClip(id);
    if (!c) return;
    CLIPSEQ = seq || null;
    if (CLIPSEQ) CLIPSEQ.id = c.id;
    const at = clipAt(c.id), many = CLIPSEQ && CLIPSEQ.list.length > 1;
    const m = me(), staff = can('anyStaff'), own = m && m.id === c.m;
    const name = memberName(c.m);
    const acts = [], live = c.st !== 'canceled' && !c.gone; // 3か月たって消えた動画には、審議・確認・取り消しをしない（A-003）
    if (m && m.perm !== 'guest' && !own && live && !c.local) acts.push('<button class="btn' + (c.mine ? ' on' : '') + '" data-act="clip-flag" data-id="' + esc(c.id) + '" aria-pressed="' + !!c.mine + '">' + (c.mine ? '審議を取り消す' : '審議') + '</button>');
    if (staff && live && own) acts.push('<p class="clip-own-note">自分の動画は、ほかの幹部が確認します。</p>'); // E-005
    const wkb = own && mePlayer() && loginAll() && Array.isArray(S.wk[c.m]) && c.st !== 'canceled' ? wkDayBtn(c.m, c.d, ' small') : ''; // 2.30.0：自分の動画から、その日のやったメニューへ
    if (staff && live && !own) {
      if (c.st === 'pending' || c.nf) acts.push('<button class="btn primary" data-act="clip-approve" data-id="' + esc(c.id) + '">' + (c.st === 'pending' ? '確認して「実施した」に' : '問題なし') + '</button>');
      acts.push('<button class="btn danger" data-act="clip-cancel-open" data-id="' + esc(c.id) + '">取り消す</button>');
    }
    openSheet(name + '・' + mdw(c.d) + ' ' + (c.at || '').slice(11, 16),
      '<div class="clip-player' + (dir && !reduceMotion() ? (dir > 0 ? ' in-next' : ' in-prev') : '') + '"><video id="clip-v" data-id="' + esc(c.id) + '" playsinline muted loop autoplay' + (b64ok(S.clipThumb[c.id]) ? ' poster="data:image/jpeg;base64,' + S.clipThumb[c.id] + '"' : '') + '></video><p class="clip-load" id="clip-load"><span class="spin"></span>読み込んでいます…</p>' +
      (many ? '<button type="button" class="clip-nav prev" data-act="clip-prev" aria-label="前の動画"' + (at <= 0 ? ' disabled' : '') + '>' + icon('back') + '</button><button type="button" class="clip-nav next" data-act="clip-next" aria-label="次の動画"' + (at >= CLIPSEQ.list.length - 1 ? ' disabled' : '') + '>' + icon('next') + '</button>' +
        '<span class="clip-pos num" aria-label="' + CLIPSEQ.list.length + '本のうち' + (at + 1) + '本目">' + (at + 1) + ' / ' + CLIPSEQ.list.length + '</span>' : '') + '</div>' +
      (c.st === 'pending' ? '<p class="note">取り消された日に撮り直した動画です。幹部が確認すると「実施した」になります。</p>' : '') +
      (c.st === 'canceled' ? '<p class="note err">取り消されました' + (c.why ? '（' + esc(c.why) + '）' : '') + '。</p>' : '') +
      (c.gone && c.st !== 'canceled' ? '<p class="note">3か月たったので、動画は消えました。</p>' : '') +
      (c.st !== 'canceled' && !c.local ? stampBar(c.m, 'c:' + c.id) : '') +
      (staff && !own && Array.isArray(c.fb) && c.fb.length ? flagByHtml(c) : '') + // 2.31.3・理由は 2.31.6
      (acts.length ? '<div class="toolbar clip-acts">' + acts.join('') + '</div>' : '') +
      (acts.length && acts[0].indexOf('clip-flag') >= 0 ? '<p class="clip-flag-note">「審議」は、筋トレしているように見えないときに押します。幹部が動画を見て判断します。理由も書けます（任意）。押した人の名前と理由は幹部にだけ見えます（動画を出した本人には伝わりません）。</p>' : '') +
      // 2.31.6：審議の理由（任意）。「審議」を押すと出る。空のままでも押せる
      (acts.length && acts[0].indexOf('clip-flag') >= 0 ? '<div class="clip-flag-form" id="clip-flag-form" hidden><form data-form="clipflag" class="form"><input type="hidden" name="id" value="' + esc(c.id) + '">' +
        '<label>審議の理由<span class="opt">任意・幹部にだけ見えます</span><input name="reason" maxlength="80" placeholder="例：途中から筋トレしていない" autocomplete="off"></label>' +
        '<p class="form-err" role="alert" hidden></p><div class="actions"><button type="button" class="btn" data-act="clip-flag-close">やめる</button><button class="btn primary" type="submit">審議にする</button></div></form></div>' : '') +
      '<div class="clip-cancel" id="clip-cancel" hidden><form data-form="clipcancel" class="form"><input type="hidden" name="id" value="' + esc(c.id) + '">' +
      '<label>取り消す理由<span class="opt">任意・本人に届きます</span><input name="reason" maxlength="80" placeholder="例：ジムで撮った動画ではない"></label>' +
      '<p class="form-err" role="alert" hidden></p><div class="actions"><button type="button" class="btn" data-act="clip-cancel-close">やめる</button><button class="btn danger" type="submit">取り消す</button></div></form></div>' +
      (wkb ? '<div class="toolbar clip-wk">' + wkb + '</div>' : '') +
      '<p class="hint clip-who"><a href="#member/' + encodeURIComponent(c.m) + '">' + avatarOf(c.m, 'av-sm') + esc(name) + ' さんのページへ</a></p>');
    try {
      let url = S.clipUrl[c.id];
      if (!url && c.nv && own) {
        // まだ送っている途中の自分の動画は、スマホにしまってあるものを見せる
        const it = await CLIPQ.get(c.at);
        if (it && it.buf) url = clipUrlKeep(c.id, URL.createObjectURL(new Blob([it.buf], { type: it.mime })));
      }
      if (!url) url = await clipVideoUrl(c);
      const v = $('#clip-v');
      if (v && v.dataset.id === c.id) { // 待っている間に、ほかの動画へ移っていたら入れない（2.33.0）
        v.src = url;
        v.play().catch(() => {});
        v.onerror = () => { const l = $('#clip-load'); if (l) { l.hidden = false; l.textContent = 'このスマホでは再生できない形式でした（' + esc(c.id) + '）。'; } };
        const l = $('#clip-load'); if (l) l.hidden = true;
        clipAhead();
      }
    } catch (e) { const v = $('#clip-v'), l = $('#clip-load'); if (l && v && v.dataset.id === c.id) l.textContent = e.message; }
  }
  function clipUpdated(c) {
    Object.keys(S.clipCache).forEach((k) => { const l = S.clipCache[k]; if (Array.isArray(l)) { const i = l.findIndex((x) => x.id === c.id); if (i >= 0) l[i] = Object.assign({}, l[i], c); } });
    const l2 = S.data.clips || [];
    const j = l2.findIndex((x) => x.id === c.id);
    if (j >= 0) l2[j] = Object.assign({}, l2[j], c);
    const k = clipAt(c.id); if (k >= 0) CLIPSEQ.list[k] = Object.assign({}, CLIPSEQ.list[k], c); // 続けて見ている並びの控えも
  }

  // ---- 管理者：部員の登録・見るだけの人 ----
  function openRegs() {
    const list = sortMembers(S.data.members.filter((x) => x.active && x.perm !== 'admin' && (x.player || x.perm !== 'member'))); // 自分で登録する人（管理者以外）
    const reg = (S.data.regs || {});
    openSheet('部員の登録',
      '<p class="lead-line small">部員（マネージャー・主将・副主将も）は自分で名前を選んで登録します。本人ではない人が登録していたら「登録を消す」を押してください。本人がもう一度登録できます。</p>' +
      '<p class="reg-n"><b>登録済み ' + list.filter((x) => reg[x.id]).length + ' / ' + list.length + '人</b>' + (list.some((x) => !reg[x.id]) ? '<small>まだの人：' + list.filter((x) => !reg[x.id]).map((x) => esc(x.name)).join('、') + '</small>' : '<small>全員が登録しました</small>') + '</p>' +
      '<ul class="exlist">' + list.map((x) => '<li><span class="ex-r"><b>' + esc(x.name) + '</b><small>' + esc(x.grade || '') + (x.perm !== 'member' ? '・' + PERM[x.perm] : '') + '・' + (reg[x.id] ? '登録済み' : '未登録') + '</small></span>' +
        (reg[x.id] ? '<span class="pr-a"><button class="btn small" data-act="unreg" data-id="' + x.id + '">登録を消す</button></span>' : '<span></span>') + '</li>').join('') + '</ul>', { wide: true });
  }
  async function openGuests() {
    const g = S.data.guests || [];
    openSheet('見るだけの人',
      '<p class="lead-line small">監督・コーチ・OB など、部員名簿にいない人の登録です。ランキング・カレンダー・動画を見られます（動画は出せません）。作ると最初の暗証番号が出るので、本人に直接伝えてください。</p>' +
      (g.length ? '<ul class="exlist">' + g.map((x) => '<li><span class="ex-r"><b>' + esc(x.name) + '</b><small>' + esc(x.note || '') + '</small></span><span class="pr-a">' +
        '<button class="btn small" data-act="guest-reissue" data-id="' + esc(x.id) + '">暗証番号を出し直す</button><button class="textbtn" data-act="guest-del" data-id="' + esc(x.id) + '">消す</button></span></li>').join('') + '</ul>' : '<p class="empty small">まだいません。</p>') +
      '<form data-form="guest" class="form"><label>名前<input name="name" maxlength="30" required></label><label>メモ<span class="opt">任意</span><input name="note" maxlength="60" placeholder="例：監督"></label>' +
      '<p class="form-err" role="alert" hidden></p><div class="actions"><button class="btn primary" type="submit">追加して暗証番号を出す</button></div></form>', { wide: true });
  }
  function lockedView() {
    return '<div class="gate"><div class="boot-mark" aria-hidden="true">' + jersey({ num: '', front: true }) + '</div><h1>KURFC 筋トレ</h1>' +
      '<form data-form="gate" class="form"><label>部の合言葉<input type="password" name="pass" autocomplete="off" required autofocus></label>' +
      '<p class="form-err" hidden></p><button class="btn primary wide" type="submit">開く</button></form>' +
      '<button class="linkbtn" data-act="login">管理者・マネージャー・主将・副主将のログイン</button></div>';
  }

  function putStamp(x) {
    if (!S.stampMap) S.stampMap = {};
    S.stampMap[x.t + '|' + x.e] = x;
    const list = S.data.stamps || (S.data.stamps = []);
    const i = list.findIndex((y) => y.t === x.t && y.e === x.e);
    if (i >= 0) list[i] = Object.assign({}, list[i], x); else list.push(Object.assign({ at: '' }, x));
    $$('.stamps').forEach((b) => { if (b.dataset.t === x.t && b.dataset.e === x.e) b.outerHTML = stampBar(x.t, x.e, { small: b.classList.contains('small') }); });
  }
  const STAMP_BUSY = {};
  /** スタンプを押したときの小さな演出 */
  function burst(r, k) {
    const span = document.createElement('span');
    span.className = 'burst'; span.textContent = (STAMPS.find((x) => x[0] === k) || ['', '✨'])[1];
    span.style.left = (r.left + r.width / 2) + 'px'; span.style.top = r.top + 'px';
    document.body.appendChild(span); setTimeout(() => span.remove(), 700);
  }
  function rerenderKeepGuide() {
    if (S.data) render();
    if (SETUP) renderSetup(); else if ($('#guide-root').innerHTML && !$('#guide-root .icon-ask')) openGuide(guideStep);
  }

  // ===== src/app/45-back.js：スマホの「戻る」・見ていた場所に戻す・通知から直接開く（2.33.0） =====
  // ---------- 「戻る」は、開いているものだけを閉じる ----------
  // 入力画面・カメラ・紹介・全画面の動画は、開いてもアドレス（#home など）が変わらない。前は「戻る」を押すと、それを閉じずにアプリが終わったり、うしろの画面だけが変わったりしていた。
  // 開いている数だけ、履歴に「仮の1歩」を足しておく。「戻る」でその1歩が減ったら、いちばん上のものだけを閉じる。×などで閉じたときは、足した1歩をこちらで戻しておく。
  // 履歴の1つ1つに印（history.state）を付ける：i＝何番目の画面か・ov＝その上に開いているものの数（仮の1歩）
  const NAVI = { i: 0, ov: 0, busy: 0, timer: 0, y: {}, tapY: 0, tapAt: -1e9, next: '' };
  try { history.scrollRestoration = 'manual'; } catch (e) { /* 古いブラウザ */ }
  const naviState = () => { const s = history.state; return s && s.kt ? s : null; };
  /** 履歴に印を付ける。push：1歩足す・そうでなければ今の1つを書きかえる */
  function naviPut(i, ov, push, url) {
    try {
      const st = { kt: 1, i: i, ov: ov || 0 };
      if (push) history.pushState(st, ''); else if (url) history.replaceState(st, '', url); else history.replaceState(st, '');
      NAVI.i = i; NAVI.ov = ov || 0;
      return true;
    } catch (e) { return false; } // 短い時間に何十回も足すと断るブラウザがある：そのときは前と同じ動きになるだけ
  }
  /** いま開いているもの（上にあるものから） */
  function naviLayers() {
    const l = [];
    if ($('.vplayer:not(.out)')) l.push('video');
    if ($('#guide-root .guide')) l.push('guide');
    if ($('#cam-root .cam')) l.push('cam');
    if ($('#sheet-root .sheet')) { if (AI.view === 'hist' && $('#sheet-root .sheet.chat')) l.push('aihist'); l.push('sheet'); }
    return l;
  }
  /** 開いているものの数と、履歴に足した数をそろえる */
  function naviSync() {
    clearTimeout(NAVI.timer); NAVI.timer = 0;
    if (NAVI.busy) return; // 戻している途中：終わったら、もう一度ここに来る
    const want = naviLayers().length;
    if (want > NAVI.ov) { while (NAVI.ov < want && naviPut(NAVI.i, NAVI.ov + 1, true)); return; }
    if (want < NAVI.ov) {
      NAVI.busy = setTimeout(naviDone, 1000); // 戻った知らせが来ないときも、止まったままにしない
      history.go(want - NAVI.ov);
    }
  }
  /** 開いた・閉じたあとに呼ぶ。開いたらすぐ足す。閉じたときは少し待つ（すぐ次のものを開く・ほかの画面へ移ることがあるので） */
  function naviWatch() {
    const want = naviLayers().length;
    if (want > NAVI.ov) naviSync();
    else if (want < NAVI.ov) { clearTimeout(NAVI.timer); NAVI.timer = setTimeout(naviSync, 80); }
  }
  /** こちらから戻し終わった */
  function naviDone() {
    clearTimeout(NAVI.busy); NAVI.busy = 0;
    const s = naviState(), h = NAVI.next;
    if (s) { NAVI.i = s.i; NAVI.ov = s.ov; }
    NAVI.next = '';
    if (h) location.hash = h; else naviSync();
  }
  /** ほかの画面へ移る。履歴を戻している途中なら、終わってから移る（途中で移ると、戻す動きで移る前の画面に引き戻される） */
  function goHash(h) { if (NAVI.busy) NAVI.next = h; else location.hash = h; }
  /** 「戻る」で、いちばん上のものを1つ閉じる（×や「閉じる」を押したときと同じ）。閉じてはいけないものは、そのまま残る */
  function naviClose(k) {
    if (k === 'video') closeVideo();
    else if (k === 'guide') {
      if (SETUP) { if (SETUP.i) setupGo(-1); return; } // はじめの設定：前の1枚へ（1枚目では閉じない）
      const a = ['guide-prev', 'news-close', 'icon-ask-later', 'tour-later', 'guide-close'].find((x) => $('#guide-root [data-act="' + x + '"]'));
      if (a) acts[a](); else closeGuide();
    } else if (k === 'cam') acts['cam-close'](); // 撮った動画があれば「送らずに閉じますか？」と聞く
    else if (k === 'aihist') acts['ai-back'](); // AIの「これまでの会話」→ 会話へ
    else if (EXS) exsClose(); // 種目の候補が出ているときは、候補だけ閉じる
    else if (!sheetLocked) sheetDismiss();
  }
  window.addEventListener('popstate', () => {
    const s = naviState(), same = location.hash === prevHash;
    if (NAVI.busy) { if (same) naviDone(); return; }
    if (!same) return; // 画面が変わった：hashchange のほうで片づける
    if (!s) { naviPut(NAVI.i, NAVI.ov); naviWatch(); return; } // 印のない1つに来た（ほかの仕組みで書きかわった）：付け直す
    NAVI.i = s.i; NAVI.ov = s.ov;
    const l = naviLayers();
    for (let k = 0; k < l.length - s.ov; k++) naviClose(l[k]);
    naviWatch();
  });
  // 開く・閉じるところは何十か所もあるので、入れ物の中身が変わったのを見て数をそろえる
  (function naviEyes() {
    const eye = new MutationObserver(naviWatch);
    ['#guide-root', '#cam-root'].forEach((q) => eye.observe($(q), { childList: true }));
    eye.observe(document.body, { childList: true }); // 全画面の動画
    new MutationObserver(() => { formOpened(); naviWatch(); }).observe($('#sheet-root'), { childList: true });
  })();

  // ---------- 一覧に戻ったら、見ていた場所に戻す ----------
  // 画面ごとに、離れるときの位置を覚えておく（ブラウザの自動の復元は、画面を作り直すと効かないので使わない）
  document.addEventListener('click', (ev) => {
    NAVI.tapY = window.scrollY; NAVI.tapAt = performance.now(); // リンクを押すとブラウザが先に動かすことがあるので、押したときの位置を使う
    const a = ev.target.closest && ev.target.closest('a[href^="#"]');
    if (!a || a.dataset.act || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    const h = a.getAttribute('href');
    if (h === (location.hash || '#home')) { // 今の画面へのリンク：開いているものを閉じる。下のタブ・上の校章なら、いちばん上へ
      ev.preventDefault();
      if ($('#sheet-root .sheet')) { if (!sheetLocked) sheetDismiss(); } else if (a.closest('.nav, .top')) window.scrollTo({ top: 0, behavior: reduceMotion() ? 'auto' : 'smooth' });
    } else if (NAVI.busy) { ev.preventDefault(); NAVI.next = h; }
  }, true);
  /** 画面（アドレス）が変わったときに、いちばん先に呼ぶ。「戻る」で来たときは { y: 前に見ていた場所 }、進んだときは null */
  function naviEnter() {
    const s = naviState();
    NAVI.y[NAVI.i] = !s && performance.now() - NAVI.tapAt < 1500 ? NAVI.tapY : window.scrollY;
    if (s) { NAVI.i = s.i; NAVI.ov = s.ov; return { y: NAVI.y[s.i] || 0 }; }
    Object.keys(NAVI.y).forEach((k) => { if (+k > NAVI.i) delete NAVI.y[k]; });
    naviPut(NAVI.i + 1, 0);
    return null;
  }
  let naviYTimer = 0;
  /** 前に見ていた場所へ。中身があとから届いて、まだそこまで長くないときは、届くのを待ってもう一度（自分で動かしたらやめる） */
  function naviScroll(y) {
    clearInterval(naviYTimer);
    window.scrollTo(0, y);
    if (!(y > 0) || window.scrollY >= y - 2) return;
    const at = NAVI.i, t0 = Date.now(), evs = ['touchstart', 'wheel', 'keydown', 'mousedown'];
    const stop = () => { clearInterval(naviYTimer); evs.forEach((e) => window.removeEventListener(e, stop)); };
    evs.forEach((e) => window.addEventListener(e, stop, { passive: true }));
    naviYTimer = setInterval(() => {
      if (NAVI.i !== at || Date.now() - t0 > 3000) { stop(); return; }
      window.scrollTo(0, y);
      if (window.scrollY >= y - 2) stop();
    }, 120);
  }
  /** 起動したとき。開き直し（再読み込み）なら、前の印の続きから */
  function naviBoot() {
    const s = naviState();
    if (s) { NAVI.i = s.i; NAVI.ov = s.ov; } else naviPut(0, 0);
    naviWatch();
  }

  // ---------- 通知から直接開く先（2.33.0） ----------
  // #home/exreq＝免除の申し込み（認める画面）・#member/部員ID/exempt＝その人の免除。開いたらアドレスはふつうの画面に戻す（同じ通知をもう一度押しても開くように）
  let deepBusy = false;
  async function openDeep() {
    const r = S.route, ex = r.name === 'home' && r.arg === 'exreq', own = r.name === 'member' && r.sub === 'exempt';
    if ((!ex && !own) || deepBusy || !S.data || gated() || !me()) return;
    const h = ex ? '#home' : '#member/' + r.arg;
    naviPut(NAVI.i, NAVI.ov, false, h); prevHash = h;
    if (ex) r.arg = ''; else r.sub = '';
    if (ex && !S.data.exJudge) return;
    deepBusy = true;
    try {
      if (ex) openSheet('免除の申し込み', '<p class="empty small loading">読み込んでいます…</p>');
      else S.memberTab = 'rec';
      if (Date.now() - S.lastLoad > 5000) { await loadState(); renderBg(); } else if (own) render(); // 前に読んだ情報のままだと、いま届いた分が入っていない
      if (ex) { if ($('#sheet-root .sheet')) openExReqs(); return; }
      const sel = () => $('#app .exempt-sec'), el = S.route.name === 'member' && sel();
      if (el) aiSpotOn({ r: 'member', sel: sel }, el);
    } finally { deepBusy = false; }
  }
  // ===== src/app/46-form.js：入力のしやすさ（入れかけを15分残す・保存ボタンをいつも下に・Enter で次の欄・数字は押したら打ち直せる）（2.33.0） =====
  // ---------- 入れかけを15分残す ----------
  // 外側を押した・下に引いた・「戻る」・×・やめる、のどれで閉じても、15分のあいだは同じ画面を開くと続きから入れられる。
  // 残すのはこのタブの中だけ（sessionStorage。アプリを閉じると消える）で、部員ごとに分ける。保存できたら消す。ログアウトでも消す（forgetSeen）。
  // 残すのは下の画面だけ。暗証番号・合言葉・APIキーを入れる画面は、入れない。やったメニューは、前からある自分の下書き（16-workout.js。14日）を使う
  const FORM_KEEP = { menu: 1, template: 1, copy: 1, exercise: 1, exempt: 1, exreq: 1, feedback: 1, max1: 1, maxbulk: 1, body1: 1, bodybulk: 1, bodygoal: 1, lifts: 1, member: 1, bulk: 1, import: 1, perms: 1, promote: 1 };
  const FORM_KEEP_MS = 15 * 60000, FORM_KEEP_MAX = 6;
  let FORM = null; // いま開いている入力画面 { f, sig, init（開いたときの中身） }
  let formNg = false; // いま送っているものが、うまくいかなかった（sheetError が立てる）
  const formEls = (f) => Array.from(f.elements).filter((el) => el.name && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && !/^(password|file|submit|button)$/.test(el.type));
  const formVals = (f) => formEls(f).map((el) => (el.type === 'checkbox' || el.type === 'radio' ? (el.checked ? 1 : 0) : el.value));
  function formAll() { try { const o = JSON.parse(sessionStorage.getItem(SP + 'formKeep') || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }
  function formPut(o) {
    const ks = Object.keys(o).filter((k) => o[k] && Date.now() - o[k].t < FORM_KEEP_MS).sort((a, b) => o[b].t - o[a].t).slice(0, FORM_KEEP_MAX), out = {};
    ks.forEach((k) => { out[k] = o[k]; });
    try { if (ks.length) sessionStorage.setItem(SP + 'formKeep', JSON.stringify(out)); else sessionStorage.removeItem(SP + 'formKeep'); } catch (e) { /* 残せなくても動く */ }
  }
  const formForget = () => formPut({});
  function formDrop(sig) { const o = formAll(); if (o[sig]) { delete o[sig]; formPut(o); } }
  /** 同じ画面かどうかの目印：だれが・どの画面を・どんな中身で開いたか。ほかの人が先に直した・型から作った、などで開いたときの中身が違えば、別のものとして扱う（古い入れかけで上書きしない） */
  function formSig(f, init) {
    const s = ((me() || {}).id || '') + '|' + f.dataset.form + '|' + formEls(f).map((el) => el.name).join(',') + '|' + JSON.stringify(init);
    let a = 5381, b = 52711;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; a |= 0; b |= 0; }
    return f.dataset.form + ':' + (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  function formFill(f, vals) {
    const els = formEls(f);
    // 日付を先に：マックス・体重は、日付を変えるとその日の値が入る
    els.forEach((el, i) => { if (el.type === 'date' && el.value !== vals[i]) { el.value = vals[i]; el.dispatchEvent(new Event('change', { bubbles: true })); } });
    els.forEach((el, i) => { if (el.type === 'checkbox' || el.type === 'radio') el.checked = !!vals[i]; else el.value = vals[i]; });
    if (f.dataset.form === 'menu' || f.dataset.form === 'template') { updateTargetHint(); updateExHint(); }
  }
  /** シートの中身が変わったとき（45-back.js から）：保存ボタンを下に固定し、15分以内の入れかけがあれば戻す */
  function formOpened() {
    FORM = null;
    stickActions();
    const f = $('#sheet-root .sheet-b > form[data-form]');
    if (!f || !FORM_KEEP[f.dataset.form]) return;
    const init = formVals(f);
    FORM = { f: f, sig: formSig(f, init), init: init };
    const k = formAll()[FORM.sig];
    if (!k || Date.now() - k.t >= FORM_KEEP_MS || !Array.isArray(k.v) || k.v.length !== init.length) return;
    formFill(f, k.v);
    f.insertAdjacentHTML('afterbegin', '<p class="wk-restored" role="status">' + icon('alert') + '<span>前に入れかけた内容を戻しました（まだ保存していません）</span><button type="button" class="textbtn" data-act="form-reset">捨てる</button></p>');
  }
  /** 入れかけ（開いたときから変えた所）があれば残す。残したら true */
  function formStash() {
    if (!FORM || !$('#sheet-root').contains(FORM.f)) return false;
    const v = formVals(FORM.f), o = formAll();
    if (JSON.stringify(v) === JSON.stringify(FORM.init)) { if (o[FORM.sig]) { delete o[FORM.sig]; formPut(o); } return false; }
    o[FORM.sig] = { t: Date.now(), v: v };
    formPut(o);
    return true;
  }
  /** 「捨てる」：開いたときの中身に戻す */
  function formReset() {
    if (!FORM) return;
    formDrop(FORM.sig);
    formFill(FORM.f, FORM.init);
    const n = $('.wk-restored', FORM.f); if (n) n.remove();
    sheetError('');
    toast('入れかけの内容を捨てました');
  }
  /** 保存しないで閉じる（×・やめる・外側・下に引く・「戻る」・Esc・ほかの画面へ移ったとき）。入れかけがあれば残して知らせる */
  function sheetDismiss(drag) {
    const b = $('#sheet-root form button[type="submit"]'), busyNow = !!(b && b.disabled); // 保存している途中で閉じた：入れかけは（失敗したときのために）残すが、知らせない
    const wkForm = !!$('#sheet-root form[data-form="workout"]'), wk = wkKeep(), kept = formStash();
    closeSheet(drag);
    if (wkForm && S.route.name === 'home' && wkWaits().length) render(); // うしろのホームの「まだ保存できていません」を、今の状態にする
    if (wkForm) wkFlush(); // 開いていたので送らずにいた分（直していなければ、保存待ちのまま）
    if (busyNow) return;
    if (kept) toast('入れかけの内容は、15分残しておきます');
    else if (wk) toast('入れかけのやったメニューは、このスマホに残してあります');
  }
  // アプリが裏に回ったときも残しておく（長く裏にあると、スマホがアプリを止めて、開き直しになることがある）
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') formStash(); });

  // ---------- 保存ボタンをいつも下に ----------
  /** 入力画面の決定ボタンを、いつもシートの下に見えるようにする。うまくいかなかったときの文も同じ帯に入れる（下まで動かさなくても見えるように） */
  function stickActions() {
    $$('#sheet-root .sheet-b > form').forEach((f) => {
      if (f.dataset.form === 'guest') return; // 「見るだけの人」：上に一覧、下に追加の欄
      const a = Array.from(f.children).filter((x) => x.classList.contains('actions')).pop();
      if (!a || !a.querySelector('button[type="submit"]')) return;
      f.parentElement.classList.add('has-bar'); // 次の欄へ移ったときに、欄がこの帯の下に隠れないようにする
      if (a.classList.contains('sticky')) return; // もともと固定してあるもの（まとめて入れる画面）
      const err = a.previousElementSibling;
      if (err && err.classList.contains('form-err')) a.insertBefore(err, a.firstChild);
      a.classList.add('sticky');
    });
  }

  /** いま入れている欄が下の帯に隠れていたら、見える所まで動かす（Enter・Tab・キーボードの「次へ」で移ったとき、うまくいかなかった理由が出て帯が高くなったとき） */
  function formSeen() {
    const t = document.activeElement, sb = t && t.form && t.closest('.sheet-b.has-bar'), bar = sb && $('.actions.sticky', t.form);
    if (!bar || bar.contains(t)) return;
    const r = t.getBoundingClientRect();
    if (r.bottom > bar.getBoundingClientRect().top && r.top < sb.getBoundingClientRect().bottom) t.scrollIntoView({ block: 'nearest' });
  }
  document.addEventListener('focusin', () => { setTimeout(formSeen, 0); });

  // ---------- 数字の欄は、押したら今の数字が選ばれる（消さずに打ち直せる）。もう一度押すと、その場所から直せる ----------
  document.addEventListener('focusin', (ev) => {
    const t = ev.target;
    if (!t || t.tagName !== 'INPUT' || !t.value || !/^(decimal|numeric)$/.test(t.inputMode || '') || !t.closest('#sheet-root form')) return;
    setTimeout(() => { if (document.activeElement === t) { try { t.select(); } catch (e) { /* 選べない欄 */ } } }, 0);
  });

  // ---------- Enter は次の欄へ（入力の途中で保存されて閉じないように）。最後の欄ではそのまま送る。Ctrl（⌘）＋Enter はどこからでも送る ----------
  document.addEventListener('keydown', (ev) => {
    const t = ev.target, f = t && t.form;
    if (ev.key !== 'Enter' || ev.defaultPrevented || ev.isComposing || ev.keyCode === 229 || ev.shiftKey || ev.altKey) return;
    if (!f || !f.matches('#sheet-root form[data-form]') || /^ai(-|$)/.test(f.dataset.form)) return;
    if (ev.ctrlKey || ev.metaKey) { ev.preventDefault(); if (f.requestSubmit) f.requestSubmit(); return; }
    if (t.tagName !== 'INPUT' || /^(checkbox|radio|button|submit|file|range)$/.test(t.type)) return;
    const els = Array.from(f.elements).filter((el) => /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && !el.disabled && !el.readOnly && !/^(hidden|checkbox|radio|file)$/.test(el.type) && el.getClientRects().length);
    const n = els[els.indexOf(t) + 1];
    if (!n) return;
    ev.preventDefault();
    n.focus();
  });
  // ===== src/app/50-actions.js：ルーティング・操作（ボタン・フォーム） =====
  // ---------- ルーティング ----------
  let prevHash = '';
  function parseHash() {
    const h = (location.hash || '#home').slice(1).split('/');
    return { name: h[0] || 'home', arg: h[1] ? decodeURIComponent(h[1]) : '', sub: h[2] || '' }; // sub：通知から直接開く場所（openDeep）
  }
  // 詳細の画面（一覧から進む先）。深さで「進む・戻る」の動きを決める
  const DEPTH = { member: 1, logs: 1, archive: 1, help: 1, feedback: 1, exlist: 1 };
  /** back：「戻る」で来たとき { y: 前に見ていた場所 }。進んだときは null（45-back.js の naviEnter） */
  function onHash(back) {
    // 案内の途中にスマホの「戻る」などで画面が変わったら、「閉じる」と同じにする
    if (TOUR && TOUR.hash != null && (location.hash.replace(/^#?$/, '#home') !== (TOUR.hash || '#home'))) { const t = TOUR; t.from = location.hash || '#home'; endTour(false); return; }
    const next = parseHash(), prev = S.route;
    if (S.route.name === 'record' && next.name !== 'record' && !recLeaveOk()) { naviPut(NAVI.i, 0, false, '#record'); return; }
    if (next.name === 'record' && next.arg && L.isDate(next.arg)) { S.rec.date = next.arg; S.rec.edits = {}; }
    if (next.name === 'member' && S.route.arg !== next.arg) S.memberMonth = null;
    if (next.name !== 'logs') S.logs = null;
    if (next.name !== 'archive') S.archive = null;
    if (next.name !== 'feedback') S.fb = null;
    if (next.name === 'exlist' && prev.name !== 'exlist' && !back) { S.exl.from = prevHash || '#home'; S.exl.n = 100; } // 種目一覧の「戻る」は開いた画面へ
    const newSection = prevHash.split('/')[0] !== location.hash.split('/')[0];
    const da = DEPTH[prev.name] || 0, db = DEPTH[next.name] || 0;
    const kind = prev.name === next.name ? 'swap' : db > da ? 'push' : db < da ? 'pop' : 'tab';
    S.route = next;
    if (prev.name !== next.name) S.enter = !back; // 戻ったときは、見ていたところをそのまま出す（出てくる動きを付けない）
    prevHash = location.hash;
    if ($('#sheet-root .sheet')) sheetDismiss();
    vt(() => {
      render();
      if (back) naviScroll(back.y); else if (newSection) window.scrollTo(0, 0);
      openDeep();
    }, kind);
  }

  // ---------- 操作 ----------
  let pendingOldPin = '';
  /** 2回押しで確定する操作：1回目は「もう一度押すと○○」にして4秒で戻す（送っている間は戻さない）。2回目なら true（B-011） */
  function armTwice(el, again, back) {
    if (el.dataset.armed === '1') return true;
    el.dataset.armed = '1'; el.textContent = again;
    setTimeout(() => { if (el.isConnected && !el.disabled && el.dataset.armed === '1') { el.dataset.armed = ''; el.textContent = back; } }, 4000);
    return false;
  }
  /** 2回目を押したあと：送っている間は押せなくしてくるくるを出す。失敗したらボタンを元に戻す */
  async function armedRun(el, back, fn) {
    await busy(el, async () => {
      try { await fn(); } catch (e) { toast(e.message, 'err'); if (el.isConnected) { el.dataset.armed = ''; setTimeout(() => { if (el.isConnected) el.textContent = back; }, 0); } }
    });
  }
  const setFilter = (key) => (el) => {
    const v = el.dataset.v;
    if (key === 'group') { S.group = v; S.position = ''; }
    else S.position = S.position === v ? '' : v;
    vt(render, 'swap');
  };
  const acts = {
    'sheet-close': () => { if (!sheetLocked) sheetDismiss(); },
    'form-reset': () => formReset(),
    // AIに聞く（2.32.0）
    'ai-open': () => openAi(),
    'ai-eg': (el) => aiSend(null, el.dataset.v), // 「たとえば」を押すと、そのまま送る
    'ai-new': () => {
      if (AI.sending) return;
      aiStreamAll();
      AI.items.forEach((x) => aiDropUrls(x.files)); // 前の会話の写真の絵
      AI.th = ''; AI.items = []; AI.ref = ''; AI.ctx = ''; AI.view = 'chat'; AI.edit = -1; AI.editText = null; AI.redoOpen = false; AI.recAsk = -1; aiRefresh();
    },
    'ai-unref': () => { if (AI.sending) return; AI.ref = ''; AI.ctx = ''; if (!AI.items.length) aiRefresh(); else aiCompSync(); },
    'ai-hist': () => { if (!AI.sending) aiHistory(); },
    'ai-back': () => { AI.view = 'chat'; aiRefresh(); aiScroll('end'); },
    'ai-thread': (el) => aiOpenThread(el.dataset.v),
    'ai-retry': (el) => aiRetry(+el.dataset.i),
    'ai-stopwait': () => { const it = AI.items.find((x) => x.wait); if (it && it.stop) it.stop(); else aiStreamAll(); }, // 文字が流れている間（2.32.0-t9）は、最後まですぐ出す
    'ai-retry-light': (el) => aiRetry(+el.dataset.i, true), // 熟考をオフにして送り直す（2.32.0-t9）
    'ai-think': () => aiThink(),
    'ai-add': () => { const inp = $('#sheet-root .ai-file'); if (inp && AI.att.length < AI_ATT_MAX) inp.click(); },
    'ai-att-x': (el) => aiAttRemove(el.dataset.v),
    'ai-att-re': (el) => aiAttRetry(el.dataset.v),
    'ai-mic': () => aiMic(),
    'ai-rec-open': (el) => aiRecOpen(+el.dataset.i, el.dataset.mode || ''), // 記録の下書きを、やったメニュー・マックスの画面に入れて開く（2.32.0-t10）
    'ai-go': (el) => aiGo(el.dataset.v), // 画面の案内：その画面を開いて場所を光らせる（2.32.0-t11）
    'ai-rec-x': () => { const sc = $('#sheet-root .ai-scroll'), t = sc ? sc.scrollTop : 0; AI.recAsk = -1; aiRefresh(); if (sc) sc.scrollTop = t; },
    'ai-flow': (el) => aiFlowToggle(el), // 「いま何をしているか」の1行：押すと時刻つきの流れが開く・閉じる
    // 2.32.0-t8：質問を直す（その場で書きかえる）・作り直す（もう一度／短く／くわしく／やさしく）・いちばん下へ・答えの中の種目名
    'ai-edit': (el) => {
      if (AI.sending) return;
      AI.edit = +el.dataset.i; AI.editText = null; AI.redoOpen = false; aiRefresh();
      const ta = $('#sheet-root .ai-edit textarea');
      if (ta) { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); ta.closest('.ai-msg').scrollIntoView({ block: 'nearest' }); }
    },
    'ai-edit-x': () => { AI.edit = -1; AI.editText = null; aiRefresh(); },
    'ai-redo-open': () => {
      AI.redoOpen = !AI.redoOpen; aiRefresh();
      const r = $('#sheet-root .ai-redo');
      if (r) r.scrollIntoView({ block: 'nearest', behavior: reduceMotion() ? 'auto' : 'smooth' });
    },
    'ai-redo': (el) => { const i = AI.items.length - 1, it = AI.items[i]; if (it) aiRedo(i, it.q, el.dataset.v, !el.dataset.v); },
    'ai-down': () => aiScroll('down'),
    'ai-exopen': (el) => aiExOpen(el.dataset.k),
    // 履歴：「…」で「題を変える」「消す」（消すときは確かめる）
    'ai-th-menu': (el) => { const th = el.dataset.v, on = AI.thMenu === th || AI.thDel === th; AI.thMenu = on ? '' : th; AI.thDel = ''; AI.thRen = ''; aiHistRepaint(); },
    'ai-th-x': () => { AI.thMenu = ''; AI.thRen = ''; AI.thDel = ''; aiHistRepaint(); },
    'ai-th-ren': (el) => { AI.thRen = el.dataset.v; AI.thMenu = ''; AI.thDel = ''; aiHistRepaint(); },
    'ai-th-del': (el) => { AI.thDel = el.dataset.v; AI.thMenu = ''; AI.thRen = ''; aiHistRepaint(); },
    'ai-th-delok': (el) => aiThDelete(el.dataset.v, el),
    'ai-copy': (el) => aiCopy(+el.dataset.i),
    'ai-ex': (el) => aiFromEx(el.dataset.k),
    'ai-settings-open': () => aiSettingsOpen(),
    'sheet-bg': () => { if (!sheetLocked) sheetDismiss(); },
    'go-back': (el, ev) => { if (NAVI.i > 0) { ev.preventDefault(); history.back(); } }, // 前の画面がないとき（通知から開いたときなど）は、リンク先へ進む
    kind: (el) => { if (S.kind === el.dataset.v) return; S.kind = el.dataset.v; store.set('kind', S.kind); vt(render, 'swap'); },
    period: (el) => {
      const p = curPeriod();
      const n = +el.dataset.v < 0 ? L.prevPeriod(S.kind, p.from) : L.nextPeriod(S.kind, p.from);
      if (n.from > S.data.today) return;
      S.anchor = n.from; vt(render, +el.dataset.v < 0 ? 'prev' : 'next');
    },
    'f-group': setFilter('group'),
    'rank-tab': (el) => { if ((S.rankTab || 'list') === el.dataset.v) return; S.rankTab = el.dataset.v; vt(render, 'swap'); },
    'to-stats': () => { S.rankTab = 'stats'; },
    sort: (el) => { if (S.sort === el.dataset.v) return; S.sort = el.dataset.v; vt(render, 'swap'); },
    'menu-tab': (el) => { if (S.menuTab === el.dataset.v) return; S.menuTab = el.dataset.v; vt(render, 'swap'); },
    'menu-group': (el) => { if (S.menuGroup === el.dataset.v) return; S.menuGroup = el.dataset.v; vt(render, 'swap'); },
    'menu-open': (el, ev) => { ev.preventDefault(); openMenu(el.dataset.id); },
    'menu-new': () => openMenuForm(''),
    'menu-edit': (el) => openMenuForm(el.dataset.id),
    'menu-del': async (el) => {
      const w = S.data.menus.find((x) => x.id === el.dataset.id);
      if (!w || !confirm('「' + w.title + '」（' + mdw(w.date) + '）を消しますか？\nすでにつけた「実施した」は消えません。')) return;
      await busy(el, async () => {
        try { await api('deleteMenu', { id: w.id }); closeSheet(); await loadState(); render(); toast('メニューを消しました'); }
        catch (e) { toast(e.message, 'err'); }
      });
    },
    mmonth: (el) => {
      const n = L.addMonths(S.memberMonth, +el.dataset.v);
      if (n > S.data.today) return;
      S.memberMonth = n; vt(render, +el.dataset.v < 0 ? 'prev' : 'next');
    },
    'member-new': () => openMemberForm(''),
    'member-edit': (el) => openMemberForm(el.dataset.id),
    'member-import': () => openImport(),
    'bulk-open': () => openBulk(),
    'member-del': async (el) => {
      const m = memberById(el.dataset.id);
      if (!m || !confirm(m.name + ' さんの在籍を外しますか？\n会計アプリの名簿でも在籍なしになります。これまでの記録は残り、あとで戻せます。')) return;
      await busy(el, async () => {
        try { await api('setMemberActive', { id: m.id, active: false }); closeSheet(); await loadState(); goHash('#members'); render(); toast('在籍を外しました'); }
        catch (e) { sheetError(e.message); }
      });
    },
    'member-restore': async (el) => {
      await busy(el, async () => {
        try { await api('setMemberActive', { id: el.dataset.id, active: true }); closeSheet(); await loadState(); render(); toast('在籍に戻しました'); }
        catch (e) { sheetError(e.message); }
      });
    },
    'pin-reset': async (el) => {
      const m = memberById(el.dataset.id);
      if (!m || !confirm(m.name + ' さんの暗証番号を' + (m.pinSet ? '出し直しますか？\n今の暗証番号は使えなくなります。' : '発行しますか？'))) return;
      await busy(el, async () => {
        try {
          const r = await api('resetPin', { id: m.id });
          await loadState(); render();
          openSheet('暗証番号を発行しました',
            '<div class="pinshow"><p>' + esc(r.name) + ' さんの最初の暗証番号</p><div class="pin num">' + esc(r.tempPin) + '</div>' +
            '<p class="note">この番号を本人に伝えてください。最初のログインで、本人が新しい暗証番号を決めます。<br>この画面を閉じると、番号はもう表示できません。</p>' +
            '<div class="actions"><button class="btn primary" data-act="sheet-close">伝えたので閉じる</button></div></div>');
        } catch (e) { sheetError(e.message); }
      });
    },
    login: () => openLogin(),
    logout: async () => {
      if (!recLeaveOk()) return;
      // 送れていない動画・入れかけのやったメニューは、ログアウトすると端末から消える。消す前に確かめる（B-002。消すのは E-011・A-006 の決定どおり）
      const qn = qMine().length, wd = !!store.get('wkDraft', null), mid = me() ? me().id : '';
      if (qn || wd) {
        const what = (qn ? 'まだ送れていない動画（' + qn + '本）' : '') + (qn && wd ? 'と、' : '') + (wd ? '入れかけのやったメニュー' : '');
        if (!confirm(what + 'があります。ログアウトするとこの端末から消え、' + (qn ? 'その日の「実施した」は付きません。' : '戻せません。') + '\n\nそれでもログアウトしますか？' + (qn ? '\n（先に送るときは「キャンセル」を押して、電波のよい所で開き直してください）' : ''))) return;
      } else if (!confirm('ログアウトしますか？')) return;
      // 先に画面と端末の中身を片づけてから通信する（電波があってもなくても、同じ動きになるように。2.32.0-t20）
      const tk = { token: S.token };
      forgetSeen(loginAll());
      if (loginAll()) { qSet(qOther()); CLIPQ.dropOf(mid); } // 送れていない動画。前にログインしていた人の分は、その人が送れるように残す（24時間で消える）
      store.del('wkDraft'); // やったメニュー（入れかけの下書きも）は本人と幹部だけのもの。ログアウトしたら端末に残さない
      S.data = null; S.idx = null; S.stale = false; S.loadError = '';
      closeSheet(); render();
      // この端末の通知の登録も外す（ログアウトしたあと、前の人あての通知が届かないように：A-006）
      try {
        const sub = PWA.reg && pushSupported() ? await PWA.reg.pushManager.getSubscription() : null;
        if (sub) { await api('pushUnregister', Object.assign({ sub: { endpoint: sub.endpoint } }, tk)).catch(() => {}); await sub.unsubscribe().catch(() => {}); }
        PUSH.endpoint = ''; store.del('pushKinds');
      } catch (e) { /* 通知を使っていない端末 */ }
      try { await api('logout', tk); } catch (e) { /* 通信できなくても端末側は消す */ }
      await loadState(); render(); toast('ログアウトしました');
    },
    // やったメニュー（任意）
    'wk-open': (el) => openWorkout(el.dataset.d),
    'wk-add': () => wkAdd(),
    'wk-ex-del': (el) => wkExDel(+el.dataset.c),
    'wk-ex-up': (el) => wkExMove(+el.dataset.c, -1),
    'wk-ex-down': (el) => wkExMove(+el.dataset.c, 1),
    'wk-set-add': (el) => wkSetAdd(+el.dataset.c),
    'wk-set-del': (el) => wkSetDel(+el.dataset.c, +el.dataset.s),
    'wk-src': (el) => wkUseSource(el.dataset.k),
    'wk-clear': (el) => { if (!el.dataset.sure) { el.dataset.sure = '1'; el.textContent = 'もう一度押すと消します'; return; } wkSave(el, true); },
    'wk-ex': (el) => { S.wkEx = el.dataset.k; render(); },
    'wk-retry': (el) => { delete S.wkErr[el.dataset.id]; loadWk(el.dataset.id).then(() => render()); render(); },
    'wk-pick': () => wkPick(),
    'wk-vol': (el) => { S.wkVolMode = el.dataset.v === 'week' ? 'week' : 'day'; render(); },
    'wk-prev-use': (el) => wkPrevUse(+el.dataset.c),
    'wk-more-ex': () => wkMoreEx(),
    'wk-draft-drop': () => wkDraftThrow(),
    'wk-undo': () => wkUndo(),
    'wk-flush': () => wkFlush(true),
    'wk-skip': () => { store.set('wkSkip', S.data.today); render(); toast('今日はやめておきます。あとで入れたくなったら、ホームの「やったメニューを残す」から入れられます'); },
    'wk-goto': (el) => { S.memberTab = 'wk'; S.wkEx = el.dataset.k || ''; goHash('#member/' + el.dataset.id); },
    'pin-change': () => openPinChange(false),
    'goal-open': () => openGoal(),
    'countfrom-open': () => openCountFrom(),
    'offs-open': () => openOffs(),
    'exempt-new': (el) => openExempt(el.dataset.id),
    'exreq-new': () => openExReqForm(),
    'exreqs-open': () => openExReqs(),
    'exreq-ok': (el) => exReqDecide(el, true),
    'exreq-no': (el) => exReqDecide(el, false),
    'exreq-cancel': async (el) => {
      if (!armTwice(el, 'もう一度押すと取り消し', '取り消す')) return;
      await armedRun(el, '取り消す', async () => { await api('exemptCancel', { id: el.dataset.id }); await loadState(); render(); toast('申し込みを取り消しました'); });
    },
    'exempt-del': async (el) => {
      // 確認のダイアログは使わず、2回押しで確定
      if (!armTwice(el, 'もう一度押すと取り消し', '取り消す')) return;
      await armedRun(el, '取り消す', async () => {
        await api('deleteExempt', { id: el.dataset.id });
        S.hist = {}; closeSheet(); await loadState(); render(); toast('免除を取り消しました'); // S.hist：部員ページの自己ベスト・連続も新しくする（D-008）
      });
    },
    'goal-copy': async (el) => { toast((await copyText(goalText(el.dataset.from))) ? 'コピーしました。LINEに貼り付けてください' : 'コピーできませんでした', 'ok'); },
    'goal-line': (el) => { window.open('https://line.me/R/share?text=' + encodeURIComponent(goalText(el.dataset.from)), '_blank', 'noopener'); },
    'award-copy': async (el) => { toast((await copyText(awardText(el.dataset.from))) ? 'コピーしました。LINEに貼り付けてください' : 'コピーできませんでした', 'ok'); },
    'promote-open': () => openPromote(),
    // 応援スタンプ（押すとすぐ数を変え、サーバーの返事で直す）
    stamp: async (el) => {
      const box = el.closest('.stamps'), t = box.dataset.t, e = box.dataset.e, k = el.dataset.k, key = t + '|' + e;
      if (STAMP_BUSY[key]) return;
      const rect = el.getBoundingClientRect();
      const before = JSON.parse(JSON.stringify(stampOf(t, e)));
      const x = JSON.parse(JSON.stringify(before));
      const on = x.mine.indexOf(k) < 0;
      if (on) { x.mine.push(k); x.c[k] = (x.c[k] || 0) + 1; } else { x.mine = x.mine.filter((y) => y !== k); x.c[k] = Math.max(0, (x.c[k] || 1) - 1); if (!x.c[k]) delete x.c[k]; }
      putStamp(x); STAMP_BUSY[key] = 1;
      if (on && !reduceMotion()) burst(rect, k);
      try { const r = await api('stamp', { target: t, event: e, kind: k, from: (loginAll() ? (me() && me().perm !== 'guest' ? me().id : '') : PREF.self) || '' }); putStamp(r.stamp); }
      catch (err) { putStamp(before); toast(err.message, 'err'); }
      finally { delete STAMP_BUSY[key]; }
    },
    'pref-theme': (el) => { PREF.theme = el.dataset.v; store.set('theme', PREF.theme); applyPrefs(); rerenderKeepGuide(); },
    'pref-size': (el) => { PREF.size = el.dataset.v; store.set('size', PREF.size); applyPrefs(); rerenderKeepGuide(); },
    guide: () => openGuide(0),
    'push-test': async (el) => {
      await busy(el, async () => {
        try { await api('pushTest', { endpoint: PUSH.endpoint }); toast('テスト通知を送りました。数秒で届きます'); }
        catch (e) { toast(e.message, 'err'); }
      });
    },
    'push-off': async (el) => {
      await busy(el, async () => { try { await pushOff(); } catch (e) { toast('オフにできませんでした', 'err'); } });
    },
    'sw-update': (el) => { el.disabled = true; if (PWA.waiting) PWA.waiting.postMessage('skipWaiting'); else location.reload(); },
    'pwa-install': async () => { const p = PWA.prompt; if (!p) return; PWA.prompt = null; p.prompt(); try { await p.userChoice; } catch (e) { /* noop */ } render(); },
    // 紹介の通知：チェックした通知をオンにして、次の説明へ（チェックがなければ、オンにせずに次へ）
    'guide-push-next': async (el) => {
      const f = $('#guide-root .guide-push'), next = guideStep + 1;
      const kinds = f ? $$('input[name="kinds"]:checked', f).map((x) => x.value) : [];
      if (!f || !kinds.length) { openGuide(next); return; }
      await enablePush(f, el, kinds, (ok) => { if (!$('#guide-root').innerHTML) return; if (ok) { toast('通知をオンにしました'); openGuide(next); } else openGuide(guideStep); });
    },
    'guide-next': () => {
      const g = guideList()[guideStep], back = guideStep + 1;
      if (!g.tour) { openGuide(back); return; }
      // 実際の画面で案内 → 終わったら残りの紹介（応援・免除・通知・見やすく）
      $('#guide-root').innerHTML = '';
      startTour(g.tour, { then: () => { if (back < guideList().length) openGuide(back); else closeGuide(); }, home: true });
    },
    'guide-prev': () => openGuide(guideStep - 1),
    'guide-push': () => { closeGuide(); goHash('#settings/push'); },
    'guide-help': (el) => { closeGuide(); goHash('#help' + (el.dataset.v ? '/' + el.dataset.v : '')); },
    'help-role': (el) => { S.helpRole = el.dataset.v; render(); },
    'guide-close': () => closeGuide(),
    'setup-next': () => setupGo(1),
    'setup-prev': () => setupGo(-1),
    'icon-ask-later': () => clearGuideRoot(),
    'news-open': () => openNews(),
    'news-go': (el) => { clearGuideRoot(); goHash(el.dataset.v); }, // 「アップデート情報」から、その画面へ（2.31.0）
    'news-close': () => { clearGuideRoot(); setTimeout(() => { if (!maybeIconAsk()) maybeRoleTour(); }, 400); },
    'icon-ask-go': () => { clearGuideRoot(); openIconEditor(); },
    'tour-next': () => { if (TOUR) tourGo(TOUR.i + 1, 1); },
    'tour-prev': () => { if (TOUR) tourGo(TOUR.i - 1, -1); },
    'tour-close': () => endTour(false),
    'tour-noop': () => {},
    'tour-start': (el) => { const k = el.dataset.v; closeGuide(); setTimeout(() => startTour(k), 60); },
    'tour-later': () => closeGuide(),
    'sessions-open': () => openSessions(),
    'sess-out': async (el) => {
      if (el.dataset.armed !== '1') { el.dataset.armed = '1'; const t0 = el.textContent; el.textContent = 'もう一度押すとログアウト'; setTimeout(() => { if (el.isConnected) { el.dataset.armed = ''; el.textContent = t0; } }, 4000); return; }
      await busy(el, async () => {
        try { const r = await api('logoutSession', { key: el.dataset.k, endpoint: await myEndpoint() }); toast(r.removed + '台の端末をログアウトしました'); openSessions(); }
        catch (e) { toast(e.message, 'err'); }
      });
    },
    'perms-open': () => openPerms(),
    'trash-open': () => openTrash(),
    'trash-restore': async (el) => {
      await busy(el, async () => {
        try {
          const r = await api('restoreRecord', { id: el.dataset.id });
          replaceDay(r.date, r.records);
          setData(S.data); S.hist = {}; render(); openTrash(); toast(mdw(r.date) + ' の記録を戻しました');
        } catch (e) { toast(e.message, 'err'); }
      });
    },
    'pinreq-open': () => openPinRequest(),
    'pinreq-close': async (el) => {
      await busy(el, async () => {
        try { await api('dismissPinRequest', { id: el.dataset.id }); await loadState(); render(); toast('依頼を閉じました'); }
        catch (e) { toast(e.message, 'err'); }
      });
    },
    'body-new': (el) => openBody(el.dataset.id),
    'body-goal': (el) => openBodyGoal(el.dataset.id),
    'stamp-more': (el) => {
      const box = el.closest('.stamps'), key = box.dataset.t + '|' + box.dataset.e;
      S.stampOpen = S.stampOpen || {};
      S.stampOpen[key] = !S.stampOpen[key];
      box.outerHTML = stampBar(box.dataset.t, box.dataset.e, { small: box.classList.contains('small') });
    },
    'selfrec-open': (el) => openSelfRec(el.dataset.id),
    'member-tab': (el) => { if ((S.memberTab || 'rec') === el.dataset.v) return; S.memberTab = el.dataset.v; vt(render, 'swap'); },
    'badge-open': (el) => openBadge(el.dataset.id, el.dataset.k),
    'week-open': () => { if (recDirty() && !confirm('この日の保存していない記録は消えます。続けますか？')) return; S.rec.edits = {}; saveRecDraft(); openWeek(L.weekStart(S.rec.date || S.data.today)); },
    'week-move': (el) => {
      const n = Object.keys(S.weekEd.edits).length;
      if (n && !confirm('この週の保存していない変更（' + n + '件）は消えます。続けますか？')) return;
      const ws = L.addDays(S.weekEd.ws, +el.dataset.v * 7);
      if (ws > S.data.today) return;
      S.weekEd = { ws: ws, edits: {} };
      ensureRange(ws, L.addDays(ws, 6)).then(refreshWeek);
      refreshWeek();
    },
    'week-cell': (el) => {
      const k = el.dataset.k, id = k.split('|')[0], dt = k.split('|')[1];
      const r = S.data.records.find((x) => x[0] === id && x[1] === dt), saved = !!(r && +r[2] === 1);
      const cur = S.weekEd.edits[k] !== undefined ? S.weekEd.edits[k] : saved;
      if (!cur === saved) delete S.weekEd.edits[k]; else S.weekEd.edits[k] = !cur;
      tick(!cur ? 10 : 5);
      refreshWeek();
      const b = $('#sheet-root .wk-c[data-k="' + k.replace(/"/g, '') + '"]');
      if (b && !cur) b.classList.add('pop-on');
    },
    'week-save': async (el) => {
      const by = {};
      Object.keys(S.weekEd.edits).forEach((k) => { const a = k.split('|'); (by[a[1]] = by[a[1]] || []).push({ memberId: a[0], done: S.weekEd.edits[k] }); });
      const days = Object.keys(by).sort().map((dt) => ({ date: dt, items: by[dt] }));
      const before = S.idx;
      await busy(el, async () => {
        try {
          const r = await api('saveRecordsWeek', { days: days });
          r.days.forEach((dt) => replaceDay(dt, r.records.filter((x) => x[1] === dt)));
          setData(S.data); S.hist = {};
          const hit = goalHitters(before, S.idx, [S.weekEd.ws]);
          closeSheet(); render();
          if (r.rejected.length) toast('保存できなかった記録があります：' + r.rejected.map((x) => (x.name || '') + ' ' + md(x.date) + '（' + x.message + '）').join('、'), 'err');
          else toast('保存しました（実施 ' + r.saved + '件' + (r.removed ? '・取り消し ' + r.removed + '件' : '') + '）' + (hit.length ? '　' + hit.slice(0, 3).join('・') + (hit.length > 3 ? 'ほか' : '') + 'が週' + goal() + '回を達成！' : ''));
          if (hit.length) confetti();
        } catch (e) {
          if (e.code === 'auth') { closeSheet(); await loadState(); render(); toast('ログインが切れました。もう一度ログインしてください', 'err'); }
          else sheetError(e.message);
        }
      });
    },
    'fb-open': () => openFeedback(),
    'video-open': (el) => openVideo(el && el.dataset ? el.dataset.v : ''),
    'video-close': () => closeVideo(),
    'fb-done': async (el) => {
      try {
        const r = await api('feedbackDone', { id: el.dataset.id, done: el.dataset.v === '1' });
        const i = S.fb.list.findIndex((x) => x.id === r.item.id);
        if (i >= 0) S.fb.list[i] = r.item;
        S.data.feedbackOpen = r.open; render();
        toast(r.item.done ? '対応済みにしました' : '未対応に戻しました');
      } catch (e) { toast(e.message, 'err'); }
    },
    'lifts-open': () => openLifts(),
    'body-bulk': () => openBodyBulk(),
    'max-new': (el) => openMax(el.dataset.id),
    'max-edit': (el) => { const x = (S.data.maxes || []).find((r) => r[0] === el.dataset.id); if (x) openMax(x[1], x[0]); },
    'max-bulk': () => openMaxBulk(),
    'max-ev': (el) => { S.maxEv = el.dataset.v; render(); },
    'max-grp': (el) => { S.maxGrp = el.dataset.v; render(); },
    'max-del': async (el) => {
      if (!armTwice(el, 'もう一度押すと消す', '消す')) return;
      await armedRun(el, '消す', async () => { const r = await api('deleteMax', { id: el.dataset.id }); S.data.maxes = r.maxes; render(); toast('消しました'); });
    },
    'body-del': async (el) => {
      if (!armTwice(el, 'もう一度押すと消す', '消す')) return;
      await armedRun(el, '消す', async () => { await api('deleteBody', { id: el.dataset.id }); S.data.body = (S.data.body || []).filter((b) => b[0] !== el.dataset.id); render(); toast('消しました'); });
    },
    'rec-sort': (el) => { S.recSort = el.dataset.v; store.set('recSort', S.recSort); render(); },
    'menu-copy': (el) => openCopy(el.dataset.id),
    'tpl-from-menu': (el) => { const w = S.data.menus.find((x) => x.id === el.dataset.id); if (w) openTemplateForm('', { group: w.group, positions: w.positions, title: w.title, content: w.content, detail: w.detail, note: w.note, video: w.video, repeat: [L.dow(w.date)] }); },
    'tpl-new': () => openTemplateForm(''),
    'tpl-open': (el) => openTemplate(el.dataset.id),
    'tpl-edit': (el) => openTemplateForm(el.dataset.id),
    'tpl-use': (el) => { const t = (S.data.templates || []).find((x) => x.id === el.dataset.id); if (t) openMenuForm('', { group: t.group, positions: t.positions, title: t.title, content: t.content, detail: t.detail, note: t.note, video: t.video }); },
    'ex-new': (el) => openExerciseForm('', el.dataset.v || ''),
    'ex-edit': (el) => openExerciseForm(el.dataset.id),
    'ex-open': async (el) => {
      if (!CAT) await Promise.race([loadCat(), new Promise((r) => setTimeout(r, 1500))]);
      openExercise(el.dataset.id);
    },
    'ex-play': (el, ev) => { playForm(el.getAttribute('href'), el.dataset.name || '', ev); },
    // 種目辞典（2.29.0）：記録の種目選び・辞典の種目のページ・探す・辞典にない種目
    'exs-pick': (el) => exsPick(el.dataset.k),
    'exs-part': (el) => { if (!EXS) return; EXS.part = EXS.part === el.dataset.v ? '' : el.dataset.v; EXS.sel = -1; exsRender(); EXS.input.focus({ preventScroll: true }); },
    'exs-close': () => { const i = EXS && EXS.input; exsClose(); if (i) { exsQuiet = i; i.dispatchEvent(new Event('input', { bubbles: true })); exsQuiet = null; } },
    'exe-open': async (el) => {
      if (!CAT) await Promise.race([loadCat(), new Promise((r) => setTimeout(r, 1500))]);
      openExEntry(el.dataset.k);
    },
    'exd-reg': (el) => exdRegister(el.dataset.k),
    // 種目一覧（2.29.0）：部位・器具で絞る（押し直すと「すべて」）・並べ替え・もっと見る
    'exl2-part': (el) => { S.exl.part = S.exl.part === el.dataset.v ? '' : el.dataset.v; S.exl.n = 100; render(); },
    'exl2-gear': (el) => { S.exl.gear = S.exl.gear === el.dataset.v ? '' : el.dataset.v; S.exl.n = 100; render(); },
    'exl2-club': (el) => { const v = el.dataset.v === '1'; if (S.exl.club === v) return; S.exl.club = v; S.exl.n = 100; render(); },
    'exl2-sort': (el) => { if (S.exl.sort === el.dataset.v) return; S.exl.sort = el.dataset.v; S.exl.n = 100; store.set('exlSort', S.exl.sort); render(); },
    'exl2-more': () => { S.exl.n += 200; exl2Render(); },
    'exn-open': (el) => openExUnknown(el.dataset.v),
    'exn-alias': (el) => exnAlias(el, el.dataset.k),
    'sv-open': (el) => openSavas(el.dataset.v),
    'sv-part': (el) => { SV.part = el.dataset.v; svRender(); const l = $('#sv-list'); if (l) l.scrollIntoView({ block: 'nearest' }); },
    'sv-all': () => { const list = svShown().filter((o) => !o.done); const allOn = list.every((o) => SV.sel.has(o.i)); list.forEach((o) => { if (allOn) SV.sel.delete(o.i); else SV.sel.add(o.i); }); svRender(); },
    'sv-save': async (el) => {
      const items = SV.items.filter((o) => SV.sel.has(o.i) && !o.done).map((o) => ({ name: o.name, video: o.video, parts: o.parts, aliases: o.aliases, gear: o.gear, points: o.points }));
      if (!items.length) return;
      await busy(el, async () => {
        try {
          const r = await api('importExercises', { items: items });
          S.data.exercises = r.exercises; SV = null; closeSheet(); render();
          toast(r.added + '件を登録しました' + (r.skipped ? '（' + r.skipped + '件は登録済み）' : ''));
        } catch (e) { sheetError(e.message); }
      });
    },
    'ex-del': async (el) => {
      const x = exList().find((e) => e.id === el.dataset.id);
      if (!x || !confirm('「' + x.name + '」を部の種目から消しますか？\n部で入れた動画とやり方・ポイントが消えます（種目辞典にある種目なら、辞典の説明と動画は残ります）。')) return;
      await busy(el, async () => {
        try { const r = await api('deleteExercise', { id: x.id }); S.data.exercises = r.exercises; closeSheet(); render(); toast('「' + x.name + '」を部の種目から消しました'); }
        catch (e) { sheetError(e.message); }
      });
    },
    'tpl-del': async (el) => {
      const t = (S.data.templates || []).find((x) => x.id === el.dataset.id);
      if (!t) return;
      // 繰り返しのない型：ふつうの確認（キャンセル＝やめる）。繰り返しのある型：メニューをどうするかを3つから選ぶ（C-019）
      if (!t.repeat.length) {
        if (!confirm('「' + t.title + '」の型を消しますか？')) return;
        await deleteTemplate(el, t, true);
        return;
      }
      openSheet('型を消す',
        '<p class="lead-line small">「' + esc(t.title) + '」の型を消します。明日以降の繰り返しのメニュー（手で直していないもの）はどうしますか？</p>' +
        '<div class="actions tpl-del-choice"><button type="button" class="btn" data-act="sheet-close">やめる</button>' +
        '<button type="button" class="btn" data-act="tpl-del-go" data-id="' + esc(t.id) + '" data-keep="1">メニューは残す</button>' +
        '<button type="button" class="btn danger" data-act="tpl-del-go" data-id="' + esc(t.id) + '" data-keep="0">メニューも消す</button></div>');
    },
    'tpl-del-go': async (el) => {
      const t = (S.data.templates || []).find((x) => x.id === el.dataset.id);
      if (!t) return;
      await deleteTemplate(el, t, el.dataset.keep === '1');
    },
    'lib-add': (el) => {
      const f = el.closest('form'), x = LIB[+el.dataset.c][1][+el.dataset.i];
      const add = (ta, line) => { ta.value = (ta.value.replace(/\s+$/, '') ? ta.value.replace(/\s+$/, '') + '\n' : '') + line; };
      add(f.content, x[0]); add(f.detail, x[0] + '：' + x[1]);
      el.classList.add('added'); updateExHint(); toast('「' + x[0] + '」を足しました');
    },
    'arch-csv': () => archiveCsv(),
    'arch-tpl': (el) => { const w = S.archive.list.find((x) => x.id === el.dataset.id); if (w) openTemplateForm('', { group: w.group, positions: w.positions, title: w.title, content: w.content, detail: w.detail, note: w.note, video: w.video }); },
    'arch-new': (el) => { const w = S.archive.list.find((x) => x.id === el.dataset.id); if (w) openMenuForm('', { group: w.group, positions: w.positions, title: w.title, content: w.content, detail: w.detail, note: w.note, video: w.video }); },

    viewlock: () => openViewLock(),
    reload: async (el) => { await busy(el, async () => { clipsForget(); await loadState(); render(); if (!S.loadError) toast('最新の情報に更新しました'); }); },
    'perf-open': () => openPerf(),
    'logs-more': (el) => busy(el, () => loadLogs(S.logs.list.length)),
    // 記録
    'rec-toggle': (el) => {
      const id = el.dataset.id;
      const row = recRows().find((r) => r.m.id === id);
      if (!row || row.locked) return;
      const next = !recCur(row);
      if (next === row.saved) delete S.rec.edits[id]; else S.rec.edits[id] = next;
      saveRecDraft();
      recRefreshRow(id);
      tick(next ? 10 : 5);
      const b = $('.rec-row[data-id="' + id + '"] .rec-btn');
      if (b) b.classList.add(next ? 'pop-on' : 'pop-off');
      const n = $('#rec-bar .s-on .num');
      if (n) { n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump'); }
    },
    'rec-del': async (el) => {
      const m = memberById(el.dataset.id), date = S.rec.date;
      if (!m || !confirm(m.name + ' さんの ' + mdw(date) + ' の「実施した」を取り消しますか？')) return;
      await busy(el, async () => {
        try {
          const r = await api('deleteRecord', { memberId: m.id, date: date });
          replaceDay(date, r.records);
          setData(S.data); S.hist = {}; render(); toast('取り消しました');
        } catch (e) { toast(e.message, 'err'); }
      });
    },
    'rec-more': () => openSheet('その他', '<ul class="links rec-more-list">' +
      '<li><button data-act="week-open">' + icon('grid') + '1週間まとめて記録<small>1人ずつ、1週間ぶんの「実施した」を表でまとめて直す</small></button></li>' +
      '<li><button data-act="trash-open">' + icon('trash') + '取り消した記録<small>まちがえて取り消した「実施した」を戻す</small></button></li></ul>'),
    'r-group': (el) => { S.rec.group = el.dataset.v; S.rec.position = ''; render(); },
    'rec-day': (el) => {
      const n = L.addDays(S.rec.date, +el.dataset.v);
      if (n > S.data.today || !recLeaveOk()) return;
      S.rec.date = n; S.rec.edits = {}; render();
    },
    'rec-confirm': () => openRecConfirm(),
    'login-tab': (el) => { S.loginTab = el.dataset.v; S.loginId = ''; S.loginErr = ''; render(); },
    'pin-gate': () => openPinChange(true, pendingOldPin),
    'cam-open': () => openCamera(),
    'cam-close': () => {
      const M = CAM.meter;
      if (M) { // 送っている途中で閉じた
        camMeterStop(); camClose(); render();
        if (!M.end) toast(M.bg ? '動画はアプリを閉じても送ります' : '動画を送り終わるまで、アプリは閉じないでください');
        return;
      }
      if (CAM.blob && !confirm('撮った動画を送らずに閉じますか？')) return; dropDraft(CAM.at); camClose();
    },
    'cam-bg': () => { camMeterStop(); camClose(); render(); toast('動画はアプリを閉じても送ります'); },
    'icon-edit': () => openIconEditor(),
    'ice-kind': (el) => { if (!S.iced) return; S.iced.kind = el.dataset.v === 'p' ? 'p' : 'e'; iconEditorRedraw(); },
    'ice-emoji': (el) => { if (!S.iced) return; S.iced.emoji = el.dataset.v; iconEditorRedraw(); },
    'ice-color': (el) => { if (!S.iced) return; S.iced.color = el.dataset.v; iconEditorRedraw(); },
    'ice-save': (el) => iconSave(el, false),
    'ice-clear': (el) => { if (confirm('アイコンを外しますか？（名前の頭文字が出ます）')) iconSave(el, true); },
    'icon-reset': (el) => busy(el, async () => {
      const m = memberById(el.dataset.id);
      if (!m || !confirm(m.name + ' さんのアイコンを元に戻しますか？\n（ふさわしくない写真のときなど。本人はまた決め直せます）')) return;
      try { await api('resetIcon', { memberId: m.id }); m.ic = ''; saveIcons(); render(); toast('アイコンを元に戻しました'); } catch (e) { toast(e.message, 'err'); }
    }),
    'cam-meter-close': () => { camMeterStop(); camClose(); render(); },
    'cam-resume': () => camResume(),
    'cam-flip': () => { CAM.facing = CAM.facing === 'user' ? 'environment' : 'user'; camStart(); },
    'cam-shoot': () => camShoot(),
    'cam-wait': () => camWait(),
    'cam-retake': () => { dropDraft(CAM.at); CAM.blob = null; const pv = $('#cam-preview'); if (pv) { pv.pause(); pv.hidden = true; } $('#cam-canvas').hidden = false; $('#cam-bottom').innerHTML = camButtons('ready'); camStart(); },
    'cam-send': (el) => busy(el, camSend),
    'clip-retry': (el) => busy(el, () => retryClips(true)),
    'clip-drop': async () => { if (!confirm('送れていない動画を捨てますか？（その日の「実施した」は付きません）')) return; const id = me() ? me().id : ''; qSet(qOther()); render(); await CLIPQ.dropOf(id); },
    'clip-drop-other': async () => { if (!confirm('前にログインしていた人の、送れていない動画を捨てますか？（その人の「実施した」は付きません）')) return; await dropQueued(qOther().map((x) => x.at)); render(); },
    'clips-tab': (el) => { goHash(el.dataset.v === 'queue' ? '#clips/queue' : '#clips'); },
    'clip-unit': (el) => { S.clipUnit = el.dataset.v; store.set('clipUnit', el.dataset.v); render(); },
    'clip-week': (el) => { const d = L.addDays(L.weekStart(S.clipDay || S.data.today), 7 * +el.dataset.v); if (d > S.data.today) return; S.clipDay = d === L.weekStart(S.data.today) ? S.data.today : d; vt(render, +el.dataset.v < 0 ? 'prev' : 'next'); },
    'clip-day': (el) => { const d = L.addDays(S.clipDay || S.data.today, +el.dataset.v); if (d > S.data.today) return; S.clipDay = d; vt(render, +el.dataset.v < 0 ? 'prev' : 'next'); },
    'clip-open': (el) => openClip(el.dataset.id, clipSeqOf(el)),
    'clip-prev': () => clipMove(-1),
    'clip-next': () => clipMove(1),
    'my-day': (el) => openMyDay(el.dataset.d),
    'clip-flag': async (el) => {
      // 押したらすぐ画面に出す（サーバーには裏で送る。送れなかったら元に戻す）
      const c = findClip(el.dataset.id); if (!c || S.flagBusy) return;
      // 2.31.6：まだ押していないときは、理由（任意）を書く欄を出す。「審議にする」で送る
      const box = $('#clip-flag-form');
      if (!c.mine && box) { // 外すとき（c.mine）は、今までどおりすぐ外す
        if (!box.hidden) { box.hidden = true; return; }
        box.hidden = false; box.scrollIntoView({ block: 'end', behavior: reduceMotion() ? 'auto' : 'smooth' });
        const inp = box.querySelector('input[name="reason"]'); if (inp) setTimeout(() => inp.focus({ preventScroll: true }), 50);
        return;
      }
      return flagSend(c, el, '');
    },
    'clip-flag-close': () => { const b = $('#clip-flag-form'); if (b) b.hidden = true; },
    'clip-approve': async (el) => {
      await busy(el, async () => {
        try {
          const r = await api('clipApprove', { id: el.dataset.id });
          clipUpdated(r.clip); if (r.records) { replaceDay(r.clip.d, r.records); setData(S.data); }
          S.hist = {}; S.clipCache.queue = undefined; S.data.clipQueue = Math.max(0, (S.data.clipQueue || 1) - 1);
          const more = clipQueueNext(el.dataset.id); // 「確認」の一覧からなら、続けて次の動画へ（2.33.0）
          render(); toast((r.recorded ? '「実施した」にしました' : '問題なしにしました') + (more ? '。次の動画です' : ''));
        } catch (e) {
          toast(e.message, 'err');
          if (e.code === 'canceled' || e.code === 'gone') { clipQueueNext(el.dataset.id); S.clipCache = {}; await loadState(); render(); } // ほかの幹部が先に取り消した：一覧を読み直す（A-022）
        }
      });
    },
    'clip-cancel-open': () => { const b = $('#clip-cancel'); if (b) { b.hidden = false; b.scrollIntoView({ block: 'end', behavior: reduceMotion() ? 'auto' : 'smooth' }); } }, // 理由は任意なので、欄に飛ばずに「取り消す」まで見せる（B-012）
    'clip-cancel-close': () => { const b = $('#clip-cancel'); if (b) b.hidden = true; },
    'regs-open': () => openRegs(),
    'clips-retry': (el) => { delete S.clipErr[el.dataset.key]; render(); },
    // 種目辞典・説明が読めなかったときの［もう一度］（F-010）
    'dict-retry': () => { loadDict(); if (EXS) exsRender(); else render(); },
    'guide-retry': (el) => { loadGuide(); openExEntry(el.dataset.k); },
    'promo-discard': async (el) => {
      const p = S.data.promoPending;
      if (!p || !confirm('進級の続きをやめますか？\n\n済んだ ' + p.done + '人はそのまま（上がったまま）で、残りの ' + (p.total - p.done) + '人は今の学年のままになります。')) return;
      await busy(el, async () => {
        try { await api('promote', { discard: true }); closeSheet(); await loadState(); render(); toast('進級の続きをやめました'); }
        catch (e) { sheetError(e.message); }
      });
    },
    'regs-ack': async (el) => {
      el.disabled = true;
      try { const r = await api('regsAck', { upto: el.dataset.upto }); S.data.newRegs = r.newRegs || []; render(); toast('確認しました'); }
      catch (e) { el.disabled = false; toast(e.message || '確認できませんでした'); }
    },
    'guests-open': () => openGuests(),
    unreg: async (el) => {
      const name = memberName(el.dataset.id);
      if (!confirm(name + ' さんの登録を消しますか？\nログインが切れて、もう一度登録できるようになります。')) return;
      const back = el.dataset.back;
      await busy(el, async () => { try { await api('unregister', { memberId: el.dataset.id }); await loadState(); render(); if (back === 'member') openMemberForm(el.dataset.id); else openRegs(); toast('登録を消しました'); } catch (e) { toast(e.message, 'err'); } });
    },
    'guest-reissue': async (el) => {
      const g = (S.data.guests || []).find((x) => x.id === el.dataset.id); if (!g) return;
      if (!confirm(g.name + ' さんの暗証番号を出し直しますか？\n今のログインは切れます。')) return;
      await busy(el, async () => { try { const r = await api('guestSave', { id: g.id, name: g.name, note: g.note || '', reissue: true }); openSheet('暗証番号を出し直しました', '<div class="pinshow"><p>' + esc(g.name) + ' さんの最初の暗証番号</p><div class="pin num">' + esc(r.tempPin) + '</div></div><p class="note">本人に直接伝えてください。最初のログインで自分の暗証番号に変えてもらいます。</p>'); } catch (e) { toast(e.message, 'err'); } });
    },
    'guest-del': async (el) => {
      const g = (S.data.guests || []).find((x) => x.id === el.dataset.id); if (!g || !confirm(g.name + ' さんを消しますか？\nログインできなくなります。')) return;
      await busy(el, async () => { try { await api('guestDelete', { id: g.id }); await loadState(); render(); openGuests(); toast('消しました'); } catch (e) { toast(e.message, 'err'); } });
    },
    'draft-resume': () => {
      const d = recDraft();
      if (!d) { render(); return; }
      if (d.date > S.data.today || d.date < S.data.range.from) { store.del('recDraft'); toast('この下書きの日付は記録できません', 'err'); render(); return; }
      S.rec.date = d.date; S.rec.edits = Object.assign({}, d.edits);
      if (S.route.name !== 'record') goHash('#record'); else render();
      toast('保存していない記録を戻しました。確かめて「保存」を押してください');
    },
    'draft-drop': () => { if (!confirm('保存していない記録を捨てますか？')) return; store.del('recDraft'); if (S.route.name === 'record') S.rec.edits = {}; render(); toast('捨てました'); },
    'rec-save': async (el) => {
      const ch = recChanges();
      const items = ch.add.map((r) => ({ memberId: r.m.id, done: true })).concat(ch.del.map((r) => ({ memberId: r.m.id, done: false })));
      const date = S.rec.date;
      await busy(el, async () => {
        try {
          const before = S.idx;
          const r = await api('saveRecords', { date: date, items: items });
          replaceDay(date, r.records);
          setData(S.data); S.hist = {};
          S.rec.edits = {}; store.del('recDraft');
          const hit = goalHitters(before, S.idx, [L.weekStart(date)]);
          closeSheet(); render();
          if (r.rejected.length) toast('保存できなかった記録があります：' + r.rejected.map((x) => (x.name || '') + '（' + x.message + '）').join('、'), 'err');
          else toast('保存しました（実施 ' + r.saved + '人' + (r.removed ? '・取り消し ' + r.removed + '人' : '') + '）' + (hit.length ? '　' + hit.slice(0, 3).join('・') + (hit.length > 3 ? 'ほか' : '') + 'が週' + goal() + '回を達成！' : ''));
          if (hit.length) confetti();
        } catch (e) {
          if (e.code === 'auth') { closeSheet(); await loadState(); render(); toast('ログインが切れました。もう一度ログインしてください', 'err'); }
          else sheetError(e.message);
        }
      });
    }
  };

  const forms = {
    ai: async (f) => aiSend(f),
    'ai-editq': async (f) => { const i = +f.dataset.i, it = AI.items[i], q = f.q.value.trim(); if (it && q) aiRedo(i, q, '', q === it.q); },
    'ai-rename': async (f, btn) => aiThRename(f.dataset.v, f.elements.t.value, btn),
    aisettings: async (f, btn) => {
      await busy(btn, async () => {
        try {
          const r = await api('aiSettings', { save: true, on: f.on.checked, key: f.key.value.trim(), clearKey: !!(f.clearKey && f.clearKey.checked), perDay: f.perDay.value.trim(), staffPerDay: f.staffPerDay.value.trim(),
            files: f.files.checked });
          f.key.value = '';
          closeSheet(); toast(r.ai.on && r.ai.keySet ? 'AIの設定を保存しました（オン）' : 'AIの設定を保存しました（オフ）');
          await loadState(); render();
        } catch (e) { sheetError(e.message); }
      });
    },
    mlogin: async (f, btn) => {
      await busy(btn, async () => {
        try {
          const pin = f.pin.value;
          const r = await api('login', { memberId: f.memberId.value, pin: pin, deviceName: deviceName() });
          loginAs(r.token); S.loginErr = '';
          pendingOldPin = r.me.mustChange ? pin : '';
          await loadState(); render(); clipsResume();
          if (!r.me.mustChange) { toast(r.me.name + ' さんでログインしました'); afterLogin(); }
        } catch (e) { sheetErrorIn(f, e.message); }
      });
    },
    register: async (f, btn) => {
      if (f.pin.value !== f.pin2.value) { sheetErrorIn(f, '1回目と2回目の暗証番号が違います。'); return; }
      await busy(btn, async () => {
        try {
          const r = await api('register', { memberId: f.memberId.value, pin: f.pin.value, deviceName: deviceName() });
          loginAs(r.token); S.loginErr = '';
          await loadState(); render(); clipsResume(); toast('登録しました。ようこそ、' + r.me.name + ' さん'); openSetup(afterLogin);
        } catch (e) { sheetErrorIn(f, e.message); }
      });
    },
    clipflag: async (f) => { // 2.31.6：審議の理由（任意）を書いて「審議にする」
      const c = findClip(f.id.value); if (!c || S.flagBusy) return;
      const el = $('.sheet [data-act="clip-flag"]');
      const b = $('#clip-flag-form'); if (b) b.hidden = true;
      const why = f.reason.value.trim(); f.reason.value = '';
      return flagSend(c, el, why);
    },
    clipcancel: async (f, btn) => {
      await busy(btn, async () => {
        try {
          const r = await api('clipCancel', { id: f.id.value, reason: f.reason.value });
          clipUpdated(r.clip); if (r.records) { replaceDay(r.date, r.records); setData(S.data); }
          S.hist = {}; S.clipCache = {};
          const more = clipQueueNext(f.id.value);
          toast('取り消しました。本人に知らせました' + (r.kept ? '（記録画面で付けた「実施した」は残っています）' : '') + (more ? '。次の動画です' : ''));
          await loadState(); render();
        } catch (e) { sheetErrorIn(f, e.message); }
      });
    },
    guest: async (f, btn) => {
      await busy(btn, async () => {
        try {
          const r = await api('guestSave', { name: f.name.value, note: f.note.value });
          await loadState(); render();
          openSheet('見るだけの人を追加しました', '<div class="pinshow"><p>' + esc(r.guest.name) + ' さんの最初の暗証番号</p><div class="pin num">' + esc(r.tempPin) + '</div></div><p class="note">本人に直接伝えてください。ログインの画面で「見るだけの人」→ 名前を選んで入れます。最初のログインで自分の暗証番号に変えてもらいます。</p>');
        } catch (e) { sheetErrorIn(f, e.message); }
      });
    },
    login: async (f, btn) => {
      const pin = f.pin.value;
      await busy(btn, async () => {
        try {
          const r = await api('login', { memberId: f.memberId.value, pin: pin, deviceName: deviceName() });
          loginAs(r.token);
          pendingOldPin = r.me.mustChange ? pin : '';
          closeSheet(); await loadState(); render();
          if (!r.me.mustChange) { toast(r.me.name + ' さんでログインしました'); afterLogin(); }
        } catch (e) { sheetError(e.message); }
      });
    },
    pin: async (f, btn) => {
      if (f.newPin.value !== f.newPin2.value) { sheetError('新しい暗証番号の1回目と2回目が違います。'); return; }
      await busy(btn, async () => {
        try {
          await api('changePin', { oldPin: f.oldPin.value, newPin: f.newPin.value, endpoint: await myEndpoint() });
          pendingOldPin = ''; closeSheet(); await loadState(); render(); toast('暗証番号を変更しました');
          if (loginAll() && !store.get('setupDone', 0)) openSetup(afterLogin); else afterLogin();
        } catch (e) { sheetError(e.message); }
      });
    },
    gate: async (f, btn) => {
      await busy(btn, async () => {
        try {
          const r = await api('viewLogin', { pass: f.pass.value });
          S.viewToken = r.viewToken; store.set('viewToken', r.viewToken);
          await loadState(); render();
        } catch (e) { const el = $('.gate .form-err'); if (el) { el.textContent = e.message; el.hidden = false; } }
      });
    },
    menu: async (f, btn) => {
      const v = menuFormValues(f);
      const menu = { id: f.id ? f.id.value : '', date: f.date.value, group: v.group, positions: v.poss, title: f.title.value, content: f.content.value, detail: f.detail.value, note: f.note.value, video: (f.video ? f.video.value : '').trim() };
      await busy(btn, async () => {
        try {
          await api('saveMenu', { menu: menu });
          closeSheet(); await loadState();
          S.menuTab = menu.date >= S.data.today ? 'upcoming' : 'past';
          render(); toast(menu.id ? 'メニューを変更しました' : 'メニューを登録しました');
        } catch (e) { sheetError(e.message); }
      });
    },
    member: async (f, btn) => {
      const pos = ($('input[name="position"]:checked', f) || {}).value || '';
      const subs = $$('input[name="subs"]:checked', f).map((x) => x.value).filter((x) => x !== pos);
      const member = { id: f.id ? f.id.value : '', grade: f.grade.value, clubRole: f.clubRole.value, position: pos, subs: subs, mode: ($('input[name="mode"]:checked', f) || {}).value || 'self', start: f.start.value };
      if (f.admin && !f.admin.disabled) member.perm = f.admin.checked ? 'admin' : 'member';
      if (!member.id) member.name = f.name.value;
      if (f.clipOk) member.clipOk = f.clipOk.checked; // 動画の特例（2.32.0）
      await busy(btn, async () => {
        try {
          const r = await api('saveMember', { member: member });
          closeSheet(); await loadState(); render();
          const m = memberById(r.member.id);
          if (m && m.perm !== 'member' && !m.pinSet && (!loginAll() || m.perm === 'admin')) toast('保存しました。ログインできるように「編集」から暗証番号を発行してください');
          else if (m && loginAll() && m.perm !== 'member' && m.perm !== 'admin' && !(S.data.regs || {})[m.id]) toast('保存しました。本人がログインの画面で自分の暗証番号を決めて登録します');
          else toast(member.id ? '変更を保存しました' : '部員を追加しました（会計アプリの名簿にも入りました）');
        } catch (e) { sheetError(e.message); }
      });
    },
    bulk: async (f, btn) => {
      const rows = [], errs = [];
      $$('.bulk-r', f).forEach((el) => {
        const id = el.dataset.id, m = memberById(id);
        const position = f['p_' + id].value;
        const subs = parsePosList(f['s_' + id].value);
        if (!subs) { errs.push(m.name); return; }
        const mode = f['m_' + id].checked ? 'leader' : 'self';
        const subsClean = subs.filter((x, i) => x !== position && subs.indexOf(x) === i);
        if (position !== (m.position || '') || subsClean.join(',') !== (m.subs || []).join(',') || mode !== m.mode) rows.push({ id: id, position: position, subs: subsClean, mode: mode });
      });
      if (errs.length) { sheetError('サブのポジションが読めません：' + errs.join('、')); return; }
      if (!rows.length) { closeSheet(); toast('変更はありません'); return; }
      await busy(btn, async () => {
        try {
          const r = await api('bulkMembers', { rows: rows });
          closeSheet(); await loadState(); render(); toast(r.changed + '人を変更しました');
        } catch (e) { sheetError(e.message); }
      });
    },
    import: async (f, btn) => {
      const p = parseImport(f.rows.value);
      if (p.errs.length) { sheetError(p.errs.join('、') + ' を読み取れません。「名前, PR, 参加」の形にしてください。'); return; }
      if (!p.rows.length) { sheetError('1人以上書いてください。'); return; }
      await busy(btn, async () => {
        try {
          const r = await api('importMembers', { rows: p.rows });
          closeSheet(); await loadState(); render();
          toast('追加 ' + r.added + '人・更新 ' + r.updated + '人' + (r.skipped.length ? '（そのままの人：' + r.skipped.join('、') + '）' : ''));
        } catch (e) { sheetError(e.message); }
      });
    },
    promote: async (f, btn) => {
      const choice = {};
      Array.from(f.elements).forEach((el) => { if (el.name && el.name.indexOf('c_') === 0) choice[el.name.slice(2)] = el.value; });
      await busy(btn, async () => {
        try {
          const r = await api('promote', { sig: f.sig.value, choice: choice });
          closeSheet(); await loadState(); render();
          toast(promoteDone(r));
        } catch (e) { await promoteFailed(e); }
      });
    },
    promoteResume: async (f, btn) => {
      await busy(btn, async () => {
        try {
          const r = await api('promote', { resume: true });
          closeSheet(); await loadState(); render();
          toast(promoteDone(r));
        } catch (e) { await promoteFailed(e); }
      });
    },
    push: async (f, btn) => { await enablePush(f, btn, $$('input[name="kinds"]:checked', f).map((x) => x.value)); },
    // 紹介の中の通知（Enter などで送られたとき）は「オンにして次へ」と同じ
    gpush: async (f) => { const b = $('#guide-root [data-act="guide-push-next"]'); if (b) b.click(); },
    template: async (f, btn) => {
      const v = menuFormValues(f);
      const t = { id: f.id ? f.id.value : '', group: v.group, positions: v.poss, title: f.title.value, content: f.content.value, detail: f.detail.value, note: f.note.value, video: (f.video ? f.video.value : '').trim(),
        repeat: $$('input[name="repeat"]:checked', f).map((x) => +x.value), repeatFrom: f.repeatFrom.value, repeatTo: f.repeatTo.value, selfRec: !!(f.selfRec && f.selfRec.checked) };
      await busy(btn, async () => {
        try {
          const r = await api('saveTemplate', { template: t });
          closeSheet(); await loadState(); S.menuTab = 'templates'; if (S.route.name !== 'menus') goHash('#menus'); render();
          toast((t.id ? '型を変更しました' : '型を保存しました') + (r.created ? '（メニューを ' + r.created + '件作成）' : '') + (r.updated ? '（' + r.updated + '件をそろえました）' : '') + (r.removed ? '（' + r.removed + '件を消しました）' : ''));
        } catch (e) { sheetError(e.message); }
      });
    },
    copy: async (f, btn) => {
      const dates = $$('input[name="dates"]:checked', f).map((x) => x.value);
      if (!dates.length) { sheetError('コピーする日を選んでください。'); return; }
      await busy(btn, async () => {
        try { const r = await api('copyMenu', { id: f.id.value, dates: dates }); closeSheet(); await loadState(); render(); toast(r.created + '日にコピーしました'); }
        catch (e) { sheetError(e.message); }
      });
    },
    exercise: async (f, btn) => {
      if (!f.name.value.trim()) return sheetError('種目名を入れてください。');
      await busy(btn, async () => {
        try {
          const parts = $$('input[name="parts"]:checked', f).map((c) => c.value);
          const gear = $$('input[name="gear"]:checked', f).map((c) => c.value);
          const r = await api('saveExercise', { exercise: { id: f.id ? f.id.value : '', name: f.name.value, aliases: f.aliases.value, video: f.video.value.trim(), parts: parts, points: f.points.value, gear: gear } });
          S.data.exercises = r.exercises; closeSheet(); render(); toast('「' + f.name.value.trim() + '」を保存しました');
        } catch (e) { sheetError(e.message); }
      });
    },
    bodygoal: async (f, btn) => {
      await busy(btn, async () => {
        try {
          const r = await api('saveBodyGoal', { memberId: f.memberId.value, weight: f.weight.value, date: f.date.value });
          const m = memberById(r.memberId);
          if (m) { if (r.goalW) { m.goalW = r.goalW; m.goalD = r.goalD; } else { delete m.goalW; delete m.goalD; } }
          closeSheet(); render(); toast(r.goalW ? '目標体重を ' + r.goalW + 'kg にしました' : '目標体重を外しました');
        } catch (e) { sheetError(e.message); }
      });
    },
    feedback: async (f, btn) => {
      const kind = ($('input[name="kind"]:checked', f) || {}).value || 'other';
      await busy(btn, async () => {
        try {
          await api('feedback', { kind: kind, text: f.text.value, from: (loginAll() && me() ? me().id : PREF.self) || '', page: (prevHash || '#home').split('/')[0], version: VERSION });
          S.fbMine = null; closeSheet(); toast('送りました。ありがとうございます');
        } catch (e) { sheetError(e.message); }
      });
    },
    lifts: async (f, btn) => {
      const names = $$('input[name="ln"]', f).map((x) => x.value.trim()), rs = $$('input[name="lr"]', f).map((x) => x.value.trim());
      const list = names.map((n, i) => ({ name: n, ratio: rs[i] })).filter((x) => x.name || x.ratio);
      if (list.some((x) => !x.name || !x.ratio)) { sheetError('種目名と倍率の両方を入れてください。'); return; }
      const exl = list.map((x) => wkLiftOf(x.name)).find((l) => l && l.ex);
      if (exl) { sheetError(exl.name + 'は ExRx の基準（基本・目標・上級）で出すので、ここには入れなくて大丈夫です。'); return; }
      await busy(btn, async () => {
        try { const r = await api('saveSettings', { liftRatios: list }); S.data.liftRatios = r.liftRatios; closeSheet(); render(); toast('重さの目安を保存しました'); }
        catch (e) { sheetError(e.message); }
      });
    },
    body1: async (f, btn) => {
      const row = { memberId: f.memberId.value, date: f.date.value, weight: f.weight.value, fat: '', muscle: '', note: f.note.value };
      await busy(btn, async () => {
        try { const r = await api('saveBody', { rows: [row] }); S.data.body = r.body; closeSheet(); render(); toast('保存しました'); }
        catch (e) { sheetError(e.message); }
      });
    },
    max1: async (f, btn) => {
      const row = { memberId: f.memberId.value, date: f.date.value, bp: f.bp.value, sq: f.sq.value, dl: f.dl.value, note: f.note.value, replace: f.replace.value === '1' };
      const bad = MAX_K.find((k) => row[k[0]].trim() && !bulkNumOk(row[k[0]], 1, 500));
      if (bad) { sheetError(bad[1] + 'は 1〜500 の数（kg）で入れてください。'); f[bad[0]].focus(); return; }
      if (!row.bp.trim() && !row.sq.trim() && !row.dl.trim()) { sheetError('ベンチプレス・スクワット・デッドリフトのどれかを入れてください。'); return; }
      await busy(btn, async () => {
        try { const r = await api('saveMax', { rows: [row] }); S.data.maxes = r.maxes; closeSheet(); render(); toast('保存しました'); }
        catch (e) { sheetError(e.message); }
      });
    },
    maxbulk: async (f, btn) => {
      // 保存の前に、数の形を確かめる：まちがった欄に印を付け、最初の欄へ移って名前つきで知らせる（B-010）
      const rows = [], bad = [];
      $$('.bulk-r', f).forEach((el) => {
        const id = el.dataset.id, v = { memberId: id, date: f.date.value };
        let changed = false;
        MAX_K.forEach((k) => {
          const inp = f[k[0] + '_' + id], val = inp.value.trim();
          v[k[0]] = val;
          if (val !== (inp.dataset.orig || '')) changed = true;
          const ng = !!val && !bulkNumOk(val, 1, 500);
          inp.toggleAttribute('aria-invalid', ng);
          if (ng) bad.push({ inp, name: (memberById(id) || {}).name || '', ev: k[1] });
        });
        if (changed && (v.bp || v.sq || v.dl)) rows.push(v); // 変えた人の分だけ送る（空にした欄は今の値のまま残る）
      });
      if (bad.length) { sheetError(bad[0].name + ' さんの' + bad[0].ev + '：1〜500 の数（kg）で入れてください。' + (bad.length > 1 ? 'ほかに ' + (bad.length - 1) + 'か所あります。' : '')); bad[0].inp.scrollIntoView({ block: 'center' }); bad[0].inp.focus(); return; }
      if (!rows.length) { sheetError('入れた値がありません。測った人の欄に入れてください。'); return; }
      await busy(btn, async () => {
        try { const r = await api('saveMax', { rows: rows }); S.data.maxes = r.maxes; closeSheet(); render(); toast(rows.length + '人分を保存しました'); }
        catch (e) { sheetError(e.message); }
      });
    },
    bodybulk: async (f, btn) => {
      const rows = [], bad = [];
      $$('.bulk-r', f).forEach((el) => {
        const id = el.dataset.id, v = {}, inp = f['weight_' + id];
        v.weight = inp.value.trim(); v.fat = ''; v.muscle = '';
        const ng = !!v.weight && !bulkNumOk(v.weight, 20, 250);
        inp.toggleAttribute('aria-invalid', ng);
        if (ng) bad.push({ inp, name: (memberById(id) || {}).name || '' });
        if (v.weight) rows.push(Object.assign({ memberId: id, date: f.date.value }, v));
      });
      if (bad.length) { sheetError(bad[0].name + ' さんの体重：20〜250 の数（kg）で入れてください。' + (bad.length > 1 ? 'ほかに ' + (bad.length - 1) + 'か所あります。' : '')); bad[0].inp.scrollIntoView({ block: 'center' }); bad[0].inp.focus(); return; }
      if (!rows.length) { sheetError('1人以上入れてください。'); return; }
      await busy(btn, async () => {
        try { const r = await api('saveBody', { rows: rows }); S.data.body = r.body; closeSheet(); render(); toast(rows.length + '人分を保存しました'); }
        catch (e) { sheetError(e.message); }
      });
    },
    perms: async (f, btn) => {
      const rows = $$('select[name^="p_"]', f).filter((x) => !x.disabled && x.value !== x.dataset.cur).map((x) => ({ id: x.name.slice(2), perm: x.value }));
      if (!rows.length) { closeSheet(); toast('変更はありません'); return; }
      await busy(btn, async () => {
        try {
          const r = await api('bulkPerms', { rows: rows });
          closeSheet(); await loadState(); render();
          if (r.pins.length) openSheet('暗証番号を発行しました',
            '<div class="pinshow"><p>新しくログインする人の最初の暗証番号です。本人に直接伝えてください。</p><ul class="pins">' +
            r.pins.map((x) => '<li><span><b>' + esc(x.name) + '</b><small>' + PERM[x.perm] + '</small></span><span class="pin num">' + esc(x.pin) + '</span></li>').join('') + '</ul>' +
            '<p class="note">最初のログインで、本人が新しい暗証番号を決めます。この画面を閉じると、番号はもう表示できません（あとで「部員の編集」から出し直せます）。</p>' +
            '<div class="actions"><button class="btn primary" data-act="sheet-close">伝えたので閉じる</button></div></div>', { locked: false });
          else toast(r.changed + '人の役職を変えました');
        } catch (e) { sheetError(e.message); }
      });
    },
    pinreq: async (f, btn) => {
      await busy(btn, async () => {
        try {
          await api('pinRequest', { memberId: f.memberId.value });
          openSheet('依頼を送りました', '<p class="lead-line">新しい暗証番号を教えてもらったら、それでログインしてください。そのあと自分の暗証番号を決め直します。</p><div class="actions"><button class="btn primary" data-act="sheet-close">閉じる</button></div>');
        } catch (e) { sheetError(e.message); }
      });
    },
    workout: (f, btn) => wkSave(btn, false),
    wkpick: (f) => {
      const d = f.d.value, today = S.data.today;
      if (!L.isDate(d) || d > today || d < L.addDays(today, -WK_PAST)) { sheetError('今日から' + WK_PAST + '日前までの日を選んでください。'); return; }
      openWorkout(d);
    },
    exreq: async (f, btn) => {
      if (f.to.value < f.from.value) { sheetError('終了日は、開始日と同じ日かそれより後にしてください。'); return; }
      await busy(btn, async () => {
        try {
          await api('exemptRequest', { from: f.from.value, to: f.to.value, reason: f.reason.value, note: f.note.value });
          closeSheet(); await loadState(); render(); toast('申し込みました。主将・副主将（または管理者）が認めると免除になります');
        } catch (e) { sheetError(e.message); }
      });
    },
    exempt: async (f, btn) => {
      if (f.to.value < f.from.value) { sheetError('終了日は、開始日と同じ日かそれより後にしてください。'); return; }
      await busy(btn, async () => {
        try {
          await api('saveExempt', { memberId: f.memberId.value, from: f.from.value, to: f.to.value, reason: f.reason.value, note: f.note.value });
          S.hist = {}; closeSheet(); await loadState(); render(); toast(f.memberId.value === 'ALL' ? 'オフ期間を登録しました' : '免除を登録しました');
        } catch (e) { sheetError(e.message); }
      });
    },
    goal: async (f, btn) => {
      await busy(btn, async () => {
        try {
          const fromNext = f.from && f.from.value === 'next';
          await api('saveSettings', { weekGoal: Number(f.goal.value), weekGoalFrom: fromNext ? 'next' : 'this' });
          S.hist = {}; closeSheet(); await loadState(); render(); toast((fromNext ? '来週から' : '今週から') + '週の目標を ' + f.goal.value + '回以上にしました');
        } catch (e) { sheetError(e.message); }
      });
    },
    countfrom: async (f, btn) => {
      await busy(btn, async () => {
        try {
          const r = await api('saveSettings', { countFrom: f.from.value || '' });
          S.hist = {}; closeSheet(); await loadState(); render(); toast(r.countFrom ? mdw(r.countFrom) + 'から数えます' : 'はじめの記録から数えます');
        } catch (e) { sheetError(e.message); }
      });
    },
    viewlock: async (f, btn) => {
      await busy(btn, async () => {
        try {
          await api('saveSettings', { viewPass: f.pass.value });
          closeSheet(); await loadState(); render(); toast(f.pass.value ? '合言葉を設定しました' : '合言葉を解除しました');
        } catch (e) { sheetError(e.message); }
      });
    }
  };

  document.addEventListener('click', (ev) => {
    const el = ev.target.closest('[data-act]');
    if (!el || el.disabled) return;
    const fn = acts[el.dataset.act];
    if (fn) fn(el, ev);
  });
  document.addEventListener('submit', (ev) => {
    const f = ev.target.closest('form[data-form]');
    if (!f) return;
    ev.preventDefault();
    sheetError('');
    const fn = forms[f.dataset.form], sig = FORM && FORM.f === f ? FORM.sig : '';
    if (!fn) return;
    formNg = false;
    Promise.resolve(fn(f, f.querySelector('button[type="submit"]'))).then(() => { if (sig && !formNg) formDrop(sig); }); // 保存できたら、残してある入れかけも消す（保存の途中で閉じたとき）
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.dataset && t.dataset.actChange === 'login-pick') { S.loginId = t.value; S.loginErr = ''; render(); const p = $('#app input[type="password"]'); if (p) p.focus(); return; }
    if (t.name === 'sv' && SV) { const i = +t.value; if (t.checked) SV.sel.add(i); else SV.sel.delete(i); svCount(); return; }
    if (t.dataset && t.dataset.actChange === 'rec-date') {
      const v = t.value;
      if (!L.isDate(v) || v > S.data.today || !recLeaveOk()) { t.value = S.rec.date; return; }
      S.rec.date = v; S.rec.edits = {}; render();
      return;
    }
    // 設定の通知：全体のスイッチ（オンにするときは許可の確認を、押した操作の中で出す）
    if (t.dataset && t.dataset.actChange === 'push-main') {
      const sec = t.closest('#push'), all = $$('#push input[name="kinds"]');
      all.forEach((x) => { x.disabled = true; });
      if (t.checked) {
        const kinds = pushKindsFor().filter((k) => !(k[3] === 'self' && !PREF.self)).map((k) => k[0]);
        enablePush(sec, t, kinds.length ? kinds : pushKindsFor().map((k) => k[0]), () => render());
      } else {
        t.disabled = true;
        pushOff().catch(() => { toast('オフにできませんでした', 'err'); render(); });
      }
      return;
    }
    // はじめの設定の通知：オンにするときは許可の確認を、押した操作の中で出す
    if (t.dataset && t.dataset.actChange === 'setup-push') {
      const sec = t.closest('.setup-push');
      if (t.checked) {
        const kinds = pushKindsFor().filter((k) => !(k[3] === 'self' && !PREF.self)).map((k) => k[0]);
        enablePush(sec, t, kinds.length ? kinds : pushKindsFor().map((k) => k[0]), (ok) => {
          if (ok) toast('通知をオンにしました');
          if (!SETUP) return;
          if (ok || Notification.permission === 'denied') renderSetup(); else t.checked = false;
        }).then(() => { if (!PUSH.endpoint && t.isConnected) { t.checked = false; t.disabled = false; } }); // 登録に失敗したらスイッチを戻す
      } else {
        t.disabled = true;
        pushOff().then(() => { if (SETUP) renderSetup(); }).catch(() => { toast('オフにできませんでした', 'err'); if (SETUP) renderSetup(); });
      }
      return;
    }
    // 設定の通知：種類ごとのスイッチ。押したらすぐ保存。全部オフにしたら通知そのものをオフに
    if (t.dataset && t.dataset.actChange === 'push-kind') { pushKindSave(); return; }
    if (t.dataset && t.dataset.actChange === 'pref-self') {
      PREF.self = t.value; if (PREF.self) store.set('self', PREF.self); else store.del('self');
      if (PUSH.endpoint) registerPush(store.get('pushKinds', []), true).catch(() => {});
      if (!$('#guide-root').innerHTML) render();
      return;
    }
    if (t.dataset && t.dataset.actChange === 'arch-by') { S.archive.by = t.value; render(); return; }
    if (t.dataset && t.dataset.actChange === 'max-date') { const f = t.form; if (f && t.value) { const keep = f.aiRec ? aiMaxKeep(f) : null; maxFill(f, f.memberId.value, t.value); if (keep) keep(); } return; } // 日付を変えたら、その日の値に（A-004）。AIの下書きから開いたときは、下書きの数は残す（2.32.0-t17）
    if (t.dataset && t.dataset.actChange === 'maxbulk-date') { const f = t.form; if (f && t.value) maxBulkFill(f); return; }
    if (t.dataset && t.dataset.actChange === 'bodybulk-date') { if (t.form && t.value) bodyBulkFill(t.form); return; }
    if (t.dataset && t.dataset.actChange === 'tpl-fill') {
      const tp = (S.data.templates || []).find((x) => x.id === t.value), f = t.form;
      if (!tp) return;
      ['title', 'content', 'detail', 'note', 'video'].forEach((k) => { if (f[k]) f[k].value = tp[k] || ''; });
      $$('input[name="positions"]', f).forEach((x) => { x.checked = tp.positions.indexOf(x.value) >= 0; });
      $$('input[name="group"]', f).forEach((x) => { x.checked = !tp.positions.length && x.value === tp.group; });
      updateTargetHint(); updateExHint(); return;
    }
    if (t.form && t.form.dataset.form === 'copy') {
      const n = $$('input[name="dates"]:checked', t.form).length;
      $('#copy-n').textContent = n ? n + '日を選んでいます' : '日付を選んでください（6週間先まで・複数可）';
      return;
    }
    if (t.form && (t.form.dataset.form === 'menu' || t.form.dataset.form === 'template')) {
      if (t.name === 'group') $$('input[name="positions"]', t.form).forEach((x) => { x.checked = false; });
      if (t.name === 'positions' && t.checked) { const g = $('input[name="group"]:checked', t.form); if (g) g.checked = false; }
      updateTargetHint(); updateExHint();
    }
  });
  let archTimer = 0, exqTimer = 0, exl2Timer = 0;
  document.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t.name === 'content' && t.form && (t.form.dataset.form === 'menu' || t.form.dataset.form === 'template')) updateExHint();
    if (t.dataset && t.dataset.actInput === 'sv-q' && SV) { SV.q = t.value; svRender(); }
    if (t.dataset && t.dataset.actInput === 'exn-q' && EXN) { EXN.q = t.value; exnRender(); }
    if (t.dataset && t.dataset.actInput === 'exl2-q') { clearTimeout(exl2Timer); exl2Timer = setTimeout(() => { S.exl.q = t.value; S.exl.n = 100; exl2Render(); }, 120); }
    if (t.dataset && t.dataset.actInput === 'arch-q') {
      clearTimeout(archTimer);
      archTimer = setTimeout(() => { const l = $('#arch-list'); if (!S.archive || !l) return; S.archive.q = t.value; l.innerHTML = archiveList(); }, 250);
    }
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && $('.vplayer:not(.out)')) { closeVideo(); return; }
    if (TOUR) {
      const inTip = !!(document.activeElement && document.activeElement.closest && document.activeElement.closest('.tour-tip'));
      if (ev.key === 'Tab') { // 吹き出しのボタンの中だけを回る
        const bs = $$('.tour-tip button'); ev.preventDefault();
        if (bs.length) { const k = bs.indexOf(document.activeElement); bs[(k < 0 ? 0 : k + (ev.shiftKey ? bs.length - 1 : 1)) % bs.length].focus({ preventScroll: true }); }
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].indexOf(ev.key) >= 0 || (ev.key === ' ' && !inTip) || (ev.key === 'Enter' && !inTip)) { ev.preventDefault(); return; }
      if (ev.key === 'Escape') { endTour(false); return; }
      if (ev.key === 'ArrowRight') { tourGo(TOUR.i + 1, 1); return; }
      if (ev.key === 'ArrowLeft' && TOUR.i > 0) { tourGo(TOUR.i - 1, -1); return; }
    }
    if (ev.key === 'Escape' && $('#guide-root').innerHTML) { closeGuide(); return; }
    if (ev.key === 'Escape' && !sheetLocked && $('#sheet-root').innerHTML) sheetDismiss();
  });
  window.addEventListener('hashchange', () => { onHash(naviEnter()); naviWatch(); });
  window.addEventListener('beforeunload', (ev) => {
    if (S.route.name === 'record' && S.idx && can('mark') && recDirty()) { ev.preventDefault(); ev.returnValue = ''; }
  });
  // 電波がないときに開いた・ログアウトした（画面の中身が無い）：つながったら、自分で読み込む（2.32.0-t20）
  window.addEventListener('online', async () => { if (S.data || S.loading || installGateOn() || document.visibilityState !== 'visible') return; await loadState(); renderBg(); });
  // 表示に戻ったとき：本当に画面に出ているときだけ通信する（通知でロック画面が点いただけのときは何もしない：2.28.1）
  document.addEventListener('visibilitychange', async () => { if (document.visibilityState === 'visible' && await onScreen()) clipsResume(); });
  // 開いたまま日付の切り替え（2.31.0 から朝4時）をまたいだら読み直す（前の日が「今日」のままにならないように：B-007）。
  // 入力の途中（シートを開いている・記録をつけている途中）なら読み直さずに知らせる。見ていないときは、戻ったときに下で読み直す
  async function midnightTick() {
    if (!S.data || S.loading || S.data.today === todaySrv() || document.visibilityState !== 'visible') return false;
    if (!(await onScreen())) return false; // 画面に出ていない（止められる直前など）：戻ったときに読み直す
    if ($('#cam-root .cam')) return false; // カメラを開いている：撮った動画の日付と数字がずれないよう読み直さない（閉じたら読み直す：A-002）
    if ($('#sheet-root').innerHTML || (S.route.name === 'record' && S.idx && can('mark') && recDirty())) { toast('日付が変わりました。入力が終わったら、画面を下に引っぱって読み直してください'); return false; }
    await loadState(); renderBg(); return true;
  }
  (function armMidnight() {
    const jst = nowSrv() + (9 - L.DAY_START_H) * 3600000; // 朝4時の切り替えに合わせる（2.31.0）
    setTimeout(() => { armMidnight(); midnightTick(); }, 86400000 - (jst % 86400000) + 3000);
  })();
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    window.__midnight = (d) => { if (d) S.data.today = d; return midnightTick(); }; // 開発時のテスト用：「今日」を前の日にして0時のときと同じことをする
    window.__clock = () => ({ off: CLOCK.off, now: nowSrv(), stamp: jstStamp(), today: todaySrv() }); // サーバーの時計とのずれ（D-013）
  }
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !(await onScreen())) return; // 本当に画面に出ているときだけ（2.28.1）
    if (PWA.reg) PWA.reg.update().catch(() => {});
    if (S.loading || installGateOn()) return;
    if (S.data && Date.now() - S.lastLoad < 60000) return; // 中身が無い（電波がないときに開いた・ログアウトした）ときは、すぐ読み込む（2.32.0-t20）
    if ($('#sheet-root').innerHTML || (S.route.name === 'record' && S.idx && can('mark') && recDirty())) return;
    await loadState(); renderBg();
    // 戻った直後に読めなかったときは、15秒後に1回だけ自分で読み直す（「再読み込み」を押さなくても直るように）
    if (S.loadError && /^(timeout|network|busy)$/.test(S.loadCode || '')) {
      setTimeout(async () => {
        if (document.visibilityState !== 'visible' || S.loading || !S.loadError || $('#sheet-root').innerHTML) return;
        await loadState(); renderBg();
      }, 15000);
    }
  });

  // ===== src/app/90-boot.js：起動 =====
  // ---------- 速さの記録（2.34.0） ----------
  // 本物のスマホで、アプリを開いてから「中身が見えるまで」「最新の情報が届くまで」に何秒かかったかを、1日1回、その日はじめて開いたときだけサーバーに送る。
  // 送るのは、版・機種の種類（iPhone・Android・パソコン）・時間の区切りの番号だけ。ログインの印も端末の印も付けないので、だれの記録かはわからない。
  // 数えないもの：前に読んだ情報がない起動（初めて・ログインのあと）、読み込み直し（新しい版への切りかえなど）、途中で裏に回った起動、つながらなかった起動
  const PERF_SEC = [0.5, 1, 1.5, 2, 3, 5, 8]; // 区切り（秒）。サーバーの PERF_SEC と同じ
  const PERF = { on: false, seen: 0, intro: 0 };
  const perfNo = (ms) => { const i = PERF_SEC.findIndex((s) => ms < s * 1000); return i < 0 ? PERF_SEC.length : i; };
  /** 次に画面が描かれたあと */
  const afterPaint = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn));
  function perfStart() {
    try {
      const nav = performance.getEntriesByType('navigation')[0];
      PERF.on = !!(S.data && S.token && nav && nav.type !== 'reload' && document.visibilityState === 'visible' && store.get('perfDay', '') !== S.data.today);
    } catch (e) { PERF.on = false; } // 測れない端末
    if (PERF.on) document.addEventListener('visibilitychange', () => { PERF.on = false; }, { once: true });
  }
  /** 中身を描いた（起動の演出が出ているときは、消えるまで見えない） */
  function perfSeen() { if (PERF.on) afterPaint(() => { PERF.seen = Math.max(performance.now(), PERF.intro ? PERF.intro + 1000 : 0); }); }
  /** 最新の情報で描き直した：送る */
  function perfFresh() {
    if (!PERF.on || S.loadError || !me()) { PERF.on = false; return; }
    afterPaint(() => {
      if (!PERF.on || !PERF.seen) return;
      PERF.on = false; store.set('perfDay', S.data.today);
      const body = { op: 'perf', v: VERSION, k: isIOS() ? 'i' : /Android/.test(navigator.userAgent) ? 'a' : 'p', s: perfNo(PERF.seen), f: perfNo(Math.max(PERF.seen, performance.now())) };
      try { fetch(API, { method: 'POST', body: JSON.stringify(body), keepalive: true }).catch(() => {}); } catch (e) { /* 送れなくてもよい */ }
    });
  }
  // ---- 管理者：設定 → 操作履歴 →「アプリの速さ」 ----
  async function openPerf() {
    openSheet('アプリの速さ', '<p class="empty small loading">読み込んでいます…</p>');
    let r;
    try { r = await api('perfStats'); } catch (e) { const b = $('#sheet-root .sheet-b'); if (b) b.innerHTML = '<p class="form-err">' + esc(e.message) + '</p>'; return; }
    const b = $('#sheet-root .sheet-b');
    if (!b || $('#sheet-root .sheet-h h2').textContent !== 'アプリの速さ') return;
    const sec = r.sec, lab = (i) => (i === 0 ? sec[0] + '秒未満' : i >= sec.length ? sec[sec.length - 1] + '秒以上' : sec[i - 1] + '〜' + sec[i] + '秒');
    const mid = (a) => { const n = a.reduce((x, y) => x + y, 0); let c = 0; return lab(a.findIndex((x) => { c += x; return c >= n / 2; })); };
    const in1 = (a, s) => Math.round(a.slice(0, sec.indexOf(s) + 1).reduce((x, y) => x + y, 0) / a.reduce((x, y) => x + y, 0) * 100) + '%';
    b.innerHTML = (r.rows.length ? '<table class="htable"><thead><tr><th>版・スマホ</th><th>中身が見えるまで</th><th>最新の情報が届くまで</th></tr></thead><tbody>' + r.rows.map((x) =>
      '<tr><th><b>' + esc(x.v) + '</b> ' + ({ i: 'iPhone', a: 'Android', p: 'パソコン' }[x.k] || '') + '<small>' + x.s.reduce((p, q) => p + q, 0) + '回・' + md(x.from) + '〜' + md(x.to) + '</small></th>' +
      '<td><b>' + mid(x.s) + '</b><small>1秒以内 ' + in1(x.s, 1) + '</small></td><td><b>' + mid(x.f) + '</b><small>3秒以内 ' + in1(x.f, 3) + '</small></td></tr>').join('') + '</tbody></table>' : '<p class="empty">まだ記録がありません。</p>') +
      '<p class="note">部員のスマホで、その日はじめて開いたときにかかった時間です（1台1日1回）。太い字は、ちょうど真ん中の人の時間です。だれの記録かは残していません。12週間で消えます。</p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">閉じる</button></div>';
  }
  // ---------- 起動 ----------
  (async function boot() {
    S.route = parseHash();
    prevHash = location.hash;
    naviBoot();
    store.del('state');
    registerSW();
    // 前に読み込んだ情報があれば、すぐ出す（日付が変わっていても、今日の日付に合わせて出す）。新しい情報が来たら入れかえる
    const cached = store.get('state2', null);
    const today0 = todaySrv(); // 起動したときはまだずれを知らないのでスマホの時計（読み込むとサーバーの時計にそろう）
    // 前回の「わたし」も使う（2.34.0。同じログインの印で読んだ情報のときだけ）：開いてすぐ「撮る」が使え、あとから出るカードで画面がずれない。
    // 保存も幹部の操作も、これまでどおりサーバーがログインと権限を確かめる。ログインが切れていれば、返事が来たところでログインの画面になる
    const keepMe = (d) => { if (!(d.loginAll && d.me && !d.me.mustChange && S.token && d.savedBy === tokTail())) d.me = null; };
    if (cached && cached.members && !(cached.loginAll && !S.token)) {
      keepMe(cached);
      if (cached.range && cached.range.from <= today0 && today0 <= cached.range.to) {
        if (cached.today !== today0) { cached.today = today0; cached.clipCode = 0; S.stale = true; } // 今日の数字は毎日かわる：新しい数字が届くまで「なし」（カメラは開けるが、撮るのは届いてから）
        else if (!cached.savedAt || Date.now() - cached.savedAt > 60000) S.stale = true;
        S.data = cached; S.idx = L.buildIndex(cached); S.loading = true;
      }
    }
    // 起動の演出（校章 → 段柄。1秒以内。1回の起動で1度だけ・動きを減らす設定では出さない）。
    // すぐ出せる中身があるときは出さない（2.34.0）：中身は0.5秒ほどでできているのに、演出が終わる1.4秒まで隠していた
    try {
      if (!S.data && !reduceMotion() && !sessionStorage.getItem('kt.intro')) {
        sessionStorage.setItem('kt.intro', '1');
        PERF.intro = performance.now();
        const it = document.createElement('div');
        it.className = 'intro'; it.setAttribute('aria-hidden', 'true');
        it.innerHTML = '<img src="crest.webp?v=1" alt="" width="92" height="98"><span class="intro-hoops"></span>';
        document.body.appendChild(it);
        setTimeout(() => it.remove(), 1300);
      }
    } catch (e) { /* sessionStorage が使えない端末は演出なし */ }
    perfStart();
    render();
    perfSeen();
    await loadState({});
    // つながらないときは、前に読み込んだ情報を出す（日付が古くても）。全員ログイン版では、ログインしているときだけ（E-011）
    if (S.loadError && cached && cached.members && !(cached.loginAll && !S.token) && (!S.data || S.data === cached)) {
      if (cached.today === todaySrv()) keepMe(cached); else cached.me = null; // 今日の分として出しているときだけ「わたし」も使う（電波がなくても、その日に一度開いていれば撮れる）。古い日付のまま出すときは使わない
      S.data = cached; S.idx = L.buildIndex(cached);
      const t = cached.savedAt ? new Date(cached.savedAt + 9 * 3600 * 1000).toISOString().slice(5, 16).replace('-', '/').replace('T', ' ') : '';
      S.loadError = (S.loadCode === 'timeout' ? '読み込みに時間がかかったため、' : S.loadCode === 'busy' ? 'サーバーが混み合っているため、' : 'つながらないため、') + (t ? t + ' に' : '前に') + '読み込んだ情報を表示しています。';
    }
    S.stale = false;
    renderBg();
    perfFresh();
    openDeep(); // 通知から開いたとき
    if (S.data && !gated()) setTimeout(() => { if (document.visibilityState === 'visible') loadDict(); }, 2500); // 種目辞典（メニューの「フォーム」・種目一覧）
    if (S.data && !gated() && guideDue()) openGuide(0);
    else if (S.data && !gated()) setTimeout(() => { if (!maybeNews() && !maybeIconAsk()) maybeRoleTour(); }, 1200);
    if (S.data && S.data.loginAll) { clipsResume(); window.addEventListener('online', () => { retryClips(); wkFlush(); }); }
  })();
})();
