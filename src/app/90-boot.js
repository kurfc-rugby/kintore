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
    if (S.route.arg === 'shoot') openDeep(); // アイコンの長押しから：最新の情報を待たずにカメラを開く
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
    if (S.data && !gated() && guideDue() && !$('#cam-root .cam')) openGuide(0);
    else if (S.data && !gated()) setTimeout(() => { if (!maybeNews() && !maybeIconAsk()) maybeRoleTour(); }, 1200);
    if (S.data && S.data.loginAll) { clipsResume(); window.addEventListener('online', () => { retryClips(); wkFlush(); }); }
  })();
})();
