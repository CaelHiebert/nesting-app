/* ==========================================================================
   00-util.js — namespace, DOM helper, escaping, number/length/date formatters.

   CONTRACT (used by every other file):
     h(tag, attrs?, ...children)  -> HTMLElement
        tag:   'div', 'div.cls1.cls2', 'span#id.cls'
        attrs: { class, style (string|object), html (innerHTML), text, title,
                 dataset:{}, on:{click:fn}, onclick:fn, any other attribute }
        children: Node | string | number | null/false (skipped) | arrays (flattened)
     svgEl(tag, attrs, ...children) -> SVGElement (same rules, SVG namespace)
     esc(s)            HTML-escape for string templates
     F.*               formatters (all return strings; null/undefined -> '—'):
        F.num(n, dp=0)        1,234.5           F.int(n)      1,235
        F.kg(n, dp=0)         "1,234 kg"        F.kgShort(n)  "1.2 t" / "834 kg"
        F.pct(r, dp=1)        ratio -> "12.3%"  F.signedPct(r) "+12.3%"
        F.inch(n)             65.688 -> 65 11/16"   (nearest 1/16, operator format)
        F.inchDec(n, dp=2)    65.69"             F.m(n)  "12.20 m"
        F.weeks(n, dp=1)      "3.2 wk" / "3.2 sem"  (language-aware)
        F.date(iso) / F.dateTime(iso) / F.time(iso)  (language-aware)
        F.bytes(n)            "19 KB"
   ========================================================================== */
(function () {
  'use strict';
  const App = (window.App = window.App || {});

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function applyAttrs(el, attrs, isSvg) {
    if (!attrs) return;
    for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class' || k === 'className') {
        if (isSvg) el.setAttribute('class', v); else el.className = (el.className ? el.className + ' ' : '') + v;
      } else if (k === 'style') {
        if (typeof v === 'string') el.style.cssText += v; else Object.assign(el.style, v);
      } else if (k === 'html') {
        el.innerHTML = v;
      } else if (k === 'text') {
        el.textContent = v;
      } else if (k === 'dataset') {
        for (const d in v) el.dataset[d] = v[d];
      } else if (k === 'on') {
        for (const ev in v) el.addEventListener(ev, v[ev]);
      } else if (k.startsWith('on') && typeof v === 'function') {
        el.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (v === true) {
        el.setAttribute(k, '');
      } else {
        el.setAttribute(k, v);
      }
    }
  }

  function appendKids(el, kids) {
    for (const c of kids) {
      if (c == null || c === false || c === true) continue;
      if (Array.isArray(c)) appendKids(el, c);
      else if (c instanceof Node) el.appendChild(c);
      else el.appendChild(document.createTextNode(String(c)));
    }
  }

  function parseTag(tag) {
    const m = String(tag).split(/(?=[.#])/);
    const out = { tag: m[0] || 'div', cls: [], id: null };
    for (const p of m.slice(1)) {
      if (p[0] === '.') out.cls.push(p.slice(1)); else if (p[0] === '#') out.id = p.slice(1);
    }
    return out;
  }

  function h(tag, attrs, ...kids) {
    if (attrs instanceof Node || typeof attrs === 'string' || typeof attrs === 'number' || Array.isArray(attrs)) {
      kids.unshift(attrs); attrs = null;
    }
    const p = parseTag(tag);
    const el = document.createElement(p.tag);
    if (p.cls.length) el.className = p.cls.join(' ');
    if (p.id) el.id = p.id;
    applyAttrs(el, attrs, false);
    appendKids(el, kids);
    return el;
  }

  function svgEl(tag, attrs, ...kids) {
    const el = document.createElementNS(SVG_NS, tag);
    applyAttrs(el, attrs, true);
    appendKids(el, kids);
    return el;
  }

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function esc(s) { return s == null ? '' : String(s).replace(/[&<>"']/g, (c) => ESC[c]); }

  // ---------- formatters ----------
  const DASH = '—';
  const nfCache = {};
  function nf(dp) {
    const k = dp;
    return nfCache[k] || (nfCache[k] = new Intl.NumberFormat('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp }));
  }
  const isNum = (n) => typeof n === 'number' && isFinite(n);
  const lang = () => (App.state && App.state.lang) || 'en';

  function gcd(a, b) { return b ? gcd(b, a % b) : a; }

  const F = {
    num(n, dp = 0) { return isNum(n) ? nf(dp).format(n) : DASH; },
    int(n) { return isNum(n) ? nf(0).format(Math.round(n)) : DASH; },
    kg(n, dp = 0) { return isNum(n) ? nf(dp).format(n) + ' kg' : DASH; },
    kgShort(n) {
      if (!isNum(n)) return DASH;
      return Math.abs(n) >= 10000 ? nf(1).format(n / 1000) + ' t' : nf(0).format(n) + ' kg';
    },
    pct(r, dp = 1) { return isNum(r) ? nf(dp).format(r * 100) + '%' : DASH; },
    signedPct(r, dp = 1) { return isNum(r) ? (r > 0 ? '+' : r < 0 ? '−' : '') + nf(dp).format(Math.abs(r) * 100) + '%' : DASH; },
    /** 65.688 -> 65 11/16"  (rounded to the nearest 1/16) */
    inch(n, withMark = true) {
      if (!isNum(n)) return DASH;
      const neg = n < 0; n = Math.abs(n);
      let whole = Math.floor(n);
      let six = Math.round((n - whole) * 16);
      if (six === 16) { whole += 1; six = 0; }
      let s = '';
      if (six === 0) s = String(whole);
      else {
        const g = gcd(six, 16);
        const frac = six / g + '/' + 16 / g;
        s = whole ? whole + ' ' + frac : frac;
      }
      return (neg ? '−' : '') + s + (withMark ? '"' : '');
    },
    inchDec(n, dp = 2) { return isNum(n) ? nf(dp).format(n) + '"' : DASH; },
    m(n, dp = 2) { return isNum(n) ? nf(dp).format(n) + ' m' : DASH; },
    weeks(n, dp = 1) { return isNum(n) ? nf(dp).format(n) + (lang() === 'es' ? ' sem' : ' wk') : DASH; },
    bytes(n) { return isNum(n) ? nf(0).format(Math.ceil(n / 1024)) + ' KB' : DASH; },
    date(iso) {
      if (!iso) return DASH;
      const d = new Date(String(iso).length === 10 ? iso + 'T12:00:00' : iso);
      return d.toLocaleDateString(lang() === 'es' ? 'es-MX' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' });
    },
    dateTime(iso) {
      if (!iso) return DASH;
      const d = new Date(iso);
      return d.toLocaleString(lang() === 'es' ? 'es-MX' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    },
    time(iso) {
      if (!iso) return DASH;
      return new Date(iso).toLocaleTimeString(lang() === 'es' ? 'es-MX' : 'en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    },
    /** '2026-12-02T00:45:01Z' -> 'Dec 2, 2026, 00:45 UTC' (snapshot times are shown in UTC, as recorded) */
    utc(iso) {
      if (!iso) return DASH;
      const d = new Date(iso);
      return d.toLocaleDateString(lang() === 'es' ? 'es-MX' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }) + ', ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' UTC';
    },
    month(ym) {
      const d = new Date(ym + '-15T12:00:00');
      return d.toLocaleDateString(lang() === 'es' ? 'es-MX' : 'en-US', { month: 'short' });
    },
  };

  /** Part family for filtering: "GN-B84.2" -> "GN", "A002939" -> "A00…" (numeric codes grouped) */
  function family(partNo) {
    const s = String(partNo || '');
    const i = s.indexOf('-');
    if (i > 0) return s.slice(0, i);
    const m = s.match(/^[A-Z]+/);
    return m ? m[0] + '…' : s;
  }

  function debounce(fn, ms) {
    let t; return function (...a) { clearTimeout(t); t = setTimeout(() => fn.apply(this, a), ms); };
  }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function sum(arr, f) { let s = 0; for (const x of arr) { const v = f ? f(x) : x; if (isNum(v)) s += v; } return s; }
  function groupBy(arr, f) { const m = new Map(); for (const x of arr) { const k = f(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return m; }
  function countBy(arr, f) { const m = {}; for (const x of arr) { const k = f(x); m[k] = (m[k] || 0) + 1; } return m; }

  App.h = h; App.svgEl = svgEl; App.esc = esc; App.F = F;
  App.util = { family, debounce, clone, sum, groupBy, countBy, isNum };
  window.h = h; window.svgEl = svgEl; window.esc = esc; window.F = F;
})();
