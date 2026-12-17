// 動画の検品コメントを読み書きする共通処理（Node の標準モジュールだけで動く）
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

export const VIDEO_EXTS = new Set([".mp4", ".webm", ".mov", ".m4v", ".mkv"]);
const SKIP_DIRS = new Set(["node_modules", ".git", ".next", ".cache"]);

export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) out[key] = true;
      else { out[key] = next; i++; }
    } else out._.push(a);
  }
  return out;
}

// 動画を探す場所（root）とコメントの置き場所（store）を決める
export function config(args = {}) {
  const root = path.resolve(args.root || process.env.FRAME_REVIEW_ROOT || process.cwd());
  const store = path.resolve(root, args.store || process.env.FRAME_REVIEW_STORE || "review-comments");
  return { root, store, frames: path.join(store, "frames") };
}

// 動画のパスからファイル名をつくる。日本語のフォルダ名が "_" になっても重ならないように、パスのハッシュを付ける
export function slug(rel) {
  const norm = rel.replace(/\\/g, "/");
  const readable = norm.replace(/[^\w.-]+/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "").slice(-60);
  const hash = crypto.createHash("sha1").update(norm).digest("hex").slice(0, 8);
  return `${readable}-${hash}`;
}

export function findVideos(cfg, maxDepth = 8) {
  const found = [];
  const walk = (dir, depth) => {
    if (depth > maxDepth) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (SKIP_DIRS.has(e.name) || full === cfg.store) continue;
        walk(full, depth + 1);
      } else if (e.isFile() && VIDEO_EXTS.has(path.extname(e.name).toLowerCase())) {
        const st = fs.statSync(full);
        found.push({ path: path.relative(cfg.root, full).replace(/\\/g, "/"), size: st.size, mtime: st.mtimeMs });
      }
    }
  };
  walk(cfg.root, 0);
  return found.sort((a, b) => a.path.localeCompare(b.path));
}

// root の外を指すパスは受け付けない
export function safeVideoPath(cfg, rel) {
  if (typeof rel !== "string" || !rel) return null;
  const full = path.resolve(cfg.root, rel);
  if (full !== cfg.root && !full.startsWith(cfg.root + path.sep)) return null;
  if (!VIDEO_EXTS.has(path.extname(full).toLowerCase())) return null;
  return full;
}

function fileFor(cfg, video) {
  return path.join(cfg.store, slug(video) + ".json");
}

export function load(cfg, video) {
  try {
    return JSON.parse(fs.readFileSync(fileFor(cfg, video), "utf8"));
  } catch {
    return { video, fps: 30, comments: [] };
  }
}

export function save(cfg, doc) {
  fs.mkdirSync(cfg.store, { recursive: true });
  const file = fileFor(cfg, doc.video);
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(doc, null, 2) + "\n");
  fs.renameSync(tmp, file);
}

export function allDocs(cfg) {
  let names = [];
  try { names = fs.readdirSync(cfg.store).filter((n) => n.endsWith(".json")); } catch {}
  return names
    .map((n) => { try { return JSON.parse(fs.readFileSync(path.join(cfg.store, n), "utf8")); } catch { return null; } })
    .filter(Boolean)
    .sort((a, b) => a.video.localeCompare(b.video));
}

export function newId() {
  return crypto.randomBytes(3).toString("hex");
}

export function savePng(cfg, name, dataUrl) {
  const m = /^data:image\/png;base64,(.+)$/.exec(dataUrl || "");
  if (!m) return null;
  fs.mkdirSync(cfg.frames, { recursive: true });
  fs.writeFileSync(path.join(cfg.frames, name), Buffer.from(m[1], "base64"));
  return path.relative(cfg.root, path.join(cfg.frames, name)).replace(/\\/g, "/");
}

export const fmtTime = (t) => {
  const m = Math.floor(t / 60);
  const s = (t - m * 60).toFixed(3).padStart(6, "0");
  return `${String(m).padStart(2, "0")}:${s}`;
};

export const STATUS_LABEL = { open: "未解決", resolved: "解決済み", wontfix: "直さない" };
