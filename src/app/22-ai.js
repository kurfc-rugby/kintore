  // ===== src/app/22-ai.js：AIに聞く（2.32.0。Google の Gemini の無料枠） =====
  // どの画面からでも上のバーの「AI」で開く。開いた画面に合わせて「何について聞くか」を選んでおく（あとから変えられる）
  // 送るのは、質問と、アプリが数えた数字だけ（部全体の相談は名前を「部員A」などにかえて送る：サーバーの aiMasker_）
  const AI_KIND_LABEL = { general: '筋トレ全般', me: '自分の記録', ex: 'この種目', menu: 'メニュー作り', team: '部全体' };
  const AI_KIND_HINT = {
    general: '筋トレ全般の質問に答えます。',
    me: '自分の回数・連続・マックス・体重・やったメニュー・称号の数字を使って答えます（名前は送りません）。',
    ex: 'この種目のやり方・ポイントを使って答えます。',
    menu: '最近とこれからのメニューを見て、メニュー作りを手伝います。',
    team: '部員みんなの回数・連続・マックスを使って答えます。Google には名前を送らず「部員A」などにかえて送り、答えはスマホで名前にもどします。'
  };
  const AI_EG = {
    general: ['ベンチプレスを伸ばすコツは？', '試合の前の週の筋トレはどうする？', '筋肉痛のときはやすむべき？'],
    me: ['最近の調子はどう？', '次にねらえる称号は？', 'マックスはどのくらい伸びた？'],
    ex: ['よくあるまちがいは？', 'この種目の代わりになる種目は？', '何回・何セットがいい？'],
    menu: ['FW 向けに来週のメニューの案を出して', '最近のメニューでかたよっている部位は？'],
    team: ['今週、声をかけたほうがいい人は？', '最近がんばっている人は？', '部全体の傾向をまとめて']
  };
  const AI_MODEL_LABEL = { 'gemini-3.8-flash': 'Gemini 3.8 Flash', 'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite', 'gemini-3.1-flash-lite': 'Gemini 3.1 Flash-Lite', 'gemini-flash-latest': 'Gemini Flash（最新）', 'gemini-3.6-flash': 'Gemini 3.6 Flash' };
  const aiModelName = (id) => {
    const k = String(id || '').replace(/^models\//, '');
    if (AI_MODEL_LABEL[k]) return AI_MODEL_LABEL[k];
    return k.replace(/^gemini-/, 'Gemini ').replace(/-flash-lite/i, ' Flash-Lite').replace(/-flash/i, ' Flash').replace(/-pro/i, ' Pro').replace(/-preview.*$/i, '（プレビュー）');
  };
  const aiOn = () => !!(loginAll() && S.data && S.data.ai && S.data.ai.on && me() && me().perm !== 'guest');
  const AI = { kind: 'general', th: '', items: [], ref: '', ctx: '', used: null, lim: null, sending: false };
  function aiKinds() {
    const k = ['general'];
    if (mePlayer()) k.push('me');
    if (AI.ref) k.push('ex');
    if (can('anyStaff')) k.push('menu', 'team');
    return k;
  }
  /** 開いた画面から、聞く内容を決める */
  function aiDefaultKind() {
    const r = S.route.name, staff = can('anyStaff');
    if (r === 'member' && me() && S.route.arg === me().id && mePlayer()) return 'me';
    if ((r === 'menus' || r === 'archive') && staff) return 'menu';
    if ((r === 'home' || r === 'rank' || r === 'cal' || r === 'members' || r === 'record' || r === 'clips') && staff) return 'team';
    return 'general';
  }
  /** opt：{ kind, ref（種目名）, ctx（種目の説明）, th（続ける会話）, items } */
  function openAi(opt) {
    opt = opt || {};
    AI.ref = opt.ref || ''; AI.ctx = opt.ctx || '';
    AI.th = opt.th || ''; AI.items = opt.items || [];
    AI.kind = opt.kind && aiKinds().indexOf(opt.kind) >= 0 ? opt.kind : aiDefaultKind();
    AI.sending = false;
    openSheet('AIに聞く', '<div class="ai-wrap">' + aiBody() + '</div>', { wide: true });
    aiScroll();
  }
  function aiBody() {
    const kinds = aiKinds();
    const lim = AI.lim != null ? AI.lim : (S.data.ai && S.data.ai.lim) || 0;
    return '<div class="seg ai-kinds" role="group" aria-label="何について聞くか">' + kinds.map((k) =>
      '<button type="button" data-act="ai-kind" data-v="' + k + '" aria-pressed="' + (AI.kind === k) + '"' + (AI.items.length ? ' disabled' : '') + '>' + (k === 'ex' ? esc(AI.ref) : AI_KIND_LABEL[k]) + '</button>').join('') + '</div>' +
      '<p class="hint ai-hint">' + AI_KIND_HINT[AI.kind] + (AI.items.length ? '（会話の途中は変えられません。「新しい会話」から）' : '') + '</p>' +
      '<div class="ai-log" aria-live="polite">' + (AI.items.length ? AI.items.map(aiItemHtml).join('') :
        '<div class="ai-eg"><p>たとえば</p>' + AI_EG[AI.kind].map((t) => '<button type="button" class="chip-btn" data-act="ai-eg" data-v="' + esc(t) + '">' + esc(t) + '</button>').join('') + '</div>') + '</div>' +
      '<form data-form="ai" class="form ai-form"><textarea name="q" rows="2" maxlength="500" placeholder="AIに聞きたいことを書く" aria-label="AIへの質問" required></textarea>' +
      '<p class="form-err" role="alert" hidden></p>' +
      '<div class="ai-bar"><button type="button" class="btn small" data-act="ai-hist">' + icon('list') + '履歴</button>' +
      (AI.items.length ? '<button type="button" class="btn small" data-act="ai-new">' + icon('plus') + '新しい会話</button>' : '') +
      '<span class="ai-used">' + (AI.used != null ? '今日 ' + AI.used + (lim ? '/' + lim : '') + '回' : lim ? '1日' + lim + '回まで' : '') + '</span>' +
      '<button class="btn primary" type="submit"' + (AI.sending ? ' disabled' : '') + '>' + icon('send') + '送る</button></div></form>' +
      '<p class="note ai-note">AIの答えはまちがうことがあります。けがや痛みは、トレーナーや病院に相談してください。やりとりはあとで「履歴」から見返せます（見られるのは自分だけ）。</p>';
  }
  function aiItemHtml(x) {
    return '<div class="ai-q"><p>' + esc(x.q) + '</p></div>' +
      (x.a ? '<div class="ai-a">' + aiText(x.a) + '<p class="ai-model">' + icon('spark') + esc(aiModelName(x.model)) + ' で回答' + (x.note ? '<br>' + esc(x.note) : '') + '</p></div>'
        : x.err ? '<div class="ai-a err"><p>' + esc(x.err) + '</p></div>'
          : '<div class="ai-a wait"><p><span class="spin"></span>考えています…（10〜20秒ほど）</p></div>');
  }
  /** AIの答え（かんたんな Markdown：見出し・箇条書き・太字）を HTML に。中身は必ず esc してから */
  function aiText(t) {
    const out = [];
    let list = null;
    const inl = (s) => esc(s).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    String(t || '').split('\n').forEach((line) => {
      const m = /^\s*(?:[-*・•]|\d+[.)．])\s+(.*)$/.exec(line);
      if (m) { if (!list) { list = []; out.push(list); } list.push('<li>' + inl(m[1]) + '</li>'); return; }
      list = null;
      if (!line.trim()) return;
      const h = /^\s*#{1,6}\s*(.*)$/.exec(line);
      out.push(h ? '<h4>' + inl(h[1]) + '</h4>' : '<p>' + inl(line) + '</p>');
    });
    return out.map((x) => (Array.isArray(x) ? '<ul>' + x.join('') + '</ul>' : x)).join('');
  }
  function aiRefresh() {
    const w = $('#sheet-root .ai-wrap');
    if (!w) return;
    const ta = $('textarea[name="q"]', w), keep = ta ? ta.value : '';
    w.innerHTML = aiBody();
    const t2 = $('textarea[name="q"]', w);
    if (t2) t2.value = keep;
    aiScroll();
  }
  function aiScroll() {
    const log = $('#sheet-root .ai-log');
    if (!log || !AI.items.length) return;
    const last = log.lastElementChild;
    if (last && last.scrollIntoView) last.scrollIntoView({ block: 'nearest' });
  }
  async function aiSend(f) {
    if (AI.sending) return;
    const q = f.q.value.trim();
    if (!q) return;
    const item = { q: q, a: '', err: '' };
    AI.items.push(item); AI.sending = true;
    f.q.value = '';
    aiRefresh();
    try {
      const r = await api('aiAsk', { q: q, kind: AI.kind, thread: AI.th, ref: AI.kind === 'ex' ? AI.ref : '', ctx: AI.kind === 'ex' ? AI.ctx : '' });
      Object.assign(item, r.item); AI.th = r.item.th; AI.used = r.used; AI.lim = r.lim;
    } catch (e) {
      item.err = (e && e.message) || 'うまくいきませんでした。少し待ってもう一度試してください。';
      AI.items.pop(); // 失敗した質問は会話に残さず、入れた文を戻す
      AI.sending = false;
      aiRefresh();
      const t = $('#sheet-root textarea[name="q"]');
      if (t) t.value = q;
      sheetError(item.err);
      return;
    }
    AI.sending = false;
    aiRefresh();
  }
  /** 履歴：会話ごとに（新しい順） */
  async function aiHistory() {
    openSheet('AIとの会話の履歴', '<p class="empty small"><span class="spin"></span>読み込み中…</p>');
    let r;
    try { r = await api('aiChats', {}); } catch (e) { if ($('#sheet-root .sheet')) openSheet('AIとの会話の履歴', '<p class="empty small" role="alert">' + esc(e.message) + '</p>'); return; }
    S.aiChats = r.items || [];
    AI.used = r.used; AI.lim = r.lim;
    const by = {};
    S.aiChats.forEach((x) => { (by[x.th] = by[x.th] || []).push(x); });
    const threads = Object.keys(by).map((k) => by[k].sort((a, b) => (a.at < b.at ? -1 : 1))).sort((a, b) => (a[a.length - 1].at < b[b.length - 1].at ? 1 : -1));
    if (!$('#sheet-root .sheet')) return;
    openSheet('AIとの会話の履歴', (threads.length ? '<ul class="ai-threads">' + threads.map((t) =>
      '<li><button data-act="ai-thread" data-v="' + esc(t[0].th) + '"><b>' + esc(t[0].q.slice(0, 60)) + '</b>' +
      '<small>' + esc(t[t.length - 1].at.slice(5, 16).replace('-', '/')) + '・' + esc(t[0].kind === 'ex' ? t[0].ref : AI_KIND_LABEL[t[0].kind] || '') + '・' + t.length + '回</small></button></li>').join('') + '</ul>'
      : '<p class="empty small">まだありません。</p>') +
      '<p class="note">見られるのは自分だけです（管理者も中身は見られません。回数だけ）。</p>' +
      '<div class="actions"><button type="button" class="btn" data-act="ai-open">' + icon('spark') + 'AIに聞く</button></div>');
  }
  function aiOpenThread(th) {
    const items = (S.aiChats || []).filter((x) => x.th === th).sort((a, b) => (a.at < b.at ? -1 : 1));
    if (!items.length) return;
    const last = items[items.length - 1];
    openAi({ kind: last.kind, ref: last.kind === 'ex' ? last.ref : '', ctx: '', th: th, items: items });
    if (last.kind === 'ex') { AI.kind = 'ex'; aiRefresh(); }
  }
  /** 種目の画面から：その種目の説明（画面に出ている文）を一緒に送る */
  function aiFromEx() {
    const d = $('#sheet-root .detail'), h = $('#sheet-root .sheet-h h2');
    const name = h ? h.textContent.trim() : '';
    const ctx = d ? d.innerText.replace(/\n{2,}/g, '\n').slice(0, 2800) : '';
    openAi({ kind: 'ex', ref: name, ctx: ctx });
  }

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
