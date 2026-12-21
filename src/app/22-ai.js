  // ===== src/app/22-ai.js：AIに聞く（2.32.0。Google の Gemini の無料枠） =====
  // どの画面からでも上のバーの「AI」で開く。2.32.0-t4：何でも聞ける（何について聞くかは選ばない）
  // 送るもの（毎回ぜんぶ：ユーザーの決定 12/21）：質問・自分の記録・部のメニュー・使い方ガイドの要点・種目の説明（種目の画面から／質問に種目名があるとき）・
  // 幹部は部全体の記録。名前は送らない（サーバーの aiMasker_ で「部員A」などにかえる）
  // 画面（2.32.0-t3）：チャットの形。上に会話の題（最初の質問）と「履歴」「新しい会話」、まん中に会話（ここだけ動く）、下に入力欄（固定）
  // 2.32.0-t8（ユーザーの希望 12/21「ChatGPT・Claude・Gemini を参考に徹底的にブラッシュアップ」。選んだもの）：
  // 止める（待っている間は送るボタンが■）・作り直す（もう一度／短く／くわしく／やさしく）・質問を直す（その質問から先を置きかえる）・表・
  // 続きの候補（AIが答えと同じ1回で出す）・いちばん下へ・少しずつ表示（届いた答えを上から順に見せる演出）・履歴の検索・会話の題（AIが付ける／変えられる）・
  // 会話を消す（行は残して「消した日時」。回数はそのまま）・答えの中の種目名から種目の画面へ（「AIの会話にもどる」で戻れる）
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
  // edit：直している質問の番号（-1 はなし）・redoOpen：「作り直す」の選び方を出しているか・hq：履歴をさがす言葉・thMenu／thRen／thDel：履歴で操作を出している会話・
  // keepTop：種目の画面へ行く前の会話の位置（もどったら同じところを見せる）
  const AI = { th: '', items: [], ref: '', ctx: '', used: null, lim: null, sending: false, view: 'chat', threads: null, histErr: '', guide: null,
    edit: -1, redoOpen: false, hq: '', thMenu: '', thRen: '', thDel: '', keepTop: null };
  // 作り直すときの答え方（サーバーの AI_STYLE と同じ）
  const AI_REDO = [['', 'もう一度'], ['short', '短く'], ['long', 'くわしく'], ['easy', 'やさしく']];
  const AI_STYLE_LABEL = { short: '短く', long: 'くわしく', easy: 'やさしく' };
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
      AI.th = opt.th || ''; AI.items = opt.items || []; AI.keepTop = null;
    }
    AI.view = 'chat'; AI.guide = null; AI.edit = -1; AI.redoOpen = false;
    openSheet('AIに聞く', '<div class="ai-wrap">' + aiTop() + '<div class="ai-scroll">' + aiMain() + '</div>' + aiCompose() + '</div>', { wide: true, cls: 'chat' });
    aiCompSync();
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
  /** 会話の題：AIが付けた題（変えたもの）。なければ最初の質問 */
  function aiThTitle(list) { const x = list.find((y) => y.title); return x ? x.title : (list[0] && list[0].q) || ''; }
  /** 自分の質問。保存された質問は、左の ✎ で直せる（その質問から先を新しい答えに置きかえる）。直している間は、その場で書きかえる */
  function aiQHtml(x, i) {
    if (AI.edit === i) {
      return '<li class="ai-msg me editing"><form data-form="ai-editq" data-i="' + i + '" class="ai-edit">' +
        '<textarea name="q" rows="3" maxlength="500" aria-label="質問を直す">' + esc(x.q) + '</textarea>' +
        '<p class="ai-edit-note">送ると、この質問から先の答えは新しいものに置きかわります（1回と数えます）。</p>' +
        '<div class="ai-edit-b"><button type="button" class="btn small" data-act="ai-edit-x">やめる</button>' +
        '<button type="submit" class="btn small primary">' + icon('send') + '送る</button></div></form></li>';
    }
    const can = !!x.id && !AI.sending && !x.wait;
    return '<li class="ai-msg me">' + (can ? '<button type="button" class="ai-qedit" data-act="ai-edit" data-i="' + i + '" aria-label="この質問を直す">' + icon('edit') + '</button>' : '') +
      '<div class="ai-bub">' + esc(x.q) + '</div></li>';
  }
  function aiItemHtml(x, i) {
    const q = aiQHtml(x, i), last = i === AI.items.length - 1, idle = !AI.sending;
    const av = '<span class="ai-av" aria-hidden="true">' + icon('spark') + '</span>';
    // この画面で聞いたものだけ、かかった時間と流れを出す（履歴から開いた会話にはない）。すぐ断られたエラー（段階がない）には出さない
    const flow = x.wid && x.took != null && (x.a || (x.steps && x.steps.length)) ? aiFlowHtml(x) : '';
    if (x.a) {
      const saw = aiSaw(x), fresh = !!x.fresh;
      x.fresh = false; // 少しずつ表示は、届いたときの1回だけ
      const redoOk = last && idle && !!x.id;
      // 答えのすぐ下に操作（コピー・作り直す）、そのあとに使ったモデル（せまいときは次の行）
      const meta = '<div class="ai-meta"><span class="ai-acts"><button type="button" class="ai-act" data-act="ai-copy" data-i="' + i + '">' + icon('copy') + 'コピー</button>' +
        (redoOk ? '<button type="button" class="ai-act" data-act="ai-redo-open" aria-expanded="' + AI.redoOpen + '">' + icon('reload') + '作り直す</button>' : '') + '</span>' +
        '<span class="ai-model">' + esc(aiModelName(x.model)) + ' で回答' + (AI_STYLE_LABEL[x.style] ? '（' + AI_STYLE_LABEL[x.style] + '）' : '') + '</span>' +
        (saw ? '<span class="ai-saw">' + esc(saw) + '</span>' : '') +
        (x.note ? '<span class="ai-switch">' + esc(x.note) + '</span>' : '') + '</div>';
      const redo = redoOk && AI.redoOpen ? '<div class="ai-redo" role="group" aria-label="作り直す">' +
        AI_REDO.map((r) => '<button type="button" class="ai-pill" data-act="ai-redo" data-v="' + r[0] + '">' + r[1] + '</button>').join('') + '<span class="ai-redo-n">1回と数えます</span></div>' : '';
      const next = last && idle && x.next && x.next.length ? '<div class="ai-next"><p class="ai-label">次に聞くなら</p><ul>' +
        x.next.map((t) => '<li><button type="button" data-act="ai-eg" data-v="' + esc(t) + '">' + esc(t) + '</button></li>').join('') + '</ul></div>' : '';
      return q + '<li class="ai-msg ai">' + av + '<div class="ai-body">' + flow + '<div class="ai-ans' + (fresh && !reduceMotion() ? ' ai-reveal' : '') + '">' + aiText(x.a, fresh) + '</div>' +
        meta + redo + next + '</div></li>';
    }
    if (x.err) {
      return q + '<li class="ai-msg ai err">' + av + '<div class="ai-body">' + flow + '<div class="ai-ans" role="alert"><p>' + esc(x.err) + '</p>' +
        (x.retry ? '<button type="button" class="btn small" data-act="ai-retry" data-i="' + i + '">' + icon('reload') + 'もう一度送る</button>' : '') + '</div></div></li>';
    }
    if (x.parked) { // 止めた：サーバーは続けているので、できた答えは「履歴」に入る
      return q + '<li class="ai-msg ai parked">' + av + '<div class="ai-body"><div class="ai-ans"><p>止めました。答えができたら「履歴」に入ります（この会話の続きにも入ります。今日の回数には入ります）。</p>' +
        '<button type="button" class="btn small" data-act="ai-hist">' + icon('clock') + '履歴を見る</button></div></div></li>';
    }
    return q + '<li class="ai-msg ai wait" data-w="' + esc(x.wid || '') + '">' + av + '<div class="ai-body">' + aiFlowHtml(x) + '</div></li>';
  }
  // ---------- どう進んでいるか（2.32.0-t6：ユーザーの希望 12/21「何をやっているかを詳しく・折りたたむ・時間はカウント式」） ----------
  // ふだんは1行（いま何をしているか・送ってからの時間 0:12 が数えて進む・›）。押すと時刻つきの流れが開き、もう一度押すと閉じる。
  // 答えが出たあとも「✓ 0:34 で答えました ›」として答えの上に残る（この画面で聞いたものだけ）。
  // 流れの中身は、サーバーが書く段階（aiProgress を2〜4秒ごとに見る）と、画面で起きたこと（送った・通信が切れた・送り直した・届いた）。
  // 時間では打ち切らない（12/21「制限時間を無制限に」）。裏に回っても、戻ったら続きを見て受け取る
  const AI_WHY_TEXT = { day: '今日の上限', min: '1分あたりの上限', zero: 'このキーでは無料枠なし', lim: '上限', '404': '使えないモデル', busy: '混雑', net: 'つながらない', empty: '答えが空' };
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
      else if (y.k === 'ask' && y.skip) add('ng', nm + '：' + (AI_WHY_TEXT[y.why] || '使えない') + 'で休ませ中 → とばした');
      else if (y.k === 'ask') {
        add('ok', nm + ' に送った' + (y === asks[0] && send ? '（約\u2060' + aiNum(send.n) + '字）' : ''));
        if (y.why) {
          const nx = asks[asks.indexOf(y) + 1];
          add('ng', nm + '：' + (AI_WHY_TEXT[y.why] || '使えなかった') + (y.code ? '（Googleの返事 ' + y.code + '）' : '') + (nx ? ' → ' + aiModelName(nx.m) + ' へ' : ''), t + (y.d || 0));
        }
      } else if (y.k === 'answer') add('ok', nm + ' から答えを受け取った（' + aiNum(y.n) + '字）');
      else if (y.k === 'save') add('ok', '名前をもとにもどして保存した');
    });
    return rows.map((r, k) => Object.assign({ k: k }, r)).sort((a, b) => a.t - b.t || a.o - b.o || a.k - b.k);
  }
  /** いま何をしているか（たたんだ1行と、流れのいちばん下） */
  function aiNow(x) {
    const st = x.steps || [], has = (k) => st.some((y) => y.k === k);
    if (!st.length) return x.lost ? 'つながるのを待っています' : '送っています';
    if (has('save')) return '答えを受け取っています';
    if (has('answer')) return '名前をもとにもどして保存しています';
    const a = st.filter((y) => y.k === 'ask' && !y.skip).pop();
    if (a && !a.ok && !a.why) return aiModelName(a.m) + ' が答えを書いています';
    if (a) return '次のモデルに切りかえています';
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
      (wait ? '<p class="ai-slow"' + (Date.now() - x.t0 < 30000 ? ' hidden' : '') + '>くわしい答えは、2〜3分かかることがあります。閉じても止めても、できた答えは「履歴」に入ります。</p>' : '') + '</div>';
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
   * reveal：届いたばかり（上から順に少しずつ出す。--d がそのかたまりの出る時刻）
   */
  function aiText(t, reveal) {
    const out = [], seen = new Set(), ix = aiExIndex();
    let list = null, k = 0;
    const d = () => (reveal ? ' style="--d:' + Math.min(k++ * 55, 1600) + 'ms"' : '');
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
    const row = /^\s*\|.*\|\s*$/, sep = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
    const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    const lines = String(t || '').split('\n');
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n];
      if (!line.trim()) continue;
      if (row.test(line) && n + 1 < lines.length && sep.test(lines[n + 1])) { // 表（1行目が見出し、2行目が |---|）
        const head = cells(line), body = [];
        for (n += 2; n < lines.length && row.test(lines[n]); n++) body.push(cells(lines[n]));
        n--; list = null;
        out.push('<div class="ai-tbl" role="region" aria-label="表" tabindex="0"' + d() + '><table><thead><tr>' + head.map((c) => '<th>' + inl(c) + '</th>').join('') + '</tr></thead><tbody>' +
          body.map((r) => '<tr>' + head.map((c, j) => '<td data-label="' + esc(c.replace(/\*\*|`/g, '')) + '">' + inl(r[j] || '') + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>');
        continue;
      }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { list = null; continue; }
      const m = /^\s*(?:[-*・•]|(\d+)[.)．])\s+(.*)$/.exec(line);
      if (m) {
        const tag = m[1] ? 'ol' : 'ul';
        if (!list || list.tag !== tag) { list = { tag: tag, start: m[1] ? Number(m[1]) : 1, li: [] }; out.push(list); }
        list.li.push('<li' + d() + '>' + inl(m[2]) + '</li>');
        continue;
      }
      list = null;
      const h = /^\s*#{1,6}\s*(.*)$/.exec(line);
      out.push(h ? '<h4' + d() + '>' + inl(h[1]) + '</h4>' : '<p' + d() + '>' + inl(line) + '</p>');
    }
    return out.map((x) => (typeof x === 'string' ? x : '<' + x.tag + (x.tag === 'ol' && x.start > 1 ? ' start="' + x.start + '"' : '') + '>' + x.li.join('') + '</' + x.tag + '>')).join('');
  }
  /** 下の入力欄（会話を書きかえても、これは作り直さない：入れかけの文とキーボードを残すため） */
  function aiCompose() {
    return '<form data-form="ai" class="ai-compose" novalidate>' +
      '<button type="button" class="ai-down" data-act="ai-down" aria-label="いちばん下へ" hidden>' + icon('down') + '</button>' +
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
    // 待っている間は「■ 止める」（2.32.0-t8。サーバーは止まらないので、できた答えは「履歴」に入る）
    const stop = AI.sending && AI.items.some((x) => x.wait);
    b.type = stop ? 'button' : 'submit';
    if (stop) b.dataset.act = 'ai-stopwait'; else delete b.dataset.act;
    b.disabled = stop ? false : AI.sending || !ta.value.trim();
    b.classList.toggle('stop', stop);
    b.innerHTML = icon(stop ? 'stop' : 'send');
    b.setAttribute('aria-label', stop ? '止める' : '送る');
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
    aiDownSync();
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
  /** redo：{ from（この行から先を置きかえる）, style（答え方）, undo（はずしたやりとり。うまくいかなければもどす） }（質問を直す・作り直す：2.32.0-t8） */
  async function aiSend(f, text, redo) {
    if (AI.sending || AI.view !== 'chat') return;
    const ta = $('#sheet-root .ai-compose textarea');
    const q = String(text != null ? text : ta ? ta.value : '').trim();
    if (!q) { if (ta) ta.focus(); return; }
    redo = redo || null;
    const item = { q: q, a: '', err: '', wait: true, wid: newRid(), rid: newRid(), steps: [], t0: Date.now(), ev: [{ t: 0, s: 'ok', text: redo ? (redo.style || redo.same ? '作り直しを頼んだ' : '直した質問を送った') : '質問を送った' }],
      undo: redo ? redo.undo : null };
    AI.items.push(item); AI.sending = true; AI.edit = -1; AI.redoOpen = false;
    if (text == null && ta) { ta.value = ''; aiGrow(ta); }
    aiRefresh(); aiScroll('end');
    aiWaitFor(item, Object.assign({ q: q, thread: AI.th, ref: AI.ref, ctx: AI.ref ? AI.ctx : '', exs: aiExMentioned(q), guide: aiGuideText() },
      redo ? { from: redo.from, style: redo.style || '' } : {}));
  }
  /** i 番目のやりとりから先を置きかえて聞き直す（質問を直す・作り直す）。サーバーは答えができてから前の分を消す */
  function aiRedo(i, q, style, same) {
    const old = AI.items[i];
    if (!old || !old.id || AI.sending) return;
    const kept = AI.items.splice(i);
    aiSend(null, q, { from: old.id, style: style, undo: kept, same: same });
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
    const tick = setInterval(() => { if (!fin) aiPaintWait(item, true); }, 1000);
    const note = (text) => { item.ev.push({ t: Date.now() - item.t0, s: 'note', text: text }); };
    // サーバーの時刻を画面の時計に合わせる：受け取った時刻 −（サーバーで経った時間 now − at）＝ サーバーが始めた時刻。
    // 通信にかかった分だけ遅めに出るので、いちばん早い（小さい）値を使う。端末とサーバーの時計のずれには左右されない
    const align = (at, now, got) => {
      if (!at || !now) return;
      if (item.offAt !== at) { item.offAt = at; item.off = null; } // サーバーの別の回（送り直しなど）なら、合わせ直す
      const o = got - (now - at) - item.t0;
      item.off = Math.max(0, item.off == null ? o : Math.min(item.off, o));
    };
    const end = (fn) => {
      if (fin) return;
      fin = true; clearInterval(tick);
      item.wait = false; item.stop = null; AI.sending = false; item.took = Date.now() - item.t0;
      fn();
      // 質問を直す・作り直すがうまくいかなかった（止めた）：前のやりとりにもどす（サーバーでも前のまま。止めたときは、できたら履歴で置きかわる）
      let back = false;
      if (item.undo && !item.a) {
        const at = AI.items.indexOf(item);
        if (at >= 0) { AI.items.splice.apply(AI.items, [at, 1].concat(item.undo)); back = true; }
        if (item.err) toast(item.err); else if (item.parked) toast('止めました。答えができたら「履歴」に入ります');
      }
      item.undo = null;
      aiRefresh(); aiScroll(item.a ? 'answer' : back ? 'none' : 'end');
    };
    const ok = (r) => end(() => {
      if (AI.items.indexOf(item) >= 0) { Object.assign(item, r.item); if (r.item.th) AI.th = r.item.th; } // 待っている間に「新しい会話」にしたときは、前の会話に入れない
      AI.used = r.used; AI.lim = r.lim;
      item.ev.push({ t: item.took, s: 'ok', text: '答えが届いた' });
      item.open = false; // 答えが出たら流れはたたむ（答えを読めるように。押せばまた開く）
      item.fresh = true; // 少しずつ表示（届いたときの1回だけ）
    });
    const bad = (e) => end(() => {
      item.err = (e && e.message) || 'うまくいきませんでした。少し待ってもう一度試してください。';
      item.retry = !(e && /^(ai_limit|ai_off|ai_key|forbidden|not_player)$/.test(e.code || ''));
      if (e && e.code === 'ai_limit' && aiLim()) AI.used = aiLim(); // 下の回数も「今日 5/5回」に
    });
    item.stop = () => end(() => { item.parked = true; });
    const send = () => {
      const rid = item.rid;
      api('aiAsk', Object.assign({}, payload, { rid: rid })).then((r) => {
        if (item.rid !== rid) return;
        if (!fin && r && r.prog) { item.steps = r.prog.steps || item.steps; align(r.prog.at, r.prog.now, Date.now()); }
        ok(r);
      }, (e) => {
        if (fin || item.rid !== rid) return;
        if (e && (e.code === 'timeout' || e.code === 'network' || e.code === 'hidden')) {
          if (!mainDead) { note('通信が切れた（アプリが裏に回ったなど）。サーバーは続けているので、できるのを待つ'); mainDead = true; item.lost = true; aiPaintWait(item); }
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
      try { const r = await api('aiProgress', { rid: item.rid }); p = r ? r.p : null; now = (r && r.now) || 0; got = true; } catch (e) { /* 読めないときは次にまた見る */ }
      if (fin) return;
      const age = Date.now() - sentAt;
      if (got) {
        polls++;
        if (p) {
          seen = true; item.lost = false; item.steps = p.steps || []; align(p.at, now, Date.now());
          if (p.done) { ok(p.done); return; }
          if (p.err) { bad({ code: p.err.code, message: p.err.message }); return; }
        } else if (!seen && !resent && polls >= 3 && age > (mainDead ? 15000 : 40000)) {
          resent = true; item.rid = newRid(); item.lost = false; item.steps = []; item.off = null; // 届かなかった（Google 側で止まった）：1回だけ送り直す
          note('サーバーに届いていなかったので、送り直した'); send();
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
    } catch (e) { AI.histErr = (e && e.message) || '読み込めませんでした。'; AI.threads = []; }
    if (AI.view === 'hist') { aiRefresh(); const sc = $('#sheet-root .ai-scroll'); if (sc) sc.scrollTop = 0; }
  }
  function aiThreadsBuild() {
    const by = {};
    (S.aiChats || []).forEach((x) => { (by[x.th] = by[x.th] || []).push(x); });
    AI.threads = Object.keys(by).map((k) => by[k].sort((a, b) => (a.at < b.at ? -1 : 1))).sort((a, b) => (a[a.length - 1].at < b[b.length - 1].at ? 1 : -1));
  }
  function aiHistHtml() {
    if (AI.threads === null) return '<p class="ai-loading"><span class="spin"></span>読み込み中…</p>';
    if (AI.histErr) return '<p class="empty small" role="alert">' + esc(AI.histErr) + '</p>';
    if (!AI.threads.length) return '<div class="ai-none"><span class="ai-mark" aria-hidden="true">' + icon('clock') + '</span><p>まだ会話はありません。</p></div>';
    return '<div class="ai-hist"><label class="ai-hs">' + icon('search') +
      '<input type="search" name="aihq" value="' + esc(AI.hq) + '" placeholder="会話をさがす" aria-label="会話をさがす" enterkeyhint="search" autocomplete="off"></label>' +
      '<div class="ai-hlist">' + aiHistList() + '</div>' +
      '<p class="ai-fine">見られるのは自分だけです（管理者も中身は見られません。回数だけ）。消した会話も、今日の回数には入ったままです。</p></div>';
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
    const del = AI.thDel === th ? '<div class="ai-th-del" role="alert"><p>「' + esc(title) + '」を消しますか？ 元にもどせません（今日の回数はそのままです）。</p>' +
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
    const rows = (S.aiChats || []).filter((x) => x.th === th).sort((a, b) => (a.at < b.at ? -1 : 1));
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
    const items = (S.aiChats || []).filter((x) => x.th === th).sort((a, b) => (a.at < b.at ? -1 : 1));
    if (!items.length) return;
    const last = items[items.length - 1];
    AI.items = items.map((x) => Object.assign({}, x)); AI.th = th; AI.edit = -1; AI.redoOpen = false;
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
