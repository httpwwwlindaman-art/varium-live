#!/usr/bin/env node
// 検品画面のサーバー。依存パッケージなし。
//   node frame-review/server.mjs [--root <動画を探すフォルダ>] [--store <コメントの置き場所>] [--port 4545]
// 起動したらブラウザで http://localhost:4545 を開く
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs, config, findVideos, safeVideoPath, load, save, allDocs, newId, savePng, slug } from "./lib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = parseArgs(process.argv.slice(2));
const cfg = config(args);
const port = Number(args.port || process.env.PORT || 4545);
const host = args.host || "127.0.0.1";

const MIME = { ".mp4": "video/mp4", ".m4v": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime", ".mkv": "video/x-matroska", ".png": "image/png" };

function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function readBody(req, limit = 30 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(new Error("too large")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); } catch (e) { reject(e); }
    });
    req.on("error", reject);
  });
}

// シークできるように Range リクエストに対応して動画を返す
function streamFile(req, res, file) {
  const stat = fs.statSync(file);
  const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (range) {
    let start = range[1] ? Number(range[1]) : stat.size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : stat.size - 1;
    if (start < 0) start = 0;
    if (start >= stat.size || end < start) {
      res.writeHead(416, { "Content-Range": `bytes */${stat.size}` });
      return res.end();
    }
    end = Math.min(end, stat.size - 1);
    res.writeHead(206, {
      "Content-Type": type,
      "Content-Length": end - start + 1,
      "Content-Range": `bytes ${start}-${end}/${stat.size}`,
      "Accept-Ranges": "bytes",
    });
    fs.createReadStream(file, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { "Content-Type": type, "Content-Length": stat.size, "Accept-Ranges": "bytes" });
    fs.createReadStream(file).pipe(res);
  }
}

function summary() {
  const docs = new Map(allDocs(cfg).map((d) => [d.video, d]));
  return findVideos(cfg).map((v) => {
    const d = docs.get(v.path);
    const cs = d ? d.comments : [];
    return { ...v, open: cs.filter((c) => c.status === "open").length, total: cs.length };
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const p = url.pathname;
  try {
    if (req.method === "GET" && (p === "/" || p === "/index.html")) {
      return send(res, 200, fs.readFileSync(path.join(here, "index.html")), "text/html; charset=utf-8");
    }
    if (req.method === "GET" && p === "/api/videos") {
      return send(res, 200, { root: cfg.root, store: path.relative(cfg.root, cfg.store) || ".", videos: summary() });
    }
    if (req.method === "GET" && p === "/api/comments") {
      const video = url.searchParams.get("video");
      if (!safeVideoPath(cfg, video)) return send(res, 400, { error: "bad video" });
      return send(res, 200, load(cfg, video));
    }
    if (req.method === "GET" && p === "/media") {
      const file = safeVideoPath(cfg, url.searchParams.get("path"));
      if (!file || !fs.existsSync(file)) return send(res, 404, { error: "not found" });
      return streamFile(req, res, file);
    }
    if (req.method === "GET" && p.startsWith("/frames/")) {
      const name = path.basename(decodeURIComponent(p.slice("/frames/".length)));
      const file = path.join(cfg.frames, name);
      if (!name.endsWith(".png") || !fs.existsSync(file)) return send(res, 404, { error: "not found" });
      return send(res, 200, fs.readFileSync(file), "image/png");
    }
    if (req.method === "POST" && p === "/api/comments") {
      const b = await readBody(req);
      if (!safeVideoPath(cfg, b.video)) return send(res, 400, { error: "bad video" });
      const text = String(b.text || "").trim();
      if (!text) return send(res, 400, { error: "empty" });
      const doc = load(cfg, b.video);
      if (b.fps) doc.fps = Number(b.fps) || doc.fps;
      const id = newId();
      const c = {
        id,
        time: Number(b.time) || 0,
        x: Math.min(1, Math.max(0, Number(b.x) || 0)),
        y: Math.min(1, Math.max(0, Number(b.y) || 0)),
        text,
        status: "open",
        created_at: new Date().toISOString(),
        image: savePng(cfg, `${slug(b.video)}-${id}.png`, b.image),
        note: null,
        resolved_at: null,
      };
      doc.comments.push(c);
      doc.comments.sort((a, b2) => a.time - b2.time);
      save(cfg, doc);
      return send(res, 200, doc);
    }
    if (req.method === "POST" && p === "/api/update") {
      const b = await readBody(req);
      if (!safeVideoPath(cfg, b.video)) return send(res, 400, { error: "bad video" });
      const doc = load(cfg, b.video);
      if (b.fps) doc.fps = Number(b.fps) || doc.fps;
      if (b.id) {
        const i = doc.comments.findIndex((c) => c.id === b.id);
        if (i < 0) return send(res, 404, { error: "no comment" });
        const c = doc.comments[i];
        if (b.action === "delete") {
          if (c.image) fs.rmSync(path.join(cfg.root, c.image), { force: true });
          doc.comments.splice(i, 1);
        } else if (b.action === "reopen") {
          c.status = "open";
          c.resolved_at = null;
        } else if (b.action === "resolve" || b.action === "wontfix") {
          const note = String(b.note || "").trim();
          if (!note) return send(res, 400, { error: "note required" });
          c.status = b.action === "resolve" ? "resolved" : "wontfix";
          c.note = note;
          c.resolved_at = new Date().toISOString();
        } else if (b.action === "edit") {
          const text = String(b.text || "").trim();
          if (text) c.text = text;
        }
      }
      save(cfg, doc);
      return send(res, 200, doc);
    }
    send(res, 404, { error: "not found" });
  } catch (e) {
    send(res, 500, { error: String(e && e.message || e) });
  }
});

server.listen(port, host, () => {
  const n = findVideos(cfg).length;
  console.log(`検品画面: http://localhost:${port}`);
  console.log(`動画を探す場所: ${cfg.root}（${n} 本）`);
  console.log(`コメントの置き場所: ${cfg.store}`);
});
