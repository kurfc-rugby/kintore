  // ===== src/app/15-settings.js：設定 =====
  // ---------- 設定 ----------
  function vSettings() {
    const m = me();
    let h = '';
    if (can('admin') && (S.data.pinRequests || []).length) {
      h += '<section class="block warnbox"><div class="block-h"><h2>暗証番号の再発行の依頼</h2><span class="count">' + S.data.pinRequests.length + '件</span></div><ul class="exlist">' +
        S.data.pinRequests.map((x) => '<li><span class="ex-d">' + esc(x.at.slice(5, 16).replace('-', '/')) + '</span><span class="ex-r"><b>' + esc(x.name) + '</b><small>' + PERM[x.perm] + '</small></span>' +
          '<span class="pr-a"><button class="btn small primary" data-act="pin-reset" data-id="' + x.id + '">発行</button><button class="textbtn" data-act="pinreq-close" data-id="' + x.id + '">閉じる</button></span></li>').join('') + '</ul>' +
        '<p class="note">「発行」で新しい暗証番号が出ます。本人に直接伝えてください。心当たりのない依頼は「閉じる」。</p></section>';
    }
    // 1. 管理者メニュー（2つに分ける）。2.33.0：下のほうにあったので、管理者にはいちばん上に出す。届いた要望・不具合を先頭に
    if (can('admin')) {
      h += '<section class="block"><div class="block-h"><h2>管理者メニュー</h2></div><h3 class="sub3">部員と記録</h3><ul class="links">' +
        '<li><a href="#feedback">要望・不具合' + (S.data.feedbackOpen ? '<span class="badge-n">' + S.data.feedbackOpen + '</span>' : '') + '<small>部員から届いたもの。対応したら「対応済み」に</small></a></li>' +
        '<li><a href="#members">部員の追加・編集・権限<small>ポジション・取り組み方の設定は「まとめて編集」が便利です</small></a></li>' +
        '<li><button data-act="perms-open">役職をまとめて付け替え<small>' + (loginAll() ? '管理者の付け替え（主将・副主将・マネージャーは会計アプリの名簿の役割で決まります）。新しく管理者にした人だけ、最初の暗証番号を発行します' : '新年度の主将・副主将・マネージャーの交代。新しい人の暗証番号もまとめて発行します') + '</small></button></li>' +
        '<li><button data-act="trash-open">取り消した記録<small>まちがえて取り消した「実施した」を戻せます</small></button></li>' +
        (loginAll() ? '<li><button data-act="regs-open">部員の登録<small>だれが登録したか。本人ではない登録は消せます</small></button></li>' +
          '<li><button data-act="guests-open">見るだけの人<small>監督・コーチ・OB など。' + (S.data.guests || []).length + '人</small></button></li>' : '') +
        '<li><a href="#logs">操作履歴<small>だれが・いつ・何を変えたか。画面のエラーも自動で残ります。1年より前の分はスプレッドシートの別のシートへ移します</small></a></li>' +
        backupItem() +
        '</ul><h3 class="sub3">部のルール</h3><ul class="links">' +
        '<li><button data-act="goal-open">週の目標回数（マスト）<small>いまは週' + goal() + '回以上' + goalPlans().map((x) => '・' + mdw(x.from) + 'の週から週' + x.goal + '回（予定）').join('') + '</small></button></li>' +
        (can('admin') && loginAll() ? '<li><button data-act="ai-settings-open">AI（Gemini）<small>' + (S.data.ai ? 'オン：部員が「AIに聞く」を使えます' : 'オフ（キーの登録とオンにするのはここ）') + '</small></button></li>' : '') +
        (can('admin') ? '<li><button data-act="countfrom-open">集計を始める日<small>' + (S.data.countFrom ? mdw(S.data.countFrom) + 'から数えています' : 'はじめの記録から数えています') + '</small></button></li>' : '') +
        '<li><button data-act="offs-open">部全体のオフ期間<small>試験期間・合宿など、全員の目標をなしにする期間</small></button></li>' +
        '<li><button data-act="lifts-open">重さの目安<small>ベンチプレス・スクワット・デッドリフトは ExRx の基準。ほかの種目：' + esc(wkOwnLifts().map((x) => x.name + '×' + x.ratio).join('・') || 'なし') + '</small></button></li>' +
(loginAll() ? '' :         '<li><button data-act="viewlock">閲覧の合言葉<small>' + (S.data.viewLock ? '設定中：合言葉を知っている人だけ見られます' : '未設定：URLを知っていればだれでも見られます') + '</small></button></li>') +
        '</ul></section>';
    }
    const players = sortMembers(S.data.members.filter((x) => x.active && x.player));
    // 2. 自分の名前・見やすさ（この端末だけ）
    h += '<section class="block"><div class="block-h"><h2>' + (loginAll() ? '見やすさ' : '自分の名前・見やすさ') + '</h2><span class="count">この端末だけ</span></div>' +
      (loginAll() ? '' : '<label class="prefrow form"><span>自分の名前<small>ホームに「わたし」（今週あと何回・届いた応援）が出ます。応援を送るときの名前・通知にも使います</small></span>' +
      '<select data-act-change="pref-self"><option value="">選ばない</option>' + players.map((x) => '<option value="' + x.id + '"' + (PREF.self === x.id ? ' selected' : '') + '>' + esc(x.name) + '</option>').join('') + '</select></label>') +
      '<div class="prefrow stack"><span>画面の明るさ</span><div class="seg small" role="group" aria-label="画面の明るさ">' +
      [['light', 'ライト'], ['dark', 'ダーク'], ['auto', 'スマホに<wbr>合わせる']].map((x) => '<button data-act="pref-theme" data-v="' + x[0] + '" aria-pressed="' + (PREF.theme === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div>' +
      '<div class="prefrow stack"><span>文字の大きさ</span><div class="seg small" role="group" aria-label="文字の大きさ">' +
      SIZES.map((x) => '<button data-act="pref-size" data-v="' + x[0] + '" aria-pressed="' + (PREF.size === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div></section>';
    // （テスト環境だけ）送った時間の内訳
    h += timesBlock();
    // 3. 通知・ホーム画面のアプリ
    h += pushBlock() + (isStandalone() ? '' : installBlock());
    // 4. ログイン（幹部。全員ログインのときは全員）
    h += '<section class="block"><div class="block-h"><h2>ログイン</h2><span class="count">' + (loginAll() ? 'ログイン中' : '管理者・マネージャー・主将・副主将') + '</span></div>';
    if (m) h += '<p class="acct"><b>' + esc(m.name) + '</b><span class="chip role">' + permLabel(memberById(m.id) || m) + '</span></p>' +
      '<div class="toolbar"><button class="btn" data-act="pin-change">暗証番号を変更</button>' + (STAFF_P[m.perm] || loginAll() ? '<button class="btn" data-act="sessions-open">ログインしている端末</button>' : '') + '<button class="btn" data-act="logout">ログアウト</button></div>' +
      (loginAll() ? '<p class="note">アプリを開くたびに、ログインの期限が半年のびます。iPhone はホーム画面に追加したアプリで使ってください（Safari とは別のログインです）。</p>' : '');
    else h += '<p class="lead-line small">見るだけならログインは不要です。記録やメニューを入力する人だけログインしてください。</p>' +
      '<div class="toolbar"><button class="btn primary" data-act="login">ログイン</button></div>';
    h += '</section>';
    // 5. サポート
    h += '<section class="block" id="feedback"><div class="block-h"><h2>サポート</h2></div><ul class="links">' +
      '<li><a href="#help">' + icon('help') + '使い方ガイド<small>' + howtoLen() + 'の動画と、立場ごとの使い方</small></a></li>' +
      (newsAny() ? '<li><button data-act="news-open">' + icon('star') + 'アップデート情報<small>最新 ' + esc(newsLatest().ver) + '</small></button></li>' : '') +
      '<li><button data-act="guide">' + icon('play') + '使い方の案内をもう一度<small>はじめて開いたときの紹介と、実際の画面を見ながらの案内（1分）</small></button></li>' +
      '<li><button data-act="fb-open">' + icon('send') + '要望・不具合を送る<small>「こうしてほしい」「ここがおかしい」を管理者に' + (loginAll() ? '' : '。ログインはいりません') + '</small></button></li></ul></section>';
    h +=
      '<p class="ver">KURFC 筋トレ管理 v' + VERSION + (S.data.version ? '（サーバー v' + esc(S.data.version) + '）' : '') + '</p>';
    return h;
  }
  async function openSessions() {
    openSheet('ログインしている端末', '<p class="empty small">読み込み中…</p>');
    try {
      const r = await api('sessions', {});
      const list = r.sessions;
      openSheet('ログインしている端末',
        '<p class="lead-line small">' + esc(me().name) + ' さんでログインしている端末です。心当たりのない端末や、なくしたスマホはログアウトさせてください。</p>' +
        '<ul class="exlist sess">' + list.map((x) => '<li><span class="ex-r"><b>' + esc(x.device || '名前のない端末') + (x.current ? '<small class="ex-st s-now">この端末</small>' : '') + '</b><small>ログイン ' + esc(x.createdAt.slice(0, 16).replace(/-/g, '/')) + '</small></span>' +
          (x.current ? '<span></span>' : '<button class="btn small" data-act="sess-out" data-k="' + esc(x.key) + '">ログアウト</button>') + '</li>').join('') + '</ul>' +
        (list.length > 1 ? '<div class="actions"><button class="btn danger" data-act="sess-out" data-k="others">この端末以外をすべてログアウト</button></div>' : '<p class="note">この端末だけです。</p>') +
        '<p class="note">暗証番号を変えると、ほかの端末は自動でログアウトします。</p>');
    } catch (e) { openSheet('ログインしている端末', '<p class="form-err">' + esc(e.message) + '</p>'); }
  }
  function openPerms() {
    const list = S.data.members.filter((m) => m.active);
    const rank = { admin: 0, captain: 1, leader: 2, manager: 3, member: 4 };
    const sorted = sortMembers(list).sort((a, b) => rank[a.perm] - rank[b.perm]);
    openSheet('役職をまとめて付け替え',
      '<form data-form="perms" class="form"><p class="lead-line small">主将・副主将・マネージャーは、会計アプリの名簿の役割で決まります（交代は名簿の役割を変えます）。ここでは管理者だけを付け替えます。変えた人だけ保存します。</p>' +
      '<p class="hint">' + (loginAll() ? '新しく管理者にした人で、まだ登録していない人には、最初の暗証番号を発行して次の画面に出します。もう自分で登録している人は、今の暗証番号のままです（管理者を付け外しした人は、いったんログアウトされます）。' : '新しくログインする人（一般部員から変えた人）には、最初の暗証番号をまとめて発行して、次の画面に出します。一般部員に戻した人はログインできなくなります。') + '自分自身はここでは変えられません。</p>' +
      '<ul class="pm-list">' + sorted.map((m) => '<li class="pm-top"><span><b>' + esc(m.name) + '</b><small>' + esc(m.grade || '') + (m.player ? '・' + esc(m.position || m.group || '') : '・' + esc(m.clubRole)) + (m.perm !== 'admin' && m.perm !== 'member' ? (!m.player && PERM[m.perm] === m.clubRole ? '' : '・' + esc(PERM[m.perm])) + '（名簿の役割）' : '') + '</small></span>' +
        '<select name="p_' + m.id + '" data-cur="' + (m.perm === 'admin' ? 'admin' : 'member') + '" aria-label="' + esc(m.name) + 'を管理者にするか"' + (m.id === me().id ? ' disabled' : '') + '>' +
        ['member', 'admin'].map((r) => '<option value="' + r + '"' + ((m.perm === 'admin' ? 'admin' : 'member') === r ? ' selected' : '') + '>' + (r === 'admin' ? '管理者' : '管理者でない') + '</option>').join('') + '</select></li>').join('') + '</ul>' +
      '<p class="form-err" hidden></p><div class="actions sticky"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">変更を保存</button></div></form>', { wide: true });
  }
  async function openTrash() {
    openSheet('取り消した記録', '<p class="empty small">読み込み中…</p>');
    try {
      const r = await api('trash', {});
      const mine = me();
      openSheet('取り消した記録',
        '<p class="lead-line small">「実施した」を取り消した記録です（新しい順・最大200件）。まちがえて取り消したものは「戻す」で元に戻せます。' + (mine.perm === 'manager' ? 'マネージャーは自分が取り消したものだけ戻せます。' : '') + '</p>' +
        (r.trash.length ? '<ul class="exlist">' + r.trash.map((x) => '<li><span class="ex-d">' + mdw(x.date) + '</span><span class="ex-r"><b>' + esc(x.name) + '</b><small>' + esc(x.removedByName) + 'が ' + esc(x.removedAt.slice(5, 16).replace('-', '/')) + ' に取り消し</small></span>' +
          ((mine.perm === 'admin' || x.removedBy === mine.id) ? '<button class="btn small" data-act="trash-restore" data-id="' + x.id + '">戻す</button>' : '<span></span>') + '</li>').join('') + '</ul>' : '<p class="empty small">取り消した記録はありません。</p>'));
    } catch (e) { openSheet('取り消した記録', '<p class="form-err">' + esc(e.message) + '</p>'); }
  }
  function openPinRequest() {
    // 全員ログイン版：ログイン画面で選んだ名前で頼む（名前の一覧は出さない。C-001）
    if (loginAll()) {
      const ppl = (S.data && S.data.people) || [], sel = ppl.find((x) => x.id === S.loginId);
      if (!sel) return;
      if (ppl.filter((x) => x.admin).length <= 1) {
        openSheet('暗証番号を忘れたとき', '<p class="lead-line small">管理者が ' + esc(sel.name) + ' さん1人だけなので、アプリからは頼めません。</p>' +
          '<p class="hint">部のスプレッドシート（KURFC 筋トレ管理アプリ（データ））のメニュー<b>「筋トレ管理」→「管理者を登録／暗証番号を出し直す」</b>で、新しい暗証番号を出してください。</p>' +
          '<div class="actions"><button class="btn primary" data-act="sheet-close">閉じる</button></div>');
        return;
      }
      openSheet('暗証番号を忘れたとき',
        '<form data-form="pinreq" class="form"><input type="hidden" name="memberId" value="' + esc(sel.id) + '"><p class="lead-line small"><b>' + esc(sel.name) + '</b> さんの暗証番号の出し直しを、ほかの管理者に頼みます。新しい暗証番号を出してもらったら、直接教えてもらってください。</p>' +
        '<p class="form-err" hidden></p><div class="actions"><button type="button" class="btn" data-act="sheet-close">戻る</button><button class="btn primary" type="submit">依頼を送る</button></div></form>');
      return;
    }
    const staff = (S.data && S.data.staff) || [];
    openSheet('暗証番号を忘れたとき',
      '<form data-form="pinreq" class="form"><p class="lead-line small">管理者に、暗証番号の出し直しを頼みます。新しい暗証番号を出してもらったら、直接教えてもらってください。</p>' +
      '<label>名前<select name="memberId" required><option value="">選んでください</option>' + staff.map((x) => '<option value="' + x.id + '">' + esc(x.name) + '（' + permLabel(memberById(x.id) || x) + '）</option>').join('') + '</select></label>' +
      '<p class="form-err" hidden></p><div class="actions"><button type="button" class="btn" data-act="' + (loginAll() ? 'sheet-close' : 'login') + '">戻る</button><button class="btn primary" type="submit">依頼を送る</button></div></form>');
  }

