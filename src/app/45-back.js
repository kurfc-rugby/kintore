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
  /** ホーム画面のアイコンの長押し →「今日の1本を撮る」（Android。manifest.webmanifest の shortcuts：#home/shoot。2.34.0）。
   *  前回のログインがわかっていれば、サーバーの返事を待たずにカメラを開く。ログインしていなければ、ログインの画面のあとで。
   *  もう出した日・選手でない人には、カメラのボタンを押したときと同じ案内を出す（openCamera） */
  function openShoot() {
    if (!S.data || gated() || S.data.pinGate || (!me() && S.loading)) return; // まだだれかわからない：わかったら、もう一度ここに来る
    naviPut(NAVI.i, NAVI.ov, false, '#home'); prevHash = '#home'; S.route.arg = '';
    if (!$('#cam-root .cam')) openCamera();
  }
  // #home/exreq＝免除の申し込み（認める画面）・#member/部員ID/exempt＝その人の免除。開いたらアドレスはふつうの画面に戻す（同じ通知をもう一度押しても開くように）
  let deepBusy = false;
  async function openDeep() {
    if (S.route.name === 'home' && S.route.arg === 'shoot') { openShoot(); return; }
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
