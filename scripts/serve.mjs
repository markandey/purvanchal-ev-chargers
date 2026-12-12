// Tiny static server with HTTP Range support (needed by PMTiles). Usage: node scripts/serve.mjs [port]
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
const root = new URL('../public/', import.meta.url).pathname;
const port = +(process.argv[2] || 8080);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.pbf': 'application/x-protobuf', '.pmtiles': 'application/octet-stream' };
createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = join(root, normalize(p).replace(/^(\.\.[\/\\])+/, ''));
  let st; try { st = statSync(f); if (st.isDirectory()) throw 0; } catch { res.writeHead(404); return res.end('not found'); }
  const h = { 'Content-Type': types[extname(f)] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
  if (m) {
    const s = m[1] ? +m[1] : st.size - +m[2], e = m[1] && m[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
    res.writeHead(206, { ...h, 'Content-Range': 'bytes ' + s + '-' + e + '/' + st.size, 'Content-Length': e - s + 1 });
    return req.method === 'HEAD' ? res.end() : createReadStream(f, { start: s, end: e }).pipe(res);
  }
  res.writeHead(200, { ...h, 'Content-Length': st.size });
  req.method === 'HEAD' ? res.end() : createReadStream(f).pipe(res);
}).listen(port, () => console.log('http://localhost:' + port + '/'));
