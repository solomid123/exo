function wireHeader() {
  const header = document.querySelector("[data-site-header] .masthead");
  if (!header) return;
  const hamburger = header.querySelector(".mobile-menu");
  const groups = Array.from(header.querySelectorAll(".mast-group"));
  const compact = window.matchMedia("(max-width: 1000px)");
  let closeTimer;
  let pinnedGroup = null;
  function setGroup(openGroup, pin = false) {
    clearTimeout(closeTimer);
    pinnedGroup = pin ? openGroup : null;
    for (const group of groups) {
      const open = group === openGroup;
      group.querySelector("[data-menu-trigger]").setAttribute("aria-expanded", String(open));
      group.querySelector(".mast-submenu").hidden = !open;
    }
  }
  function setMobile(open) {
    header.classList.toggle("menu-open", open);
    hamburger.setAttribute("aria-expanded", String(open));
    hamburger.setAttribute("aria-label", open ? "Fermer le menu" : "Ouvrir le menu");
    setGroup(null);
  }
  hamburger.addEventListener("click", () => setMobile(!header.classList.contains("menu-open")));
  for (const group of groups) {
    const trigger = group.querySelector("[data-menu-trigger]");
    trigger.addEventListener("click", () => setGroup(pinnedGroup === group ? null : group, true));
    group.addEventListener("pointerenter", (event) => {
      if (!compact.matches && event.pointerType === "mouse" && pinnedGroup !== group) setGroup(group);
    });
    group.addEventListener("pointerleave", (event) => {
      if (!compact.matches && event.pointerType === "mouse" && pinnedGroup !== group && !group.contains(document.activeElement)) {
        closeTimer = setTimeout(() => setGroup(null), 160);
      }
    });
    group.addEventListener("focusout", (event) => {
      if (!group.contains(event.relatedTarget)) setGroup(null);
    });
  }
  document.addEventListener("pointerdown", (event) => {
    if (!header.contains(event.target)) setMobile(false);
  });
  header.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    const openTrigger = header.querySelector('[data-menu-trigger][aria-expanded="true"]');
    if (openTrigger) {
      setGroup(null);
      openTrigger.focus();
    } else if (header.classList.contains("menu-open")) {
      setMobile(false);
      hamburger.focus();
    }
  });
  compact.addEventListener("change", () => setMobile(false));
  setGroup(null);
  header.classList.add("nav-ready");
}

function mailtoUrl(subject, body, to) {
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

function contactOutcome(res, result) {
  if (!result || typeof result !== "object" || Array.isArray(result)) return "unknown";
  // FormSubmit answers {"success": "true"|"false"}: read those strings as booleans.
  const flag = v => (v === "true" ? true : v === "false" ? false : v);
  const ok = flag(result.ok), success = flag(result.success), { error } = result;
  if ([ok, success].some(flag => flag !== undefined && typeof flag !== "boolean")) return "unknown";
  const positive = ok === true || success === true;
  const negative = ok === false || success === false || Boolean(error);
  if (positive) return res.ok && !negative ? "accepted" : "unknown";
  // A timeout, conflict or server-side failure can occur after the request was processed.
  if (res.status === 408 || res.status === 409 || res.status >= 500) return "unknown";
  return negative ? "rejected" : "unknown";
}

function wireContactForm() {
  const form = document.querySelector("[data-mail-form]");
  if (!form || typeof fetch !== "function" || typeof AbortController !== "function") return;
  const submitBtn = form.querySelector('button[type="submit"]');
  const status = form.querySelector("[data-form-status]");
  const copyBtn = document.querySelector("[data-copy-message]");
  const copyStatus = document.querySelector("[data-copy-status]");
  if (!submitBtn || !status) return;
  const submitLabel = submitBtn.textContent;
  const labels = {
    name: "Nom complet", email: "E-mail", company: "Entreprise", phone: "Téléphone",
    industry: "Secteur", project: "Type de projet", message: "Description du besoin"
  };
  const fields = Object.keys(labels);
  function readFields(data) {
    return Object.fromEntries(fields.map(key => [key, (data.get(key) || "").trim()]));
  }
  let inFlight = false;
  let needsRetryConsent = false;

  // Delivered by FormSubmit to the ExoMaintenance inbox (the previous Supabase function no longer exists).
  const EDGE_URL = "https://formsubmit.co/ajax/contact@exomaintenance.fr";

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (inFlight || !form.reportValidity()) return;
    const data = new FormData(form);
    const values = readFields(data);
    const missing = ["name", "email", "message"].find(key => !values[key]);
    if (missing) {
      status.textContent = `Renseignez le champ « ${labels[missing]} » avant l’envoi.`;
      form.elements.namedItem(missing).focus();
      return;
    }
    if (needsRetryConsent && !window.confirm("La demande précédente a peut-être déjà été reçue. Voulez-vous l’envoyer de nouveau malgré le risque de doublon ?")) return;

    inFlight = true;
    submitBtn.disabled = true;
    submitBtn.textContent = "Envoi en cours…";
    status.textContent = "Envoi en cours. Attendez la réponse avant d’utiliser votre messagerie.";
    if (copyStatus) copyStatus.textContent = "";
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let outcome = "unknown";
    try {
      const res = await fetch(EDGE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          "Nom": values.name, email: values.email, "Entreprise": values.company, "Téléphone": values.phone,
          "Secteur": values.industry, "Type de projet": values.project, "Message": values.message,
          _subject: `Site web – ${values.project || "Demande de devis"} – ${values.name}`,
          _template: "table", _captcha: "false", _honey: data.get("website") || ""
        }),
        signal: controller.signal,
        redirect: "error"
      });
      outcome = contactOutcome(res, await res.json());
    } catch {
      // A lost response (including a timeout) does not mean the service did not receive the request.
    } finally {
      clearTimeout(timeout);
      inFlight = false;
      submitBtn.disabled = false;
      submitBtn.textContent = submitLabel;
    }

    if (outcome === "accepted") {
      needsRetryConsent = false;
      status.textContent = "Votre demande a été acceptée par le service de contact.";
      const current = new FormData(form);
      if (fields.every(key => current.get(key) === data.get(key))) form.reset();
      else status.textContent += " Vos modifications depuis l’envoi n’ont pas été transmises.";
    } else if (outcome === "rejected") {
      status.textContent = "Le service a signalé un échec. Votre saisie est conservée. Vous pouvez nous écrire par e-mail ci-dessous.";
    } else {
      needsRetryConsent = true;
      status.textContent = "Envoi non confirmé : votre demande a peut-être déjà été reçue. Vérifiez avant de la renvoyer pour éviter un doublon. Votre saisie est conservée.";
    }
  });
  form.hidden = false;

  if (copyBtn && copyStatus && typeof navigator.clipboard?.writeText === "function") {
    copyBtn.addEventListener("click", async () => {
      const values = readFields(new FormData(form));
      const text = fields.filter(key => values[key]).map(key => `${labels[key]} : ${values[key]}`).join("\n");
      if (!text) {
        copyStatus.textContent = "Aucun champ à copier. Vous pouvez rédiger votre demande dans votre messagerie.";
        return;
      }
      try {
        await navigator.clipboard.writeText(text);
        copyStatus.textContent = "Message copié. Collez-le dans votre messagerie.";
      } catch {
        copyStatus.textContent = "Copie indisponible. Sélectionnez et copiez le texte du formulaire manuellement.";
      }
    });
    copyBtn.hidden = false;
  }
}

function wireNewsletterForm() {
  const form = document.querySelector("[data-newsletter-form]");
  const status = document.querySelector("[data-newsletter-status]");

  if (!form) {
    return;
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();

    const data = new FormData(form);
    const email = (data.get("email") || "").toString().trim();

    if (status) {
      status.textContent = "Votre client mail s'ouvre pour confirmer l'inscription.";
    }

    window.location.href = mailtoUrl(
      "Inscription newsletter ExoMaintenance",
      `Bonjour,\n\nMerci d'ajouter cet email a la newsletter ExoMaintenance : ${email}`,
      "contact@exomaintenance.fr"
    );
  });
  form.hidden = false;
}

function revealOnScroll() {
  const items = document.querySelectorAll("[data-reveal]");

  if (!("IntersectionObserver" in window)) {
    items.forEach((item) => item.classList.add("is-visible"));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.01, rootMargin: "0px 0px 60px 0px" }
  );

  items.forEach((item) => observer.observe(item));
}

function initParticleBackground() {
  if (document.querySelector(".particle-background")) {
    return;
  }

  const canvas = document.createElement("canvas");
  canvas.className = "particle-background";
  canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);

  const ctx = canvas.getContext("2d", { alpha: true, desynchronized: true });
  if (!ctx) {
    canvas.remove();
    return;
  }

  const reduceMotionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const coarsePointerQuery = window.matchMedia ? window.matchMedia("(pointer: coarse)") : null;
  const colors = {
    palette: [
      [66, 103, 244],
      [52, 168, 83],
      [214, 57, 73],
      [241, 148, 24],
      [80, 160, 235],
      [150, 70, 220]
    ],
    cycle: [
      [60, 100, 244],
      [100, 80, 230],
      [160, 50, 210],
      [210, 50, 140],
      [230, 60, 80],
      [210, 50, 140],
      [160, 50, 210],
      [100, 80, 230]
    ],
    cycleSpeed: 0.06
  };

  function getCycleColor(timeSeconds, phase) {
    const t = ((timeSeconds * colors.cycleSpeed + phase) % 1 + 1) % 1;
    const len = colors.cycle.length;
    const idx = t * len;
    const i = Math.floor(idx);
    const frac = idx - i;
    const a = colors.cycle[i % len];
    const b = colors.cycle[(i + 1) % len];
    return [
      Math.round(a[0] + (b[0] - a[0]) * frac),
      Math.round(a[1] + (b[1] - a[1]) * frac),
      Math.round(a[2] + (b[2] - a[2]) * frac)
    ];
  }

  const state = {
    canvas,
    ctx,
    width: 0,
    height: 0,
    dpr: 1,
    particles: [],
    lastTime: 0,
    rafId: 0,
    mouse: {
      x: 0,
      y: 0,
      focusX: 0,
      focusY: 0,
      focusVX: 0,
      focusVY: 0,
      vx: 0,
      vy: 0,
      speed: 0,
      initialized: false,
      inside: false,
      activity: 0,
      lastMoved: 0
    }
  };

  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
  const lerp = (start, end, amount) => start + (end - start) * amount;
  const random = (min, max) => min + Math.random() * (max - min);

  function rgba(rgb, alpha) {
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha.toFixed(3)})`;
  }

  function mixRgb(from, to, amount) {
    return [
      Math.round(lerp(from[0], to[0], amount)),
      Math.round(lerp(from[1], to[1], amount)),
      Math.round(lerp(from[2], to[2], amount))
    ];
  }

  function desiredParticleCount() {
    const isCoarse = coarsePointerQuery?.matches;
    const motionScale = reduceMotionQuery?.matches ? 0.6 : 1;

    return {
      field: Math.round((isCoarse ? 60 : 120) * motionScale),
      ambient: Math.round((isCoarse ? 80 : 180) * motionScale)
    };
  }

  function createFieldParticle() {
    const ci = Math.floor(Math.random() * colors.palette.length);
    const scatter = Math.pow(Math.random(), 0.45) * 380 + 30;
    const dir = random(0, Math.PI * 2);
    return {
      type: "field",
      baseOffsetX: Math.cos(dir) * scatter,
      baseOffsetY: Math.sin(dir) * scatter,
      windPhaseX: random(0, Math.PI * 2),
      windPhaseY: random(0, Math.PI * 2),
      windFreqX: random(0.3, 0.9),
      windFreqY: random(0.25, 0.75),
      windAmp: random(35, 90),
      swayPhase: random(0, Math.PI * 2),
      swaySpeed: random(0.3, 0.7),
      wakeSensitivity: random(0.8, 1.3),
      mass: random(0.8, 1.5),
      sprinkleLength: random(5, 12),
      sprinkleThickness: random(1.5, 3),
      sprinkleAngle: random(0, Math.PI),
      spinSpeed: random(0.3, 1.2) * (Math.random() > 0.5 ? 1 : -1),
      depth: random(0, 1),
      depthSpeed: random(0.2, 0.6),
      depthPhase: random(0, Math.PI * 2),
      alpha: random(0.35, 0.7),
      colorPhase: random(0, 1),
      colorRgb: colors.palette[ci],
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      homeX: 0,
      homeY: 0
    };
  }

  function createAmbientParticle() {
    const ci = Math.floor(Math.random() * colors.palette.length);
    return {
      type: "ambient",
      nx: Math.random(),
      ny: Math.random(),
      driftOffset: Math.random(),
      driftSpeed: random(6, 14),
      swayPhase: random(0, Math.PI * 2),
      swaySpeed: random(0.2, 0.5),
      wakeSensitivity: random(0.5, 1),
      mass: random(1, 1.5),
      sprinkleLength: random(4, 10),
      sprinkleThickness: random(1.2, 2.5),
      sprinkleAngle: random(0, Math.PI),
      spinSpeed: random(0.15, 0.5) * (Math.random() > 0.5 ? 1 : -1),
      depth: random(0, 1),
      depthSpeed: random(0.15, 0.4),
      depthPhase: random(0, Math.PI * 2),
      alpha: random(0.25, 0.55),
      colorPhase: random(0, 1),
      colorRgb: colors.palette[ci],
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      homeX: 0,
      homeY: 0
    };
  }

  function syncParticleHome(particle, timeSeconds) {
    const sway = Math.sin(timeSeconds * particle.swaySpeed + particle.swayPhase);

    if (particle.type === "field") {
      const mouse = state.mouse;
      const centerX = mouse.initialized ? mouse.focusX : state.width * 0.5;
      const centerY = mouse.initialized ? mouse.focusY : state.height * 0.5;

      const windX = Math.sin(timeSeconds * particle.windFreqX + particle.windPhaseX) * particle.windAmp
                  + Math.sin(timeSeconds * particle.windFreqX * 2.3 + particle.windPhaseY) * particle.windAmp * 0.4;
      const windY = Math.sin(timeSeconds * particle.windFreqY + particle.windPhaseY) * particle.windAmp * 0.65
                  + Math.cos(timeSeconds * particle.windFreqY * 1.7 + particle.windPhaseX) * particle.windAmp * 0.3;

      const heartbeat = 1 + 0.10 * Math.pow(Math.sin(timeSeconds * 3.6), 2)
                          + 0.05 * Math.pow(Math.sin(timeSeconds * 7.2 + 0.4), 2);

      particle.homeX = centerX + particle.baseOffsetX * heartbeat + windX;
      particle.homeY = centerY + particle.baseOffsetY * heartbeat + windY;
      return;
    }

    const baseX = lerp(state.width * 0.05, state.width * 0.95, particle.nx);
    const baseY = particle.ny * state.height;
    const travel = state.height + 180;
    particle.homeX = baseX + sway * 8;
    particle.homeY = ((baseY + particle.driftOffset * travel + timeSeconds * particle.driftSpeed) % travel) - 90;
  }

  function rebuildParticles() {
    const counts = desiredParticleCount();
    state.particles = [];

    for (let index = 0; index < counts.field; index += 1) {
      state.particles.push(createFieldParticle());
    }

    for (let index = 0; index < counts.ambient; index += 1) {
      state.particles.push(createAmbientParticle());
    }
  }

  function snapParticlesToHomes(timeSeconds) {
    state.particles.forEach((particle) => {
      syncParticleHome(particle, timeSeconds);
      particle.x = particle.homeX;
      particle.y = particle.homeY;
      particle.vx = 0;
      particle.vy = 0;
    });
  }

  function resizeCanvas() {
    state.width = window.innerWidth;
    state.height = window.innerHeight;
    state.dpr = Math.min(window.devicePixelRatio || 1, coarsePointerQuery?.matches ? 1.25 : 1.75);

    canvas.width = Math.round(state.width * state.dpr);
    canvas.height = Math.round(state.height * state.dpr);
    canvas.style.width = `${state.width}px`;
    canvas.style.height = `${state.height}px`;
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);

    rebuildParticles();
    snapParticlesToHomes(performance.now() * 0.001);
  }

  function refreshMouse(event) {
    const now = performance.now();
    const mouse = state.mouse;

    if (!mouse.initialized) {
      mouse.x = event.clientX;
      mouse.y = event.clientY;
      mouse.focusX = event.clientX;
      mouse.focusY = event.clientY;
      mouse.initialized = true;
    }

    const elapsed = Math.max((now - mouse.lastMoved) / 1000, 1 / 120);
    mouse.vx = (event.clientX - mouse.x) / elapsed;
    mouse.vy = (event.clientY - mouse.y) / elapsed;
    mouse.speed = Math.hypot(mouse.vx, mouse.vy);
    mouse.x = event.clientX;
    mouse.y = event.clientY;
    mouse.inside = true;
    mouse.activity = 1;
    mouse.lastMoved = now;
  }

  function releaseMouse() {
    state.mouse.inside = false;
    state.mouse.speed = 0;
  }

  function updateMouse(dt, now) {
    const mouse = state.mouse;
    const idleTime = now - mouse.lastMoved;

    if (mouse.inside && idleTime < 110) {
      mouse.activity = Math.min(1, mouse.activity + dt * 3.2);
    } else if (mouse.inside && idleTime < 820) {
      mouse.activity *= Math.exp(-2.2 * dt);
    } else {
      mouse.activity *= Math.exp(-4.6 * dt);
    }

    mouse.speed *= Math.exp(-4.8 * dt);
    mouse.vx *= Math.exp(-4.3 * dt);
    mouse.vy *= Math.exp(-4.3 * dt);

    if (mouse.activity < 0.0001) {
      mouse.activity = 0;
    }

    if (!mouse.initialized || (!mouse.inside && mouse.activity === 0)) {
      return;
    }

    const spring = mouse.activity > 0.34 ? 4.6 : 3.2;
    mouse.focusVX += (mouse.x - mouse.focusX) * spring * dt * 60;
    mouse.focusVY += (mouse.y - mouse.focusY) * spring * dt * 60;

    const focusDrag = Math.exp(-1.95 * dt);
    mouse.focusVX *= focusDrag;
    mouse.focusVY *= focusDrag;
    mouse.focusX += mouse.focusVX * dt;
    mouse.focusY += mouse.focusVY * dt;
  }

  function updateParticles(dt, now) {
    const nowSeconds = now * 0.001;
    const mouse = state.mouse;
    const wakeRadius = 160;

    state.particles.forEach((particle) => {
      syncParticleHome(particle, nowSeconds);

      let ax = (particle.homeX - particle.x) * (particle.type === "field" ? 2.2 : 2.8);
      let ay = (particle.homeY - particle.y) * (particle.type === "field" ? 2.2 : 2.8);

      if (mouse.speed > 30) {
        const dx = particle.x - mouse.x;
        const dy = particle.y - mouse.y;
        const dist = Math.hypot(dx, dy);

        if (dist > 0.001 && dist < wakeRadius) {
          const proximity = 1 - dist / wakeRadius;
          const force = 180 * proximity * proximity * particle.wakeSensitivity / particle.mass;
          ax += (dx / dist) * force;
          ay += (dy / dist) * force;
        }
      }

      particle.vx += ax * dt;
      particle.vy += ay * dt;

      const drag = Math.exp(-(particle.type === "field" ? 2.4 : 3.8) * dt);
      particle.vx *= drag;
      particle.vy *= drag;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
    });
  }

  function drawParticles() {
    ctx.clearRect(0, 0, state.width, state.height);
    const nowSeconds = performance.now() * 0.001;

    const sorted = state.particles.slice().sort((a, b) => {
      const za = (Math.sin(nowSeconds * a.depthSpeed + a.depthPhase) + 1) * 0.5;
      const zb = (Math.sin(nowSeconds * b.depthSpeed + b.depthPhase) + 1) * 0.5;
      return za - zb;
    });

    sorted.forEach((particle) => {
      const z = (Math.sin(nowSeconds * particle.depthSpeed + particle.depthPhase) + 1) * 0.5;
      const scale = 0.5 + z * 0.7;
      const angle = particle.sprinkleAngle + nowSeconds * particle.spinSpeed;

      const len = particle.sprinkleLength * scale;
      const thick = particle.sprinkleThickness * scale * 1.4;
      const half = len * 0.5;
      const radius = thick * 0.5;

      ctx.save();
      ctx.translate(particle.x, particle.y);
      ctx.rotate(angle);

      const cc = getCycleColor(nowSeconds, particle.colorPhase);
      const r = cc[0];
      const g = cc[1];
      const b = cc[2];
      const alphaZ = particle.alpha * (0.5 + z * 0.5);

      ctx.shadowColor = `rgba(${Math.max(0, r - 60)},${Math.max(0, g - 60)},${Math.max(0, b - 60)},${(alphaZ * 0.45).toFixed(3)})`;
      ctx.shadowBlur = 4 + z * 4;
      ctx.shadowOffsetX = 1;
      ctx.shadowOffsetY = 2 + z * 2;

      const pillPath = new Path2D();
      pillPath.moveTo(-half + radius, -radius);
      pillPath.lineTo(half - radius, -radius);
      pillPath.arcTo(half, -radius, half, 0, radius);
      pillPath.arcTo(half, radius, half - radius, radius, radius);
      pillPath.lineTo(-half + radius, radius);
      pillPath.arcTo(-half, radius, -half, 0, radius);
      pillPath.arcTo(-half, -radius, -half + radius, -radius, radius);
      pillPath.closePath();

      const bodyGrad = ctx.createLinearGradient(0, -radius, 0, radius);
      bodyGrad.addColorStop(0, `rgba(${Math.min(255, r + 140)},${Math.min(255, g + 140)},${Math.min(255, b + 140)},${alphaZ.toFixed(3)})`);
      bodyGrad.addColorStop(0.25, `rgba(${Math.min(255, r + 50)},${Math.min(255, g + 50)},${Math.min(255, b + 50)},${alphaZ.toFixed(3)})`);
      bodyGrad.addColorStop(0.55, `rgba(${r},${g},${b},${alphaZ.toFixed(3)})`);
      bodyGrad.addColorStop(0.85, `rgba(${Math.max(0, r - 55)},${Math.max(0, g - 55)},${Math.max(0, b - 55)},${alphaZ.toFixed(3)})`);
      bodyGrad.addColorStop(1, `rgba(${Math.max(0, r - 90)},${Math.max(0, g - 90)},${Math.max(0, b - 90)},${(alphaZ * 0.8).toFixed(3)})`);
      ctx.fillStyle = bodyGrad;
      ctx.fill(pillPath);

      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;

      const specLen = len * 0.55;
      const specThick = thick * 0.28;
      const specGrad = ctx.createLinearGradient(0, -radius * 0.85, 0, -radius * 0.2);
      specGrad.addColorStop(0, `rgba(255,255,255,${(alphaZ * 0.7).toFixed(3)})`);
      specGrad.addColorStop(1, `rgba(255,255,255,0)`);
      ctx.beginPath();
      ctx.ellipse(0, -radius * 0.35, specLen * 0.45, specThick, 0, 0, Math.PI * 2);
      ctx.fillStyle = specGrad;
      ctx.fill();

      ctx.restore();
    });
  }

  function frame(now) {
    if (!state.lastTime) {
      state.lastTime = now;
    }

    const dt = Math.min((now - state.lastTime) / 1000, 0.035);
    state.lastTime = now;

    updateMouse(dt, now);
    updateParticles(dt, now);
    drawParticles();
    state.rafId = window.requestAnimationFrame(frame);
  }

  function toggleAnimation(shouldRun) {
    if (shouldRun) {
      if (!state.rafId) {
        state.lastTime = 0;
        state.rafId = window.requestAnimationFrame(frame);
      }
      return;
    }

    if (state.rafId) {
      window.cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
  }

  window.addEventListener("pointermove", refreshMouse, { passive: true });
  window.addEventListener("pointerdown", refreshMouse, { passive: true });
  window.addEventListener("pointerout", (event) => {
    if (!event.relatedTarget) {
      releaseMouse();
    }
  });
  window.addEventListener("blur", releaseMouse);
  window.addEventListener("resize", resizeCanvas, { passive: true });

  document.addEventListener("visibilitychange", () => {
    toggleAnimation(!document.hidden);
  });

  resizeCanvas();
  toggleAnimation(true);
}

function wireMotionFigure(figure) {
  const video = figure.querySelector("video");
  const button = figure.querySelector("button");
  const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
  let wantsPlayback = !preference.matches;
  let visible = !("IntersectionObserver" in window);

  // The transparent panels have the same silhouette in every frame of each GIF.
  video.style.setProperty("--panel-mask", `url("${video.poster}")`);

  function showState() {
    const label = video.paused ? "Lire l’animation" : "Mettre l’animation en pause";
    button.setAttribute("aria-label", label);
    button.title = label;
    button.dataset.playing = String(!video.paused);
  }

  function syncPlayback() {
    if (wantsPlayback && visible && !document.hidden) {
      video.play().catch(error => {
        if (error.name === "NotAllowedError") wantsPlayback = false;
        showState();
      });
    } else {
      video.pause();
    }
  }

  button.addEventListener("click", () => {
    wantsPlayback = video.paused;
    syncPlayback();
  });
  video.addEventListener("play", showState);
  video.addEventListener("pause", showState);
  video.addEventListener("error", () => { button.hidden = true; });
  document.addEventListener("visibilitychange", syncPlayback);
  preference.addEventListener("change", () => {
    wantsPlayback = !preference.matches;
    syncPlayback();
  });
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncPlayback();
    }).observe(figure);
  }
  button.hidden = false;
  showState();
  syncPlayback();
}

document.addEventListener("DOMContentLoaded", () => {
  // initParticleBackground();
  wireHeader();
  wireContactForm();
  wireNewsletterForm();
  revealOnScroll();
  document.querySelectorAll("[data-motion]").forEach(wireMotionFigure);
});

/* ════════════════════════════════════════════════════════════════════════
   EXO MOTION — scroll reveals, parallax, sticky header, reading progress,
   hover and logo marquee. No loader and no click delay: pages show at once.
   ════════════════════════════════════════════════════════════════════════ */
(() => {
  const html = document.documentElement;
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (reduce) return;

  const SCOPE = "main";
  const TARGETS = [
    "h1", "h2", "h3", ".eyebrow", ".hero-kicker", ".section-heading", ".feature-tags",
    "p", "li", "blockquote", "table", "figure", "img", "video", ".button", ".btn",
    "[class*='-card']", ".story-track", ".faq-item", ".process-step", ".editorial-project",
    ".blog-quote", ".press-quote", ".cta-band", ".press-cta", ".solution-layout", ".solution-tabs"
  ].join(",");
  const SKIP = [
    "header", "footer", "[data-site-header]", "[data-site-footer]", ".hero-slider", ".section-rail",
    ".page-hero", ".blog-index-hero", ".detail-hero", ".blog-hero-banner", ".press-hero",
    ".solution-panel", "[role='tabpanel']", ".story-track *", ".client-logos", ".m-marquee",
    ".home-hero", ".sr-only", "[hidden]", "details > :not(summary)", "dialog", "form *"
  ].join(",");
  const MEDIA = "img, video, figure, .feature-image, .motion-figure, .story-track, .solution-layout";
  const CARD = "[class*='-card'], .story-track, .faq-item, .process-step, .editorial-project, .cta-band, .press-cta";
  const HOVER = ".related-card, .industry-card, .catalog-card, .press-featured-card, .story-card, .value-card, .info-card";

  let targets = [];
  let io = null;
  let progressBar = null;

  /* ── Collect reveal targets (outermost only, visible, in reading order) ── */
  function collect() {
    const found = [];
    document.querySelectorAll(SCOPE).forEach(root => {
      root.querySelectorAll(TARGETS).forEach(el => {
        if (el.closest(SKIP)) return;
        if (!el.offsetWidth && !el.offsetHeight) return;
        found.push(el);
      });
    });
    const unique = [...new Set(found)];
    const set = new Set(unique);
    return unique.filter(el => {
      for (let p = el.parentElement; p; p = p.parentElement) if (set.has(p)) return false;
      return true;
    });
  }

  function cleanup(el, delay) {
    window.setTimeout(() => {
      el.classList.remove("m-r", "m-in", "m-card", "m-media");
      el.style.removeProperty("--m-d");
    }, (delay + 1.15) * 1000);
  }

  function reveal(list, baseDelay) {
    list.forEach((el, i) => {
      const d = baseDelay + Math.min(i * 0.07, 0.49);
      el.style.setProperty("--m-d", `${d}s`);
      el.classList.add("m-in");
      cleanup(el, d);
    });
  }

  /* ── Reveals: only what starts below the fold is hidden, so nothing on screen ever blinks ── */
  function setupReveals() {
    if (!("IntersectionObserver" in window)) return;
    const vh = window.innerHeight;
    targets = collect().filter(el => el.getBoundingClientRect().top > vh * 0.98);
    io = new IntersectionObserver(entries => {
      const batch = entries.filter(e => e.isIntersecting).map(e => e.target)
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      batch.forEach(el => io.unobserve(el));
      reveal(batch, 0);
    }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
    targets.forEach(el => {
      el.classList.add("m-r");
      if (el.matches(MEDIA)) el.classList.add("m-media");
      else if (el.matches(CARD)) el.classList.add("m-card");
      io.observe(el);
    });
  }

  /* ── Hover lift and image zoom on clickable cards ─────────────────── */
  function setupHover() {
    document.querySelectorAll(HOVER).forEach(card => {
      if (!(card.matches("a") || card.querySelector("a"))) return;
      card.classList.add("m-hover");
      const ov = getComputedStyle(card).overflow;
      if ((ov === "hidden" || ov === "clip") && card.querySelector("img")) card.classList.add("m-zoom");
    });
  }

  /* ── Moving client logos ──────────────────────────────────────────── */
  function setupMarquee() {
    const list = document.querySelector(".client-logos");
    if (!list || list.closest(".m-marquee")) return;
    const wrap = document.createElement("div");
    wrap.className = "m-marquee";
    list.parentNode.insertBefore(wrap, list);
    wrap.appendChild(list);
    const items = [...list.children];
    items.forEach(li => {
      const clone = li.cloneNode(true);
      clone.setAttribute("aria-hidden", "true");
      clone.querySelectorAll("img").forEach(img => { img.alt = ""; img.loading = "eager"; });
      list.appendChild(clone);
    });
    list.style.setProperty("--m-speed", `${Math.max(28, items.length * 4.5)}s`);
  }

  /* ── Parallax ─────────────────────────────────────────────────────── */
  const parallax = [];
  function addParallax(selector, strength, mode) {
    document.querySelectorAll(selector).forEach(el => {
      if (el.closest(".hero-slider, header, footer")) return;
      const parent = el.parentElement;
      const ov = parent ? getComputedStyle(parent).overflow : "visible";
      // "clip" mode zooms the picture inside its frame; otherwise the element floats gently.
      const clipped = mode === "clip" && (ov === "hidden" || ov === "clip");
      if (mode === "clip" && !clipped) return;
      el.classList.add(clipped ? "m-par-clip" : "m-par-float");
      parallax.push({ el, ref: parent || el, clipped, strength, visible: false });
    });
  }
  function setupParallax() {
    addParallax(".feature-image, .page-hero > .motion-figure, .detail-hero > img", 12, "float");
    addParallax(".story-art img, .solution-photo img, .editorial-image-wrapper img", 0.06, "clip");
    addParallax(".method-layout .motion-figure", 18, "float");
    if (!("IntersectionObserver" in window)) { parallax.forEach(p => { p.visible = true; }); return; }
    const pio = new IntersectionObserver(entries => {
      entries.forEach(e => parallax.forEach(p => { if (p.ref === e.target) p.visible = e.isIntersecting; }));
      onScroll();
    }, { rootMargin: "120px 0px" });
    new Set(parallax.map(p => p.ref)).forEach(ref => pio.observe(ref));
  }
  function updateParallax(vh) {
    parallax.forEach(p => {
      if (!p.visible) return;
      const r = p.ref.getBoundingClientRect();
      const t = Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / (vh / 2 + r.height / 2)));
      const px = p.clipped ? -t * p.strength * p.el.offsetHeight : -t * p.strength;
      p.el.style.translate = `0 ${px.toFixed(1)}px`;
    });
  }

  /* ── Scroll: progress line, header state, parallax ────────────────── */
  let lastY = window.scrollY;
  let ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      ticking = false;
      const y = window.scrollY;
      const vh = window.innerHeight;
      const max = document.documentElement.scrollHeight - vh;
      if (progressBar) progressBar.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
      html.classList.toggle("m-scrolled", y > 8);
      const header = document.querySelector("[data-site-header]");
      const menuOpen = header && header.querySelector("[aria-expanded='true']");
      const focusIn = header && header.contains(document.activeElement);
      if (y < 140 || menuOpen || focusIn) html.classList.remove("m-head-hidden");
      else if (y > lastY + 6) html.classList.add("m-head-hidden");
      else if (y < lastY - 6) html.classList.remove("m-head-hidden");
      lastY = y;
      updateParallax(vh);
    });
  }

  function init() {
    try {
      progressBar = document.createElement("div");
      progressBar.className = "m-progress";
      progressBar.setAttribute("aria-hidden", "true");
      document.body.appendChild(progressBar);
      setupMarquee();
      setupReveals();
      setupHover();
      setupParallax();
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", onScroll, { passive: true });
      onScroll();
    } catch (error) {
      document.querySelectorAll(".m-r").forEach(el => el.classList.remove("m-r"));
    }
  }

  // Run after the site's own start-up code (header, footer, carousels) has built the page.
  if (document.readyState === "complete") init();
  else document.addEventListener("DOMContentLoaded", init);
})();
