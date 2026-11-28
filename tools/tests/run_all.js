"use strict";
/* 全テストを順に実行。既存の5本＋UI/UXハーネス（退行検出モード）。
 * Usage: node tools/tests/run_all.js   （1本でも失敗すれば終了コード1） */
const { spawnSync } = require("child_process");
const path = require("path");

const suite = [
  ["run_overview.js"], ["run_rank_full.js"], ["run_national.js"], ["verify_data.js"], ["run_landing.js"],
  ["run_uiux.js", "--ratchet"],
];
const failed = [];
for (const [file, ...args] of suite) {
  const r = spawnSync(process.execPath, [path.join(__dirname, file), ...args], { encoding: "utf8" });
  const out = (r.stdout || "") + (r.stderr || "");
  const ok = r.status === 0;
  if (!ok) failed.push(file);
  const last = out.trim().split("\n").filter((l) => /passed|failures|UIUX:/.test(l)).pop() || "";
  console.log((ok ? "PASS " : "FAIL ") + file.padEnd(18) + last);
  if (!ok) console.log(out.split("\n").filter((l) => /^(FAIL|REGR)|例外|Error/.test(l)).slice(0, 20).map((l) => "     " + l).join("\n"));
}
console.log(failed.length ? "\nALL: " + failed.length + " failed (" + failed.join(", ") + ")" : "\nALL: passed");
process.exit(failed.length ? 1 : 0);
