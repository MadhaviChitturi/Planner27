// The planner's backend. Runs only on this computer, needs nothing but Node 22.13 or newer.
//   data/planner.db   every entry, plus a history of every change
//   data/photos/      vision board and climber photos
//   data/backups/     one copy of the database per day, the latest 30
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');

const PORT = +process.env.PLANNER_PORT || 2027;
const DATA = process.env.PLANNER_DATA || path.join(__dirname, 'data');
const PHOTOS = path.join(DATA, 'photos');
const BACKUPS = path.join(DATA, 'backups');
const KEEP_BACKUPS = 30;
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const HOME = `http://127.0.0.1:${PORT}/`;

const DOC_ID = /^[a-z]+(-[\w-]{1,60})?$/;
const PHOTO_ID = /^[a-f0-9]{32}$/;
const TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

function openBrowser() {
  if (process.argv.includes('--open') && process.platform === 'win32') spawn('cmd', ['/c', 'start', '', HOME], { detached: true, stdio: 'ignore' }).unref();
}

let db, q;
function openStore() {
  fs.mkdirSync(PHOTOS, { recursive: true });
  fs.mkdirSync(BACKUPS, { recursive: true });
  db = new DatabaseSync(path.join(DATA, 'planner.db'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=4000;
    CREATE TABLE IF NOT EXISTS docs(id TEXT PRIMARY KEY, body TEXT NOT NULL, updated INTEGER NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS history(n INTEGER PRIMARY KEY, id TEXT NOT NULL, body TEXT, at INTEGER NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS history_id ON history(id, n);`);
  q = {
    all: db.prepare('SELECT id, body FROM docs ORDER BY id'),
    get: db.prepare('SELECT body FROM docs WHERE id=?'),
    put: db.prepare('INSERT INTO docs VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body, updated=excluded.updated'),
    del: db.prepare('DELETE FROM docs WHERE id=?'),
    last: db.prepare('SELECT n, body, at FROM history WHERE id=? ORDER BY n DESC LIMIT 1'),
    log: db.prepare('INSERT INTO history(id, body, at) VALUES(?,?,?)'),
    relog: db.prepare('UPDATE history SET body=? WHERE n=?'),
  };
}

// Nothing is ever dropped from history. Typing saves every second or so, which folds into one row per ten minutes.
function write(id, body) {
  const now = Date.now();
  db.exec('BEGIN IMMEDIATE');
  try {
    if (body === null) q.del.run(id); else q.put.run(id, body, now);
    const last = q.last.get(id);
    if (body !== null && last && last.body !== null && now - last.at < 600000) q.relog.run(body, last.n);
    else if (body !== null || last) q.log.run(id, body, now);
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
}

function backup() {
  const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const file = path.join(BACKUPS, `planner-${day}.db`);
  try {
    if (!fs.existsSync(file)) {
      fs.rmSync(file + '.part', { force: true });
      db.prepare('VACUUM INTO ?').run(file + '.part');
      fs.renameSync(file + '.part', file);
    }
    const old = fs.readdirSync(BACKUPS).filter(f => /^planner-\d{4}-\d\d-\d\d\.db$/.test(f)).sort().slice(0, -KEEP_BACKUPS);
    for (const f of old) fs.rmSync(path.join(BACKUPS, f));
  } catch (e) { console.error('Backup failed:', e.message); }
}

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const merge = (a, b) => {
  const o = { ...a };
  for (const k of Object.keys(b)) if (k !== '__proto__') o[k] = isObj(b[k]) ? merge(isObj(o[k]) ? o[k] : {}, b[k]) : b[k];
  return o;
};
const fail = (status, code) => Object.assign(new Error(code), { status, code });

function readBody(req, max) {
  return new Promise((ok, no) => {
    const parts = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > max) no(fail(413, 'too_large')); else parts.push(c); });
    req.on('end', () => ok(Buffer.concat(parts)));
    req.on('error', no);
  });
}
async function readDoc(req) {
  let v;
  try { v = JSON.parse(await readBody(req, 1 << 20)); } catch (e) { throw e.status ? e : fail(400, 'invalid_argument'); }
  if (!isObj(v)) throw fail(400, 'invalid_argument');
  return v;
}

async function handle(req, res) {
  const send = (status, body, type = 'application/json', extra) => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
    res.end(type === 'application/json' ? JSON.stringify(body) : body);
  };
  // Only the planner's own page may talk to this: other websites can't fake the Host, nor send the custom header.
  if (!HOSTS.has(req.headers.host)) throw fail(403, 'forbidden');
  const m = req.method, url = new URL(req.url, HOME).pathname, read = m === 'GET';
  if (!read && req.headers['x-planner'] !== '1') throw fail(403, 'forbidden');

  if (read && (url === '/' || url === '/index.html')) {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    return send(200, html.replace('<head>', '<head>\n<meta name="planner-backend" content="1">'), 'text/html; charset=utf-8', { 'X-Frame-Options': 'DENY' });
  }
  if (read && url === '/api/docs') return send(200, q.all.all().map(r => [r.id, JSON.parse(r.body)]));

  const doc = url.match(/^\/api\/docs\/([^/]+)$/)?.[1];
  if (doc) {
    if (!DOC_ID.test(doc)) throw fail(400, 'invalid_argument');
    if (m === 'PUT') { write(doc, JSON.stringify(await readDoc(req))); return send(200, {}); }
    if (m === 'PATCH') {
      const patch = await readDoc(req), old = q.get.get(doc);
      if (!old) throw fail(400, 'invalid_argument');
      write(doc, JSON.stringify(merge(JSON.parse(old.body), patch)));
      return send(200, {});
    }
    if (m === 'DELETE') { write(doc, null); return send(200, {}); }
  }

  if (m === 'POST' && url === '/api/photos') {
    const ext = TYPES[req.headers['content-type']];
    if (!ext) throw fail(415, 'unsupported_type');
    const id = randomBytes(16).toString('hex'), body = await readBody(req, 32 << 20);
    if (!body.length) throw fail(400, 'invalid_request');
    fs.writeFileSync(path.join(PHOTOS, `${id}.${ext}`), body, { flush: true });
    return send(200, { id });
  }
  const photo = url.match(/^\/_blob\/([^/]+)$/)?.[1];
  if (photo && PHOTO_ID.test(photo)) {
    for (const [type, ext] of Object.entries(TYPES)) {
      const file = path.join(PHOTOS, `${photo}.${ext}`);
      if (!fs.existsSync(file)) continue;
      if (read) return send(200, fs.readFileSync(file), type, { 'Cache-Control': 'private, max-age=31536000, immutable' });
      if (m === 'DELETE') { fs.rmSync(file); return send(200, {}); }
    }
  }
  throw fail(404, 'not_found');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch(e => {
    if (!e.status) console.error(e);
    if (res.headersSent) return res.destroy();
    res.writeHead(e.status || 500, { 'Content-Type': 'application/json', Connection: 'close' });
    res.end(JSON.stringify({ code: e.status ? e.code : 'upstream_error' }));
  });
});
server.on('error', e => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.log('The planner is already running. Opening it.');
  openBrowser();
  setTimeout(() => process.exit(0), 500);
});
server.listen(PORT, '127.0.0.1', () => {
  openStore();
  backup();
  setInterval(backup, 3600000).unref();
  console.log(`\n  Your planner is open at ${HOME}\n  Everything is saved in ${DATA}\n\n  Keep this window open while you use it. Close it when you are done.\n`);
  openBrowser();
});
const stop = () => { try { db?.close(); } catch {} process.exit(0); };
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(s, stop);
