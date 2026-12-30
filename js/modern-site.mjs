import { initializeGalleries } from "./gallery-lightbox.mjs?v=20260911-youth-gallery";

const EUROPE_VARIANT = "d";
const EUROPE_THEME_COLOR = "#f8ecdf";

function initializeDepth(doc) {
  const win = doc.defaultView;
  const hero = doc.querySelector(".hero");
  if (!hero || !win?.matchMedia) return;

  const motion = win.matchMedia("(prefers-reduced-motion: no-preference)");
  const pointer = win.matchMedia("(min-width: 900px) and (hover: hover) and (pointer: fine)");
  let frame = 0;
  let pointerX = 0;
  let pointerY = 0;
  const properties = ["--depth-photo", "--depth-rx", "--depth-ry"];

  const render = () => {
    frame = 0;
    const rect = hero.getBoundingClientRect();
    if (!pointer.matches || rect.bottom <= 0 || rect.top >= win.innerHeight) return;
    const travel = Math.max(0, Math.min(1, -rect.top / rect.height));
    hero.style.setProperty("--depth-photo", `${travel * 32}px`);
    hero.style.setProperty("--depth-rx", `${3 - pointerY * 3}deg`);
    hero.style.setProperty("--depth-ry", `${-7 + pointerX * 4}deg`);
  };
  const schedule = () => {
    if (!frame) frame = win.requestAnimationFrame(render);
  };
  const move = (event) => {
    const rect = hero.getBoundingClientRect();
    pointerX = Math.max(-1, Math.min(1, (event.clientX - rect.left) / rect.width * 2 - 1));
    pointerY = Math.max(-1, Math.min(1, (event.clientY - rect.top) / rect.height * 2 - 1));
    schedule();
  };
  const resetPointer = () => {
    pointerX = 0;
    pointerY = 0;
    schedule();
  };
  const stop = () => {
    win.removeEventListener("scroll", schedule);
    win.removeEventListener("resize", schedule);
    hero.removeEventListener("pointermove", move);
    hero.removeEventListener("pointerleave", resetPointer);
    if (frame) win.cancelAnimationFrame(frame);
    frame = 0;
    pointerX = 0;
    pointerY = 0;
    for (const property of properties) hero.style.removeProperty(property);
  };
  const configure = () => {
    stop();
    if (!motion.matches || !pointer.matches) return;
    win.addEventListener("scroll", schedule, { passive: true });
    win.addEventListener("resize", schedule, { passive: true });
    if (pointer.matches) {
      hero.addEventListener("pointermove", move, { passive: true });
      hero.addEventListener("pointerleave", resetPointer);
    }
    schedule();
  };
  motion.addEventListener("change", configure);
  pointer.addEventListener("change", configure);
  configure();
}

export function initializeSite(doc) {
  const root = doc.documentElement;
  const theme = doc.querySelector('meta[name="theme-color"]');
  const header = doc.getElementById("site-header");
  const navToggle = doc.getElementById("nav-toggle");
  const navigation = doc.getElementById("primary-navigation");

  root.classList.add("js");
  root.dataset.variant = EUROPE_VARIANT;
  theme?.setAttribute("content", EUROPE_THEME_COLOR);
  initializeGalleries(doc);
  initializeDepth(doc);

  const closeMenu = () => {
    if (header) header.dataset.navOpen = "false";
    navToggle?.setAttribute("aria-expanded", "false");
  };

  closeMenu();

  navToggle?.addEventListener("click", () => {
    const isOpen = header?.dataset.navOpen === "true";
    if (header) header.dataset.navOpen = String(!isOpen);
    navToggle.setAttribute("aria-expanded", String(!isOpen));
  });

  for (const link of navigation?.querySelectorAll('a[href^="#"]') ?? []) {
    link.addEventListener("click", closeMenu);
  }

  doc.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenu();
  });
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
  initializeSite(document);
}
