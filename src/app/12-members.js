  // ===== src/app/12-members.js：部員・部員のページ・免除・免除の申し込み =====
  // ---------- 部員 ----------
  function vMembers() {
    const d = S.data, mo = L.monthRange(d.today);
    const st = periodStats(d, S.idx, mo.from, mo.to, d.today);
    const cnt = {};
    st.rows.forEach((r) => { cnt[r.id] = r; });
    const act = d.members.filter((m) => m.active);
    const row = (m) => {
      const r = cnt[m.id];
      return '<li><a href="#member/' + m.id + '">' +
        '<span class="rec-pos g-' + (m.player && !m.extra ? (m.group || 'X') : 'X') + '">' + (m.player && !m.extra ? esc(m.position || m.group || '－') : 'MG') + '</span>' +
        '<span class="mrow-n">' + (iconsOn() ? '<b class="has-av">' + avatar(m, 'av-xs') + esc(m.name) + '</b>' : '<b>' + esc(m.name) + '</b>') + '<small>' + (m.grade ? esc(m.grade) + '・' : '') + (m.player && !m.extra ? posText(m) + '・' + MODE[m.mode] : esc(m.clubRole) + (m.extra ? '・動画の特例' : '')) +
        (m.perm !== 'member' && (m.player || m.clubRole !== permLabel(m)) ? '<span class="chip role">' + permLabel(m) + '</span>' : '') + '</small></span>' +
        (m.player ? '<span class="mrow-c">今月<span class="num">' + (r ? r.done : 0) + '</span>回</span>' : '<span class="mrow-c"></span>') + '</a></li>';
    };
    let h = '';
    const bodyBtn = can('body') ? '<button class="btn" data-act="body-bulk">' + icon('scale') + '体重をまとめて入れる</button>' : ''; // 2.33.0：いちばん下から上に移した
    if (bodyBtn && !can('admin')) h += '<div class="toolbar">' + bodyBtn + '</div>';
    if (can('admin')) {
      h += '<div class="toolbar"><button class="btn primary" data-act="bulk-open">まとめて編集</button>' +
        '<button class="btn" data-act="member-new">' + icon('plus') + '部員を追加</button>' +
        '<button class="btn" data-act="member-import">一覧を貼り付け</button>' +
        '<button class="btn" data-act="promote-open">進級（学年を上げる）</button>' + bodyBtn + '</div>' +
        '<p class="note is-top">名簿は会計アプリと共通です。学年・在籍・ポジションはどちらで変えても両方に反映されます。名前の変更と「財務」は会計アプリで行ってください。</p>';
    }
    // 自分をいちばん上に（2.32.0）
    const selfM = (() => { const id = loginAll() ? (me() && me().perm !== 'guest' ? me().id : '') : PREF.self; const x = id && memberById(id); return x && x.active ? x : null; })();
    if (selfM) h += '<section class="block self-block"><div class="block-h"><h2>自分</h2></div><ul class="mlist">' + row(selfM) + '</ul></section>';
    const groups = [['FW', 'FW（フォワード）'], ['BK', 'BK（バックス）'], ['', 'ポジション未設定']];
    groups.forEach((g) => {
      const list = sortMembers(act.filter((m) => m.player && !m.extra && (m.group || '') === g[0]));
      if (!list.length && !g[0]) return;
      h += '<section class="block"><div class="block-h"><h2>' + g[1] + '</h2><span class="count">' + list.length + '人</span></div>' +
        (list.length ? '<ul class="mlist">' + list.map(row).join('') + '</ul>' : '<p class="empty">まだいません。</p>') + '</section>';
    });
    const staff = act.filter((m) => !m.player || m.extra).sort((a, b) => a.sort - b.sort);
    if (staff.length) h += '<section class="block"><div class="block-h"><h2>マネージャーなど</h2><span class="count">' + staff.length + '人</span></div><ul class="mlist">' + staff.map(row).join('') + '</ul></section>';
    const gone = d.members.filter((m) => !m.active).sort((a, b) => a.sort - b.sort);
    if (can('admin') && gone.length) h += '<details class="block gone-box"><summary><h2>在籍していない部員</h2><span class="count">' + gone.length + '人</span></summary><ul class="mlist gone">' + gone.map(row).join('') + '</ul></details>';
    h += bodyOverview();
    h += '<p class="note">「メニュー参加」は主将・副主将のメニューに沿って取り組む人、「自主トレ」は自分でメニューを決める人です。変えたいときは管理者に伝えてください。</p>';
    return h;
  }

  function vMember(id) {
    const d = S.data, m = memberById(id), today = d.today;
    if (!m) return '<p class="empty">この部員は見つかりません。</p>';
    if (!S.memberMonth) S.memberMonth = L.monthRange(today).from;
    const mo = L.monthRange(S.memberMonth), wk = L.weekRange(today), tm = L.monthRange(today);
    const sw = L.memberStats(S.idx, m, wk.from, wk.to, today);
    const sm = L.memberStats(S.idx, m, tm.from, tm.to, today);
    const g = goal();
    const streak = m.player ? L.streakWeeks(S.idx, m, today, d.range.from, g) : 0;
    const wc = L.weekCount(S.idx, m, wk.from), wn = L.weekNeed(S.idx, m, wk.from, g);
    const pos = posOf(m.position);
    let h = '<div class="profile"><a class="ibtn back" href="#members" data-act="go-back" aria-label="戻る">' + icon('back') + '</a>' +
      '<div class="profile-j">' + jersey({ num: pos ? pos.numbers[0] : '', name: m.name.split(/\s+/)[0] }) + '</div>' +
      '<div class="profile-t"><h1>' + (iconsOn() ? avatar(m, 'av-md') : '') + esc(m.name) + '</h1>' +
      '<p class="profile-pos">' + (m.player && !m.extra ? (pos ? '<b>' + esc(pos.code) + '</b>' + esc(pos.name) : '<b>' + esc(m.group || '－') + '</b>ポジション未設定') + (m.subs && m.subs.length ? '<span>サブ ' + m.subs.map(esc).join('・') + '</span>' : '') : '<b>' + esc(m.clubRole) + '</b>') + '</p>' +
      '<div class="chips">' + (m.grade ? '<span class="chip">' + esc(m.grade) + '</span>' : '') + (m.player && !m.extra ? '<span class="chip mode-' + m.mode + '">' + MODE[m.mode] + '</span>' : '') + (m.extra ? '<span class="chip extra">動画の特例</span>' : '') + titleTag(m.id) +
      (m.perm !== 'member' && (m.player || m.clubRole !== permLabel(m)) ? '<span class="chip role">' + permLabel(m) + '</span>' : '') + ((m.clubRole === '主将' || m.clubRole === '副主将') && m.clubRole !== permLabel(m) ? '<span class="chip">' + esc(m.clubRole) + '</span>' : '') + (!m.active ? '<span class="chip">在籍なし</span>' : '') + '</div></div>' +
      (can('admin') ? '<button class="btn small" data-act="member-edit" data-id="' + m.id + '">編集</button>' : '') + '</div>';
    if (iconsOn() && me() && me().perm !== 'guest') {
      // 免除は、いちばん下の「免除」にもあるが、休む人がすぐ見つけられるように上にも出す（2.33.0）
      if (me().id === m.id) h += '<div class="toolbar icon-bar"><button class="btn small" data-act="icon-edit">' + avatar(m, 'av-xs') + (m.ic ? 'アイコンを変える' : 'アイコンを決める') + '</button>' +
        (loginAll() && m.player && !m.extra ? (can('record') ? '<button class="btn small ex-top" data-act="exempt-new" data-id="' + m.id + '">' + icon('plus') + '免除を追加</button>' : '<button class="btn small ex-top" data-act="exreq-new">' + icon('plus') + '免除を申し込む</button>') : '') + '</div>';
      else if (m.ic && (can('admin') || me().perm === 'manager')) h += '<div class="toolbar icon-bar"><button class="btn small" data-act="icon-reset" data-id="' + m.id + '">アイコンを元に戻す</button></div>';
    }
    if (!m.player) return h + '<p class="empty">選手ではないため、筋トレの記録はありません。</p>';
    const ms = milestoneOf(m);
    if (ms) h += '<section class="mile-card"><div class="mile-n"><span class="num">' + ms.n + '</span><small>回</small></div><div class="mile-t"><b>通算' + ms.n + '回 達成</b><small>' + mdw(ms.date) + '・これまでの「実施した」が' + ms.n + '回になりました</small>' +
      stampBar(m.id, ms.key, { small: true }) + '</div></section>';
    h += '<div class="tiles">' +
      (wn.need === 0
        ? '<div class="tile"><div class="tile-k">今週</div><div class="tile-v"><span class="num">' + sw.done + '</span>回</div><div class="tile-s">' + (wn.extra ? '週の目標はありません（動画の特例）' : wn.pre ? '週の目標は' + mdw(S.idx.goalFrom) + 'の週から' : '今週は免除') + '</div></div>'
        : '<div class="tile' + (wc >= wn.need ? ' t-ok' : '') + '"><div class="tile-k">今週</div><div class="tile-v"><span class="num">' + sw.done + '</span>回<small>/' + wn.need + '</small></div>' +
          '<div class="tile-s">' + (wc >= wn.need ? '週' + wn.need + '回 達成' : 'あと' + (wn.need - wc) + '回') + (wn.ex ? '（免除' + wn.ex + '日）' : '') + '</div>' +
          '<div class="tile-s cmp">' + vsLastWeek(wc, lastWeekSoFar(m, today)) + '</div></div>') +
      '<div class="tile"><div class="tile-k">今月</div><div class="tile-v"><span class="num">' + sm.done + '</span>回</div></div>' +
      '<div class="tile"><div class="tile-k">今月の実施率</div><div class="tile-v">' + (sm.rate === null ? '<span class="dash">－</span>' : '<span class="num">' + Math.round(sm.rate * 100) + '</span>%') + '</div>' +
      '<div class="tile-s">' + (sm.rate === null ? (m.mode === 'self' ? '自主トレは回数で見ます' : 'まだ対象日がありません') : sm.doneT + '/' + sm.targetDays + '日') + '</div></div>' +
      (m.extra ? '<div class="tile"><div class="tile-k">通算</div><div class="tile-v"><span class="num">' + ((S.data.life && S.data.life[m.id] && S.data.life[m.id][0]) || 0) + '</span>回</div></div></div>'
        : '<div class="tile"><div class="tile-k">週' + g + '回の連続達成</div><div class="tile-v"><span class="num">' + streak + '</span>週</div></div></div>');
    // 3つに分けて見せる：記録（カレンダー・履歴・免除）／実績（自己ベスト・称号・応援）／体（体重）
    // やった種目（任意のトレーニング内容）は、本人と幹部にだけタブを出す
    const tabs = [['rec', '記録']].concat(loginAll() && wkCanSee(m.id) ? [['wk', 'やった種目']] : [], [['best', '実績'], ['body', 'MAX・体重']]);
    const tab = tabs.some((x) => x[0] === S.memberTab) ? S.memberTab : 'rec';
    h += '<div class="fbar"><div class="seg wide3' + (tabs.length > 3 ? ' wide4' : '') + '" role="group" aria-label="表示">' + tabs.map((x) =>
      '<button data-act="member-tab" data-v="' + x[0] + '" aria-pressed="' + (tab === x[0]) + '">' + x[1] + '</button>').join('') + '</div></div>';
    if (tab === 'wk') return h + wkBlock(m);
    if (tab === 'best') {
      const pers = personalOf(m);
      return h + bestsBlock(m, pers) + badgesBlock(m, pers) + cheerBlock(m);
    }
    if (tab === 'body') return h + ((maxBlock(m) + bodyBlock(m)) || emptyState('list', 'マックスと体重の記録はまだありません', '測定した値を入れると、ここに出ます。'));
    const atNow = mo.from === tm.from;
    // カレンダーを先に、その月の動画は下に（動画の一覧があとから読み込まれても、カレンダーが動かないように）
    h += '<section class="block"><div class="mcal-nav"><button class="ibtn" data-act="mmonth" data-v="-1" aria-label="前の月">' + icon('back') + '</button>' +
      '<b>' + ymLabel(mo.from) + '</b><button class="ibtn" data-act="mmonth" data-v="1" aria-label="次の月"' + (atNow ? ' disabled' : '') + '>' + icon('next') + '</button></div>' +
      '<div class="mcal"><div class="mcal-w">' + ['月', '火', '水', '木', '金', '土', '日'].map((w) => '<span>' + w + '</span>').join('') + '</div><div class="mcal-g">';
    const lead = (L.dow(mo.from) + 6) % 7;
    for (let i = 0; i < lead; i++) h += '<span class="mday blank"></span>';
    const hist = [], cmap = clipDayMap(m.id, mo);
    // 2.30.0：自分のページ（選手）は、日を押すとその日のこと（動画・やったメニューを入れる）。やったメニューを入れた日には印
    const myCal = loginAll() && !!me() && me().id === m.id && !!mePlayer();
    if (myCal && S.wk[m.id] === undefined && !S.wkErr[m.id]) loadWk(m.id).then(() => { if (S.route.name === 'member') renderBg(); });
    L.dateList(mo.from, mo.to).forEach((dt) => {
      const st = L.cellState(S.idx, m, dt, today);
      const menus = (S.idx.menusByDate[dt] || []).filter((w) => w.targets.indexOf(m.id) >= 0);
      const cl = cmap[dt], hasWk = myCal && !!wkOf(m.id, dt), cls = 'mday s-' + st + (dt === today ? ' today' : '') + (cl ? ' has-clip' : '') + (hasWk ? ' has-wk' : '') + (myCal && dt <= today ? ' my-day' : '');
      const inner = '<span class="mday-n">' + +dt.slice(8, 10) + '</span><span class="mday-m" aria-hidden="true">' + CELL[st][0] + '</span><span class="sr">' + cellOf(st)[1] + (hasWk ? '・やったメニューあり' : '') + '</span>' + (hasWk ? '<i class="mday-wk" aria-hidden="true"></i>' : '');
      // その日の動画があれば、押すと開く（動画は3か月で消えるので、それより前の日は出ない）
      h += myCal && dt <= today ? '<button type="button" class="' + cls + '" data-act="my-day" data-d="' + dt + '" aria-label="' + mdw(dt) + '：' + cellOf(st)[1] + (hasWk ? '・やったメニューあり' : '') + '。動画とやったメニュー">' + inner + (cl ? '<i class="mday-cam" aria-hidden="true"></i>' : '') + '</button>'
        : cl ? '<button type="button" class="' + cls + '" data-act="clip-open" data-id="' + cl.id + '" aria-label="' + mdw(dt) + '：' + cellOf(st)[1] + '。動画を見る">' + inner + '<i class="mday-cam" aria-hidden="true"></i></button>'
        : '<span class="' + cls + '">' + inner + '</span>';
      const r = L.getRec(S.idx, m.id, dt) || (st === 'pre' ? S.idx.pre[m.id + '|' + dt] : null);
      if (r || st === 'not' || st === 'today' || cl) hist.push({ dt: dt, st: st, r: r, menus: menus, clip: cl });
    });
    h += '</div></div>' + legend() + (myCal ? '<p class="note mcal-tip">日付を押すと、その日の動画を見たり、<b>やったメニュー</b>を入れたりできます（' + WK_PAST + '日前まで）。<span class="wk-dot-l"><i class="mday-wk" aria-hidden="true"></i>＝やったメニューを入れた日</span></p>' : '') + '</section>';
    // 履歴はカレンダーと同じ中身なので、押したら開く（だれが記録したか・その日のメニュー名を見たいとき用）
    if (!hist.length) return h + memberClips(m.id, mo) + exemptBlock(m);
    h += '<section class="block"><details class="goal-more hist-box"><summary>' + ymLabel(mo.from) + 'の履歴を見る（' + hist.length + '件）</summary>';
    h += '<ul class="hist">' + hist.reverse().map((x) =>
      '<li>' + cellHtml(x.st) + '<span class="hist-d">' + mdw(x.dt) + '</span>' +
      '<span class="hist-t">' + cellOf(x.st)[1] + (x.menus.length ? '<small>' + x.menus.map((w) => esc(w.title)).join('、') + '</small>' : '') + '</span>' +
      (x.clip ? '<button class="textbtn hist-v" data-act="clip-open" data-id="' + x.clip.id + '">' + icon('cam') + '動画</button>' : x.r && x.r.by ? '<span class="hist-b">記録：' + esc(nameOf(x.r.by)) + '</span>' : '') + '</li>').join('') + '</ul></details>';
    return h + '</section>' + memberClips(m.id, mo) + exemptBlock(m);
  }

  // ---------- 部員ページ：自己ベスト・称号・体組成・応援 ----------
  async function loadHistory(id) {
    if (S.hist[id] && (S.hist[id].loading || Date.now() - S.hist[id].at < 120000)) return;
    S.hist[id] = Object.assign(S.hist[id] || {}, { loading: true });
    try {
      const r = await api('memberHistory', { memberId: id });
      S.hist[id] = { at: Date.now(), records: r.records, exempts: r.exempts, xb: r.xb || null };
    } catch (e) { if (e && e.code === 'relogin') { delete S.hist[id]; return; } S.hist[id] = { at: Date.now(), err: e.message }; } // relogin：待っている間にログインが変わった（2.32.0-t20）
    if (S.route.name === 'member' && S.route.arg === id) renderBg();
  }
  function personalOf(m) {
    const h = S.hist[m.id];
    if (!h || !h.records) return null;
    const ix = L.buildIndex({ records: h.records, exempts: h.exempts, goalHist: S.data.goalHist });
    return L.personal(ix, m, S.data.today, goal(), L.badgeExtra(S.data.maxes, S.data.body, h.xb, m.id)); // 2.32.0：マックス・やったメニュー・応援などの称号も
  }
  function bestsBlock(m, p) {
    if (!p) return '<section class="block"><div class="block-h"><h2>自己ベスト</h2></div><p class="empty small">' + (S.hist[m.id] && S.hist[m.id].err ? esc(S.hist[m.id].err) : '読み込み中…') + '</p></section>';
    if (!p.total) return '';
    const ym = (k) => +k.slice(0, 4) + '年' + +k.slice(5, 7) + '月';
    return '<section class="block"><div class="block-h"><h2>自己ベスト</h2><span class="count">' + (p.first ? p.first.slice(0, 4) + '/' + md(p.first) + 'から' : '') + '</span></div>' +
      '<div class="bests">' +
      '<div class="best"><span class="best-k">通算</span><span class="best-v"><b class="num">' + p.total + '</b>回</span></div>' +
      '<div class="best"><span class="best-k">いちばん長い連続</span><span class="best-v"><b class="num">' + p.streakMax + '</b>週</span><small>週' + goal() + '回を続けた週数' + (p.streakNow ? '・いま' + p.streakNow + '週' : '') + '</small></div>' +
      '<div class="best"><span class="best-k">いちばん多い月</span><span class="best-v"><b class="num">' + p.bestMonth.count + '</b>回</span><small>' + ym(p.bestMonth.month) + '</small></div>' +
      '<div class="best"><span class="best-k">いちばん多い週</span><span class="best-v"><b class="num">' + p.bestWeek.count + '</b>回</span><small>' + mdw(p.bestWeek.from) + 'の週</small></div>' +
      '</div></section>';
  }
  /** 称号の名前と説明。取った称号は、取った週の目標回数で出す（D-007） */
  function badgeOf(p, key) {
    const g = p && p.earned[key] && p.earnedGoal && p.earnedGoal[key];
    return L.badgeList(g || goal()).find((x) => x.key === key);
  }
  // 2.32.0：称号の種類（すべての称号を種類ごとに並べる）
  const BADGE_CATS = [['count', '回数・連続'], ['time', '時間帯・曜日'], ['max', 'マックス'], ['wk', 'やったメニュー'], ['cheer', '応援'], ['hidden', '隠し称号']];
  function badgesBlock(m, p) {
    if (!p) return '';
    const list = L.badgeList(goal()).map((b) => Object.assign({}, b, badgeOf(p, b.key), { cat: b.cat, hidden: b.hidden }));
    const got = list.filter((b) => p.earned[b.key]);
    // 次の称号：まだ取っていない（隠し称号は除く）うち、いちばん近いもの3つ。「あと何回」のバーつき
    const next = list.filter((b) => !p.earned[b.key] && !b.hidden && p.prog && p.prog[b.key] && p.prog[b.key][1] > 0)
      .map((b) => ({ b: b, r: Math.min(1, p.prog[b.key][0] / p.prog[b.key][1]) }))
      .sort((a, b) => b.r - a.r || p.prog[a.b.key][1] - p.prog[b.b.key][1]).slice(0, 3);
    let h = '<section class="block"><div class="block-h"><h2>称号</h2><span class="count">' + got.length + '/' + list.length + '</span></div>';
    const tile = (b, on) => '<li class="badge' + (on ? ' on' : '') + (b.hidden && !on ? ' secret' : '') + '"><button data-act="badge-open" data-id="' + m.id + '" data-k="' + b.key + '">' + medal(b.key, !on, b.hidden && !on) + '<b>' + (b.hidden && !on ? '？？？' : esc(b.name)) + '</b>' +
      '<small>' + (on ? p.earned[b.key].slice(0, 4) + '/' + md(p.earned[b.key]) : 'まだ') + '</small></button></li>';
    if (got.length) h += '<ul class="badges">' + got.sort((a, b) => (p.earned[a.key] < p.earned[b.key] ? 1 : -1)).map((b) => tile(b, true)).join('') + '</ul>';
    if (next.length) {
      h += '<div class="badge-next"><h3>次の称号</h3><ul>' + next.map((x) => {
        const pr = p.prog[x.b.key], left = Math.max(0, pr[1] - pr[0]);
        return '<li><button data-act="badge-open" data-id="' + m.id + '" data-k="' + x.b.key + '">' + medal(x.b.key, true) + '<span class="bn-t"><b>' + esc(x.b.name) + '</b>' +
          '<span class="bn-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + pr[1] + '" aria-valuenow="' + Math.min(pr[0], pr[1]) + '"><i style="width:' + Math.round(x.r * 100) + '%"></i></span>' +
          '<small>' + progLabel(x.b.key, pr, left) + '</small></span></button></li>';
      }).join('') + '</ul></div>';
    }
    h += '<details class="badge-all"><summary>すべての称号（' + list.length + '）</summary>' + BADGE_CATS.map((c) => {
      const xs = list.filter((b) => b.cat === c[0]);
      return xs.length ? '<h3>' + c[1] + '<span>' + xs.filter((b) => p.earned[b.key]).length + '/' + xs.length + '</span></h3><ul class="badges">' + xs.map((b) => tile(b, !!p.earned[b.key])).join('') + '</ul>' : '';
    }).join('') + '</details>';
    h += '<p class="note">' + (got.length ? 'メダルを押すと、取った日と応援スタンプが見られます。' : '「実施した」がつくと、最初の称号がもらえます。') + '</p>';
    return h + '</section>';
  }
  /** 「あと何回」の書き方（種類ごとに単位を変える） */
  function progLabel(key, pr, left) {
    if (/^bp/.test(key)) return '今 体重の' + (pr[0] / 100).toFixed(2) + '倍・あと' + ((pr[1] - pr[0]) / 100).toFixed(2) + '倍';
    if (/^b3/.test(key)) return '今 ' + pr[0] + 'kg・あと' + left + 'kg';
    if (/^s\d/.test(key)) return '今 ' + pr[0] + '週連続・あと' + left + '週';
    if (/^m\d/.test(key)) return '今月 ' + pr[0] + '回・あと' + left + '回';
    if (key === 'w5') return '今週 ' + pr[0] + '回・あと' + left + '回';
    if (/^wk/.test(key)) return pr[0] + '日分・あと' + left + '日';
    if (key === 'am10') return pr[0] + '本・あと' + left + '本';
    return pr[0] + '回・あと' + left + '回';
  }
  /** 名前の横に出す、いちばん新しい称号（2.32.0。サーバーが1時間ごとに数え直す：2.33.0-t2） */
  function titleTag(id) {
    const k = S.data && S.data.titles && S.data.titles[id];
    const b = k && L.badgeList(goal()).find((x) => x.key === k);
    return b ? '<span class="ttag" title="いちばん新しい称号">' + medal(k, false) + esc(b.name) + '</span>' : '';
  }
  function openBadge(memberId, key) {
    const m = memberById(memberId), p = m && personalOf(m);
    const b = badgeOf(p, key);
    if (!m || !b) return;
    const on = !!(p && p.earned[key]), sec = !on && L.badgeList(goal()).some((x) => x.key === key && x.hidden);
    openSheet('称号：' + (sec ? '？？？' : b.name), '<div class="badge-detail">' + medal(key, !on, sec) + '<p class="bd-d">' + (sec ? '隠し称号です。取ると中身がわかります。' : esc(b.desc)) + '</p>' +
      (on ? '<p class="bd-w">' + esc(m.name) + ' さんが ' + p.earned[key].slice(0, 4) + '/' + mdw(p.earned[key]) + ' に取りました</p>' + stampBar(m.id, 'b:' + key) : '<p class="bd-w">まだ取っていません</p>') + '</div>');
  }
  /** 称号のメダル。中の文字（数字か短いことば）と、むずかしさで色（銅・銀・金・プラチナ）。secret：隠し称号のまだの分（？） */
  const MEDAL_FACE = { first: '1st', goal1: '✓', pm: '皆', back: '再', w5: '5', we10: '土日', am10: '朝', pr: 'PR', ton10: '10t', d7: '7日', night: '夜', ny: '元', xmas: '聖' };
  const MEDAL_CAP = { s: '週連続', t: '通算', m: '月', bp: 'ベンチ', b: 'BIG3', wk: '記録', cs: '送った', cg: 'もらった' };
  function medalTier(key) {
    const k = key.replace(/^([a-z]+)(\d*)$/, '$1'), n = +key.replace(/^\D+/, '') || 0;
    if ((k === 's' && n >= 52) || (k === 't' && n >= 500) || key === 'bp150' || key === 'b3500') return 'plat';
    if ((k === 's' && n >= 12) || (k === 't' && n >= 200) || (k === 'm' && n >= 20) || k === 'pm' || key === 'bp125' || key === 'b3400' || (k === 'wk' && n >= 50) || key === 'ton10' || ((k === 'cs' || k === 'cg') && n >= 100) || k === 'd7') return 'gold';
    if ((k === 's' && n >= 8) || (k === 't' && n >= 50) || (k === 'm' && n >= 15) || k === 'w5' || k === 'back' || key === 'bp100' || key === 'b3300' || (k === 'wk' && n >= 10) || ((k === 'cs' || k === 'cg') && n >= 50) || k === 'am10' || k === 'we10' || k === 'night' || k === 'ny' || k === 'xmas') return 'silver';
    return 'bronze';
  }
  function medal(key, locked, secret) {
    const k = key.replace(/^([a-z]+)(\d*)$/, '$1'), n = +key.replace(/^\D+/, '') || 0;
    let face = MEDAL_FACE[key] || String(n), cap = MEDAL_FACE[key] ? '' : (MEDAL_CAP[k] || '');
    if (k === 'bp') { face = '×' + (n / 100); cap = 'ベンチ'; }
    if (k === 'b') { face = String(n).slice(1); cap = 'BIG3'; } // b3300 → 300
    if (secret) { face = '？'; cap = ''; }
    const tier = secret ? 'bronze' : medalTier(key);
    return '<span class="medal m-' + tier + (locked ? ' locked' : '') + '" aria-hidden="true"><svg viewBox="0 0 40 40"><circle class="md-r" cx="20" cy="20" r="18"/><circle class="md-f" cx="20" cy="20" r="14"/>' +
      '<text class="md-t' + (face.length > 2 ? ' long' : '') + '" x="20" y="' + (cap ? 21 : 25) + '" text-anchor="middle">' + esc(face) + '</text>' + (cap ? '<text class="md-c" x="20" y="30" text-anchor="middle">' + cap + '</text>' : '') + '</svg></span>';
  }
  function cheerBlock(m) {
    const list = cheersFor(m.id);
    if (!list.length) return '';
    const sum = stampSum(list);
    return '<section class="block"><div class="block-h"><h2>届いた応援</h2><span class="count">最近' + 60 + '日</span></div>' +
      '<p class="cheer-sum">' + sum.html + '</p><ul class="cheers">' + list.slice(0, 8).map((x) =>
        '<li><span class="cheer-e">' + esc(eventLabel(x.e)) + '<small>' + fromNames([x]) + '</small></span><span class="cheer-c">' + stampSum([x]).html + '</span></li>').join('') + '</ul></section>';
  }
  // v2.11 から体重だけ（体脂肪率・筋肉量は入れない・見せない。前に入れた値はスプレッドシートに残る）
  const BODY_K = [['weight', '体重', 'kg', 3]];
  function bodyOf(id) { return (S.data.body || []).filter((b) => b[1] === id && b[3] !== null).sort((a, b) => (a[2] < b[2] ? -1 : 1)); }
  function bodyChart(list, col, unit, goalW) {
    const pts = list.filter((b) => b[col] !== null);
    if (pts.length < 2) return '';
    const W = 320, H = 110, P = 26;
    const v = pts.map((b) => b[col]).concat(goalW ? [goalW] : []), lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
    const t0 = L.parse(pts[0][2]).getTime(), t1 = L.parse(pts[pts.length - 1][2]).getTime(), ts = t1 - t0 || 1;
    const xy = pts.map((b) => [P + (L.parse(b[2]).getTime() - t0) / ts * (W - P * 2), 12 + (1 - (b[col] - lo) / span) * (H - 34)]);
    return '<svg class="bchart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(unit) + 'の変化">' +
      '<polyline points="' + xy.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '"/>' +
      xy.map((p, i) => '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3"><title>' + md(pts[i][2]) + ' ' + pts[i][col] + unit + '</title></circle>').join('') +
      '<text x="' + P + '" y="' + (H - 4) + '">' + md(pts[0][2]) + '</text><text x="' + (W - P) + '" y="' + (H - 4) + '" text-anchor="end">' + md(pts[pts.length - 1][2]) + '</text>' +
      (goalW ? (function () { const y = (12 + (1 - (goalW - lo) / span) * (H - 34)).toFixed(1); return '<line class="goal" x1="' + P + '" x2="' + (W - 6) + '" y1="' + y + '" y2="' + y + '"/><text class="goal-t" x="' + (W - 6) + '" y="' + (y - 4) + '" text-anchor="end">目標 ' + goalW + unit + '</text>'; })() : '') +
      '<text x="2" y="14" class="ax">' + hi + '</text><text x="2" y="' + (H - 22) + '" class="ax">' + lo + '</text></svg>';
  }
  /** 体重（線）と、月ごとの実施回数（棒）を同じ時間でならべる。部員ページの全期間の記録を使う */
  function bodyVsCount(m, list) {
    const h = S.hist[m.id];
    const pts = list.filter((b) => b[3] !== null);
    if (!h || !h.records || pts.length < 2) return '';
    let from = pts[0][2].slice(0, 7), to = S.data.today.slice(0, 7);
    const months = [];
    for (let k = from; k <= to; k = L.addMonths(k + '-01', 1).slice(0, 7)) months.push(k);
    while (months.length > 12) months.shift();
    if (months.length < 2) return '';
    const cnt = {}, wsum = {}, wn = {};
    h.records.forEach((r) => { if (+r[2] === 1) cnt[r[1].slice(0, 7)] = (cnt[r[1].slice(0, 7)] || 0) + 1; });
    pts.forEach((b) => { const k = b[2].slice(0, 7); wsum[k] = (wsum[k] || 0) + b[3]; wn[k] = (wn[k] || 0) + 1; });
    const W = 320, H = 130, P = 26, bw = (W - P * 2) / months.length, barW = Math.min(bw * 0.64, 22);
    const cmax = Math.max(4, ...months.map((k) => cnt[k] || 0));
    const wv = months.filter((k) => wn[k]).map((k) => wsum[k] / wn[k]);
    const lo = Math.min(...wv), hi = Math.max(...wv), span = hi - lo || 1;
    const x = (i) => P + bw * i + bw / 2;
    const wy = (v) => 14 + (1 - (v - lo) / span) * (H - 44);
    const line = months.map((k, i) => (wn[k] ? x(i).toFixed(1) + ',' + wy(wsum[k] / wn[k]).toFixed(1) : null)).filter(Boolean);
    return '<h3 class="sub3">体重と月の実施回数</h3><svg class="bchart vs" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="月ごとの実施回数（棒）と体重（線）">' +
      months.map((k, i) => { const c = cnt[k] || 0, bh = c / cmax * (H - 44); return '<rect x="' + (x(i) - barW / 2).toFixed(1) + '" y="' + (H - 22 - bh).toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="2"><title>' + +k.slice(5) + '月 ' + c + '回</title></rect>' +
        (i % Math.ceil(months.length / 6) === 0 || i === months.length - 1 ? '<text x="' + x(i).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + +k.slice(5) + '月</text>' : ''); }).join('') +
      (line.length > 1 ? '<polyline points="' + line.join(' ') + '"/>' : '') +
      line.map((pt) => '<circle cx="' + pt.split(',')[0] + '" cy="' + pt.split(',')[1] + '" r="3"/>').join('') +
      '<text x="2" y="16" class="ax">' + (Math.round(hi * 10) / 10) + 'kg</text><text x="2" y="' + (H - 26) + '" class="ax">' + (Math.round(lo * 10) / 10) + '</text>' +
      '<text x="' + (W - 2) + '" y="16" class="ax" text-anchor="end">' + cmax + '回</text></svg>' +
      '<p class="note">棒＝その月の実施回数、線＝その月に測った体重の平均。</p>';
  }
  /** 種目ごとの重さの目安（2.29.0）：ベンチプレス・スクワット・デッドリフトは ExRx の基準（18〜39歳の男性）で、最新の体重の 基本・目標・上級。
   *  ほかの種目は部で決めた体重×倍率（2.5kg きざみ）。自己ベストのカード（16-workout.js）・サーバーの「目安に届いた人」と同じ */
  function liftBlock(w) {
    if (!w) return '';
    const own = wkOwnLifts(), kg = (r) => Math.round(w * r / 2.5) * 2.5;
    return '<h3 class="sub3">重さの目安<small>体重 ' + w + 'kg のとき・1回を上げる重さ</small></h3>' +
      '<div class="lvwrap"><table class="lvtab"><thead><tr><th></th>' + L.EXRX_LV.map((x, i) => '<th' + (i === 1 ? ' class="mid"' : '') + '>' + x + '</th>').join('') + '</tr></thead><tbody>' +
      L.EXRX_LIFTS.map((n) => '<tr><th>' + n + '</th>' + L.exrxLevels(n, w).map((v, i) => '<td' + (i === 1 ? ' class="mid"' : '') + '><b class="num">' + v + '</b>kg</td>').join('') + '</tr>').join('') + '</tbody></table></div>' +
      (own.length ? '<ul class="lifts">' + own.map((x) =>
        '<li><span class="lf-n">' + esc(x.name) + '</span><span class="lf-v"><b class="num">' + kg(x.ratio) + '</b>kg</span><small>体重×' + x.ratio + '</small></li>').join('') + '</ul>' : '') +
      '<p class="note">ベンチプレス・スクワット・デッドリフトは、ExRx（18〜39歳の男性）の基準です。基本・目標・上級は、ExRx の初心者・中級・上級にあたります。' + (own.length ? 'ほかの種目は、部で決めた体重×倍率です。' : '') + '無理はせず、フォームを優先してください。</p>';
  }
  function bodyBlock(m) {
    const list = bodyOf(m.id), staff = can('body');
    if (!list.length && !staff) return '';
    let h = '<section class="block"><div class="block-h"><h2>体重</h2>' + (staff ? '<span class="bh-a"><button class="btn small" data-act="body-goal" data-id="' + m.id + '">' + icon('flag') + '目標</button><button class="btn small" data-act="body-new" data-id="' + m.id + '">' + icon('plus') + '入れる</button></span>' : '') + '</div>';
    if (!list.length) return h + (m.goalW ? '<p class="bgoal">' + icon('flag') + '<span>目標 <b class="num">' + m.goalW + '</b>kg' + (m.goalD ? '（' + md(m.goalD) + 'まで）' : '') + '</span></p>' : '') + '<p class="empty small">まだ記録がありません。測ったら入れてください（数値は部員みんなが見られます）。</p></section>';
    const last = list[list.length - 1];
    h += '<div class="bnow">' + BODY_K.map((k) => {
      const prev = list.slice(0, -1).reverse().find((b) => b[k[3]] !== null);
      const v = last[k[3]];
      if (v === null) return '';
      const d = prev ? Math.round((v - prev[k[3]]) * 10) / 10 : null;
      return '<div class="bv"><span class="best-k">' + k[1] + '</span><span class="best-v"><b class="num">' + v + '</b>' + k[2] + '</span>' +
        (d !== null ? '<small class="' + (d > 0 ? 'up' : d < 0 ? 'down' : '') + '">' + (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d) + k[2] + '</small><small>' + md(prev[2]) + 'から</small>' : '') + '</div>';
    }).join('') + '</div><p class="note is-top">' + mdw(last[2]) + ' に測定</p>';
    const latestW = (list.slice().reverse().find((b) => b[3] !== null) || [])[3] || null;
    if (m.goalW) {
      const diff = latestW !== null ? Math.round((m.goalW - latestW) * 10) / 10 : null;
      h += '<p class="bgoal">' + icon('flag') + '<span>目標 <b class="num">' + m.goalW + '</b>kg' + (m.goalD ? '（' + md(m.goalD) + 'まで）' : '') +
        (diff === null ? '' : diff === 0 ? '・<b>達成</b>' : '・あと <b class="num">' + (diff > 0 ? '+' : '−') + Math.abs(diff) + '</b>kg') + '</span></p>';
    }
    h += bodyChart(list, 3, 'kg', m.goalW || null);
    h += bodyVsCount(m, list);
    h += liftBlock(latestW);
    h += '<details class="goal-more"><summary>これまでの記録（' + list.length + '回）</summary><ul class="blist">' + list.slice().reverse().map((b) =>
      '<li><span class="ex-d">' + b[2].replace(/-/g, '/') + '</span><span>' + BODY_K.map((k) => (b[k[3]] === null ? '' : k[1] + ' ' + b[k[3]] + k[2])).filter(Boolean).join('・') + (b[6] ? '<small>' + esc(b[6]) + '</small>' : '') + '</span>' +
      (staff && (can('admin') || b[7] === me().id) ? '<button class="textbtn" data-act="body-del" data-id="' + esc(b[0]) + '">消す</button>' : '') + '</li>').join('') + '</ul></details>';
    return h + '</section>';
  }
  function bodyInputs(prefix, v) {
    return BODY_K.map((k) => '<label>' + k[1] + '<span class="opt">' + k[2] + '</span><input type="text" inputmode="decimal" name="' + prefix + k[0] + '" value="' + (v && v[k[3]] !== null && v[k[3]] !== undefined ? v[k[3]] : '') + '" autocomplete="off"></label>').join('');
  }
  function openBody(memberId) {
    const m = memberById(memberId);
    openSheet('体重（' + m.name + '）',
      '<form data-form="body1" class="form"><input type="hidden" name="memberId" value="' + esc(memberId) + '">' +
      '<label>測定日<input type="date" name="date" value="' + S.data.today + '" max="' + S.data.today + '" required></label>' +
      bodyInputs('', null) +
      '<label>メモ<span class="opt">任意・幹部だけに見える</span><input type="text" name="note" maxlength="100" placeholder="例：朝・練習前"></label>' +
      '<p class="hint">数値は部員みんなが見られます。同じ日にもう一度入れると、入れた項目だけ書きかえます（空の項目は前のまま）。</p><p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>');
  }
  function openBodyGoal(memberId) {
    const m = memberById(memberId);
    openSheet('目標体重（' + m.name + '）',
      '<form data-form="bodygoal" class="form"><input type="hidden" name="memberId" value="' + esc(memberId) + '">' +
      '<div class="two"><label>目標体重<span class="opt">kg</span><input type="text" inputmode="decimal" name="weight" value="' + (m.goalW || '') + '" autocomplete="off" placeholder="例：85"></label>' +
      '<label>期日<span class="opt">任意</span><input type="date" name="date" value="' + esc(m.goalD || '') + '"></label></div>' +
      '<p class="hint">増量・減量の目標です。体重のグラフに目標の線が引かれ、「あと何kg」が出ます。空にして保存すると外せます。数値は部員みんなが見られます。</p><p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>');
  }
  function openBodyBulk() {
    const list = sortMembers(S.data.members.filter((m) => m.active && m.player));
    openSheet('体重をまとめて入れる',
      '<form data-form="bodybulk" class="form"><label>測定日<input type="date" name="date" value="' + S.data.today + '" max="' + S.data.today + '" required data-act-change="bodybulk-date"></label>' +
      '<p class="hint">測った人だけ入れてください（空の人は保存しません）。<b>うすい数字は、その日にもう入れてある体重</b>です（直すときは上から入れてください）。数値は部員みんなが見られます。</p><p class="hint strong bb-n" hidden></p>' +
      '<div class="bulk bodyb"><div class="bulk-h"><span>名前</span><span>体重kg</span></div>' +
      list.map((m) => '<div class="bulk-r" data-id="' + m.id + '"><span class="bulk-n"><b>' + esc(m.name) + '</b><small>' + esc(m.position || m.group || '') + '</small></span>' +
        BODY_K.map((k) => '<input type="text" inputmode="decimal" name="' + k[0] + '_' + m.id + '" aria-label="' + esc(m.name) + 'の' + k[1] + '" autocomplete="off">').join('') + '</div>').join('') +
      '</div>' +
      '<div class="actions sticky"><p class="form-err" hidden role="alert"></p><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">保存</button></div></form>', { wide: true });
    bodyBulkFill($('#sheet-root form[data-form="bodybulk"]'));
  }
  /** その日にもう入れてある体重を、うすく出す（だれまで入れたかがわかるように。2.33.0） */
  function bodyBulkFill(f) {
    const on = {}, d = f.date.value;
    (S.data.body || []).forEach((b) => { if (b[2] === d && b[3] !== null) on[b[1]] = b[3]; });
    let n = 0;
    $$('.bulk-r', f).forEach((el) => { const id = el.dataset.id, v = on[id], inp = f['weight_' + id]; if (v !== undefined) n++; inp.placeholder = v === undefined ? '' : v; el.classList.toggle('has', v !== undefined); });
    const p = $('.bb-n', f), all = $$('.bulk-r', f).length;
    p.hidden = !n; p.textContent = n ? mdw(d) + 'は、もう ' + n + '人分入っています（あと ' + (all - n) + '人）' : '';
  }
  /** 部員一覧の下：体重の最新（みんなが見られる） */
  function bodyOverview() {
    const latest = {};
    (S.data.body || []).forEach((b) => { if (b[3] !== null && (!latest[b[1]] || latest[b[1]][2] < b[2])) latest[b[1]] = b; });
    const list = sortMembers(S.data.members.filter((m) => m.active && m.player && latest[m.id]));
    if (!list.length && !can('body')) return '';
    let h = '<details class="block gone-box"' + (list.length ? '' : ' open') + '><summary><h2>体重（最新）</h2><span class="count">' + list.length + '人</span></summary>';
    if (!list.length) return h + '<p class="empty small">まだ記録がありません。</p></details>';
    h += '<table class="btable"><thead><tr><th>名前</th><th>体重</th><th>測定日</th></tr></thead><tbody>' + list.map((m) => {
      const b = latest[m.id];
      return '<tr><th><a href="#member/' + m.id + '">' + esc(m.name) + '</a></th>' + BODY_K.map((k) => '<td>' + (b[k[3]] === null ? '<span class="dash">－</span>' : '<b class="num">' + b[k[3]] + '</b>') + '</td>').join('') + '<td class="bd">' + md(b[2]) + '</td></tr>';
    }).join('') + '</tbody></table></details>';
    return h;
  }

  // ---------- 免除（部員ごと・部全体のオフ） ----------
  const EX_REASONS = ['けが', '病気・体調不良', '試験', '就活・実習', '家の用事', 'その他'];
  const OFF_REASONS = ['試験期間', '合宿・遠征', '年末年始', 'オフ', 'その他'];
  function exemptBlock(m) {
    if (m.extra) return ''; // 動画の特例の人は週の目標がないので、免除もない（2.32.0）
    const d = S.data, today = d.today;
    const mine = (d.exempts || []).filter((e) => e.memberId === m.id).sort((a, b) => (a.from < b.from ? 1 : -1));
    const staff = can('record');
    // 全員ログイン版：本人のページなら、自分で申し込める（主将・副主将が認める）。決まったもの（認められた分は下の免除に出る）は、認められなかったものだけ30日出す
    const own = loginAll() && me() && me().id === m.id && m.player;
    const reqs = own ? (d.exReqs || []).filter((r) => r.m === m.id && (r.st === 'pending' || r.st === 'no' || r.st === 'revoked')).sort((a, b) => (a.at < b.at ? 1 : -1)) : []; // revoked：認めたあとに幹部が取り消した（A-008）
    if (!mine.length && !staff && !own) return '';
    let h = '<section class="block exempt-sec"><div class="block-h"><h2>免除</h2>' + (staff ? '<button class="btn small" data-act="exempt-new" data-id="' + m.id + '">' + icon('plus') + '免除を追加</button>'
      : own ? '<button class="btn small" data-act="exreq-new">' + icon('plus') + '免除を申し込む</button>' : '') + '</div>';
    if (reqs.length) h += '<ul class="exlist exreq-mine">' + reqs.map(exReqMineRow).join('') + '</ul>';
    if (!mine.length) h += reqs.length ? '' : '<p class="empty small">' + (own && !staff ? 'けが・病気・試験などで筋トレできない期間は「免除を申し込む」から。主将・副主将（または管理者）が認めると、その期間は週' + goal() + '回の判定とメニューの対象から外れます。'
      : 'けが・病気などで筋トレできない期間を登録すると、その日は週' + goal() + '回の判定とメニューの対象から外れます。') + '</p>';
    else h += '<ul class="exlist">' + mine.map((e) => exRow(e, today)).join('') + '</ul>';
    return h + '</section>';
  }
  function exRow(e, today) {
    const state = e.to < today ? '終了' : e.from > today ? '予定' : '期間中';
    const canDel = can('admin') || (can('record') && e.memberId !== 'ALL' && (e.createdBy === me().id || e.req)); // e.req：選手の申し込みを主将・副主将が認めたもの
    return '<li><span class="ex-d">' + mdw(e.from) + '〜' + mdw(e.to) + '<small class="ex-st s-' + (state === '期間中' ? 'now' : state === '予定' ? 'next' : 'past') + '">' + state + '</small></span>' +
      '<span class="ex-r">' + esc((e.reason || '免除').replace('怪我', 'けが')) + (e.note ? '<small>' + esc(e.note) + '</small>' : '') + (e.req ? '<small>本人の申し込み（' + esc(nameOf(e.createdBy)) + 'が認めた）</small>' : '') + '</span>' +
      (canDel ? '<button class="textbtn" data-act="exempt-del" data-id="' + e.id + '">取り消す</button>' : '') + '</li>';
  }
  function openExempt(memberId) {
    const team = memberId === 'ALL';
    const m = team ? null : S.data.members.find((x) => x.id === memberId);
    const today = S.data.today;
    const reasons = team ? OFF_REASONS : EX_REASONS;
    openSheet(team ? '部全体のオフ期間を追加' : '免除を追加（' + m.name + '）',
      '<form data-form="exempt" class="form"><input type="hidden" name="memberId" value="' + esc(memberId) + '">' +
      '<p class="lead-line small">' + (team ? 'この期間は全員の「週' + goal() + '回」とメニューの対象から外れます（試験期間・合宿など）。' : 'この期間は「週' + goal() + '回」の判定とメニューの対象から外れます。期間中に筋トレした日は、ふつうに実施回数に入ります。') + '</p>' +
      '<div class="two"><label>開始日<input type="date" name="from" value="' + today + '" required></label><label>終了日<input type="date" name="to" value="' + L.addDays(today, 6) + '" required></label></div>' +
      '<label>理由<select name="reason" required>' + reasons.map((r) => '<option>' + r + '</option>').join('') + '</select></label>' +
      '<label>メモ（任意）<input type="text" name="note" maxlength="100" placeholder="' + (team ? '例：前期の試験' : '例：右足首の捻挫、全治2週間') + '"></label>' +
      (team ? '' : '<p class="hint">理由とメモは、幹部（管理者・マネージャー・主将・副主将）にだけ見えます（ほかの部員の画面には「免除」とだけ出ます）。</p>') +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">登録する</button></div></form>');
  }
  function openOffs() {
    const d = S.data, today = d.today;
    const offs = (d.exempts || []).filter((e) => e.memberId === 'ALL').sort((a, b) => (a.from < b.from ? 1 : -1));
    openSheet('部全体のオフ期間',
      '<p class="lead-line small">試験期間・合宿・年末年始など、部全体で筋トレの目標をなしにする期間です。この期間は全員の「週' + goal() + '回」とメニューの対象から外れます。</p>' +
      (offs.length ? '<ul class="exlist">' + offs.map((e) => exRow(e, today)).join('') + '</ul>' : '<p class="empty small">まだ登録されていません。</p>') +
      '<div class="actions"><button class="btn" data-act="sheet-close">閉じる</button><button class="btn primary" data-act="exempt-new" data-id="ALL">' + icon('plus') + 'オフ期間を追加</button></div>');
  }

  // ---------- 免除の申し込み（全員ログイン版）：選手が自分で申し込み、主将・副主将（権限か名簿の役割）か管理者が認める ----------
  const EXREQ_ST = { pending: '申し込み中', ok: '認められました', no: '認められませんでした', canceled: '取り消しました', revoked: '取り消されました' };
  const exReqsOthers = () => (S.data.exReqs || []).filter((r) => r.st === 'pending' && !(me() && r.m === me().id));
  const exReqSpan = (r) => mdw(r.from) + (r.to !== r.from ? '〜' + mdw(r.to) : '') + '（' + L.dateList(r.from, r.to).length + '日）';
  function exReqBanner() {
    if (!loginAll() || !S.data.exJudge) return '';
    const list = exReqsOthers();
    if (!list.length) return '';
    return '<button type="button" class="banner warn" data-act="exreqs-open">' + icon('alert') + '<span>免除の申し込みが <b>' + list.length + '件</b>（' + list.map((r) => esc(memberName(r.m))).join('、') + '）</span>' + icon('next') + '</button>';
  }
  function exReqMineRow(r) {
    return '<li class="exq-' + r.st + '"><span class="ex-d">' + exReqSpan(r) + '<small class="ex-st s-' + (r.st === 'pending' ? 'next' : 'past') + '">' + EXREQ_ST[r.st] + '</small></span>' +
      '<span class="ex-r">' + esc(r.reason) + (r.note ? '<small>' + esc(r.note) + '</small>' : '') +
      (r.st === 'no' ? '<small class="exq-ans">' + (r.by ? esc(nameOf(r.by)) + '：' : '') + esc(r.ans || '理由は書かれていません') + '</small>' : '') +
      (r.st === 'revoked' ? '<small class="exq-ans">いったん認められたあと、' + (r.by ? esc(nameOf(r.by)) + 'が' : '') + '取り消しました。この期間も週' + goal() + '回に数えます</small>' : '') + '</span>' +
      (r.st === 'pending' ? '<button class="textbtn" data-act="exreq-cancel" data-id="' + r.id + '">取り消す</button>' : '') + '</li>';
  }
  function openExReqForm() {
    const today = S.data.today;
    openSheet('免除を申し込む',
      '<form data-form="exreq" class="form">' +
      '<p class="lead-line small">けが・病気・試験などで筋トレできない期間を申し込みます。主将・副主将（または管理者）が認めると、その期間は「週' + goal() + '回」の判定とメニューの対象から外れます。</p>' +
      '<div class="two"><label>開始日<input type="date" name="from" value="' + today + '" min="' + L.addDays(today, -14) + '" required></label><label>終了日<input type="date" name="to" value="' + L.addDays(today, 6) + '" min="' + L.addDays(today, -14) + '" required></label></div>' +
      '<label>理由<select name="reason" required>' + EX_REASONS.map((r) => '<option>' + r + '</option>').join('') + '</select></label>' +
      '<label>メモ（任意）<input type="text" name="note" maxlength="100" placeholder="例：右足首の捻挫、全治2週間"></label>' +
      '<p class="hint">理由とメモは、幹部（管理者・マネージャー・主将・副主将）にだけ見えます（ほかの部員には「免除」とだけ出ます）。2週間前の分まで申し込めます。</p>' +
      '<p class="form-err" hidden></p>' +
      '<div class="actions"><button type="button" class="btn" data-act="sheet-close">やめる</button><button class="btn primary" type="submit">申し込む</button></div></form>');
  }
  function openExReqs() {
    const list = exReqsOthers().sort((a, b) => (a.at < b.at ? -1 : 1));
    openSheet('免除の申し込み',
      '<p class="lead-line small">認めると、その期間は「週' + goal() + '回」の判定とメニューの対象から外れます。認めないときは、理由を書くと本人に届きます。</p>' +
      (list.length ? '<ul class="exreqs">' + list.map((r) => '<li data-id="' + r.id + '">' +
        '<div class="exq-h">' + avatarOf(r.m, 'av-sm') + '<b>' + esc(memberName(r.m)) + '</b><span class="exq-d">' + exReqSpan(r) + '</span></div>' +
        '<p class="exq-r"><b>' + esc(r.reason) + '</b>' + (r.note ? '：' + esc(r.note) : '') + '<small>申し込み ' + mdw(String(r.at).slice(0, 10)) + '</small></p>' +
        '<div class="form exq-f"><label>認めないときの理由<span class="opt">任意・本人に届きます</span><input type="text" maxlength="60" name="ans_' + r.id + '" autocomplete="off"></label></div>' +
        '<div class="actions"><button class="btn" data-act="exreq-no" data-id="' + r.id + '">認めない</button><button class="btn primary" data-act="exreq-ok" data-id="' + r.id + '">認める</button></div></li>').join('') + '</ul>'
        : '<p class="empty small">申し込みはありません。</p>') +
      '<div class="actions"><button class="btn" data-act="sheet-close">閉じる</button></div>');
  }
  /** 押すとすぐ本人に通知が行くので、2回押しで決める（2.33.0） */
  async function exReqDecide(el, ok) {
    const id = el.dataset.id, li = el.closest('li'), inp = li && li.querySelector('input[name="ans_' + id + '"]');
    if (!armTwice(el, ok ? 'もう一度押すと認める' : 'もう一度押すと認めない', ok ? '認める' : '認めない')) return;
    await armedRun(el, ok ? '認める' : '認めない', async () => {
      await api('exemptDecide', { id: id, ok: ok, answer: inp ? inp.value : '' });
      S.hist = {}; await loadState(); render();
      if (exReqsOthers().length) openExReqs(); else closeSheet();
      toast(ok ? '認めました（免除になりました）' : '認めませんでした（本人に知らせました）');
    });
  }

