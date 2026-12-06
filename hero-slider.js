/* The decorative intro film is independent of the carousel below. */
(() => {
  const intro = document.querySelector(".hs-intro");
  if (!intro) return;
  const video = intro.querySelector(".hs-intro-video");
  const button = intro.querySelector(".motion-toggle");
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let manuallyPaused = false;

  function updateButton() {
    const playing = !video.paused;
    const label = playing ? "Mettre la vidéo d’arrière-plan en pause" : "Lire la vidéo d’arrière-plan";
    button.dataset.playing = String(playing);
    button.setAttribute("aria-label", label);
    button.title = label;
  }

  function setPlayback(play) {
    if (video.error) return;
    video.autoplay = play;
    if (play) {
      // Without JS or with reduced motion, the poster needs no MP4 download.
      if (!video.hasAttribute("src")) video.src = video.dataset.src;
      video.play().catch(() => {
        if (video.paused) {
          video.autoplay = false;
          intro.classList.remove("has-video-frame");
        }
        updateButton();
      });
    } else {
      video.pause();
    }
  }

  button.addEventListener("click", () => {
    manuallyPaused = !video.paused;
    setPlayback(!manuallyPaused);
  });
  video.addEventListener("playing", () => intro.classList.add("has-video-frame"));
  video.addEventListener("play", updateButton);
  video.addEventListener("pause", updateButton);
  video.addEventListener("error", () => {
    intro.classList.remove("has-video-frame");
    button.hidden = true;
  });
  const followPreference = () => {
    if (motion.matches) intro.classList.remove("has-video-frame");
    setPlayback(!motion.matches && !manuallyPaused);
  };
  motion.addEventListener("change", followPreference);
  button.hidden = false;
  updateButton();
  followPreference();
})();

/* Homepage hero slider: peeking neighbours, floating card, progress bars, looping promo video.
   The promo video loops continuously; the carousel stays on it until the visitor moves on,
   while the other slides advance on a timer and come back to the video. */
(() => {
  const root = document.querySelector("[data-hero-slider]");
  if (!root) return;

  const stage = root.querySelector(".hs-stage");
  const controls = root.querySelector(".hs-controls");
  const slides = [...root.querySelectorAll(".hs-slide")];
  const bars = [...root.querySelectorAll(".hs-bar")];
  const pauseBtn = root.querySelector("[data-hs-pause]");
  const soundBtn = root.querySelector("[data-hs-sound]");
  const status = root.querySelector("[data-hs-status]");
  const promo = root.querySelector("[data-hs-video]");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const n = slides.length;
  const DEFAULT_MS = 9000;

  let index = 0;
  let elapsed = 0;
  let last = 0;
  let userPaused = reduce.matches;
  let hovering = false;
  let inView = true;
  let videoUsable = Boolean(promo);

  const isVideoSlide = i => videoUsable && promo && slides[i].contains(promo);
  const durationOf = i => Number(slides[i].dataset.duration) || DEFAULT_MS;
  const running = () => !userPaused && inView && !document.hidden;

  function focusables(slide) {
    return slide.querySelectorAll("a[href], button, input, select, textarea, [tabindex]");
  }

  function setFill(progress) {
    bars.forEach((bar, i) => {
      const value = i === index ? Math.max(0, Math.min(1, progress)) : 0;
      bar.querySelector("i").style.transform = `translateY(-50%) scaleX(${value})`;
    });
  }

  function render() {
    slides.forEach((slide, i) => {
      const rel = (i - index + n) % n;
      const active = rel === 0;
      slide.hidden = false;
      slide.classList.toggle("is-active", active);
      slide.classList.toggle("is-next", n > 2 && rel === 1);
      slide.classList.toggle("is-prev", n > 2 && rel === n - 1);
      slide.setAttribute("aria-hidden", String(!active));
      focusables(slide).forEach(el => {
        if (active) el.removeAttribute("tabindex");
        else el.setAttribute("tabindex", "-1");
      });
    });
    bars.forEach((bar, i) => {
      bar.classList.toggle("is-active", i === index);
      if (i === index) bar.setAttribute("aria-current", "true");
      else bar.removeAttribute("aria-current");
    });
  }

  function setSound(muted) {
    if (!promo) return;
    promo.muted = muted;
    if (!soundBtn) return;
    soundBtn.setAttribute("aria-pressed", String(!muted));
    soundBtn.dataset.muted = String(muted);
    soundBtn.querySelector("span").textContent = muted ? "Activer le son" : "Couper le son";
  }

  function syncVideo() {
    if (!promo) return;
    // Keep the loop running whenever the slider is on screen, even while the video slide peeks at the side.
    if (videoUsable && running()) {
      const attempt = promo.play();
      if (attempt && attempt.catch) {
        attempt.catch(error => {
          // Autoplay refused: fall back to a timed slide so the carousel keeps moving.
          if (error.name === "NotAllowedError") { videoUsable = false; elapsed = 0; }
        });
      }
    } else {
      promo.pause();
    }
  }

  function go(target, announce = true) {
    const leavingVideo = isVideoSlide(index);
    index = (target + n) % n;
    elapsed = 0;
    render();
    if (announce && status) status.textContent = `Diapositive ${index + 1} sur ${n}`;
    // No sound from a slide that is no longer in front.
    if (leavingVideo && promo && !promo.muted) setSound(true);
    syncVideo();
  }

  function setPaused(paused) {
    userPaused = paused;
    if (pauseBtn) {
      pauseBtn.dataset.paused = String(paused);
      const label = paused ? "Reprendre le diaporama" : "Mettre le diaporama en pause";
      pauseBtn.setAttribute("aria-label", label);
      pauseBtn.title = label;
    }
    syncVideo();
  }

  function tick(time) {
    requestAnimationFrame(tick);
    const dt = last ? Math.min(time - last, 100) : 0;
    last = time;
    if (isVideoSlide(index)) {
      // The video loops: its bar follows playback and the carousel waits for the visitor.
      const d = promo.duration;
      setFill(d && isFinite(d) ? promo.currentTime / d : 0);
      return;
    }
    if (running() && !hovering) elapsed += dt;
    const progress = elapsed / durationOf(index);
    setFill(progress);
    if (progress >= 1) go(index + 1, false);
  }

  // Controls
  root.querySelector("[data-hs-prev]")?.addEventListener("click", () => go(index - 1));
  root.querySelector("[data-hs-next]")?.addEventListener("click", () => go(index + 1));
  bars.forEach((bar, i) => bar.addEventListener("click", () => go(i)));
  pauseBtn?.addEventListener("click", () => setPaused(!userPaused));

  // Clicking a peeking neighbour brings it forward instead of following its links.
  stage.addEventListener("click", event => {
    const slide = event.target.closest(".hs-slide");
    if (!slide || slide.classList.contains("is-active")) return;
    event.preventDefault();
    event.stopPropagation();
    go(slides.indexOf(slide));
  }, true);

  // Keyboard and swipe
  root.addEventListener("keydown", event => {
    if (event.target.closest("input, textarea, select")) return;
    if (event.key === "ArrowLeft") { event.preventDefault(); go(index - 1); }
    if (event.key === "ArrowRight") { event.preventDefault(); go(index + 1); }
  });
  let startX = null;
  stage.addEventListener("pointerdown", event => {
    if (event.pointerType !== "mouse") startX = event.clientX;
  });
  stage.addEventListener("pointerup", event => {
    if (startX === null) return;
    const dx = event.clientX - startX;
    startX = null;
    if (Math.abs(dx) > 50) go(index + (dx < 0 ? 1 : -1));
  });

  // Pause the timer while the pointer rests on the slide or focus is inside it
  stage.addEventListener("mouseenter", () => { hovering = true; });
  stage.addEventListener("mouseleave", () => { hovering = false; });
  stage.addEventListener("focusin", () => { hovering = true; });
  stage.addEventListener("focusout", () => { hovering = false; });

  // Promo video
  if (promo) {
    promo.loop = true;
    // The video lists two copies (<source>): a fast CDN copy, then the file in the repo.
    // The browser plays the first one it can load; only if both fail does the slide fall back to a timer.
    const sources = promo.querySelectorAll("source");
    const lastSource = sources[sources.length - 1];
    function giveUp() {
      videoUsable = false;
      elapsed = 0;
      if (soundBtn) soundBtn.hidden = true;
    }
    if (lastSource) lastSource.addEventListener("error", giveUp);
    else promo.addEventListener("error", () => { if (promo.error) giveUp(); });
    promo.addEventListener("loadeddata", syncVideo);
    // If the browser refused muted autoplay (battery saver), start on the visitor's first interaction.
    const wake = () => {
      if (videoUsable || !promo || promo.error) return;
      videoUsable = true;
      syncVideo();
    };
    ["pointerdown", "keydown", "touchstart"].forEach(type => window.addEventListener(type, wake, { passive: true }));
    soundBtn?.addEventListener("click", () => {
      setSound(!promo.muted);
      if (!promo.muted) { videoUsable = true; setPaused(false); }
    });
  }

  document.addEventListener("visibilitychange", syncVideo);
  reduce.addEventListener?.("change", () => setPaused(reduce.matches));
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      syncVideo();
    }, { threshold: 0.25 }).observe(root);
  }

  render();
  if (controls) controls.hidden = false;
  setPaused(userPaused);
  requestAnimationFrame(tick);
})();
