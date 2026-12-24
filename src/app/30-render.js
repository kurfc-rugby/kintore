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

