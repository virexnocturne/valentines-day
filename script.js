(() => {
  const body = document.body;
  const enterBtn = document.getElementById("enterBtn");
  const entryGate = document.getElementById("entryGate");
  const bgAudio = document.getElementById("bgAudio");
  const chapterLabel = document.getElementById("chapterLabel");
  const runtimeFill = document.getElementById("runtimeFill");
  const lockLabel = document.getElementById("lockLabel");
  const routeLine = document.getElementById("routeLine");
  const promiseScene = document.getElementById("promise");
  const silenceFade = document.getElementById("silenceFade");
  const cursorGlow = document.getElementById("cursorGlow");
  const stayButton = document.getElementById("stayButton");
  const stayReveal = document.getElementById("stayReveal");

  const scenes = Array.from(document.querySelectorAll(".scene"));
  const parallaxLayers = Array.from(document.querySelectorAll("[data-parallax]"));
  const revealNodes = Array.from(document.querySelectorAll(".reveal"));
  const choiceLines = Array.from(document.querySelectorAll(".choice-line"));
  const totalRevealCount = revealNodes.length + choiceLines.length;

  const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const revealedNodes = new WeakSet();
  const scenePlayed = new WeakSet();
  const sceneLocked = new WeakSet();

  const blockedKeys = new Set([
    "ArrowUp",
    "ArrowDown",
    "PageUp",
    "PageDown",
    "Home",
    "End",
    "Space"
  ]);

  let revealedCount = 0;
  let activeScene = null;
  let lockIntervalId = 0;
  let lockEndsAt = 0;
  let storyStarted = false;
  let endingQueued = false;
  let scrollTicking = false;

  let backgroundAudioReady = false;
  let unlockHandlersAttached = false;
  let unlockResumeHandler = null;
  let audioLifecycleBound = false;

  setupRouteLine();
  setupCursorGlow();
  setupDustParticles();
  setupChoiceButton();
  setupScrollGuards();

  enterBtn.addEventListener("click", async () => {
    body.classList.add("started");
    entryGate.classList.add("is-hidden");

    await enableBackgroundAudio();

    if (!storyStarted) {
      startStory();
    }
  });

  function startStory() {
    storyStarted = true;
    window.scrollTo({ top: 0, behavior: "auto" });

    sceneObserver.observe(scenes[0]);
    for (let i = 1; i < scenes.length; i += 1) {
      sceneObserver.observe(scenes[i]);
    }

    activateScene(scenes[0]);
    requestFrameUpdate();

    window.addEventListener(
      "scroll",
      () => {
        requestFrameUpdate();
      },
      { passive: true }
    );

    window.addEventListener(
      "resize",
      () => {
        requestFrameUpdate();
      },
      { passive: true }
    );
  }

  const sceneObserver = new IntersectionObserver(
    (entries) => {
      if (!storyStarted) {
        return;
      }

      let candidate = null;
      for (const entry of entries) {
        if (!entry.isIntersecting) {
          continue;
        }
        if (!candidate || entry.intersectionRatio > candidate.intersectionRatio) {
          candidate = entry;
        }
      }

      if (candidate) {
        activateScene(candidate.target);
      }
    },
    {
      threshold: [0.4, 0.56, 0.72]
    }
  );

  function activateScene(scene) {
    if (activeScene === scene) {
      return;
    }

    if (activeScene) {
      activeScene.classList.remove("is-active");
    }

    activeScene = scene;
    activeScene.classList.add("is-active");

    const chapter = Number(scene.dataset.scene || 1);
    chapterLabel.textContent = `Chapter ${chapter} / ${scenes.length}`;

    if (!scenePlayed.has(scene)) {
      scenePlayed.add(scene);
      queueSceneReveals(scene);

      if (scene.id === "distance") {
        drawRoute();
      }

      if (scene.id === "promise") {
        queueEndingEffects();
      }
    }

    if (!sceneLocked.has(scene)) {
      sceneLocked.add(scene);
      beginSceneLock(scene);
    }

    requestFrameUpdate();
  }

  function queueSceneReveals(scene) {
    const lines = Array.from(scene.querySelectorAll(".reveal"));
    if (prefersReducedMotion) {
      for (const line of lines) {
        revealNode(line);
      }
      return;
    }
    for (const line of lines) {
      const delay = Number(line.dataset.delay || 0);
      window.setTimeout(() => {
        revealNode(line);
      }, delay);
    }
  }

  function revealNode(node) {
    if (revealedNodes.has(node)) {
      return;
    }
    node.classList.add("is-visible");
    revealedNodes.add(node);
    revealedCount += 1;
    updateProgress();
  }

  function beginSceneLock(scene) {
    if (prefersReducedMotion) {
      return;
    }

    const duration = Number(scene.dataset.lock || 0);
    if (!duration) {
      return;
    }

    lockEndsAt = performance.now() + duration;
    body.classList.add("scene-locked");
    scene.scrollIntoView({ behavior: "smooth", block: "start" });

    if (lockIntervalId) {
      window.clearInterval(lockIntervalId);
    }

    lockIntervalId = window.setInterval(() => {
      const msLeft = Math.max(0, lockEndsAt - performance.now());
      if (msLeft <= 0) {
        releaseSceneLock();
        return;
      }
      lockLabel.textContent = `Stay in this moment... ${Math.ceil(msLeft / 1000)}s`;
    }, 120);
  }

  function releaseSceneLock() {
    if (lockIntervalId) {
      window.clearInterval(lockIntervalId);
      lockIntervalId = 0;
    }
    body.classList.remove("scene-locked");
    lockLabel.textContent = "Scroll when ready.";

    window.setTimeout(() => {
      if (!body.classList.contains("scene-locked")) {
        lockLabel.textContent = "";
      }
    }, 2000);
  }

  function setupScrollGuards() {
    const stopIfLocked = (event) => {
      if (!body.classList.contains("scene-locked")) {
        return;
      }
      event.preventDefault();
    };

    window.addEventListener("wheel", stopIfLocked, { passive: false });
    window.addEventListener("touchmove", stopIfLocked, { passive: false });
    window.addEventListener("keydown", (event) => {
      if (!body.classList.contains("scene-locked")) {
        return;
      }
      if (blockedKeys.has(event.code) || blockedKeys.has(event.key)) {
        event.preventDefault();
      }
    });
  }

  function setupRouteLine() {
    if (!routeLine) {
      return;
    }
    const routeLength = routeLine.getTotalLength();
    routeLine.style.strokeDasharray = `${routeLength}`;
    routeLine.style.strokeDashoffset = `${routeLength}`;
  }

  function drawRoute() {
    if (!routeLine) {
      return;
    }
    routeLine.classList.add("is-drawn");
  }

  function queueEndingEffects() {
    if (endingQueued || !promiseScene) {
      return;
    }
    endingQueued = true;

    window.setTimeout(() => {
      promiseScene.classList.add("bloom");
    }, 35000);

    window.setTimeout(() => {
      if (silenceFade) {
        silenceFade.classList.add("is-visible");
      }
    }, 39000);
  }

  function setupChoiceButton() {
    if (!stayButton || !stayReveal) {
      return;
    }

    stayButton.addEventListener("pointerdown", (event) => {
      const ripple = document.createElement("span");
      ripple.className = "ripple";
      ripple.style.left = `${event.offsetX}px`;
      ripple.style.top = `${event.offsetY}px`;
      ripple.style.width = "16px";
      ripple.style.height = "16px";
      stayButton.appendChild(ripple);
      window.setTimeout(() => ripple.remove(), 720);
    });

    stayButton.addEventListener("click", () => {
      if (stayReveal.classList.contains("is-open")) {
        return;
      }

      stayReveal.classList.add("is-open");
      stayButton.classList.add("is-used");

      if (prefersReducedMotion) {
        for (const line of choiceLines) {
          revealNode(line);
          line.classList.add("is-visible");
        }
        return;
      }

      for (const line of choiceLines) {
        const delay = Number(line.dataset.choiceDelay || 0);
        window.setTimeout(() => {
          revealNode(line);
          line.classList.add("is-visible");
        }, delay);
      }
    });
  }

  function requestFrameUpdate() {
    if (scrollTicking) {
      return;
    }
    scrollTicking = true;
    window.requestAnimationFrame(() => {
      updateParallax();
      updateProgress();
      scrollTicking = false;
    });
  }

  function updateParallax() {
    if (prefersReducedMotion) {
      return;
    }

    const viewportMiddle = window.innerHeight * 0.5;
    for (const layer of parallaxLayers) {
      const depth = Number(layer.dataset.parallax || 0);
      const rect = layer.getBoundingClientRect();
      const distanceFromCenter = rect.top + rect.height * 0.5 - viewportMiddle;
      const travel = -distanceFromCenter * depth;
      layer.style.transform = `translate3d(0, ${travel.toFixed(2)}px, 0)`;
    }
  }

  function updateProgress() {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    const scrollProgress = maxScroll > 0 ? window.scrollY / maxScroll : 0;
    const revealProgress = totalRevealCount > 0 ? revealedCount / totalRevealCount : 0;
    const combinedProgress = Math.min(1, Math.max(revealProgress, scrollProgress * 0.9));

    runtimeFill.style.transform = `scaleX(${combinedProgress})`;
    updateAudioMood(combinedProgress);
  }

  function setupCursorGlow() {
    if (!cursorGlow) {
      return;
    }
    const desktopPointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    if (!desktopPointer.matches) {
      return;
    }

    window.addEventListener("pointermove", (event) => {
      cursorGlow.classList.add("is-visible");
      cursorGlow.style.transform = `translate3d(${event.clientX - 13}px, ${event.clientY - 13}px, 0)`;
    });

    window.addEventListener("pointerleave", () => {
      cursorGlow.classList.remove("is-visible");
    });
  }

  function setupDustParticles() {
    const canvas = document.getElementById("dustCanvas");
    if (!canvas) {
      return;
    }
    const context = canvas.getContext("2d");
    if (!context) {
      return;
    }

    let particles = [];
    let width = 0;
    let height = 0;
    let dpr = 1;

    const buildParticle = () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      radius: Math.random() * 1.6 + 0.2,
      speedX: (Math.random() - 0.5) * 0.08,
      speedY: -Math.random() * 0.14 - 0.02,
      alpha: Math.random() * 0.45 + 0.08
    });

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = Math.max(50, Math.floor((width * height) / 16000));
      particles = Array.from({ length: count }, buildParticle);
    };

    const animate = () => {
      context.clearRect(0, 0, width, height);
      for (const particle of particles) {
        particle.x += particle.speedX;
        particle.y += particle.speedY;

        if (particle.y < -5) {
          particle.y = height + 5;
          particle.x = Math.random() * width;
        }
        if (particle.x < -5) {
          particle.x = width + 5;
        }
        if (particle.x > width + 5) {
          particle.x = -5;
        }

        context.beginPath();
        context.fillStyle = `rgba(235, 226, 218, ${particle.alpha})`;
        context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        context.fill();
      }
      window.requestAnimationFrame(animate);
    };

    resize();
    animate();

    window.addEventListener("resize", resize, { passive: true });
  }

  async function enableBackgroundAudio() {
    if (!bgAudio) {
      return;
    }

    bgAudio.loop = true;
    bgAudio.preload = "auto";
    bgAudio.volume = 0.32;

    try {
      await bgAudio.play();
      backgroundAudioReady = true;
    } catch {
      attachUnlockHandlers();
    }

    if (!audioLifecycleBound) {
      audioLifecycleBound = true;
      bgAudio.addEventListener("ended", () => {
        if (bgAudio.paused) {
          bgAudio.play().catch(() => {});
        }
      });

      document.addEventListener("visibilitychange", () => {
        if (document.hidden || !bgAudio.paused) {
          return;
        }
        bgAudio.play().catch(() => {});
      });
    }
  }

  function attachUnlockHandlers() {
    if (unlockHandlersAttached) {
      return;
    }
    unlockHandlersAttached = true;

    unlockResumeHandler = () => {
      if (!bgAudio || !bgAudio.paused) {
        return;
      }
      bgAudio.play().then(() => {
        backgroundAudioReady = true;
        removeUnlockHandlers();
      }).catch(() => {});
    };

    window.addEventListener("pointerdown", unlockResumeHandler, { passive: true });
    window.addEventListener("touchstart", unlockResumeHandler, { passive: true });
    window.addEventListener("keydown", unlockResumeHandler);
  }

  function removeUnlockHandlers() {
    if (!unlockResumeHandler) {
      unlockHandlersAttached = false;
      return;
    }
    unlockHandlersAttached = false;
    window.removeEventListener("pointerdown", unlockResumeHandler);
    window.removeEventListener("touchstart", unlockResumeHandler);
    window.removeEventListener("keydown", unlockResumeHandler);
    unlockResumeHandler = null;
  }

  function updateAudioMood(progress) {
    if (!backgroundAudioReady || !bgAudio) {
      return;
    }

    // Keep volume gentle while adding slight emotional rise through the story.
    const minVolume = 0.2;
    const maxVolume = 0.35;
    const targetVolume = minVolume + (maxVolume - minVolume) * progress;
    bgAudio.volume = Math.min(maxVolume, Math.max(minVolume, targetVolume));
  }
})();
