"use strict";
/* UI/UX 改善計画（tools/tests/uiux/PLAN.md）の進捗ハーネス。
 *
 *   node tools/tests/run_uiux.js                 進捗レポート（常に終了コード0）
 *   node tools/tests/run_uiux.js --phase=2       P1〜P2 に失敗があれば終了コード1（フェーズ完了の判定）
 *   node tools/tests/run_uiux.js --only=U1,U3    指定項目だけ実行。失敗があれば終了コード1
 *   node tools/tests/run_uiux.js --ratchet       baseline.json の項目が失敗したら終了コード1（退行検出）
 *   node tools/tests/run_uiux.js --update-baseline  いま通っている項目を baseline.json に記録
 *   node tools/tests/run_uiux.js --json          結果を JSON で出力
 */
const fs = require("fs");
const path = require("path");
const checks = require("./uiux/checks");
const { makeContext } = require("./uiux/lib");

const BASELINE = path.join(__dirname, "uiux", "baseline.json");
const PHASES = { 1: "誤読をなくす", 2: "デザインと用語をそろえる", 3: "導線をつなぐ", 4: "読みやすさ・細部" };

const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const m = a.match(/^--([^=]+)(?:=(.*))?$/);
  return m ? [m[1], m[2] === undefined ? true : m[2]] : [a, true];
}));
const only = args.only ? String(args.only).split(",").map((s) => s.trim().toUpperCase()) : null;
const unknown = only ? only.filter((id) => !checks.some((c) => c.id === id)) : [];
if (unknown.length) { console.error("未知の項目ID: " + unknown.join(", ")); process.exit(2); }

const ctx = makeContext();
const results = checks.filter((c) => !only || only.includes(c.id)).map((c) => {
  let r;
  try { r = c.run(ctx); } catch (e) { r = { ok: false, detail: "例外: " + (e && e.message ? e.message : e) }; }
  return { id: c.id, phase: c.phase, title: c.title, ok: !!r.ok, detail: r.detail || "" };
});

let baseline = [];
try { baseline = JSON.parse(fs.readFileSync(BASELINE, "utf8")).passing || []; } catch (_) { /* 初回は空 */ }
const regressed = results.filter((r) => !r.ok && baseline.includes(r.id)).map((r) => r.id);

if (args.json) {
  console.log(JSON.stringify({ results, regressed }, null, 2));
} else {
  for (const p of Object.keys(PHASES).map(Number)) {
    const rs = results.filter((r) => r.phase === p);
    if (!rs.length) continue;
    console.log("\n== P" + p + " " + PHASES[p] + "  (" + rs.filter((r) => r.ok).length + "/" + rs.length + ")");
    for (const r of rs) {
      const mark = r.ok ? "PASS" : regressed.includes(r.id) ? "REGR" : "TODO";
      console.log(mark + " " + r.id.padEnd(4) + r.title);
      if (!r.ok || args.verbose) console.log("       " + r.detail);
    }
  }
  const done = results.filter((r) => r.ok).length;
  console.log("\nUIUX: " + done + "/" + results.length + " passed" + (regressed.length ? "  退行: " + regressed.join(",") : ""));
}

if (args["update-baseline"]) {
  const passing = [...new Set(baseline.concat(results.filter((r) => r.ok).map((r) => r.id)))]
    .filter((id) => results.find((r) => r.id === id)?.ok !== false)
    .sort((a, b) => +a.slice(1) - +b.slice(1));
  fs.writeFileSync(BASELINE, JSON.stringify({ passing }, null, 2) + "\n");
  console.log("baseline.json を更新: " + passing.join(","));
}

let code = 0;
if (args.phase) {
  const n = Number(args.phase);
  const bad = results.filter((r) => r.phase <= n && !r.ok);
  if (bad.length) { console.log("P1〜P" + n + " 未完了: " + bad.map((r) => r.id).join(",")); code = 1; }
}
if (only && results.some((r) => !r.ok)) code = 1;
if (args.ratchet && regressed.length) code = 1;
process.exit(code);
