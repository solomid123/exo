"use strict";

const catalog = document.querySelector("[data-service-catalog]");
if (catalog) {
  const filters = catalog.querySelector(".catalog-filters");
  const buttons = [...filters.querySelectorAll("button")];
  const cards = [...catalog.querySelectorAll("[data-service-group]")];
  const spotlight = catalog.querySelector(".catalog-spotlight");
  const layout = catalog.querySelector(".catalog-layout");
  const status = catalog.querySelector("[data-catalog-status]");

  function applyFilter(filter) {
    let count = 0;
    for (const card of cards) {
      const match = filter === "all" || card.dataset.serviceGroup.split(" ").includes(filter);
      card.hidden = !match;
      if (match) count++;
    }
    for (const button of buttons) {
      button.setAttribute("aria-pressed", String(button.dataset.filter === filter));
    }
    spotlight.hidden = filter === "maintenance";
    layout.classList.toggle("without-spotlight", spotlight.hidden);
    status.textContent = count + (count === 1 ? " service affiché" : " services affichés");
  }

  for (const button of buttons) {
    button.addEventListener("click", () => applyFilter(button.dataset.filter));
  }
  filters.hidden = false;
}

const explorer = document.querySelector("[data-cad-explorer]");
if (explorer) {
  const visual = explorer.querySelector("[data-cad-example]");
  const image = visual.querySelector("img");
  const items = [...explorer.querySelectorAll("details")];
  const sources = new Map();
  function preload(item) {
    const path = item.dataset.cadSrc;
    if (!sources.has(path)) {
      const photo = new Image();
      photo.src = path;
      sources.set(path, photo);
    }
    return sources.get(path);
  }

  let request = 0;
  async function showExample(item) {
    const sequence = ++request;
    const photo = preload(item);
    try {
      await photo.decode();
    } catch {
      return;
    }
    if (sequence !== request || !item.open) return;
    image.src = item.dataset.cadSrc;
    image.alt = item.dataset.alt;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      visual.getAnimations().forEach(animation => animation.cancel());
      visual.animate([{ opacity: .7, transform: "translateY(3px)" }, { opacity: 1, transform: "none" }],
        { duration: 220, easing: "ease-out" });
    }
  }

  for (const item of items) {
    const summary = item.querySelector("summary");
    summary.addEventListener("focus", () => preload(item), { once: true });
    summary.addEventListener("pointerenter", () => preload(item), { once: true });
    item.addEventListener("toggle", () => {
      if (!item.open) return;
      for (const other of items) if (other !== item && other.open) other.open = false;
      showExample(item);
    });
  }
}
