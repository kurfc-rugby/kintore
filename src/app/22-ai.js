  // ===== src/app/22-ai.js：AIに聞く（2.32.0。Google の Gemini の無料枠） =====
  // どの画面からでも上のバーの「AI」で開く。2.32.0-t4：何でも聞ける（何について聞くかは選ばない）
  // 送るもの（毎回ぜんぶ：ユーザーの決定 12/21）：質問・自分の記録・部のメニュー・使い方ガイドの要点・種目の説明（種目の画面から／質問に種目名があるとき）・
  // 幹部は部全体の記録。名前は送らない（サーバーの aiMasker_ で「部員A」などにかえる）
  // 画面（2.32.0-t3）：チャットの形。上に会話の題（最初の質問）と「履歴」「新しい会話」、まん中に会話（ここだけ動く）、下に入力欄（固定）
  // 2.32.0-t8（ユーザーの希望 12/21「ChatGPT・Claude・Gemini を参考に徹底的にブラッシュアップ」。選んだもの）：
  // 止める（待っている間は送るボタンが■）・作り直す（もう一度／短く／くわしく／やさしく）・質問を直す（その質問から先を置きかえる）・表・
  // 続きの候補（AIが答えと同じ1回で出す）・いちばん下へ・少しずつ表示（届いた答えを上から順に見せる演出）・履歴の検索・会話の題（AIが付ける／変えられる）・
  // 会話を消す（行は残して「消した日時」。回数はそのまま）・答えの中の種目名から種目の画面へ（「AIの会話にもどる」で戻れる）
  // 2.32.0-t9（ユーザーの希望 12/21「少しずつ表示ができてないので直して」「文字・画像・動画・音声・PDFすべてに対応したい」「普段は考える深さ中・熟考ボタンで高」）：
  // 少しずつ表示を、文字が流れて出る形に（届いた答えを先頭から1秒に60字ずつ。■で最後まですぐ出す）・熟考ボタン（押している間は考える深さを高に。3.8 Flash・3.6 Flash だけ）・
  // ＋でファイルを付ける（写真・動画・音声・PDF・テキスト。1回3つまで。サーバーが Google の Files API に置く：48時間で消える）・話して入力（ブラウザの音声入力）
  // 2.32.0-t17（ユーザーの依頼 12/22「全て直して欲しい」）：ログアウトで会話を忘れる・閉じても入れかけの文と付けたファイルが残る（見える）・■で止めてもほかの操作を待たせない・
  // 順番待ち（同時に10人まで）・届かなかったら早めに知らせる・免除の下書きで固まらない・ふだんは Helium → Flash-Lite・「混雑」は Google 側のことと分かる言葉に
  // 「たとえば」：立場で変える（選手・幹部・種目の画面から）。押すとそのまま聞く
  const AI_EG = {
    player: ['胸のメニューを作って', '最近の調子はどう？', 'ベンチプレスを伸ばすコツは？', '通知を受け取るには？'],
    staff: ['今週、声をかけたほうがいい人は？', 'FW 向けに来週のメニューの案を出して', '最近がんばっている人は？', '胸のメニューを作って'],
    other: ['胸のメニューを作って', 'ベンチプレスを伸ばすコツは？', '筋肉痛のときは休むべき？', '通知を受け取るには？'],
    ex: ['よくあるまちがいは？', '代わりになる種目は？', '何回・何セットがいい？']
  };
  // 2.32.0-t15：けがで休む申し込みも AI でできるので、「けがは書かない」をやめて「病名・くわしい症状は書かない」に（ユーザー 12/21）
  const AI_FINE = 'Google の Gemini（無料枠）が答えます。答えはまちがうことがあります。送った内容は Google のサービスの改善に使われ、人が読むこともあります。名前や、病名・くわしい症状など人に知られたくないことは書かないでください（けがで休むときは「けが」と書けば十分です）。けがや痛みの手当ては、トレーナーや病院に相談してください。';
  // 見たもの（サーバーが「me+menu+team+ex+guide」の形で残す。guide はいつも送るので出さない）。2.32.0-t3 までの会話は general・me・ex・menu・team のどれか
  const AI_SAW = { me: '自分の記録', menu: '部のメニュー', team: '部全体の記録（名前なし）' };
  const AI_MODEL_LABEL = { 'gemini-helium': 'Gemini Helium', 'gemini-4-hydrogen': 'Gemini 4 Hydrogen', // 2.32.0-t12：まず Helium
    'gemini-3.8-flash': 'Gemini 3.8 Flash', 'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite', 'gemini-3.1-flash-lite': 'Gemini 3.1 Flash-Lite', 'gemini-flash-latest': 'Gemini Flash（最新）', 'gemini-3.6-flash': 'Gemini 3.6 Flash' };
  /** 使ったモデルの名前。Google が版の番号つき（gemini-helium-001 など）で返したときも、知っている名前で出す。知らないものは単語の頭を大文字に */
  const aiModelName = (id) => {
    const k = String(id || '').replace(/^models\//, ''), base = k.replace(/-\d{3}$/, '');
    if (AI_MODEL_LABEL[k]) return AI_MODEL_LABEL[k];
    if (AI_MODEL_LABEL[base]) return AI_MODEL_LABEL[base];
    return k.replace(/^gemini-/, 'Gemini ').replace(/-flash-lite/i, ' Flash-Lite').replace(/-flash/i, ' Flash').replace(/-pro/i, ' Pro').replace(/-preview.*$/i, '（プレビュー）')
      .replace(/-(?=[a-z0-9])/g, ' ').replace(/\b([a-z])/g, (m) => m.toUpperCase());
  };
  const aiOn = () => !!(loginAll() && S.data && S.data.ai && S.data.ai.on && me() && me().perm !== 'guest');
  // view：chat（会話）・hist（履歴）。threads：履歴の会話（null は読み込み中）。ref・ctx：種目の画面から開いたときの種目名と説明。guide：使い方ガイドの要点（開くたびに作る）
  // edit：直している質問の番号（-1 はなし）・redoOpen：「作り直す」の選び方を出しているか・hq：履歴をさがす言葉・thMenu／thRen／thDel：履歴で操作を出している会話・
  // keepTop：種目の画面へ行く前の会話の位置（もどったら同じところを見せる）
  // deep：熟考（押している間）・att：入力欄に付けたファイル（送ると質問に移る）
  // recAsk：記録の下書きで「足す・置きかえる」を聞いている答えの番号・draft：入力欄の入れかけの文（閉じても残す）・editText：直している途中の質問・who：だれの会話か（2.32.0-t17）
  const AI0 = () => ({ th: '', items: [], ref: '', ctx: '', used: null, lim: null, sending: false, view: 'chat', threads: null, histErr: '', guide: null,
    edit: -1, editText: null, redoOpen: false, hq: '', thMenu: '', thRen: '', thDel: '', keepTop: null, deep: false, att: [], recAsk: -1, draft: '', who: '' });
  const AI = AI0();
  const aiDropUrls = (fs) => (fs || []).forEach((f) => { if (f.url) { try { URL.revokeObjectURL(f.url); } catch (e) { /* noop */ } } });
  /** AIのことを全部忘れる：会話・付けたファイル・入れかけの文・履歴（ログアウト・ログインが切れた・ちがう人がログインした。2.32.0-t17：前は残っていて、同じ端末の次の人に見えていた） */
  function aiReset() {
    AI.items.forEach((x) => { if (x.quit) x.quit(); clearTimeout(x.timer); if (x.unfollow) x.unfollow(); x.shown = null; aiDropUrls(x.files); });
    AI.att.forEach((a) => { a.gone = true; }); aiDropUrls(AI.att);
    if (aiRec) { try { aiRec.abort(); } catch (e) { /* noop */ } }
    Object.assign(AI, AI0()); S.aiChats = null;
  }
  // 付けられるファイル（2.32.0-t9）。大きさの上限（MB）・長さの上限（秒）はサーバー（AI_FILE_KINDS）と同じ
  const AI_KIND = { image: '写真', video: '動画', audio: '音声', pdf: 'PDF', text: 'テキスト' };
  const AI_KIND_ICON = { image: 'image', video: 'film', audio: 'wave', pdf: 'doc', text: 'doc' };
  const AI_KIND_MB = { image: 20, video: 50, audio: 30, pdf: 30, text: 2 };
  const AI_ATT_MAX = 3, AI_VIDEO_SEC = 180, AI_AUDIO_SEC = 600, AI_IMG_PX = 1600, AI_ONE_SHOT = 4 * 1048576;
  const AI_ACCEPT = 'image/*,video/*,audio/*,application/pdf,text/plain,text/csv,text/markdown,.txt,.md,.csv,.json,.heic,.heif,.mov,.m4a';
  const aiFilesOk = () => !!(S.data && S.data.ai && S.data.ai.files);
  // 話して入力（ブラウザの音声入力。使えない端末ではボタンを出さない）
  const AI_SR = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  // 作り直すときの答え方（サーバーの AI_STYLE と同じ）
  const AI_REDO = [['', 'もう一度'], ['short', '短く'], ['long', 'くわしく'], ['easy', 'やさしく']];
  const AI_STYLE_LABEL = { short: '短く', long: 'くわしく', easy: 'やさしく' };
  /** この人について送る記録の説明（画面の案内に使う。サーバーの opAiAsk_ と同じ決め方） */
  function aiSends() {
    const out = [];
    if (mePlayer()) out.push('自分の記録（回数・マックス・体重・免除の期間など）'); // 免除の理由は送らない（2.32.0-t17：ユーザーの決定 12/22）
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
    const who = (me() || {}).id || '';
    if (AI.who !== who) { if (AI.who) aiReset(); AI.who = who; } // 前の人の会話が残っていたら忘れる（ログアウトのときにも忘れている。念のため）
    if (opt.ref || opt.th || !AI.items.length) {
      AI.ref = opt.ref || ''; AI.ctx = opt.ctx || '';
      AI.th = opt.th || ''; AI.items = opt.items || []; AI.keepTop = null;
    }
    AI.view = 'chat'; AI.guide = null; AI.edit = -1; AI.editText = null; AI.redoOpen = false; AI.recAsk = -1;
    openSheet('AIに聞く', '<div class="ai-wrap">' + aiTop() + '<div class="ai-scroll">' + aiMain() + '</div>' + aiCompose() + '</div>', { wide: true, cls: 'chat' });
    aiAttPaint(); // 付けておいたファイルを出す（2.32.0-t17：前は、閉じて開くと見えないのに、次の質問で送られていた）
    const ta0 = $('#sheet-root .ai-compose textarea');
    if (ta0 && AI.draft) aiGrow(ta0);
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
    // 文字が流れて出ている間は、読み上げを待ってもらう（出し終わってからまとめて）
    return '<ol class="ai-log" role="log" aria-live="polite" aria-label="AIとの会話"' + (AI.items.some((x) => x.shown != null) ? ' aria-busy="true"' : '') + '>' + AI.items.map(aiItemHtml).join('') + '</ol>';
  }
  /** 会話の前：何でも聞ける・何を一緒に送るか・「たとえば」 */
  function aiWelcome() {
    const eg = AI.ref ? AI_EG.ex : can('anyStaff') ? AI_EG.staff : mePlayer() ? AI_EG.player : AI_EG.other;
    return '<div class="ai-hello">' +
      '<div class="ai-hello-h"><span class="ai-mark" aria-hidden="true">' + icon('spark') + '</span><h3>' + (AI.ref ? esc(AI.ref) + 'について聞く' : '何でも聞いてください') + '</h3></div>' +
      '<p class="ai-desc">' + (AI.ref ? 'この種目のやり方・ポイントも一緒に送って答えます。ほかのことも聞けます。' : '筋トレのやり方・メニュー作り・食事や休み方・アプリの使い方など、何でも聞けます。') + '</p>' +
      (AI.ref ? '' : aiVidBtn()) +
      '<p class="ai-desc ai-sends">' + icon('lock') + '<span>' + aiSends().join('・') + 'も一緒に送って答えます。名前は送らず「部員A」などにかえます。</span></p>' +
      '<div class="ai-eg"><p class="ai-label">たとえば</p><ul class="ai-sugg">' + eg.map((t) =>
        '<li><button type="button" data-act="ai-eg" data-v="' + esc(t) + '"><span>' + esc(t) + '</span>' + icon('send') + '</button></li>').join('') + '</ul></div>' +
      '<p class="ai-fine">' + AI_FINE + (aiFilesOk() ? '付けたファイル（写真・動画など）は Google に48時間置かれます。写真・動画・音声の顔や声・名前は「部員A」にかえられません。' : '') +
      'やりとりは「履歴」から見返せます。アプリで見られるのは自分だけですが、部のスプレッドシートを開ける人は記録を見られます。</p></div>';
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
    const fs = x.files || [];
    if (AI.edit === i) {
      return '<li class="ai-msg me editing"><form data-form="ai-editq" data-i="' + i + '" class="ai-edit">' + (fs.length ? aiQFiles(fs) : '') +
        '<textarea name="q" rows="3" maxlength="500" aria-label="質問を直す">' + esc(AI.editText != null ? AI.editText : x.q) + '</textarea>' +
        '<p class="ai-edit-note">送ると、この質問から先の答えは新しいものに置きかわります（1回と数えます）。' + (fs.length ? '付けたファイルは、そのまま一緒に送ります。' : '') + '</p>' +
        '<div class="ai-edit-b"><button type="button" class="btn small" data-act="ai-edit-x">やめる</button>' +
        '<button type="submit" class="btn small primary">' + icon('send') + '送る</button></div></form></li>';
    }
    const can = !!x.id && !AI.sending && !x.wait && x.shown == null;
    return '<li class="ai-msg me">' + (can ? '<button type="button" class="ai-qedit" data-act="ai-edit" data-i="' + i + '" aria-label="この質問を直す">' + icon('edit') + '</button>' : '') +
      '<div class="ai-qcol">' + (fs.length ? aiQFiles(fs) : '') + (x.q ? '<div class="ai-bub">' + esc(x.q) + '</div>' : '') + '</div></li>';
  }
  /** 質問に付けたファイル（2.32.0-t9）：写真はその場の絵（この画面で付けたものだけ）、ほかは種類の絵と名前・長さか大きさ */
  function aiQFiles(fs) {
    return '<ul class="ai-qfiles" aria-label="付けたファイル">' + fs.map((f) => {
      const pic = f.url && f.k === 'image' ? f.url : f.thumb || '';
      return '<li class="ai-qf' + (pic ? ' pic' : '') + '">' + (pic ? '<img src="' + esc(pic) + '" alt="' + esc(AI_KIND[f.k] || '') + '：' + esc(f.n || '') + '">' + (f.k === 'video' ? '<span class="ai-play" aria-hidden="true">' + icon('play') + '</span>' : '')
        : '<span class="ai-qf-ic" aria-hidden="true">' + icon(AI_KIND_ICON[f.k] || 'doc') + '</span><span class="ai-qf-t"><b>' + esc(f.n || AI_KIND[f.k] || 'ファイル') + '</b><small>' +
          esc((AI_KIND[f.k] || 'ファイル') + (f.dur ? '・' + aiClock(f.dur * 1000) : f.s ? '・' + aiSize(f.s) : '')) + '</small></span>') + '</li>';
    }).join('') + '</ul>';
  }
  /** 1.2MB・340KB */
  const aiSize = (b) => (b >= 1048576 ? (Math.round(b / 104857.6) / 10) + 'MB' : Math.max(1, Math.round(b / 1024)) + 'KB');
  function aiItemHtml(x, i) {
    const q = aiQHtml(x, i), last = i === AI.items.length - 1, idle = !AI.sending;
    const av = '<span class="ai-av" aria-hidden="true">' + icon('spark') + '</span>';
    // この画面で聞いたものだけ、かかった時間と流れを出す（履歴から開いた会話にはない）。すぐ断られたエラー（段階がない）には出さない
    const flow = x.wid && x.took != null && (x.a || (x.steps && x.steps.length)) ? aiFlowHtml(x) : '';
    if (x.a && x.shown != null) { // 少しずつ表示の途中（2.32.0-t9）：文字が流れて出る。操作・モデル・次に聞くならは、出し終わってから
      return q + '<li class="ai-msg ai" data-i="' + i + '">' + av + '<div class="ai-body">' + flow + '<div class="ai-ans streaming" data-s="' + esc(x.wid || '') + '">' + aiStreamHtml(x) + '</div></div></li>';
    }
    if (x.a) {
      const saw = aiSaw(x);
      const redoOk = last && idle && !!x.id;
      const tags = [x.think === 'high' ? '熟考' : '', AI_STYLE_LABEL[x.style] || ''].filter(Boolean); // 熟考（2.32.0-t9）・作り直した答え方
      // 答えのすぐ下に操作（コピー・作り直す）、そのあとに使ったモデル（せまいときは次の行）
      const meta = '<div class="ai-meta"><span class="ai-acts"><button type="button" class="ai-act" data-act="ai-copy" data-i="' + i + '">' + icon('copy') + 'コピー</button>' +
        (redoOk ? '<button type="button" class="ai-act" data-act="ai-redo-open" aria-expanded="' + AI.redoOpen + '">' + icon('reload') + '作り直す</button>' : '') + '</span>' +
        '<span class="ai-model">' + esc(aiModelName(x.model)) + ' で回答' + (tags.length ? '（' + tags.join('・') + '）' : '') + '</span>' +
        (saw ? '<span class="ai-saw">' + esc(saw) + '</span>' : '') +
        (x.note ? '<span class="ai-switch">' + esc(x.note) + '</span>' : '') +
        (x.nosave ? '<span class="ai-switch">' + (x.nosave === 2 ? 'この会話はほかの画面で消されたので、この答えは「履歴」に残していません' : '混み合っていて、この答えは「履歴」に残せませんでした') + '（とっておくときは、コピーしてください）</span>' : '') + '</div>';
      const redo = redoOk && AI.redoOpen ? '<div class="ai-redo" role="group" aria-label="作り直す">' +
        AI_REDO.map((r) => '<button type="button" class="ai-pill" data-act="ai-redo" data-v="' + r[0] + '">' + r[1] + '</button>').join('') + '<span class="ai-redo-n">1回と数えます</span></div>' : '';
      // 2.32.0-t10：AIの提案（聞き返したときの答えの候補・記録の下書き・グラフ）。答えの候補を出すときは「次に聞くなら」は出さない
      const act = x.act || {}, choices = last && idle && act.choices && act.choices.length ? aiChoicesHtml(act.choices) : '';
      const extra = (act.rec ? aiRecHtml(act.rec, i) : '') + (act.chart ? aiChartHtml(act.chart, i) : '') + (act.go ? aiGoHtml(act.go) : ''); // go：画面の案内（2.32.0-t11）
      const next = !choices && last && idle && x.next && x.next.length ? '<div class="ai-next"><p class="ai-label">次に聞くなら</p><ul>' +
        x.next.map((t) => '<li><button type="button" data-act="ai-eg" data-v="' + esc(t) + '">' + esc(t) + '</button></li>').join('') + '</ul></div>' : '';
      return q + '<li class="ai-msg ai" data-i="' + i + '">' + av + '<div class="ai-body">' + flow + '<div class="ai-ans">' + aiText(x.a) + '</div>' +
        extra + choices + meta + redo + next + '</div></li>';
    }
    if (x.err) {
      // 熟考のモデルが使えなかった（2.32.0-t9）：熟考をオフにして送り直せる
      const light = x.code === 'ai_deep' && last && idle ? '<button type="button" class="btn small" data-act="ai-retry-light" data-i="' + i + '">' + icon('send') + '熟考をオフにして送る</button>' : '';
      return q + '<li class="ai-msg ai err" data-i="' + i + '">' + av + '<div class="ai-body">' + flow + '<div class="ai-ans" role="alert"><p>' + esc(x.err) + '</p>' +
        (light || x.retry ? '<div class="ai-err-b">' + light + (x.retry ? '<button type="button" class="btn small" data-act="ai-retry" data-i="' + i + '">' + icon('reload') + 'もう一度送る</button>' : '') + '</div>' : '') + '</div></div></li>';
    }
    if (x.parked) { // 止めた：サーバーは続けているので、できた答えは「履歴」に入る。順番待ちの間に止めたら、まだ始まっていない
      return q + '<li class="ai-msg ai parked" data-i="' + i + '">' + av + '<div class="ai-body"><div class="ai-ans"><p>' + (x.parked === 'queue' ? '止めました（順番を待っているところだったので、まだ聞いていません）。' :
        '止めました。答えができたら「履歴」に入ります（この会話の続きにも入ります。今日の回数には入ります）。') + '</p>' +
        '<button type="button" class="btn small" data-act="ai-hist">' + icon('clock') + '履歴を見る</button></div></div></li>';
    }
    return q + '<li class="ai-msg ai wait" data-i="' + i + '" data-w="' + esc(x.wid || '') + '">' + av + '<div class="ai-body">' + aiFlowHtml(x) + '</div></li>';
  }
  // ---------- どう進んでいるか（2.32.0-t6：ユーザーの希望 12/21「何をやっているかを詳しく・折りたたむ・時間はカウント式」） ----------
  // ふだんは1行（いま何をしているか・送ってからの時間 0:12 が数えて進む・›）。押すと時刻つきの流れが開き、もう一度押すと閉じる。
  // 答えが出たあとも「✓ 0:34 で答えました ›」として答えの上に残る（この画面で聞いたものだけ）。
  // 流れの中身は、サーバーが書く段階（aiProgress を2〜4秒ごとに見る）と、画面で起きたこと（送った・通信が切れた・送り直した・届いた）。
  // 時間では打ち切らない（12/21「制限時間を無制限に」）。裏に回っても、戻ったら続きを見て受け取る
  // 混雑は、自分が使った回数とは関係ないと分かるように「Google 側が」と書く（2.32.0-t17：ユーザーの質問 12/22「最初の質問なのに弾かれるのは何で？」）
  const AI_WHY_TEXT = { day: '今日の上限（部全体で使い切った）', min: '1分あたりの上限', zero: 'このキーでは無料枠なし', lim: '上限', '404': '使えないモデル', busy: 'Google 側が混んでいて使えない', gerr: 'Google 側のエラー', slow: '時間内に返事がない',
    net: 'つながらない', empty: '答えが空', safe: '安全のため答えない', conf: '設定が合わない', bad: '受け付けない頼み方', deny: '使えない状態' }; // conf・bad：2.32.0-t9（考える深さがそのモデルに合わない・添付の形式など）。deny：2.32.0-t12（Google がそのモデルを断った）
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
      else if (y.k === 'file' && y.d != null) { // 2.32.0-t9：付けたファイルを Google が読めるようになるまで
        const kinds = (y.kinds || []).map((k) => AI_KIND[k] || 'ファイル').filter((k, j, a) => a.indexOf(k) === j).join('・') || 'ファイル';
        add(y.why ? 'ng' : 'ok', y.why ? '付けた' + kinds + 'を Google が' + (y.why === 'slow' ? '読み込み終わらなかった' : '読めなかった') : '付けた' + kinds + '（' + y.n + 'つ）を Google が読み込んだ', t + (y.d || 0));
      }
      else if (y.k === 'ask' && y.skip) add('note', nm + ' は、さっき' + (y.why === 'busy' ? ' Google 側が混んでいた' : '時間がかかりすぎた') + 'ので、とばした（あと' + (y.left > 90 ? Math.ceil(y.left / 60) + '分' : (y.left || 60) + '秒') + 'ほど）');
      else if (y.k === 'refile') add('note', '前に付けたファイルが Google から消えていたので、外して聞き直した');
      else if (y.k === 'ask') {
        add('ok', nm + ' に送った' + (y === asks[0] && send ? '（約\u2060' + aiNum(send.n) + '字' + (send.files ? '・ファイル' + send.files + 'つ' : '') + (send.deep ? '・熟考' : '') + '）' : ''));
        if (y.why) {
          const nx = asks[asks.indexOf(y) + 1];
          add('ng', nm + '：' + (AI_WHY_TEXT[y.why] || '使えなかった') + (y.code ? '（Googleの返事 ' + y.code + '）' : '') + (nx ? ' → ' + aiModelName(nx.m) + ' へ' : ''), t + (y.d || 0));
        }
      } else if (y.k === 'answer') add('ok', nm + ' から答えを受け取った（' + aiNum(y.n) + '字）');
      else if (y.k === 'save') add(y.ng ? 'ng' : 'ok', y.ng === 2 ? 'この会話はほかの画面で消されたので、履歴には残さなかった' : y.ng ? '混み合っていて、履歴に保存できなかった' : '名前をもとにもどして保存した');
    });
    return rows.map((r, k) => Object.assign({ k: k }, r)).sort((a, b) => a.t - b.t || a.o - b.o || a.k - b.k);
  }
  /** いま何をしているか（たたんだ1行と、流れのいちばん下） */
  function aiNow(x) {
    const st = x.steps || [], has = (k) => st.some((y) => y.k === k);
    if (!st.length) return x.queued ? '順番を待っています（いま聞いている人が多いため）' : x.lost ? 'つながるのを待っています' : '送っています';
    if (has('save')) return '答えを受け取っています';
    if (has('answer')) return '名前をもとにもどして保存しています';
    const a = st.filter((y) => y.k === 'ask' && !y.skip).pop();
    if (a && !a.ok && !a.why) return aiModelName(a.m) + ' が答えを書いています';
    if (a) return '次のモデルに切りかえています';
    const f = st.find((y) => y.k === 'file');
    if (f && f.d == null) return '付けたファイルを Google が読み込んでいます';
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
      (wait ? '<p class="ai-slow"' + (Date.now() - x.t0 < 30000 ? ' hidden' : '') + '>' + (x.deep ? '熟考は、3〜5分かかることがあります。' : '混んでいるときは、数分かかることがあります。') +
        '閉じても止めても、できた答えは「履歴」に入ります。</p>' : '') + '</div>';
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
   */
  const AI_LI = /^\s*(?:[-*・•]|(\d+)[.)．])\s+(.*)$/, AI_HR = /^\s*([-*_])(\s*\1){2,}\s*$/;
  const AI_ROW = /^\s*\|.*\|\s*$/, AI_SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  function aiText(t, seen0) { // seen0：もうリンクにした種目（答えの途中から続きを作るとき。同じ種目のリンクは1回だけ）
    const out = [], seen = seen0 || new Set(), ix = aiExIndex();
    let list = null;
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
    const row = AI_ROW, sep = AI_SEP;
    const cells = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
    const lines = String(t || '').split('\n');
    for (let n = 0; n < lines.length; n++) {
      const line = lines[n];
      if (!line.trim()) continue;
      if (row.test(line) && n + 1 < lines.length && sep.test(lines[n + 1])) { // 表（1行目が見出し、2行目が |---|）
        const head = cells(line), body = [];
        for (n += 2; n < lines.length && row.test(lines[n]); n++) body.push(cells(lines[n]));
        n--; list = null;
        out.push('<div class="ai-tbl" role="region" aria-label="表" tabindex="0"><table><thead><tr>' + head.map((c) => '<th>' + inl(c) + '</th>').join('') + '</tr></thead><tbody>' +
          body.map((r) => '<tr>' + head.map((c, j) => '<td data-label="' + esc(c.replace(/\*\*|`/g, '')) + '">' + inl(r[j] || '') + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>');
        continue;
      }
      if (AI_HR.test(line)) { list = null; continue; }
      const m = AI_LI.exec(line);
      if (m) {
        const tag = m[1] ? 'ol' : 'ul';
        if (!list || list.tag !== tag) { list = { tag: tag, start: m[1] ? Number(m[1]) : 1, li: [] }; out.push(list); }
        list.li.push('<li>' + inl(m[2]) + '</li>');
        continue;
      }
      list = null;
      const h = /^\s*#{1,6}\s*(.*)$/.exec(line);
      out.push(h ? '<h4>' + inl(h[1]) + '</h4>' : '<p>' + inl(line) + '</p>');
    }
    return out.map((x) => (typeof x === 'string' ? x : '<' + x.tag + (x.tag === 'ol' && x.start > 1 ? ' start="' + x.start + '"' : '') + '>' + x.li.join('') + '</' + x.tag + '>')).join('');
  }
  // ---------- 少しずつ表示（2.32.0-t9：ユーザーの希望 12/21「少しずつ表示ができてないので直して」「ChatGPTのように書かれている様子が見たい」「1秒で何文字出すとかにして」） ----------
  // 前（t8）は、かたまりごとに0.6秒ほどで出し終わり、同時に画面も動くので、一度に出たように見えていた。
  // いまは ChatGPT のように、届いた答えを先頭から1秒に AI_CPS 字ずつ、文字が流れて出す（長い答えでも速めない。40ミリ秒ごとに書きかえる）。答えはもう全部届いているので、見せ方だけ。
  // 画面は、書いているところについていく（いちばん下を見せる）。自分で上へ動かしたら、ついていくのをやめる（いちばん下にもどせば、またついていく）。
  // ■（送るボタン）・次の質問を送る・会話を閉じると、すぐ最後まで出す。動きを減らす設定では、はじめから全部出す
  const AI_CPS = 60;
  /** 先頭から n 字（表は1行ずつ・太字の途中は閉じる・記号だけの行や途中のリンクは、まだ出さない） */
  function aiCut(t, n) {
    t = String(t || '');
    if (n >= t.length) return t;
    if (n > 0 && /[\ud800-\udbff]/.test(t.charAt(n - 1))) n++; // 絵文字などの途中で切らない
    const ls = t.lastIndexOf('\n', n - 1) + 1;
    let le = t.indexOf('\n', ls);
    if (le < 0) le = t.length;
    if (/^\s*\|/.test(t.slice(ls, le))) { // 表の行は1行ずつ（途中で切ると表にならない）。見出しの行なら、次の |---| の行まで
      const ne = le < t.length ? t.indexOf('\n', le + 1) : -1, next = le < t.length ? t.slice(le + 1, ne < 0 ? t.length : ne) : '';
      return t.slice(0, AI_SEP.test(next) ? (ne < 0 ? t.length : ne) : le);
    }
    let s = t.slice(0, n);
    const tail = s.slice(ls);
    if (/^\s*([-*_#>]+|\d+[.)．]?)\s*$/.test(tail)) return s.slice(0, ls); // 「-」「##」「1.」だけは、次の字が来るまで出さない
    const lk = tail.lastIndexOf('[');
    if (lk >= 0 && !/\]\([^)]*\)/.test(tail.slice(lk))) s = s.slice(0, ls + lk); // [リンク](… の途中
    s = s.replace(/(^|[^*])\*$/, '$1');
    if (((s.slice(ls).match(/\*\*/g) || []).length) % 2) s = /\*\*$/.test(s) ? s.slice(0, -2) : s + '**'; // 太字の途中：閉じておく（「**」だけなら、まだ出さない）
    return s;
  }
  const AI_CARET = '<span class="ai-caret" aria-hidden="true"></span>';
  /** 終わりに丸い印を付ける */
  function aiCaret(h) {
    const m = /<\/(p|h4|li)>(<\/[ou]l>)?$/.exec(h);
    return m ? h.slice(0, m.index) + AI_CARET + h.slice(m.index) : h + '<p class="ai-cb">' + AI_CARET + '</p>';
  }
  /** 流れている答え：いまの分と、その終わりに丸い印 */
  const aiStreamHtml = (x) => aiCaret(aiText(aiCut(x.a, x.shown || 0)));
  /** 書いている途中の所の始まり：最後の「ふつうの行」（段落か見出し）の先頭。それより前は、もう変わらない（箇条書き・表は、次の行で形が変わることがある） */
  function aiTailAt(t) {
    for (let e = t.length; e > 0;) {
      const s = t.lastIndexOf('\n', e - 1) + 1, l = t.slice(s, e);
      if (l.trim() && !/^\s*\|/.test(l) && !AI_LI.test(l) && !AI_HR.test(l) && !AI_SEP.test(l)) return s;
      e = s - 1;
    }
    return 0;
  }
  /** 流れている答えを、書き足す。書き終わった段落には触らず、書いている途中の所だけを作り直す（2.34.0。
   *  前は0.04秒ごとに全部を作り直していたので、長い答えの終わりごろは、電池と熱を使っていた）。できる中身は aiStreamHtml と同じ */
  const AI_DRAWN = new WeakMap(); // 要素 → { x, fix：書き終わった所（字）, n：その要素の数, seen }
  function aiStreamDraw(x, el) {
    const t = aiCut(x.a, x.shown || 0), p = aiTailAt(t);
    let d = AI_DRAWN.get(el);
    if (!d || d.x !== x || d.fix > p) { d = { x: x, fix: 0, n: 0, seen: new Set() }; AI_DRAWN.set(el, d); }
    while (el.childNodes.length > d.n) el.lastChild.remove();
    if (p > d.fix) { el.insertAdjacentHTML('beforeend', aiText(t.slice(d.fix, p), d.seen)); d.fix = p; d.n = el.childNodes.length; }
    el.insertAdjacentHTML('beforeend', aiCaret(aiText(t.slice(p), new Set(d.seen))));
  }
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.__aiDraw = (a, step) => { // 開発時のテスト用：1字ずつ書き足した中身が、全部を作り直したときと同じか（ちがった所を返す）
    const el = document.createElement('div'), x = { a: a, shown: 0 }, b = document.createElement('div'), bad = [];
    for (let n = 1; n <= a.length; n += step || 1) { x.shown = n; aiStreamDraw(x, el); b.innerHTML = aiStreamHtml(x); if (el.innerHTML !== b.innerHTML) bad.push([n, el.innerHTML.slice(-160), b.innerHTML.slice(-160)]); }
    return bad;
  };
  function aiStream(x) {
    if (x.shown == null) return;
    const len = x.a.length, t0 = performance.now(), sc = $('#sheet-root .ai-scroll');
    let follow = true, touched = 0;
    const off = () => { follow = false; touched = performance.now(); };
    const evs = ['wheel', 'touchmove', 'keydown', 'mousedown'];
    if (sc) evs.forEach((e) => sc.addEventListener(e, off, { passive: true }));
    x.unfollow = () => { if (sc) evs.forEach((e) => sc.removeEventListener(e, off)); };
    const step = () => {
      if (x.shown == null) return;
      const el = $('#sheet-root .ai-ans[data-s="' + x.wid + '"]'), n = Math.min(len, Math.floor((performance.now() - t0) / 1000 * AI_CPS));
      if (!el || n >= len) { aiStreamEnd(x, follow); return; }
      if (!follow && sc && performance.now() - touched > 800 && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 40) follow = true; // 自分でいちばん下にもどした
      if (n > x.shown) { x.shown = n; aiStreamDraw(x, el); if (follow && sc) sc.scrollTop = sc.scrollHeight; }
      x.timer = setTimeout(step, 40);
    };
    x.timer = setTimeout(step, 40);
  }
  /** 最後まで出す（操作・モデル・次に聞くならも出す）。follow：ついていっていたら、出し終わった分（次に聞くなら など）も見せる */
  function aiStreamEnd(x, follow) {
    if (!x || x.shown == null) return;
    clearTimeout(x.timer); x.shown = null;
    if (x.unfollow) { x.unfollow(); x.unfollow = null; }
    const sc = $('#sheet-root .ai-scroll'), top = sc ? sc.scrollTop : 0;
    if (AI.view !== 'chat' || !sc) return;
    aiRefresh();
    sc.scrollTop = follow ? sc.scrollHeight : top;
  }
  /** 流れている答えを、すぐ最後まで出す（■・次を送る・新しい会話・履歴） */
  function aiStreamAll() { AI.items.filter((x) => x.shown != null).forEach((x) => aiStreamEnd(x, false)); }
  // ---------- AIの提案（2.32.0-t10：ユーザーの決定 12/21「不明なところはAIが聞き返してくる」「やったことを話して・写真から記録」「グラフで見せる」） ----------
  /** 聞き返したときの答えの候補（押すと、その言葉で答える。書いて答えてもよい） */
  function aiChoicesHtml(list) {
    return '<div class="ai-choices" role="group" aria-label="答えを選ぶ">' + list.map((t) => '<button type="button" class="ai-pill ai-choice" data-act="ai-eg" data-v="' + esc(t) + '">' + esc(t) + '</button>').join('') +
      '<span class="ai-redo-n">書いて答えても大丈夫です</span></div>';
  }
  /** 記録の下書きの日付：AIが言った日（なければ今日）。未来・やったメニューの60日より前は入れられない（bad に理由） */
  function aiRecDate(r) {
    const t = S.data.today, d = aiDay(r.date) ? r.date : t;
    if (d > t) return { d: t, bad: '未来の日には入れられません' };
    if (r.type === 'workout' && d < L.addDays(t, -WK_PAST)) return { d: d, bad: WK_PAST + '日より前の日には入れられません' };
    return { d: d, bad: '' };
  }
  /** 1種目のセットの書き方：同じ重さ・回数が続くところはまとめる（60kg×8回 ×3セット） */
  function aiSetsText(its) {
    const runs = [];
    its.forEach((it) => {
      const k = (it.w == null ? '' : it.w) + '|' + (it.r == null ? '' : it.r), n = Math.max(1, it.s || 1), last = runs[runs.length - 1];
      if (last && last.k === k) last.n += n; else runs.push({ k: k, w: it.w, r: it.r, n: n });
    });
    return runs.map((x) => (x.w != null ? maxKg(x.w) + 'kg' : x.r != null ? '自重' : '') + (x.r != null ? '×' + x.r + '回' : '') + (x.n > 1 || (x.w == null && x.r == null) ? (x.w != null || x.r != null ? ' ×' : '') + x.n + 'セット' : '')).join('・');
  }
  /** その日にもう入っているもの：「ベンチプレス 60kg×8回 ×3セット、スクワット 100kg×5回 ほか2種目」（2.32.0-t17：前は種目名が出ていなかった） */
  function aiCurText(items) {
    const g = wkGroups(items).map((x) => { const t = aiSetsText(x.its.map((it) => ({ w: wkN(it.w), r: wkN(it.r), s: wkN(it.s) || 1 }))); return x.n + (t ? ' ' + t : ''); });
    return g.slice(0, 3).join('、') + (g.length > 3 ? ' ほか' + (g.length - 3) + '種目' : '');
  }
  /** 記録の下書きのカード：中身と「入れる」（押すと、いつもの画面が中身入りで開く。保存は本人が押す） */
  function aiRecHtml(r, i) {
    if (r.type === 'exempt') return aiExRecHtml(r, i);
    if (r.type === 'feedback') return aiFbRecHtml(r, i);
    if (r.type === 'body') return aiBodyRecHtml(r, i);
    const max = r.type === 'max', dd = aiRecDate(r), can = max ? !!me() && me().perm !== 'guest' : mePlayer();
    const body = max ? '<ul class="ai-rec-l">' + MAX_K.map((k) => '<li><span>' + k[1] + '</span><b>' + (r[k[0]] != null ? '<span class="num">' + maxKg(r[k[0]]) + '</span>kg' : '<span class="dash">－</span>') + '</b></li>').join('') + '</ul>'
      : '<ul class="ai-rec-l">' + wkGroups(r.items).map((g) => '<li><span>' + esc(g.n) + '</span><b>' + esc(aiSetsText(g.its) || '種目だけ') + '</b></li>').join('') + '</ul>';
    let foot;
    if (!can) foot = '<p class="ai-rec-hint">' + (max ? 'マックスを入れられるのは部員だけです。' : 'やったメニューを入れられるのは選手だけです。') + '</p>';
    else if (dd.bad) foot = '<p class="ai-rec-hint err">' + esc(dd.bad) + '。日付を言い直してください。</p>';
    else if (AI.recAsk === i) {
      const cur = wkOf(me().id, dd.d);
      foot = '<div class="ai-rec-ask" role="alert"><p>' + mdw(dd.d) + 'には、もう' + (cur ? '「' + esc(aiCurText(cur.items)) + '」' : 'やったメニュー') + 'が入っています。</p><div class="ai-rec-b">' +
        '<button type="button" class="btn small primary" data-act="ai-rec-open" data-i="' + i + '" data-mode="add">足して開く</button>' +
        '<button type="button" class="btn small" data-act="ai-rec-open" data-i="' + i + '" data-mode="replace">置きかえて開く</button>' +
        '<button type="button" class="btn small" data-act="ai-rec-x">やめる</button></div></div>';
    } else {
      foot = '<button type="button" class="btn small primary ai-rec-go" data-act="ai-rec-open" data-i="' + i + '">' + icon('plus') + (max ? 'マックスに入れる' : 'やったメニューに入れる') + '</button>' +
        '<p class="ai-rec-hint">押すと、いつもの画面がこの中身で開きます。確かめてから「保存」を押してください（まだ保存していません）。</p>';
    }
    return '<div class="ai-rec" role="group" aria-label="記録の下書き"><p class="ai-rec-h">' + icon('edit') + '<b>' + (max ? 'マックス' : 'やったメニュー') + 'の下書き</b><span>' + mdw(dd.d) +
      (r.mode === 'add' ? '・前の分に足す' : r.mode === 'replace' ? '・前の分と置きかえる' : '') + '</span></p>' + body +
      (r.note ? '<p class="ai-rec-note">メモ：' + esc(r.note) + '</p>' : '') + foot + '</div>';
  }
  /** 「入れる」：やったメニュー・マックスの画面を、下書きを入れて開く（上に「AIの会話にもどる」）。その日にもう記録があって、足すか置きかえるかが決まっていなければ先に聞く */
  async function aiRecOpen(i, mode) {
    const x = AI.items[i], r = x && x.act && x.act.rec, m = me();
    if (!r || !m) return;
    const sc = $('#sheet-root .ai-scroll');
    // 2.32.0-t11：免除の申し込み・要望・不具合・体重をまとめて
    const other = { exempt: [aiExCheck, aiExDraft], feedback: [() => '', aiFbDraft], body: [aiBodyCheck, aiBodyDraft] }[r.type];
    if (other) {
      const bad = other[0](r);
      if (bad) { toast(bad); return; }
      AI.keepTop = sc ? sc.scrollTop : null;
      other[1](r);
      return;
    }
    const dd = aiRecDate(r);
    if (dd.bad) { toast(dd.bad); return; }
    AI.keepTop = sc ? sc.scrollTop : null;
    if (r.type === 'max') { aiMaxDraft(r, dd.d); return; }
    if (!mePlayer()) { toast('やったメニューを入れられるのは選手だけです'); return; }
    const list = await loadWk(m.id);
    if (!list) { toast('やったメニューを読み込めませんでした。少し待ってもう一度押してください'); return; }
    const cur = wkOf(m.id, dd.d), md = mode || r.mode;
    if (cur && !md) { AI.recAsk = i; aiRefresh(); if (sc && AI.keepTop != null) sc.scrollTop = AI.keepTop; return; }
    AI.recAsk = -1;
    openWorkout(dd.d, { items: r.items, note: r.note || '', mode: cur ? md : '', key: x.id || x.wid || '' });
  }
  /** マックスの画面を、下書きの数を入れて開く（その日の記録があれば、その値に下書きの種目だけ重ねる） */
  function aiMaxDraft(r, d) {
    const m = me();
    openMax(m.id);
    const f = $('#sheet-root form[data-form="max1"]');
    if (!f) return;
    f.date.value = d; maxFill(f, m.id, d);
    MAX_K.forEach((k) => { if (r[k[0]] != null) f[k[0]].value = r[k[0]]; });
    if (r.note && !f.note.value) f.note.value = r.note;
    f.aiRec = r; // 日付を変えても、下書きの数を残す（aiMaxKeep）
    aiDraftMark(f);
  }
  /** マックスの日付を変える前に呼ぶ：下書きで入れた種目の、いまの数（手で直した数も）とメモを覚えて、もどす関数を返す（2.32.0-t17：前は、日付を直すと下書きの数が消えていた） */
  function aiMaxKeep(f) {
    const r = f.aiRec, vals = MAX_K.filter((k) => r[k[0]] != null).map((k) => [k[0], f[k[0]].value]), note = r.note ? f.note.value : '';
    return () => { vals.forEach((v) => { f[v[0]].value = v[1]; }); if (note) f.note.value = note; };
  }
  /** 下書きを入れた画面の上に：「AIの下書きを入れました」と「AIの会話にもどる」。btn：押すボタンの名前（保存・申し込む・送る・登録する）。extra：ほかに伝えること */
  function aiDraftMark(f, btn, extra) {
    f.insertAdjacentHTML('afterbegin', aiDraftNote(btn, extra));
    const b = $('#sheet-root .sheet-b');
    if (b) b.insertAdjacentHTML('afterbegin', aiBackHtml());
  }
  const aiDraftNote = (btn, extra) => '<p class="ai-draft" role="status">' + icon('spark') + '<span>AIの下書きを入れました（まだ' + (btn === '送る' ? '送って' : btn === '申し込む' ? '申し込んで' : btn === '登録する' ? '登録して' : '保存して') + 'いません）。' +
    '確かめてから「' + esc(btn || '保存') + '」を押してください。' + (extra ? '<br>' + extra : '') + '</span></p>';
  const aiBackHtml = () => '<button type="button" class="btn small ai-backto" data-act="ai-open">' + icon('back') + 'AIの会話にもどる</button>';
  /** 下書きのカードの形（見出し・中身・下の操作） */
  const aiCard = (label, sub, body, foot) => '<div class="ai-rec" role="group" aria-label="' + esc(label) + '"><p class="ai-rec-h">' + icon('edit') + '<b>' + esc(label) + '</b>' + (sub ? '<span>' + sub + '</span>' : '') + '</p>' + body + foot + '</div>';
  const aiGoBtn = (i, label, hint) => '<button type="button" class="btn small primary ai-rec-go" data-act="ai-rec-open" data-i="' + i + '">' + icon('plus') + esc(label) + '</button><p class="ai-rec-hint">' + hint + '</p>';
  // ---------- 免除の申し込み（2.32.0-t11）：選手は「免除を申し込む」、管理者・マネージャーは自分のページと同じく「免除を追加」（そのまま登録）の画面を開く ----------
  const AI_EX_BACK = 14, AI_EX_AHEAD = 180, AI_EX_DAYS = 120; // サーバーの EXREQ_BACK_DAYS・EXREQ_AHEAD_DAYS・EXREQ_MAX_DAYS と同じ
  const aiExDirect = () => can('record');
  /** YYYY-MM-DD で、ほんとうにある日付か（2000〜2100年）。AIが 9999-12-31 などを返しても、日数を数えて固まらないように（2.32.0-t17） */
  const aiDay = (d) => /^(20\d\d|2100)-\d\d-\d\d$/.test(d || '') && L.isDate(d);
  const aiExOk = (r) => aiDay(r.from) && aiDay(r.to) && r.from <= r.to;
  const aiExDays = (r) => Math.round((L.parse(r.to) - L.parse(r.from)) / 864e5) + 1;
  /** 入れられないわけ（なければ空） */
  function aiExCheck(r) {
    const t = S.data.today, direct = aiExDirect();
    if (!mePlayer()) return '免除は選手だけです（週の目標がある人）';
    if (!aiExOk(r)) return '日付を読み取れませんでした。いつからいつまでかを、もう一度伝えてください';
    if (!direct && r.from < L.addDays(t, -AI_EX_BACK)) return AI_EX_BACK + '日より前の分は申し込めません。マネージャーに伝えてください';
    if (!direct && r.to > L.addDays(t, AI_EX_AHEAD)) return '半年より先の分は申し込めません';
    if (!direct && aiExDays(r) > AI_EX_DAYS) return '一度に申し込めるのは' + AI_EX_DAYS + '日までです';
    if (direct && aiExDays(r) > 366) return '一度に登録できるのは1年までです';
    return '';
  }
  function aiExRecHtml(r, i) {
    const direct = aiExDirect(), bad = aiExCheck(r), okD = aiExOk(r);
    const body = '<ul class="ai-rec-l"><li><span>期間</span><b>' + (okD ? '<span class="nw">' + mdw(r.from) + (r.to !== r.from ? '〜</span><span class="nw">' + mdw(r.to) : '') + '</span><span class="nw">（' + aiExDays(r) + '日）</span>' : '<span class="dash">－</span>') + '</b></li>' +
      '<li><span>理由</span><b>' + esc(r.reason || 'その他') + '</b></li>' + (r.note ? '<li><span>メモ</span><b>' + esc(r.note) + '</b></li>' : '') + '</ul>';
    const foot = (r.cut && okD ? '<p class="ai-rec-hint">終わりの日が先すぎたので、1年先までにしてあります。</p>' : '') + (bad ? '<p class="ai-rec-hint err">' + esc(bad) + '。</p>'
      : aiGoBtn(i, direct ? '免除に入れる' : '免除の申し込みに入れる', '押すと、いつもの画面がこの中身で開きます。確かめてから「' + (direct ? '登録する' : '申し込む') + '」を押してください（まだ' + (direct ? '登録して' : '申し込んで') + 'いません）。' +
        (direct ? '' : '主将・副主将（または管理者）が認めると免除になります。')));
    return aiCard(direct ? '免除の下書き' : '免除の申し込みの下書き', '', body, foot);
  }
  function aiExDraft(r) {
    const m = me(), direct = aiExDirect();
    if (direct) openExempt(m.id); else openExReqForm();
    const f = $('#sheet-root form[data-form="' + (direct ? 'exempt' : 'exreq') + '"]');
    if (!f) return;
    f.from.value = r.from; f.to.value = r.to;
    const why = Array.from(f.reason.options).find((o) => o.value === r.reason) || Array.from(f.reason.options).find((o) => o.value === 'その他');
    if (why) f.reason.value = why.value;
    f.note.value = r.note || '';
    aiDraftMark(f, direct ? '登録する' : '申し込む');
  }
  // ---------- 要望・不具合（2.32.0-t11）：いつもの「要望・不具合を送る」を中身入りで開く ----------
  function aiFbRecHtml(r, i) {
    const k = (FB_KINDS.find((x) => x[0] === r.kind) || FB_KINDS[2])[1];
    return aiCard('要望・不具合の下書き', esc(k), '<p class="ai-rec-text">' + nl2br(r.text) + '</p>',
      aiGoBtn(i, '送る画面に入れる', '押すと、いつもの画面がこの中身で開きます。確かめてから「送る」を押してください（まだ送っていません）。管理者に届きます。'));
  }
  function aiFbDraft(r) {
    openFeedback();
    const f = $('#sheet-root form[data-form="feedback"]');
    if (!f) return;
    const k = $('input[name="kind"][value="' + (FB_KINDS.some((x) => x[0] === r.kind) ? r.kind : 'other') + '"]', f);
    if (k) k.checked = true;
    f.text.value = r.text;
    aiDraftMark(f, '送る');
  }
  // ---------- 体重をまとめて入れる（2.32.0-t11。幹部）：名前を名簿の選手に合わせて、いつもの「体重をまとめて入れる」を中身入りで開く ----------
  /** 名前を在籍の選手に合わせる：サーバーが決めた部員ID → 同じ名前 → 空白を除いて同じ → 名字か名前だけで1人。合わなければ miss */
  function aiBodyMatch(r) {
    const list = S.data.members.filter((m) => m.active && m.player), hit = [], miss = [], seen = {};
    const one = (f) => { const h = list.filter(f); return h.length === 1 ? h[0] : null; };
    r.people.forEach((x) => {
      const t = String(x.n || '').replace(/(さん|くん|君)$/, '').trim(), tight = t.replace(/\s+/g, '');
      const m = (x.id && list.find((y) => y.id === x.id)) || one((y) => y.name.trim() === t) || one((y) => y.name.replace(/\s+/g, '') === tight) || (tight ? one((y) => y.name.trim().split(/\s+/).indexOf(tight) >= 0) : null);
      if (m && !seen[m.id]) { seen[m.id] = 1; hit.push({ id: m.id, name: m.name, w: x.w }); } else miss.push(x);
    });
    return { hit: hit, miss: miss };
  }
  const aiBodyDate = (r) => (aiDay(r.date) ? r.date : S.data.today);
  function aiBodyCheck(r) {
    if (!can('body')) return '体重をまとめて入れられるのは、管理者・マネージャー・主将・副主将です';
    if (aiBodyDate(r) > S.data.today) return '未来の日には入れられません';
    if (!aiBodyMatch(r).hit.length) return '名簿の選手と合う名前がありません。名前を確かめてください';
    return '';
  }
  function aiBodyRecHtml(r, i) {
    const mt = aiBodyMatch(r), bad = aiBodyCheck(r), kg = (w) => '<span class="num">' + w + '</span>kg';
    const body = '<ul class="ai-rec-l">' + mt.hit.map((x) => '<li><span>' + esc(x.name) + '</span><b>' + kg(x.w) + '</b></li>').join('') +
      mt.miss.map((x) => '<li class="miss"><span>' + esc(x.n) + '<small>名簿に見つかりません</small></span><b>' + kg(x.w) + '</b></li>').join('') + '</ul>';
    const foot = bad ? '<p class="ai-rec-hint err">' + esc(bad) + '。</p>'
      : aiGoBtn(i, '体重をまとめて入れる', '押すと、いつもの画面が' + mt.hit.length + '人分の体重入りで開きます。確かめてから「保存」を押してください（まだ保存していません）。' +
        (mt.miss.length ? '名簿に見つからない名前は入りません（画面で入れてください）。' : ''));
    return aiCard('体重の下書き', mdw(aiBodyDate(r)) + '・' + mt.hit.length + '人', body, foot);
  }
  function aiBodyDraft(r) {
    openBodyBulk();
    const f = $('#sheet-root form[data-form="bodybulk"]');
    if (!f) return;
    const mt = aiBodyMatch(r);
    f.date.value = aiBodyDate(r); bodyBulkFill(f);
    mt.hit.forEach((x) => { const inp = f['weight_' + x.id]; if (inp) inp.value = x.w; });
    aiDraftMark(f, '保存', mt.miss.length ? '名簿に見つからず入れていない名前：' + mt.miss.map((x) => esc(x.n) + ' ' + x.w + 'kg').join('、') : '');
  }
  // ---------- 画面の案内（2.32.0-t11）：AIが選んだ画面を開いて、その場所を光らせる。記号はサーバーの AI_PLACES と同じ ----------
  const aiSelf = () => (me() ? me().id : '');
  const aiIn = (q, up) => () => { const b = $('#app ' + q); return b ? (up && b.closest(up)) || b : null; };
  const AI_GO = {
    self: { t: '自分のページ', r: 'member', arg: aiSelf, tab: 'rec' },
    wk: { t: 'やった種目', r: 'member', arg: aiSelf, tab: 'wk', ok: () => mePlayer() },
    best: { t: '自己ベスト・称号', r: 'member', arg: aiSelf, tab: 'best' },
    maxbody: { t: 'マックス・体重', r: 'member', arg: aiSelf, tab: 'body' },
    exreq: { t: '免除', r: 'member', arg: aiSelf, tab: 'rec', ok: () => mePlayer(), sel: () => { const b = $('#app [data-act="exreq-new"]') || $('#app [data-act="exempt-new"]'); return b ? b.closest('.block') || b : null; } },
    shoot: { t: '今日の動画', r: 'home', sel: aiIn('.home-clips'), ok: () => mePlayer() },
    clips: { t: 'みんなの動画', r: 'clips' },
    today: { t: '今日のメニュー', r: 'home', sel: aiIn('.todaycard') },
    menus: { t: 'メニュー', r: 'menus', prep: () => { S.menuTab = 'upcoming'; } },
    rank: { t: 'ランキング', r: 'rank' },
    cal: { t: 'カレンダー', r: 'cal' },
    exlist: { t: '種目一覧', r: 'exlist' },
    members: { t: '部員', r: 'members' },
    push: { t: '通知の設定', r: 'settings', sel: aiIn('#push') },
    feedback: { t: '要望・不具合を送る', r: 'settings', sel: aiIn('[data-act="fb-open"]', 'li') },
    help: { t: '使い方ガイド', r: 'help' },
    menunew: { t: 'メニューを作る', r: 'menus', prep: () => { S.menuTab = 'upcoming'; }, sel: aiIn('[data-act="menu-new"]'), ok: () => can('menu') },
    exreqs: { t: '免除の申し込み', r: 'home', sel: aiIn('[data-act="exreqs-open"]'), ok: () => !!S.data.exJudge, miss: 'いま認める申し込みはありません' },
    bodybulk: { t: '体重をまとめて入れる', r: 'members', sel: aiIn('[data-act="body-bulk"]'), ok: () => can('body') },
    queue: { t: '動画の確認', r: 'clips', arg: () => 'queue', ok: () => can('anyStaff') },
    record: { t: '記録をつける', r: 'record', ok: () => can('mark') },
    logs: { t: '操作履歴', r: 'logs', ok: () => can('admin') }
  };
  /** 答えの下の「○○を開く」（その人が使えない画面なら出さない） */
  function aiGoHtml(g) {
    const p = AI_GO[g.to];
    if (!p || (p.ok && !p.ok())) return '';
    return '<div class="ai-go"><button type="button" class="btn small ai-go-b" data-act="ai-go" data-v="' + esc(g.to) + '">' + esc(p.t) + 'を開く' + icon('next') + '</button></div>';
  }
  /** 開いて、その場所を光らせる（3秒ほど）。会話は残る（上の「AI」でもどれる） */
  async function aiGo(to) {
    const p = AI_GO[to];
    if (!p || !me() || (p.ok && !p.ok())) return;
    const sc = $('#sheet-root .ai-scroll');
    AI.keepTop = sc ? sc.scrollTop : null;
    aiStreamAll(); closeSheet();
    if (p.prep) p.prep();
    if (p.tab) S.memberTab = p.tab;
    const hash = '#' + p.r + (p.arg ? '/' + p.arg() : '');
    if (location.hash !== hash && !(hash === '#home' && (location.hash === '' || location.hash === '#'))) goHash(hash); else render();
    toast('上の「AI」で、さっきの会話にもどれます');
    if (!p.sel) return;
    const wait = () => new Promise((ok) => setTimeout(ok, 100));
    for (let k = 0; k < 30; k++) {
      await wait();
      if (S.route.name !== p.r) return; // ほかの画面へ移った
      let el = p.sel();
      if (!el || !el.getClientRects().length) continue;
      // あとから読み込まれる中身（カレンダー・動画の一覧など）がそろって、場所が動かなくなるまで待つ（長くても2秒。使い方の案内と同じ）
      let last = null, still = 0;
      for (const t0 = Date.now(); Date.now() - t0 < 2000;) {
        await wait();
        if (S.route.name !== p.r) return;
        if (!el.isConnected) el = p.sel();
        if (!el) break;
        const y = el.getBoundingClientRect().top + window.scrollY;
        still = !$('#app .loading') && last !== null && Math.abs(y - last) < 1 ? still + 1 : 0; last = y;
        if (still >= 2) break;
      }
      if (el && el.isConnected) aiSpotOn(p, el);
      return;
    }
    if (p.miss) toast(p.miss);
  }
  // 光らせている所（3秒）。そのあいだに画面が描き直されても（読み込みが終わったときなど）、描き直したあとでまた光らせる（render の最後の aiSpotKeep）
  let AI_SPOT = null;
  function aiSpotOn(p, el) {
    AI_SPOT = { r: p.r, sel: p.sel, until: Date.now() + 3000 };
    el.scrollIntoView({ block: 'center', behavior: reduceMotion() ? 'auto' : 'smooth' });
    el.classList.add('ai-spot');
    setTimeout(() => { AI_SPOT = null; $$('#app .ai-spot').forEach((x) => x.classList.remove('ai-spot')); }, 3000);
  }
  function aiSpotKeep() {
    if (!AI_SPOT || Date.now() > AI_SPOT.until || S.route.name !== AI_SPOT.r) return;
    const el = AI_SPOT.sel();
    if (el) el.classList.add('ai-spot');
  }
  // ---------- グラフ（2.32.0-t10）：AIはグラフの種類だけを返し、数はアプリの記録（本人の分）から描く ----------
  const AI_CHART_TITLE = { max: 'マックスの推移', count: '週ごとの実施回数', body: '体重の推移', lift: '重さの推移', volume: '総負荷量（週ごと）' };
  const AI_LIFT = { bench: 'bp', squat: 'sq', dead: 'dl' };
  function aiChartHtml(c, i) {
    const m = me();
    if (!m) return '';
    let body = '', src = '';
    if (c.kind === 'max') {
      const key = AI_LIFT[c.ex] || (MAX_K.find((k) => c.ex && k[1].indexOf(c.ex.slice(0, 3)) === 0) || [])[0] || '', rows = maxOf(m.id);
      const ser = MAX_K.filter((k) => !key || k[0] === key).map((k) => ({ name: k[1], pts: rows.filter((x) => x[k[2]] != null).map((x) => ({ d: x[2], v: x[k[2]] })) })).filter((x) => x.pts.length);
      body = ser.length ? aiLineChart(ser, 'kg') : ''; src = 'マックス測定';
    } else if (c.kind === 'body') {
      body = aiLineChart([{ name: '体重', pts: bodyOf(m.id).map((b) => ({ d: b[2], v: b[3] })) }], 'kg'); src = '体重の記録';
    } else if (c.kind === 'count') {
      const mm = memberById(m.id), g = goal(), from = L.weekStart(S.data.range.from), ws0 = L.weekStart(S.data.today), bars = [];
      if (mm && mm.player) for (let k = 11; k >= 0; k--) { const ws = L.addDays(ws0, -7 * k); if (ws >= from) bars.push({ lab: md(ws), v: L.weekCount(S.idx, mm, ws), need: L.weekNeed(S.idx, mm, ws, g).need || 0, t: md(ws) + '〜の週' }); }
      body = bars.length ? aiBarChart(bars, '回') : ''; src = '実施記録・' + bars.length + '週分';
    } else {
      const st = mePlayer() ? S.wk[m.id] : []; // やったメニューは選手だけ
      src = 'やったメニュー';
      if (!Array.isArray(st)) {
        // 読み込んでから描く（読めなかったときは、もう読みに行かない：書き直すたびに読みに行かないように）
        if (S.wkErr[m.id]) return '<figure class="ai-chart"><figcaption>' + icon('rank') + esc(c.title || AI_CHART_TITLE[c.kind]) + '</figcaption><p class="empty small">やったメニューを読み込めませんでした。</p></figure>';
        if (st !== 'loading') loadWk(m.id).then(() => { if (AI.view === 'chat') aiRefresh(); });
        else { const wait = () => setTimeout(() => { if (S.wk[m.id] === 'loading') wait(); else if (AI.view === 'chat') aiRefresh(); }, 800); wait(); }
        return '<figure class="ai-chart"><figcaption>' + icon('rank') + esc(c.title || AI_CHART_TITLE[c.kind]) + '</figcaption><p class="empty small loading">読み込んでいます…</p></figure>';
      }
      if (c.kind === 'volume') body = st.length ? wkVolChart(st, 'week') : '';
      else {
        const k = c.ex ? wkCanon(c.ex) : '', pts = [];
        st.slice().reverse().forEach((x) => {
          const its = x.items.filter((it) => it.n && k && wkCanon(it.n) === k), ws = its.map((it) => wkN(it.w)).filter((v) => v !== null);
          if (ws.length) pts.push({ d: x.d, v: Math.max(...ws) });
        });
        body = pts.length ? aiLineChart([{ name: c.ex + '（その日のいちばん重いセット）', pts: pts }], 'kg') : '';
      }
    }
    return '<figure class="ai-chart"><figcaption>' + icon('rank') + esc(c.title || (c.kind === 'lift' && c.ex ? c.ex + 'の重さ' : AI_CHART_TITLE[c.kind])) + '</figcaption>' +
      (body || '<p class="empty small">まだグラフにできる記録がありません。</p>') + '<p class="ai-chart-n">アプリの記録（' + esc(src) + '）から描いています。</p></figure>';
  }
  /** 折れ線（3本まで）。横は日付の間隔どおり。点を押すと日付と数 */
  function aiLineChart(ser, unit) {
    const all = [].concat(...ser.map((x) => x.pts));
    if (!all.length) return '';
    const W = 320, H = 156, PL = 36, PR = 12, PT = 12, PB = 24;
    const tt = all.map((p) => L.parse(p.d).getTime()), t0 = Math.min(...tt), t1 = Math.max(...tt), vs = all.map((p) => p.v);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    const pad = (hi - lo) * 0.12 || Math.max(1, hi * 0.05);
    // 目盛りはきりのいい数（5・10・25・50…）で3〜5本
    const nice = (x) => { const e = Math.pow(10, Math.floor(Math.log10(x))), f = x / e; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e; };
    const step = nice((hi - lo + pad * 2) / 3);
    lo = Math.max(0, Math.floor((lo - pad) / step) * step); hi = Math.ceil((hi + pad) / step) * step;
    const fx = (d) => (t1 === t0 ? (PL + W - PR) / 2 : PL + (L.parse(d).getTime() - t0) / (t1 - t0) * (W - PL - PR)), fy = (v) => PT + (1 - (v - lo) / (hi - lo)) * (H - PT - PB);
    const r1 = (v) => Math.round(v * 10) / 10, grid = [];
    for (let v = lo; v <= hi + step / 2; v += step) grid.push(v);
    const last = ser.map((x) => x.name + ' ' + r1(x.pts[x.pts.length - 1].v) + unit + '（' + md(x.pts[x.pts.length - 1].d) + '）').join('、');
    return '<svg class="bchart ai-line" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc('いちばん新しい記録：' + last) + '">' +
      grid.map((v) => '<line class="gl" x1="' + PL + '" x2="' + (W - PR) + '" y1="' + fy(v).toFixed(1) + '" y2="' + fy(v).toFixed(1) + '"/><text class="ax" x="' + (PL - 4) + '" y="' + (fy(v) + 4).toFixed(1) + '" text-anchor="end">' + r1(v) + '</text>').join('') +
      ser.map((x, si) => (x.pts.length > 1 ? '<polyline class="s' + si + '" points="' + x.pts.map((p) => fx(p.d).toFixed(1) + ',' + fy(p.v).toFixed(1)).join(' ') + '"/>' : '') +
        x.pts.map((p) => '<circle class="s' + si + '" cx="' + fx(p.d).toFixed(1) + '" cy="' + fy(p.v).toFixed(1) + '" r="3.2"><title>' + esc(x.name) + ' ' + md(p.d) + ' ' + r1(p.v) + unit + '</title></circle>').join('')).join('') +
      '<text x="' + PL + '" y="' + (H - 6) + '">' + md(all.reduce((a, p) => (p.d < a ? p.d : a), all[0].d)) + '</text>' +
      '<text x="' + (W - PR) + '" y="' + (H - 6) + '" text-anchor="end">' + md(all.reduce((a, p) => (p.d > a ? p.d : a), all[0].d)) + '</text></svg>' +
      (ser.length > 1 ? '<p class="ai-legend">' + ser.map((x, si) => '<span class="s' + si + '"><i></i>' + esc(x.name) + '</span>').join('') + '</p>' : '') +
      '<p class="ai-last">いちばん新しい記録：' + esc(last) + '</p>';
  }
  /** 棒（週ごとの実施回数など）。need があれば目標の印 */
  function aiBarChart(bars, unit) {
    const W = 320, H = 150, P = 8, PT = 16, PB = 22, bw = (W - P * 2) / bars.length, barW = Math.min(bw * 0.62, 22);
    const max = Math.max(1, ...bars.map((b) => Math.max(b.v, b.need || 0))), fy = (v) => PT + (1 - v / max) * (H - PT - PB), step = Math.ceil(bars.length / 6);
    const x = (k) => P + bw * k + bw / 2;
    return '<svg class="bchart ai-bars" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(bars.map((b) => b.t + ' ' + b.v + unit).join('、')) + '">' +
      bars.map((b, k) => '<rect class="' + (b.need && b.v >= b.need ? 'hit' : '') + '" x="' + (x(k) - barW / 2).toFixed(1) + '" y="' + fy(b.v).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + (H - PB - fy(b.v)).toFixed(1) + '" rx="2"><title>' + esc(b.t) + ' ' + b.v + unit + (b.need ? '（目標' + b.need + unit + '）' : '') + '</title></rect>' +
        (b.need ? '<line class="need" x1="' + (x(k) - bw / 2 + 1).toFixed(1) + '" x2="' + (x(k) + bw / 2 - 1).toFixed(1) + '" y1="' + fy(b.need).toFixed(1) + '" y2="' + fy(b.need).toFixed(1) + '"/>' : '') +
        (b.v ? '<text class="v" x="' + x(k).toFixed(1) + '" y="' + (fy(b.v) - 3).toFixed(1) + '" text-anchor="middle">' + b.v + '</text>' : '') +
        ((bars.length - 1 - k) % step === 0 ? '<text x="' + x(k).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(b.lab) + '</text>' : '')).join('') + '</svg>' +
      (bars.some((b) => b.need) ? '<p class="ai-legend"><span class="hit"><i></i>目標に届いた週</span><span class="need"><i></i>その週の目標</span></p>' : '');
  }
  /**
   * 下の入力欄（会話を書きかえても、これは作り直さない：入れかけの文・付けたファイル・キーボードを残すため）。
   * 2.32.0-t9：1つの枠の中に、付けたファイル・文・道具の行（＋ファイル・熟考・話して入力・送る）
   */
  function aiCompose() {
    return '<form data-form="ai" class="ai-compose" novalidate>' +
      '<button type="button" class="ai-down" data-act="ai-down" aria-label="いちばん下へ" hidden>' + icon('down') + '</button>' +
      '<p class="ai-chip" hidden><span>' + icon('book') + '<b></b>の説明つき</span><button type="button" data-act="ai-unref" aria-label="種目の説明を外す">×</button></p>' +
      '<div class="ai-box"><ul class="ai-atts" aria-label="付けたファイル" hidden></ul><p class="ai-att-note" hidden></p>' +
      '<textarea name="q" rows="1" maxlength="500" placeholder="' + esc(aiPlaceholder()) + '" aria-label="AIへの質問">' + esc(AI.draft) + '</textarea>' +
      '<div class="ai-tools">' +
      '<button type="button" class="ai-tb ai-add" data-act="ai-add" aria-label="ファイルを付ける（写真・動画・音声・PDF・テキスト）" hidden>' + icon('plus') + '</button>' +
      '<input type="file" class="ai-file" multiple accept="' + AI_ACCEPT + '" tabindex="-1" aria-hidden="true" hidden>' +
      '<button type="button" class="ai-think" data-act="ai-think" aria-pressed="false" title="深く考えて答えます（時間がかかります）">' + icon('bulb') + '<span>熟考</span></button>' +
      '<span class="ai-sp"></span>' +
      (AI_SR ? '<button type="button" class="ai-tb ai-mic" data-act="ai-mic" aria-label="話して入力" aria-pressed="false">' + icon('mic') + '</button>' : '') +
      '<button class="ai-send" type="submit" aria-label="送る" disabled>' + icon('send') + '</button></div></div>' +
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
    // 待っている間は「■ 止める」（2.32.0-t8。サーバーは止まらないので、できた答えは「履歴」に入る）。文字が流れている間は「■ 最後まで出す」（2.32.0-t9）
    const wait = AI.sending && AI.items.some((x) => x.wait), flowing = !wait && AI.items.some((x) => x.shown != null), stop = wait || flowing;
    const busy = AI.att.some((a) => a.st !== 'ok'), has = !!ta.value.trim() || AI.att.some((a) => a.st === 'ok'); // 付けたファイルを送り終わるまでは送れない
    b.type = stop ? 'button' : 'submit';
    if (stop) b.dataset.act = 'ai-stopwait'; else delete b.dataset.act;
    b.disabled = stop ? false : AI.sending || busy || !has;
    b.classList.toggle('stop', stop);
    b.innerHTML = icon(stop ? 'stop' : 'send');
    b.setAttribute('aria-label', wait ? '止める' : flowing ? '最後まですぐ出す' : '送る');
    const th = $('.ai-think', f), add = $('.ai-add', f);
    th.setAttribute('aria-pressed', String(AI.deep)); th.classList.toggle('on', AI.deep);
    add.hidden = !aiFilesOk(); add.disabled = AI.att.length >= AI_ATT_MAX;
    aiMicSync();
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
    // 質問を直している途中に書き直すとき（グラフの読み込みが終わったなど）：書きかけの文とカーソルを残す（2.32.0-t17）
    const ed = $('.ai-edit textarea', w), cur = ed && document.activeElement === ed && AI.edit >= 0 ? [ed.selectionStart, ed.selectionEnd] : null;
    const top = $('.ai-top', w);
    if (top) top.outerHTML = aiTop();
    const sc = $('.ai-scroll', w);
    if (sc) sc.innerHTML = aiMain();
    if (cur) { const t = $('.ai-edit textarea', w); if (t) { t.focus({ preventScroll: true }); try { t.setSelectionRange(cur[0], cur[1]); } catch (e) { /* noop */ } } }
    aiCompSync();
    aiDownSync();
    naviWatch(); // 「これまでの会話」と会話は「戻る」で行き来できる（45-back.js）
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
  /**
   * redo：{ from（この行から先を置きかえる）, style（答え方）, undo（はずしたやりとり。うまくいかなければもどす） }（質問を直す・作り直す：2.32.0-t8）
   * opt：{ fx（付けたファイルの印。送り直し）, show（質問に出すファイル） }（2.32.0-t9）。入力欄から送るときは、入力欄に付けたファイルも一緒に
   */
  async function aiSend(f, text, redo, opt) {
    if (AI.sending || AI.view !== 'chat') return;
    aiStreamAll(); // 流れている答えは、先に最後まで出す
    if (aiRec) { try { aiRec.abort(); } catch (e) { /* noop */ } }
    const ta = $('#sheet-root .ai-compose textarea'), fromBox = text == null && !opt;
    if (fromBox && AI.att.some((a) => a.st !== 'ok')) { toast(AI.att.some((a) => a.st === 'err') ? '送れなかったファイルを外すか、もう一度送ってください' : 'ファイルを送り終わるまで、少し待ってください'); return; }
    const q = String(text != null ? text : ta ? ta.value : '').trim(), att = fromBox ? AI.att.slice() : [];
    opt = opt || {};
    const fx = opt.fx || att.map((a) => a.meta), show = opt.show || att.map((a) => ({ k: a.kind, n: a.name, s: a.size, url: a.url, thumb: a.thumb, dur: a.dur }));
    if (!q && !fx.length && !(redo && show.length)) { if (ta) ta.focus(); return; }
    redo = redo || null;
    const item = { q: q, a: '', err: '', wait: true, wid: newRid(), rid: newRid(), steps: [], t0: Date.now(), ev: [{ t: 0, s: 'ok', text: redo ? (redo.style || redo.same ? '作り直しを頼んだ' : '直した質問を送った') : '質問を送った' }],
      undo: redo ? redo.undo : null, files: show, fx: fx, deep: AI.deep };
    if (!AI.th) AI.th = 't' + newRid().slice(0, 10); // 会話IDは画面で決める（2.32.0-t17：最初の質問を止めて次を聞いても、同じ会話になるように）
    AI.items.push(item); AI.sending = true; AI.edit = -1; AI.editText = null; AI.redoOpen = false; AI.recAsk = -1;
    if (fromBox) { AI.att = []; aiAttPaint(); } // 付けたファイルは質問に移る（絵は質問の吹き出しで使うので、まだ捨てない）
    if (text == null) { AI.draft = ''; if (ta) { ta.value = ''; aiGrow(ta); } }
    aiRefresh(); aiScroll('end');
    aiWaitFor(item, Object.assign({ q: q, thread: AI.th, ref: AI.ref, ctx: AI.ref ? AI.ctx : '', exs: aiExMentioned(q), guide: aiGuideText(), deep: AI.deep ? 1 : 0 },
      fx.length && !redo ? { files: fx } : {}, redo ? { from: redo.from, style: redo.style || '' } : {}));
  }
  /** i 番目のやりとりから先を置きかえて聞き直す（質問を直す・作り直す）。サーバーは答えができてから前の分を消す（付けたファイルはサーバーがそのまま使う） */
  function aiRedo(i, q, style, same) {
    const old = AI.items[i];
    if (!old || !old.id || AI.sending) return;
    const kept = AI.items.splice(i);
    aiSend(null, q, { from: old.id, style: style, undo: kept, same: same }, { fx: [], show: old.files || [] });
  }
  /**
   * 答えを待つ（2.32.0-t5）。aiAsk の返事か、aiProgress の「できた」の早いほうで受け取る。
   * aiAsk が時間切れ・通信が止まった・アプリが裏に回った（network）ときも、サーバーは続けているので、様子を見て待ち続ける。
   * サーバーに着いた様子がない（段階が出ない）まま40秒（aiAsk が先に切れたときは15秒）たったら、届かなかったとみなして1回だけ送り直す。
   * 2.32.0-t17：それでも届かなければ、そこで「届きませんでした」と出す（前は最長7分「送っています」のまま）。同時に10人をこえているとき（ai_wait）は、空くまで待って送り直す。
   * サーバーは5分半ほどで必ず答えかエラーを返す。7分たっても何も来なければ、やめる
   */
  const AI_GIVEUP_MS = 7 * 60000, AI_QUEUE_MS = 5 * 60000;
  function aiWaitFor(item, payload) {
    const first = Date.now();
    let at = first, fin = false, seen = false, polls = 0, dead = false, resent = false, inq = false, timer = 0; // at：いまの回を送った時刻・dead：その回の通信が切れた・inq：順番待ちで、まだ送り直していない
    const tick = setInterval(() => { if (!fin) aiPaintWait(item, true); }, 1000);
    const note = (text) => { item.ev.push({ t: Date.now() - item.t0, s: 'note', text: text }); };
    // サーバーの時刻を画面の時計に合わせる：受け取った時刻 −（サーバーで経った時間 now − at）＝ サーバーが始めた時刻。
    // 通信にかかった分だけ遅めに出るので、いちばん早い（小さい）値を使う。端末とサーバーの時計のずれには左右されない
    const align = (sAt, now, got) => {
      if (!sAt || !now) return;
      if (item.offAt !== sAt) { item.offAt = sAt; item.off = null; } // サーバーの別の回（送り直しなど）なら、合わせ直す
      const o = got - (now - sAt) - item.t0;
      item.off = Math.max(0, item.off == null ? o : Math.min(item.off, o));
    };
    const end = (fn) => {
      if (fin) return;
      fin = true; clearInterval(tick); clearTimeout(timer);
      item.wait = false; item.stop = null; item.quit = null; AI.sending = false; item.took = Date.now() - item.t0;
      fn();
      // 質問を直す・作り直すがうまくいかなかった（止めた）：前のやりとりにもどす（サーバーでも前のまま）
      let back = false;
      if (item.undo && !item.a) {
        const k = AI.items.indexOf(item);
        if (k >= 0) { AI.items.splice.apply(AI.items, [k, 1].concat(item.undo)); back = true; }
        if (item.err) toast(item.err); else if (item.parked) toast('止めました。前の答えのままです');
      }
      item.undo = null;
      aiRefresh(); aiScroll(item.a ? 'answer' : back ? 'none' : 'end');
      if (item.shown === 0) { if (AI.items.indexOf(item) >= 0 && AI.view === 'chat') aiStream(item); else item.shown = null; }
    };
    const ok = (r) => end(() => {
      if (AI.items.indexOf(item) >= 0) { // 待っている間に「新しい会話」にしたときは、前の会話に入れない
        const keep = item.files; // 付けたファイルは、この画面の絵があるほうを出す
        Object.assign(item, r.item);
        if (keep && keep.length) item.files = keep;
        if (r.item.th) AI.th = r.item.th;
      }
      AI.used = r.used; AI.lim = r.lim;
      item.ev.push({ t: item.took, s: 'ok', text: '答えが届いた' });
      item.open = false; // 答えが出たら流れはたたむ（答えを読めるように。押せばまた開く）
      item.shown = reduceMotion() || !item.a ? null : 0; // 少しずつ表示（2.32.0-t9：文字が流れて出る。届いたときの1回だけ）
    });
    const bad = (e) => {
      const redo = !!item.undo, th = AI.th;
      end(() => {
        item.code = (e && e.code) || '';
        item.err = (e && e.message) || 'うまくいきませんでした。少し待ってもう一度試してください。';
        item.retry = !(e && /^(ai_limit|ai_off|ai_key|forbidden|not_player)$/.test(e.code || ''));
        if (e && e.code === 'ai_limit' && aiLim()) AI.used = aiLim(); // 下の回数も「今日 5/5回」に
      });
      if (redo && e && e.code === 'not_found') aiReload(th); // 作り直す相手が、もう置きかわっていた：会話を読み直す
    };
    /** ログアウトなど：何も出さずに待つのをやめる */
    item.quit = () => { fin = true; clearInterval(tick); clearTimeout(timer); abortReq(item.rid); };
    /** ■：つかんでいた通信をはなす（サーバーは続けている）。作り直し・質問の直しは、できても置きかえないように伝える（2.32.0-t17）。
     *  もう新しい答えを書いたあとだったとき（late）は、会話を読み直して、本当の中身を出す（2.32.0-t20：精査 12/22 の3番） */
    item.stop = () => {
      const rid = item.rid, th = AI.th, redo = !!item.undo && !inq;
      abortReq(rid);
      end(() => { item.parked = inq ? 'queue' : true; });
      if (redo) api('aiStop', { rid: rid }).then((r) => { if (r && r.late) aiReload(th, '止めるのが間に合わず、新しい答えに置きかわりました'); },
        () => toast('「止める」がサーバーに届きませんでした。新しい答えに置きかわることがあります', 'err'));
    };
    const send = () => {
      const rid = item.rid;
      at = Date.now(); seen = false; polls = 0; dead = false; inq = false;
      api('aiAsk', Object.assign({}, payload, { rid: rid })).then((r) => {
        if (item.rid !== rid) return;
        if (!fin && r && r.prog) { item.steps = r.prog.steps || item.steps; align(r.prog.at, r.prog.now, Date.now()); }
        ok(r);
      }, (e) => {
        if (fin || item.rid !== rid) return;
        const code = (e && e.code) || '';
        if (code === 'ai_wait') { // いま聞いている人が多い：空くまで待って送り直す
          if (Date.now() - first > AI_QUEUE_MS) { bad({ code: code, message: 'いま聞いている人が多く、順番が来ませんでした。少ししてから、もう一度送ってください。' }); return; }
          inq = true;
          if (!item.queued) { item.queued = true; note('いま聞いている人が多いので、順番を待っている（空いたら自動で始まる）'); }
          aiPaintWait(item);
          timer = setTimeout(() => { if (!fin) send(); }, 4000 + Math.random() * 2000); // みんなが同じ時刻に送らないよう、少しずらす
          return;
        }
        if (code === 'timeout' || code === 'network' || code === 'hidden') {
          if (!dead) { note('通信が切れた（アプリが裏に回ったなど）。サーバーは続けているので、できるのを待つ'); dead = true; item.lost = true; aiPaintWait(item); }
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
      const rid = item.rid;
      try { const r = await api('aiProgress', { rid: rid }); p = r ? r.p : null; now = (r && r.now) || 0; got = true; } catch (e) { /* 読めないときは次にまた見る */ }
      if (fin) return;
      const age = Date.now() - at;
      if (got && item.rid === rid) {
        polls++;
        if (p) {
          seen = true; item.lost = false; item.queued = false; item.steps = p.steps || []; align(p.at, now, Date.now());
          if (p.done) { ok(p.done); return; }
          if (p.err) { bad({ code: p.err.code, message: p.err.message }); return; }
        } else if (!seen && !inq && polls >= 3 && age > (dead ? 15000 : 40000)) { // 届かなかった（Google 側で止まった・電波が切れた）
          // 送った分が、あとから届いて動き出しても、Google に聞かずに終わるように止める（同じ質問に2回答えない・Helium の1日20回をむだに使わない。2.32.0-t20：精査 12/22 の16番）
          api('aiStop', { rid: rid }).catch(() => {});
          if (resent) { bad({ code: 'not_sent', message: 'サーバーに届きませんでした。電波のよい所で、もう一度送ってください。' }); return; }
          resent = true; item.rid = newRid(); item.lost = false; item.steps = []; item.off = null; // 1回だけ送り直す
          note('サーバーに届いていなかったので、送り直した'); send();
        }
        aiPaintWait(item);
      }
      if (!inq && age > AI_GIVEUP_MS) {
        bad(got ? { code: 'server_timeout', message: '時間がたっても答えができませんでした。質問を短くするか、少し待ってからもう一度送ってください。' }
          : { code: 'not_sent', message: 'つながらないまま時間がたちました。電波のよい所で「履歴」を見てください（答えができていれば入っています）。' });
        return;
      }
      setTimeout(poll, polls < 12 ? 2500 : 4000);
    };
    send();
    setTimeout(poll, 1500);
  }
  /** 会話を読み直す（作り直す・質問を直す相手が「見つからない」とき：ほかの画面で変えた。止めるのが間に合わなかったとき。2.32.0-t17）。msg：出す知らせ */
  async function aiReload(th, msg) {
    try { const r = await api('aiChats', {}); S.aiChats = r.items || []; AI.used = r.used; AI.lim = r.lim; } catch (e) { return; }
    if (!th || AI.th !== th || AI.sending) return;
    AI.items = aiThItems(th).map((x) => Object.assign({}, x));
    AI.edit = -1; AI.editText = null; AI.redoOpen = false; AI.recAsk = -1;
    aiRefresh(); aiScroll('end');
    toast(!AI.items.length ? 'この会話は、ほかの画面で消されていました' : msg || '会話を最新にしました。もう一度押してください');
  }
  /** 送り直す（付けたファイルも一緒に）。light：熟考をオフにして（2.32.0-t9：熟考のモデルが使えなかったとき） */
  function aiRetry(i, light) {
    const it = AI.items[i];
    if (!it || AI.sending) return;
    if (light) AI.deep = false;
    AI.items.splice(i, 1);
    aiSend(null, it.q, null, { fx: it.fx || [], show: it.files || [] });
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
  // ---------- ファイルを付ける（2.32.0-t9：ユーザーの希望 12/21「文字・画像・動画・音声・PDFすべてに対応したい」） ----------
  // ＋で選ぶ（スマホではカメラ・写真・ファイルから）。選んだらすぐ、1つずつサーバーへ送る（サーバーが Google の Files API に置く）。
  // 写真は長い辺1600pxの JPEG にしてから送る。4MBより大きいもの（動画など）は4MBくらいずつ分けて送る（途中で切れたら、その分から送り直す）。
  // 送り終わるまでは「送る」を押せない。送った印（署名つき）は質問と一緒に送り、サーバーが確かめる
  /** ファイルの種類（形式か拡張子で決める。付けられないものは ''） */
  function aiKindOf(f) {
    const t = String(f.type || '').toLowerCase(), ext = ((/\.([a-z0-9]{1,5})$/i.exec(f.name || '') || [])[1] || '').toLowerCase();
    if (/^image\//.test(t) || /^(jpe?g|png|webp|heic|heif|gif|bmp)$/.test(ext)) return 'image';
    if (/^video\//.test(t) || /^(mp4|m4v|mov|webm|3gp|mpe?g|avi|wmv)$/.test(ext)) return 'video';
    if (/^audio\//.test(t) || /^(wav|mp3|aiff?|aac|ogg|oga|opus|flac|m4a|weba)$/.test(ext)) return 'audio';
    if (t === 'application/pdf' || ext === 'pdf') return 'pdf';
    if (/^text\//.test(t) || t === 'application/json' || /^(txt|md|csv|tsv|json)$/.test(ext)) return 'text';
    return '';
  }
  async function aiAddFiles(list) {
    for (const f of Array.from(list || [])) {
      if (AI.att.length >= AI_ATT_MAX) { toast('ファイルは1回に' + AI_ATT_MAX + 'つまでです'); break; }
      const kind = aiKindOf(f);
      if (!kind) { toast('「' + (f.name || 'ファイル') + '」は付けられません（写真・動画・音声・PDF・テキストだけ）'); continue; }
      const a = { lid: newRid(), kind: kind, name: String(f.name || AI_KIND[kind]).slice(0, 80), size: f.size, mime: f.type || '', src: f, st: 'prep', pct: 0 };
      if (kind === 'image') { try { a.url = URL.createObjectURL(f); } catch (e) { /* 絵なしで出す */ } }
      AI.att.push(a); aiAttPaint();
      try { await aiPrep(a); a.st = 'wait'; } catch (e) { a.st = 'err'; a.fatal = true; a.err = (e && e.message) || '読み込めませんでした'; }
      if (a.gone) continue;
      aiAttPaint(); aiUpNext();
    }
  }
  /** 送る前の準備：写真は小さく・動画と音声は長さ（と動画の最初の絵）を見る・大きさの上限 */
  async function aiPrep(a) {
    const f = a.src, mb = AI_KIND_MB[a.kind];
    a.blob = (a.kind === 'image' && await aiShrink(f).catch(() => null)) || f;
    if (a.kind === 'video' || a.kind === 'audio') {
      const md = await aiMediaInfo(f, a.kind === 'video');
      if (md.dur) a.dur = md.dur;
      if (md.thumb) a.thumb = md.thumb;
      const lim = a.kind === 'video' ? AI_VIDEO_SEC : AI_AUDIO_SEC;
      if (a.dur > lim + 1) throw { message: AI_KIND[a.kind] + 'は' + lim / 60 + '分までです（これは' + aiClock(a.dur * 1000) + '）。短く切ってから付けてください' };
    }
    a.size = a.blob.size;
    if (!a.size) throw { message: '空のファイルです' };
    if (a.size > mb * 1048576) throw { message: AI_KIND[a.kind] + 'は' + mb + 'MBまでです（これは' + aiSize(a.size) + '）' + (a.kind === 'video' ? '。短く切るか、画質を下げて撮ってください' : '') };
    a.mime = a.blob.type || a.mime;
  }
  /** 写真を長い辺1600pxの JPEG に（小さい JPEG・PNG・WebP はそのまま。読めない形式は null：そのまま送る） */
  async function aiShrink(f) {
    if (typeof createImageBitmap !== 'function') return null;
    let bmp = null;
    try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch (e) { try { bmp = await createImageBitmap(f); } catch (e2) { return null; } }
    const w = bmp.width, h = bmp.height, k = Math.min(1, AI_IMG_PX / Math.max(w, h, 1));
    if (k === 1 && f.size <= 1.5 * 1048576 && /^image\/(jpeg|png|webp)$/.test(f.type)) { if (bmp.close) bmp.close(); return null; }
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    if (bmp.close) bmp.close();
    return new Promise((ok) => c.toBlob((b) => ok(b && b.size ? b : null), 'image/jpeg', 0.86));
  }
  /** 動画・音声の長さ（秒）と、動画の最初のほうの絵（小さい JPEG。真っ黒なら使わない）。読めなければ {} */
  function aiMediaInfo(f, video) {
    return new Promise((ok) => {
      let url = '', done = false;
      try { url = URL.createObjectURL(f); } catch (e) { ok({}); return; }
      const el = document.createElement(video ? 'video' : 'audio');
      const fin = (o) => {
        if (done) return;
        done = true; clearTimeout(tm);
        try { el.removeAttribute('src'); el.load(); } catch (e) { /* noop */ }
        URL.revokeObjectURL(url); ok(o || {});
      };
      const dur = () => (isFinite(el.duration) && el.duration > 0 ? el.duration : 0);
      const tm = setTimeout(() => fin({ dur: dur() }), 6000);
      el.preload = 'metadata'; el.muted = true; el.playsInline = true;
      el.onerror = () => fin({});
      el.onloadedmetadata = () => {
        if (!video || !el.videoWidth) { fin({ dur: dur() }); return; }
        el.onseeked = () => {
          let thumb = '';
          try {
            const k = Math.min(1, 240 / Math.max(el.videoWidth, el.videoHeight)), c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(el.videoWidth * k)); c.height = Math.max(1, Math.round(el.videoHeight * k));
            const g = c.getContext('2d');
            g.drawImage(el, 0, 0, c.width, c.height);
            const px = g.getImageData(0, 0, c.width, c.height).data;
            let sum = 0;
            for (let j = 0; j < px.length; j += 4 * 97) sum += px[j] + px[j + 1] + px[j + 2];
            if (sum > 0) thumb = c.toDataURL('image/jpeg', 0.7);
          } catch (e) { thumb = ''; }
          fin({ dur: dur(), thumb: thumb });
        };
        try { el.currentTime = Math.min(0.5, dur() / 2); } catch (e) { fin({ dur: dur() }); }
      };
      el.src = url;
    });
  }
  /** Blob → base64（「data:…;base64,」のあと） */
  function aiB64(blob) {
    return new Promise((ok, ng) => {
      const r = new FileReader();
      r.onload = () => { const t = String(r.result || ''); ok(t.slice(t.indexOf(',') + 1)); };
      r.onerror = () => ng({ message: 'ファイルを読めませんでした' });
      r.readAsDataURL(blob);
    });
  }
  /** 待っているファイルを1つずつ送る */
  async function aiUpNext() {
    if (AI.att.some((a) => a.st === 'up')) return;
    const a = AI.att.find((x) => x.st === 'wait');
    if (!a) { aiCompSync(); return; }
    a.st = 'up'; a.pct = 0; aiAttPaint();
    try {
      a.meta = await aiUpload(a);
      a.st = 'ok'; a.pct = 100; a.src = null; a.blob = null;
    } catch (e) {
      if (a.gone) return;
      a.st = 'err'; a.err = (e && e.message) || '送れませんでした';
      a.fatal = !!(e && /^(ai_file|ai_file_big|ai_file_many|ai_files_off|ai_off|ai_key)$/.test(e.code || '')); // 送り直してもだめなもの
    }
    if (!a.gone) aiAttPaint();
    aiUpNext();
  }
  async function aiUpload(a) {
    const blob = a.blob, size = blob.size, base = { kind: a.kind, mime: a.mime, name: a.name, size: size };
    if (size <= AI_ONE_SHOT) { // 小さいものは1回で
      const data = await aiB64(blob);
      if (a.gone) throw { gone: 1 };
      return (await aiFileApi('aiFileStart', Object.assign({ data: data }, base))).file;
    }
    const s = await aiFileApi('aiFileStart', base);
    let off = 0;
    for (;;) {
      if (a.gone) throw { gone: 1 };
      const data = await aiB64(blob.slice(off, Math.min(size, off + s.chunk)));
      const r = await aiFileApi('aiFileChunk', { up: s.up, off: off, data: data });
      if (r.file) return r.file;
      off = r.off; a.pct = Math.min(99, Math.round(off / size * 100)); aiAttPaint();
    }
  }
  /** 送る（つながらない・時間切れ・混雑は、少し待って2回まで送り直す。同じ分を送り直しても、サーバーが二重にしない） */
  async function aiFileApi(op, payload) {
    for (let k = 0; ; k++) {
      try { return await api(op, payload); } catch (e) {
        if (!(e && (e.busy || /^(network|timeout|busy|ai_file_busy)$/.test(e.code || ''))) || k >= 2) throw e;
        await new Promise((ok) => setTimeout(ok, k ? 5000 : 1500));
      }
    }
  }
  /** 入力欄の上の、付けたファイル（絵か種類・名前・大きさか送っている様子・×） */
  function aiAttHtml(a) {
    const run = a.st === 'up' || a.st === 'wait' || a.st === 'prep';
    const ic = a.kind === 'image' && a.url ? '<img src="' + esc(a.url) + '" alt="">' : a.thumb ? '<img src="' + esc(a.thumb) + '" alt=""><span class="ai-play">' + icon('play') + '</span>' : icon(AI_KIND_ICON[a.kind]);
    const sub = a.st === 'err' ? a.err : a.st === 'prep' ? '準備しています…' : a.st === 'wait' ? '待っています…' : a.st === 'up' ? '送っています…' + (a.pct ? a.pct + '%' : '')
      : AI_KIND[a.kind] + (a.dur ? '・' + aiClock(a.dur * 1000) : '') + '・' + aiSize(a.size);
    return '<li class="ai-att" data-st="' + a.st + '"><span class="ai-att-ic" aria-hidden="true">' + ic + (run ? '<span class="spin"></span>' : '') + '</span>' +
      '<span class="ai-att-t"><b>' + esc(a.name) + '</b><small' + (a.st === 'err' ? ' role="alert"' : '') + '>' + esc(sub) + '</small></span>' +
      (a.st === 'err' && !a.fatal ? '<button type="button" class="ai-att-re" data-act="ai-att-re" data-v="' + a.lid + '">もう一度</button>' : '') +
      '<button type="button" class="ai-att-x" data-act="ai-att-x" data-v="' + a.lid + '" aria-label="' + esc(a.name) + 'を外す">' + icon('x') + '</button>' +
      (a.st === 'up' ? '<i class="ai-att-bar" style="--p:' + (a.pct || 0) + '%"></i>' : '') + '</li>';
  }
  function aiAttPaint() {
    const f = $('#sheet-root .ai-compose');
    if (!f) return;
    const ul = $('.ai-atts', f), note = $('.ai-att-note', f), media = AI.att.some((a) => a.kind === 'image' || a.kind === 'video' || a.kind === 'audio');
    ul.hidden = !AI.att.length;
    ul.innerHTML = AI.att.map(aiAttHtml).join('');
    note.hidden = !media;
    note.textContent = media ? '写真・動画・音声の顔・声・名前は「部員A」にかえられません。入っていないか確かめてから送ってください。' : '';
    aiCompSync();
  }
  function aiAttRemove(lid) {
    const i = AI.att.findIndex((a) => a.lid === lid);
    if (i < 0) return;
    const a = AI.att.splice(i, 1)[0];
    a.gone = true;
    if (a.url) { try { URL.revokeObjectURL(a.url); } catch (e) { /* noop */ } }
    aiAttPaint(); aiUpNext();
    const b = $('#sheet-root .ai-add');
    if (b && !b.hidden) b.focus();
  }
  function aiAttRetry(lid) {
    const a = AI.att.find((x) => x.lid === lid);
    if (!a || a.st !== 'err' || a.fatal) return;
    a.st = 'wait'; a.err = '';
    aiAttPaint(); aiUpNext();
  }
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (!t || !t.matches || !t.matches('#sheet-root .ai-file')) return;
    const fl = Array.from(t.files || []);
    t.value = ''; // 同じファイルをもう一度選べるように
    if (fl.length) aiAddFiles(fl);
  });
  // パソコン：写真などを入力欄に貼り付けても付けられる
  document.addEventListener('paste', (ev) => {
    const t = ev.target;
    if (!t || !t.matches || !t.matches('#sheet-root .ai-compose textarea') || !aiFilesOk() || !ev.clipboardData) return;
    const fl = Array.from(ev.clipboardData.files || []);
    if (!fl.length) return;
    ev.preventDefault();
    aiAddFiles(fl);
  });
  // ---------- 熟考・話して入力（2.32.0-t9） ----------
  function aiThink() {
    AI.deep = !AI.deep;
    aiCompSync();
    toast(AI.deep ? '熟考：深く考えて答えます（時間がかかります。Flash-Lite は使いません）' : '熟考をオフにしました');
  }
  let aiRec = null;
  const AI_MIC_ERR = { 'not-allowed': 'マイクが使えません。ブラウザの設定でマイクを許可してください', 'service-not-allowed': 'この端末では話して入力が使えません',
    'no-speech': '声が聞こえませんでした。もう一度押して話してください', network: '話して入力には通信が必要です', 'audio-capture': 'マイクが見つかりません' };
  function aiMicSync() {
    const b = $('#sheet-root .ai-mic');
    if (!b) return;
    b.setAttribute('aria-pressed', String(!!aiRec)); b.classList.toggle('on', !!aiRec);
    b.setAttribute('aria-label', aiRec ? '話して入力を止める' : '話して入力');
  }
  /** 押すと聞き始め、もう一度押すか、話し終わると止まる。聞いた言葉は入力欄の後ろに足す（送る前に直せる） */
  function aiMic() {
    if (aiRec) { try { aiRec.stop(); } catch (e) { /* noop */ } return; }
    const ta = $('#sheet-root .ai-compose textarea');
    if (!AI_SR || !ta) return;
    const base = ta.value, rec = new AI_SR();
    rec.lang = 'ja-JP'; rec.interimResults = true; rec.continuous = false;
    let fin = '';
    rec.onresult = (ev) => {
      let mid = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) fin += r[0].transcript; else mid += r[0].transcript; }
      ta.value = (base + fin + mid).slice(0, 500); AI.draft = ta.value; aiGrow(ta); aiCompSync();
    };
    rec.onerror = (ev) => { const m = AI_MIC_ERR[ev && ev.error]; if (m) toast(m); };
    rec.onend = () => { if (aiRec === rec) aiRec = null; aiMicSync(); };
    try { rec.start(); aiRec = rec; } catch (e) { aiRec = null; toast('話して入力を始められませんでした'); }
    aiMicSync();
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
    } catch (e) { if (e && e.code === 'relogin') return; AI.histErr = (e && e.message) || '読み込めませんでした。'; AI.threads = []; }
    if (AI.view === 'hist') { aiRefresh(); const sc = $('#sheet-root .ai-scroll'); if (sc) sc.scrollTop = 0; }
  }
  function aiThreadsBuild() {
    const by = {};
    (S.aiChats || []).forEach((x) => { by[x.th] = 1; });
    AI.threads = Object.keys(by).map((k) => aiThItems(k)).sort((a, b) => { const x = a[a.length - 1].at, y = b[b.length - 1].at; return x < y ? 1 : x > y ? -1 : 0; });
  }
  /** 会話1つ分のやりとり（古い順）。サーバーは新しい順に返すので、逆にしてから並べる（同じ秒に入ったものが入れかわらないように：2.32.0-t17） */
  function aiThItems(th) { return (S.aiChats || []).filter((x) => x.th === th).reverse().sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)); }
  function aiHistHtml() {
    if (AI.threads === null) return '<p class="ai-loading"><span class="spin"></span>読み込み中…</p>';
    if (AI.histErr) return '<p class="empty small" role="alert">' + esc(AI.histErr) + '</p>';
    if (!AI.threads.length) return '<div class="ai-none"><span class="ai-mark" aria-hidden="true">' + icon('clock') + '</span><p>まだ会話はありません。</p></div>';
    return '<div class="ai-hist"><label class="ai-hs">' + icon('search') +
      '<input type="search" name="aihq" value="' + esc(AI.hq) + '" placeholder="会話をさがす" aria-label="会話をさがす" enterkeyhint="search" autocomplete="off"></label>' +
      '<div class="ai-hlist">' + aiHistList() + '</div>' +
      '<p class="ai-fine">アプリで見られるのは自分だけです（管理者の画面に出るのは回数だけ）。ただ、部のスプレッドシートを開ける人は記録を見られます。会話を消すと、その記録からも質問と答えが消えます（今日の回数には入ったままです）。</p></div>';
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
    const del = AI.thDel === th ? '<div class="ai-th-del" role="alert"><p>「' + esc(title) + '」を消しますか？ 質問も答えも消えて、元にもどせません（今日の回数はそのままです）。</p>' +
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
    const rows = aiThItems(th);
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
    const items = aiThItems(th);
    if (!items.length) return;
    const last = items[items.length - 1];
    AI.items = items.map((x) => Object.assign({}, x)); AI.th = th; AI.edit = -1; AI.editText = null; AI.redoOpen = false; AI.recAsk = -1;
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
    // 前の質問の答えを待っている間は、その会話を出す（2.32.0-t17：前は、送るボタンも「たとえば」も効かない画面が開いていた）
    if (AI.sending) { openAi(); toast('前の質問に答えているところです。終わってから、もう一度種目の画面で「この種目をAIに聞く」を押してください'); return; }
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
   * 使い方ガイドの要点（AIに送る文）：使い方ガイドの文を、その人の立場の分だけ文字にする（AI_GUIDE_N 字まで。サーバーの AI_GUIDE_MAX と同じ）。開くたびに一度だけ作る
   * 幹部：みんな向け＋幹部向け＋自分の立場向け。管理者はぜんぶ
   */
  const AI_GUIDE_N = 12000;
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
      // 幹部は、自分の立場の使い方を先に（長いと切れるので）
      const secs = helpSections().filter((x) => x && show(x[1]));
      if (staff) secs.sort((a, b) => (a[1] === 'all' ? 1 : 0) - (b[1] === 'all' ? 1 : 0));
      secs.forEach((x) => {
        if (out.length < AI_GUIDE_N) out += '【' + x[2] + '】' + toText(x[4]) + '\n';
      });
    } catch (e) { out = ''; }
    AI.guide = out.slice(0, AI_GUIDE_N).trim();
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
    if (t && t.matches && t.matches('#sheet-root .ai-compose textarea')) { AI.draft = t.value; aiGrow(t); aiCompSync(); } // draft：閉じて開いても残す（2.32.0-t17）
    if (t && t.matches && t.matches('#sheet-root .ai-edit textarea')) AI.editText = t.value;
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
  // 管理者の「モデルごとの、前回の結果」（2.32.0-t17）：Google は、いま使えるかどうかを教えてくれないので、前に聞いたときの結果を出す（前は、上限に来ていても「使える」と出ていた）
  // last：前回（いつ・理由・秒数・Google の言葉。6時間。1日の上限は、戻る時刻まで）・skip：いま飛ばしている（あと何秒）
  function aiStatHtml(x, reset) {
    const l = x.last, st = !l ? 'まだ使っていません' : l.why === 'ok' ? '答えた' : l.why === 'day' ? '今日の上限（' + (reset || '夕方5時ごろ') + 'に戻る）' : AI_WHY_TEXT[l.why] || l.why;
    const sub = l ? [l.at, l.sec != null ? l.sec + '秒' : '', x.skip ? 'あと' + (x.skip.left > 90 ? Math.ceil(x.skip.left / 60) + '分' : x.skip.left + '秒') + 'ほど飛ばす' : '', l.why !== 'ok' && l.msg ? l.msg : ''].filter(Boolean).join('・') : '';
    return '<li><span>' + esc(x.name) + '</span><b>' + esc(st) + '</b>' + (sub ? '<small class="ai-u-msg">' + esc(sub) + '</small>' : '') + '</li>';
  }
  async function aiSettingsOpen() {
    openSheet('AI（Gemini）', '<p class="empty small"><span class="spin"></span>読み込み中…</p>');
    let r;
    try { r = await api('aiSettings', {}); } catch (e) { openSheet('AI（Gemini）', '<p class="empty small" role="alert">' + esc(e.message) + '</p>'); return; }
    if (!$('#sheet-root .sheet')) return;
    const a = r.ai;
    openSheet('AI（Gemini）',
      '<form data-form="aisettings" class="form">' +
      '<p class="lead-line small">部員が「AIに聞く」で使う、Google の Gemini（無料枠）の設定です。お金はかかりません（支払いの設定をしないかぎり）。</p>' +
      '<p class="hint">送るもの：質問と、その人の記録（免除は期間だけ。理由は送りません）・部のメニュー・使い方ガイドの要点（幹部が聞くときは部全体の記録も）。名前は送らず「部員A」などにかえます。無料枠では、送った内容が Google のサービスの改善に使われ、人が読むこともあります。</p>' +
      '<label class="check"><input type="checkbox" name="on"' + (a.on ? ' checked' : '') + '><span>AIに聞くを使えるようにする</span></label>' +
      '<label>APIキー<span class="opt">' + (a.keySet ? '登録済み（…' + esc(a.keyTail) + '）。変えるときだけ貼る' : 'まだ登録していません') + '</span>' +
      '<input type="password" name="key" autocomplete="off" spellcheck="false" placeholder="' + (a.keySet ? '変えないときは空のまま' : 'Google AI Studio で作ったキーを貼る') + '"></label>' +
      '<p class="hint">部のアカウントで Google AI Studio を開き、<b>筋トレアプリ用の新しいプロジェクト</b>でキーを作ってください（会計アプリ・練習休みアプリと分けると、無料枠の上限も分かれます）。キーは画面にも操作履歴にも出しません。</p>' +
      (a.keySet ? '<label class="check"><input type="checkbox" name="clearKey"><span>登録したキーを消す</span></label>' : '') +
      '<label class="check"><input type="checkbox" name="files"' + (a.files !== false ? ' checked' : '') + '><span>ファイル（写真・動画・音声・PDF・テキスト）を付けられるようにする</span></label>' +
      '<p class="hint">付けたファイルは Google に48時間置かれ、AI がそれを見て答えます。写真・動画・音声の顔や声・名前は「部員A」にかえられません（付けるときに注意を出します）。1回3つまで・動画は3分（50MB）まで。</p>' +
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
      '<h4>今日のモデルごと</h4>' + (models.length ? '<ul class="ai-u-list">' + models.map((k) => '<li><span>' + esc(aiModelName(k)) + '</span><b><span class="num">' + u.byModel[k] + '</span>回</b></li>').join('') + '</ul>' : '<p class="empty small">まだ使っていません。</p>') +
      '<h4>モデルごとの、前回の結果（使う順）</h4><ul class="ai-u-list">' + u.models.map((x) => aiStatHtml(x, u.reset)).join('') + '</ul>' +
      '<p class="hint">' + esc(u.hint) + '。Google は残りの回数を教えてくれないので、上限は目安です。</p>' +
      '<h4>人ごと（今日・7日）</h4>' + (u.members.length ? '<ul class="ai-u-list">' + u.members.slice(0, 30).map((x) => '<li><span>' + esc(x.name) + '</span><b class="num">' + x.today + '・' + x.week + '</b></li>').join('') + '</ul>' : '<p class="empty small">まだいません。</p>') +
      '<p class="note">ここで見られるのは回数だけです。質問と答えの中身は、アプリでは本人しか見られません（部のスプレッドシートの「AIとの会話」には残ります。本人が会話を消すと、中身も消えます）。</p>';
  }
