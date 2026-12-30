import test from "node:test";
import assert from "node:assert/strict";
import { initializeSite } from "../js/modern-site.mjs";

class FakeElement {
  constructor(dataset = {}) {
    this.dataset = { ...dataset };
    this.attributes = new Map();
    this.listeners = new Map();
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  addEventListener(name, handler) {
    const handlers = this.listeners.get(name) ?? [];
    handlers.push(handler);
    this.listeners.set(name, handlers);
  }

  dispatch(name, event = {}) {
    for (const handler of this.listeners.get(name) ?? []) handler(event);
  }
}

function buildPage() {
  const root = new FakeElement({ variant: "c" });
  const classes = new Set();
  root.classList = {
    add: (value) => classes.add(value),
    contains: (value) => classes.has(value),
  };

  const navToggle = new FakeElement();
  navToggle.setAttribute("aria-expanded", "false");
  const header = new FakeElement();
  const menuLink = new FakeElement();
  const nav = new FakeElement();
  nav.querySelectorAll = () => [menuLink];
  const theme = new FakeElement();
  const documentListeners = new Map();

  const doc = {
    documentElement: root,
    getElementById(id) {
      return {
        "nav-toggle": navToggle,
        "primary-navigation": nav,
        "site-header": header,
      }[id] ?? null;
    },
    querySelector(selector) {
      return selector === 'meta[name="theme-color"]' ? theme : null;
    },
    querySelectorAll() {
      return [];
    },
    addEventListener(name, handler) {
      documentListeners.set(name, handler);
    },
    dispatch(name, event) {
      documentListeners.get(name)?.(event);
    },
  };

  const storageCalls = [];
  const historyCalls = [];
  const win = {
    location: {
      search: "?variant=a",
      href: "https://example.org/index.html?variant=a#aktualnosci",
    },
    localStorage: {
      getItem: (key) => storageCalls.push(["get", key]),
      setItem: (key, value) => storageCalls.push(["set", key, value]),
    },
    history: {
      replaceState: (...args) => historyCalls.push(args),
    },
  };

  return {
    classes,
    doc,
    header,
    historyCalls,
    menuLink,
    navToggle,
    root,
    storageCalls,
    theme,
    win,
  };
}

test("initializer always presents Europe and ignores legacy variant preferences", () => {
  const page = buildPage();

  initializeSite(page.doc, page.win);

  assert.equal(page.root.dataset.variant, "d");
  assert.equal(page.theme.getAttribute("content"), "#f8ecdf");
  assert.equal(page.classes.has("js"), true);
  assert.deepEqual(page.storageCalls, []);
  assert.deepEqual(page.historyCalls, []);
});

test("mobile navigation closes from an anchor and Escape", () => {
  const page = buildPage();
  initializeSite(page.doc, page.win);

  page.navToggle.dispatch("click");
  assert.equal(page.header.dataset.navOpen, "true");
  assert.equal(page.navToggle.getAttribute("aria-expanded"), "true");

  page.menuLink.dispatch("click");
  assert.equal(page.header.dataset.navOpen, "false");

  page.navToggle.dispatch("click");
  page.doc.dispatch("keydown", { key: "Escape" });
  assert.equal(page.header.dataset.navOpen, "false");
  assert.equal(page.navToggle.getAttribute("aria-expanded"), "false");
});

function buildDepthPage({ mobile = false, reduced = false } = {}) {
  const page = buildPage();
  const styles = () => {
    const values = new Map();
    return { setProperty: (key, value) => values.set(key, value),
      removeProperty: (key) => values.delete(key), getPropertyValue: (key) => values.get(key) ?? "" };
  };
  const hero = new EventTarget();
  hero.style = styles();
  const main = { style: styles() };
  const win = new EventTarget();
  Object.assign(win, { innerHeight: 800, innerWidth: mobile ? 390 : 1440, scrollY: 0 });
  hero.getBoundingClientRect = () => ({ top: -win.scrollY, bottom: 600 - win.scrollY, height: 600 });
  const motion = new EventTarget();
  motion.matches = !reduced;
  const pointer = new EventTarget();
  pointer.matches = !mobile;
  win.matchMedia = (query) => query.includes("min-width") ? pointer : motion;
  const frames = new Map();
  let nextFrame = 0;
  win.requestAnimationFrame = (callback) => { frames.set(++nextFrame, callback); return nextFrame; };
  win.cancelAnimationFrame = (id) => frames.delete(id);
  const query = page.doc.querySelector.bind(page.doc);
  page.doc.querySelector = (selector) => selector === ".hero" ? hero : selector === "#main-content" ? main : query(selector);
  page.doc.defaultView = win;
  const flush = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach((callback) => callback()); };
  return { ...page, hero, main, win, motion, frames, flush };
}

test("hero depth shares one frame for repeated scroll events", () => {
  const page = buildDepthPage();
  initializeSite(page.doc);
  page.flush();
  const initial = page.hero.style.getPropertyValue("--depth-photo");
  page.win.scrollY = 300;
  page.win.dispatchEvent(new Event("scroll"));
  page.win.dispatchEvent(new Event("scroll"));
  assert.equal(page.frames.size, 1);
  page.flush();
  assert.notEqual(page.hero.style.getPropertyValue("--depth-photo"), initial);
});

test("reduced motion cancels pending hero movement and clears its transforms", () => {
  const page = buildDepthPage();
  initializeSite(page.doc);
  page.flush();
  page.win.dispatchEvent(new Event("scroll"));
  page.motion.matches = false;
  page.motion.dispatchEvent(new Event("change"));
  assert.equal(page.frames.size, 0);
  assert.equal(page.hero.style.getPropertyValue("--depth-photo"), "");
  page.win.dispatchEvent(new Event("scroll"));
  assert.equal(page.frames.size, 0);
});
