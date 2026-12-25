  // ===== src/app/40-clips.js：全員ログイン版：アイコン・撮る・送る・動画の一覧と再生 =====
  // ======================= setlog（v3・テスト環境だけ）：全員ログイン・アプリの中で撮る2秒の動画 =======================
  const gated = () => installGateOn() || !!(S.data && (S.data.locked || S.data.needLogin));
  const loginAll = () => !!(S.data && (S.data.loginAll || S.data.needLogin));
  /** その日、その人の動画（取り消されていない・まだ消えていない）があるか。あれば「実施した」は動画でついたもの（外すのは動画の取り消しから） */
  // state の動画は最近7日分。それより前の日は、サーバーが付けた印（clipDays：動画でついた「実施した」がある部員と日）で見る（2.31.1）
  const liveClip = (mid, date) => loginAll() && (date < clipWin() ? (S.data.clipDays || []).indexOf(mid + '|' + date) >= 0
    : (S.data.clips || []).some((c) => c.m === mid && c.d === date && c.st === 'ok' && !c.gone && !c.local));
  const mePlayer = () => { const m = me(); if (!m || !S.data.members) return null; const x = S.data.members.find((y) => y.id === m.id); return x && x.player && x.active ? x : null; };

  // ---------- アイコン（一人一人が決める。絵文字と背景の色、または写真） ----------
  // 部員の ic：「e:色:絵文字」か「p:版」。写真は op icons でまとめて取り、端末に版ごとにしまう（localStorage の icons）
  const ICON_COLORS = ['#8c1d2f', '#1b1b1b', '#1f3a68', '#2b7bb9', '#1f7a4d', '#b8860b', '#c2185b', '#6b7280'];
  const ICON_EMOJIS = ['🔥', '💪', '🏉', '⚡', '🌟', '😎', '🦁', '🐯', '🐻', '🐺', '🦍', '🦅', '🐉', '🦈', '🐗', '🐂', '🥩', '🍙', '👊', '🛡️', '⚔️', '🎯', '🚀', '👑', '💯', '🌊', '🌸', '🍀', '☀️', '🌙', '🎸', '🐶'];
  S.icons = store.get('icons', {});
  // 写真のデータ（base64）は形を確かめてから画面に入れる（細工した文字で画面の中にスクリプトを入れられないように）
  const b64ok = (s) => typeof s === 'string' && s.length > 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(s);
  let iconWant = null;
  const iconsOn = () => !!(S.data && S.data.loginAll);
  function iconPhoto(m) {
    const c = S.icons[m.id];
    if (c && c.v === m.ic) return b64ok(c.d) ? c.d : '';
    if (!iconWant) { iconWant = new Set(); setTimeout(fetchIcons, 0); }
    iconWant.add(m.id);
    return '';
  }
  async function fetchIcons() {
    const ids = [...(iconWant || [])]; iconWant = null;
    if (!ids.length) return;
    try {
      const r = await api('icons', { ids: ids });
      ids.forEach((id) => { const m = memberById(id); const d = r.icons && r.icons[id]; S.icons[id] = { v: (r.vers && r.vers[id]) || (m && m.ic) || '', d: b64ok(d) ? d : '' }; });
      saveIcons();
      if (!$('#cam-root .cam')) render();
    } catch (e) { /* 次に開いたときにもう一度 */ }
  }
  function saveIcons() {
    const keep = {};
    (S.data.members || []).forEach((m) => { if (m.ic && m.ic.slice(0, 2) === 'p:' && S.icons[m.id] && S.icons[m.id].v === m.ic) keep[m.id] = S.icons[m.id]; });
    S.icons = keep;
    store.set('icons', keep);
  }
  const iconInitial = (name) => Array.from(String(name || '').trim())[0] || '？';
  /** 部員のアイコン。cls：av-xs（20px）・av-sm（28px）・av-md（36px）・av-lg（72px）・av-badge（ジャージの上） */
  function avatar(m, cls) {
    if (!m || !iconsOn()) return '';
    const c = 'av' + (cls ? ' ' + cls : ''), ic = m.ic || '';
    if (ic.slice(0, 2) === 'p:') {
      const d = iconPhoto(m);
      if (b64ok(d)) return '<img class="' + c + '" src="data:image/jpeg;base64,' + d + '" alt="" loading="lazy" decoding="async">';
    }
    if (ic.slice(0, 2) === 'e:') {
      const i = ic.indexOf(':', 2), col = ic.slice(2, i), em = ic.slice(i + 1);
      if (ICON_COLORS.indexOf(col) >= 0) return '<span class="' + c + ' av-e" style="--av:' + col + '" aria-hidden="true">' + esc(em) + '</span>';
    }
    return '<span class="' + c + ' av-i" aria-hidden="true">' + esc(iconInitial(m.name)) + '</span>';
  }
  const avatarOf = (id, cls) => avatar(memberById(id), cls);
  // 自分のアイコンを決めるシート
  function iconEditInit(m) {
    const ic = m.ic || '', isE = ic.slice(0, 2) === 'e:', i = isE ? ic.indexOf(':', 2) : -1;
    S.iced = { kind: ic.slice(0, 2) === 'p:' ? 'p' : 'e', emoji: isE ? ic.slice(i + 1) : '🔥', color: isE ? ic.slice(2, i) : ICON_COLORS[0], img: null, zoom: 1, x: 0, y: 0, had: !!ic };
  }
  function openIconEditor() {
    const m = me() && memberById(me().id);
    if (!m) return;
    iconEditInit(m);
    openSheet('自分のアイコン', iconEditorHtml());
    iconEditorWire();
  }
  /** アイコンを決める画面が入っている所（ふだんはシート、はじめの設定では紹介の枠） */
  const iceRoot = () => (SETUP ? $('#guide-root .setup-b') : $('#sheet-root .sheet-b'));
  function iconEditorHtml() {
    const E = S.iced, m = memberById(me().id);
    const prev = E.kind === 'e' ? '<span class="av av-xl av-e" style="--av:' + E.color + '">' + esc(E.emoji) + '</span>' :
      E.img ? '<canvas class="ice-crop" id="ice-crop" width="256" height="256" aria-label="写真の位置と大きさ（指で動かせます）"></canvas>' : avatar(m, 'av-xl');
    return '<div class="ice"><div class="ice-prev">' + prev + '</div>' +
      '<div class="seg ice-tabs" role="group" aria-label="アイコンの種類"><button data-act="ice-kind" data-v="e" aria-pressed="' + (E.kind === 'e') + '">絵文字</button><button data-act="ice-kind" data-v="p" aria-pressed="' + (E.kind === 'p') + '">写真</button></div>' +
      (E.kind === 'e' ?
        '<p class="ice-h">絵文字</p><div class="ice-emojis">' + ICON_EMOJIS.map((x) => '<button class="ice-em' + (x === E.emoji ? ' on' : '') + '" data-act="ice-emoji" data-v="' + esc(x) + '" aria-pressed="' + (x === E.emoji) + '">' + esc(x) + '</button>').join('') + '</div>' +
        '<label class="ice-other">ほかの絵文字<input id="ice-other" maxlength="8" inputmode="text" autocomplete="off" placeholder="キーボードの絵文字を1つ" value="' + (ICON_EMOJIS.indexOf(E.emoji) < 0 ? esc(E.emoji) : '') + '"></label>' +
        '<p class="ice-h">背景の色</p><div class="ice-colors">' + ICON_COLORS.map((c) => '<button class="ice-col' + (c === E.color ? ' on' : '') + '" style="--av:' + c + '" data-act="ice-color" data-v="' + c + '" aria-label="色 ' + c + '" aria-pressed="' + (c === E.color) + '"></button>').join('') + '</div>' :
        '<div class="ice-photo-btns"><label class="btn">' + icon('cam') + '写真を撮る<input type="file" accept="image/*" capture="user" id="ice-cam" hidden></label>' +
        '<label class="btn">アルバムから選ぶ<input type="file" accept="image/*" id="ice-file" hidden></label></div>' +
        (E.img ? '<label class="ice-zoom">大きさ<input type="range" id="ice-zoom" min="1" max="3" step="0.01" value="' + E.zoom + '"></label><p class="hint">写真を指で動かして、丸の中に顔を合わせてください。</p>' :
          '<p class="hint">顔が写った写真がおすすめです。丸く切り抜いて使います。部のみんなが見るので、自分の写真か、人に見せてよいものにしてください。</p>')) +
      '<p class="form-err" id="ice-err" role="alert" hidden></p>' +
      '<div class="actions">' + (SETUP ? '<button class="btn" data-act="setup-next">あとで</button>' : E.had ? '<button class="btn" data-act="ice-clear">アイコンを外す</button>' : '') +
      '<button class="btn primary" data-act="ice-save"' + (E.kind === 'p' && !E.img ? ' disabled' : '') + '>これにする</button></div></div>';
  }
  function iconEditorRedraw() {
    const b = iceRoot();
    if (!b || !S.iced) return;
    b.innerHTML = iconEditorHtml();
    iconEditorWire();
  }
  function iconEditorWire() {
    const E = S.iced, live = () => S.iced === E; // live：この編集がまだ続いているか（保存が終わった・閉じたあとに届いた動きは、何もしない：2.34.0。前は、画面のエラーになっていた）
    const other = $('#ice-other');
    if (other) other.addEventListener('input', () => {
      if (!live()) return;
      const v = Array.from(other.value.trim()).slice(0, 4).join('');
      if (!v || /^[\x20-\x7e]+$/.test(v)) return;
      E.emoji = v;
      const rt = iceRoot(), pv = rt && $('.ice-prev .av', rt); if (pv) pv.textContent = v;
      if (rt) rt.querySelectorAll('.ice-em.on').forEach((x) => { x.classList.remove('on'); x.setAttribute('aria-pressed', 'false'); });
    });
    ['ice-cam', 'ice-file'].forEach((idn) => {
      const f = $('#' + idn);
      if (f) f.addEventListener('change', () => { if (live() && f.files && f.files[0]) iconLoadPhoto(f.files[0]); });
    });
    const z = $('#ice-zoom');
    if (z) z.addEventListener('input', () => { if (!live()) return; E.zoom = Number(z.value) || 1; iconClamp(); iconDrawCrop(); });
    const cv = $('#ice-crop');
    if (cv && E.img) {
      iconDrawCrop();
      let drag = null;
      cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, ox: E.x, oy: E.y, k: 256 / cv.getBoundingClientRect().width }; cv.setPointerCapture(e.pointerId); });
      cv.addEventListener('pointermove', (e) => { if (!drag || !live()) return; E.x = drag.ox + (e.clientX - drag.x) * drag.k; E.y = drag.oy + (e.clientY - drag.y) * drag.k; iconClamp(); iconDrawCrop(); });
      const end = () => { drag = null; };
      cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    }
  }
  function iconLoadPhoto(file) {
    const E = S.iced, url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { // 読み終わったら、写真の置き場はすぐ手放す（絵は img が持っている）
      URL.revokeObjectURL(url);
      if (!E || S.iced !== E) return; // 読んでいる間に、保存が終わった・閉じた・先へ進んだ
      E.img = img; E.zoom = 1; E.x = 0; E.y = 0; iconEditorRedraw();
    };
    img.onerror = () => { URL.revokeObjectURL(url); const e = S.iced === E && $('#ice-err'); if (e) { e.hidden = false; e.textContent = 'この写真は読み込めませんでした。別の写真を選んでください。'; } };
    img.src = url;
  }
  // 写真は丸の中を必ずうめる（すき間ができない範囲でだけ動かせる）
  function iconScale() { const E = S.iced; return Math.max(256 / E.img.naturalWidth, 256 / E.img.naturalHeight) * E.zoom; }
  function iconClamp() {
    const E = S.iced, k = iconScale(), mx = Math.max(0, (E.img.naturalWidth * k - 256) / 2), my = Math.max(0, (E.img.naturalHeight * k - 256) / 2);
    E.x = Math.max(-mx, Math.min(mx, E.x)); E.y = Math.max(-my, Math.min(my, E.y));
  }
  function iconDraw(ctx, size) {
    const E = S.iced, k = iconScale() * size / 256, w = E.img.naturalWidth * k, h = E.img.naturalHeight * k;
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
    ctx.drawImage(E.img, size / 2 - w / 2 + E.x * size / 256, size / 2 - h / 2 + E.y * size / 256, w, h);
  }
  function iconDrawCrop() { const cv = $('#ice-crop'); if (cv && S.iced && S.iced.img) iconDraw(cv.getContext('2d'), 256); }
  async function iconSave(btn, clear) {
    const E = S.iced, m = memberById(me().id);
    if (!E) return;
    const err = (t) => { const e = S.iced === E && $('#ice-err'); if (e) { e.hidden = false; e.textContent = t; } };
    let req;
    if (clear) req = { kind: '' };
    else if (E.kind === 'e') req = { kind: 'e', emoji: E.emoji, color: E.color };
    else {
      if (!E.img) return err('写真を選んでください。');
      const c = document.createElement('canvas'); c.width = 128; c.height = 128;
      iconDraw(c.getContext('2d'), 128);
      req = { kind: 'p', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] || '' };
    }
    await busy(btn, async () => {
      try {
        const r = await api('setIcon', req);
        m.ic = r.ic || '';
        if (b64ok(r.data)) S.icons[m.id] = { v: r.ic, d: r.data };
        saveIcons();
        const here = S.iced === E; // 待っている間に閉じた・先へ進んだ：いま出ている画面は、そのままにする（2.34.0）
        if (here) S.iced = null;
        if (here && SETUP) { render(); toast('アイコンを決めました'); setupGo(1); return; }
        if (here) closeSheet();
        render();
        toast(clear ? 'アイコンを外しました' : 'アイコンを変えました');
      } catch (e) { err(e.message); }
    });
  }
  const GRADE_ORDER = ['4年', '3年', '2年', '1年', 'M2', 'M1'];
  /** ログインの画面（ログインしていない人に出すのはこれだけ） */
  function loginView() {
    const d = S.data, ppl = d.people || [], guests = d.guests || [];
    const tab = S.loginTab || 'member';
    const list = tab === 'guest' ? guests : ppl;
    const sel = list.find((x) => x.id === S.loginId) || null;
    const groups = {};
    ppl.forEach((p) => { (groups[p.grade || 'その他'] = groups[p.grade || 'その他'] || []).push(p); });
    const order = GRADE_ORDER.filter((g) => groups[g]).concat(Object.keys(groups).filter((g) => GRADE_ORDER.indexOf(g) < 0));
    const opts = tab === 'guest'
      ? guests.map((g) => '<option value="' + esc(g.id) + '"' + (sel && sel.id === g.id ? ' selected' : '') + '>' + esc(g.name) + '</option>').join('')
      : order.map((g) => '<optgroup label="' + esc(g) + '">' + groups[g].map((p) => '<option value="' + esc(p.id) + '"' + (sel && sel.id === p.id ? ' selected' : '') + '>' + esc(p.name) + (p.reg ? '' : '（未登録）') + '</option>').join('') + '</optgroup>').join('');
    let form = '';
    if (sel && (tab === 'guest' || sel.reg)) {
      form = '<form data-form="mlogin" class="form"><input type="hidden" name="memberId" value="' + esc(sel.id) + '">' +
        '<label>暗証番号<input type="password" name="pin" autocomplete="current-password" required autofocus></label>' +
        '<p class="form-err" role="alert" hidden></p><button class="btn primary wide" type="submit">ログイン</button></form>' +
        '<p class="hint">' + (tab === 'guest' ? '暗証番号を忘れたら、管理者に出し直してもらってください。' : sel.admin ? '暗証番号を忘れたら<button type="button" class="linkbtn inline" data-act="pinreq-open">出し直しを頼む</button>' : '暗証番号を忘れたら、管理者に「登録を消して」と頼んでください。もう一度登録できます。') + '</p>';
    } else if (sel && sel.admin) { // 管理者だけは、ほかの管理者が出した暗証番号で（マネージャー・主将・副主将は選手と同じく自分で登録）
      form = '<p class="lead-line small">管理者は、ほかの管理者からもらった暗証番号でログインします。まだもらっていなければ、管理者に頼んでください。</p>';
    } else if (sel) {
      form = '<form data-form="register" class="form"><input type="hidden" name="memberId" value="' + esc(sel.id) + '">' +
        '<p class="lead-line small"><b>' + esc(sel.name) + '</b> さん、はじめての登録です。自分だけが知っている暗証番号を決めてください。次からはこの暗証番号でログインします。</p>' +
        '<label>暗証番号<span class="opt">半角6文字以上（123456 のような番号は不可）</span><input type="password" name="pin" autocomplete="new-password" minlength="6" required autofocus></label>' +
        '<label>もう一度<input type="password" name="pin2" autocomplete="new-password" minlength="6" required></label>' +
        '<p class="form-err" role="alert" hidden></p><button class="btn primary wide" type="submit">登録してはじめる</button>' +
        '<p class="hint">自分の名前で登録してください。ほかの人の名前で登録すると、管理者が消します。</p></form>';
    }
    return '<div class="gate login-gate"><div class="boot-mark" aria-hidden="true">' + jersey({ num: '', front: true }) + '</div><h1>KURFC 筋トレ</h1>' +
      (isTestSite() ? '<p class="test-tag">テスト環境</p>' : '') +
      (guests.length ? '<div class="seg" role="group" aria-label="ログインする人">' +
        '<button data-act="login-tab" data-v="member" aria-pressed="' + (tab !== 'guest') + '">部員・幹部</button>' +
        '<button data-act="login-tab" data-v="guest" aria-pressed="' + (tab === 'guest') + '">見るだけの人</button></div>' : '') +
      '<label class="form login-name">名前<select data-act-change="login-pick"><option value="">' + (tab === 'guest' ? '選んでください' : '自分の名前を選んでください') + '</option>' + opts + '</select></label>' +
      form +
      (S.loginErr ? '<p class="form-err">' + esc(S.loginErr) + '</p>' : '') + '</div>';
  }
  function isTestSite() { return (window.KINTORE_STORE || '') === 'kintoreTest'; }
  /** スマホでブラウザのまま開いたとき：ホーム画面に追加してもらう画面（ここから先へは進めない） */
  function installGateView() {
    const ios = isIOS(), name = isTestSite() ? '筋トレ試' : '筋トレ';
    let body;
    if (PWA.installed) {
      body = '<p class="okline">' + icon('check') + '追加できました。</p><p class="lead-line">ホーム画面の<b>「' + name + '」のアイコン</b>から開いてください。このページは閉じてかまいません。</p>';
    } else if (inAppBrowser()) {
      body = '<p class="lead-line">LINE などのアプリの中では追加できません。' + (ios ? '右下の ' + kbd('…') + ' や ' + kbd('⤴') + ' から <b>「Safariで開く」</b>' : '右上の ' + kbd('⋮') + ' から <b>「ブラウザで開く」</b>（Chrome）') + 'を押して、もう一度このページを開いてください。</p>';
    } else if (ios) {
      body = '<ol class="steps">' +
        '<li>このページを <b>Safari</b> で開く（ほかのアプリの中なら「Safariで開く」）</li>' +
        '<li>画面の下（iPad は上）の <b>共有ボタン</b> ' + kbd(icon('share')) + ' を押す</li>' +
        '<li>下へ動かして <b>「ホーム画面に追加」</b>（なければいちばん下の「アクションを編集」から）</li>' +
        '<li>右上の <b>「追加」</b> → ホーム画面の <b>「' + name + '」</b> のアイコンから開く</li></ol>' +
        '<p class="hint">ホーム画面のアプリは Safari と別なので、ログインはアイコンから開いたほうでしてください。</p>';
    } else {
      body = (PWA.prompt ? '<div class="toolbar"><button class="btn primary wide" data-act="pwa-install">' + icon('plus') + 'ホーム画面に追加</button></div><p class="hint">押したら「インストール」（または「追加」）→ ホーム画面の「' + name + '」のアイコンから開いてください。</p>' : '') +
        '<ol class="steps">' +
        '<li>このページを <b>Chrome</b> で開く</li>' +
        '<li>右上の ' + kbd(icon('dots')) + ' を押す</li>' +
        '<li><b>「ホーム画面に追加」</b>または<b>「アプリをインストール」</b> → 「インストール」</li>' +
        '<li>ホーム画面の <b>「' + name + '」</b> のアイコンから開く</li></ol>' +
        '<p class="hint">もう追加してある人は、ホーム画面のアイコンから開いてください。</p>';
    }
    return '<div class="gate install-gate"><img class="boot-crest" src="crest.webp?v=1" alt="" width="72" height="77"><h1>ホーム画面に追加して使います</h1>' +
      (isTestSite() ? '<p class="test-tag">テスト環境</p>' : '') +
      '<p class="lead-line">このアプリは、スマホの<b>ホーム画面に追加したアイコン</b>から使います。通知が届き、ログインもそのまま残ります。</p>' +
      body + '</div>';
  }

  // ---- 撮る（アプリの中のカメラだけ。音なし2秒。日時と今日の数字を動画に入れる） ----
  const CAM = { stream: null, facing: 'environment', raf: 0, rec: null, blob: null, url: '', thumb: '', at: '', mime: '', busy: false, idle: 0, keepUntil: 0 };
  const CLIP_SEC = 2;
  const CLIP_KEEP = 90; // 動画は3か月で消える（サーバーの CLIP_KEEP_DAYS と同じ）
  // 画質。縦3:横4（スマホのカメラ（4:3）をほぼ切らずに使える）。使うのは std（720×960・30fps・1.5Mbps・約400KB）に決めた。ほかは見比べたときの記録として残す
  const CLIP_Q = {
    xlo: { w: 480, h: 640, bps: 500000, cam: [1280, 960], label: 'かなり軽く', spec: '480×640・0.5Mbps' },
    lo: { w: 540, h: 720, bps: 800000, cam: [1280, 960], label: '軽く', spec: '540×720・0.8Mbps' },
    lo1: { w: 720, h: 960, bps: 1000000, cam: [1280, 960], label: '少し軽く', spec: '720×960・1.0Mbps' },
    std: { w: 720, h: 960, bps: 1500000, cam: [1280, 960], label: '今のまま', spec: '720×960・1.5Mbps' },
    hi: { w: 720, h: 960, bps: 2500000, cam: [1280, 960], label: 'ビットレートだけ上げる', spec: '720×960・2.5Mbps' },
    fhd: { w: 1080, h: 1440, bps: 3500000, cam: [1920, 1440], label: '1080p', spec: '1080×1440・3.5Mbps' }
  };
  const clipQ = () => 'std'; // 見比べた結果、「今のまま」（720×960・1.5Mbps）に決めた（2026-11-18）。ほかは比べたときの記録として残す
  let CW = 720, CH = 960, CU = 2, CLIP_BPS = 1500000, CAM_IDEAL = [1280, 960]; // CU：文字や帯は幅360のつもりで描いて、この倍率で大きくする
  function applyClipQ() { const q = CLIP_Q[clipQ()]; CW = q.w; CH = q.h; CU = CW / 360; CLIP_BPS = q.bps; CAM_IDEAL = q.cam; }
  function pickMime() {
    if (typeof MediaRecorder === 'undefined') return '';
    const list = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    for (const t of list) { try { if (MediaRecorder.isTypeSupported(t)) return t; } catch (e) { /* 次へ */ } }
    return '';
  }
  const jstStamp = () => new Date(nowSrv() + 9 * 3600 * 1000).toISOString().replace('T', ' ').slice(0, 19); // サーバーの時計で（D-013）
  async function openCamera() {
    if (!me() && (navHint() || {}).player) { // だれかを、まだ確かめていない（前の版から切りかわった直後など。ふだんは前回の「わたし」で開ける）
      toast(S.loading ? '読み込んでいます。少し待ってから、もう一度押してください' : 'つながらないため、まだ撮れません。電波のよい所で「再読み込み」を押してください', S.loading ? '' : 'err'); return;
    }
    if (!mePlayer()) { toast('動画を出せるのは選手だけです', 'err'); return; }
    if (dayTaken(S.data.today)) { toast(clipDayLabel(S.data.today) + 'の1本はもう出しました。動画は1日1本です'); return; } // 正しい状態なので、エラーの赤ではなくふつうの知らせ（B-008） // 2.31.0
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !pickMime()) {
      toast('このブラウザでは撮影できません。iPhone は Safari、Android は Chrome を最新にして開いてください', 'err'); return;
    }
    camMeterStop();
    applyClipQ();
    CAM.blob = null; CAM.thumb = ''; CAM.at = '';
    // 撮っている間にサーバーを起こしておく（ログインの確認も済ませておく）→「送る」が速くなる
    api('ping').catch(() => {});
    // カメラを開いている間は、20秒ごとにサーバーを起こしておく（接続と起動を保つ）
    // ただし、画面に出ているときだけ・開いて（最後に操作して）から3分まで（放っておかれたまま通信し続けない：2.28.1）
    clearInterval(CAM.keep);
    CAM.keepUntil = Date.now() + CAM_KEEP_MS;
    CAM.keep = setInterval(() => {
      if (!$('#cam-root .cam')) { clearInterval(CAM.keep); return; }
      if (document.visibilityState === 'visible' && Date.now() < CAM.keepUntil) api('ping').catch(() => {});
    }, 20000);
    $('#cam-root').innerHTML = camHtml();
    document.body.classList.add('cam-open');
    camWait();
    await camStart();
  }
  // ---------- 開いてすぐカメラを開いたとき（2.34.0）：サーバーの返事が、あとから届く ----------
  /** 新しい情報が届いた：今日の数字を待っていたら、撮れるようにする。ほかの端末でもう今日の1本を出していたら、知らせて閉じる */
  function camReady() {
    if (!$('#cam-root .cam') || CAM.busy || CAM.blob || CAM.meter) return;
    if (dayTaken(S.data.today)) { camClose(); toast(clipDayLabel(S.data.today) + 'の1本はもう出しました。動画は1日1本です'); return; }
    if (S.data.clipCode && $('#cam-bottom [data-wait]')) $('#cam-bottom').innerHTML = camButtons('ready');
  }
  /** 今日の数字がまだない（日付が変わって最初の起動・電波がない所で開いた）：読みに行く。届けば camReady が撮れるようにする。だめなら「もう一度」を出す。
   *  前の日の数字のまま撮ると、サーバーに断られて動画が消えるので、届くまで撮らせない */
  let camWaiting = false;
  async function camWait() {
    if (camWaiting || !S.data || S.data.clipCode || !$('#cam-root .cam')) return;
    const draw = () => { if ($('#cam-bottom [data-wait]') && !(S.data && S.data.clipCode)) $('#cam-bottom').innerHTML = camButtons('ready'); };
    camWaiting = true; draw();
    try {
      while (S.loading) await new Promise((k) => setTimeout(k, 250));
      if (S.data && !S.data.clipCode && $('#cam-root .cam')) { await loadState(); renderBg(); }
    } finally { camWaiting = false; }
    draw();
  }
  window.addEventListener('online', () => camWait());
  /** 撮った動画を、撮った人（id）の分として端末にしまう（送らない）。しまえたら true */
  async function camKeep(cam, id) {
    const it = { at: CAM.at, m: id, mime: CAM.mime, buf: await CAM.blob.arrayBuffer(), thumb: CAM.thumb, code: CAM.code, token: '', device: DEVICE };
    if (!cam.isConnected || !await CLIPQ.put(it)) return false;
    qSet(qList().filter((x) => x.at !== it.at).concat([{ at: it.at, m: id }]).slice(-3));
    return true;
  }
  /** ログインが切れていた：カメラを閉じる。もう撮ってあれば、撮った人（id）の分として端末に残す（その人がログインし直すと送る）。撮っている途中なら、撮り終わるのを待ってから。
   *  しまい終わるまでは「送る」「撮り直す」を受け付けない（camGated）：ログインが切れたあとに送ると、だれの動画かわからなくなる */
  const camGated = () => !!CAM.gate && CAM.gate.isConnected;
  async function camGate(id) {
    const cam = $('#cam-root .cam');
    if (!cam || camGated()) return; // 続けて呼ばれたら、先の分にまかせる（2回目は、だれの動画かを知らない）
    CAM.gate = cam;
    for (let i = 0; i < 40 && CAM.busy && cam.isConnected; i++) await new Promise((k) => setTimeout(k, 150));
    let kept = !!CAM.meter && !CAM.meter.end; // もう「送る」を押した分は、端末にしまってある
    if (cam.isConnected && CAM.blob && !CAM.meter && id) kept = await Promise.race([camKeep(cam, id).catch(() => false), new Promise((k) => setTimeout(() => k(false), 8000))]); // 端末の保存が失敗しても、返ってこなくても、カメラは閉じる
    if (!cam.isConnected) return; // 待っている間に閉じた
    camMeterStop(); camClose();
    toast(kept ? 'ログインが切れていました。ログインし直すと、撮った動画を送ります' : 'ログインが切れていました。ログインしてから撮ってください', 'err');
  }
  /** 2.31.0：動画は1日1本。その日（4時区切り）に自分の動画（取り消されていないもの・送っている途中のもの）があるか */
  function dayTaken(day) {
    const id = me() && me().id;
    if (!id || (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && store.get('noOneClip', 0))) return false; // 開発用サーバーのテストで止めるとき（同じ人が何本も送る仕組みのテスト）
    return (S.data.clips || []).some((c) => c.m === id && c.d === day && c.st !== 'canceled') || qMine().some((x) => L.dayOfAt(x.at) === day);
  }
  /** 「今日」または、夜中（0〜3時台）なら「12/2（火）」 */
  const clipDayLabel = (day) => (L.dayOfAt(jstStamp()) !== jstStamp().slice(0, 10) ? mdw(day) : '今日');
  function camHtml() {
    const night = L.dayOfAt(jstStamp()) !== jstStamp().slice(0, 10); // 夜中に撮ると前の日の分（2.31.0）
    return '<div class="cam" role="dialog" aria-modal="true" aria-label="動画を撮る">' +
      '<div class="cam-top"><button class="cam-x" data-act="cam-close" aria-label="閉じる">×</button><b>' + (night ? mdw(S.data.today) + 'の分' : '今日の1本') + '<small>（' + CLIP_SEC + '秒・音なし）</small></b>' +
      '<button class="cam-flip" data-act="cam-flip" aria-label="カメラを切りかえる">' + icon('reload') + '</button></div>' +
      '<div class="cam-stage"><canvas id="cam-canvas" width="' + CW + '" height="' + CH + '"></canvas><video id="cam-preview" class="cam-preview" playsinline muted loop hidden></video>' +
      '<div class="cam-ring" aria-hidden="true"></div><p class="cam-msg" id="cam-msg"></p></div>' +
      '<div class="cam-bottom" id="cam-bottom">' + camButtons('ready') + '</div>' +
      '<video id="cam-v" playsinline muted autoplay hidden></video></div>';
  }
  function camButtons(stage) {
    if (stage === 'ready' && !S.data.clipCode) { // 今日の数字が届くまで撮れない（2.34.0）
      if (!camWaiting && !S.loading) return '<p class="cam-hint" data-wait="1">今日の数字を受け取れませんでした。電波のよい所で、もう一度押してください。</p><button class="btn primary" data-act="cam-wait">もう一度</button>';
      return '<p class="cam-hint" data-wait="1">' + (navigator.onLine === false ? '電波がつながると撮れます（今日の数字を受け取るため）' : '今日の数字を受け取っています…') + '</p><button class="cam-shoot" disabled aria-label="撮る（準備中）"><span></span></button>';
    }
    if (stage === 'ready') return '<p class="cam-hint">' + (L.dayOfAt(jstStamp()) !== jstStamp().slice(0, 10) ? '夜中の4時までに撮った動画は、前の日（' + mdw(S.data.today) + '）の分になります。' : '') + '押すと' + CLIP_SEC + '秒撮ります。日時と今日の数字は自動で入ります</p><button class="cam-shoot" data-act="cam-shoot" aria-label="撮る"><span></span></button>';
    if (stage === 'rec') return '<p class="cam-hint">撮っています…</p><button class="cam-shoot on" disabled aria-label="撮っています"><span></span></button>';
    if (stage === 'paused') return '<button class="btn primary cam-resume" data-act="cam-resume">' + icon('cam') + 'カメラをつける</button>';
    if (stage === 'done') return '<div class="cam-actions"><button class="btn" data-act="cam-retake">撮り直す</button><button class="btn primary" data-act="cam-send">送る</button></div>';
    return '';
  }
  async function camStart() {
    camStopStream();
    const v = $('#cam-v');
    try {
      // 4:3 で頼むと、センターの全体を使うので画角が広くなる（16:9 だと上下が切られて近く見える）
      CAM.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: CAM.facing, width: { ideal: CAM_IDEAL[0] }, height: { ideal: CAM_IDEAL[1] } }, audio: false });
    } catch (e) {
      camMsg('カメラを使えませんでした。カメラを許可してください（iPhone：「設定」アプリ →「Safari」→「カメラ」、Android：アイコンを長押し →「アプリ情報」→「権限」）。'); // どこで許可するかまで（C-028）
      return;
    }
    // ズームできる端末は、いちばん引いた状態にする
    try {
      const tr = CAM.stream.getVideoTracks()[0], caps = tr.getCapabilities ? tr.getCapabilities() : {};
      const cur = (tr.getSettings && tr.getSettings().zoom) || 1;
      if (caps.zoom && caps.zoom.min < cur) await tr.applyConstraints({ advanced: [{ zoom: caps.zoom.min }] });
    } catch (e) { /* できない端末はそのまま */ }
    v.srcObject = CAM.stream;
    try { await v.play(); } catch (e) { /* 自動で始まらない端末もある */ }
    camDraw();
    camIdleArm();
  }
  function camMsg(t) { const el = $('#cam-msg'); if (el) { el.textContent = t; el.hidden = !t; } }
  function camDraw() {
    cancelAnimationFrame(CAM.raf);
    const c = $('#cam-canvas'), v = $('#cam-v');
    if (!c || !v) return;
    const g = c.getContext('2d');
    const step = () => {
      if (!c.isConnected) return;
      const code = CAM.busy ? CAM.code : (S.data && S.data.clipCode) || '…'; // 開いたあとに届くことがあるので、毎コマ見る。撮っている間は、撮り始めの数字のまま
      const vw = v.videoWidth, vh = v.videoHeight;
      g.fillStyle = '#000'; g.fillRect(0, 0, CW, CH);
      if (vw && vh) {
        const k = Math.max(CW / vw, CH / vh), w = vw * k, h = vh * k;
        g.save();
        if (CAM.facing === 'user') { g.translate(CW, 0); g.scale(-1, 1); }
        g.drawImage(v, (CW - w) / 2, (CH - h) / 2, w, h);
        g.restore();
      }
      // 日時と今日の数字（動画に入る）。幅360・高さ CH/CU のつもりで描く
      const W = 360, H = CH / CU;
      g.save(); g.setTransform(CU, 0, 0, CU, 0, 0);
      const t = jstStamp(), lab = (+t.slice(5, 7)) + '/' + (+t.slice(8, 10)) + '(' + WD[L.dow(t.slice(0, 10))] + ') ' + t.slice(11, 16);
      g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, H - 56, W, 56);
      g.fillStyle = '#fff'; g.font = '700 19px system-ui, sans-serif'; g.textBaseline = 'middle';
      g.fillText(lab, 12, H - 28);
      const ct = '今日の数字 ' + code;
      g.font = '800 20px system-ui, sans-serif';
      const tw = g.measureText(ct).width;
      g.fillStyle = '#8c1d2f'; g.fillRect(W - tw - 26, H - 45, tw + 16, 34);
      g.fillStyle = '#fff'; g.fillText(ct, W - tw - 18, H - 28);
      g.font = '700 13px system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,.9)'; g.fillText('KURFC', 12, 20);
      g.restore();
      CAM.raf = requestAnimationFrame(step);
    };
    step();
  }
  // ---------- カメラを使いっぱなしにしない（2.28.1） ----------
  // iPhone はカメラを使っているページでは画面を自動で消さない。撮らずに置いておくと、画面が点いたまま電池とスクリーンタイムを使う。
  // 撮らずに2分たったら・アプリが裏に回ったら、カメラを止める（「カメラをつける」でまた使える）
  const CAM_IDLE_MS = 120000, CAM_KEEP_MS = 180000;
  function camIdleArm() { clearTimeout(CAM.idle); CAM.keepUntil = Math.max(CAM.keepUntil, Date.now() + CAM_KEEP_MS); CAM.idle = setTimeout(() => camPause('2分たったので'), CAM_IDLE_MS); }
  function camPause(why) {
    if (!CAM.stream || CAM.busy || CAM.blob || !$('#cam-root .cam')) return;
    camStopStream();
    camMsg('カメラを止めました（' + why + '）。下の「カメラをつける」で、また撮れます。');
    const b = $('#cam-bottom'); if (b) b.innerHTML = camButtons('paused');
  }
  function camResume() {
    camMsg('');
    CAM.keepUntil = Date.now() + CAM_KEEP_MS;
    const b = $('#cam-bottom'); if (b) b.innerHTML = camButtons('ready');
    camStart();
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') camPause('アプリが裏に回ったので'); });
  function camStopStream() {
    clearTimeout(CAM.idle);
    cancelAnimationFrame(CAM.raf);
    if (CAM.stream) { CAM.stream.getTracks().forEach((t) => t.stop()); CAM.stream = null; }
  }
  function camClose() {
    clearInterval(CAM.keep);
    camStopStream();
    if (CAM.rec && CAM.rec.state === 'recording') { try { CAM.rec.stop(); } catch (e) { /* noop */ } }
    if (CAM.url) { URL.revokeObjectURL(CAM.url); CAM.url = ''; }
    $('#cam-root').innerHTML = '';
    document.body.classList.remove('cam-open');
    setTimeout(() => { midnightTick(); }, 300); // カメラを開いている間に日付が変わっていたら、閉じたあとで読み直す（A-002）
  }
  function camShoot() {
    const c = $('#cam-canvas');
    if (!c || !CAM.stream || CAM.busy || !S.data.clipCode) return;
    clearTimeout(CAM.idle); CAM.keepUntil = Date.now() + CAM_KEEP_MS; // 撮った：止めない・送るまでサーバーを起こしておく
    if (S.data.today !== todaySrv()) { // カメラを開いている間に日付が変わった（朝4時）：読み直してから撮ってもらう（A-002・A-006）
      camClose(); toast('日付が変わりました（朝4時）。読み直したので、もう一度撮ってください', 'err');
      loadState().then(() => render()).catch(() => {});
      return;
    }
    const mime = pickMime();
    let stream;
    try { stream = c.captureStream(30); } catch (e) { stream = CAM.stream; } // 描いた画面を撮れない端末は、カメラをそのまま撮る
    let rec;
    try { rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: CLIP_BPS }); } catch (e) { rec = new MediaRecorder(stream); }
    const chunks = [];
    CAM.mime = (rec.mimeType || mime || 'video/webm').split(';')[0];
    CAM.at = jstStamp();
    CAM.code = S.data.clipCode; // 撮ったときの「今日の数字」（送るときに読み直しが入っても、この日の数字で送る：A-002）
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      CAM.busy = false;
      if (!$('#cam-root .cam')) return;
      CAM.blob = new Blob(chunks, { type: CAM.mime });
      startDraft();
      if (CAM.url) URL.revokeObjectURL(CAM.url);
      CAM.url = URL.createObjectURL(CAM.blob);
      camStopStream();
      const pv = $('#cam-preview');
      pv.src = CAM.url; pv.hidden = false; $('#cam-canvas').hidden = true;
      pv.play().catch(() => {});
      $('#cam-root .cam').classList.remove('rec');
      $('#cam-bottom').innerHTML = camButtons('done');
    };
    CAM.rec = rec; CAM.busy = true;
    rec.start(250);
    $('#cam-root .cam').classList.add('rec');
    $('#cam-bottom').innerHTML = camButtons('rec');
    // 真ん中あたりの絵をサムネイルにする
    setTimeout(() => {
      try {
        const t = document.createElement('canvas'); t.width = 180; t.height = 240; // 一覧は小さく出すので、これで足りる（軽いほど一覧が早い）
        t.getContext('2d').drawImage(c, 0, 0, 180, 240);
        CAM.thumb = t.toDataURL('image/jpeg', 0.62).split(',')[1] || '';
      } catch (e) { CAM.thumb = ''; }
    }, CLIP_SEC * 500);
    setTimeout(() => { if (rec.state === 'recording') rec.stop(); }, CLIP_SEC * 1000);
  }
  /** 撮り終わったらすぐ、動画を下書きとしてサーバーに送っておく（だれにも見えない）。
   *  「送る」を押したら小さい知らせだけで済む。撮り直す・閉じるで消す。消し損ねても1時間でサーバーが消す */
  S.drafts = {}; S.draftTimes = {}; S.tl = {};
  /** テスト環境の内訳用：スマホ側の時刻（撮り終わりからの流れ） */
  const tlMark = (at, k) => { if (!at) return; const t = S.tl[at] || (S.tl[at] = {}); if (t[k] == null) t[k] = Date.now(); };
  function startDraft() {
    const at = CAM.at, mime = CAM.mime, blob = CAM.blob, thumb = CAM.thumb, code = CAM.code || S.data.clipCode;
    if (!at || !blob) return;
    tlMark(at, 'stop');
    S.drafts[at] = (async () => {
      try {
        const data = await blobToB64(blob);
        tlMark(at, 'dSend');
        const t0 = Date.now();
        const r = await api('clipDraft', { mime: mime, data: data, thumb: thumb, recordedAt: at, code: code });
        tlMark(at, 'dDone');
        S.draftTimes[at] = { ms: Date.now() - t0, t: r.t || null, kb: Math.round(blob.size / 1024) };
        noteDraft(at, r.saved || r.attached || r.again ? 'have' : 'draft'); // saved：サーバーが動画を置いた（行につけるのはサーバーがあとでする）
        return true;
      } catch (e) { tlMark(at, 'dFail'); noteDraft(at, 'fail'); return false; }
    })();
  }
  /** 下書きの結果を、しまってある動画（裏で送る係も見る）に書いておく。have＝動画は出した行についた／draft＝下書きの行ができた／fail＝送れなかった */
  S.draftRes = {};
  async function noteDraft(at, res) {
    S.draftRes[at] = res;
    await CLIPQ.patch(at, (it) => Object.assign(it, { draftRes: res }));
    // 裏で送る係（Service Worker）が待っていれば、すぐ知らせる（0.3秒ごとに見に来るのを待たない）
    try { if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.controller.postMessage({ draftRes: res, at: at }); } catch (e) { /* noop */ }
    camMeterTick();
  }
  function dropDraft(at) {
    const p = at && S.drafts[at];
    if (!p) return;
    delete S.drafts[at];
    p.then((okd) => { if (okd) api('clipDraftDrop', { recordedAt: at }).catch(() => {}); });
  }
  const blobToB64 = (blob) => new Promise((ok, ng) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = ng; r.readAsDataURL(blob); });
  /** 送る前の動画を端末にしまっておく場所（IndexedDB）。localStorage は本番と共用で小さいので使わない。
   *  一覧（撮った時刻 at と、撮った人 m だけ）は localStorage の clipQueue、中身はここ */
  const CLIPQ = {
    db: null, mem: {},
    open() {
      if (this.db) return Promise.resolve(this.db);
      return new Promise((ok) => {
        try {
          const r = indexedDB.open(SP + 'clips', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('q', { keyPath: 'at' });
          r.onsuccess = () => { this.db = r.result; ok(this.db); };
          r.onerror = () => ok(null);
        } catch (e) { ok(null); }
      });
    },
    /** 取引が失敗したら reject する（2.31.1：前は成功と同じに扱っていたので、しまえなかった動画を「送り終わった」と見ていた：F-001） */
    async run(mode, fn) {
      const db = await this.open();
      if (!db) return fn(null);
      return new Promise((ok, ng) => {
        try {
          const tx = db.transaction('q', mode), st = tx.objectStore('q');
          const r = fn(st);
          tx.oncomplete = () => ok(r && 'result' in r ? r.result : undefined);
          tx.onerror = tx.onabort = () => ng(tx.error || new Error('idb'));
        } catch (e) { ng(e); }
      });
    },
    // ふだんは IndexedDB だけを見る（Service Worker も同じ場所を読み書きする）。使えない端末と、しまえなかった動画だけメモリに置く
    /** しまう。IndexedDB に入れられたら true。入れられなかったらメモリに置いて false（画面から送る。閉じると消える） */
    async put(item) {
      if (await this.open()) { try { await this.run('readwrite', (st) => st.put(item)); delete this.mem[item.at]; return true; } catch (e) { /* 下でメモリに */ } }
      this.mem[item.at] = item; return false;
    },
    /** 1つの取引の中で読んで書く（Service Worker が同じ動画を書きかえていても、取り違えない） */
    async patch(at, fn) {
      if (this.mem[at]) { this.mem[at] = fn(this.mem[at]); return; }
      if (!await this.open()) return;
      await this.run('readwrite', (st) => { const g = st.get(at); g.onsuccess = () => { if (g.result) st.put(fn(g.result)); }; return null; }).catch(() => {});
    },
    /** 無ければ null。読めなかったときは reject（「無い」＝送り終わった、と取り違えないように） */
    async get(at) { if (this.mem[at]) return this.mem[at]; if (!await this.open()) return null; return (await this.run('readonly', (st) => st.get(at))) || null; },
    async del(at) { delete this.mem[at]; if (await this.open()) await this.run('readwrite', (st) => st.delete(at)).catch(() => {}); },
    /** しまってある動画の時刻の一覧。読めなかったときは reject */
    async keys() {
      const mem = Object.keys(this.mem);
      if (!await this.open()) return mem;
      const ks = (await this.run('readonly', (st) => st.getAllKeys())) || [];
      return ks.concat(mem.filter((k) => ks.indexOf(k) < 0));
    },
    /** その人の動画（と、だれのものか分からない前の版のもの）を全部消す。ほかの人の分は残す */
    async dropOf(id) {
      const own = (v) => !v.m || v.m === id;
      Object.keys(this.mem).forEach((k) => { if (own(this.mem[k])) delete this.mem[k]; });
      if (!await this.open()) return;
      await this.run('readwrite', (st) => { const g = st.openCursor(); g.onsuccess = () => { const c = g.result; if (!c) return; if (own(c.value)) c.delete(); c.continue(); }; return null; }).catch(() => {});
    }
  };
  /** 動画を送るのは1つずつ（画面と Service Worker が同時に送らないように） */
  const clipLock = (fn) => (navigator.locks && navigator.locks.request) ? navigator.locks.request(SP + 'clip-send', fn) : fn();
  /** Android（Chrome）は、閉じても Service Worker が送ってくれる（Background Sync）。使えたら true */
  async function bgSync() {
    try {
      if (!('serviceWorker' in navigator) || !navigator.serviceWorker.controller) return false;
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((ok) => setTimeout(() => ok(null), 1500))]);
      if (!reg || !reg.sync) return false;
      await reg.sync.register('clips');
      return true;
    } catch (e) { return false; }
  }
  /** 端末にしまってある動画と、一覧（clipQueue）を合わせる（Service Worker が送った分を消す） */
  async function syncQueueList() {
    if (!qList().length) return;
    const late = S.stale ? [] : qOther().filter((x) => clipAgeH(x.at) > 24).map((x) => x.at); // 前の人の動画で、もう受け付けないもの（サーバーの CLIP_LATE_HOURS）は消す。サーバーの時計に合わせてから
    if (late.length) { await dropQueued(late); renderBg(); }
    let keys;
    try { keys = await CLIPQ.keys(); } catch (e) { return; } // 読めないときは消さない
    const l = qList().filter((x) => keys.indexOf(x.at) >= 0);
    if (l.length !== qList().length) { qSet(l); renderBg(); }
  }
  const qList = () => store.get('clipQueue', []).filter((x) => x && x.at);
  const qSet = (l) => { if (l.length) store.set('clipQueue', l); else store.del('clipQueue'); };
  // 送る前の動画は、撮った人（m）ごとに分ける（2.32.0-t20）。m が無いもの（前の版でしまった分）は、今までどおり今ログインしている人の分とみる
  /** 今ログインしている人の、送れていない動画 */
  const qMine = () => { const m = me(); return qList().filter((x) => !x.m || (m && x.m === m.id)); };
  /** 前にログインしていた人の、送れていない動画。送らずに残しておく（その人が24時間以内にログインし直せば送れる） */
  const qOther = () => { const m = me(); return m ? qList().filter((x) => x.m && x.m !== m.id) : []; };
  /** 撮ってから何時間たったか */
  const clipAgeH = (at) => { const t = (s) => Date.parse(String(s).replace(' ', 'T') + 'Z'); return (t(jstStamp()) - t(at)) / 3600000; };
  /** 端末にしまってある動画を消す（ats：撮った時刻） */
  async function dropQueued(ats) {
    qSet(qList().filter((x) => ats.indexOf(x.at) < 0));
    for (const at of ats) await CLIPQ.del(at);
  }
  /** しまってある動画を、一覧とそろえてから送る（開いたとき・表示に戻ったとき・ログインしたとき）。保存できていないやったメニューも保存する（2.33.0） */
  function clipsResume() { if (S.data && S.data.loginAll) { syncQueueList().then(() => retryClips()); wkFlush(); } }
  /** 「送る」：端末にしまってすぐ閉じる。送るのは裏でやる（待たなくていい） */
  async function camSend() {
    if (!CAM.blob || CAM.sending || camGated()) return;
    tlMark(CAM.at, 'press');
    S.qAt = S.qAt || {}; S.qAt[CAM.at] = clipQ();
    CAM.sending = true;
    let item, stored = false;
    try {
      // token・device も入れておく（Service Worker が画面なしで送るときに使う）
      item = { at: CAM.at, m: me() ? me().id : '', mime: CAM.mime, buf: await CAM.blob.arrayBuffer(), thumb: CAM.thumb, code: CAM.code || S.data.clipCode, token: S.token || '', device: DEVICE, drafting: !!S.drafts[CAM.at], draftRes: S.draftRes[CAM.at] || '', tryScale: clipTryScale() };
      stored = await CLIPQ.put(item);
      qSet(qList().filter((x) => x.at !== item.at).concat([{ at: item.at, m: item.m }]).slice(-3));
    } finally { CAM.sending = false; }
    // スマホの空きが無いなどで、端末にしまえなかった：裏の係（Service Worker）には頼めないので、この画面から送る（F-001）
    if (!stored) toast('この端末に動画をしまえませんでした（空きが少ないかもしれません）。送り終わるまで、この画面を閉じないでください', 'err');
    const pend = markLocal(item);
    const bg = stored ? await bgSync() : false;
    // カメラの画面のまま、送り終わるまでメーターを出す（Android は「待たずに戻る」もできる）
    camMeterStart(item, bg, pend);
    if (bg) {
      S.bgSync = true; S.clipSending = true; render();
      // 1分たっても Service Worker から返事が無ければ、画面から送る
      setTimeout(() => { if (S.clipSending && !clipRetrying && qMine().length) { S.clipSending = false; retryClips(); } }, 60000);
    } else {
      render();
      retryClips();
    }
  }
  // ---- 送っている間のメーター ----
  // 何％送れたかはそのまま取れない（Google の仕組み）ので、段階と、これまでにかかった時間の目安で進める。
  // 動画（下書き）と「送る」の2つを半分ずつ。両方が本当に届いたら100％。
  const CLIP_EST0 = { v: 5500, s: 3500 }; // 目安の初めの値（ミリ秒）：動画・「送る」
  const clipEst = () => Object.assign({}, CLIP_EST0, store.get('clipEst', {}));
  function camMeterStart(item, bg, pend) {
    clearInterval(CAM.keep);
    camStopStream();
    CAM.meter = { at: item.at, bg: bg, pend: pend, drafting: !!item.drafting, p: 0 };
    const b = $('#cam-bottom');
    if (!b) return;
    b.innerHTML = '<div class="cam-meter" id="cam-meter" role="status" aria-live="polite">' +
      '<div class="cam-meter-top"><b id="cam-meter-lab">動画を送っています</b><span id="cam-meter-left"></span></div>' +
      '<div class="cam-meter-bar"><span id="cam-meter-fill"></span></div>' +
      '<p class="cam-hint" id="cam-meter-note">' + (pend ? '取り消された日なので、幹部が確認すると「実施した」になります。' : '「実施した」はもう付いています。') +
      (bg ? '' : '<br>送り終わるまで、この画面のまま待ってください') + '</p>' +
      (bg ? '<button class="btn cam-meter-btn" data-act="cam-bg">待たずに戻る（あとは裏で送ります）</button>' : '') + '</div>';
    clearInterval(CAM.meterTimer);
    CAM.meterTimer = setInterval(camMeterTick, 200);
    camMeterTick();
  }
  function camMeterStop() { clearInterval(CAM.meterTimer); CAM.meterTimer = 0; CAM.meter = null; }
  function camMeterTick() {
    const M = CAM.meter;
    if (!M || M.end) return;
    const box = $('#cam-meter');
    if (!box) { camMeterStop(); return; }
    const t = S.tl[M.at] || {}, now = Date.now(), est = clipEst();
    const set = (id, v) => { const el = $('#' + id); if (el) el.textContent = v; };
    if (t.dropped || t.queued) {
      M.end = true; clearInterval(CAM.meterTimer);
      const w = CLIP_WHY[t.why || (t.busy ? 'busy' : 'network')] || CLIP_WHY.other;
      set('cam-meter-lab', t.dropped ? 'この動画は送れませんでした' : w[0]);
      set('cam-meter-left', '');
      set('cam-meter-note', t.dropped ? 'この日の「実施した」は元に戻しました。' : w[1]);
      const btn = box.querySelector('.cam-meter-btn');
      if (btn) btn.remove();
      box.insertAdjacentHTML('beforeend', '<button class="btn cam-meter-btn" data-act="cam-meter-close">閉じる</button>');
      return;
    }
    // 裏で送る係の「送れた」知らせを受け取り損ねても止まらないよう、しばらくしたら端末にまだあるか見る（無ければ送れている）
    if (M.bg && !t.done && now - (t.press || now) > 8000 && now - (M.peek || 0) > 3000) {
      M.peek = now;
      CLIPQ.get(M.at).then((x) => { if (!x && CAM.meter === M) { tlMark(M.at, 'done'); camMeterTick(); } }).catch(() => {}); // 読めなかったときは、まだ送っている途中と見る
    }
    const press = t.press || now;
    const viaDraft = M.drafting && S.draftRes[M.at] !== 'fail';
    const vStart = viaDraft ? (t.dSend || press) : (t.started || press);
    const recDone = !!(t.started || t.done);
    const vidDone = !!(t.done || S.draftRes[M.at] === 'have');
    const frac = (start, e) => Math.min(0.92, Math.max(0, (now - start) / e));
    const p = t.done ? 1 : 0.5 * (vidDone ? 1 : frac(vStart, est.v)) + 0.5 * (recDone ? 1 : frac(press, est.s));
    M.p = Math.max(M.p, p);
    const fill = $('#cam-meter-fill');
    if (fill) fill.style.width = Math.round(M.p * 100) + '%';
    if (t.done) {
      M.end = true; clearInterval(CAM.meterTimer);
      set('cam-meter-lab', M.pend ? '届きました（幹部の確認待ち）' : '送り終わりました');
      set('cam-meter-left', '');
      set('cam-meter-note', M.bg ? '' : 'アプリを閉じても大丈夫です。');
      { const btn = box.querySelector('.cam-meter-btn'); if (btn) btn.remove(); } // 終わったので「待たずに戻る」は要らない
      // かかった時間を覚えて、次の目安にする
      const e = clipEst(), mix = (old, v) => (v > 300 && v < 60000 ? Math.round(old * 0.5 + v * 0.5) : old);
      store.set('clipEst', { v: t.dDone && t.dSend ? mix(e.v, t.dDone - t.dSend) : e.v, s: t.started && t.press ? mix(e.s, t.started - t.press) : e.s });
      setTimeout(() => { if (CAM.meter === M) { camMeterStop(); camClose(); render(); } }, 900);
      return;
    }
    set('cam-meter-lab', !vidDone ? '動画を送っています' : !recDone ? '記録しています' : '仕上げています');
    const left = Math.max(vidDone ? 0 : vStart + est.v - now, recDone ? 0 : press + est.s - now);
    set('cam-meter-left', left > 600 ? 'あと約' + Math.ceil(left / 1000) + '秒' : 'もう少しです');
  }
  /** 「送る」を押したらすぐ、このスマホの画面では「実施した」にしておく（サーバーの返事を待たない）。
   *  送れない動画だったときは読み直して元に戻す。戻り値：取り消された日（確認待ちになる）なら true */
  S.marked = {};
  /** 読み込み済みの動画の一覧（その日・その人）に1本入れる／置きかえる。一覧は捨てない（捨てると「読み込んでいます」に戻ってしまう） */
  function cacheUpsert(c) {
    ['d:' + c.d, 'w:' + L.weekStart(c.d), 'm:' + c.m + ':' + c.d.slice(0, 7)].forEach((k) => {
      const l = S.clipCache[k];
      if (!Array.isArray(l)) return;
      const rest = l.filter((x) => x.id !== c.id && !(x.local && x.at === c.at && x.m === c.m));
      S.clipCache[k] = [c].concat(rest).sort((a, b) => (a.at < b.at ? 1 : -1));
    });
  }
  function cacheDrop(id) { Object.keys(S.clipCache).forEach((k) => { const l = S.clipCache[k]; if (Array.isArray(l)) S.clipCache[k] = l.filter((x) => x.id !== id); }); }
  /** 読み込み済みの動画の一覧（日・週・部員の月）を、新しく読んだ state の動画（最近7日）にそろえる。
   *  一覧は一度読むと作り直さないので、あとからほかの人が出した動画が「日」に出ず、あとで初めて開いた「週」には出ていた（2026-12-02）。
   *  7日より前の分（state に無い）と、送っている途中の自分の仮の行は残す */
  function clipCacheSync() {
    if (!S.clipCache || !S.data || !Array.isArray(S.data.clips) || !S.data.today) return;
    const win = clipWin();
    const src = S.data.clips.filter((c) => !c.local);
    Object.keys(S.clipCache).forEach((k) => {
      const l = S.clipCache[k];
      if (!Array.isArray(l)) return;
      let from, to, mid = '';
      if (/^d:\d{4}-\d\d-\d\d$/.test(k)) from = to = k.slice(2);
      else if (/^w:\d{4}-\d\d-\d\d$/.test(k)) { from = k.slice(2); to = L.addDays(from, 6); }
      else if (/^m:[^:]+:\d{4}-\d\d$/.test(k)) { const p = k.split(':'); mid = p[1]; from = p[2] + '-01'; to = p[2] + '-31'; }
      else return; // 確認の一覧（queue）は別に読み直す
      if (to < win) return;
      const lo = from < win ? win : from;
      const fresh = src.filter((c) => c.d >= lo && c.d <= to && (!mid || c.m === mid));
      const rest = l.filter((c) => c.d < lo || (c.local && !fresh.some((x) => x.m === c.m && x.at === c.at)));
      S.clipCache[k] = fresh.concat(rest).sort((a, b) => (a.at < b.at ? 1 : -1));
    });
  }
  function markLocal(item) {
    const m = me(); if (!m) return false;
    const d = L.dayOfAt(item.at), lid = 'local:' + item.at; // 2.31.0：夜中0〜3時台は前の日の分
    S.marked[item.at] = 1;
    const list = S.data.clips || (S.data.clips = []);
    const pend = list.some((c) => c.m === m.id && c.d === d && c.st === 'canceled');
    const ph = { id: lid, m: m.id, d: d, at: item.at, st: pend ? 'pending' : 'ok', nv: 1, local: 1 };
    if (!list.some((c) => c.id === lid)) list.unshift(ph);
    if (item.thumb) S.clipThumb[lid] = item.thumb;
    cacheUpsert(ph);
    if (!pend) {
      const day = S.data.records.filter((x) => x[1] === d);
      if (!day.some((x) => x[0] === m.id && +x[2] === 1)) { replaceDay(d, day.filter((x) => x[0] !== m.id).concat([[m.id, d, 1, 0, m.id, m.id]])); setData(S.data); }
    }
    stateKeep();
    return pend;
  }
  /** 送れない動画だった：画面の仮の「実施した」をやめて、サーバーの内容で読み直す */
  function unmarkLocal(at) {
    if (S.data && S.data.clips) S.data.clips = S.data.clips.filter((c) => c.id !== 'local:' + at);
    cacheDrop('local:' + at);
    loadState().catch(() => {});
  }
  /** テスト環境だけ：送った時間の内訳を5回分しまっておいて、設定の画面に出す */
  function saveTimes(tm) {
    if (!isTestSite()) return;
    if (tm.at && S.tl[tm.at]) tm.tl = Object.assign({}, S.tl[tm.at], { done: S.tl[tm.at].done || Date.now() });
    if (tm.at && S.draftTimes[tm.at] && !tm.draft) tm.draft = S.draftTimes[tm.at];
    if (!tm.q && S.qAt && S.qAt[tm.at]) tm.q = S.qAt[tm.at];
    store.set('clipTimes', [tm].concat(store.get('clipTimes', [])).slice(0, 5));
  }
  function timesBlock() {
    if (!isTestSite() || !loginAll()) return '';
    const l = store.get('clipTimes', []);
    const sec = (ms) => (ms == null ? '—' : (ms / 1000).toFixed(1) + '秒');
    const srvSum = (t) => t ? (t.start || 0) + (t.check || 0) + (t.drive || 0) + (t.save || 0) : null;
    const PRE = { schema: '準備', roster: '名簿の確認', maint: '毎日の片づけ', flush: 'ほかの人の「送る」をシートに書く', expire: '届かない動画の確認', session: 'ログインの確認', sesFind: '（うちログインの行を探す）' };
    const IN = { wait: '順番待ち', read: '一覧を読む', ins: '動画の行を足す', day: '「実施した」を書く', log: '操作の記録' };
    const srvRows = (t) => {
      if (!t) return '<li class="muted">サーバーの内訳なし（サーバーが古いバージョン）</li>';
      const pre = t.pre ? Object.keys(t.pre).map((k) => '<li>　' + esc(PRE[k] || k) + ' ' + sec(t.pre[k]) + '</li>').join('') : '';
      const inl = ['wait', 'read', 'ins', 'day', 'log'].filter((k) => t[k] != null).map((k) => '<li>　' + esc(IN[k]) + ' ' + sec(t[k]) + '</li>').join('');
      return '<li>受け付け（ログイン確認など）' + sec(t.start) + '</li>' + pre + '<li>中身の確認 ' + sec(t.check) + '</li>' +
        (t.drive ? '<li>ドライブに保存 ' + sec(t.drive) + '</li>' : '') + '<li>記録の書き込み ' + sec(t.save) + '</li>' + inl;
    };
    const flow = (tl) => {
      if (!tl || !tl.stop) return '';
      const at = (k) => (tl[k] == null ? null : (tl[k] - tl.stop) / 1000);
      const rows = [['stop', '撮り終わり'], ['dSend', '下書きを送り始め'], ['press', '「送る」を押した（画面は「実施した」）'], ['started', '①の返事（サーバーで「実施した」）'],
        ['dDone', '下書きの返事（動画が届いた）'], ['dFail', '下書きを送れなかった'], ['done', '完了']]
        .filter((r) => tl[r[0]] != null).sort((x, y) => tl[x[0]] - tl[y[0]]);
      return '<p>流れ（撮り終わりを0秒として）</p><ul>' + rows.map((r) => '<li>' + (at(r[0]) >= 0 ? '+' : '') + at(r[0]).toFixed(1) + '秒　' + esc(r[1]) + '</li>').join('') + '</ul>';
    };
    const one = (tm) => {
      const a = srvSum(tm.startSrv), b = srvSum(tm.uploadSrv);
      const q = CLIP_Q[tm.q];
      return '<div class="times"><b>' + esc((tm.at || '').slice(5, 16).replace('-', '/')) + '（' + esc(tm.by || '') + 'から・' + (tm.kb || '?') + 'KB）</b>' +
        (q ? '<p>画質：' + esc(q.label + '（' + q.spec + '）') + '</p>' : '') + flow(tm.tl) +
        (tm.start != null ? '<p>① 先に送る（「実施した」）：往復 ' + sec(tm.start) + '＝サーバー ' + sec(a) + '＋通信やGoogleの起動など ' + (a != null ? sec(tm.start - a) : '—') + '</p><ul>' + srvRows(tm.startSrv) + '</ul>' : '') +
        (tm.draft ? '<p>⓪ 下書き（撮り終わってすぐ・「送る」の前）：往復 ' + sec(tm.draft.ms) + '＝サーバー ' + sec(srvSum(tm.draft.t)) + '＋通信など ' + (tm.draft.t ? sec(tm.draft.ms - srvSum(tm.draft.t)) : '—') + '</p><ul>' + srvRows(tm.draft.t) + '</ul>' : '') +
        (tm.skip ? '<p>② 動画：下書きで届いていたので、「送る」のあとは送っていません</p>' :
        '<p>② 動画：スマホで変換 ' + sec(tm.prep) + '、往復 ' + sec(tm.upload) + '＝サーバー ' + sec(b) + '＋通信やGoogleの起動など ' + (b != null ? sec(tm.upload - b) : '—') + '</p><ul>' + srvRows(tm.uploadSrv) + '</ul>') + '</div>';
    };
    return '<section class="block"><div class="block-h"><h2>送った時間の内訳</h2><span class="count">テスト環境だけ</span></div>' +
      (l.length ? l.map(one).join('') : '<p class="empty small">まだありません。動画を送るとここに出ます。</p>') + '</section>';
  }
  /** 送れたあとの画面（自分で送ったとき・Service Worker が送ったとき）
   *  stage：start（先に送った小さいデータが届いた＝「実施した」）／ video（動画も届いた） */
  function clipSentUI(item, r, stage) {
    if (!S.data || !S.data.me) return;
    if (r.records) { replaceDay(L.dayOfAt(item.at), r.records); setData(S.data); }
    S.data.clips = (S.data.clips || []).filter((c) => c.id !== 'local:' + item.at); // 仮の行は、サーバーの行に置きかえる
    const list = S.data.clips;
    if (r.clip) {
      const i = list.findIndex((c) => c.id === r.clip.id);
      if (i >= 0) list[i] = Object.assign({}, list[i], r.clip); else list.unshift(r.clip);
      cacheUpsert(Object.assign({}, list[i >= 0 ? i : 0]));
      clipUpdated(r.clip);
    }
    if (r.clip && item.thumb) { S.clipThumb = S.clipThumb || {}; S.clipThumb[r.clip.id] = item.thumb; }
    stateKeep();
    const day = L.dayOfAt(item.at) === S.data.today ? '今日' : mdw(L.dayOfAt(item.at));
    if (stage === 'video') { if (!(CAM.meter && CAM.meter.at === item.at)) toast('動画も送り終わりました'); return; }
    // 「実施した」は押したときに画面で出してあるので、ここでは言わない（前に開いたときの動画を送り直したときだけ言う）
    if (r.again || S.marked[item.at]) return;
    toast(r.pending ? '届きました。取り消された日なので、幹部の確認待ちです（確認されると「実施した」になります）' : day + 'は「実施した」になりました');
  }
  // Service Worker からの知らせ（送れた・送れない動画だった・電波待ち）
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (e) => {
      const d = e.data || {};
      if (!d.clip || !S.data) return;
      const q0 = qList().find((x) => x.at === d.at), own = d.m || (q0 && q0.m) || ''; // だれの動画か
      if (own && !(me() && me().id === own)) { // 前にログインしていた人の分：一覧だけそろえる（2.32.0-t20）
        if (d.clip === 'sent' || d.clip === 'dropped') { qSet(qList().filter((x) => x.at !== d.at)); render(); }
        return;
      }
      qSet(qList().filter((x) => x.at !== d.at));
      if (d.clip === 'started') { tlMark(d.at, 'started'); clipSentUI({ at: d.at, thumb: d.thumb }, d.r || {}, 'start'); render(); return; }
      if (d.clip === 'sent') { tlMark(d.at, 'done'); if (d.tm) saveTimes(d.tm); clipSentUI({ at: d.at, thumb: d.thumb }, d.r || {}, 'video'); }
      else if (d.clip === 'dropped') { tlMark(d.at, 'dropped'); toast(d.message || 'この動画は送れませんでした', 'err'); unmarkLocal(d.at); }
      else if (d.clip === 'wait') { tlMark(d.at, 'queued'); S.tl[d.at].busy = !!d.busy; S.tl[d.at].why = d.why || (d.busy ? 'busy' : 'network'); qSet(qList().concat(qList().some((x) => x.at === d.at) ? [] : [q0 || { at: d.at, m: own || undefined }])); }
      S.clipSending = false;
      render();
    });
  }
  /** 動画を送れなかったわけ（2.31.5）。前は電波のせいと決めつけていた（Google 側で止まったときも「電波が弱くて」と出ていた）
   *  network＝つながらない／timeout＝返事が来ない（Google 側で止まる）／busy＝混み合い／auth＝ログインが切れた */
  const CLIP_WHY = {
    // [カメラの画面の見出し, その下の説明, 画面の下に出す知らせ]
    network: ['電波が弱くて、まだ送れていません', 'つながったら自動で送ります。', '電波が弱くて送れませんでした。つながったら自動で送ります'],
    timeout: ['サーバーから返事がなく、まだ送れていません', '少しあとで自動で送ります。', 'サーバーから返事がなく、送れませんでした。少しあとで自動で送ります'],
    busy: ['サーバーが混み合っています', '少しあとで自動で送ります。', 'サーバーが混み合っています。少しあとで自動で送ります'],
    auth: ['ログインが切れていて、まだ送れていません', 'ログインし直すと送ります。', 'ログインが切れていて送れませんでした。ログインし直すと送ります'],
    other: ['まだ送れていません', '少しあとで自動で送ります。', '動画を送れませんでした。少しあとで自動で送ります']
  };
  const clipWhy = (e) => (!navigator.onLine ? 'network' : e && e.busy ? 'busy' : e && e.code === 'auth' ? 'auth' : e && (e.code === 'timeout' || e.code === 'network') ? e.code : 'other');
  /** 動画を送れなかったことを操作履歴に残す（2.31.5）。だれが・いつ・どの段階で・どう失敗したかを、あとで調べられるように */
  function reportClip(item, stage, e, why, dropped) {
    const W = { network: 'つながらない', timeout: '返事が来ない', busy: '混み合い', auth: 'ログインが切れた', other: 'エラー' };
    const net = navigator.connection && navigator.connection.effectiveType ? '・' + navigator.connection.effectiveType : '';
    reportError('動画を送れなかった：' + stage + '・' + W[why] + '（' + String((e && e.code) || '?').slice(0, 20) + (e && e.n ? '・' + e.n + '回' : '') +
      (e && e.ms ? '・' + Math.round(e.ms / 1000) + '秒' : '') + '・' + (document.visibilityState === 'visible' ? '表示中' : '裏') + net + '）' +
      (dropped ? '・送れない動画として外した：' + String((e && e.message) || '').slice(0, 60) : '・あとで自動で送る') + '・撮影 ' + String(item.at || '').slice(5, 16), 'clip', 0, true);
  }
  /** 1本送る。結果：sent / queued（電波が悪い・ログインが切れた → あとで送り直す）/ dropped（送れない動画）/ relogin（送っている間にログインが変わった → ここでやめる。続きは、撮った人がログインし直したとき。2.32.0-t20） */
  async function sendClip(item) {
    const ln = loginN;
    let stage = '①（実施した）';
    try {
      // 1. 小さいデータだけ先に送る → すぐ「実施した」
      let one = false; // サーバーが古くて先に送れないときは、動画といっしょに1回で送る
      const TM = { at: item.at, by: '画面' };
      if (!item.started) {
        let r0 = null;
        const s0 = Date.now();
        try { r0 = await api('clipStart', { mime: item.mime, thumb: item.thumb, recordedAt: item.at, code: item.code }); } catch (e) { if (e.code !== 'unknown_op') throw e; one = true; }
        TM.start = Date.now() - s0; if (r0 && r0.t) TM.startSrv = r0.t;
        if (r0) {
          tlMark(item.at, 'started');
          item.started = true; item.startClip = r0.clip || null;
          if (S.draftRes[item.at]) item.draftRes = S.draftRes[item.at];
          // 下書きの結果（draftRes）を消さないよう、1つの取引の中で読んでから書く
          await CLIPQ.patch(item.at, (cur) => Object.assign(cur, { started: true, startClip: item.startClip, draftRes: cur.draftRes || item.draftRes || '' }));
          if (loginN !== ln) return 'relogin';
          clipSentUI(item, r0, 'start');
          render();
        }
      }
      if (S.draftTimes[item.at]) TM.draft = S.draftTimes[item.at];
      // 下書きで動画がもう届いていれば、送らなくてよい
      let have = !!(item.startClip && item.startClip.nv === 0) || item.draftRes === 'have' || S.draftRes[item.at] === 'have';
      if (!have && S.drafts[item.at]) { have = await S.drafts[item.at]; if (S.draftTimes[item.at]) TM.draft = S.draftTimes[item.at]; }
      if (loginN !== ln) return have && !one ? 'sent' : 'relogin';
      if (have) {
        TM.skip = true; TM.kb = Math.round(item.buf.byteLength / 1024);
        saveTimes(TM);
        delete S.drafts[item.at];
        if (!one) {
          const m = me(), c = m && (S.data.clips || []).find((x) => x.m === m.id && x.at === item.at);
          if (c) { c.nv = 0; clipUpdated(c); }
          tlMark(item.at, 'done');
          if (!(CAM.meter && CAM.meter.at === item.at)) toast('動画も送り終わりました');
          return 'sent';
        }
      }
      // 2. 動画を送る
      stage = '動画';
      const s1 = Date.now();
      const data = await blobToB64(new Blob([item.buf], { type: item.mime }));
      TM.prep = Date.now() - s1;
      if (loginN !== ln) return 'relogin';
      const s2 = Date.now();
      const r = await api('clipUpload', { mime: item.mime, data: data, thumb: item.thumb, recordedAt: item.at, code: item.code });
      TM.upload = Date.now() - s2; if (r.t) TM.uploadSrv = r.t; TM.kb = Math.round(item.buf.byteLength / 1024);
      if (loginN !== ln) return 'sent';
      tlMark(item.at, 'done');
      saveTimes(TM);
      clipSentUI(item, r, one ? 'start' : 'video');
      return 'sent';
    } catch (e) {
      if (loginN !== ln) return 'relogin';
      const why = clipWhy(e);
      if (/^(bad_|too_|not_|forbidden)/.test(String(e.code || ''))) { reportClip(item, stage, e, why, true); tlMark(item.at, 'dropped'); toast(e.message, 'err'); unmarkLocal(item.at); return 'dropped'; }
      const t = S.tl[item.at] || (S.tl[item.at] = {});
      t.busy = why === 'busy'; t.why = why; // 画面の言い方を、わけに合わせる（2.31.5）
      reportClip(item, stage, e, why, false);
      return 'queued';
    }
  }
  /** しまってある動画を順に送る（送ったとき・開いたとき・つながったとき） */
  let clipRetrying = false;
  async function retryClips(byHand) {
    if (clipRetrying || !S.data || !S.data.me) return;
    if (!qMine().length) return; // 送るのは、今ログインしている人の分だけ
    if (!navigator.onLine) { if (byHand) toast('電波がありません。つながったら自動で送ります', 'err'); return; }
    clipRetrying = true; S.clipSending = true; render();
    let left = false, leftWhy = '';
    const ln = loginN;
    try {
      await clipLock(async () => {
        let fresh = false;
        for (const q of qMine()) {
          if (loginN !== ln) break;
          let item;
          try { item = await CLIPQ.get(q.at); } catch (e) { left = true; leftWhy = 'other'; tlMark(q.at, 'queued'); break; } // 端末から読めない：消さずに、あとでもう一度
          let r = item ? await sendClip(item) : 'gone';
          if (r === 'relogin') break;
          if (r === 'gone') {
            // 端末にもう無い：ふつうは裏の係（Service Worker）が送り終えた。サーバーの一覧で確かめてから「送れた」にする（F-001）
            if (!clipOnServer(q.at) && !fresh) { fresh = true; await loadState().catch(() => {}); }
            if (loginN !== ln) break;
            if (clipOnServer(q.at) || !navigator.onLine) tlMark(q.at, 'done'); // 電波が無くて確かめられないときは、前と同じく送れたと見る
            else { r = 'dropped'; tlMark(q.at, 'dropped'); unmarkLocal(q.at); toast('送る前の動画が端末から消えていて、送れませんでした。撮り直してください', 'err'); }
          }
          if (r === 'queued') { left = true; leftWhy = (S.tl[q.at] && S.tl[q.at].why) || 'network'; tlMark(q.at, 'queued'); break; }
          await CLIPQ.del(q.at);
          qSet(qList().filter((x) => x.at !== q.at));
        }
      });
    } finally { clipRetrying = false; S.clipSending = false; renderBg(); }
    if (loginN !== ln) { clipsResume(); return; } // 送っている間にログインが変わった：新しい人の分があれば、それを送る
    if (left && !CAM.meter) toast((CLIP_WHY[leftWhy] || CLIP_WHY.other)[2], 'err');
    // 送れなかった動画は、電波があれば少しあとで自動で送り直す（サーバーが混んでいたときも）（F-007）。30秒・1分・…と間をあけて6回まで
    if (left && navigator.onLine && clipAgainN < 6) { clearTimeout(clipAgainT); clipAgainT = setTimeout(() => { clipAgainN++; retryClips(); }, 30000 * (clipAgainN + 1)); }
    if (!left) clipAgainN = 0;
  }
  let clipAgainT = 0, clipAgainN = 0;
  /** サーバーの一覧（state）に、自分のその時刻の動画があるか */
  function clipOnServer(at) {
    const m = me();
    return !!(m && (S.data.clips || []).some((c) => !c.local && c.at === at && c.m === m.id));
  }
  function queueBanner() {
    if (!S.data || !S.data.me) return '';
    const q = qMine();
    const other = qOther().length ? '<div class="banner warn draft clipnote clip-other" role="status">' + icon('alert') + '<span>前にログインしていた人の動画が残っています' +
      '<small>その人がこの端末でログインすると送れます（撮ってから24時間まで）。</small></span><button class="btn small" data-act="clip-drop-other">捨てる</button></div>' : '';
    if (!q.length) return other;
    if (S.clipSending) return other + '<div class="banner" role="status"><span class="spin"></span><span>動画を送っています…</span></div>';
    return other + '<div class="banner warn" role="status">' + icon('alert') + '<span>送れていない動画が' + q.length + '本あります</span>' +
      '<button class="btn small primary" data-act="clip-retry">送る</button><button class="btn small" data-act="clip-drop">捨てる</button></div>';
  }
  /** 動画が取り消されたことを、本人のホームに理由つきで出す（2.32.0-t20）。撮り直せるのはその日のうちだけなので、通知を切っている人も気づけるように。
   *  文は通知（サーバーの opClipCancel_）と同じ。出すのは今日と前の日の分だけ。その日にほかの動画（実施した・確認待ち・送る前）があるとき、手で「実施した」が付いているときは出さない */
  function canceledBanner() {
    const m = me();
    if (!loginAll() || !m) return '';
    const today = S.data.today;
    return [today, L.addDays(today, -1)].map((d) => {
      const day = (S.data.clips || []).filter((c) => c.m === m.id && c.d === d), rec = L.getRec(S.idx, m.id, d);
      if (!day.length || day.some((c) => c.st !== 'canceled') || qMine().some((x) => L.dayOfAt(x.at) === d) || (rec && rec.s === 1)) return '';
      const c = day.slice().sort((a, b) => (a.at < b.at ? 1 : -1)).find((x) => !/動画は1日1本/.test(x.why || '')) || day[0]; // 2本目を自動で外した分より、取り消された分の理由を先に
      const lab = d === today ? clipDayLabel(d) : mdw(d); // 夜中（0〜3時台）は、まだ前の日の分：日付で出す
      return '<div class="banner warn draft clipnote clip-canceled" role="status">' + icon('alert') + '<span>' + lab + 'の動画は取り消されました' + (c.why ? '<small class="why">理由：' + esc(c.why) + '</small>' : '') +
        '<small>' + (d !== today ? 'その日の分はもう撮り直せないので、筋トレしていたら管理者に伝えてください。' : (lab === '今日' ? '今日のうち' : '朝4時まで') + 'に撮り直すと、確認待ちになります。') + '</small></span>' +
        (d === today && mePlayer() ? '<button class="btn small primary" data-act="cam-open">撮り直す</button>' : '') + '</div>';
    }).join('');
  }

  // ---- 動画の一覧・再生 ----
  S.clipCache = {}; S.clipThumb = {}; S.clipUrl = {};
  // 読み込みに失敗した一覧（B-003）。失敗を「読み込み済み」として覚えない：ここに印を付けて［もう一度］を出し、押すか引っぱって更新で読み直す
  S.clipErr = {};
  /** 引っぱって更新・再読み込み：失敗した一覧の印と「確認」の一覧を忘れて、次に開いたときに読み直す */
  function clipsForget() {
    S.clipErr = {};
    if (S.clipCache.queue !== 'loading') delete S.clipCache.queue;
  }
  /** 一覧がまだ無いときの表示：読み込み中か、読み込めなかった（［もう一度］） */
  function clipsPending(key, small) {
    if (S.clipErr[key]) return '<p class="empty' + (small ? ' small' : '') + ' clip-err" role="alert">動画の一覧を読み込めませんでした。<button type="button" class="btn small" data-act="clips-retry" data-key="' + esc(key) + '">もう一度</button></p>';
    return '<p class="empty' + (small ? ' small' : '') + ' loading">読み込んでいます…</p>';
  }
  /** 動画の一覧を読む。opt.ahead：先読み（画面は描き直さない・エラーも出さない・動画は先に取らない） */
  /** 一覧をすぐ出す：読み込み済みならそれ。まだでも、最近7日の分はアプリを開いたときに届いている一覧（サムネイルなし）から作る。
   *  そのうえで裏で最新の一覧を取り直す（届いたら差しかえ）。7日より前で、まだ読んでいなければ undefined */
  const STATE_CLIP_DAYS = 7; // サーバーの state に入っている日数（今日を入れて。clipState_ と同じ）。2.31.1 で35日 → 7日（F-002）
  /** state に動画が入っているいちばん古い日 */
  function clipWin() { return L.addDays(S.data.today, -(STATE_CLIP_DAYS - 1)); }
  function clipsNow(key, from, to, extra) {
    const c = S.clipCache[key];
    if (Array.isArray(c)) return c;
    const own = from < clipWin() || (extra && extra.queue); // 手元に一覧が無い（読めないと何も出せない）
    // 最近7日の分は、手元の一覧（state）と同じもの。state を読んでいる途中・読んだばかり（10秒以内）なら、読みに行かない（2.34.0。前は開くたびに、同じ一覧をもう1回読んでいた）
    const same = !own && !THUMB.old && (S.loading || Date.now() - S.lastLoad < 10000);
    // 手元の一覧を出しておけるので、裏の読み直しに失敗しても知らせない
    if (c === undefined && !S.clipErr[key] && !same) loadClips(key, Object.assign({ from: from, to: to }, extra || {}), own ? null : { quiet: true });
    if (own) return c;
    const mid = extra && extra.memberId;
    const list = (S.data.clips || []).filter((x) => !x.local && x.d >= from && x.d <= to && (!mid || x.m === mid)).sort((a, b) => (a.at < b.at ? 1 : -1));
    if (same && !S.loading) prefetchClips(list);
    return list;
  }
  /** サムネイル：画面に出ている順に、まず端末にしまったもの、なければサーバーから8本ずつ取って、届いたものから絵を入れる */
  const THUMB = {
    db: null, asked: {}, none: {}, busy: 0, old: false,
    open() {
      if (this.db !== null) return Promise.resolve(this.db);
      return new Promise((ok) => {
        try {
          const r = indexedDB.open(SP + 'thumbs', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('t');
          r.onsuccess = () => { this.db = r.result; ok(this.db); };
          r.onerror = () => { this.db = false; ok(false); };
        } catch (e) { this.db = false; ok(false); }
      });
    },
    async getMany(ids) {
      const db = await this.open(), out = {};
      if (!db || !ids.length) return out;
      return new Promise((ok) => {
        try {
          const st = db.transaction('t').objectStore('t');
          let n = ids.length;
          // 2.31.1 から { t: 絵, d: 動画の日 } でしまう（古い端末の、文字だけのものも読む）
          ids.forEach((id) => { const r = st.get(id); r.onsuccess = () => { const v = r.result; if (v) out[id] = typeof v === 'string' ? v : v.t; if (!--n) ok(out); }; r.onerror = () => { if (!--n) ok(out); }; });
        } catch (e) { ok(out); }
      });
    },
    async putMany(map) {
      const db = await this.open();
      if (!db) return;
      try {
        const st = db.transaction('t', 'readwrite').objectStore('t');
        Object.keys(map).forEach((id) => { if (!map[id]) return; const c = findClip(id); st.put({ t: map[id], d: (c && c.d) || S.data.today }, id); });
      } catch (e) { /* しまえなくても動く */ }
    },
    /** 1日1回、90日より前の動画の絵（と、日付の無い古い形のもの）を消す。増え続けないように（F-004） */
    async prune() {
      const today = S.data && S.data.today;
      if (!today || store.get('thumbPrune', '') === today) return;
      const db = await this.open();
      if (!db) return;
      store.set('thumbPrune', today);
      const cut = L.addDays(today, -THUMB_KEEP_DAYS);
      try {
        const cur = db.transaction('t', 'readwrite').objectStore('t').openCursor();
        cur.onsuccess = () => { const c = cur.result; if (!c) return; const v = c.value; if (!v || typeof v === 'string' || !v.d || v.d < cut) c.delete(); c.continue(); };
      } catch (e) { /* 消せなくても動く */ }
    },
    /** ログアウトしたら、この端末の動画の絵を全部消す（ほかの人の動画の絵を残さない） */
    async clear() {
      this.asked = {}; this.none = {};
      const db = await this.open();
      if (!db) return;
      try { db.transaction('t', 'readwrite').objectStore('t').clear(); } catch (e) { /* 次に開いたときに上書き */ }
    }
  };
  const THUMB_KEEP_DAYS = 90;
  function thumbPaint(id) {
    const th = S.clipThumb[id];
    if (!b64ok(th)) return;
    $$('#app .clip-card[data-id="' + id + '"] .clip-ph').forEach((ph) => { const img = document.createElement('img'); img.src = 'data:image/jpeg;base64,' + th; img.alt = ''; img.className = 'th-in'; ph.replaceWith(img); });
  }
  async function wantThumbs() {
    if (!S.data || !loginAll() || THUMB.old) return;
    THUMB.prune();
    const ids = [];
    $$('#app .clip-card[data-id] .clip-ph').forEach((ph) => {
      const id = ph.closest('.clip-card').dataset.id, c = findClip(id);
      if (!id || ids.indexOf(id) >= 0 || S.clipThumb[id] || THUMB.asked[id] || THUMB.none[id] || !c || c.local || c.gone) return;
      ids.push(id);
    });
    if (!ids.length) return;
    ids.forEach((id) => { THUMB.asked[id] = 1; });
    const got = await THUMB.getMany(ids);
    Object.keys(got).forEach((id) => { S.clipThumb[id] = got[id]; thumbPaint(id); });
    const rest = ids.filter((id) => !got[id]);
    for (let i = 0; i < rest.length; i += 8) {
      const part = rest.slice(i, i + 8);
      const run = api('clipThumbs', { ids: part }).then((r) => {
        const put = {};
        part.forEach((id) => { const t = r.th && r.th[id]; if (t) { S.clipThumb[id] = put[id] = t; thumbPaint(id); } else THUMB.none[id] = 1; });
        THUMB.putMany(put);
      }).catch((e) => {
        part.forEach((id) => { delete THUMB.asked[id]; });
        // サーバーが古い（サムネイルだけを取る操作が無い）：前と同じく、一覧と一緒にサムネイルを取り直す
        if (e && e.code === 'unknown_op' && !THUMB.old) { THUMB.old = true; S.clipCache = {}; render(); }
      });
      if (i % 16 === 8 || i + 8 >= rest.length) await run; // 2つずつ並べて取りに行く
    }
  }
  // 先読みの途中でその一覧を開いた（画面が待っている）もの。先読みが終わったら描き直す
  S.clipWait = {};
  async function loadClips(key, payload, opt) {
    const ahead = !!(opt && opt.ahead), quiet = !!(opt && opt.quiet);
    if (S.clipCache[key] && S.clipCache[key] !== 'loading') return S.clipCache[key];
    if (S.clipCache[key] === 'loading') { if (!ahead) S.clipWait[key] = payload; return null; }
    S.clipCache[key] = 'loading';
    if (!ahead) delete S.clipErr[key];
    try {
      const r = await api('clips', THUMB.old ? payload : Object.assign({ nothumb: true }, payload)); // サムネイルは別に、見えるものから（サーバーが古ければ一覧と一緒に）
      r.clips.forEach((c) => { if (c.th) S.clipThumb[c.id] = c.th; });
      S.clipCache[key] = r.clips;
      if (!ahead || S.clipWait[key]) prefetchClips(r.clips);
    } catch (e) {
      delete S.clipCache[key];
      if (e && e.code === 'relogin') return null; // 待っている間にログインが変わった（2.32.0-t20）
      if (!ahead) { S.clipErr[key] = e.message || 'error'; if (!quiet) toast(e.message, 'err'); }
      // 先読みに失敗して、画面が待っていたら、もう一度取りに行く
      if (ahead && S.clipWait[key]) { const pl = S.clipWait[key]; delete S.clipWait[key]; return loadClips(key, pl); }
    }
    const waited = !!S.clipWait[key]; delete S.clipWait[key];
    if (!ahead || waited) renderBg();
    return S.clipCache[key];
  }
  /** 動画を取ってきて、再生できる形（Blob の URL）にする。同じ動画を2回取りに行かない */
  S.clipLoad = {};
  function clipVideoUrl(c, bg) {
    if (S.clipUrl[c.id]) return Promise.resolve(S.clipUrl[c.id]);
    if (S.clipLoad[c.id]) return S.clipLoad[c.id];
    const p = api('clipVideo', { id: c.id }, { bg: !!bg }).then((r) => {
      const bin = atob(r.data), u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      return clipUrlKeep(c.id, URL.createObjectURL(new Blob([u], { type: r.mime })));
    }).finally(() => { delete S.clipLoad[c.id]; });
    S.clipLoad[c.id] = p;
    return p;
  }
  /** 再生できる形（Blob の URL）は最近の10本だけ持つ。あふれたら古いものから手放す（今再生しているものは残す）（F-005） */
  const CLIP_URL_KEEP = 10;
  let clipUrlOrder = [];
  function clipUrlKeep(id, url) {
    S.clipUrl[id] = url;
    clipUrlOrder = clipUrlOrder.filter((x) => x !== id).concat([id]);
    const v = $('#clip-v'), playing = v ? v.getAttribute('src') : '';
    while (clipUrlOrder.length > CLIP_URL_KEEP) {
      const old = clipUrlOrder.find((x) => S.clipUrl[x] !== playing);
      if (!old) break;
      clipUrlOrder = clipUrlOrder.filter((x) => x !== old);
      try { URL.revokeObjectURL(S.clipUrl[old]); } catch (e) { /* もう手放した */ }
      delete S.clipUrl[old];
    }
    return url;
  }
  /** ログアウトしたときなど：持っている動画を全部手放す */
  function clipUrlsDrop() {
    Object.keys(S.clipUrl || {}).forEach((id) => { try { URL.revokeObjectURL(S.clipUrl[id]); } catch (e) { /* もう手放した */ } });
    S.clipUrl = {}; clipUrlOrder = [];
  }
  /** 一覧を見ていたら、いちばん上の動画を1本だけ裏で先に取っておく（押したらすぐ再生できる）（F-022）。
   *  通信量と「同時に動ける数」を使いすぎないよう、Wi‑Fi のときだけ・一覧を2秒見てから。データセーバーがオンならしない。
   *  Wi‑Fi かどうかがわからない端末（iPhone など）では先読みしない（押してから取る） */
  let prefetchT = 0;
  const onWifi = () => { const c = navigator.connection; return !!(c && !c.saveData && (c.type === 'wifi' || c.type === 'ethernet')); };
  function prefetchClips(list) {
    if (!onWifi()) return;
    const c = (list || []).find((x) => !x.nv && !x.gone && !x.local && x.st !== 'canceled' && !S.clipUrl[x.id]);
    if (!c) return;
    clearTimeout(prefetchT);
    prefetchT = setTimeout(() => {
      if (!$('#app .clip-card[data-id="' + c.id + '"]') || S.clipUrl[c.id] || S.clipLoad[c.id]) return; // 一覧をもう見ていない・もう取った
      clipVideoUrl(c, true).catch(() => { /* 押したときにもう一度 */ });
    }, 2000);
  }
  const memberName = (id) => { const m = (S.data.members || []).find((x) => x.id === id); return m ? m.name : ''; };
  function clipCard(c, opt) {
    const th = b64ok(S.clipThumb[c.id]) ? S.clipThumb[c.id] : '';
    const staff = !!(me() && can('anyStaff'));
    const tag = c.st === 'pending' ? '<span class="clip-tag wait">確認待ち</span>' : c.st === 'canceled' ? '<span class="clip-tag no">取り消し</span>' :
      c.nv ? '<span class="clip-tag wait">動画を送信中</span>' : (staff && c.nf ? '<span class="clip-tag flag">審議 ' + c.nf + '</span>' : '');
    return '<button class="clip-card" data-act="clip-open" data-id="' + esc(c.id) + '">' +
      '<span class="clip-th">' + (th ? '<img src="data:image/jpeg;base64,' + th + '" alt="" loading="lazy">' : '<span class="clip-ph" aria-hidden="true">' + icon('cam') + '</span>') + tag + '</span>' +
      '<span class="clip-meta">' + (opt && opt.noName ? '' : '<b>' + avatarOf(c.m, 'av-xs') + esc(memberName(c.m)) + '</b>') + '<small>' + (opt && opt.date ? mdw(c.d) + ' ' : '') + esc((c.at || '').slice(11, 16)) + '</small></span></button>';
  }
  function vClips() {
    const today = S.data.today, staff = can('anyStaff');
    const tab = S.route.arg === 'queue' && staff ? 'queue' : 'day';
    const day = S.clipDay && S.clipDay <= today ? S.clipDay : today;
    let h = '<div class="toolbar sticky-sub"><div class="seg" role="group" aria-label="動画">' +
      '<button data-act="clips-tab" data-v="day" aria-pressed="' + (tab === 'day') + '">みんなの動画</button>' +
      (staff ? '<button data-act="clips-tab" data-v="queue" aria-pressed="' + (tab === 'queue') + '">確認' + (S.data.clipQueue ? '<span class="badge-n">' + S.data.clipQueue + '</span>' : '') + '</button>' : '') + '</div>' +
      (mePlayer() ? '<button class="btn primary" data-act="cam-open">' + icon('cam') + '撮る</button>' : '') + '</div>';
    if (tab === 'queue') {
      const list = S.clipCache.queue;
      if (list === undefined && !S.clipErr.queue) loadClips('queue', { from: L.addDays(today, -CLIP_KEEP), to: today, queue: true }); // 動画が残っている間の確認待ち・審議すべて（A-003）
      h += '<section class="block"><div class="block-h"><h2>確認が要る動画</h2><span class="count">' + (Array.isArray(list) ? list.length + '本' : '') + '</span></div>' +
        '<p class="lead-line small">取り消された日に撮り直した「確認待ち」と、部員が「審議」を押した動画です。見て「問題なし」か「取り消す」を押してください。</p>' +
        (!Array.isArray(list) ? clipsPending('queue') : list.length ? '<div class="clip-grid">' + list.map((c) => clipCard(c, { date: true })).join('') + '</div>' : '<p class="empty">確認が要る動画はありません。</p>') + '</section>';
      return h;
    }
    const keep = L.addDays(today, -CLIP_KEEP);
    const unit = S.clipUnit || store.get('clipUnit', 'day');
    h += '<div class="clip-unit"><div class="seg" role="group" aria-label="見る単位"><button data-act="clip-unit" data-v="day" aria-pressed="' + (unit === 'day') + '">日</button><button data-act="clip-unit" data-v="week" aria-pressed="' + (unit === 'week') + '">週</button></div></div>';
    if (unit === 'week') {
      // 1週間（月〜日）分をまとめて読み、日ごとに見出しを付けて並べる
      const ws = L.weekStart(day), we = L.addDays(ws, 6), thisWs = L.weekStart(today);
      const from = ws < keep ? keep : ws, to = we > today ? today : we;
      const key = 'w:' + ws, list = clipsNow(key, from, to);
      const pws = L.addDays(ws, -7);
      if (Array.isArray(list) && S.clipCache['w:' + pws] === undefined && L.addDays(pws, 6) >= keep && pws < clipWin()) setTimeout(() => loadClips('w:' + pws, { from: pws < keep ? keep : pws, to: L.addDays(pws, 6) }, { ahead: true }), 300);
      const shown = Array.isArray(list) ? list.filter((c) => c.st !== 'canceled' || can('anyStaff') || (me() && c.m === me().id)) : [];
      const wk = ws === thisWs ? '今週' : ws === L.addDays(thisWs, -7) ? '先週' : (Math.round((L.parse(thisWs) - L.parse(ws)) / 6048e5)) + '週前';
      h += '<div class="pbar clip-pbar"><div class="pnav"><button class="ibtn" data-act="clip-week" data-v="-1" aria-label="前の週"' + (L.addDays(ws, -1) < keep ? ' disabled' : '') + '>' + icon('back') + '</button>' +
        '<div class="plabel"><b>' + wk + '</b><span>' + mdw(ws) + '〜' + mdw(we) + (Array.isArray(list) ? '・' + list.length + '本' : '') + '</span></div>' +
        '<button class="ibtn" data-act="clip-week" data-v="1" aria-label="次の週"' + (ws >= thisWs ? ' disabled' : '') + '>' + icon('next') + '</button></div></div>';
      if (!Array.isArray(list)) return h + '<section class="block">' + clipsPending(key) + '</section>';
      if (!list.length) return h + '<section class="block"><p class="empty">' + (ws === thisWs ? '今週はまだだれも出していません。' : 'この週の動画はありません。') + '</p></section>';
      const days = [];
      for (let d = to; d >= from; d = L.addDays(d, -1)) { const l = list.filter((c) => c.d === d); if (l.length) days.push([d, l]); }
      return h + days.map(([d, l]) => '<section class="block clip-wday"><div class="block-h"><h2>' + mdw(d) + (d === today ? '<small>今日</small>' : d === L.addDays(today, -1) ? '<small>昨日</small>' : '') + '</h2><span class="count">' + l.length + '本</span></div>' +
        '<div class="clip-grid">' + l.map((c) => clipCard(c)).join('') + '</div></section>').join('');
    }
    const list = clipsNow('d:' + day, day, day);
    // 前の日の一覧も先に取っておく（「＜」ですぐ出る）。最近7日の分は手元にあるので、それより前の日だけ
    const prev = L.addDays(day, -1);
    if (Array.isArray(list) && S.clipCache['d:' + prev] === undefined && prev >= keep && prev < clipWin()) setTimeout(() => loadClips('d:' + prev, { from: prev, to: prev }, { ahead: true }), 300);
    const n = Array.isArray(list) ? list.length : (S.data.clips || []).filter((c) => c.d === day && c.st !== 'canceled').length;
    h += '<div class="pbar clip-pbar"><div class="pnav"><button class="ibtn" data-act="clip-day" data-v="-1" aria-label="前の日"' + (prev < keep ? ' disabled' : '') + '>' + icon('back') + '</button>' +
      '<div class="plabel"><b>' + (day === today ? '今日' : day === L.addDays(today, -1) ? '昨日' : (Math.round((L.parse(today) - L.parse(day)) / 864e5)) + '日前') + '</b><span>' + mdw(day) + '・' + n + '本</span></div>' +
      '<button class="ibtn" data-act="clip-day" data-v="1" aria-label="次の日"' + (day >= today ? ' disabled' : '') + '>' + icon('next') + '</button></div></div>';
    h += '<section class="block">' + (!Array.isArray(list) ? clipsPending('d:' + day)
      : list.length ? '<div class="clip-grid">' + list.map((c) => clipCard(c)).join('') + '</div>'
        : '<p class="empty">' + (day === today ? 'まだだれも出していません。' + (mePlayer() ? '「撮る」から今日の1本を出そう。' : '') : 'この日の動画はありません。') + '</p>') + '</section>';
    return h;
  }
  /** ホームの「今日の動画」に並べるもの（送っている途中の自分の動画＝仮の行も先頭に） */
  function homeStrip() {
    const today = S.data.today, l = clipsNow('d:' + today, today, today), lst = Array.isArray(l) ? l : [];
    return (S.data.clips || []).filter((c) => c.local && c.d === today && !lst.some((x) => x.id === c.id)).concat(lst);
  }
  /** ホームの「今日の動画」 */
  function homeClips() {
    if (!loginAll()) return '';
    const today = S.data.today;
    const list = clipsNow('d:' + today, today, today);
    const own = me() ? (S.data.clips || []).filter((c) => c.m === me().id && c.d === today && c.st !== 'canceled') : [];
    const mine = own.some((c) => c.st === 'ok'), wait = !mine && own.length > 0;
    const held = !mine && !wait && qMine().some((x) => L.dayOfAt(x.at) === today);
    const strip = homeStrip();
    const q = can('anyStaff') && S.data.clipQueue ? '<a class="banner warn" href="#clips/queue">' + icon('alert') + '<span>確認が要る動画が' + S.data.clipQueue + '本あります</span></a>' : '';
    return q + '<section class="block home-clips"><div class="block-h"><h2>今日の動画</h2><a class="more" href="#clips">すべて見る</a></div>' +
      (mePlayer() ? (mine ? '<p class="clip-done">' + icon('check') + '今日の1本は出しました' + (qMine().some((x) => L.dayOfAt(x.at) === today) ? '<small>' + (S.clipSending ? '<span class="spin"></span>動画を送っています…' : '動画はまだ送れていません') + '</small>' : '') + '</p>' : wait ? '<p class="clip-done wait">確認待ちです。幹部が確認すると「実施した」になります</p>' : held ? '<p class="clip-done wait">' + (S.clipSending ? '<span class="spin"></span>今日の1本を送っています…' : '今日の1本はまだ送れていません。電波のよい所で「送る」を押してください') + '</p>' : '<button class="btn primary wide cam-cta" data-act="cam-open">' + icon('cam') + '今日の1本を撮る（' + CLIP_SEC + '秒）</button>') : '') +
      homeWkCta(mine || wait || held) +
      (strip.length ? '<div class="clip-strip">' + strip.slice(0, 12).map((c) => clipCard(c)).join('') + '</div>' : Array.isArray(list) ? '<p class="empty small">まだだれも出していません。</p>' : '') + '</section>';
  }
  /** 部員ページの動画：カレンダーで見ている月の分（動画は3か月で消える） */
  const memberClipKey = (id, mo) => 'm:' + id + ':' + mo.from.slice(0, 7);
  function memberClips(id, mo) {
    if (!loginAll()) return '';
    const today = S.data.today, key = memberClipKey(id, mo), keep = L.addDays(today, -CLIP_KEEP);
    const head = '<section class="block"><div class="block-h"><h2>動画（' + +mo.from.slice(5, 7) + '月）</h2><span class="count">3か月で消えます</span></div>';
    if (mo.to < keep) return head + '<p class="empty small">この月の動画は、もう消えています（3か月で消えます）。</p></section>';
    const list = clipsNow(key, mo.from < keep ? keep : mo.from, mo.to > today ? today : mo.to, { memberId: id });
    return head + (!Array.isArray(list) ? clipsPending(key, true) : list.length ? '<div class="clip-grid">' + list.map((c) => clipCard(c, { date: true, noName: true })).join('') + '</div>' : '<p class="empty small">この月の動画はありません。</p>') + '</section>';
  }
  /** その人の、日付ごとの動画（見られるもの：消えていない・下書きでない）。部員のページのカレンダーと履歴から開く。1日に何本かあれば、実施した＞確認待ち＞取り消し、同じなら新しい方 */
  function clipDayMap(mid, mo) {
    const out = {};
    if (!loginAll()) return out;
    const rank = (c) => (c.st === 'ok' ? 3 : c.st === 'pending' ? 2 : 1);
    const ck = mo ? S.clipCache[memberClipKey(mid, mo)] : null;
    const list = (Array.isArray(ck) ? ck : []).concat((S.data.clips || []).filter((c) => c.m === mid));
    list.forEach((c) => {
      if (c.m !== mid || c.gone || c.local || c.st === 'draft') return;
      const o = out[c.d];
      if (!o || rank(c) > rank(o) || (rank(c) === rank(o) && String(c.at) > String(o.at))) out[c.d] = c;
    });
    return out;
  }
  function findClip(id) {
    for (const k of Object.keys(S.clipCache)) { const l = S.clipCache[k]; if (Array.isArray(l)) { const c = l.find((x) => x.id === id); if (c) return c; } }
    return (S.data.clips || []).find((x) => x.id === id) || (CLIPSEQ && CLIPSEQ.list.find((x) => x.id === id)) || null;
  }
  // ---------- 続けて見る（2.33.0）：一覧から開いた動画は、横に払う・「＜」「＞」・←→キーで、一覧の並びのまま前後へ ----------
  // CLIPSEQ：いま見ている並び { list（動画）, id（いま出しているもの）, queue（「確認」の一覧か）, moved（1回でも次へ進んだか） }。1本だけ開いたとき（カレンダー・履歴）は null
  let CLIPSEQ = null;
  /** 押したカードから、その一覧の並びを作る。ホームは今日の全部（画面に出ている12本より後ろも）、動画の画面は出ている全部（週は日をまたいで続く） */
  function clipSeqOf(el) {
    if (!el || !el.closest) return null;
    let list = [];
    if (el.closest('.clip-strip')) list = homeStrip();
    else if (el.closest('.clip-grid')) list = $$('#main .clip-grid .clip-card[data-id]').map((x) => findClip(x.dataset.id));
    const seen = {}; list = list.filter((c) => c && !seen[c.id] && (seen[c.id] = 1));
    return list.length > 1 || (S.route.name === 'clips' && S.route.arg === 'queue') ? { list: list, id: '', queue: S.route.name === 'clips' && S.route.arg === 'queue', moved: false } : null;
  }
  const clipAt = (id) => (CLIPSEQ ? CLIPSEQ.list.findIndex((c) => c.id === id) : -1);
  /** d：1＝次・-1＝前。端なら、行き止まりとわかる小さな動きだけ */
  function clipMove(d) {
    if (!CLIPSEQ || !$('#sheet-root .clip-player')) return;
    const c = CLIPSEQ.list[clipAt(CLIPSEQ.id) + d];
    if (!c) { const p = $('#sheet-root .clip-player'); p.classList.remove('nudge'); void p.offsetWidth; p.classList.add('nudge'); return; }
    CLIPSEQ.moved = true; tick(5);
    openClip(c.id, CLIPSEQ, d);
  }
  /** 次の1本を裏で取っておく：確認のときと、続けて見ているとき。はじめの1本のときは Wi‑Fi だけ（1本しか見ない人の通信を増やさない）。データセーバーではしない */
  function clipAhead() {
    const n = CLIPSEQ && CLIPSEQ.list[clipAt(CLIPSEQ.id) + 1], net = navigator.connection;
    if (!n || n.nv || n.gone || n.local || S.clipUrl[n.id] || S.clipLoad[n.id] || (net && net.saveData) || !(CLIPSEQ.queue || CLIPSEQ.moved || onWifi())) return;
    clipVideoUrl(n, true).catch(() => { /* 開いたときにもう一度 */ });
  }
  /** 「確認」の一覧で1本終わったら、次の動画へ。なければ閉じる。戻り値：次があれば true（自分の動画は判断できないので飛ばす） */
  function clipQueueNext(id) {
    const i = clipAt(id), my = (me() || {}).id;
    if (!CLIPSEQ || !CLIPSEQ.queue || i < 0) { closeSheet(); return false; }
    const n = CLIPSEQ.list.slice(i + 1).find((c) => c.m !== my);
    CLIPSEQ.list.splice(i, 1);
    if (!n) { closeSheet(); return false; }
    openClip(n.id, CLIPSEQ, 1);
    const b = $('#sheet-root .sheet-b'); if (b) b.scrollTop = 0; // 下のボタンを押すために動かしていても、次の動画は頭から見せる
    return true;
  }
  (function clipSwipe() { // 指で横に払う（動画の上で）。動画は指についてくる
    let st = null;
    const player = (t) => (CLIPSEQ && CLIPSEQ.list.length > 1 && t.closest ? t.closest('#sheet-root .clip-player') : null);
    document.addEventListener('touchstart', (ev) => {
      const p = ev.touches.length === 1 && player(ev.target);
      st = p ? { p: p, x: ev.touches[0].clientX, y: ev.touches[0].clientY, t: performance.now(), dx: 0, on: false } : null;
    }, { passive: true });
    document.addEventListener('touchmove', (ev) => {
      if (!st) return;
      const dx = ev.touches[0].clientX - st.x, dy = ev.touches[0].clientY - st.y;
      if (!st.on) { if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { st = null; return; } if (Math.abs(dx) < 10) return; st.on = true; st.p.classList.add('dragging'); }
      const end = !CLIPSEQ.list[clipAt(CLIPSEQ.id) + (dx < 0 ? 1 : -1)];
      st.dx = dx; st.p.style.transform = 'translateX(' + (end ? dx / 5 : dx) + 'px)';
    }, { passive: true });
    const end = (ev) => {
      const s = st; st = null;
      if (!s || !s.on) return;
      s.p.classList.remove('dragging'); s.p.style.transform = '';
      if (ev.type === 'touchend' && (Math.abs(s.dx) > 70 || (Math.abs(s.dx) > 24 && Math.abs(s.dx) / Math.max(1, performance.now() - s.t) > .4))) clipMove(s.dx < 0 ? 1 : -1);
    };
    document.addEventListener('touchend', end); document.addEventListener('touchcancel', end);
    document.addEventListener('keydown', (ev) => {
      if ((ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') || !CLIPSEQ || !$('#sheet-root .clip-player') || $('.vplayer') || /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) return;
      ev.preventDefault(); clipMove(ev.key === 'ArrowRight' ? 1 : -1);
    });
  })();
  /** 審議を押す・外す。押したらすぐ画面に出す（サーバーには裏で送る。送れなかったら元に戻す）。reason：審議の理由（任意。2.31.6） */
  async function flagSend(c, el, reason) {
    const want = !c.mine;
    clipUpdated({ id: c.id, mine: want });
    if (el) { el.classList.toggle('on', want); el.setAttribute('aria-pressed', String(want)); el.textContent = want ? '審議を取り消す' : '審議'; }
    toast(want ? '審議にしました。幹部が動画を確認します' : '審議を取り消しました');
    S.flagBusy = true;
    try { const r = await api('clipFlag', { id: c.id, on: want, reason: want ? reason || '' : '' }); clipUpdated(r.clip); }
    catch (e) {
      clipUpdated({ id: c.id, mine: !want });
      toast('審議を送れませんでした：' + e.message, 'err');
      if (e.code === 'canceled' || e.code === 'gone') { closeSheet(); S.clipCache = {}; await loadState(); render(); } // ほかの幹部が先に取り消した・消えた：一覧を読み直す（A-022）
      else if ($('.sheet [data-act="clip-flag"][data-id="' + c.id + '"]')) openClip(c.id, CLIPSEQ);
    } finally { S.flagBusy = false; }
  }
  /** 幹部に見せる「審議を押した人」（2.31.3）。理由を書いた人は、名前のあとに理由も出す（2.31.6） */
  function flagByHtml(c) {
    const fw = c.fw && typeof c.fw === 'object' ? c.fw : {};
    const nm = (id) => esc(memberName(id) || '名簿にいない人');
    if (!c.fb.some((id) => fw[id])) return '<p class="clip-flag-by">審議を押した人：' + c.fb.map(nm).join('・') + '<small>（幹部にだけ見えます）</small></p>';
    return '<div class="clip-flag-by"><p>審議を押した人<small>（名前と理由は幹部にだけ見えます）</small></p><ul class="clip-flag-why">' +
      c.fb.map((id) => '<li><b>' + nm(id) + '</b>' + (fw[id] ? '<span>' + esc(fw[id]) + '</span>' : '<span class="none">理由なし</span>') + '</li>').join('') + '</ul></div>';
  }
  /** 動画の画面を出す。続けて見ているとき（もう開いているとき）は、シートはそのままで、動画と下の説明だけを入れかえる。動画は、払った向きに横へ動く。
   *  前は1本ごとにシートを丸ごと作り直していたので、後ろの画面が一瞬すけて、下の説明の長さのちがいで動画が上下にずれていた（2.34.1） */
  function clipPut(title, player, info, dir) {
    const sh = CLIPSEQ && $('#sheet-root .sheet.clip');
    if (!sh) { openSheet(title, '<div class="clip-stage"><div class="clip-slide">' + player + '</div></div><div class="clip-info">' + info + '</div>', { cls: CLIPSEQ ? 'clip' : '' }); return; }
    const stage = $('.clip-stage', sh), nw = document.createElement('div');
    $$('.clip-slide.out', stage).forEach((x) => x.remove()); // 続けて速く払ったとき：前の動きの残り
    const old = $('.clip-slide', stage), ov = $('video', old), focused = old.contains(document.activeElement);
    nw.className = 'clip-slide'; nw.innerHTML = player;
    if (ov) { ov.onerror = null; ov.pause(); }
    stage.insertBefore(nw, old);
    if (dir && !reduceMotion()) {
      nw.classList.add(dir > 0 ? 'in-next' : 'in-prev');
      old.classList.add('out', dir > 0 ? 'to-next' : 'to-prev');
      old.inert = true; old.setAttribute('aria-hidden', 'true');
      $$('[id],[data-act]', old).forEach((x) => { x.removeAttribute('id'); x.removeAttribute('data-act'); }); // 出ていく動画が、操作や「次の動画の中身」に拾われないように
      setTimeout(() => old.remove(), 340);
    } else old.remove();
    $('.clip-info', sh).innerHTML = info;
    $('.sheet-h h2', sh).textContent = title; sh.setAttribute('aria-label', title);
    if (focused) { const b = $('.clip-nav.' + (dir < 0 ? 'prev' : 'next'), nw); if (b && !b.disabled) b.focus({ preventScroll: true }); } // キーボードで「＞」を続けて押せるように
  }
  /** seq：続けて見る並び（clipSeqOf）。dir：次へ（1）・前へ（-1）で開いたとき */
  async function openClip(id, seq, dir) {
    const c = findClip(id);
    if (!c) return;
    CLIPSEQ = seq || null;
    if (CLIPSEQ) CLIPSEQ.id = c.id;
    const at = clipAt(c.id), many = CLIPSEQ && CLIPSEQ.list.length > 1;
    const m = me(), staff = can('anyStaff'), own = m && m.id === c.m;
    const name = memberName(c.m);
    const acts = [], live = c.st !== 'canceled' && !c.gone; // 3か月たって消えた動画には、審議・確認・取り消しをしない（A-003）
    if (m && m.perm !== 'guest' && !own && live && !c.local) acts.push('<button class="btn' + (c.mine ? ' on' : '') + '" data-act="clip-flag" data-id="' + esc(c.id) + '" aria-pressed="' + !!c.mine + '">' + (c.mine ? '審議を取り消す' : '審議') + '</button>');
    if (staff && live && own) acts.push('<p class="clip-own-note">自分の動画は、ほかの幹部が確認します。</p>'); // E-005
    const wkb = own && mePlayer() && loginAll() && Array.isArray(S.wk[c.m]) && c.st !== 'canceled' ? wkDayBtn(c.m, c.d, ' small') : ''; // 2.30.0：自分の動画から、その日のやったメニューへ
    if (staff && live && !own) {
      if (c.st === 'pending' || c.nf) acts.push('<button class="btn primary" data-act="clip-approve" data-id="' + esc(c.id) + '">' + (c.st === 'pending' ? '確認して「実施した」に' : '問題なし') + '</button>');
      acts.push('<button class="btn danger" data-act="clip-cancel-open" data-id="' + esc(c.id) + '">取り消す</button>');
    }
    clipPut(name + '・' + mdw(c.d) + ' ' + (c.at || '').slice(11, 16),
      '<div class="clip-player"><video id="clip-v" data-id="' + esc(c.id) + '" playsinline muted loop autoplay' + (b64ok(S.clipThumb[c.id]) ? ' poster="data:image/jpeg;base64,' + S.clipThumb[c.id] + '"' : '') + '></video><p class="clip-load" id="clip-load"><span class="spin"></span>読み込んでいます…</p>' +
      (many ? '<button type="button" class="clip-nav prev" data-act="clip-prev" aria-label="前の動画"' + (at <= 0 ? ' disabled' : '') + '>' + icon('back') + '</button><button type="button" class="clip-nav next" data-act="clip-next" aria-label="次の動画"' + (at >= CLIPSEQ.list.length - 1 ? ' disabled' : '') + '>' + icon('next') + '</button>' +
        '<span class="clip-pos num" aria-label="' + CLIPSEQ.list.length + '本のうち' + (at + 1) + '本目">' + (at + 1) + ' / ' + CLIPSEQ.list.length + '</span>' : '') + '</div>',
      (c.st === 'pending' ? '<p class="note">取り消された日に撮り直した動画です。幹部が確認すると「実施した」になります。</p>' : '') +
      (c.st === 'canceled' ? '<p class="note err">取り消されました' + (c.why ? '（' + esc(c.why) + '）' : '') + '。</p>' : '') +
      (c.gone && c.st !== 'canceled' ? '<p class="note">3か月たったので、動画は消えました。</p>' : '') +
      (c.st !== 'canceled' && !c.local ? stampBar(c.m, 'c:' + c.id) : '') +
      (staff && !own && Array.isArray(c.fb) && c.fb.length ? flagByHtml(c) : '') + // 2.31.3・理由は 2.31.6
      (acts.length ? '<div class="toolbar clip-acts">' + acts.join('') + '</div>' : '') +
      (acts.length && acts[0].indexOf('clip-flag') >= 0 ? '<p class="clip-flag-note">「審議」は、筋トレしているように見えないときに押します。幹部が動画を見て判断します。理由も書けます（任意）。押した人の名前と理由は幹部にだけ見えます（動画を出した本人には伝わりません）。</p>' : '') +
      // 2.31.6：審議の理由（任意）。「審議」を押すと出る。空のままでも押せる
      (acts.length && acts[0].indexOf('clip-flag') >= 0 ? '<div class="clip-flag-form" id="clip-flag-form" hidden><form data-form="clipflag" class="form"><input type="hidden" name="id" value="' + esc(c.id) + '">' +
        '<label>審議の理由<span class="opt">任意・幹部にだけ見えます</span><input name="reason" maxlength="80" placeholder="例：途中から筋トレしていない" autocomplete="off"></label>' +
        '<p class="form-err" role="alert" hidden></p><div class="actions"><button type="button" class="btn" data-act="clip-flag-close">やめる</button><button class="btn primary" type="submit">審議にする</button></div></form></div>' : '') +
      '<div class="clip-cancel" id="clip-cancel" hidden><form data-form="clipcancel" class="form"><input type="hidden" name="id" value="' + esc(c.id) + '">' +
      '<label>取り消す理由<span class="opt">任意・本人に届きます</span><input name="reason" maxlength="80" placeholder="例：ジムで撮った動画ではない"></label>' +
      '<p class="form-err" role="alert" hidden></p><div class="actions"><button type="button" class="btn" data-act="clip-cancel-close">やめる</button><button class="btn danger" type="submit">取り消す</button></div></form></div>' +
      (wkb ? '<div class="toolbar clip-wk">' + wkb + '</div>' : '') +
      '<p class="hint clip-who"><a href="#member/' + encodeURIComponent(c.m) + '">' + avatarOf(c.m, 'av-sm') + esc(name) + ' さんのページへ</a></p>', dir);
    try {
      let url = S.clipUrl[c.id];
      if (!url && c.nv && own) {
        // まだ送っている途中の自分の動画は、スマホにしまってあるものを見せる
        const it = await CLIPQ.get(c.at);
        if (it && it.buf) url = clipUrlKeep(c.id, URL.createObjectURL(new Blob([it.buf], { type: it.mime })));
      }
      if (!url) url = await clipVideoUrl(c);
      const v = $('#clip-v');
      if (v && v.dataset.id === c.id) { // 待っている間に、ほかの動画へ移っていたら入れない（2.33.0）
        v.src = url;
        v.play().catch(() => {});
        v.onerror = () => { const l = $('#clip-load'); if (l) { l.hidden = false; l.textContent = 'このスマホでは再生できない形式でした（' + esc(c.id) + '）。'; } };
        const l = $('#clip-load'); if (l) l.hidden = true;
        clipAhead();
      }
    } catch (e) { const v = $('#clip-v'), l = $('#clip-load'); if (l && v && v.dataset.id === c.id) l.textContent = e.message; }
  }
  function clipUpdated(c) {
    Object.keys(S.clipCache).forEach((k) => { const l = S.clipCache[k]; if (Array.isArray(l)) { const i = l.findIndex((x) => x.id === c.id); if (i >= 0) l[i] = Object.assign({}, l[i], c); } });
    const l2 = S.data.clips || [];
    const j = l2.findIndex((x) => x.id === c.id);
    if (j >= 0) l2[j] = Object.assign({}, l2[j], c);
    const k = clipAt(c.id); if (k >= 0) CLIPSEQ.list[k] = Object.assign({}, CLIPSEQ.list[k], c); // 続けて見ている並びの控えも
  }

  // ---- 管理者：部員の登録・見るだけの人 ----
  function openRegs() {
    const list = sortMembers(S.data.members.filter((x) => x.active && x.perm !== 'admin' && (x.player || x.perm !== 'member'))); // 自分で登録する人（管理者以外）
    const reg = (S.data.regs || {});
    openSheet('部員の登録',
      '<p class="lead-line small">部員（マネージャー・主将・副主将も）は自分で名前を選んで登録します。本人ではない人が登録していたら「登録を消す」を押してください。本人がもう一度登録できます。</p>' +
      '<p class="reg-n"><b>登録済み ' + list.filter((x) => reg[x.id]).length + ' / ' + list.length + '人</b>' + (list.some((x) => !reg[x.id]) ? '<small>まだの人：' + list.filter((x) => !reg[x.id]).map((x) => esc(x.name)).join('、') + '</small>' : '<small>全員が登録しました</small>') + '</p>' +
      '<ul class="exlist">' + list.map((x) => '<li><span class="ex-r"><b>' + esc(x.name) + '</b><small>' + esc(x.grade || '') + (x.perm !== 'member' ? '・' + PERM[x.perm] : '') + '・' + (reg[x.id] ? '登録済み' : '未登録') + '</small></span>' +
        (reg[x.id] ? '<span class="pr-a"><button class="btn small" data-act="unreg" data-id="' + x.id + '">登録を消す</button></span>' : '<span></span>') + '</li>').join('') + '</ul>', { wide: true });
  }
  async function openGuests() {
    const g = S.data.guests || [];
    openSheet('見るだけの人',
      '<p class="lead-line small">監督・コーチ・OB など、部員名簿にいない人の登録です。ランキング・カレンダー・動画を見られます（動画は出せません）。作ると最初の暗証番号が出るので、本人に直接伝えてください。</p>' +
      (g.length ? '<ul class="exlist">' + g.map((x) => '<li><span class="ex-r"><b>' + esc(x.name) + '</b><small>' + esc(x.note || '') + '</small></span><span class="pr-a">' +
        '<button class="btn small" data-act="guest-reissue" data-id="' + esc(x.id) + '">暗証番号を出し直す</button><button class="textbtn" data-act="guest-del" data-id="' + esc(x.id) + '">消す</button></span></li>').join('') + '</ul>' : '<p class="empty small">まだいません。</p>') +
      '<form data-form="guest" class="form"><label>名前<input name="name" maxlength="30" required></label><label>メモ<span class="opt">任意</span><input name="note" maxlength="60" placeholder="例：監督"></label>' +
      '<p class="form-err" role="alert" hidden></p><div class="actions"><button class="btn primary" type="submit">追加して暗証番号を出す</button></div></form>', { wide: true });
  }
  function lockedView() {
    return '<div class="gate"><div class="boot-mark" aria-hidden="true">' + jersey({ num: '', front: true }) + '</div><h1>KURFC 筋トレ</h1>' +
      '<form data-form="gate" class="form"><label>部の合言葉<input type="password" name="pass" autocomplete="off" required autofocus></label>' +
      '<p class="form-err" hidden></p><button class="btn primary wide" type="submit">開く</button></form>' +
      '<button class="linkbtn" data-act="login">管理者・マネージャー・主将・副主将のログイン</button></div>';
  }

  function putStamp(x) {
    if (!S.stampMap) S.stampMap = {};
    S.stampMap[x.t + '|' + x.e] = x;
    const list = S.data.stamps || (S.data.stamps = []);
    const i = list.findIndex((y) => y.t === x.t && y.e === x.e);
    if (i >= 0) list[i] = Object.assign({}, list[i], x); else list.push(Object.assign({ at: '' }, x));
    $$('.stamps').forEach((b) => { if (b.dataset.t === x.t && b.dataset.e === x.e) b.outerHTML = stampBar(x.t, x.e, { small: b.classList.contains('small') }); });
  }
  const STAMP_BUSY = {};
  /** スタンプを押したときの小さな演出 */
  function burst(r, k) {
    const span = document.createElement('span');
    span.className = 'burst'; span.textContent = (STAMPS.find((x) => x[0] === k) || ['', '✨'])[1];
    span.style.left = (r.left + r.width / 2) + 'px'; span.style.top = r.top + 'px';
    document.body.appendChild(span); setTimeout(() => span.remove(), 700);
  }
  function rerenderKeepGuide() {
    if (S.data) render();
    if (SETUP) renderSetup(); else if ($('#guide-root').innerHTML && !$('#guide-root .icon-ask')) openGuide(guideStep);
  }

