"use strict";
/* UI/UX ハーネス用の共通部品。ページの読み込み・各ページのサンドボックス実行・HTML/CSS の簡易解析。
 * 追加依存なし（Node 標準のみ）。各ローダーは遅延評価・メモ化し、1ページが壊れても他のチェックは動く。 */
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { ROOT, makeEl, makeSandbox } = require("../harness");

const PAGES = { index: "index.html", dashboard: "dashboard.html", students: "students.html" };

function read(rel) { return fs.readFileSync(path.join(ROOT, rel), "utf8"); }
function exists(rel) { return fs.existsSync(path.join(ROOT, rel)); }

/* ---------- HTML / CSS の簡易解析 ---------- */
function stripScripts(html) { return html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, ""); }
function stripTags(s) { return s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(); }
function inlineScripts(html) { return [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]); }
function styleBlocks(html) { return [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n"); }
/* id="x" の要素の静的な中身（入れ子なしの単純なもの） */
function staticText(html, id) {
  const m = html.match(new RegExp('id="' + id + '"[^>]*>([^<]*)<'));
  return m ? m[1] : null;
}
/* <tag class="cls" ...>...</tag> を素朴に抜き出す（同名タグの入れ子は非対応） */
function elementsByClass(html, tag, cls) {
  const re = new RegExp("<" + tag + '\\b[^>]*class="[^"]*\\b' + cls + '\\b[^"]*"[^>]*>([\\s\\S]*?)</' + tag + ">", "g");
  return [...html.matchAll(re)].map((m) => ({ outer: m[0], inner: m[1] }));
}
/* id を持つ要素から、次の終端マーカーまでの HTML 断片 */
function sliceBetween(html, startRe, endRe) {
  const s = html.search(startRe);
  if (s < 0) return "";
  const rest = html.slice(s);
  const e = rest.search(endRe);
  return e < 0 ? rest : rest.slice(0, e);
}
/* CSS のセレクタに対応する宣言ブロック（最初に見つかったもの） */
function cssRule(css, selectorRe) {
  const re = new RegExp("(?:^|[}\\s])" + selectorRe + "\\s*\\{([^}]*)\\}");
  const m = css.match(re);
  return m ? m[1] : null;
}
function pxValues(decl, prop) {
  const m = decl && decl.match(new RegExp("(?:^|;)\\s*" + prop + "\\s*:\\s*([^;]+)"));
  if (!m) return null;
  return m[1].trim().split(/\s+/).map((v) => parseFloat(v));
}

/* ---------- 色差（CIE76） ---------- */
function hexToRgb(hex) {
  const h = hex.replace("#", "");
  const f = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16));
}
function rgbToLab([r, g, b]) {
  const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const X = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  const Y = R * 0.2126 + G * 0.7152 + B * 0.0722;
  const Z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}
function deltaE(h1, h2) {
  const a = rgbToLab(hexToRgb(h1)), b = rgbToLab(hexToRgb(h2));
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/* ---------- ページ別サンドボックス ---------- */
function landingSandbox() {
  const html = read(PAGES.index);
  const ids = {};
  const charts = [];
  function el() {
    const e = makeEl();
    const kids = {};
    e.querySelector = (sel) => (kids[sel] ||= el());
    e._children = kids;
    return e;
  }
  class Chart { constructor(canvas, cfg) { charts.push({ canvas, cfg }); } }
  Chart.defaults = { font: {}, color: "" };
  const sb = {
    console,
    document: {
      readyState: "loading",
      getElementById(id) { if (!ids[id]) ids[id] = el(); return ids[id]; },
      querySelector() { return el(); },
      querySelectorAll() { return []; },
      addEventListener(ev, cb) { if (ev === "DOMContentLoaded") cb(); },
    },
    location: { hash: "", search: "" },
    addEventListener() {},
    IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} },
    Chart,
  };
  sb.window = sb;
  vm.createContext(sb);
  vm.runInContext(read("data/landing.js"), sb, { filename: "landing.js" });
  for (const [i, s] of inlineScripts(html).entries()) {
    if (/gtag|location\.replace/.test(s) && !/function init\(\)/.test(s)) continue; // 解析・リダイレクト用は実行しない
    vm.runInContext(s, sb, { filename: "index-inline-" + i });
  }
  const cities = vm.runInContext("LANDING_CITIES", sb).map((r) => {
    const c = r[2];
    return { pref: r[0], city: r[1], c, pop2025: c[3], chg2025: (c[3] - c[2]) / c[2] * 100, chg1025: (c[3] - c[0]) / c[0] * 100 };
  });
  return { html, ids, charts, cities, sandbox: sb };
}

function dashboardSandbox(search) {
  return makeSandbox(search ? { search } : undefined);
}

function studentsSandbox() {
  const html = read(PAGES.students);
  const ids = {};
  const charts = [];
  const preset = { selMode: "one", selYear: "2", selKind: "ug", selX: "share" };
  function el(id) {
    const e = makeEl();
    e.value = preset[id] || "";
    const kids = {};
    e.querySelector = (sel) => (kids[sel] ||= el());
    return e;
  }
  class Chart { constructor(canvas, cfg) { charts.push({ canvas, cfg }); } destroy() {} }
  const sb = {
    console,
    document: {
      getElementById(id) { if (!ids[id]) ids[id] = el(id); return ids[id]; },
      querySelector() { return el(); },
      querySelectorAll() { return []; },
      addEventListener(ev, cb) { if (ev === "DOMContentLoaded") cb(); },
    },
    Chart,
  };
  sb.window = { Chart, addEventListener(ev, cb) { if (ev === "DOMContentLoaded") cb(); } };
  vm.createContext(sb);
  vm.runInContext(read("data/students.js"), sb, { filename: "students.js" });
  const main = inlineScripts(html).find((s) => /function render\(\)/.test(s));
  vm.runInContext(main, sb, { filename: "students-inline" });
  return { html, ids, charts, sandbox: sb };
}

/* 2020年・大学＋大学院・学生割合 と 差率 の相関係数（散布図の既定表示と同じ定義） */
function studentsR2020() {
  const sb = {};
  vm.createContext(sb);
  vm.runInContext(read("data/students.js"), sb);
  const S = vm.runInContext("STUDENTS", sb);
  const X = S.map((r) => (r[4] + r[5]) / r[2][2] * 100);
  const Y = S.map((r) => (r[2][2] - r[3][2]) / r[2][2] * 100);
  const m = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const mx = m(X), my = m(Y);
  let sxy = 0, sxx = 0, syy = 0;
  X.forEach((x, i) => { sxy += (x - mx) * (Y[i] - my); sxx += (x - mx) ** 2; syy += (Y[i] - my) ** 2; });
  return sxy / Math.sqrt(sxx * syy);
}

/* 遅延・メモ化コンテキスト。ctx.landing などを初めて参照したときに構築する */
function makeContext() {
  const memo = {};
  const lazy = (k, f) => Object.defineProperty(ctx, k, { get() { if (!(k in memo)) memo[k] = f(); return memo[k]; } });
  const ctx = {};
  lazy("html", () => ({ index: read(PAGES.index), dashboard: read(PAGES.dashboard), students: read(PAGES.students) }));
  lazy("landing", landingSandbox);
  lazy("dashboard", () => dashboardSandbox());
  lazy("students", studentsSandbox);
  ctx.dashboardWith = dashboardSandbox;
  ctx.read = read;
  ctx.exists = exists;
  return ctx;
}

module.exports = {
  ROOT, PAGES, read, exists, makeContext,
  stripScripts, stripTags, inlineScripts, styleBlocks, staticText, elementsByClass, sliceBetween,
  cssRule, pxValues, deltaE, studentsR2020,
};
