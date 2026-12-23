  // ===== src/app/21-account.js：要望・不具合・ログイン・部員の編集 =====
  // ---------- 要望・不具合 ----------
  const FB_KINDS = [['idea', '要望・アイデア'], ['bug', '不具合・おかしいところ'], ['other', 'その他']];
  function openFeedback() {
    const self = PREF.self && memberById(PREF.self);
    openSheet('要望・不具合を送る',
      '<form data-form="feedback" class="form"><fieldset><legend>種類</legend><div class="radios">' +
      FB_KINDS.map((k, i) => '<label><input type="radio" name="kind" value="' + k[0] + '"' + (i === 0 ? ' checked' : '') + '><span>' + k[1] + '</span></label>').join('') + '</div></fieldset>' +
      '<label>内容<textarea name="text" rows="5" maxlength="1000" required autofocus placeholder="例：ランキングで、FWだけの順位も見たい／記録の画面で名前が2行になる"></textarea></label>' +
      '<p class="hint">' + (me() ? esc(me().name) + ' さんとして送ります。' : self ? esc(self.name) + ' さんとして送ります（設定で選んだ名前）。' : '名前なしで送ります（設定で自分の名前を選ぶと、名前つきになります）。') +
      '管理者に届きます。不具合は「どの画面で・何をしたら・どうなったか」があると早く直せます。</p><p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">' + icon('send') + '送る</button></div></form>' +
      (loginAll() && me() ? '<div class="fb-mine" id="fb-mine">' + fbMineHtml() + '</div>' : ''));
    loadFbMine();
  }
  // ---- 自分が送ったもの（2.33.0）：前は、送ったあとどうなったかを本人が見られなかった ----
  function fbMineHtml() {
    const x = S.fbMine;
    if (!x || !x.list || !x.list.length) return '';
    return '<h3>前に送ったもの</h3><ul class="fb-list">' + x.list.map((f) => '<li class="fb-i' + (f.done ? ' done' : '') + '"><div class="fb-h"><span class="chip fb-' + f.kind + '">' + (FB_KINDS.find((k) => k[0] === f.kind) || ['', 'その他'])[1] + '</span>' +
      '<time>' + mdw(f.at.slice(0, 10)) + '</time><span class="fb-st' + (f.done ? ' ok' : '') + '">' + (f.done ? icon('check') + '対応済み' + (f.doneAt ? '（' + md(f.doneAt.slice(0, 10)) + '）' : '') : 'まだ') + '</span></div><p class="pre">' + nl2br(f.text) + '</p></li>').join('') + '</ul>' +
      '<p class="note">管理者が「対応済み」にすると、ここに出ます。見られるのは自分だけです（送った中身は管理者も見られます）。</p>';
  }
  async function loadFbMine() {
    if (!loginAll() || !me() || (S.fbMine && Date.now() - S.fbMine.at < 60000)) return;
    try { const r = await api('feedbackMine', {}); S.fbMine = { at: Date.now(), list: r.items || [] }; } catch (e) { return; } // 読めなくても、送ることはできる
    const el = $('#fb-mine'); if (el) el.innerHTML = fbMineHtml();
  }
  function vFeedback() {
    if (!can('admin')) return '<p class="empty">要望・不具合の一覧を見られるのは管理者だけです。</p>';
    let h = '<div class="sub-h"><a class="ibtn" href="#settings" data-act="go-back" aria-label="戻る">' + icon('back') + '</a><h1>要望・不具合</h1></div>';
    if (!S.fb) { loadFeedback(); return h + '<p class="empty">読み込み中…</p>'; }
    if (S.fb.err) return h + '<p class="empty">' + esc(S.fb.err) + '</p>';
    if (!S.fb.list.length) return h + emptyState('send', 'まだ届いていません', '部員が「設定」→「要望・不具合を送る」から送ると、ここに出ます。');
    const open = S.fb.list.filter((x) => !x.done), done = S.fb.list.filter((x) => x.done);
    const li = (x) => '<li class="fb-i' + (x.done ? ' done' : '') + '"><div class="fb-h"><span class="chip fb-' + x.kind + '">' + (FB_KINDS.find((k) => k[0] === x.kind) || ['', 'その他'])[1] + '</span><time>' + esc(x.at.slice(5, 16).replace('-', '/')) + '</time></div>' +
      '<p class="pre">' + nl2br(x.text) + '</p><small>' + esc(x.from || '名前なし') + (x.page ? '・' + esc(x.page) : '') + (x.version ? '・v' + esc(x.version) : '') + '</small>' +
      '<button class="btn small' + (x.done ? '' : ' primary') + '" data-act="fb-done" data-id="' + esc(x.id) + '" data-v="' + (x.done ? '0' : '1') + '">' + (x.done ? '未対応に戻す' : icon('check') + '対応済みにする') + '</button></li>';
    h += '<section class="block"><div class="block-h"><h2>未対応</h2><span class="count">' + open.length + '件</span></div>' + (open.length ? '<ul class="fb-list">' + open.map(li).join('') + '</ul>' : '<p class="empty small">ありません。</p>') + '</section>';
    if (done.length) h += '<details class="block gone-box"><summary><h2>対応済み</h2><span class="count">' + done.length + '件</span></summary><ul class="fb-list">' + done.map(li).join('') + '</ul></details>';
    return h + '<p class="note">画面のエラーは自動で「操作履歴」に残ります（「画面のエラー」）。</p>';
  }
  async function loadFeedback() {
    try { const r = await api('feedbackList', {}); S.fb = { list: r.feedback }; S.data.feedbackOpen = r.open; }
    catch (e) { if (e && e.code === 'relogin') return; S.fb = { list: [], err: e.message }; }
    if (S.route.name === 'feedback') render();
  }
  function openLifts() {
    const list = wkOwnLifts().slice();
    while (list.length < 5) list.push({ name: '', ratio: '' });
    openSheet('重さの目安（ほかの種目）',
      '<form data-form="lifts" class="form"><p class="lead-line small">ベンチプレス・スクワット・デッドリフトは、ExRx の基準（18〜39歳の男性）で 基本・目標・上級 を出します（ここでは変えません）。ほかの種目は、ここで 体重×倍率 を決めると、部員ページの体重の下に「何kgが目安」と出ます（2.5kg きざみ）。</p>' +
      '<div class="lift-rows">' + list.map((x, i) => '<div class="two"><label>種目' + (i + 1) + '<input type="text" name="ln" maxlength="20" value="' + esc(x.name) + '" placeholder="例：パワークリーン"></label>' +
        '<label>倍率<input type="text" inputmode="decimal" name="lr" value="' + esc(x.ratio) + '" placeholder="例：0.9"></label></div>').join('') + '</div>' +
      '<p class="hint">空の行は保存しません（12種目まで）。倍率は部のS&Cの方針に合わせてください。</p><p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>');
  }

  // ---------- ログイン・暗証番号 ----------
  function openLogin() {
    if (loginAll()) { closeSheet(); render(); return; } // 全員ログイン版のログインは、最初の画面（名前を選んで暗証番号）だけ
    const staff = (S.data && S.data.staff) || [];
    if (!staff.length) {
      openSheet('ログイン', '<p class="lead-line small">ログインできる人がまだいません。スプレッドシートのメニュー「筋トレ管理」→「管理者を登録」を実行してください。</p>');
      return;
    }
    openSheet('ログイン',
      '<form data-form="login" class="form"><label>名前<select name="memberId" required><option value="">選んでください</option>' +
      staff.map((s) => '<option value="' + s.id + '">' + esc(s.name) + '（' + permLabel(memberById(s.id) || s) + '）</option>').join('') + '</select></label>' +
      '<label>暗証番号<input type="password" name="pin" autocomplete="current-password" required></label>' +
      '<p class="form-err" hidden></p><p class="hint">一般部員はログイン不要です。<button type="button" class="linkbtn inline" data-act="pinreq-open">暗証番号を忘れたとき</button></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">ログイン</button></div></form>');
  }
  function openPinChange(forced, oldPin) {
    openSheet(forced ? '新しい暗証番号を決める' : '暗証番号を変更',
      '<form data-form="pin" class="form">' +
      (forced ? '<p class="lead-line small">最初のログインです。自分だけが知っている暗証番号に変えてください。</p>' : '') +
      // 最初の番号でログインした直後は、その番号を覚えているので聞かない。アプリを開き直したあと（覚えていない）は、もらった番号を入れてもらう（2.31.1：前は空のまま送って「違います」になり、先へ進めなかった）
      (forced && oldPin ? '<input type="hidden" name="oldPin" value="' + esc(oldPin) + '">'
        : '<label>今の暗証番号' + (forced ? '<span class="opt">管理者からもらった最初の番号</span>' : '') + '<input type="password" name="oldPin" autocomplete="current-password" required autofocus></label>') +
      '<label>新しい暗証番号<span class="opt">半角6文字以上（123456 のような番号は不可）</span><input type="password" name="newPin" autocomplete="new-password" minlength="6" required' + (forced && oldPin ? ' autofocus' : '') + '></label>' +
      '<label>もう一度<input type="password" name="newPin2" autocomplete="new-password" minlength="6" required></label>' +
      '<p class="form-err" hidden></p>' +
      '<div class="actions">' + (forced ? '<button type="button" class="btn" data-act="logout">ログアウト</button>' : '<button type="button" class="btn" data-act="sheet-close">やめる</button>') +
      '<button class="btn primary" type="submit">暗証番号を変更</button></div></form>', { locked: forced });
  }

  // ---------- 部員の編集（管理者） ----------
  function openMemberForm(id) {
    const m = id ? memberById(id) : null;
    const v = m || { name: '', grade: '', clubRole: '部員', player: true, group: '', position: '', subs: [], mode: 'self', perm: 'member', start: '' };
    const radio = (name, val, label, cur) => '<label><input type="radio" name="' + name + '" value="' + val + '"' + (cur === val ? ' checked' : '') + '><span>' + label + '</span></label>';
    const gradeOpts = GRADES.concat(v.grade && GRADES.indexOf(v.grade) < 0 ? [v.grade] : []);
    const roleOpts = CLUB_ROLES.concat(v.clubRole && CLUB_ROLES.indexOf(v.clubRole) < 0 ? [v.clubRole] : []);
    openSheet(m ? '部員を編集' : '部員を追加',
      '<form data-form="member" class="form">' + (m ? '<input type="hidden" name="id" value="' + m.id + '">' : '') +
      (m ? '<div class="ro"><span>名前</span><b>' + esc(m.name) + '</b><small>名前の変更は会計アプリで行います（取引・集金の名前もそろえるため）</small></div>'
        : '<label>名前<input type="text" name="name" maxlength="30" required autofocus placeholder="例：山田 太郎"></label>') +
      '<div class="two"><label>学年<select name="grade"><option value="">－</option>' + gradeOpts.map((g) => '<option' + (v.grade === g ? ' selected' : '') + '>' + esc(g) + '</option>').join('') + '</select></label>' +
      '<label>役割' + (v.finance ? '<input type="text" value="財務" disabled><input type="hidden" name="clubRole" value="財務">' :
        '<select name="clubRole">' + roleOpts.map((g) => '<option' + (v.clubRole === g ? ' selected' : '') + '>' + esc(g) + '</option>').join('') + '</select>') + '</label></div>' +
      (v.finance ? '<p class="hint">「財務」の付け外しは会計アプリで行います。</p>' : '<p class="hint">役割がマネージャー・トレーナーの人は選手ではないので、筋トレの記録の対象外です。</p>') +
      '<fieldset><legend>メインのポジション</legend>' + posPicker('position', v.position ? [v.position] : [], { single: true }) + '</fieldset>' +
      '<fieldset><legend>サブのポジション<span class="opt">複数可</span></legend>' + posPicker('subs', v.subs || []) + '</fieldset>' +
      '<fieldset><legend>取り組み方</legend><div class="radios">' + radio('mode', 'leader', 'メニュー参加', v.mode) + radio('mode', 'self', '自主トレ', v.mode) + '</div>' +
      '<p class="hint">ポジションと取り組み方の変更は今日から反映され、昨日までの記録や集計は変わりません。</p></fieldset>' +
      (m && loginAll() && (!m.player || m.extra) ? '<fieldset class="extra-set"><legend>動画の特例</legend><label class="check"><input type="checkbox" name="clipOk"' + (m.extra ? ' checked' : '') + '><span>選手ではないが、動画を出せるようにする</span></label>' +
        '<p class="hint">付けると、動画を出せて「実施した」が回数・ランキング・称号に入ります。週の目標（マスト）・落ちてきている人・免除には入りません。</p></fieldset>' : '') +
      '<div class="perm-now"><span>筋トレアプリの権限</span><b>' + (m ? (v.perm === 'admin' ? '管理者' : permLabel(v)) : '名簿の役割どおり') + '</b></div>' +
      '<label class="check"><input type="checkbox" name="admin"' + (v.perm === 'admin' ? ' checked' : '') + (m && m.id === me().id ? ' disabled' : '') + '><span>管理者にする</span></label>' +
      '<p class="hint">主将・副主将・マネージャーの権限は、上の「役割」（会計アプリの名簿と同じ）で決まります。ここで付けられるのは管理者だけです。' + (loginAll() ? '一般部員は自分で登録してログインし、動画を送ります。' : '') + (loginAll() ? 'マネージャーは動画の確認・免除・体重' : 'マネージャーは実施記録') + '、主将・副主将はメニュー作り' + (loginAll() ? 'と免除の申し込みの確認' : '') + '、管理者はすべてを操作できます。</p>' +
      '<details class="adv"><summary>くわしい設定</summary><label>記録の開始日<span class="opt">任意</span><input type="date" name="start" value="' + esc(v.start || (m ? '' : S.data.today)) + '"></label><p class="hint">' + (m ? '' : '新しく入る人は、はじめは今日です（入部前の週は週の目標に数えません）。') + '入れると、この日より前は記録の対象になりません（途中入部など）。</p></details>' +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">' + (m ? '変更を保存' : '部員を追加') + '</button></div>' +
      (m ? '<div class="danger-zone">' +
        (loginAll() && m.active && m.perm !== 'admin' && (m.player || m.perm !== 'member') ? '<div class="reg-st"><span>アプリの登録：<b>' + ((S.data.regs || {})[m.id] ? '登録済み' : 'まだ') + '</b></span>' +
          ((S.data.regs || {})[m.id] ? '<button type="button" class="btn" data-act="unreg" data-id="' + m.id + '" data-back="member">登録を消す</button>' : '') + '</div>' +
          '<p class="hint">本人ではない人が登録していたときや、本人が暗証番号を忘れたときに消すと、本人がもう一度登録できます。</p>' : '') +
        (m.active && m.perm !== 'member' && (!loginAll() || m.perm === 'admin') ? '<button type="button" class="btn" data-act="pin-reset" data-id="' + m.id + '">暗証番号を発行' + (m.pinSet ? 'し直す' : '') + '</button>' +
          '<p class="hint">' + (m.pinSet ? (m.locked ? 'いまロック中です。出し直すと解除されます。' : (m.mustChange ? '発行済み（本人がまだ変更していません）' : '設定済み')) : 'まだ発行していないので、この人はログインできません。') + '</p>' : '') +
        (m.active ? (m.finance ? '<p class="hint">財務の人の在籍は会計アプリで外します。</p>' : '<button type="button" class="btn danger" data-act="member-del" data-id="' + m.id + '">在籍を外す（卒業・退部）</button><p class="hint">会計アプリの名簿でも在籍なしになります。これまでの記録は残り、あとで戻せます。</p>')
          : '<button type="button" class="btn" data-act="member-restore" data-id="' + m.id + '">在籍に戻す</button>') + '</div>' : '') +
      '</form>', { wide: true });
  }
  function openBulk() {
    const list = sortMembers(S.data.members.filter((m) => m.active && m.player));
    const opts = (cur) => '<option value="">－</option>' + positions().map((p) => '<option' + (cur === p.code ? ' selected' : '') + '>' + esc(p.code) + '</option>').join('');
    openSheet('まとめて編集',
      '<form data-form="bulk" class="form"><p class="lead-line small">メインのポジション・サブ（「FL/No.8」のように / で区切る）・取り組み方を一度に設定できます。変えた人だけ保存します。</p>' +
      '<div class="bulk"><div class="bulk-h"><span>名前</span><span>メイン</span><span>サブ</span><span>メニュー参加</span></div>' +
      list.map((m) => '<div class="bulk-r" data-id="' + m.id + '"><span class="bulk-n"><b>' + esc(m.name) + '</b><small>' + esc(m.grade || '') + '</small></span>' +
        '<select name="p_' + m.id + '" aria-label="' + esc(m.name) + 'のメインのポジション">' + opts(m.position) + '</select>' +
        '<input type="text" name="s_' + m.id + '" value="' + esc((m.subs || []).join('/')) + '" placeholder="なし" aria-label="' + esc(m.name) + 'のサブ" autocomplete="off">' +
        '<label class="sw"><input type="checkbox" name="m_' + m.id + '"' + (m.mode === 'leader' ? ' checked' : '') + '><span aria-hidden="true"></span><span class="sr">' + esc(m.name) + 'はメニュー参加</span></label></div>').join('') +
      '</div><p class="form-err" hidden></p>' +
      '<div class="actions sticky"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">変更を保存</button></div></form>', { wide: true });
  }
  // 進級：1年→2年→3年→4年、M1→M2。4年・M2は卒業／進学／そのままを選ぶ（サーバーの opPromote_ と同じ決まり）
  const GRADE_NEXT = { '1年': '2年', '2年': '3年', '3年': '4年', 'M1': 'M2' };
  /** 途中で止まった進級の続き（A-014）。残りの人だけを進める */
  function openPromoteResume(p) {
    const at = String(p.at || '');
    const rows = p.left.map((x) => '<li class="pm-top"><span><b>' + esc(x.name) + '</b></span><span class="pm-to">' + esc(x.from || '') + ' → ' + esc(x.to || '') + '</span></li>').join('');
    openSheet('進級の続き',
      '<form data-form="promoteResume" class="form">' +
      '<p class="lead-line small">' + (at ? mdw(at.slice(0, 10)) + ' ' + at.slice(11, 16) + ' に' : '') + (p.byName ? esc(p.byName) + ' さんが始めた' : '') + '進級が、途中で止まっています。<b>' + p.done + '人まで済み</b>・残り <b>' + (p.total - p.done) + '人</b>です。</p>' +
      (p.err ? '<p class="hint">止まった原因：' + esc(p.err) + '</p>' : '') +
      '<p class="hint">「続きを進める」は、下の残りの人だけを進めます（済んだ人がもう一度上がることはありません）。止まっているあいだに会計アプリで学年や在籍が変わった人は、飛ばします。</p>' +
      '<h3 class="pm-h">残りの人（' + p.left.length + '人）</h3><ul class="pm-list">' + rows + '</ul>' +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="promo-discard">続きをやめる</button><button class="btn primary" type="submit">続きを進める</button></div></form>');
  }
  function openPromote() {
    if (S.data.promoPending) return openPromoteResume(S.data.promoPending);
    const me0 = me();
    const list = S.data.members.filter((m) => m.active).sort((a, b) => (a.id < b.id ? -1 : 1));
    const sig = list.map((m) => m.id + ':' + (m.grade || '')).join(',');
    const ORDER = ['1年', '2年', '3年', '4年', 'M1', 'M2'];
    const byGrade = {};
    list.forEach((m) => { (byGrade[m.grade || ''] = byGrade[m.grade || ''] || []).push(m); });
    const row = (m) => {
      const g = m.grade;
      let opts, def = 'up', note = '';
      if (GRADE_NEXT[g]) opts = [['up', GRADE_NEXT[g] + 'へ'], ['stay', g + 'のまま']];
      else {
        const lock = m.id === me0.id ? '自分自身は卒業にできません' : m.finance ? '財務の人の卒業は会計アプリで' : '';
        opts = (g === '4年' ? [['grad', '卒業'], ['M1', 'M1へ（進学）'], ['stay', '4年のまま']] : [['grad', '卒業'], ['stay', 'M2のまま']]).filter((o) => !(lock && o[0] === 'grad'));
        def = lock ? 'stay' : 'grad'; note = lock;
      }
      return '<li class="pm-top"><span><b>' + esc(m.name) + '</b>' + (note ? '<small>' + note + '</small>' : '') + '</span>' +
        '<select name="c_' + m.id + '" aria-label="' + esc(m.name) + 'の進級">' + opts.map((o) => '<option value="' + o[0] + '"' + (o[0] === def ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></li>';
    };
    let body = '';
    ORDER.forEach((g) => {
      const arr = (byGrade[g] || []).sort((a, b) => a.sort - b.sort);
      if (!arr.length) return;
      body += '<h3 class="pm-h">' + g + '（' + arr.length + '人）<small>' + (GRADE_NEXT[g] ? 'ふつうは ' + GRADE_NEXT[g] + ' へ' : 'ふつうは卒業') + '</small></h3><ul class="pm-list">' + arr.map(row).join('') + '</ul>';
    });
    const other = list.filter((m) => ORDER.indexOf(m.grade || '') < 0);
    openSheet('進級（学年をまとめて上げる）',
      '<form data-form="promote" class="form"><input type="hidden" name="sig" value="' + esc(sig) + '">' +
      '<p class="lead-line small">在籍している全員の学年を1つ上げます。<b>新年度に1回だけ</b>押してください。名簿は会計アプリと共通なので、会計アプリの学年も変わります。</p>' +
      '<p class="hint">留年などで学年が変わらない人は「○年のまま」を選んでください。4年・M2で「卒業」にすると在籍が外れます（記録は残り、あとで戻せます。集金も今までどおり集められます）。</p>' +
      body +
      (other.length ? '<p class="hint">学年が「1年〜4年・M1・M2」以外の ' + other.length + '人（' + other.map((m) => esc(m.name)).join('、') + '）は、そのままです。</p>' : '') +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">進級する</button></div></form>');
  }
  function promoteDone(r) {
    return (r.resumed ? '進級の続きが終わりました：' : '進級しました：') + '学年を上げた ' + r.up + '人・卒業 ' + r.grad + '人・そのまま ' + r.stay + '人' +
      (r.notGrad.length ? '（卒業にできなかった人：' + r.notGrad.join('、') + '）' : '') +
      (r.skipped && r.skipped.length ? '（会計アプリで変わっていたため飛ばした人：' + r.skipped.join('、') + '）' : '');
  }
  /** 進級が途中で止まった・前の進級が残っている：続きの画面を出して、そこに理由を書く */
  async function promoteFailed(e) {
    if (e.code !== 'promo_partial' && e.code !== 'promo_pending') { sheetError(e.message); return; }
    closeSheet();
    try { await loadState(); } catch (x) { /* 読み直せなくても、理由は出す */ }
    render();
    if (S.data.promoPending) { openPromote(); sheetError(e.message); } else toast(e.message, 'err');
  }
  function openImport() {
    openSheet('一覧を貼り付け',
      '<form data-form="import" class="form"><p class="lead-line small">1行に1人、「名前, ポジション, 取り組み方」の順に書いてください。名簿にいる人は更新、いない人は追加します。スプレッドシートからの貼り付け（タブ区切り）も使えます。</p>' +
      '<label>一覧<textarea name="rows" rows="10" placeholder="山田 太郎, PR, 参加&#10;鈴木 次郎, FL/No.8, 自主&#10;佐藤 三郎, CTB" required autofocus></textarea></label>' +
      '<p class="hint">ポジションは PR・HO・LO・FL・No.8・SH・SO・CTB・WTB・FB（背番号でも可）。「FL/No.8」のように書くと、最初がメイン・後ろがサブ。取り組み方は「参加」か「自主」。書いていない項目は変えません。新しい人は会計アプリの名簿にも入ります。</p>' +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">反映する</button></div></form>');
  }
  function normPos(s) {
    const t = String(s || '').trim().toUpperCase().replace(/[．。]/g, '.').replace(/\s/g, '');
    if (!t) return '';
    if (/^(NO\.?8|N8|8番?)$/.test(t)) return 'No.8';
    const num = parseInt(t, 10);
    if (num >= 1 && num <= 15 && String(num) === t.replace('番', '')) { const p = positions().find((x) => x.numbers.indexOf(num) >= 0); return p ? p.code : null; }
    const p = positions().find((x) => x.code.toUpperCase() === t || x.name === s.trim());
    return p ? p.code : null;
  }
  function parsePosList(s) {
    const parts = String(s || '').split(/[\/／・、]+/).map((x) => x.trim()).filter(Boolean);
    const codes = parts.map(normPos);
    return codes.indexOf(null) >= 0 ? null : codes;
  }
  function parseImport(text) {
    const rows = [], errs = [];
    text.split(/\n/).forEach((line, i) => {
      const t = line.trim();
      if (!t) return;
      const c = t.split(/[,\t，]/).map((x) => x.trim());
      if (!c[0]) { errs.push((i + 1) + '行目'); return; }
      const r = { name: c[0] };
      if (c[1]) {
        const g = c[1].toUpperCase();
        if (g === 'FW' || g === 'BK') r.group = g;
        else { const codes = parsePosList(c[1]); if (!codes) { errs.push((i + 1) + '行目（ポジション）'); return; } r.position = codes[0]; r.subs = codes.slice(1); }
      }
      if (c[2]) r.mode = /参加|リーダー|メニュー|leader/i.test(c[2]) ? 'leader' : 'self';
      rows.push(r);
    });
    return { rows: rows, errs: errs };
  }
  /** 自動バックアップ（管理者だけ）：最後に取った日と、ファイルを開くリンク */
  function backupItem() {
    const b = S.data.backup;
    if (!b) return '';
    const text = '毎週1回、別のスプレッドシートに写しを取ります。2か月より古い分（ファイルがいっぱいのときはもっと前から）は自動で消えます。' + (b.last ? '最後：' + mdw(b.last) : 'まだ取っていません（1時間以内に取ります）') +
      (b.err ? '　⚠️ ' + mdw(String(b.err.at).slice(0, 10)) + ' に取れませんでした（' + String(b.err.msg || '') + '）' : '');
    return b.url ? '<li><a href="' + esc(b.url) + '" target="_blank" rel="noopener noreferrer">自動バックアップ<small>' + text + '</small></a></li>'
      : '<li><span class="links-static">自動バックアップ<small>' + text + '</small></span></li>';
  }
  /** 週の目標回数の移り変わり（古い順） */
  function goalHist() { return (S.data && S.data.goalHist && S.data.goalHist.length) ? S.data.goalHist : [{ from: '2000-01-01', goal: goal() }]; }
  /** その週（月曜）の目標回数。過ぎた週の見出しはその週の回数で出す */
  function goalFor(ws) { return L.goalAt(goalHist(), L.weekStart(ws), goal()); }
  /** 予定している目標回数の変更（来週以降の分）：A-024 */
  function goalPlans() { const ws = L.weekStart(S.data.today); return goalHist().filter((x) => x.from > ws); }
  function openGoal() {
    const g = goal(), ws = L.weekStart(S.data.today), next = L.addDays(ws, 7);
    const hist = goalHist().slice().reverse(), plans = goalPlans();
    const histHtml = hist.length > 1 || hist[0].from > '2000-01-01'
      ? '<ul class="goal-hist">' + hist.map((x, i) => '<li><b>週' + x.goal + '回</b><span>' + (x.from <= '2000-01-01' ? 'はじめから' : mdw(x.from) + 'の週から') + (i === 0 && x.from > ws ? '（予定）' : '') + '</span></li>').join('') + '</ul>' : '';
    openSheet('週の目標回数',
      '<form data-form="goal" class="form"><p class="lead-line small">月曜〜日曜の1週間に、何回以上の筋トレをマストにするか。変える前の週は、そのときの回数のまま数えます（達成・連続・称号は変わりません）。</p>' +
      (plans.length ? '<p class="note goal-plan"><b>予定：' + plans.map((x) => mdw(x.from) + 'の週から週' + x.goal + '回').join('・') + '</b><br>「今週から」で保存しても、この予定はそのままです。予定をやめるときは、「来週から」で今と同じ週' + g + '回を保存してください。</p>' : '') +
      '<label>週の回数<select name="goal">' + [1, 2, 3, 4, 5, 6, 7].map((n) => '<option value="' + n + '"' + (n === g ? ' selected' : '') + '>' + n + '回以上</option>').join('') + '</select></label>' +
      '<fieldset><legend>いつから</legend><div class="radios">' +
      '<label><input type="radio" name="from" value="this" checked><span>今週から（' + mdw(ws) + '〜）</span></label>' +
      '<label><input type="radio" name="from" value="next"><span>来週から（' + mdw(next) + '〜）</span></label></div></fieldset>' +
      (histHtml ? '<p class="lead-line small">これまでの回数</p>' + histHtml : '') +
      '<p class="form-err" role="alert" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>');
  }
  /** 集計を始める日（管理者）。それより前の記録は数えない（消さない）。週の目標は、その日のあとの最初の月曜の週から */
  function openCountFrom() {
    const cur = S.data.countFrom || '';
    openSheet('集計を始める日',
      '<form data-form="countfrom" class="form"><p class="lead-line small">この日より前の記録は、ランキング・回数・通算・称号・週の目標などに<b>数えません</b>（記録は消えません。カレンダーと履歴には薄く出ます）。</p>' +
      '<label>集計を始める日<span class="opt">空にすると、はじめの記録から</span><input type="date" name="from" value="' + esc(cur) + '"></label>' +
      '<p class="hint">週の目標（週' + goal() + '回）は、この日のあとの最初の月曜の週から数えます（例：12/1(火) なら 12/7 の週から）。</p>' +
      '<p class="form-err" role="alert" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>');
  }
  function openViewLock() {
    openSheet('閲覧の合言葉',
      '<form data-form="viewlock" class="form"><p class="lead-line small">' + (S.data.viewLock
        ? 'いまは合言葉を知っている人だけが見られます。新しい合言葉を入れると変更、空のまま保存すると解除になります。'
        : 'いまはURLを知っていればだれでも見られます。合言葉を設定すると、最初に1回だけ入力を求めます。') + '</p>' +
      '<label>合言葉<span class="opt">4文字以上</span><input type="text" name="pass" autocomplete="off" autofocus></label>' +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>');
  }

