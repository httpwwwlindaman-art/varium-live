#!/usr/bin/env node
// Claude Code（や人）が未解決コメントを読み、直したらメモ付きで解決済みにするための CLI
//
//   node frame-review/cli.mjs todo                    未解決の一覧
//   node frame-review/cli.mjs todo --json             同じものを JSON で
//   node frame-review/cli.mjs show <動画>             その動画のコメントを全部
//   node frame-review/cli.mjs resolve <動画> <id> --note "直した内容"
//   node frame-review/cli.mjs wontfix <動画> <id> --note "直さない理由"
//   node frame-review/cli.mjs reopen  <動画> <id>
//
// 共通オプション: --root <動画を探すフォルダ>  --store <コメントの置き場所>
import { parseArgs, config, load, save, allDocs, fmtTime, STATUS_LABEL } from "./lib.mjs";

const args = parseArgs(process.argv.slice(2));
const cfg = config(args);
const [cmd, videoArg, id] = args._;

function findDoc(video) {
  const docs = allDocs(cfg);
  const exact = docs.find((d) => d.video === video);
  if (exact) return exact;
  const hits = docs.filter((d) => d.video.includes(video));
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) die(`「${video}」に当てはまる動画が複数あります:\n  ${hits.map((d) => d.video).join("\n  ")}`);
  die(`「${video}」のコメントが見つかりません（置き場所: ${cfg.store}）`);
}

function die(msg) {
  console.error(msg);
  process.exit(1);
}

function printComment(c, fps) {
  const frame = Math.floor(c.time * fps + 1e-6);
  console.log(`  #${c.id}  [${STATUS_LABEL[c.status] || c.status}]  ${fmtTime(c.time)} (frame ${frame})  位置 (${Math.round(c.x * 100)}%, ${Math.round(c.y * 100)}%)`);
  if (c.image) console.log(`    画像: ${c.image}`);
  for (const line of String(c.text).split("\n")) console.log(`    ${line}`);
  if (c.note) console.log(`    → メモ: ${c.note}`);
}

if (cmd === "todo") {
  const docs = allDocs(cfg)
    .map((d) => ({ ...d, comments: d.comments.filter((c) => c.status === "open") }))
    .filter((d) => d.comments.length);
  if (args.json) {
    console.log(JSON.stringify(docs, null, 2));
  } else if (!docs.length) {
    console.log("未解決のコメントはありません。");
  } else {
    for (const d of docs) {
      console.log(`${d.video}（未解決 ${d.comments.length} 件, fps ${d.fps}）`);
      for (const c of d.comments) printComment(c, d.fps);
      console.log("");
    }
    console.log("画像には、コメントを付けた位置に赤い丸が描いてあります。");
    console.log('直したら: node frame-review/cli.mjs resolve <動画> <id> --note "直した内容"');
  }
} else if (cmd === "show") {
  if (!videoArg) die("使い方: show <動画>");
  const d = findDoc(videoArg);
  console.log(`${d.video}（fps ${d.fps}）`);
  for (const c of d.comments) printComment(c, d.fps);
} else if (cmd === "resolve" || cmd === "wontfix" || cmd === "reopen") {
  if (!videoArg || !id) die(`使い方: ${cmd} <動画> <id>${cmd === "reopen" ? "" : ' --note "..."'}`);
  const note = typeof args.note === "string" ? args.note.trim() : "";
  if (cmd !== "reopen" && !note) die("--note は必須です。直した内容（直さないならその理由）を書いてください。");
  const d = findDoc(videoArg);
  const c = d.comments.find((x) => x.id === id.replace(/^#/, ""));
  if (!c) die(`#${id} は ${d.video} にありません`);
  if (cmd === "reopen") {
    c.status = "open";
    c.resolved_at = null;
  } else {
    c.status = cmd === "resolve" ? "resolved" : "wontfix";
    c.note = note;
    c.resolved_at = new Date().toISOString();
  }
  save(cfg, d);
  console.log(`#${c.id} を「${STATUS_LABEL[c.status]}」にしました（${d.video}）`);
} else {
  console.log(`使い方:
  node frame-review/cli.mjs todo [--json]
  node frame-review/cli.mjs show <動画>
  node frame-review/cli.mjs resolve <動画> <id> --note "直した内容"
  node frame-review/cli.mjs wontfix <動画> <id> --note "直さない理由"
  node frame-review/cli.mjs reopen  <動画> <id>`);
  process.exit(cmd ? 1 : 0);
}
