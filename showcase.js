const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");

function watchVisibility(element, callback, threshold = 0) {
  if (!("IntersectionObserver" in window)) {
    callback(true);
    return;
  }
  const observer = new IntersectionObserver(([entry]) => {
    callback(entry.isIntersecting && entry.intersectionRatio >= threshold);
  }, { threshold });
  observer.observe(element);
}

function setupSectionRail() {
  const rail = document.querySelector(".section-rail");
  const marker = document.querySelector(".rail-marker");
  const links = Array.from(rail.querySelectorAll(".rail-links a"));
  const sections = links.map((link) => document.getElementById(link.hash.slice(1)));
  let queued = false;
  function update() {
    queued = false;
    const stickyTop = parseFloat(getComputedStyle(rail).top) || 0;
    rail.classList.toggle("floating", marker.getBoundingClientRect().top < stickyTop);
    const threshold = rail.offsetHeight + stickyTop + 56;
    let active = 0;
    sections.forEach((section, index) => {
      if (section.getBoundingClientRect().top <= threshold) active = index;
    });
    links.forEach((link, index) => {
      if (index === active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    });
  }
  function queue() {
    if (!queued) { queued = true; requestAnimationFrame(update); }
  }
  window.addEventListener("scroll", queue, { passive: true });
  window.addEventListener("resize", queue);
  update();
}

function setupSolutions() {
  const section = document.getElementById("solutions");
  const tabs = Array.from(section.querySelectorAll('[role="tab"]'));
  const panels = tabs.map((tab) => document.getElementById(tab.getAttribute("aria-controls")));
  const frame = section.querySelector(".solution-frame");
  const photo = frame.querySelector(".solution-photo");
  let requestedSource = photo.firstElementChild.getAttribute("src");

  async function displayPhoto(detail) {
    if (!detail) return;
    const src = detail.dataset.photo;
    if (src === requestedSource) return;
    requestedSource = src;
    const incoming = new Image();
    incoming.alt = detail.dataset.alt;
    incoming.src = src;
    try { await incoming.decode(); }
    catch { if (src === requestedSource) requestedSource = ""; return; }
    if (src !== requestedSource) return;
    const old = photo.lastElementChild;
    photo.replaceChildren(old, incoming);
    if (!motionPreference.matches) {
      const fade = incoming.animate([{ opacity: 0, transform: "scale(1.025)" }, { opacity: 1, transform: "scale(1)" }], { duration: 380, easing: "ease-out" });
      await fade.finished.catch(() => {});
    }
    if (incoming === photo.lastElementChild) photo.replaceChildren(incoming);
  }

  function choose(index, focus = false) {
    tabs.forEach((tab, i) => {
      const selected = i === index;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      panels[i].hidden = !selected;
    });
    frame.dataset.family = tabs[index].id.replace("tab-", "");
    const panel = panels[index];
    const active = panel.querySelector("details[open]") || panel.querySelector("details");
    active.open = true;
    displayPhoto(active);
    if (focus) tabs[index].focus();
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener("click", () => choose(i));
    tab.addEventListener("keydown", (event) => {
      const index = { ArrowLeft: (i + tabs.length - 1) % tabs.length, ArrowRight: (i + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
      if (index === undefined) return;
      event.preventDefault();
      choose(index, true);
    });
  });
  panels.forEach((panel) => {
    panel.querySelectorAll("details").forEach((detail) => {
      detail.addEventListener("toggle", () => {
        if (detail.open && !panel.hidden) displayPhoto(detail);
      });
    });
  });
}

function setupStories() {
  const section = document.getElementById("projets");
  const track = section.querySelector(".story-track");
  const slides = Array.from(track.querySelectorAll("[data-story]"));
  const controls = section.querySelector(".story-controls");
  const previous = controls.querySelector("[data-story-prev]");
  const next = controls.querySelector("[data-story-next]");
  const play = controls.querySelector("[data-story-play]");
  const status = section.querySelector("[data-story-status]");
  let index = 0;
  let autoplay = !motionPreference.matches;
  let onScreen = false;
  let timer;
  let queued = false;

  function schedule() {
    clearTimeout(timer);
    if (autoplay && onScreen && !document.hidden) {
      timer = setTimeout(() => move((index + 1) % slides.length), 8000);
    }
    play.dataset.playing = String(autoplay);
    play.setAttribute("aria-label", autoplay ? "Mettre le défilement des études de cas en pause" : "Lancer le défilement des études de cas");
  }
  function setCurrent(i) {
    index = i;
    slides.forEach((slide, n) => {
      slide.classList.toggle("is-current", n === i);
      slide.querySelector("a").tabIndex = n === i ? 0 : -1;
    });
    previous.disabled = i === 0;
    next.disabled = i === slides.length - 1;
  }
  function move(i, manual = false) {
    if (i < 0 || i >= slides.length) return;
    if (manual) {
      autoplay = false;
      status.textContent = slides[i].querySelector("h3").textContent;
    }
    const rect = slides[i].getBoundingClientRect();
    const left = track.scrollLeft + rect.left - track.getBoundingClientRect().left - (track.clientWidth - rect.width) / 2;
    track.scrollTo({ left, behavior: motionPreference.matches ? "instant" : "smooth" });
    schedule();
  }
  function sync() {
    queued = false;
    const center = track.getBoundingClientRect().left + track.clientWidth / 2;
    const distance = (slide) => {
      const r = slide.getBoundingClientRect();
      return Math.abs(r.left + r.width / 2 - center);
    };
    const nearest = slides.reduce((best, slide, i) => distance(slide) < distance(slides[best]) ? i : best, 0);
    if (nearest !== index) setCurrent(nearest);
  }
  previous.addEventListener("click", () => move(index - 1, true));
  next.addEventListener("click", () => move(index + 1, true));
  play.addEventListener("click", () => { autoplay = !autoplay; schedule(); });
  track.addEventListener("scroll", () => {
    if (!queued) { queued = true; requestAnimationFrame(sync); }
  }, { passive: true });
  function stop() { autoplay = false; schedule(); }
  track.addEventListener("pointerdown", stop);
  track.addEventListener("focusin", stop);
  section.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      move(index + (event.key === "ArrowLeft" ? -1 : 1), true);
    }
  });
  watchVisibility(section, (visible) => {
    onScreen = visible;
    section.classList.toggle("in-view", visible);
    schedule();
  }, .25);
  document.addEventListener("visibilitychange", schedule);
  motionPreference.addEventListener("change", () => { if (motionPreference.matches) stop(); });
  controls.hidden = false;
  setCurrent(0);
  schedule();
}

setupSectionRail();
setupSolutions();
setupStories();
for (const tile of document.querySelectorAll(".reveal")) {
  watchVisibility(tile, (visible) => { if (visible) tile.classList.add("arrived"); });
}
