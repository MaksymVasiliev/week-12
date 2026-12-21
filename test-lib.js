/* Міні-бібліотека тестів для «Картотеки» — працює в браузері, без Node.
   describe / it / expect + mountApp(): запускає застосунок в окремому екрані (iframe)
   і дає тестові «руки»: $, click, type, submit, waitFor, reload, mock, requests. */
(() => {
  "use strict";

  // ---------- реєстр тестів ----------
  const registry = [];
  const suiteStack = [];
  function describe(name, fn) { suiteStack.push(name); try { fn(); } finally { suiteStack.pop(); } }
  function it(name, fn) { registry.push({ name: [...suiteStack, name].join(" › "), fn }); }
  it.skip = (name) => registry.push({ name: [...suiteStack, name].join(" › "), fn: null });

  // ---------- expect ----------
  const show = (v) => {
    if (v && typeof v === "object" && typeof v.nodeType === "number") return `<${String(v.tagName).toLowerCase()}${v.className ? "." + String(v.className).trim().replace(/\s+/g, ".") : ""}>`;
    try { return JSON.stringify(v); } catch (_) { return String(v); }
  };
  function expect(actual) {
    const make = (negate) => {
      const check = (ok, msg) => { if (ok === negate) throw new Error(msg); };
      const n = negate ? "не " : "";
      return {
        toBe: (e) => check(Object.is(actual, e), `очікували ${n}${show(e)}, отримали ${show(actual)}`),
        toEqual: (e) => check(JSON.stringify(actual) === JSON.stringify(e), `очікували ${n}${show(e)}, отримали ${show(actual)}`),
        toBeTruthy: () => check(!!actual, `очікували ${n}істинне значення, отримали ${show(actual)}`),
        toBeFalsy: () => check(!actual, `очікували ${n}хибне значення, отримали ${show(actual)}`),
        toBeNull: () => check(actual === null, `очікували ${n}null, отримали ${show(actual)}`),
        toExist: () => check(actual !== null && actual !== undefined, negate ? `елемент існує, а не мав би: ${show(actual)}` : `елемента не знайдено`),
        toContain: (x) => check(typeof actual === "string" ? actual.includes(x) : Array.from(actual || []).includes(x), `${show(actual)} ${n}містить ${show(x)}`),
        toMatch: (re) => check(new RegExp(re).test(String(actual)), `${show(actual)} ${n}відповідає ${re}`),
        toHaveLength: (len) => check((actual ? actual.length : -1) === len, `очікували довжину ${n}${len}, отримали ${actual ? actual.length : "undefined"}`),
        toHaveClass: (cls) => check(!!(actual && actual.classList && actual.classList.contains(cls)), `${show(actual)} ${n}має клас "${cls}"`),
        toBeGreaterThan: (x) => check(actual > x, `${show(actual)} ${n}більше за ${x}`),
        toBeLessThan: (x) => check(actual < x, `${show(actual)} ${n}менше за ${x}`),
        toBeDisabled: () => check(!!(actual && actual.disabled), `${show(actual)} ${n}вимкнений (disabled)`),
        toBeVisible: () => check(!!actual && isVisible(actual), `${show(actual)} ${n}видимий`),
      };
    };
    const api = make(false);
    api.not = make(true);
    return api;
  }
  function isVisible(el) {
    if (!el || !el.ownerDocument || !el.ownerDocument.defaultView) return false;
    const cs = el.ownerDocument.defaultView.getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && el.getClientRects().length > 0;
  }

  // ---------- екран (iframe) ----------
  const apiCache = new Map(); // кеш відповідей API між усіма екранами — бережемо ліміт частоти
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const esc = (s) => String(s).replace(/<\/script>/gi, "<\\/script>");

  // Обгортка fetch усередині екрана: моки → офлайн-копія API (fixtures.js) → кеш → справжня мережа.
  // Усе пише в page.requests (source: mock | fixture | cache | network).
  const WRAPPER = `<script>(function(){
    var real = window.fetch, P = window.parent, me = window.__pageId;
    window.fetch = async function(input, init){
      var url = typeof input === "string" ? input : (input && input.url) || String(input);
      var method = ((init && init.method) || "GET").toUpperCase();
      var ctx = P.__tl_pages[me];
      var rec = { method: method, url: url, status: null, source: "network" };
      ctx.requests.push(rec);
      var mock = ctx.mocks.find(function(m){ return m.test(url); });
      if (mock) {
        if (mock.delay) await new Promise(function(r){ setTimeout(r, mock.delay); });
        if (init && init.signal && init.signal.aborted) { rec.status = "aborted"; throw new DOMException("The user aborted a request.", "AbortError"); }
        rec.source = "mock";
        if (mock.error) { rec.status = "network"; throw new TypeError("Failed to fetch"); }
        rec.status = mock.status;
        return new Response(mock.body, { status: mock.status, statusText: mock.status === 200 ? "OK" : "", headers: { "Content-Type": "application/json; charset=utf-8" } });
      }
      if (method === "GET" && P.__tl_fakeApi && !ctx.network) {
        var fx = P.__tl_fakeApi(url);
        if (fx) {
          await new Promise(function(r){ setTimeout(r, 300); });
          if (init && init.signal && init.signal.aborted) { rec.status = "aborted"; throw new DOMException("The user aborted a request.", "AbortError"); }
          rec.source = "fixture"; rec.status = fx.status;
          return new Response(JSON.stringify(fx.body), { status: fx.status, statusText: fx.status === 200 ? "OK" : "Not Found", headers: { "Content-Type": "application/json; charset=utf-8" } });
        }
      }
      var key = method + " " + url;
      var hit = method === "GET" && P.__tl_cache.get(key);
      if (hit) { await new Promise(function(r){ setTimeout(r, 300); }); rec.source = "cache"; rec.status = hit.status; return new Response(hit.body, { status: hit.status, statusText: hit.statusText, headers: { "Content-Type": hit.type } }); }
      var r;
      try { r = await real.call(window, input, init); }
      catch (e) { rec.status = e && e.name === "AbortError" ? "aborted" : "network"; throw e; }
      var body = await r.clone().text();
      if (method === "GET" && (r.ok || r.status === 404)) P.__tl_cache.set(key, { status: r.status, statusText: r.statusText, body: body, type: r.headers.get("content-type") || "application/json" });
      rec.status = r.status;
      return r;
    };
  })();<\/script>`;
  window.__tl_cache = apiCache;
  window.__tl_pages = {};
  let pageSeq = 0;

  function buildDoc(build, pageId) {
    let doc = build.html;
    doc = doc.replace(/<link\s+[^>]*href=["'][^"']*style\.css["'][^>]*>/i, () => `<style>\n${build.css || ""}\n</style>`);
    doc = doc.replace(/<script\s+[^>]*src=["'][^"']*app\.js["'][^>]*>\s*<\/script>/i, () => `<script>\n${esc(build.js)}\n<\/script>`);
    const head = `<script>window.__pageId=${pageId};window.__tl_errors=[];addEventListener("error",function(e){__tl_errors.push(e.message)});addEventListener("unhandledrejection",function(e){__tl_errors.push(String(e.reason&&e.reason.message||e.reason))});<\/script>` + WRAPPER;
    doc = /<head[^>]*>/i.test(doc) ? doc.replace(/<head[^>]*>/i, (m) => m + head) : head + doc;
    return doc;
  }

  // mountApp(build, { container, mocks }) → page
  async function mountApp(build, opts = {}) {
    const container = opts.container || document.body;
    const pageId = ++pageSeq;
    const ctx = { requests: [], mocks: [], errors: [], network: !!opts.network };
    window.__tl_pages[pageId] = ctx;
    const addMock = (pattern, opts2 = {}) => {
      const test = pattern instanceof RegExp ? (u) => pattern.test(u) : (u) => u.includes(pattern);
      const body = typeof opts2.body === "string" ? opts2.body : JSON.stringify(opts2.body === undefined ? {} : opts2.body);
      ctx.mocks.unshift({ test, status: opts2.status || 200, body, delay: opts2.delay || 0, error: !!opts2.error });
    };
    for (const m of opts.mocks || []) addMock(m.pattern, m);
    const page = {
      id: pageId, win: null, doc: null, requests: ctx.requests, frame: null,
      get errors() { return page.win && page.win.__tl_errors ? page.win.__tl_errors : ctx.errors; },
      mock: addMock,
      useNetwork() { ctx.network = true; },   // ходити у справжній API замість офлайн-копії
      $: (sel) => page.doc.querySelector(sel),
      $$: (sel) => Array.from(page.doc.querySelectorAll(sel)),
      text: (sel) => { const el = typeof sel === "string" ? page.doc.querySelector(sel) : sel; return el ? el.textContent.replace(/\s+/g, " ").trim() : null; },
      visible: (el) => isVisible(typeof el === "string" ? page.doc.querySelector(el) : el),
      click(target) {
        const el = typeof target === "string" ? page.doc.querySelector(target) : target;
        if (!el) throw new Error(`click: немає елемента ${target}`);
        el.dispatchEvent(new page.win.MouseEvent("click", { bubbles: true, cancelable: true, view: page.win }));
      },
      // «справжній» клік: туди, де елемент намальований — ловить шари, що перекривають кнопки
      realClick(target) {
        const el = typeof target === "string" ? page.doc.querySelector(target) : target;
        if (!el) throw new Error(`realClick: немає елемента ${target}`);
        const r = el.getBoundingClientRect();
        const hit = page.doc.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!hit) throw new Error("realClick: елемент поза видимою областю екрана");
        hit.dispatchEvent(new page.win.MouseEvent("click", { bubbles: true, cancelable: true, view: page.win, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
        return hit;
      },
      type(target, value) {
        const el = typeof target === "string" ? page.doc.querySelector(target) : target;
        if (!el) throw new Error(`type: немає поля ${target}`);
        el.focus(); el.value = value;
        el.dispatchEvent(new page.win.Event("input", { bubbles: true }));
        el.dispatchEvent(new page.win.Event("change", { bubbles: true }));
      },
      check(target, on = true) {
        const el = typeof target === "string" ? page.doc.querySelector(target) : target;
        if (!el) throw new Error(`check: немає елемента ${target}`);
        el.checked = on;
        el.dispatchEvent(new page.win.Event("input", { bubbles: true }));
        el.dispatchEvent(new page.win.Event("change", { bubbles: true }));
      },
      select(target, value) { page.type(target, value); },
      submit(target) {
        const form = typeof target === "string" ? page.doc.querySelector(target) : target;
        if (!form) throw new Error(`submit: немає форми ${target}`);
        if (typeof form.requestSubmit === "function") form.requestSubmit();
        else form.dispatchEvent(new page.win.Event("submit", { bubbles: true, cancelable: true }));
      },
      async waitFor(what, ms = 8000) {
        const t0 = Date.now();
        while (Date.now() - t0 < ms) {
          let v = null;
          try { v = typeof what === "string" ? page.doc.querySelector(what) : what(); } catch (_) {}
          if (v) return v;
          await sleep(60);
        }
        const errs = page.errors;
        throw new Error(`waitFor: не дочекалися ${typeof what === "string" ? what : "умови"} за ${ms} мс` + (errs.length ? `; на екрані помилка: ${errs[0]}` : ""));
      },
      wait: sleep,
      // дочекатися, поки застосунок «заспокоїться»: є картки, або порожній/помилковий стан,
      // який тримається, коли всі запити вже завершилися
      async waitReady(ms = 12000) {
        const t0 = Date.now();
        let calm = 0;
        while (Date.now() - t0 < ms) {
          const card = page.doc.querySelector(".card");
          if (card) return card;
          const stateEl = page.doc.querySelector(".empty, .error");
          const pending = ctx.requests.some((r) => r.status === null);
          if (stateEl && !pending && ctx.requests.length) { if (++calm >= 5) return stateEl; } else calm = 0;
          await sleep(60);
        }
        const errs = page.errors;
        throw new Error(`waitReady: застосунок не показав ні карток, ні порожнього стану за ${ms} мс` + (errs.length ? `; на екрані помилка: ${errs[0]}` : ""));
      },
      storage: {
        get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
        set: (k, v) => { try { localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); } catch (_) {} },
        clear: () => { try { localStorage.removeItem("favorites"); localStorage.removeItem("notes"); localStorage.removeItem("favourites"); localStorage.removeItem("note"); } catch (_) {} },
      },
      async reload() {
        const old = page.frame;
        await mountFrame();
        if (old && old.parentNode) old.remove();
        await page.waitReady();
        return page;
      },
      destroy() { if (page.frame && page.frame.parentNode) page.frame.remove(); delete window.__tl_pages[pageId]; },
    };
    function mountFrame() {
      return new Promise((resolve) => {
        const f = document.createElement("iframe");
        f.className = "tl-screen";
        f.setAttribute("title", "Екран тесту");
        f.srcdoc = buildDoc(build, pageId);
        f.addEventListener("load", () => {
          page.frame = f; page.win = f.contentWindow; page.doc = f.contentWindow.document;
          resolve();
        });
        container.appendChild(f);
      });
    }
    // помилки, що сталися до того, як ми підписалися (синхронний код застосунку), ловимо через onerror у документі
    await mountFrame();
    return page;
  }

  // ---------- запуск ----------
  async function runTests({ build, container, tests, onTest, timeout = 20000 }) {
    const list = tests || registry;
    const results = [];
    for (const t of list) {
      if (!t.fn) { results.push({ name: t.name, skipped: true }); onTest && onTest(results[results.length - 1]); continue; }
      let page = null;
      const started = Date.now();
      try {
        try { localStorage.removeItem("favorites"); localStorage.removeItem("notes"); localStorage.removeItem("favourites"); localStorage.removeItem("note"); } catch (_) {}
        page = await mountApp(build, { container });
        await Promise.race([
          t.fn(page),
          new Promise((_, rej) => setTimeout(() => rej(new Error(`тест не завершився за ${timeout / 1000} с`)), timeout)),
        ]);
        results.push({ name: t.name, ok: true, ms: Date.now() - started });
      } catch (e) {
        results.push({ name: t.name, ok: false, error: e && e.message ? e.message : String(e), ms: Date.now() - started });
      } finally {
        if (page) page.destroy();
      }
      onTest && onTest(results[results.length - 1]);
    }
    return results;
  }

  // Виконати текст tests.js в ізольованому реєстрі (для Мисливця)
  function collectTests(source) {
    const local = [];
    const stack = [];
    const d = (name, fn) => { stack.push(name); try { fn(); } finally { stack.pop(); } };
    const i = (name, fn) => local.push({ name: [...stack, name].join(" › "), fn });
    i.skip = (name) => local.push({ name: [...stack, name].join(" › "), fn: null });
    new Function("describe", "it", "expect", source)(d, i, expect);
    return local;
  }

  Object.assign(window, { describe, it, expect, mountApp, runTests, collectTests, __tl_registry: registry });
})();
