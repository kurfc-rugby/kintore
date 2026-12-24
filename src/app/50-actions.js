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
      store.del('wkDraft'); formForget(); // やったメニュー（入れかけの下書きも）は本人と幹部だけのもの。ログアウトしたら端末に残さない。ほかの入力画面の入れかけも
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
    'news-go': (el) => { newsDone(); clearGuideRoot(); goHash(el.dataset.v); }, // 「アップデート情報」から、その画面へ（2.31.0）
    'news-close': () => { newsDone(); clearGuideRoot(); setTimeout(() => { if (!maybeIconAsk()) maybeRoleTour(); }, 400); },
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
    'cam-retake': () => { if (camGated()) return; dropDraft(CAM.at); CAM.blob = null; const pv = $('#cam-preview'); if (pv) { pv.pause(); pv.hidden = true; } $('#cam-canvas').hidden = false; $('#cam-bottom').innerHTML = camButtons('ready'); camStart(); },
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
          await loadState(); render(); window.scrollTo(0, 0); clipsResume(); // ログイン画面を下へ送った分を、次の画面に残さない（2.34.0）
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
          await loadState(); render(); window.scrollTo(0, 0); clipsResume(); toast('登録しました。ようこそ、' + r.me.name + ' さん'); openSetup(afterLogin);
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

