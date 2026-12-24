/* KURFC 筋トレ — Service Worker（ホーム画面に置いたときの起動を速くし、電波が弱くても画面を出す）
 *  画面（index.html）… しまっておいたもの優先（2.34.0。前はネット優先で、電波が弱いと何秒も何も出なかった）。新しい版は、ブラウザがこのファイル（sw.js）の変化に気づくと、
 *    裏で全部取ってそろえてから切りかわる（開いた直後ならすぐ・使っている途中なら「更新する」か、次に開いたとき）
 *  css・js・画像（?v=版 付き）… しまっておいたもの優先。無ければ取りに行ってしまう
 *  フォント … しまっておいたもの優先
 *  サーバー（script.google.com）への通信 … 触らない（いつもネット）
 *  通知（push）… 中身は来ないので、サーバー（pushInbox）に取りに行って表示する
 *  動画（Background Sync・Android）… 画面を閉じても、端末にしまった動画をサーバーに送る
 * 版を上げるときは VERSION と、index.html の ?v= を一緒に変える。 */
const VERSION = '2.34.0-t2';
try { importScripts('config.js?v=' + VERSION); } catch (e) { /* 読めなくても画面はしまっておいたもので動く */ }
// テスト環境（KINTORE_STORE = 'kintoreTest'）は、本番としまう場所の名前を分ける（同じ github.io の中なので）
const CPREFIX = (self.KINTORE_STORE || 'kintore') + '-';
const CACHE = CPREFIX + VERSION;
const SHELL = ['./', 'style.css?v=' + VERSION, 'app.js?v=' + VERSION, 'logic.js?v=' + VERSION, 'config.js?v=' + VERSION,
  'crest.webp?v=1', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];

// 新しい版をそろえる。どれも、ブラウザの控え（GitHub Pages は10分）を使わずに取り直す。
// ページは版の番号を付けて取り、中身の版も確かめる：配信網に前のページが残っていると、新しい版の中に古いページをしまってしまい、次の版まで古い画面のままになる。
// ちがっていたら今回はやめる（前の版のまま動く）。次に開いたとき・表示に戻ったときに、ブラウザがもう一度ためす
async function fetchShell() {
  const c = await caches.open(CACHE), fresh = (u) => fetch(new Request(u, { cache: 'reload' })).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r; });
  const html = await (await fresh('./?v=' + VERSION)).text();
  if (html.indexOf('app.js?v=' + VERSION) < 0) throw new Error('ページがまだ前の版');
  await Promise.all(SHELL.filter((u) => u !== './').map(async (u) => {
    const r = await fresh(u);
    if (u.indexOf('app.js') === 0 && (await r.clone().text()).indexOf(VERSION) < 0) throw new Error('app.js がまだ前の版');
    await c.put(u, r);
  }));
  await c.put('./', new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })); // ページは最後に
}
self.addEventListener('install', (e) => {
  e.waitUntil(fetchShell());
  // すぐには切り替えない（画面の「更新する」で切り替える）。初めての登録のときだけはすぐ使う
  if (!self.registration.active) self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.indexOf(CPREFIX) === 0 && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// 画面からの知らせ：skipWaiting／下書きの結果（待っている送る係をすぐ起こす）
const DRAFT_WAIT = {}, DRAFT_SEEN = {};
self.addEventListener('message', (e) => {
  const d = e.data;
  if (d === 'skipWaiting') { self.skipWaiting(); return; }
  if (d && d.draftRes && d.at) { DRAFT_SEEN[d.at] = d.draftRes; if (DRAFT_WAIT[d.at]) DRAFT_WAIT[d.at](); } // 待つ前に届いた知らせも覚えておく
});

function fromCacheFirst(req) {
  return caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  }));
}
// しまったページがないとき（ブラウザが消した など）だけ、ネットから取る
function networkFirst(req, e) {
  const fromCache = () => caches.match('./').then((hit) => hit || caches.match(req));
  const net = fetch(req).then((res) => {
    if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./', copy)); }
    return res;
  });
  if (e) e.waitUntil(net.catch(() => {}));
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done && r) { done = true; resolve(r); } };
    const t = setTimeout(() => { fromCache().then(finish); }, 3000);
    net.then((res) => { clearTimeout(t); finish(res); })
      .catch(() => { clearTimeout(t); fromCache().then((hit) => { if (hit) finish(hit); else finish(Response.error()); }); });
  });
}
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) { e.respondWith(fromCacheFirst(req)); return; }
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    const root = new URL('./', self.registration.scope).pathname;
    if (url.pathname !== root && url.pathname !== root + 'index.html') return; // アプリの画面のほか（動画などのファイルを直接開いたとき）は、そのままネットから（2.34.0）
    e.respondWith(caches.open(CACHE).then((c) => c.match('./')).catch(() => null).then((hit) => hit || networkFirst(req, e)));
    return;
  }
  if (/\/sw\.js$/.test(url.pathname)) return;
  if (/\/media\//.test(url.pathname) && !/\.json$/.test(url.pathname)) return; // 動画は分割して読むので、Service Worker を通さない（種目の一覧・辞典の .json はしまっておく）
  e.respondWith(fromCacheFirst(req));
});

// ---------- 通知 ----------
let lastShown = null; // いちばん最近に出した通知（{m, at}）。中身が空だったとき（前の通知といっしょに受け取り済み）に使う
async function fetchInbox() {
  const sub = await self.registration.pushManager.getSubscription();
  const r = await fetch(self.KINTORE_API, { method: 'POST', body: JSON.stringify({ op: 'pushInbox', endpoint: sub ? sub.endpoint : '' }), redirect: 'follow' });
  const j = await r.json();
  return (j && j.messages) || [];
}
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let msgs = [];
    try { if (e.data) { const j = e.data.json(); if (j && j.title) msgs = [j]; } } catch (x) { /* 中身なし */ }
    if (!msgs.length && self.KINTORE_API) {
      try { msgs = await fetchInbox(); } catch (x) { msgs = []; }
      // 中身がまだ届いていないことがある：少し待ってもう1回
      if (!msgs.length) { await new Promise((r) => setTimeout(r, 1500)); try { msgs = await fetchInbox(); } catch (x) { msgs = []; } }
    }
    if (!msgs.length && lastShown && Date.now() - lastShown.at < 3 * 60 * 1000) {
      // 続けて届いた通知の中身は、前の通知といっしょにもう受け取って出してある：同じものを静かに出し直す（音は鳴らさない）
      const m = lastShown.m;
      await self.registration.showNotification(m.title, { body: m.body || '', tag: m.tag || 'kintore', renotify: false, silent: true, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', lang: 'ja', data: { url: m.url || './' } });
      return;
    }
    if (!msgs.length) msgs = [{ title: '🔔 KURFC 筋トレ', body: '新しいお知らせがあります。開いて確かめてください。', url: './', tag: 'kintore' }];
    for (const m of msgs.slice(-3)) {
      await self.registration.showNotification(m.title, { body: m.body || '', tag: m.tag || undefined, renotify: !!m.tag, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', lang: 'ja', data: { url: m.url || './' } });
      if (m.tag !== 'kintore') lastShown = { m, at: Date.now() };
    }
  })());
});
// ブラウザが通知の宛先を作り直したとき、サーバーの登録を新しい宛先に移す
self.addEventListener('pushsubscriptionchange', (e) => {
  e.waitUntil((async () => {
    const old = e.oldSubscription;
    let sub = e.newSubscription;
    if (!sub && old && old.options) { try { sub = await self.registration.pushManager.subscribe(old.options); } catch (x) { return; } }
    if (!sub || !old || !self.KINTORE_API) return;
    try { await fetch(self.KINTORE_API, { method: 'POST', body: JSON.stringify({ op: 'pushMove', old: old.endpoint, sub: sub.toJSON() }), redirect: 'follow' }); } catch (x) { /* 次に画面を開いたときに登録し直す */ }
  })());
});
/** 通知を押したときに開く URL。アプリの中のページだけ（外のページ・読めない URL なら、アプリのホーム：E-018） */
function notifUrl(raw) {
  const scope = self.registration.scope;
  try { const u = new URL(raw || './', scope).href; if (u.indexOf(scope) === 0) return u; } catch (x) { /* 読めない URL */ }
  return scope;
}
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = notifUrl(e.notification.data && e.notification.data.url);
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) { if (c.url.indexOf(self.registration.scope) === 0 && 'focus' in c) { await c.focus(); if ('navigate' in c) { try { await c.navigate(url); } catch (x) { /* noop */ } } return; } }
    await self.clients.openWindow(url);
  })());
});

// ---------- 動画を送る（Android の Chrome。画面を閉じても送る） ----------
// 画面が IndexedDB（<KINTORE_STORE>.clips）にしまった動画を、1本ずつ送る。送れたら消す
const CLIP_DB = (self.KINTORE_STORE || 'kintore') + '.clips';
function clipDb() {
  return new Promise((ok) => {
    try {
      const r = indexedDB.open(CLIP_DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('q', { keyPath: 'at' });
      r.onsuccess = () => ok(r.result); r.onerror = () => ok(null);
    } catch (e) { ok(null); }
  });
}
function clipTx(db, mode, fn) {
  return new Promise((ok) => {
    try {
      const tx = db.transaction('q', mode), r = fn(tx.objectStore('q'));
      tx.oncomplete = () => ok(r && 'result' in r ? r.result : undefined);
      tx.onerror = tx.onabort = () => ok(undefined);
    } catch (e) { ok(undefined); }
  });
}
function bufToB64(buf) {
  const a = new Uint8Array(buf); let s = '';
  for (let i = 0; i < a.length; i += 0x8000) s += String.fromCharCode.apply(null, a.subarray(i, i + 0x8000));
  return btoa(s);
}
async function clipTell(msg, note) {
  const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const shown = list.filter((c) => c.visibilityState === 'visible');
  list.forEach((c) => c.postMessage(msg));
  // 画面を見ていないときは通知で知らせる（通知を許可している人だけ）
  if (!shown.length && note && self.Notification && Notification.permission === 'granted') {
    try { await self.registration.showNotification(note.title, { body: note.body, tag: 'clip', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', lang: 'ja', data: { url: './' } }); } catch (e) { /* noop */ }
  }
}
// 2.31.5：動画を送る通信の待ち時間（画面の 00-core.js の CLIP_TRY と同じ）。止まったら次の時間で送り直す
const CLIP_TRY_SW = { clipStart: [12000, 15000, 20000], clipUpload: [25000, 30000, 45000] };
/** 動画を送れなかったことを操作履歴に残す（2.31.5。画面を閉じていても残せるように、裏の係から直接送る）。届かなくてもかまわない */
function clipReport(it, stage, j, why, dropped) {
  try {
    const W = { network: 'つながらない', timeout: '返事が来ない', busy: '混み合い', auth: 'ログインが切れた', other: 'エラー' };
    const msg = '動画を送れなかった：' + stage + '・' + W[why] + '（' + String((j && j.error) || 'network').slice(0, 20) + (j && j.n ? '・' + j.n + '回' : '') +
      (j && j.ms ? '・' + Math.round(j.ms / 1000) + '秒' : '') + '・裏で送る係）' + (dropped ? '・送れない動画として外した：' + String((j && j.message) || '').slice(0, 60) : '・あとで自動で送る') +
      '・撮影 ' + String(it.at || '').slice(5, 16);
    fetch(self.KINTORE_API, { method: 'POST', body: JSON.stringify({ op: 'clientError', device: it.device || '', token: it.token || '', message: msg, src: 'sw', line: 0, page: '#clips', version: VERSION, ua: (/Android/.test((self.navigator && self.navigator.userAgent) || '') ? 'Android' : 'スマホ') + '・裏で送る係' }) }).catch(() => {});
  } catch (e) { /* 記録できなくても送る仕事は止めない */ }
}
async function sendClips() {
  if (!self.KINTORE_API) return;
  const db = await clipDb();
  if (!db) return;
  const items = (await clipTx(db, 'readonly', (st) => st.getAll())) || [];
  let retry = false;
  for (const it of items) {
    if (!(await clipTx(db, 'readonly', (st) => st.get(it.at)))) continue; // 画面が先に送った
    // Google が混んでいて断られた（エラーの画面（HTML）・429・5xx・ロック待ち）ときは、少し待って2回までやり直す（F-007）。
    // clipStart・clipUpload は同じ動画を送り直しても二重にならない
    // 2.31.5：返事が来ないまま止まる（Google 側。本番の実行数に「失敗・0秒」）ことがあるので、待つ時間に上限をつけて、止まったらすぐ送り直す
    // （前は上限がなく、止まると長く待ち続けていた）。電波が一瞬切れたときは、1.5秒待って1回だけ送り直す。画面の api と同じ考え方
    const post = async (body) => {
      const tries = (CLIP_TRY_SW[body.op] || [30000]).map((ms) => ms * (+it.tryScale || 1)); // tryScale：開発用サーバーのテストだけ（画面が入れる）
      let timedOut = 0, netErr = 0, n = 0;
      const t0 = Date.now();
      for (let k = 0; ; k++) {
        let j = null, busy = false;
        const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), tries[Math.min(timedOut, tries.length - 1)]);
        n++;
        try {
          const r = await fetch(self.KINTORE_API, { method: 'POST', redirect: 'follow', signal: ctl.signal, body: JSON.stringify(Object.assign({ device: it.device || '', token: it.token || '', mime: it.mime, thumb: it.thumb || '', recordedAt: it.at, code: it.code }, body)) });
          try { j = await r.json(); } catch (e) { if (ctl.signal.aborted) { clearTimeout(timer); if (timedOut < tries.length - 1) { timedOut++; k--; continue; } return { ok: false, error: 'timeout', n: n, ms: Date.now() - t0 }; } busy = true; }
        } catch (e) {
          clearTimeout(timer);
          if (ctl.signal.aborted) { if (timedOut < tries.length - 1) { timedOut++; k--; continue; } return { ok: false, error: 'timeout', n: n, ms: Date.now() - t0 }; } // 返事が来ない（Google 側で止まった）
          if (!netErr) { netErr++; k--; await new Promise((ok) => setTimeout(ok, 1500)); continue; }
          return null; // 電波が無い
        }
        clearTimeout(timer);
        if (j && j.error === 'busy') busy = true;
        if (!busy) return j;
        if (k >= 2) return j || { ok: false, error: 'busy', message: 'サーバーが混み合っています。' }; // やり直してもだめ（電波ではなくサーバーの混み合い）
        await new Promise((ok) => setTimeout(ok, (k ? 3000 : 1200) + Math.random() * 1500));
      }
    };
    let stage = '①（実施した）';
    let j = null;
    const tm = { at: it.at, by: '裏（Service Worker）', kb: Math.round(it.buf.byteLength / 1024) };
    // 1. 小さいデータだけ先に送る → すぐ「実施した」
    if (!it.started) {
      const s0 = Date.now();
      j = await post({ op: 'clipStart' });
      tm.start = Date.now() - s0; if (j && j.t) tm.startSrv = j.t;
      if (j && j.error === 'unknown_op') { it.started = true; j = null; } // サーバーが古い：動画といっしょに1回で送る
      else if (j && j.ok) {
        it.started = true;
        // 画面がこの間に書いた下書きの結果（draftRes）を消さないよう、1つの取引の中で読んでから書く
        await clipTx(db, 'readwrite', (st) => {
          const g = st.get(it.at);
          g.onsuccess = () => { if (g.result) { if (g.result.draftRes) it.draftRes = g.result.draftRes; st.put(Object.assign(g.result, { started: true })); } };
          return null;
        });
        await clipTell({ clip: 'started', at: it.at, m: it.m, thumb: it.thumb, r: j }, null);
      }
    }
    // 下書き（撮ってすぐ画面が送った分）で動画がもう届いていれば、送らない
    let have = !!(j && j.ok && j.clip && j.clip.nv === 0);
    if (!have && it.started && it.drafting) {
      // 画面が下書きの結果を書いてくれるのを待つ（0.3秒ごとに見る。最大15秒）
      let res = it.draftRes || DRAFT_SEEN[it.at] || '';
      for (let i = 0; i < 50 && !res; i++) {
        // 0.3秒ごとに見る。画面が「結果を書いた」と知らせてくれたら、すぐ見る
        await new Promise((ok) => { const t = setTimeout(ok, 300); DRAFT_WAIT[it.at] = () => { clearTimeout(t); ok(); }; });
        delete DRAFT_WAIT[it.at];
        const cur = await clipTx(db, 'readonly', (st) => st.get(it.at));
        res = (cur && cur.draftRes) || DRAFT_SEEN[it.at] || '';
      }
      if (res === 'have') { // 下書きの動画が、出した行についた
        have = true;
        if (j && j.clip) j = Object.assign({}, j, { clip: Object.assign({}, j.clip, { nv: 0 }) });
      }
      else if (res !== 'fail') {
        // 下書きの行ができた・結果がわからない：サーバーに確かめ直す（行が2つならまとめてくれる）
        for (const wait of res === 'draft' ? [0, 3000] : [0, 3000, 6000]) {
          if (wait) await new Promise((ok) => setTimeout(ok, wait));
          const j2 = await post({ op: 'clipStart' });
          if (j2 && j2.ok && j2.clip && j2.clip.nv === 0) { have = true; j = j2; break; }
        }
      }
    }
    if (have) { tm.skip = true; it.started = false; }
    // 2. 動画を送る
    if (it.started) {
      stage = '動画';
      const s1 = Date.now(); const data = bufToB64(it.buf); tm.prep = Date.now() - s1;
      const s2 = Date.now(); j = await post({ op: 'clipUpload', data: data }); tm.upload = Date.now() - s2; if (j && j.t) tm.uploadSrv = j.t;
    }
    if (j && j.ok) {
      await clipTx(db, 'readwrite', (st) => st.delete(it.at));
      const day = it.at.slice(5, 7).replace(/^0/, '') + '/' + it.at.slice(8, 10).replace(/^0/, '');
      await clipTell({ clip: 'sent', at: it.at, m: it.m, thumb: it.thumb, r: j, tm: tm }, { title: '🎥 動画を送りました', body: j.pending ? '幹部の確認待ちです（確認されると「実施した」になります）' : day + 'は「実施した」になりました' });
    } else if (j && /^(bad_|too_|not_|forbidden)/.test(String(j.error || ''))) {
      await clipTx(db, 'readwrite', (st) => st.delete(it.at));
      clipReport(it, stage, j, 'other', true);
      await clipTell({ clip: 'dropped', at: it.at, m: it.m, message: j.message }, { title: '⚠️ 動画を送れませんでした', body: j.message || '' });
    } else {
      // 電波が無い・サーバーが混んでいる・返事が来ない → あとでもう一度（ログインが切れたときは、開いたときに画面が送る）
      const why = !j ? 'network' : j.error === 'busy' ? 'busy' : j.error === 'auth' ? 'auth' : j.error === 'timeout' ? 'timeout' : 'other';
      clipReport(it, stage, j, why, false);
      await clipTell({ clip: 'wait', at: it.at, m: it.m, busy: why === 'busy', why: why }, null); // 画面の言い方を、わけに合わせる（2.31.5）
      if (why === 'auth') continue; // その人のログインが切れている：次の動画へ（動画ごとに、撮った人の印（token）で送っている。2.32.0-t20）
      retry = true;
      break;
    }
  }
  if (retry) throw new Error('あとで送り直す');
}
self.addEventListener('sync', (e) => {
  if (e.tag !== 'clips') return;
  const run = () => sendClips();
  e.waitUntil(self.navigator && self.navigator.locks && self.navigator.locks.request ? self.navigator.locks.request((self.KINTORE_STORE || 'kintore') + '.clip-send', run) : run());
});
