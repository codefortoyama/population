"use strict";
/* Shared DOM/Chart stubs so the site scripts can run under Node for tests. */
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..", "..");

function makeEl() {
  const el = {
    textContent: "", innerHTML: "", disabled: false, value: "2020", checked: false, hidden: false,
    style: {}, dataset: {}, attrs: {}, classList: { toggle() {}, add() {}, remove() {}, contains() { return false; } },
    addEventListener() {}, appendChild() {},
    setAttribute(k, v) { el.attrs[k] = String(v); },
    getAttribute(k) { return k in el.attrs ? el.attrs[k] : null; },
    removeAttribute(k) { delete el.attrs[k]; },
    querySelector() { return makeEl(); },
    querySelectorAll() { return []; },
    closest() { return null; },
  };
  return el;
}

/* opts.dataFiles: data scripts to preload (default: towns/townage/censustown)
 * opts.search:    location.search for URL-parameter tests (e.g. "?age=a65") */
function makeSandbox(opts) {
  opts = opts || {};
  const ids = {};
  const made = [];
  const urls = [];
  const search = opts.search || "";
  const sandbox = {
    console,
    URL, URLSearchParams,
    __made: made,
    __urls: urls,
    location: { search, hash: "", href: "https://example.test/dashboard.html" + search },
    history: { replaceState(_s, _t, u) { urls.push(String(u)); }, pushState(_s, _t, u) { urls.push(String(u)); } },
    document: {
      getElementById(id) { if (!ids[id]) ids[id] = makeEl(); return ids[id]; },
      querySelector: () => ({ innerHTML: "", appendChild() {} }),
      querySelectorAll: () => [],
      createElement: () => makeEl(),
      head: { appendChild() {} },
    },
    Chart: class { constructor(canvas, cfg) { made.push({ canvas, cfg }); } destroy() {} },
    window: {
      addEventListener(ev, cb) { if (ev === "DOMContentLoaded") cb(); },
      matchMedia: () => ({ matches: false }),
    },
  };
  sandbox.document.body = makeEl();
  vm.createContext(sandbox);
  const domIds = [
    "kCensusLabel", "kJukiLabel", "kDiffLabel", "kCensus", "kCensusDate", "kJuki", "kJukiDate",
    "kDiff", "kDiffDate", "scopeNote", "ageFilter", "townSearch", "townList", "townGo",
    "townClear", "g5", "trend", "diff", "tabOverview", "tabRank", "rankYear",
    "rankCount-age", "rankCount-agesex", "rankCount-lifesex", "rankCount-town",
    "rankCount-oaza", "rankCount-district", "viewOverview", "viewRank", "warnDyn",
  "rankSus", "rankSusNote",
  ];
  domIds.forEach((id) => { sandbox[id] = sandbox.document.getElementById(id); });

  const files = opts.dataFiles || ["data/towns.js", "data/townage.js", "data/censustown.js"];
  for (const f of files) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), sandbox, { filename: f });
  }
  const html = fs.readFileSync(path.join(ROOT, "dashboard.html"), "utf8");
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const inline = blocks.reduce((a, b) => (b.length > a.length ? b : a), "");
  vm.runInContext(inline, sandbox, { filename: "index-inline" });
  return { sandbox, made, ids, urls };
}

module.exports = { ROOT, makeEl, makeSandbox };
