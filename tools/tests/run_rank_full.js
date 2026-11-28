"use strict";
/* 「全件の表を見る」（ランキング各グループの全件表）の生成テスト。
 * 以前は別ウィンドウ（window.open）に書き出していたが、いまはカード内の <details> に表を描画する。
 * Usage: node tools/tests/run_rank_full.js */
const vm = require("vm");
const { makeSandbox } = require("./harness");

const { sandbox, ids } = makeSandbox();

const script = `
(function(){
  const out = [];
  let fail = 0;
  for (const g of ["age","agesex","lifesex","town","oaza","district"]) {
    for (const inc of [true,false]) {
      try {
        rankYear.value = "2020";
        rankSus.checked = inc;
        renderRankFull(g);
        const html = document.getElementById("rankFull-" + g).innerHTML;
        const n = (html.match(/<tr>/g) || []).length;
        const ok = html.includes("<table") && html.includes("差（国勢−住基）") && n > 1;
        out.push("TABLE " + g + (inc ? " inc" : " excl") + " rows=" + n + " ok=" + ok);
        if (!ok) fail++;
      } catch(e) { fail++; out.push("TABLEFAIL " + g + " :: " + e.message); }
    }
  }
  return { out: out.join("\\n"), fail };
})()`;
const res = vm.runInContext(script, sandbox);

// 区域ずれ除外の切り替えが表に反映されること（町丁別）
let extra = 0;
const sus = vm.runInContext(`(function(){
  rankYear.value="2020"; rankSus.checked=true; renderRankFull("town");
  const a=(document.getElementById("rankFull-town").innerHTML.match(/<tr>/g)||[]).length;
  rankSus.checked=false; renderRankFull("town");
  const b=(document.getElementById("rankFull-town").innerHTML.match(/<tr>/g)||[]).length;
  return {a,b};
})()`, sandbox);
if (!(sus.a >= sus.b)) { extra++; console.log("FAIL 区域ずれ除外で行が増えた a=" + sus.a + " b=" + sus.b); }

console.log(res.out);
const fail = res.fail + extra;
console.log(fail === 0 ? "RANKFULL: all passed" : "RANKFULL: " + fail + " failures");
process.exit(fail === 0 ? 0 : 1);
