"use strict";
/* UI/UX 改善計画（PLAN.md）の受け入れ条件。ID は PLAN.md の項目IDと一致。
 * 各チェックは run(ctx) → { ok: boolean, detail: string }。例外は失敗として扱う。 */
const vm = require("vm");
const L = require("./lib");

const ok = (cond, detail) => ({ ok: !!cond, detail: detail || "" });
const all = (parts) => {
  const bad = parts.filter((p) => !p.ok);
  return { ok: bad.length === 0, detail: (bad.length ? bad : parts).map((p) => (p.ok ? "✓ " : "✗ ") + p.detail).join(" / ") };
};
const siteCss = (ctx) => (ctx.exists("assets/site.css") ? ctx.read("assets/site.css") : "");
const cssOf = (ctx, page) => L.styleBlocks(ctx.html[page]) + "\n" + siteCss(ctx);
const NEG = /^[−\-]/;

module.exports = [
  /* ================= P1 誤読をなくす ================= */
  {
    id: "U1", phase: 1, title: "差の符号を「国勢−住基」に統一",
    run(ctx) {
      const d = ctx.dashboard;
      const kd = d.ids.kDiff.textContent;
      const rows = vm.runInContext("rankRows('age','2025')", d.sandbox);
      const badRow = rows.find((r) => r.d !== r.c - r.j);
      const legacy = ctx.html.dashboard.match(/住基\s*[−－\-]\s*国勢/g) || [];
      return all([
        ok(NEG.test(kd) && kd.includes("2,818"), "KPI差（全市・全年齢・2025）が負: " + kd),
        ok(!badRow, "rankRows の d = 国勢−住基" + (badRow ? "（例: " + badRow.label + " d=" + badRow.d + "）" : "")),
        ok(legacy.length === 0, "「住基−国勢」表記なし（残り" + legacy.length + "件）"),
      ]);
    },
  },
  {
    id: "U2", phase: 1, title: "（回帰防止）差の色の意味がタブ間で一致",
    run(ctx) {
      const d = ctx.dashboard;
      d.sandbox.renderNational();
      const grid = d.sandbox.document.getElementById("natGrid").innerHTML;
      const nat = { juki: new Set(), census: new Set() };
      for (const m of grid.matchAll(/<rect [^>]*fill="([^"]+)"[^>]*><title>[^<]*住基 ([\d,]+)人 \/ 国勢 ([\d,]+)人/g)) {
        const j = +m[2].replace(/,/g, ""), c = +m[3].replace(/,/g, "");
        if (j !== c) nat[j > c ? "juki" : "census"].add(m[1]);
      }
      vm.runInContext("rankYear.value='2020';rankSus.checked=false;renderRank()", d.sandbox);
      const chart = d.made.filter((x) => x.canvas === d.ids["rankChart-town"]).pop();
      const top = vm.runInContext("rankRows('town','2020').filter(r=>!r.sus).slice(0,20)", d.sandbox);
      const rank = { juki: new Set(), census: new Set() };
      const bg = chart && chart.cfg.data.datasets[0].backgroundColor;
      top.forEach((r, i) => { if (!r.f && r.j !== r.c) rank[r.j > r.c ? "juki" : "census"].add(Array.isArray(bg) ? bg[i] : bg); });
      const one = (s) => s.size === 1 ? [...s][0] : "[" + [...s].join(",") + "]";
      return all([
        ok(nat.juki.size === 1 && nat.census.size === 1, "全国タブ: 住基多=" + one(nat.juki) + " 国勢多=" + one(nat.census)),
        ok(rank.juki.size === 1 && rank.census.size === 1, "ランキング: 住基多=" + one(rank.juki) + " 国勢多=" + one(rank.census)),
        ok(one(nat.juki) === one(rank.juki) && one(nat.census) === one(rank.census), "両タブで同じ色"),
      ]);
    },
  },
  {
    id: "U3", phase: 1, title: "順位の向きを「減少が大きい順」に統一",
    run(ctx) {
      const l = ctx.landing;
      const t = l.cities.find((x) => x.city === "富山市");
      const expect = 1 + l.cities.filter((x) => x.chg1025 < t.chg1025).length;
      const note = l.ids.rank1025note.textContent;
      const m = note.match(/減少が大きい順に(\d+)番目/);
      const legacy = (l.html.match(/大きい方から/g) || []).length;
      return all([
        ok(m && +m[1] === expect, "#rank1025note が「減少が大きい順に" + expect + "番目」: " + note),
        ok(legacy === 0, "「大きい方から」なし（残り" + legacy + "件）"),
      ]);
    },
  },
  {
    id: "U4", phase: 1, title: "本文の数値＝計算値",
    run(ctx) {
      const l = ctx.landing;
      const parts = [];
      const ids = ["rank2025", "rank2025note", "median2025", "median2025note", "rank1025", "rank1025note", "rankPop"];
      const diff = ids.filter((id) => L.staticText(l.html, id) !== l.ids[id].textContent);
      parts.push(ok(diff.length === 0, "KPIの静的初期値＝JS描画値" + (diff.length ? "（不一致: " + diff.map((id) => id + "「" + L.staticText(l.html, id) + "」≠「" + l.ids[id].textContent + "」").join("、") + "）" : "")));
      const rankPop = parseInt(l.ids.rankPop.textContent, 10);
      const pops = [...L.stripScripts(l.html).matchAll(/47地点中(\d+)位/g)].map((m) => +m[1]);
      parts.push(ok(pops.every((n) => n === rankPop), "本文「47地点中N位」＝" + rankPop + "（本文: " + pops.join(",") + "）"));
      const r = L.studentsR2020().toFixed(2);
      const sm = L.sliceBetween(ctx.html.students, />考察</, /<\/ol>/).match(/r＝(0\.\d\d)/);
      parts.push(ok(sm && sm[1] === r, "students考察の2020年 r＝" + r + "（本文: " + (sm ? sm[1] : "なし") + "）"));
      const dm = ctx.html.dashboard.match(/2020年で相関係数(0\.\d\d)/);
      parts.push(ok(!dm || dm[1] === r, "全国タブ考察の2020年 r＝" + r + "（本文: " + (dm ? dm[1] : "記載なし") + "）"));
      return all(parts);
    },
  },

  /* ================= P2 デザインと用語をそろえる ================= */
  {
    id: "U5", phase: 2, title: "共通スタイル assets/site.css",
    run(ctx) {
      const css = siteCss(ctx);
      const need = ["--navy", "--accent", "--census-more", "--juki-more"];
      const missing = need.filter((t) => !new RegExp(t + "\\s*:").test(css));
      const unlinked = Object.keys(L.PAGES).filter((p) => !/<link rel="stylesheet" href="\.\/assets\/site\.css">/.test(ctx.html[p]));
      return all([
        ok(css, "assets/site.css が存在"),
        ok(css && missing.length === 0, "必須トークン" + (missing.length ? "（不足: " + missing.join(",") + "）" : "")),
        ok(unlinked.length === 0, "3ページから読み込み" + (unlinked.length ? "（未: " + unlinked.join(",") + "）" : "")),
      ]);
    },
  },
  {
    id: "U6", phase: 2, title: "3ページ共通のナビ .site-nav",
    run(ctx) {
      const navs = {};
      for (const p of Object.keys(L.PAGES)) {
        const n = L.elementsByClass(ctx.html[p], "nav", "site-nav")[0];
        navs[p] = n ? { labels: [...n.inner.matchAll(/<(a|button)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => L.stripTags(m[2])), current: /aria-current=|aria-selected="true"/.test(n.inner) } : null;
      }
      const missing = Object.keys(navs).filter((p) => !navs[p] || !navs[p].labels.length);
      const sig = (p) => navs[p] ? navs[p].labels.join("|") : "";
      const same = !missing.length && new Set(Object.keys(navs).map(sig)).size === 1;
      const allLabels = Object.values(navs).filter(Boolean).flatMap((n) => n.labels);
      const confusing = allLabels.includes("概要") && allLabels.includes("人口の概要");
      const noCur = Object.keys(navs).filter((p) => navs[p] && !navs[p].current);
      return all([
        ok(!missing.length, "3ページに .site-nav" + (missing.length ? "（なし: " + missing.join(",") + "）" : "")),
        ok(same, "項目名と順序が一致" + (same ? "（" + sig("index") + "）" : "")),
        ok(!confusing, "「概要」と「人口の概要」が併存しない"),
        ok(!missing.length && !noCur.length, "現在地の印（aria-current / aria-selected）" + (noCur.length ? "（なし: " + noCur.join(",") + "）" : "")),
      ]);
    },
  },
  {
    id: "U7", phase: 2, title: "インライン style を削減",
    run(ctx) {
      const n = (p) => (L.stripScripts(ctx.html[p]).match(/\sstyle="/g) || []).length;
      const d = n("dashboard"), s = n("students");
      return all([ok(d <= 15, "dashboard " + d + " ≤ 15"), ok(s <= 5, "students " + s + " ≤ 5")]);
    },
  },
  {
    id: "U8", phase: 2, title: "ダッシュボードの専門用語・版番号をなくす",
    run(ctx) {
      const t = L.stripScripts(ctx.html.dashboard);
      return all([ok(!/AND検索/.test(t), "「AND検索」なし"), ok(!/\bv\d+\.\d+/.test(t), "版番号（v数字.数字）なし")]);
    },
  },
  {
    id: "U13", phase: 2, title: "タブの ARIA（tablist / tab / aria-selected）",
    run(ctx) {
      const h = ctx.html.dashboard;
      const tabs = (h.match(/role="tab"/g) || []).length;
      const d = ctx.dashboardWith();
      vm.runInContext("showTab('rank')", d.sandbox);
      const r = d.ids.tabRank.getAttribute("aria-selected"), o = d.ids.tabOverview.getAttribute("aria-selected");
      return all([
        ok(/role="tablist"/.test(h), "role=tablist"),
        ok(tabs >= 3 && /aria-controls=/.test(h), "role=tab ×" + tabs + " と aria-controls"),
        ok(r === "true" && o === "false", "showTab('rank') 後: tabRank=" + r + " tabOverview=" + o),
      ]);
    },
  },
  {
    id: "U14", phase: 2, title: "スキップリンクの飛び先が常に有効",
    run(ctx) {
      return all(Object.keys(L.PAGES).map((p) => {
        const h = ctx.html[p];
        const m = h.match(/<a class="skip" href="#([\w-]+)"/);
        const target = m && new RegExp('<main\\b[^>]*id="' + m[1] + '"').test(h);
        return ok(target, p + ": " + (m ? "#" + m[1] + (target ? " → <main>" : " が <main> でない") : "スキップリンクなし"));
      }));
    },
  },

  /* ================= P3 導線をつなぐ ================= */
  {
    id: "U9", phase: 3, title: "ダッシュボードの年齢・地域を URL で指定・共有",
    run(ctx) {
      const a = ctx.dashboardWith("?age=a65");
      const age = vm.runInContext("ageMode", a.sandbox);
      const dist = vm.runInContext("Object.keys(DIST).sort()[0]", ctx.dashboard.sandbox);
      const b = ctx.dashboardWith("?scope=district&key=" + encodeURIComponent(dist));
      const kind = vm.runInContext("scopeKind", b.sandbox), key = vm.runInContext("scopeKey", b.sandbox);
      a.urls.length = 0;
      vm.runInContext("ageMode='a0';render()", a.sandbox);
      const last = a.urls[a.urls.length - 1] || "";
      return all([
        ok(age === "a65", "?age=a65 → ageMode=" + age),
        ok(kind === "district" && key === dist, "?scope=district&key=" + dist + " → " + kind + "/" + key),
        ok(/[?&]age=a0\b/.test(last), "render() で URL を更新（最後のURL: " + (last || "なし") + "）"),
      ]);
    },
  },
  {
    id: "U10", phase: 3, title: "「考える視点」から該当表示へリンク",
    run(ctx) {
      const qs = L.elementsByClass(ctx.html.index, "article", "question");
      const linked = qs.filter((q) => /href="(\.\/)?(dashboard\.html\?[^"]+|students\.html[^"]*)"/.test(q.inner));
      return ok(qs.length >= 3 && linked.length === qs.length, "リンクあり " + linked.length + "/" + qs.length + " 枚");
    },
  },
  {
    id: "U11", phase: 3, title: "全国タブに地方ボタンの絞り込み",
    run(ctx) {
      const h = ctx.html.dashboard;
      const staticBtns = (L.sliceBetween(h, /id="natRegions"/, /<\/div>/).match(/<button/g) || []).length;
      const d = ctx.dashboard;
      d.sandbox.renderNational();
      const dyn = (d.sandbox.document.getElementById("natRegions").innerHTML.match(/<button/g) || []).length;
      const n = Math.max(staticBtns, dyn);
      return ok(/id="natRegions"/.test(h) && n >= 7, "#natRegions の地方ボタン " + n + " 個（7以上）");
    },
  },
  {
    id: "U12", phase: 3, title: "「詳しく見る」をポップアップ生成からやめる",
    run(ctx) {
      const h = ctx.html.dashboard;
      return all([ok(!/document\.write/.test(h), "document.write なし"), ok(!/window\.open\(/.test(h), "window.open( なし")]);
    },
  },

  /* ================= P4 読みやすさ・細部 ================= */
  {
    id: "U15", phase: 4, title: "年齢グラフの色を見分けやすく（ΔE≥20）",
    run(ctx) {
      const m = ctx.html.index.match(/ageDefs\s*=\s*\[([\s\S]*?)\];/);
      const cols = m ? (m[1].match(/#[0-9a-fA-F]{6}\b/g) || []) : [];
      let min = Infinity, pair = "";
      for (let i = 0; i < cols.length; i++) for (let j = i + 1; j < cols.length; j++) {
        const e = L.deltaE(cols[i], cols[j]);
        if (e < min) { min = e; pair = cols[i] + "–" + cols[j]; }
      }
      return ok(cols.length >= 4 && min >= 20, "最小 ΔE=" + (isFinite(min) ? min.toFixed(1) : "-") + "（" + pair + "）");
    },
  },
  {
    id: "U16", phase: 4, title: "ランディングから開発者向け手順を外す",
    run(ctx) { return ok(!/node tools\//.test(ctx.html.index), "index.html に「node tools/」なし"); },
  },
  {
    id: "U17", phase: 4, title: "全国タブの小さすぎる文字をなくす",
    run(ctx) {
      const sizes = [...ctx.html.dashboard.matchAll(/font-size="(\d+(?:\.\d+)?)"/g)].map((m) => +m[1]);
      const minAttr = sizes.length ? Math.min(...sizes) : Infinity;
      const decl = L.cssRule(cssOf(ctx, "dashboard"), "\\.natcell \\.sub");
      const em = decl && (decl.match(/font-size\s*:\s*([\d.]+)em/) || [])[1];
      return all([
        ok(minAttr >= 9, "SVG font-size 最小 " + (isFinite(minAttr) ? minAttr : "-") + " ≥ 9"),
        ok(!em || +em >= 0.75, ".natcell .sub " + (em ? em + "em" : "指定なし") + " ≥ 0.75em"),
      ]);
    },
  },
  {
    id: "U18", phase: 4, title: "目次に現在地の表示",
    run(ctx) {
      const js = L.inlineScripts(ctx.html.index).join("\n");
      return all([ok(/IntersectionObserver/.test(js), "IntersectionObserver を使用"), ok(/aria-current/.test(js), "目次に aria-current を設定")]);
    },
  },
  {
    id: "U19", phase: 4, title: "推移グラフの色を固定・凡例を短く",
    run(ctx) {
      const d = ctx.dashboard;
      const ch = d.made.filter((x) => x.canvas === d.ids.trend).pop();
      const ds = ch ? ch.cfg.data.datasets : [];
      const color = (pre) => new Set(ds.filter((x) => String(x.label).startsWith(pre)).map((x) => x.borderColor));
      const c = color("国勢"), j = color("住基");
      const long = ds.filter((x) => String(x.label).length > 8).map((x) => x.label);
      return all([
        ok(ds.length === 6 && ds.every((x) => x.borderColor), "6系列すべてに borderColor"),
        ok(c.size === 1 && j.size === 1 && [...c][0] !== [...j][0], "国勢=" + [...c].join(",") + " / 住基=" + [...j].join(",")),
        ok(!long.length, "系列名8文字以下" + (long.length ? "（例: " + long[0] + "）" : "")),
      ]);
    },
  },
  {
    id: "U20", phase: 4, title: "ヒーローと01節の数値の重複を減らす",
    run(ctx) {
      const h = ctx.html.index;
      const nums = (frag) => new Set([...frag.matchAll(/<b[^>]*>([\s\S]*?)<\/b>/g)].map((m) => L.stripTags(m[1]).replace(/[人位]$/, "")));
      const hero = nums(L.sliceBetween(h, /class="hero-stats"/, /class="hero-foot"/));
      const kpi = nums(L.sliceBetween(h, /id="trend"/, /id="compare"/));
      const dup = [...hero].filter((x) => kpi.has(x));
      return ok(dup.length <= 1, "重複 " + dup.length + " 個" + (dup.length ? "（" + dup.join("、") + "）" : ""));
    },
  },
  {
    id: "U21", phase: 4, title: "概要タブの表の1列目を固定",
    run(ctx) {
      return ok(/#tbl[^{}]*:first-child[^{}]*\{[^}]*position\s*:\s*sticky/.test(cssOf(ctx, "dashboard")), "#tbl の1列目に position:sticky");
    },
  },
  {
    id: "U22", phase: 4, title: "グラフ前の説明段落を短く（160字以下）",
    run(ctx) {
      const h = ctx.html.dashboard;
      const longest = (frag) => {
        const ps = [...frag.replace(/<details[\s\S]*?<\/details>/g, "").matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map((m) => L.stripTags(m[1]).length);
        return ps.length ? Math.max(...ps) : 0;
      };
      const nat = longest(L.sliceBetween(h, /id="viewNational"/, /id="natGrid"/));
      const rank = longest(L.sliceBetween(h, /id="viewRank"/, /<canvas/));
      return all([ok(nat <= 160, "全国タブ 最長 " + nat + " 字"), ok(rank <= 160, "ランキング 最長 " + rank + " 字")]);
    },
  },
  {
    id: "U23", phase: 4, title: "散布図の市名ラベルを絞る（15以下）",
    run(ctx) {
      const s = ctx.students;
      const ch = s.charts[s.charts.length - 1];
      const plug = ch && (ch.cfg.plugins || []).find((p) => p && p.afterDatasetsDraw);
      if (!plug) return ok(false, "ラベル描画プラグインが見つからない");
      let n = 0;
      const pts = Array.from({ length: 64 }, () => ({ x: 0, y: 0 }));
      plug.afterDatasetsDraw({
        ctx: { save() {}, restore() {}, fillText() { n++; }, set font(_) {}, set fillStyle(_) {}, set textAlign(_) {} },
        getDatasetMeta: () => ({ data: pts }),
      });
      return ok(n <= 15, "描画したラベル " + n + " 個");
    },
  },
  {
    id: "U24", phase: 4, title: "students の KPI を平易な項目から始める",
    run(ctx) {
      const k = L.elementsByClass(ctx.html.students, "div", "kpi")[0];
      return ok(k && (/富山市/.test(k.inner) || /id="kSummary"/.test(k.inner)), "最初のKPI: " + (k ? L.stripTags(k.inner).slice(0, 30) : "なし"));
    },
  },
  {
    id: "U25", phase: 4, title: "全国タブの横幅いっぱい表示でも左右余白12px以上",
    run(ctx) {
      const decl = L.cssRule(cssOf(ctx, "dashboard"), "body\\.wide main");
      const p = L.pxValues(decl, "padding");
      if (!p) return ok(true, "body.wide main の padding 上書きなし");
      const horiz = p.length >= 2 ? p[1] : p[0];
      return ok(horiz >= 12, "左右 padding " + horiz + "px");
    },
  },
];
