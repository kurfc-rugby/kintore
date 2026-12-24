// 開発用：Apps Script の環境をまねて gas/Code.gs を Node 上で動かす（本番のデータには触らない）
//   const gas = require('./mock-gas').create(); gas.api({op:'state'});
// 再現しているもの：筋トレのスプレッドシート、会計アプリのスプレッドシート（共通名簿の「部員」シート）、
// 共通名簿ライブラリ（KurfcRoster。プロパティ・キャッシュ・ロックはライブラリ専用の別物）、プロパティ、キャッシュ、ロック。
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
function mkBlob(buf, type) { return { _buf: buf, getBytes: () => Array.from(buf).map((b) => (b > 127 ? b - 256 : b)), getDataAsString: () => buf.toString('utf8'), getContentType: () => type }; }

const MASTER_ID = '1cBIdb6Wl7ifMBBkS5SVkPL_GhcVQRCuKAyz0mEto-I8';

function create(opts) {
  opts = opts || {};
  const clock = { offset: 0 };
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(...a) { if (a.length === 0) super(RealDate.now() + clock.offset); else super(...a); }
    static now() { return RealDate.now() + clock.offset; }
  }

  // ---------- スプレッドシート ----------
  const stats = { reads: 0, writes: 0 };
  class Range {
    constructor(sh, r, c, nr, nc) { this.sh = sh; this.r = r; this.c = c; this.nr = nr; this.nc = nc; }
    getValues() {
      stats.reads++; this.sh.reads = (this.sh.reads || 0) + 1;
      const out = [];
      for (let i = 0; i < this.nr; i++) {
        const row = this.sh.data[this.r - 1 + i] || [];
        const o = [];
        for (let j = 0; j < this.nc; j++) { const v = row[this.c - 1 + j]; o.push(v === undefined ? '' : v); }
        out.push(o);
      }
      return out;
    }
    getValue() { return this.getValues()[0][0]; }
    setValues(vals) {
      if (this.r - 1 + this.nr > this.sh.maxRows) throw new Error('範囲の座標がシートの大きさを超えています（' + (this.r - 1 + this.nr) + '行目 > ' + this.sh.maxRows + '行）');
      if (vals.length !== this.nr || vals.some((v) => v.length !== this.nc)) throw new Error('setValues: 大きさが合いません');
      for (let i = 0; i < this.nr; i++) {
        while (this.sh.data.length < this.r + i) this.sh.data.push([]);
        const row = this.sh.data[this.r - 1 + i];
        for (let j = 0; j < this.nc; j++) {
          let v = vals[i][j];
          if (typeof v === 'string') {
            if (/^[=+]/.test(v)) throw new Error('数式として解釈される値が書き込まれました: ' + v);
            if (v[0] === "'") v = v.slice(1);
          }
          while (row.length < this.c - 1 + j) row.push('');
          row[this.c - 1 + j] = v;
        }
      }
      stats.writes++; this.sh.writes++;
      return this;
    }
    setValue(v) { return this.setValues([[v]]); }
    clearContent() { for (let i = 0; i < this.nr; i++) { const row = this.sh.data[this.r - 1 + i]; if (!row) continue; for (let j = 0; j < this.nc; j++) if (this.c - 1 + j < row.length) row[this.c - 1 + j] = ''; } return this; }
    setNumberFormat() { return this; }
    setFontWeight() { return this; }
    setBackground() { return this; }
    setFontColor() { return this; }
    insertCheckboxes() { this.sh.checkboxCells = (this.sh.checkboxCells || 0) + 1; return this; }
  }
  class Sheet {
    constructor(name) { this.name = name; this.data = []; this.writes = 0; this.maxRows = 1000; }
    getName() { return this.name; }
    setName(n) { this.name = n; return this; }
    getLastRow() { let n = this.data.length; while (n > 0 && this.data[n - 1].every((v) => v === '' || v === undefined)) n--; return n; }
    getLastColumn() { let m = 0; this.data.forEach((r) => { for (let i = r.length; i > 0; i--) if (r[i - 1] !== '' && r[i - 1] !== undefined) { if (i > m) m = i; break; } }); return m; }
    getMaxRows() { return this.maxRows; }
    insertRowsAfter(after, n) { this.maxRows += n; if (after < this.data.length) this.data.splice(after, 0, ...Array.from({ length: n }, () => [])); return this; }
    getMaxColumns() { return this.maxCols || 26; }
    deleteColumns(at, n) { this.maxCols = (this.maxCols || 26) - n; this.data.forEach((r) => r.splice(at - 1, n)); }
    getDataRange() { return new Range(this, 1, 1, Math.max(this.getLastRow(), 1), Math.max(this.getLastColumn(), 1)); }
    getRange(r, c, nr, nc) { return new Range(this, r, c, nr || 1, nc || 1); }
    /** とびとびのマス（'B5' の形）をまとめて（2.32.0-t17） */
    getRangeList(list) {
      const cells = list.map((a) => { const m = /^([A-Z]+)(\d+)$/.exec(a); if (!m) throw new Error('範囲が正しくありません: ' + a); let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64; return new Range(this, +m[2], c, 1, 1); });
      const rl = { clearContent: () => { cells.forEach((x) => x.clearContent()); return rl; }, setValue: (v) => { cells.forEach((x) => x.setValue(v)); return rl; } };
      return rl;
    }
    appendRow(arr) { new Range(this, this.getLastRow() + 1, 1, 1, arr.length).setValues([arr]); return this; }
    deleteRow(r) { this.data.splice(r - 1, 1); this.maxRows--; this.writes++; }
    deleteRows(r, n) { this.data.splice(r - 1, n); this.maxRows -= n; this.writes++; }
    setFrozenRows() {}
  }
  class Spreadsheet {
    constructor(id) { this.id = id; this.sheets = [new Sheet('シート1')]; }
    getId() { return this.id; }
    getSheetByName(n) { return this.sheets.find((s) => s.name === n) || null; }
    insertSheet(n, at) { const s = new Sheet(n); if (at === undefined) this.sheets.push(s); else this.sheets.splice(at, 0, s); return s; }
    getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id + '/edit'; }
    getSheets() { return this.sheets; }
    deleteSheet(s) { this.sheets = this.sheets.filter((x) => x !== s); }
    toast() {}
  }
  const ss = new Spreadsheet('MOCK_KINTORE');
  const master = new Spreadsheet(MASTER_ID);
  master.sheets = [new Sheet('部員')];
  master.sheets[0].data = [['名前', '学年', '役割', '在籍', '表示順']];
  const books = { MOCK_KINTORE: ss };
  books[MASTER_ID] = master;

  // ---------- サービス ----------
  function propStore() {
    const props = {};
    // 本物と同じく、値は9KBまで・全部で500KBまで（テストでは _quota で小さくできる）
    const size = (o) => Object.keys(o).reduce((n, k) => n + k.length + String(o[k]).length, 0);
    const fits = (next) => { if (size(next) > (api._quota || 500 * 1024)) throw new Error('Exceeded maximum stored data'); };
    const api = { getProperty: (k) => (k in props ? props[k] : null),
      setProperty: (k, v) => { if (String(v).length > 9000) throw new Error('プロパティの値が大きすぎます'); fits(Object.assign({}, props, { [k]: String(v) })); props[k] = String(v); },
      deleteProperty: (k) => { delete props[k]; }, getKeys: () => Object.keys(props), getProperties: () => Object.assign({}, props),
      setProperties: (o, del) => {
        Object.keys(o).forEach((k) => { if (String(o[k]).length > 9000) throw new Error('プロパティの値が大きすぎます'); });
        fits(Object.assign(del ? {} : Object.assign({}, props), o));
        if (del) Object.keys(props).forEach((k) => delete props[k]);
        Object.keys(o).forEach((k) => { props[k] = String(o[k]); });
      }, _all: props, _size: () => size(props) };
    return api;
  }
  function cacheStore() {
    const c = {};
    const size = (v) => { if (String(v).length > 100000) throw new Error('キャッシュの値が大きすぎます'); };
    // 同時に動くまね（F-002）：決まった鍵を読んだ直後に、別の実行を差し込む（読んだ値は差し込む前のもの）
    const peek = (keys) => { const h = cacheHook; if (h && keys.some((k) => h.re.test(k))) { cacheHook = null; runOther(h.other); } };
    return { get: (k) => { const v = (k in c ? c[k] : null); peek([k]); return v; }, put: (k, v) => { size(v); c[k] = String(v); }, remove: (k) => { delete c[k]; },
      putAll: (o) => { Object.keys(o).forEach((k) => { size(o[k]); c[k] = String(o[k]); }); },
      getAll: (keys) => { const o = {}; keys.forEach((k) => { if (k in c) o[k] = c[k]; }); peek(keys); return o; },
      removeAll: (keys) => { keys.forEach((k) => delete c[k]); },
      clear: () => { Object.keys(c).forEach((k) => delete c[k]); }, _all: c };
  }
  // ロック：1つの実行の中では待たない（持っていたら即エラー）。差し込んだ別の実行（runOther）は、
  // 本物と同じくロックが空くまで待ち、ロックを放したときに動く
  function lockStore(name, st) {
    st = st || { held: false, waiters: [] };
    return { _st: st, getScriptLock: () => ({
      waitLock: () => { if (st.held) throw new Error('lock ' + name); st.held = true; },
      tryLock: () => { if (st.held) return false; st.held = true; return true; },
      hasLock: () => st.held,
      releaseLock: () => { const was = st.held; st.held = false; if (was) st.waiters.splice(0).forEach((f) => f()); } }) };
  }
  let cacheHook = null;
  const kLock = { held: false, waiters: [] };
  /** 別の実行として f を動かす（いまの実行の REQ_ は外して、あとで戻す）。いまロックを持っていたら、放すまで待たせる */
  function runOther(f) {
    if (kLock.held) { kLock.waiters.push(() => runOther(f)); return; }
    sandbox.__req = vm.runInContext('REQ_', sandbox);
    vm.runInContext('REQ_ = null;', sandbox);
    try { f(); } finally { vm.runInContext('REQ_ = __req; __req = undefined;', sandbox); }
  }
  const props = propStore(), cache = cacheStore();
  const push = { sent: [], triggers: [], respond: () => 201 };
  // AI（Gemini）のまね（2.32.0）。respond(model, body) が { code, json } を返す。sent に送った中身を残す
  // 2.32.0-t9：添付（Files API のまね）。start → upload（分けて）→ finalize でファイルができる。動画は2回見に来るまで PROCESSING。
  // files：置いたファイル（name → { mime, size, state, gets }）・ups：途中のアップロード・upFail：次の n 回のアップロードを code で断る
  const ai = { sent: [], files: {}, ups: {}, upN: 0, upFail: null, fileGets: 0, gran: 262144, respond: (model, body) => {
    const lp = body.contents[body.contents.length - 1].parts, last = (lp.filter((p) => typeof p.text === 'string').pop() || { text: '' }).text;
    const who = (last.match(/部員[A-Z]+/) || [])[0];
    let text = 'テストのAIの答えです。' + (who ? who + 'は今週がんばっています。' : '') + '\n\n## ポイント\n- **フォーム**を先に固める\n- 重さは少しずつ上げる\n\n気になるときはトレーナーに相談してください。（' + model + '）';
    // 2.32.0-t8：答えの形（JSON：answer・next・title）を頼まれたら、その形で返す。題は【会話の題がいる】のときだけ。答え方（【答え方】）は答えの頭に出す
    const fds = lp.filter((p) => p.fileData);
    if (fds.length) text = 'テストのAIの答えです。添付を見ました（' + fds.map((p) => p.fileData.mimeType).join('・') + '）。\n\n- **フォーム**はよいです';
    if (body.generationConfig && body.generationConfig.responseMimeType === 'application/json') {
      const st = (last.match(/【答え方】([^。\n]+)/) || [])[1];
      if (st) text = '（' + st + '）' + text;
      text = JSON.stringify({ answer: text, next: ['もっとくわしく', '初心者向けにして'], title: /【会話の題がいる】/.test(last) ? (who ? who + 'のこと' : 'テストの会話') : '' });
    }
    return { code: 200, json: { modelVersion: model, candidates: [{ content: { parts: [{ text: text }] } }] } };
  } };
  const libProps = propStore(), libCache = cacheStore();
  const uiLog = [];
  const Utilities = {
    DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
    computeDigest: (alg, s) => Array.from(crypto.createHash('sha256').update(typeof s === 'string' ? Buffer.from(s, 'utf8') : Buffer.from(s.map((b) => b & 255))).digest()).map((b) => (b > 127 ? b - 256 : b)),
    computeHmacSha256Signature: (v, k) => Array.from(crypto.createHmac('sha256', Buffer.from(k.map((b) => b & 255))).update(Buffer.from(v.map((b) => b & 255))).digest()).map((b) => (b > 127 ? b - 256 : b)),
    getUuid: () => crypto.randomUUID(),
    sleep: () => {},
    newBlob: (data, type, name) => { const b = mkBlob(typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data.map((x) => x & 255)), type); b.getName = () => name || ''; return b; },
    gzip: (b) => mkBlob(zlib.gzipSync(b._buf), 'application/x-gzip'),
    ungzip: (b) => mkBlob(zlib.gunzipSync(b._buf), ''),
    base64Encode: (bytes) => Buffer.from(bytes.map((b) => b & 255)).toString('base64'),
    base64Decode: (str) => Array.from(Buffer.from(str, 'base64')).map((b) => (b > 127 ? b - 256 : b)),
    formatDate: (d, tz, f) => {
      // 太平洋時間は AI の無料枠が戻る時刻（2.32.0）に使うだけ。夏時間は考えずに -8 時間
      if (tz !== 'Asia/Tokyo' && tz !== 'America/Los_Angeles') throw new Error('TZ');
      const j = new RealDate(d.getTime() + (tz === 'Asia/Tokyo' ? 9 : -8) * 3600 * 1000);
      const p = (n) => (n < 10 ? '0' + n : '' + n);
      const day = j.getUTCFullYear() + '-' + p(j.getUTCMonth() + 1) + '-' + p(j.getUTCDate());
      if (f === 'yyyy-MM-dd') return day;
      if (f === 'yyyy-MM-dd HH:mm:ss') return day + ' ' + p(j.getUTCHours()) + ':' + p(j.getUTCMinutes()) + ':' + p(j.getUTCSeconds());
      if (f === 'HH:mm:ss') return p(j.getUTCHours()) + ':' + p(j.getUTCMinutes()) + ':' + p(j.getUTCSeconds());
      throw new Error('format ' + f);
    }
  };
  let bookN = 0;
  const drive = { files: {}, folders: {}, emptyNext: 0 }; // emptyNext：次の n 回、ドライブに置いたファイルが0バイトになる（本番で起きたことのまね）
  const SpreadsheetApp = {
    getActiveSpreadsheet: () => ss,
    create: (name) => { const b = new Spreadsheet('MOCK_BOOK_' + (++bookN)); b.name = name; books[b.id] = b; return b; },
    openById: (id) => { if (!books[id]) throw new Error('スプレッドシートがありません: ' + id); return books[id]; },
    flush: () => {},
    getUi: () => ({
      createMenu: () => { const m = { addItem: () => m, addSeparator: () => m, addToUi: () => {} }; return m; },
      prompt: () => ({ getSelectedButton: () => 'OK', getResponseText: () => (Array.isArray(opts.promptText) ? opts.promptText.shift() : opts.promptText) || '' }),
      alert: (t, b) => { uiLog.push(b && typeof b === 'string' ? t + '\n' + b : t); return 'YES'; }, ButtonSet: { OK_CANCEL: 1, OK: 2, YES_NO: 3 }, Button: { OK: 'OK', YES: 'YES' }
    })
  };

  // ---------- 共通名簿ライブラリ（別の名前空間・専用のプロパティ／キャッシュ／ロック） ----------
  const libCode = fs.readFileSync(path.join(__dirname, '..', 'shared', 'KurfcRoster.gs'), 'utf8');
  const libSandbox = { console, Date: FakeDate, JSON, Math, Object, Array, String, Number, parseInt, Error, RegExp,
    SpreadsheetApp, Utilities, PropertiesService: { getScriptProperties: () => libProps },
    CacheService: { getScriptCache: () => libCache }, LockService: lockStore('library') };
  vm.createContext(libSandbox);
  vm.runInContext(libCode, libSandbox, { filename: 'KurfcRoster.gs' });
  const KurfcRoster = {};
  Object.keys(libSandbox).forEach((k) => {
    if (typeof libSandbox[k] === 'function' && !/_$/.test(k) && /^[a-z]/.test(k)) KurfcRoster[k] = libSandbox[k];
  });

  // ---------- 筋トレのスクリプト ----------
  const quiet = { log: console.log, warn: console.warn, error: process.env.DEBUG ? console.error : () => {} };
  const sandbox = {
    console: quiet, Date: FakeDate, JSON, Math, Object, Array, String, Number, parseInt, parseFloat, isNaN, Error, RegExp, BigInt, isFinite,
    DriveApp: (() => {
      let n = 0;
      const mkFile = (blob, folder) => { const id = 'FILE_' + (++n); const empty = drive.emptyNext > 0 && drive.emptyNext--; const f = { id, blob, folder, trashed: false, getId: () => id, getBlob: () => blob, getSize: () => (empty ? 0 : blob._buf.length), setTrashed: (v) => { f.trashed = !!v; } }; drive.files[id] = f; return f; };
      const mkFolder = (name) => { const id = 'FOLDER_' + (++n); const f = { id, name, getId: () => id, getName: () => f.name, setName: (v) => { f.name = v; return f; }, createFile: (blob) => mkFile(blob, id) }; drive.folders[id] = f; return f; };
      return {
        createFolder: (name) => mkFolder(name),
        getFolderById: (id) => { const f = drive.folders[id]; if (!f) throw new Error('no folder'); return f; },
        getFileById: (id) => { const f = drive.files[id]; if (!f || f.trashed) throw new Error('no file'); return f; }
      };
    })(),
    // respond が 'throw' を返す宛先があると、まとめて送る fetchAll は全体が例外になる（本物と同じ。存在しないホストなど）
    UrlFetchApp: {
      fetchAll: (reqs) => { if (reqs.some((r) => push.respond(r) === 'throw')) throw new Error('DNS error: ' + reqs.find((r) => push.respond(r) === 'throw').url); return reqs.map((r) => { push.sent.push(r); const code = push.respond(r); return { getResponseCode: () => code }; }); },
      fetch: (url, o) => {
        o = o || {};
        const H = {};
        Object.keys(o.headers || {}).forEach((k) => { H[k.toLowerCase()] = String(o.headers[k]); });
        const res = (code, json, hdr) => ({ getResponseCode: () => code, getContentText: () => (json == null ? '' : JSON.stringify(json)), getAllHeaders: () => hdr || {}, getHeaders: () => hdr || {} });
        // Files API のまね（2.32.0-t9）
        if (/^https:\/\/generativelanguage\.googleapis\.com\/upload\/v1beta\/files$/.test(url) && H['x-goog-upload-command'] === 'start') {
          if (ai.upFail && ai.upFail.n > 0) { ai.upFail.n--; return res(ai.upFail.code, { error: { message: 'mock upload error' } }); }
          const id = 'MOCKUP' + (++ai.upN);
          ai.ups[id] = { size: +H['x-goog-upload-header-content-length'], mime: H['x-goog-upload-header-content-type'], key: H['x-goog-api-key'], off: 0, puts: 0, name: (JSON.parse(o.payload).file || {}).display_name };
          return res(200, null, { 'X-Goog-Upload-URL': 'https://generativelanguage.googleapis.com/upload/v1beta/files?upload_id=' + id + '&upload_protocol=resumable', 'X-Goog-Upload-Status': 'active', 'X-Goog-Upload-Chunk-Granularity': String(ai.gran) });
        }
        const um = /^https:\/\/generativelanguage\.googleapis\.com\/upload\/v1beta\/files\?upload_id=([A-Z0-9]+)&/.exec(url);
        if (um) {
          const u = ai.ups[um[1]], n = (o.payload || []).length, cmd = H['x-goog-upload-command'] || '';
          if (!u || +H['x-goog-upload-offset'] !== u.off) return res(400, { error: { message: 'bad offset' } });
          if (!/finalize/.test(cmd) && n % ai.gran) return res(400, { error: { message: 'chunk is not a multiple of granularity' } });
          u.off += n; u.puts++;
          if (!/finalize/.test(cmd)) return res(200, null, { 'X-Goog-Upload-Status': 'active' });
          if (u.off !== u.size) return res(400, { error: { message: 'size mismatch' } });
          const fid = 'mock-' + Object.keys(ai.files).length + '-' + um[1].toLowerCase();
          ai.files[fid] = { mime: u.mime, size: u.size, state: /^video\//.test(u.mime) ? 'PROCESSING' : 'ACTIVE', gets: 0, display: u.name };
          return res(200, { file: { name: 'files/' + fid, uri: 'https://generativelanguage.googleapis.com/v1beta/files/' + fid, mimeType: u.mime, sizeBytes: String(u.size), state: ai.files[fid].state } });
        }
        const fm = /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/files\/([a-z0-9-]+)$/.exec(url);
        if (fm) {
          ai.fileGets++;
          const f = ai.files[fm[1]];
          if (!f) return res(403, { error: { message: 'You do not have permission to access the File ' + fm[1] + ' or it may not exist.' } });
          f.gets++;
          if (f.state === 'PROCESSING' && f.gets >= 2) f.state = 'ACTIVE';
          return res(200, { name: 'files/' + fm[1], mimeType: f.mime, state: f.state });
        }
        const gm = /generativelanguage\.googleapis\.com\/v1beta\/models\/([^:]+):generateContent/.exec(url);
        if (gm) {
          const body = JSON.parse(o.payload);
          // 使えない引数・見出しだと言われるまね（2.32.0-t17）
          if (ai.reject && ai.reject.indexOf('timeoutSeconds') >= 0 && 'timeoutSeconds' in o) throw new Error('Attribute provided with invalid value: timeoutSeconds');
          if (ai.reject && ai.reject.indexOf('header') >= 0 && H['x-server-timeout']) throw new Error('Attribute provided with invalid value: Header:X-Server-Timeout');
          ai.sent.push({ model: gm[1], key: (o.headers || {})['x-goog-api-key'], body, wait: o.timeoutSeconds, srv: H['x-server-timeout'] });
          const res = ai.respond(gm[1], body) || { code: 500, json: {} };
          if (res === 'throw') throw new Error('DNS error');
          // 時間がかかるまね（2.32.0-t17）：sec 秒で返る。Google 側の締め切り（X-Server-Timeout）をこえたら 504、こちらの待つ長さ（timeoutSeconds。はじめは360秒）をこえたら例外。hang なら Google は 504 も返さない
          if (res.sec) {
            const srv = res.hang ? 1e9 : +(H['x-server-timeout'] || 1e9), wait = o.timeoutSeconds || 360, t = Math.min(res.sec, srv, wait);
            clock.offset += t * 1000 - (t === wait && res.sec > wait ? 300 : 0); // 本物は、待つ長さより0.3秒ほど早く打ち切る（12/22 に確かめた：1秒の指定で699ミリ秒）
            if (res.sec > srv && srv <= wait) return { getResponseCode: () => 504, getContentText: () => JSON.stringify({ error: { code: 504, status: 'DEADLINE_EXCEEDED', message: 'Deadline expired before operation could complete.' } }) };
            if (res.sec > wait) throw new Error('タイムアウト: ' + url); // 本物の言葉（日本語の部のアカウント）
          }
          return { getResponseCode: () => res.code, getContentText: () => JSON.stringify(res.json) };
        }
        const r = Object.assign({ url: url }, o || {}); const code = push.respond(r); if (code === 'throw') throw new Error('DNS error: ' + url); push.sent.push(r); return { getResponseCode: () => code }; }
    },
    ScriptApp: { getProjectTriggers: () => push.triggers.slice(), deleteTrigger: (t) => { push.triggers = push.triggers.filter((x) => x !== t); },
      newTrigger: (fn) => { const b = { timeBased: () => b, everyHours: () => b, create: () => { const t = { getHandlerFunction: () => fn }; push.triggers.push(t); return t; } }; return b; } },
    SpreadsheetApp, Utilities, Logger: { log: () => {} },
    PropertiesService: { getScriptProperties: () => props },
    CacheService: { getScriptCache: () => cache },
    LockService: lockStore('kintore', kLock),
    ContentService: { createTextOutput: (t) => ({ text: t, setMimeType() { return this; } }), MimeType: { JSON: 'json' } }
  };
  if (opts.withLibrary !== false) sandbox.KurfcRoster = KurfcRoster;
  vm.createContext(sandbox);
  // Apps Script と同じく、logic.js（プロジェクトの「logic.gs」）を先に読み込む。Code.gs は KLogic を使う（F-012）
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'logic.js'), 'utf8'), sandbox, { filename: 'logic.gs' });
  const code = fs.readFileSync(path.join(__dirname, '..', 'gas', 'Code.gs'), 'utf8');
  vm.runInContext(code + '\n;this.__fn = {handle_, setup, registerAdmin_, aiMasker_, aiHistory_, aiParse_, aiReason_, onEdit, doPost, doGet, onOpen, menuRegisterAdmin, pinHash_, today_, pushHourly, warmTables_, renameClipFolder_, setupPush, ecSign_, utf8_, pruneStamps_: function (d) { REQ_ = { tables: {}, ss: null, roster: null }; try { pruneStamps_(d); } finally { REQ_ = null; } }, menuBackupNow, menuRestoreBackup, withReq: function (f) { REQ_ = { tables: {}, ss: null, roster: null }; try { return f({ setupTestEnv, purgeClips_, archiveClips_, dailyMaint_, expireClips_, attachPendingMaybe_, clipCode_, backupNow_, restoreBackup_, archiveLogs_, weeklyBackup_, backupBook_, readBackupTab_, goalHist_, weekGoalAt_, pushEmoji_, withEmoji_, insert_, pushTargets_, pushSelfOk_, pushRowsOf_, dayNeedsRecord_, healRecentRecords_, ensureHourly_, weekStatus_, sendPush_, clipThumbsSheet_, milestoneNotes_, milestonesFresh_, logicIdx_, inRoster_, members_, weekGoalAt_, md_, cheerFrom_, aiFindMember_ }); } finally { REQ_ = null; } }};', sandbox, { filename: 'Code.gs' });
  const fn = sandbox.__fn;
  vm.runInContext('RL.min = RL.six = RL.umin = RL.usix = 1e9;', sandbox); // 呼び出しの回数の制限（E-010）は、テストでは使うときだけ（setRateLimit）

  const api = {
    ss, master, clock, uiLog, stats, KurfcRoster, libProps, libCache, props, push, cache, ai,
    run: (name, ...args) => fn[name](...args),
    setRateLimit: (o) => vm.runInContext('Object.assign(RL, ' + JSON.stringify(o) + ')', sandbox),
    setBackupMaxCells: (n) => vm.runInContext('BK.maxCells = ' + Number(n), sandbox),
    api: (req) => JSON.parse(fn.doPost({ postData: { contents: JSON.stringify(req) } }).text),
    sheet: (name) => ss.getSheetByName(name),
    masterSheet: () => master.getSheetByName('部員'),
    /** 会計アプリが名簿を書き換えたことにする（会計アプリは KurfcRoster.touch() を呼ぶ） */
    drive,
    accountingEdit: (fnEdit) => { fnEdit(master.getSheetByName('部員')); KurfcRoster.touch(); cache.remove('k:roster'); },
    /** 同時に動くまね（F-002）：Code.gs の関数 name が呼ばれた直後（before なら直前）に、別の実行 other を1回だけ差し込む */
    interleave: (name, other, opt) => {
      const orig = sandbox[name];
      if (typeof orig !== 'function') throw new Error('no function ' + name);
      sandbox[name] = function () {
        sandbox[name] = orig;
        if (opt && opt.before) { runOther(other); return orig.apply(this, arguments); }
        const r = orig.apply(this, arguments); runOther(other); return r;
      };
    },
    /** Code.gs の関数 name が呼ばれたとき（1回だけ）、呼ばれる前に spy() を動かす（いまの実行のまま。のぞくだけ） */
    spy: (name, fnSpy) => {
      const orig = sandbox[name];
      if (typeof orig !== 'function') throw new Error('no function ' + name);
      sandbox[name] = function () { sandbox[name] = orig; fnSpy.apply(this, arguments); return orig.apply(this, arguments); };
    },
    /** 2.31.0：動画は1日1本。仕組み（下書き・送り直しなど）を確かめるテストで同じ人が何本も出すときだけ、off にする */
    oneClipPerDay: (on) => {
      if (!sandbox.__cdt) { sandbox.__cdt = sandbox.clipDayTaken_; sandbox.__cdd = sandbox.clipDayDup_; }
      sandbox.clipDayTaken_ = on ? sandbox.__cdt : function () { return false; };
      sandbox.clipDayDup_ = on ? sandbox.__cdd : function () { return false; }; // ロックの中の確かめ直し（2.31.1）も止める
    },
    /** いま、だれかがロックを持っているか */
    lockHeld: () => kLock.held,
    /** 同時に動くまね（F-002）：次にキャッシュで re に合う鍵を読んだ直後に、別の実行 other を1回だけ差し込む */
    onCacheRead: (re, other) => { cacheHook = { re: re, other: other }; },
    /** 10分たったことにする（覚えておいた名簿・作り置きを忘れる） */
    forget: () => cache.clear(),
    books,
    shiftDays: (n) => { clock.offset += n * 86400000; },
    setToday: (ymd) => { clock.offset = new RealDate(ymd + 'T03:00:00Z').getTime() - RealDate.now(); },
    dump: () => { const o = {}; ss.sheets.forEach((s) => { o[s.name] = s.data; }); o['__master'] = master.getSheetByName('部員').data; return o; }
  };
  return api;
}

/** 会計アプリの名簿に部員を並べる（名前・学年・役割） */
function seedMaster(gas, people) {
  const sh = gas.masterSheet();
  people.forEach((p, i) => {
    const row = [p.name, p.grade || '', p.role || '部員', p.active === false ? false : true, (sh.data.length) * 10];
    sh.data.push(row);
  });
}

module.exports = { create, seedMaster, MASTER_ID };
