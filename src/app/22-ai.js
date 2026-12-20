  // ===== src/app/22-ai.js：AIに聞く（2.32.0。Google の Gemini の無料枠） =====
  // どの画面からでも上のバーの「AI」で開く。2.32.0-t4：何でも聞ける（何について聞くかは選ばない）
  // 送るもの（毎回ぜんぶ：ユーザーの決定 12/21）：質問・自分の記録・部のメニュー・使い方ガイドの要点・種目の説明（種目の画面から／質問に種目名があるとき）・
  // 幹部は部全体の記録。名前は送らない（サーバーの aiMasker_ で「部員A」などにかえる）
  // 画面（2.32.0-t3）：チャットの形。上に会話の題（最初の質問）と「履歴」「新しい会話」、まん中に会話（ここだけ動く）、下に入力欄（固定）
  // 「たとえば」：立場で変える（選手・幹部・種目の画面から）。押すとそのまま聞く
  const AI_EG = {
    player: ['胸のメニューを作って', '最近の調子はどう？', 'ベンチプレスを伸ばすコツは？', '通知を受け取るには？'],
    staff: ['今週、声をかけたほうがいい人は？', 'FW 向けに来週のメニューの案を出して', '最近がんばっている人は？', '胸のメニューを作って'],
    other: ['胸のメニューを作って', 'ベンチプレスを伸ばすコツは？', '筋肉痛のときは休むべき？', '通知を受け取るには？'],
    ex: ['よくあるまちがいは？', '代わりになる種目は？', '何回・何セットがいい？']
  };
  const AI_FINE = 'Google の Gemini（無料枠）が答えます。答えはまちがうことがあります。送った内容は Google のサービスの改善に使われ、人が読むこともあります。名前やけがなど、個人のことは書かないでください。けがや痛みは、トレーナーや病院に相談してください。';
  // 見たもの（サーバーが「me+menu+team+ex+guide」の形で残す。guide はいつも送るので出さない）。2.32.0-t3 までの会話は general・me・ex・menu・team のどれか
  const AI_SAW = { me: '自分の記録', menu: '部のメニュー', team: '部全体の記録（名前なし）' };
  const AI_MODEL_LABEL = { 'gemini-3.8-flash': 'Gemini 3.8 Flash', 'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite', 'gemini-3.1-flash-lite': 'Gemini 3.1 Flash-Lite', 'gemini-flash-latest': 'Gemini Flash（最新）', 'gemini-3.6-flash': 'Gemini 3.6 Flash' };
  const aiModelName = (id) => {
    const k = String(id || '').replace(/^models\//, '');
    if (AI_MODEL_LABEL[k]) return AI_MODEL_LABEL[k];
    return k.replace(/^gemini-/, 'Gemini ').replace(/-flash-lite/i, ' Flash-Lite').replace(/-flash/i, ' Flash').replace(/-pro/i, ' Pro').replace(/-preview.*$/i, '（プレビュー）');
  };
  const aiOn = () => !!(loginAll() && S.data && S.data.ai && S.data.ai.on && me() && me().perm !== 'guest');
  // view：chat（会話）・hist（履歴）。threads：履歴の会話（null は読み込み中）。ref・ctx：種目の画面から開いたときの種目名と説明。guide：使い方ガイドの要点（開くたびに作る）
  const AI = { th: '', items: [], ref: '', ctx: '', used: null, lim: null, sending: false, view: 'chat', threads: null, histErr: '', guide: null };
  /** この人について送る記録の説明（画面の案内に使う。サーバーの opAiAsk_ と同じ決め方） */
  function aiSends() {
    const out = [];
    if (mePlayer()) out.push('自分の記録（回数・マックス・体重など）');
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
    if (opt.ref || opt.th || !AI.items.length) {
      AI.ref = opt.ref || ''; AI.ctx = opt.ctx || '';
      AI.th = opt.th || ''; AI.items = opt.items || [];
    }
    AI.view = 'chat'; AI.guide = null;
    openSheet('AIに聞く', '<div class="ai-wrap">' + aiTop() + '<div class="ai-scroll">' + aiMain() + '</div>' + aiCompose() + '</div>', { wide: true, cls: 'chat' });
    aiCompSync();
    aiViewportWatch();
    if (AI.items.length) aiScroll('end'); // 会話の前は上から見せる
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
    return '<div class="ai-top"><span class="ai-ctx">' + (conv ? '<b>' + esc(AI.items[0].q) + '</b>' : '<span>新しい会話</span>') + '</span>' +
      '<button type="button" class="ai-tool" data-act="ai-hist" aria-label="履歴"' + (AI.sending ? ' disabled' : '') + '>' + icon('clock') + '<span class="ai-tl">履歴</span></button>' +
      (conv ? '<button type="button" class="ai-tool" data-act="ai-new" aria-label="新しい会話"' + (AI.sending ? ' disabled' : '') + '>' + icon('plus') + '<span class="ai-tl">新しい会話</span></button>' : '') + '</div>';
  }
  function aiMain() {
    if (AI.view === 'hist') return aiHistHtml();
    if (!AI.items.length) return aiWelcome();
    return '<ol class="ai-log" role="log" aria-live="polite" aria-label="AIとの会話">' + AI.items.map(aiItemHtml).join('') + '</ol>';
  }
  /** 会話の前：何でも聞ける・何を一緒に送るか・「たとえば」 */
  function aiWelcome() {
    const eg = AI.ref ? AI_EG.ex : can('anyStaff') ? AI_EG.staff : mePlayer() ? AI_EG.player : AI_EG.other;
    return '<div class="ai-hello">' +
      '<div class="ai-hello-h"><span class="ai-mark" aria-hidden="true">' + icon('spark') + '</span><h3>' + (AI.ref ? esc(AI.ref) + 'について聞く' : '何でも聞いてください') + '</h3></div>' +
      '<p class="ai-desc">' + (AI.ref ? 'この種目のやり方・ポイントも一緒に送って答えます。ほかのことも聞けます。' : '筋トレのやり方・メニュー作り・食事や休み方・アプリの使い方など、何でも聞けます。') + '</p>' +
      '<p class="ai-desc ai-sends">' + icon('lock') + '<span>' + aiSends().join('・') + 'も一緒に送って答えます。名前は送らず「部員A」などにかえます。</span></p>' +
      '<div class="ai-eg"><p class="ai-label">たとえば</p><ul class="ai-sugg">' + eg.map((t) =>
        '<li><button type="button" data-act="ai-eg" data-v="' + esc(t) + '"><span>' + esc(t) + '</span>' + icon('send') + '</button></li>').join('') + '</ul></div>' +
      '<p class="ai-fine">' + AI_FINE + 'やりとりは「履歴」から見返せます（見られるのは自分だけ）。</p></div>';
  }
  /** 答えの下の「見たもの」：自分の記録・部のメニュー・部全体の記録（名前なし）・○○の説明 */
  function aiSaw(x) {
    const k = String(x.kind || ''), keys = k.indexOf('+') >= 0 || /^(me|menu|team|ex|guide)$/.test(k) ? k.split('+') : [];
    const out = keys.filter((y) => AI_SAW[y]).map((y) => AI_SAW[y]);
    if (keys.indexOf('ex') >= 0 && x.ref) out.push(x.ref + 'の説明');
    return out.length ? '見たもの：' + out.join('・') : '';
  }
  function aiItemHtml(x, i) {
    const q = '<li class="ai-msg me"><div class="ai-bub">' + esc(x.q) + '</div></li>';
    const av = '<span class="ai-av" aria-hidden="true">' + icon('spark') + '</span>';
    if (x.a) {
      const saw = aiSaw(x);
      return q + '<li class="ai-msg ai">' + av + '<div class="ai-body"><div class="ai-ans">' + aiText(x.a) + '</div>' +
        '<div class="ai-meta"><span class="ai-model">' + esc(aiModelName(x.model)) + ' で回答</span>' +
        '<button type="button" class="ai-copy" data-act="ai-copy" data-i="' + i + '">' + icon('copy') + 'コピー</button>' +
        (saw ? '<span class="ai-saw">' + esc(saw) + '</span>' : '') +
        (x.note ? '<span class="ai-switch">' + esc(x.note) + '</span>' : '') + '</div></div></li>';
    }
    if (x.err) {
      return q + '<li class="ai-msg ai err">' + av + '<div class="ai-body"><div class="ai-ans" role="alert"><p>' + esc(x.err) + '</p>' +
        (x.retry ? '<button type="button" class="btn small" data-act="ai-retry" data-i="' + i + '">' + icon('reload') + 'もう一度送る</button>' : '') + '</div></div></li>';
    }
    if (x.parked) { // 待つのをやめた：サーバーは続けているので、できた答えは「履歴」に入る
      return q + '<li class="ai-msg ai parked">' + av + '<div class="ai-body"><div class="ai-ans"><p>待つのをやめました。答えができたら「履歴」に入ります（この会話の続きにも入ります）。</p>' +
        '<button type="button" class="btn small" data-act="ai-hist">' + icon('clock') + '履歴を見る</button></div></div></li>';
    }
    return q + '<li class="ai-msg ai wait" data-w="' + esc(x.wid || '') + '">' + av + '<div class="ai-body"><div class="ai-ans" aria-live="polite">' + aiStepsHtml(x) + '</div></div></li>';
  }
  // ---------- 待っている間の段階（2.32.0-t5）：サーバーが書く段階（aiProgress）を2〜4秒ごとに見て出す ----------
  // 時間では打ち切らない（ユーザーの決定 12/21「制限時間を無制限に」）。アプリが裏に回って通信が切れても、戻ったら続きを見て答えを受け取る
  const AI_STEP_SENT = { me: '自分の記録', menu: '部のメニュー', team: '部全体の記録', ex: '種目の説明' };
  const AI_WHY_TEXT = { day: '今日の上限', min: '1分あたりの上限', zero: 'このキーでは無料枠なし', lim: '上限', '404': '使えないモデル', busy: '混雑', net: 'つながらない', empty: '答えが空' };
  function aiStepsHtml(x) {
    const sec = Math.max(0, Math.round((Date.now() - (x.t0 || Date.now())) / 1000)), steps = x.steps || [], rows = [];
    const d = steps.find((y) => y.k === 'data');
    if (!d) rows.push(['run', x.lost ? 'つながるのを待っています…' : '送っています…']);
    else if (!d.ok) rows.push(['run', '記録とメニューをまとめています…']);
    else rows.push(['ok', (d.keys || []).filter((k) => AI_STEP_SENT[k]).map((k) => AI_STEP_SENT[k]).join('・') + 'をまとめました（名前は「部員A」などに）']);
    steps.filter((y) => y.k === 'ask').forEach((y) => {
      const nm = aiModelName(y.m);
      if (y.ok) rows.push(['ok', nm + ' が答えました']);
      else if (y.why) rows.push(['ng', nm + '：' + (AI_WHY_TEXT[y.why] || '使えなかった') + (y.skip ? '（休ませ中）' : '') + ' → 次のモデルへ']);
      else rows.push(['run', nm + ' が答えを書いています…']);
    });
    return '<ol class="ai-steps">' + rows.map((r, k) => '<li class="' + r[0] + '">' +
      (r[0] === 'ok' ? icon('check') : r[0] === 'ng' ? '<span class="ai-ng" aria-hidden="true">×</span>' : '<span class="spin" aria-hidden="true"></span>') +
      '<span>' + esc(r[1]) + (k === rows.length - 1 && r[0] === 'run' ? '<span class="ai-sec">（' + sec + '秒）</span>' : '') + '</span></li>').join('') + '</ol>' +
      (sec >= 30 ? '<p class="ai-slow">くわしい答えは、2〜3分かかることがあります。閉じても、できた答えは「履歴」に入ります。' +
        '<button type="button" class="ai-link" data-act="ai-stopwait">待つのをやめる</button></p>' : '');
  }
  /** 待っている吹き出しだけを書きかえる（会話ぜんぶは作り直さない）。下まで見ていたら下のまま */
  function aiPaintWait(x) {
    const el = $('#sheet-root .ai-msg.wait[data-w="' + x.wid + '"] .ai-ans');
    if (!el) return;
    const sc = $('#sheet-root .ai-scroll'), atEnd = sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 60;
    el.innerHTML = aiStepsHtml(x);
    if (atEnd) sc.scrollTop = sc.scrollHeight;
  }
  /**
   * AIの答え（かんたんな Markdown：見出し・箇条書き・番号つき・太字）を HTML に。中身は必ず esc してから
   * 番号つき（1. 2. …）は番号のまま出す。項目のあいだの空行では並びを切らない。区切り線（---）・*強調*・`コード` の記号は出さない
   */
  function aiText(t) {
    const out = [];
    let list = null;
    const inl = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1$2').replace(/`([^`]+)`/g, '$1');
    String(t || '').split('\n').forEach((line) => {
      if (!line.trim()) return;
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { list = null; return; }
      const m = /^\s*(?:[-*・•]|(\d+)[.)．])\s+(.*)$/.exec(line);
      if (m) {
        const tag = m[1] ? 'ol' : 'ul';
        if (!list || list.tag !== tag) { list = { tag: tag, start: m[1] ? Number(m[1]) : 1, li: [] }; out.push(list); }
        list.li.push('<li>' + inl(m[2]) + '</li>');
        return;
      }
      list = null;
      const h = /^\s*#{1,6}\s*(.*)$/.exec(line);
      out.push(h ? '<h4>' + inl(h[1]) + '</h4>' : '<p>' + inl(line) + '</p>');
    });
    return out.map((x) => (typeof x === 'string' ? x : '<' + x.tag + (x.tag === 'ol' && x.start > 1 ? ' start="' + x.start + '"' : '') + '>' + x.li.join('') + '</' + x.tag + '>')).join('');
  }
  /** 下の入力欄（会話を書きかえても、これは作り直さない：入れかけの文とキーボードを残すため） */
  function aiCompose() {
    return '<form data-form="ai" class="ai-compose" novalidate>' +
      '<p class="ai-chip" hidden><span>' + icon('book') + '<b></b>の説明つき</span><button type="button" data-act="ai-unref" aria-label="種目の説明を外す">×</button></p>' +
      '<div class="ai-field"><textarea name="q" rows="1" maxlength="500" placeholder="' + esc(aiPlaceholder()) + '" aria-label="AIへの質問"></textarea>' +
      '<button class="ai-send" type="submit" aria-label="送る" disabled>' + icon('send') + '</button></div>' +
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
    b.disabled = AI.sending || !ta.value.trim();
    b.classList.toggle('busy', AI.sending);
    b.innerHTML = AI.sending ? '<span class="spin"></span>' : icon('send');
    b.setAttribute('aria-label', AI.sending ? '答えを待っています' : '送る');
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
    const top = $('.ai-top', w);
    if (top) top.outerHTML = aiTop();
    const sc = $('.ai-scroll', w);
    if (sc) sc.innerHTML = aiMain();
    aiCompSync();
  }
  /** end：いちばん下へ。answer：答えが長いときは、その質問が上に来るところまで（答えを頭から読めるように） */
  function aiScroll(mode) {
    const sc = $('#sheet-root .ai-scroll');
    if (!sc) return;
    const behavior = reduceMotion() || mode === 'end' ? 'auto' : 'smooth';
    if (mode === 'answer') {
      const qs = $$('.ai-msg.me', sc), last = qs[qs.length - 1];
      if (last && sc.scrollHeight - (last.offsetTop - 12) > sc.clientHeight) { sc.scrollTo({ top: last.offsetTop - 12, behavior }); return; }
    }
    sc.scrollTo({ top: sc.scrollHeight, behavior });
  }
  async function aiSend(f, text) {
    if (AI.sending || AI.view !== 'chat') return;
    const ta = $('#sheet-root .ai-compose textarea');
    const q = String(text != null ? text : ta ? ta.value : '').trim();
    if (!q) { if (ta) ta.focus(); return; }
    const item = { q: q, a: '', err: '', wait: true, wid: newRid(), rid: newRid(), steps: [], t0: Date.now() };
    AI.items.push(item); AI.sending = true;
    if (text == null && ta) { ta.value = ''; aiGrow(ta); }
    aiRefresh(); aiScroll('end');
    aiWaitFor(item, { q: q, thread: AI.th, ref: AI.ref, ctx: AI.ref ? AI.ctx : '', exs: aiExMentioned(q), guide: aiGuideText() });
  }
  /**
   * 答えを待つ（2.32.0-t5）。aiAsk の返事か、aiProgress の「できた」の早いほうで受け取る。
   * aiAsk が時間切れ・通信が止まった・アプリが裏に回った（network）ときも、サーバーは続けているので、様子を見て待ち続ける。
   * サーバーに着いた様子がない（段階が出ない）まま40秒（aiAsk が先に切れたときは15秒）たったら、届かなかったとみなして1回だけ送り直す。
   * 7分たってもできない（Apps Script は6分で止まる）ときは、作れなかったと出す
   */
  function aiWaitFor(item, payload) {
    const sentAt = Date.now();
    let fin = false, seen = false, polls = 0, mainDead = false, resent = false;
    const tick = setInterval(() => { if (!fin) aiPaintWait(item); }, 1000);
    const end = (fn) => {
      if (fin) return;
      fin = true; clearInterval(tick);
      item.wait = false; item.stop = null; AI.sending = false;
      fn();
      aiRefresh(); aiScroll(item.a ? 'answer' : 'end');
    };
    const ok = (r) => end(() => {
      if (AI.items.indexOf(item) >= 0) { Object.assign(item, r.item); if (r.item.th) AI.th = r.item.th; } // 待っている間に「新しい会話」にしたときは、前の会話に入れない
      AI.used = r.used; AI.lim = r.lim;
    });
    const bad = (e) => end(() => {
      item.err = (e && e.message) || 'うまくいきませんでした。少し待ってもう一度試してください。';
      item.retry = !(e && /^(ai_limit|ai_off|ai_key|forbidden|not_player)$/.test(e.code || ''));
      if (e && e.code === 'ai_limit' && aiLim()) AI.used = aiLim(); // 下の回数も「今日 5/5回」に
    });
    item.stop = () => end(() => { item.parked = true; });
    const send = () => {
      const rid = item.rid;
      api('aiAsk', Object.assign({}, payload, { rid: rid })).then((r) => { if (item.rid === rid) ok(r); }, (e) => {
        if (fin || item.rid !== rid) return;
        if (e && (e.code === 'timeout' || e.code === 'network' || e.code === 'hidden')) { mainDead = true; item.lost = true; return; }
        bad(e);
      });
    };
    const poll = async () => {
      if (fin) return;
      let p = null, got = false;
      try { const r = await api('aiProgress', { rid: item.rid }); p = r ? r.p : null; got = true; } catch (e) { /* 読めないときは次にまた見る */ }
      if (fin) return;
      const age = Date.now() - sentAt;
      if (got) {
        polls++;
        if (p) {
          seen = true; item.lost = false; item.steps = p.steps || [];
          if (p.done) { ok(p.done); return; }
          if (p.err) { bad({ code: p.err.code, message: p.err.message }); return; }
        } else if (!seen && !resent && polls >= 3 && age > (mainDead ? 15000 : 40000)) {
          resent = true; item.rid = newRid(); item.lost = false; send(); // 届かなかった（Google 側で止まった）：1回だけ送り直す
        }
        if (age > 7 * 60000) { bad({ code: 'server_timeout', message: '6分たっても答えができませんでした（サーバーの時間の上限）。質問を短くするか、少し待ってからもう一度試してください。' }); return; }
        aiPaintWait(item);
      }
      setTimeout(poll, polls < 12 ? 2500 : 4000);
    };
    send();
    setTimeout(poll, 1500);
  }
  function aiRetry(i) {
    const it = AI.items[i];
    if (!it || AI.sending) return;
    AI.items.splice(i, 1);
    aiSend(null, it.q);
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
  /** 履歴：同じシートの中で、会話ごと（新しい順・日ごとにまとめる） */
  async function aiHistory() {
    if (AI.sending) return;
    AI.view = 'hist'; AI.threads = null; AI.histErr = '';
    aiRefresh();
    try {
      const r = await api('aiChats', {});
      S.aiChats = r.items || [];
      AI.used = r.used; AI.lim = r.lim;
      const by = {};
      S.aiChats.forEach((x) => { (by[x.th] = by[x.th] || []).push(x); });
      AI.threads = Object.keys(by).map((k) => by[k].sort((a, b) => (a.at < b.at ? -1 : 1))).sort((a, b) => (a[a.length - 1].at < b[b.length - 1].at ? 1 : -1));
    } catch (e) { AI.histErr = (e && e.message) || '読み込めませんでした。'; AI.threads = []; }
    if (AI.view === 'hist') { aiRefresh(); const sc = $('#sheet-root .ai-scroll'); if (sc) sc.scrollTop = 0; }
  }
  function aiHistHtml() {
    if (AI.threads === null) return '<p class="ai-loading"><span class="spin"></span>読み込み中…</p>';
    if (AI.histErr) return '<p class="empty small" role="alert">' + esc(AI.histErr) + '</p>';
    if (!AI.threads.length) return '<div class="ai-none"><span class="ai-mark" aria-hidden="true">' + icon('clock') + '</span><p>まだ会話はありません。</p></div>';
    const pad = (n) => (n < 10 ? '0' : '') + n, ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    const now = new Date(), today = ymd(now), yest = ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
    let h = '', cur = '';
    AI.threads.forEach((t) => {
      const last = t[t.length - 1], d = String(last.at).slice(0, 10);
      if (d !== cur) {
        h += (cur ? '</ul>' : '') + '<h3>' + (d === today ? '今日' : d === yest ? 'きのう' : mdw(d)) + '</h3><ul class="ai-threads">';
        cur = d;
      }
      const ref = (t.find((x) => x.ref) || {}).ref || '';
      h += '<li><button type="button" data-act="ai-thread" data-v="' + esc(t[0].th) + '"><span class="ai-th-q">' + esc(t[0].q) + '</span>' +
        '<span class="ai-th-m">' + icon('spark') + t.length + '回・' + esc(String(last.at).slice(11, 16)) + (ref ? '・' + esc(ref) : '') + '</span></button></li>';
    });
    return '<div class="ai-hist">' + h + '</ul><p class="ai-fine">見られるのは自分だけです（管理者も中身は見られません。回数だけ）。</p></div>';
  }
  function aiOpenThread(th) {
    const items = (S.aiChats || []).filter((x) => x.th === th).sort((a, b) => (a.at < b.at ? -1 : 1));
    if (!items.length) return;
    const last = items[items.length - 1];
    AI.items = items.map((x) => Object.assign({}, x)); AI.th = th;
    AI.ref = ''; AI.ctx = ''; AI.view = 'chat'; // 続きでは、種目の説明はもう送らない（前の答えに入っている）。質問に種目名があれば送る
    aiRefresh(); aiScroll('end');
  }
  /** 種目の画面から：その種目の説明（辞典と部で書いた説明から作る。なければ画面に出ている文）を一緒に送る */
  function aiFromEx(key) {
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
   * 使い方ガイドの要点（AIに送る文）：使い方ガイドの文を、その人の立場の分だけ文字にする（9000字まで）。開くたびに一度だけ作る
   * 幹部：みんな向け＋幹部向け＋自分の立場向け。管理者はぜんぶ
   */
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
      // 幹部は、自分の立場の使い方を先に（長いと9000字で切れるので）
      const secs = helpSections().filter((x) => x && show(x[1]));
      if (staff) secs.sort((a, b) => (a[1] === 'all' ? 1 : 0) - (b[1] === 'all' ? 1 : 0));
      secs.forEach((x) => {
        if (out.length < 9000) out += '【' + x[2] + '】' + toText(x[4]) + '\n';
      });
    } catch (e) { out = ''; }
    AI.guide = out.slice(0, 9000).trim();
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
    if (t && t.matches && t.matches('#sheet-root .ai-compose textarea')) { aiGrow(t); aiCompSync(); }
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
  // 管理者の「いまのモデルの状態」（サーバーの aiWhy_ の理由）。last：前回の失敗（いつ・理由・Google の言葉。6時間残す：2.32.0-t5）
  const AI_BUSY_LABEL = { day: '今日の上限（夕方5時ごろ戻る）', min: '1分あたりの上限（すぐ戻る）', zero: 'このキーでは無料枠がない（6時間後にまた試す）', lim: '上限（5分後にまた試す）', '404': '使えない（6時間後にまた試す）', busy: '混雑中（1分ほど）', net: 'つながらない（1分ほど）', empty: '答えが空だった（1分ほど）' };
  async function aiSettingsOpen() {
    openSheet('AI（Gemini）', '<p class="empty small"><span class="spin"></span>読み込み中…</p>');
    let r;
    try { r = await api('aiSettings', {}); } catch (e) { openSheet('AI（Gemini）', '<p class="empty small" role="alert">' + esc(e.message) + '</p>'); return; }
    if (!$('#sheet-root .sheet')) return;
    const a = r.ai;
    openSheet('AI（Gemini）',
      '<form data-form="aisettings" class="form">' +
      '<p class="lead-line small">部員が「AIに聞く」で使う、Google の Gemini（無料枠）の設定です。お金はかかりません（支払いの設定をしないかぎり）。</p>' +
      '<p class="hint">送るもの：質問と、その人の記録・部のメニュー・使い方ガイドの要点（幹部が聞くときは部全体の記録も）。名前は送らず「部員A」などにかえます。無料枠では、送った内容が Google のサービスの改善に使われ、人が読むこともあります。</p>' +
      '<label class="check"><input type="checkbox" name="on"' + (a.on ? ' checked' : '') + '><span>AIに聞くを使えるようにする</span></label>' +
      '<label>APIキー<span class="opt">' + (a.keySet ? '登録済み（…' + esc(a.keyTail) + '）。変えるときだけ貼る' : 'まだ登録していません') + '</span>' +
      '<input type="password" name="key" autocomplete="off" spellcheck="false" placeholder="' + (a.keySet ? '変えないときは空のまま' : 'Google AI Studio で作ったキーを貼る') + '"></label>' +
      '<p class="hint">部のアカウントで Google AI Studio を開き、<b>筋トレアプリ用の新しいプロジェクト</b>でキーを作ってください（会計アプリ・練習休みアプリと分けると、無料枠の上限も分かれます）。キーは画面にも操作履歴にも出しません。</p>' +
      (a.keySet ? '<label class="check"><input type="checkbox" name="clearKey"><span>登録したキーを消す</span></label>' : '') +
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
      '<h4>今日のモデルごと</h4>' + (models.length ? '<ul class="ai-u-list">' + models.map((k) => '<li><span>' + esc(aiModelName(k)) + '</span><b class="num">' + u.byModel[k] + '</b>回</li>').join('') + '</ul>' : '<p class="empty small">まだ使っていません。</p>') +
      '<h4>いまのモデルの状態</h4><ul class="ai-u-list">' + u.models.map((x) => '<li><span>' + esc(x.name) + '</span><b>' + esc(AI_BUSY_LABEL[x.busy] || (x.busy ? '混雑中（1分ほど）' : '使える')) + '</b>' +
        (x.last ? '<small class="ai-u-msg">前回の失敗（' + esc(x.last.at) + '）：' + esc(AI_WHY_TEXT[x.last.why] || x.last.why || '') + (x.last.msg ? '・' + esc(x.last.msg) : '') + '</small>' : '') + '</li>').join('') + '</ul>' +
      '<p class="hint">' + esc(u.hint) + '。Google は残りの回数を教えてくれないので、上限は目安です。</p>' +
      '<h4>人ごと（今日・7日）</h4>' + (u.members.length ? '<ul class="ai-u-list">' + u.members.slice(0, 30).map((x) => '<li><span>' + esc(x.name) + '</span><b class="num">' + x.today + '・' + x.week + '</b></li>').join('') + '</ul>' : '<p class="empty small">まだいません。</p>') +
      '<p class="note">見られるのは回数だけです。質問と答えの中身は、本人しか見られません。</p>';
  }
