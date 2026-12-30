import { partnerCities } from "./partner-map-data.mjs";

const clamp = (value) => Math.max(0, Math.min(1, value));
const mix = (from, to, amount) => from + (to - from) * amount;
const ease = (value, start, end) => {
  const t = clamp((value - start) / (end - start));
  return t * t * (3 - 2 * t);
};

export function getJourneyState(progress) {
  const p = clamp(progress);
  const mapOpacity = ease(p, 0.9, 1);
  return {
    fortressScale: Math.exp(-4.2 * ease(p, 0, 0.5)),
    fortressOpacity: 1 - ease(p, 0.4, 0.56),
    polandOpacity: ease(p, 0.1, 0.32),
    europeOpacity: ease(p, 0.42, 0.68),
    citiesOpacity: ease(p, 0.56, 0.78),
    dock: ease(p, 0.74, 0.96),
    mapOpacity,
    canvasOpacity: 1 - mapOpacity,
  };
}

// Web Mercator at zoom zero, matching the existing Leaflet / OSM map.
export function projectCoordinates(lat, lng) {
  const limited = Math.max(-85.05112878, Math.min(85.05112878, lat));
  const sine = Math.sin(limited * Math.PI / 180);
  return { x: (lng + 180) / 360 * 256,
    y: (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * 256 };
}

export async function initializeMapJourney(doc, map, element) {
  const win = doc.defaultView;
  const main = doc.querySelector("#main-content");
  if (doc.body?.dataset.page !== "home" || !main || !win?.matchMedia) return;
  const motion = win.matchMedia("(prefers-reduced-motion: no-preference)");
  const canvas = doc.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return;
  canvas.className = "map-journey";
  canvas.setAttribute("aria-hidden", "true");
  const paths = [];
  let loaded = false;
  let loading = false;
  let frame = 0;
  let bypass = false;
  const hostCity = partnerCities.find((city) => city.relationship === "host");
  const host = projectCoordinates(hostCity.coordinates.lat, hostCity.coordinates.lng);
  const polandCenter = projectCoordinates(52, 19);
  const northwest = projectCoordinates(55, 14);
  const southeast = projectCoordinates(49, 24.2);
  const cityPoints = partnerCities.map((city) => ({ ...city,
    point: projectCoordinates(city.coordinates.lat, city.coordinates.lng) }));
  const properties = ["--fortress-x", "--fortress-y", "--fortress-scale", "--fortress-opacity"];

  const restore = () => {
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    canvas.remove();
    delete main.dataset.mapJourney;
    for (const property of properties) main.style.removeProperty(property);
    if (bypass) main.style.setProperty("--fortress-opacity", "0");
    element.style.removeProperty("opacity");
    element.style.removeProperty("pointer-events");
    win.removeEventListener("scroll", schedule);
    win.removeEventListener("resize", schedule);
  };

  const render = () => {
    frame = 0;
    const width = win.innerWidth;
    const height = win.innerHeight;
    const mobile = width < 900;
    const target = element.getBoundingClientRect();
    const end = Math.max(1, target.top + win.scrollY - (mobile ? 90 : 120));
    const p = clamp(Math.max(0, win.scrollY) / end);
    const state = getJourneyState(p);
    const dpr = Math.min(win.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    context.clearRect(0, 0, width, height);
    element.style.opacity = state.mapOpacity;
    element.style.pointerEvents = p < 1 ? "none" : "";
    main.style.setProperty("--fortress-opacity", state.fortressOpacity);
    main.style.setProperty("--fortress-scale", state.fortressScale);
    if (p >= 1) return;

    const wide = { left: width * (mobile ? 0.08 : 0.32), top: height * 0.12,
      width: width * (mobile ? 0.96 : 0.74), height: height * 0.78 };
    const viewport = Object.fromEntries(["left", "top", "width", "height"].map((key) =>
      [key, mix(wide[key], target[key], state.dock)]));
    const polandZoom = Math.log2(Math.min(wide.width * 0.8 / (southeast.x - northwest.x),
      wide.height * 0.8 / (southeast.y - northwest.y)));
    const countryStep = ease(p, 0, 0.4);
    const europeStep = ease(p, 0.42, 0.78);
    const targetCenter = map.getCenter();
    const finalCenter = projectCoordinates(targetCenter.lat, targetCenter.lng);
    const center = {
      x: mix(mix(host.x, polandCenter.x, countryStep), finalCenter.x, europeStep),
      y: mix(mix(host.y, polandCenter.y, countryStep), finalCenter.y, europeStep),
    };
    const zoom = mix(mix(polandZoom + 1.3, polandZoom, countryStep), map.getZoom(), europeStep);
    const scale = 2 ** zoom;
    const offsetX = viewport.left + viewport.width / 2 - center.x * scale;
    const offsetY = viewport.top + viewport.height / 2 - center.y * scale;
    const position = (point) => ({ x: point.x * scale + offsetX, y: point.y * scale + offsetY });
    const hostPosition = position(host);

    // The historic outline contracts into the same Zamosc point as the geography.
    const outlineWidth = width <= 680 ? width * 1.12 : Math.max(440, Math.min(880, width * 0.62));
    const outlineRight = width <= 680 ? width * -0.14 : Math.max(-96, Math.min(-32, width * -0.06));
    const outlineTop = width <= 680 ? height * 0.3 : Math.max(100, Math.min(180, height * 0.15));
    const original = { x: width - outlineRight - outlineWidth / 2,
      y: outlineTop + outlineWidth * 1075 / 1470 / 2 };
    const settle = ease(p, 0, 0.3);
    main.style.setProperty("--fortress-x", `${(hostPosition.x - original.x) * settle}px`);
    main.style.setProperty("--fortress-y", `${(hostPosition.y - original.y) * settle}px`);

    context.save();
    context.beginPath();
    context.rect(viewport.left, viewport.top, viewport.width, viewport.height);
    context.clip();
    context.translate(offsetX, offsetY);
    context.scale(scale, scale);
    for (const { path, poland } of paths) {
      context.globalAlpha = (poland ? state.polandOpacity : state.europeOpacity) * state.canvasOpacity;
      context.fillStyle = poland ? "rgba(215, 162, 58, 0.09)" : "rgba(155, 48, 45, 0.035)";
      context.strokeStyle = poland ? "rgba(116, 30, 44, 0.42)" : "rgba(116, 30, 44, 0.20)";
      context.lineWidth = (poland ? 2.8 : 1.4) / scale;
      context.fill(path, "evenodd");
      context.stroke(path);
    }
    context.restore();

    context.save();
    context.beginPath();
    context.rect(viewport.left, viewport.top, viewport.width, viewport.height);
    context.clip();
    context.font = `600 ${mobile ? 11 : 13}px Inter, sans-serif`;
    for (const city of cityPoints) {
      const point = position(city.point);
      const isHost = city.relationship === "host";
      const alpha = (isHost ? state.polandOpacity : state.citiesOpacity) * state.canvasOpacity;
      context.globalAlpha = alpha;
      if (!isHost) {
        context.beginPath();
        context.moveTo(hostPosition.x, hostPosition.y);
        context.lineTo(point.x, point.y);
        context.strokeStyle = "rgba(183, 129, 45, 0.28)";
        context.lineWidth = 1;
        context.setLineDash([3, 7]);
        context.stroke();
        context.setLineDash([]);
      }
      context.beginPath();
      context.arc(point.x, point.y, isHost ? 6 : 4, 0, Math.PI * 2);
      context.fillStyle = isHost ? "#b7812d" : "#741e2c";
      context.fill();
      const above = city.id === "loughborough" || city.id === "eeklo";
      const labelX = point.x + 10;
      const labelY = point.y + (above ? -12 : 19);
      context.lineWidth = 4;
      context.strokeStyle = "rgba(255, 250, 245, 0.9)";
      context.strokeText(city.name, labelX, labelY);
      context.fillStyle = "#741e2c";
      context.fillText(city.name, labelX, labelY);
    }
    context.restore();
  };

  function schedule() {
    if (!frame) frame = win.requestAnimationFrame(render);
  }

  const configure = async () => {
    restore();
    if (!motion.matches || bypass || loading) return;
    if (!loaded) {
      loading = true;
      try {
        const response = await win.fetch(new URL("./europe-boundaries.geojson", import.meta.url));
        if (!response.ok) return;
        const data = await response.json();
        for (const feature of data.features) {
          const path = new win.Path2D();
          const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
          for (const polygon of polygons) for (const ring of polygon) {
            ring.forEach(([lng, lat], index) => {
              const point = projectCoordinates(lat, lng);
              if (index === 0) path.moveTo(point.x, point.y);
              else path.lineTo(point.x, point.y);
            });
            path.closePath();
          }
          paths.push({ path, poland: feature.properties.code === "POL" });
        }
        loaded = paths.some(({ poland }) => poland);
      } catch {
        // Optional decoration must never prevent access to the real map.
        paths.length = 0;
      } finally {
        loading = false;
      }
    }
    if (!loaded || !motion.matches || bypass) return;
    main.prepend(canvas);
    main.dataset.mapJourney = "active";
    win.addEventListener("scroll", schedule, { passive: true });
    win.addEventListener("resize", schedule, { passive: true });
    schedule();
  };
  element.addEventListener("focusin", () => { bypass = true; restore(); });
  motion.addEventListener("change", configure);
  await configure();
}
