  // ===== src/app/22-ai.js：AIに聞く（2.32.0。Google の Gemini の無料枠） =====
  // どの画面からでも上のバーの「AI」で開く。開いた画面に合わせて「何について聞くか」を選んでおく（会話の前なら変えられる）
  // 送るのは、質問と、アプリが数えた数字だけ（部全体の相談は名前を「部員A」などにかえて送る：サーバーの aiMasker_）
  // 画面（2.32.0-t3）：チャットの形。上に会話の内容と「履歴」「新しい会話」、まん中に会話（ここだけ動く）、下に入力欄（固定）
  const AI_KIND_LABEL = { general: '筋トレ全般', me: '自分の記録', ex: 'この種目', menu: 'メニュー作り', team: '部全体' };
  const AI_KIND_SUB = { general: '何でも聞ける', me: '回数・マックス・体重', ex: 'この種目の説明から', menu: '最近のメニューから', team: '名前は送りません' };
  const AI_KIND_ICON = { general: 'spark', me: 'person', ex: 'book', menu: 'menu', team: 'team' };
  const AI_KIND_HINT = {
    general: '筋トレ全般の質問に答えます。',
    me: '自分の回数・連続・マックス・体重・やったメニュー・称号の数字を使って答えます。名前は送りません。',
    ex: 'この種目のやり方・ポイントを使って答えます。',
    menu: '最近とこれからのメニューを見て、メニュー作りを手伝います。',
    team: '部員みんなの回数・連続・マックスを使って答えます。Google には名前を送らず「部員A」などにかえて送り、答えで名前にもどします。'
  };
  const AI_EG = {
    general: ['ベンチプレスを伸ばすコツは？', '試合の前の週の筋トレはどうする？', '筋肉痛のときはやすむべき？'],
    me: ['最近の調子はどう？', '次にねらえる称号は？', 'マックスはどのくらい伸びた？'],
    ex: ['よくあるまちがいは？', 'この種目の代わりになる種目は？', '何回・何セットがいい？'],
    menu: ['FW 向けに来週のメニューの案を出して', '最近のメニューでかたよっている部位は？'],
    team: ['今週、声をかけたほうがいい人は？', '最近がんばっている人は？', '部全体の傾向をまとめて']
  };
  const AI_FINE = 'Google の Gemini（無料枠）が答えます。答えはまちがうことがあります。けがや痛みは、トレーナーや病院に相談してください。';
  const AI_MODEL_LABEL = { 'gemini-3.8-flash': 'Gemini 3.8 Flash', 'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite', 'gemini-3.1-flash-lite': 'Gemini 3.1 Flash-Lite', 'gemini-flash-latest': 'Gemini Flash（最新）', 'gemini-3.6-flash': 'Gemini 3.6 Flash' };
  const aiModelName = (id) => {
    const k = String(id || '').replace(/^models\//, '');
    if (AI_MODEL_LABEL[k]) return AI_MODEL_LABEL[k];
    return k.replace(/^gemini-/, 'Gemini ').replace(/-flash-lite/i, ' Flash-Lite').replace(/-flash/i, ' Flash').replace(/-pro/i, ' Pro').replace(/-preview.*$/i, '（プレビュー）');
  };
  const aiOn = () => !!(loginAll() && S.data && S.data.ai && S.data.ai.on && me() && me().perm !== 'guest');
  // view：chat（会話）・hist（履歴）。threads：履歴の会話（null は読み込み中）
  const AI = { kind: 'general', th: '', items: [], ref: '', ctx: '', used: null, lim: null, sending: false, view: 'chat', threads: null, histErr: '' };
  function aiKinds() {
    const k = [];
    if (AI.ref) k.push('ex');
    k.push('general');
    if (mePlayer()) k.push('me');
    if (can('anyStaff')) k.push('menu', 'team');
    return k;
  }
  const aiKindName = (k) => (k === 'ex' ? AI.ref || AI_KIND_LABEL.ex : AI_KIND_LABEL[k] || '');
  const aiKindIcon = (k) => icon(AI_KIND_ICON[k] || 'spark');
  /** 開いた画面から、聞く内容を決める */
  function aiDefaultKind() {
    const r = S.route.name, staff = can('anyStaff');
    if (r === 'member' && me() && S.route.arg === me().id && mePlayer()) return 'me';
    if ((r === 'menus' || r === 'archive') && staff) return 'menu';
    if ((r === 'home' || r === 'rank' || r === 'cal' || r === 'members' || r === 'record' || r === 'clips') && staff) return 'team';
    return 'general';
  }
  /**
   * opt：{ kind, ref（種目名）, ctx（種目の説明）, th（続ける会話）, items }
   * 何も指定せずに開いたときは、さっきの会話の続きを出す（閉じてしまっても消えない）。「新しい会話」で消す
   */
  function openAi(opt) {
    opt = opt || {};
    if (opt.kind || opt.th || !AI.items.length) {
      AI.ref = opt.ref || ''; AI.ctx = opt.ctx || '';
      AI.th = opt.th || ''; AI.items = opt.items || [];
      AI.kind = opt.kind && aiKinds().indexOf(opt.kind) >= 0 ? opt.kind : aiDefaultKind();
    }
    AI.view = 'chat';
    openSheet('AIに聞く', '<div class="ai-wrap">' + aiTop() + '<div class="ai-scroll">' + aiMain() + '</div>' + aiCompose() + '</div>', { wide: true, cls: 'chat' });
    aiCompSync();
    aiViewportWatch();
    if (AI.items.length) aiScroll('end'); // 会話の前（えらぶ画面）は上から見せる
  }
  /** 上の帯：会話の内容（または「新しい会話」）と、「履歴」「新しい会話」 */
  function aiTop() {
    if (AI.view === 'hist') {
      return '<div class="ai-top"><button type="button" class="ai-tool" data-act="ai-back" aria-label="もどる">' + icon('back') + '<span class="ai-tl">もどる</span></button>' +
        '<span class="ai-ctx"><b>これまでの会話</b></span></div>';
    }
    const conv = AI.items.length > 0;
    return '<div class="ai-top"><span class="ai-ctx">' + (conv ? aiKindIcon(AI.kind) + '<b>' + esc(aiKindName(AI.kind)) + '</b><span>について</span>' : '<span>新しい会話</span>') + '</span>' +
      '<button type="button" class="ai-tool" data-act="ai-hist" aria-label="履歴"' + (AI.sending ? ' disabled' : '') + '>' + icon('clock') + '<span class="ai-tl">履歴</span></button>' +
      (conv ? '<button type="button" class="ai-tool" data-act="ai-new" aria-label="新しい会話"' + (AI.sending ? ' disabled' : '') + '>' + icon('plus') + '<span class="ai-tl">新しい会話</span></button>' : '') + '</div>';
  }
  function aiMain() {
    if (AI.view === 'hist') return aiHistHtml();
    if (!AI.items.length) return aiWelcome();
    return '<ol class="ai-log" role="log" aria-live="polite" aria-label="AIとの会話">' + AI.items.map(aiItemHtml).join('') + '</ol>';
  }
  /** 会話の前：何について聞くか（カード）と「たとえば」 */
  function aiWelcome() {
    const k = AI.kind;
    return '<div class="ai-hello">' +
      '<div class="ai-hello-h"><span class="ai-mark" aria-hidden="true">' + icon('spark') + '</span><h3>何について聞きますか？</h3></div>' +
      '<div class="ai-kinds" role="group" aria-label="何について聞くか">' + aiKinds().map((x) =>
        '<button type="button" class="k-' + x + '" data-act="ai-kind" data-v="' + x + '" aria-pressed="' + (k === x) + '">' + aiKindIcon(x) +
        '<b>' + esc(aiKindName(x)) + '</b><small>' + AI_KIND_SUB[x] + '</small></button>').join('') + '</div>' +
      '<p class="ai-desc">' + AI_KIND_HINT[k] + '</p>' +
      '<div class="ai-eg"><p class="ai-label">たとえば</p><ul class="ai-sugg">' + AI_EG[k].map((t) =>
        '<li><button type="button" data-act="ai-eg" data-v="' + esc(t) + '"><span>' + esc(t) + '</span>' + icon('send') + '</button></li>').join('') + '</ul></div>' +
      '<p class="ai-fine">' + AI_FINE + 'やりとりは「履歴」から見返せます（見られるのは自分だけ）。</p></div>';
  }
  function aiItemHtml(x, i) {
    const q = '<li class="ai-msg me"><div class="ai-bub">' + esc(x.q) + '</div></li>';
    const av = '<span class="ai-av" aria-hidden="true">' + icon('spark') + '</span>';
    if (x.a) {
      return q + '<li class="ai-msg ai">' + av + '<div class="ai-body"><div class="ai-ans">' + aiText(x.a) + '</div>' +
        '<div class="ai-meta"><span class="ai-model">' + esc(aiModelName(x.model)) + ' で回答</span>' +
        '<button type="button" class="ai-copy" data-act="ai-copy" data-i="' + i + '">' + icon('copy') + 'コピー</button>' +
        (x.note ? '<span class="ai-switch">' + esc(x.note) + '</span>' : '') + '</div></div></li>';
    }
    if (x.err) {
      return q + '<li class="ai-msg ai err">' + av + '<div class="ai-body"><div class="ai-ans" role="alert"><p>' + esc(x.err) + '</p>' +
        (x.retry ? '<button type="button" class="btn small" data-act="ai-retry" data-i="' + i + '">' + icon('reload') + 'もう一度送る</button>' : '') + '</div></div></li>';
    }
    return q + '<li class="ai-msg ai wait">' + av + '<div class="ai-body"><div class="ai-ans"><span class="ai-dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
      '<span>考えています…（10〜20秒ほど）</span></div></div></li>';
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
      '<div class="ai-field"><textarea name="q" rows="1" maxlength="500" placeholder="' + esc(aiPlaceholder()) + '" aria-label="AIへの質問"></textarea>' +
      '<button class="ai-send" type="submit" aria-label="送る" disabled>' + icon('send') + '</button></div>' +
      '<p class="ai-foot"><span class="ai-used"></span><span class="ai-cnt"></span></p></form>';
  }
  // 入力欄の案内は短く（せまい画面で文字を大きくしても1行に入るように）。何について聞くかは、上の帯とカードで見せる
  function aiPlaceholder() { return AI.items.length ? '続けて聞く' : '質問を書く'; }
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
    const item = { q: q, a: '', err: '' };
    AI.items.push(item); AI.sending = true;
    if (text == null && ta) { ta.value = ''; aiGrow(ta); }
    aiRefresh(); aiScroll('end');
    let ok = false;
    try {
      const r = await api('aiAsk', { q: q, kind: AI.kind, thread: AI.th, ref: AI.kind === 'ex' ? AI.ref : '', ctx: AI.kind === 'ex' ? AI.ctx : '' });
      if (AI.items.indexOf(item) >= 0) { Object.assign(item, r.item); AI.th = r.item.th; } // 待っている間に「新しい会話」にしたときは、前の会話に入れない
      AI.used = r.used; AI.lim = r.lim; ok = true;
    } catch (e) {
      item.err = (e && e.message) || 'うまくいきませんでした。少し待ってもう一度試してください。';
      item.retry = !(e && /^(ai_limit|ai_off|ai_key|forbidden|not_player)$/.test(e.code || ''));
      if (e && e.code === 'ai_limit' && aiLim()) AI.used = aiLim(); // 下の回数も「今日 5/5回」に
    }
    AI.sending = false;
    aiRefresh(); aiScroll(ok ? 'answer' : 'end');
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
      const k = t[0].kind;
      h += '<li><button type="button" data-act="ai-thread" data-v="' + esc(t[0].th) + '"><span class="ai-th-q">' + esc(t[0].q) + '</span>' +
        '<span class="ai-th-m">' + icon(AI_KIND_ICON[k] || 'spark') + esc(k === 'ex' ? t[0].ref || AI_KIND_LABEL.ex : AI_KIND_LABEL[k] || '') + '・' + t.length + '回・' + esc(String(last.at).slice(11, 16)) + '</span></button></li>';
    });
    return '<div class="ai-hist">' + h + '</ul><p class="ai-fine">見られるのは自分だけです（管理者も中身は見られません。回数だけ）。</p></div>';
  }
  function aiOpenThread(th) {
    const items = (S.aiChats || []).filter((x) => x.th === th).sort((a, b) => (a.at < b.at ? -1 : 1));
    if (!items.length) return;
    const last = items[items.length - 1];
    AI.items = items.map((x) => Object.assign({}, x)); AI.th = th;
    AI.ref = last.kind === 'ex' ? last.ref : ''; AI.ctx = '';
    AI.kind = last.kind; AI.view = 'chat';
    aiRefresh(); aiScroll('end');
  }
  /** 種目の画面から：その種目の説明（画面に出ている文）を一緒に送る */
  function aiFromEx() {
    const d = $('#sheet-root .detail'), h = $('#sheet-root .sheet-h h2');
    const name = h ? h.textContent.trim() : '';
    const ctx = d ? d.innerText.replace(/\n{2,}/g, '\n').slice(0, 2800) : '';
    openAi({ kind: 'ex', ref: name, ctx: ctx });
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
    const sc = $('.ai-scroll', sh), atEnd = sc && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 40;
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
  async function aiSettingsOpen() {
    openSheet('AI（Gemini）', '<p class="empty small"><span class="spin"></span>読み込み中…</p>');
    let r;
    try { r = await api('aiSettings', {}); } catch (e) { openSheet('AI（Gemini）', '<p class="empty small" role="alert">' + esc(e.message) + '</p>'); return; }
    if (!$('#sheet-root .sheet')) return;
    const a = r.ai;
    openSheet('AI（Gemini）',
      '<form data-form="aisettings" class="form">' +
      '<p class="lead-line small">部員が「AIに聞く」で使う、Google の Gemini（無料枠）の設定です。お金はかかりません（支払いの設定をしないかぎり）。</p>' +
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
      '<h4>いまのモデルの状態</h4><ul class="ai-u-list">' + u.models.map((x) => '<li><span>' + esc(x.name) + '</span><b>' + (x.busy === '429' ? '今日の上限（夕方に戻る）' : x.busy === '404' ? '使えない（しばらく試さない）' : x.busy ? '混雑中（1分ほど）' : '使える') + '</b></li>').join('') + '</ul>' +
      '<p class="hint">' + esc(u.hint) + '。Google は残りの回数を教えてくれないので、上限は目安です。</p>' +
      '<h4>人ごと（今日・7日）</h4>' + (u.members.length ? '<ul class="ai-u-list">' + u.members.slice(0, 30).map((x) => '<li><span>' + esc(x.name) + '</span><b class="num">' + x.today + '・' + x.week + '</b></li>').join('') + '</ul>' : '<p class="empty small">まだいません。</p>') +
      '<p class="note">見られるのは回数だけです。質問と答えの中身は、本人しか見られません。</p>';
  }
