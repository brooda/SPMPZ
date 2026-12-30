import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getJourneyState, initializeMapJourney, projectCoordinates } from "../js/map-journey.mjs";

test("zoom-out reveals Poland before Europe and ends with the interactive map", () => {
  const start = getJourneyState(0);
  const poland = getJourneyState(0.35);
  const europe = getJourneyState(0.8);
  const end = getJourneyState(1);
  assert.equal(start.fortressScale, 1);
  assert.equal(start.polandOpacity, 0);
  assert.ok(poland.fortressScale < start.fortressScale);
  assert.ok(poland.polandOpacity > 0);
  assert.equal(poland.europeOpacity, 0);
  assert.equal(europe.fortressOpacity, 0);
  assert.equal(europe.europeOpacity, 1);
  assert.equal(europe.citiesOpacity, 1);
  assert.equal(end.mapOpacity, 1);
  assert.equal(end.canvasOpacity, 0);
  assert.equal(end.dock, 1);
});

test("scroll scene clamps overscroll and is reversible without accumulated state", () => {
  assert.deepEqual(getJourneyState(-1), getJourneyState(0));
  assert.deepEqual(getJourneyState(2), getJourneyState(1));
  const halfway = getJourneyState(0.5);
  getJourneyState(1);
  assert.deepEqual(getJourneyState(0.5), halfway);
});

test("geographical projection matches the web-map tile grid", () => {
  assert.deepEqual(projectCoordinates(0, 0), { x: 128, y: 128 });
  assert.deepEqual(projectCoordinates(0, 180), { x: 256, y: 128 });
  const zamosc = projectCoordinates(50.7231, 23.2519);
  assert.ok(zamosc.x > 144 && zamosc.x < 145);
  assert.ok(zamosc.y > 85 && zamosc.y < 87);
  assert.ok(Number.isFinite(projectCoordinates(90, 0).y));
});

function sceneFixture({ reduced = false, failFetch = false } = {}) {
  const style = () => ({ setProperty(key, value) { this[key] = String(value); },
    removeProperty(key) { delete this[key]; } });
  const frames = new Map();
  let serial = 0;
  const motion = new EventTarget();
  motion.matches = !reduced;
  const win = new EventTarget();
  Object.assign(win, { innerWidth: 1440, innerHeight: 900, scrollY: 0,
    devicePixelRatio: 1, matchMedia: () => motion,
    requestAnimationFrame: (callback) => { frames.set(++serial, callback); return serial; },
    cancelAnimationFrame: (id) => frames.delete(id),
    Path2D: class { moveTo() {} lineTo() {} closePath() {} },
    fetch: async () => ({ ok: !failFetch, json: async () => JSON.parse(readFileSync(new URL("../js/europe-boundaries.geojson", import.meta.url), "utf8")) }),
  });
  const main = { dataset: {}, style: style(), prepend() {} };
  const element = new EventTarget();
  element.style = style();
  element.getBoundingClientRect = () => ({ left: 100, top: 2400 - win.scrollY, width: 1240, height: 650 });
  const context = Object.fromEntries(["setTransform", "clearRect", "save", "restore", "beginPath", "rect", "clip", "translate", "scale", "fill", "stroke", "moveTo", "lineTo", "setLineDash", "arc", "strokeText", "fillText"].map((name) => [name, () => {}]));
  const canvas = { width: 0, height: 0, setAttribute() {}, getContext: () => context, remove() {} };
  const doc = { body: { dataset: { page: "home" } }, defaultView: win,
    querySelector: () => main, createElement: () => canvas };
  const map = { getCenter: () => ({ lat: 47, lng: 10 }), getZoom: () => 5 };
  const flush = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach((callback) => callback()); };
  return { doc, win, main, element, map, flush, motion, frames };
}

test("scroll hands off to the real map and reverses when returning to the hero", async () => {
  const scene = sceneFixture();
  await initializeMapJourney(scene.doc, scene.map, scene.element);
  scene.flush();
  assert.equal(scene.element.style.opacity, 0);
  assert.equal(scene.element.style.pointerEvents, "none");
  scene.win.scrollY = 2280;
  scene.win.dispatchEvent(new Event("scroll"));
  scene.flush();
  assert.equal(scene.element.style.opacity, 1);
  assert.equal(scene.element.style.pointerEvents, "");
  assert.equal(scene.main.style["--fortress-opacity"], "0");
  scene.win.scrollY = 0;
  scene.win.dispatchEvent(new Event("scroll"));
  scene.flush();
  assert.equal(scene.element.style.opacity, 0);
  assert.equal(scene.main.style["--fortress-scale"], "1");
});

test("reduced motion restores map access and cancels scheduled animation", async () => {
  const scene = sceneFixture();
  await initializeMapJourney(scene.doc, scene.map, scene.element);
  scene.motion.matches = false;
  scene.motion.dispatchEvent(new Event("change"));
  assert.equal(scene.frames.size, 0);
  assert.equal(scene.main.dataset.mapJourney, undefined);
  assert.equal(scene.element.style.opacity, undefined);
});

test("unavailable geographic data and reduced motion leave the real map untouched", async () => {
  for (const options of [{ reduced: true }, { failFetch: true }]) {
    const scene = sceneFixture(options);
    await initializeMapJourney(scene.doc, scene.map, scene.element);
    scene.flush();
    assert.equal(scene.main.dataset.mapJourney, undefined);
    assert.equal(scene.element.style.opacity, undefined);
  }
});

test("keyboard focus makes the real map available immediately", async () => {
  const scene = sceneFixture();
  await initializeMapJourney(scene.doc, scene.map, scene.element);
  scene.flush();
  scene.element.dispatchEvent(new Event("focusin"));
  assert.equal(scene.element.style.opacity, undefined);
  assert.equal(scene.main.dataset.mapJourney, undefined);
  assert.equal(scene.main.style["--fortress-opacity"], "0", "interacting with the final map must not resurrect the large fortress");
});
