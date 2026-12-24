  // ===== src/app/46-form.js：入力のしやすさ（入れかけを15分残す・保存ボタンをいつも下に・Enter で次の欄・数字は押したら打ち直せる）（2.33.0） =====
  // ---------- 入れかけを15分残す ----------
  // 外側を押した・下に引いた・「戻る」・×・やめる、のどれで閉じても、15分のあいだは同じ画面を開くと続きから入れられる。
  // 残すのはこのタブの中だけ（sessionStorage。アプリを閉じると消える）で、部員ごとに分ける。保存できたら消す。ログアウトでも消す（50-actions.js）。ログインが切れただけなら残す（loginGone）。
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
  /** 使っている途中で、ログインが切れていたとわかった（setData から。me() がまだ前の人のうちに呼ぶ）：前の人の画面を閉じる。入れかけは、その人の分として残す（2.34.0）。
   *  前は、開いていた画面がログインの画面の上に残り、だれの分かわからないので、やったメニューは「保存」も × も効かなかった */
  function loginGone() {
    const wk = wkKeep(), kept = formStash();
    if ($('#sheet-root .sheet')) closeSheet();
    if ($('#cam-root .cam') || $$('#toast-root .toast').some((x) => /ログイン/.test(x.textContent) && !x.classList.contains('out'))) return; // 知らせは camGate が出す（40-clips.js）・もう出ている（やったメニューの保存など）
    toast('ログインが切れました。' + (wk || kept ? '入れかけの内容は残してあります。ログインし直して、同じ画面を開くと続きから入れられます' + (wk ? '' : '（15分）') : 'もう一度ログインしてください'), 'err');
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
