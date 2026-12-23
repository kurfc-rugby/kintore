  // ===== src/app/90-boot.js：起動 =====
  // ---------- 起動 ----------
  (async function boot() {
    S.route = parseHash();
    prevHash = location.hash;
    naviBoot();
    store.del('state');
    registerSW();
    // 起動の演出（校章 → 段柄。1秒以内。1回の起動で1度だけ・動きを減らす設定では出さない）
    try {
      if (!reduceMotion() && !sessionStorage.getItem('kt.intro')) {
        sessionStorage.setItem('kt.intro', '1');
        const it = document.createElement('div');
        it.className = 'intro'; it.setAttribute('aria-hidden', 'true');
        it.innerHTML = '<img src="crest.webp?v=1" alt="" width="92" height="98"><span class="intro-hoops"></span>';
        document.body.appendChild(it);
        setTimeout(() => it.remove(), 1300);
      }
    } catch (e) { /* sessionStorage が使えない端末は演出なし */ }
    // 前に読み込んだ情報があれば、すぐ出す（日付が変わっていても、今日の日付に合わせて出す）。新しい情報が来たら入れかえる
    const cached = store.get('state2', null);
    const today0 = todaySrv(); // 起動したときはまだずれを知らないのでスマホの時計（読み込むとサーバーの時計にそろう）
    if (cached && cached.members && !(cached.loginAll && !S.token)) {
      cached.me = null; // 権限は必ずサーバーに確かめる
      if (cached.range && cached.range.from <= today0 && today0 <= cached.range.to) {
        if (cached.today !== today0) { cached.today = today0; S.stale = true; }
        else if (!cached.savedAt || Date.now() - cached.savedAt > 60000) S.stale = true;
        S.data = cached; S.idx = L.buildIndex(cached); S.loading = true;
      }
    }
    render();
    await loadState({});
    // つながらないときは、前に読み込んだ情報を出す（日付が古くても）。全員ログイン版では、ログインしているときだけ（E-011）
    if (S.loadError && cached && cached.members && !(cached.loginAll && !S.token) && (!S.data || S.data === cached)) {
      cached.me = null; // 権限は、つながったときにサーバーに確かめる
      S.data = cached; S.idx = L.buildIndex(cached);
      const t = cached.savedAt ? new Date(cached.savedAt + 9 * 3600 * 1000).toISOString().slice(5, 16).replace('-', '/').replace('T', ' ') : '';
      S.loadError = (S.loadCode === 'timeout' ? '読み込みに時間がかかったため、' : S.loadCode === 'busy' ? 'サーバーが混み合っているため、' : 'つながらないため、') + (t ? t + ' に' : '前に') + '読み込んだ情報を表示しています。';
    }
    S.stale = false;
    render();
    openDeep(); // 通知から開いたとき
    if (S.data && !gated()) setTimeout(() => { if (document.visibilityState === 'visible') loadDict(); }, 2500); // 種目辞典（メニューの「フォーム」・種目一覧）
    if (S.data && !gated() && guideDue()) openGuide(0);
    else if (S.data && !gated()) setTimeout(() => { if (!maybeNews() && !maybeIconAsk()) maybeRoleTour(); }, 1200);
    if (S.data && S.data.loginAll) { clipsResume(); window.addEventListener('online', () => { retryClips(); wkFlush(); }); }
  })();
})();
