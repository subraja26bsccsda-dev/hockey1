(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const pauseBtn = document.getElementById("pauseBtn");
  const restartBtn = document.getElementById("restartBtn");
  const soundToggleBtn = document.getElementById("soundToggleBtn");
  const mainMenuOverlay = document.getElementById("mainMenuOverlay");
  const startGameBtn = document.getElementById("startGameBtn");
  const levelButtons = document.querySelectorAll(".level-btn");
  const levelOverlay = document.getElementById("levelCompleteOverlay");
  const overlayTitle = document.getElementById("overlayTitle");
  const overlayMessage = document.getElementById("overlayMessage");
  const nextLevelBtn = document.getElementById("nextLevelBtn");
  const mainMenuBtn = document.getElementById("mainMenuBtn");

  const WIDTH = canvas.width;   // 1000
  const HEIGHT = canvas.height; // 600

  const GOAL_WIDTH = 140;
  const GOAL_TOP = (HEIGHT - GOAL_WIDTH) / 2;
  const GOAL_BOTTOM = GOAL_TOP + GOAL_WIDTH;
  const RINK_MARGIN = 16;

  const keys = Object.create(null);

  const state = {
    level: 1,
    unlockedLevel: 1,
    lives: 3,
    timeLeft: 60,
    playerScore: 0,
    goals: 0,
    collisions: 0,
    pointsPopupTimer: 0,
    aiScore: 0,
    goalBannerTimer: 0,
    goalAnimTimer: 0,
    levelComplete: true,
    paused: false,
    gameOver: false,
    lastScorer: "",
    collisionMessage: "",
    collisionTimer: 0,
    elapsedTime: 0,
    soundEnabled: true,
    lastTime: 0,
  };

  let sharedAudioCtx = null;
  let bgMusicInterval = null;
  const goalParticles = [];

  function getAudioContext() {
    if (!state.soundEnabled) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    if (sharedAudioCtx.state === "suspended") {
      sharedAudioCtx.resume().catch(() => {});
    }
    return sharedAudioCtx;
  }

  function startBgMusic() {
    if (!state.soundEnabled || bgMusicInterval) return;
    const notes = [261.63, 329.63, 392.0, 329.63];
    let step = 0;

    bgMusicInterval = setInterval(() => {
      if (!state.soundEnabled || state.levelComplete) return;
      const audioCtx = getAudioContext();
      if (!audioCtx) return;

      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(notes[step % notes.length], now);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.24);
      step += 1;
    }, 320);
  }

  function stopBgMusic() {
    if (bgMusicInterval) {
      clearInterval(bgMusicInterval);
      bgMusicInterval = null;
    }
  }

  function playCollisionSound() {
    try {
      const audioCtx = getAudioContext();
      if (!audioCtx) return;
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.14);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    } catch {
      // Ignore audio errors
    }
  }

  function spawnGoalParticles(x, y) {
    const colors = ["#facc15", "#38bdf8", "#ef4444", "#4ade80"];
    for (let i = 0; i < 28; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 90 + Math.random() * 220;
      goalParticles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 0.9 + Math.random() * 0.5,
        maxLife: 1.4,
        color: colors[i % colors.length],
        size: 3 + Math.random() * 4,
      });
    }
  }

  if (pauseBtn) {
    pauseBtn.addEventListener("click", () => {
      if (state.levelComplete) return;
      state.paused = !state.paused;
      pauseBtn.textContent = state.paused ? "Resume" : "Pause";
    });
  }

  if (restartBtn) {
    restartBtn.addEventListener("click", () => {
      state.paused = false;
      if (pauseBtn) pauseBtn.textContent = "Pause";
      startAtLevel(state.level);
    });
  }

  if (soundToggleBtn) {
    soundToggleBtn.addEventListener("click", () => {
      state.soundEnabled = !state.soundEnabled;
      soundToggleBtn.textContent = state.soundEnabled ? "Sound: ON" : "Sound: OFF";
      if (state.soundEnabled) {
        startBgMusic();
      } else {
        stopBgMusic();
      }
    });
  }

  function playGoalSound() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const audioCtx = new AudioCtx();
      const now = audioCtx.currentTime;

      [440, 554.37, 659.25].forEach((freq, idx) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.18, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.35);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.36);
      });
    } catch {
      // Ignore audio errors if blocked by browser autoplay policy
    }
  }

  const defenders = [
    {
      x: 360,
      y: 135,
      radius: 24,
      speed: 175,
      dir: 1,
      vxDir: 1,
      vyDir: 1,
      axis: "diag",
      minRange: 250,
      maxRange: 470,
      minY: 70,
      maxY: 250,
      turnTimer: 2.2,
      minLevel: 1,
      color: "#ea580c",
      stroke: "#9a3412",
      accent: "#fed7aa",
      label: "Defender #4",
    },
    {
      x: 520,
      y: 300,
      radius: 26,
      speed: 235,
      dir: -1,
      vxDir: 0,
      vyDir: -1,
      axis: "y",
      minRange: 90,
      maxRange: 510,
      turnTimer: 2.6,
      minLevel: 1,
      color: "#7c3aed",
      stroke: "#4c1d95",
      accent: "#ddd6fe",
      label: "Defender #19",
    },
    {
      x: 740,
      y: 430,
      radius: 24,
      speed: 295,
      dir: 1,
      vxDir: 0,
      vyDir: 1,
      axis: "y",
      minRange: 150,
      maxRange: 450,
      turnTimer: 1.9,
      minLevel: 1,
      color: "#0d9488",
      stroke: "#115e59",
      accent: "#99f6e4",
      label: "Defender #77",
    },
    {
      x: 360,
      y: 465,
      radius: 24,
      speed: 210,
      dir: -1,
      vxDir: -1,
      vyDir: 1,
      axis: "diag",
      minRange: 250,
      maxRange: 470,
      minY: 350,
      maxY: 530,
      turnTimer: 2.4,
      minLevel: 3,
      color: "#db2777",
      stroke: "#831843",
      accent: "#fbcfe8",
      label: "Defender #23",
    },
    {
      x: 875,
      y: 300,
      radius: 25,
      speed: 280,
      dir: 1,
      vxDir: 0,
      vyDir: 1,
      axis: "y",
      minRange: 190,
      maxRange: 410,
      turnTimer: 1.7,
      minLevel: 3,
      color: "#ca8a04",
      stroke: "#713f12",
      accent: "#fef08a",
      label: "Defender #88",
    },
    {
      x: 695,
      y: 300,
      radius: 23,
      speed: 245,
      dir: 1,
      axis: "circle",
      centerX: 600,
      centerY: 300,
      orbitRadius: 95,
      angle: 0,
      angularSpeed: 2.2,
      turnTimer: 2.5,
      minLevel: 4,
      color: "#0284c7",
      stroke: "#0c4a6e",
      accent: "#bae6fd",
      label: "Defender #99",
    },
  ];

  function getActiveDefenders() {
    return defenders.filter((d) => state.level >= d.minLevel);
  }

  const obstacles = [
    { x: 290, y: 220, radius: 18, axis: "y", speed: 120, dir: 1, minRange: 90, maxRange: 270 },
    { x: 290, y: 380, radius: 18, axis: "y", speed: 120, dir: -1, minRange: 330, maxRange: 510 },
    { x: 600, y: 150, radius: 20, axis: "x", speed: 145, dir: 1, minRange: 440, maxRange: 720 },
    { x: 600, y: 450, radius: 20, axis: "x", speed: 145, dir: -1, minRange: 440, maxRange: 720 },
    {
      x: 790,
      y: 300,
      radius: 16,
      axis: "circle",
      centerX: 790,
      centerY: 300,
      orbitRadius: 48,
      angle: 0,
      angularSpeed: 2.0,
      dir: 1,
    },
  ];

  const player = {
    x: 200,
    y: HEIGHT / 2,
    vx: 0,
    vy: 0,
    radius: 22,
    speed: 360,
    dashMultiplier: 1.65,
    color: "#2563eb",
    stroke: "#1e3a8a",
  };

  const ai = {
    x: WIDTH - 200,
    y: HEIGHT / 2,
    vx: 0,
    vy: 0,
    radius: 22,
    speed: 290,
    color: "#dc2626",
    stroke: "#7f1d1d",
  };

  const puckPosition = {
    x: 160,
    y: HEIGHT / 2,
  };

  const puck = {
    x: puckPosition.x,
    y: puckPosition.y,
    vx: 0,
    vy: 0,
    radius: 14,
    speed: 320,
    friction: 0.992,
    maxSpeed: 760,
  };

  function resetPositions(serveDirection = 1) {
    player.x = 200;
    player.y = HEIGHT / 2;
    player.vx = 0;
    player.vy = 0;

    ai.x = WIDTH - 200;
    ai.y = HEIGHT / 2;
    ai.vx = 0;
    ai.vy = 0;

    puck.x = 160;
    puck.y = HEIGHT / 2;
    puckPosition.x = puck.x;
    puckPosition.y = puck.y;
    puck.vx = 0;
    puck.vy = 0;
  }

  function resetGame() {
    if (autoAdvanceTimer) {
      clearTimeout(autoAdvanceTimer);
      autoAdvanceTimer = null;
    }
    goalParticles.length = 0;
    state.level = 1;
    state.lives = 3;
    state.timeLeft = 60;
    state.playerScore = 0;
    state.goals = 0;
    state.collisions = 0;
    state.pointsPopupTimer = 0;
    state.aiScore = 0;
    state.goalBannerTimer = 0;
    state.goalAnimTimer = 0;
    state.levelComplete = false;
    state.paused = false;
    state.gameOver = false;
    if (pauseBtn) pauseBtn.textContent = "Pause";
    state.elapsedTime = 0;
    state.lastScorer = "";
    if (mainMenuBtn) mainMenuBtn.classList.add("hidden");
    if (levelOverlay) levelOverlay.classList.add("hidden");
    resetPositions(Math.random() < 0.5 ? 1 : -1);
  }

  function updateLevelButtons() {
    levelButtons.forEach((btn) => {
      const lvl = Number(btn.dataset.level) || 1;
      btn.disabled = lvl > state.unlockedLevel;
      btn.style.opacity = btn.disabled ? "0.45" : "1";
      btn.style.cursor = btn.disabled ? "not-allowed" : "pointer";
    });
  }

  let autoAdvanceTimer = null;

  function advanceToNextLevel() {
    if (autoAdvanceTimer) {
      clearTimeout(autoAdvanceTimer);
      autoAdvanceTimer = null;
    }
    if (state.level >= 4 && !state.gameOver) {
      resetGame();
      return;
    }
    if (state.gameOver) {
      state.lives = 3;
      state.timeLeft = state.level >= 4 ? 45 : 60;
      state.gameOver = false;
    } else {
      state.level += 1;
      state.lives = 3;
      state.timeLeft = state.level >= 4 ? 45 : 60;
    }
    state.levelComplete = false;
    state.goalBannerTimer = 0;
    state.goalAnimTimer = 0;
    state.elapsedTime = 0;
    if (mainMenuBtn) mainMenuBtn.classList.add("hidden");
    if (levelOverlay) levelOverlay.classList.add("hidden");
    startBgMusic();
    resetPositions(1);
  }

  if (nextLevelBtn) {
    nextLevelBtn.addEventListener("click", advanceToNextLevel);
  }

  function startAtLevel(targetLevel) {
    if (autoAdvanceTimer) {
      clearTimeout(autoAdvanceTimer);
      autoAdvanceTimer = null;
    }
    goalParticles.length = 0;
    state.level = targetLevel;
    state.lives = 3;
    state.timeLeft = targetLevel >= 4 ? 45 : 60;
    state.playerScore = 0;
    state.goals = 0;
    state.collisions = 0;
    state.pointsPopupTimer = 0;
    state.aiScore = 0;
    state.goalBannerTimer = 0;
    state.goalAnimTimer = 0;
    state.levelComplete = false;
    state.paused = false;
    state.gameOver = false;
    if (pauseBtn) pauseBtn.textContent = "Pause";
    state.elapsedTime = 0;
    state.lastScorer = "";
    if (mainMenuOverlay) mainMenuOverlay.classList.add("hidden");
    if (mainMenuBtn) mainMenuBtn.classList.add("hidden");
    if (levelOverlay) levelOverlay.classList.add("hidden");
    startBgMusic();
    resetPositions(1);
  }

  if (startGameBtn) {
    startGameBtn.addEventListener("click", () => startAtLevel(1));
  }

  levelButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const lvl = Number(btn.dataset.level) || 1;
      startAtLevel(lvl);
    });
  });

  if (mainMenuBtn) {
    mainMenuBtn.addEventListener("click", () => {
      resetGame();
      state.levelComplete = true;
      if (levelOverlay) levelOverlay.classList.add("hidden");
      if (mainMenuOverlay) mainMenuOverlay.classList.remove("hidden");
      updateLevelButtons();
    });
  }

  updateLevelButtons();

  window.addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();
    keys[key] = true;

    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
      e.preventDefault();
    }

    if (key === "r") {
      resetGame();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys[e.key.toLowerCase()] = false;
  });

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function updatePlayer(dt) {
    let moveX = 0;
    let moveY = 0;

    if (keys["w"] || keys["arrowup"]) moveY -= 1;
    if (keys["s"] || keys["arrowdown"]) moveY += 1;
    if (keys["a"] || keys["arrowleft"]) moveX -= 1;
    if (keys["d"] || keys["arrowright"]) moveX += 1;

    if (moveX !== 0 || moveY !== 0) {
      const len = Math.hypot(moveX, moveY);
      moveX /= len;
      moveY /= len;
    }

    const boost = keys[" "] ? player.dashMultiplier : 1;
    player.vx = moveX * player.speed * boost;
    player.vy = moveY * player.speed * boost;

    player.x += player.vx * dt;
    player.y += player.vy * dt;

    player.x = clamp(player.x, RINK_MARGIN + player.radius, WIDTH - RINK_MARGIN - player.radius);
    player.y = clamp(player.y, RINK_MARGIN + player.radius, HEIGHT - RINK_MARGIN - player.radius);
  }

  function updateAI(dt) {
    const targetX = puck.x > WIDTH * 0.45 ? puck.x + 28 : WIDTH - 170;
    const targetY = puck.y;

    const dx = targetX - ai.x;
    const dy = targetY - ai.y;
    const dist = Math.hypot(dx, dy);

    if (dist > 4) {
      ai.vx = (dx / dist) * ai.speed;
      ai.vy = (dy / dist) * ai.speed;
    } else {
      ai.vx = 0;
      ai.vy = 0;
    }

    ai.x += ai.vx * dt;
    ai.y += ai.vy * dt;

    ai.x = clamp(ai.x, WIDTH * 0.5 + ai.radius, WIDTH - RINK_MARGIN - ai.radius);
    ai.y = clamp(ai.y, RINK_MARGIN + ai.radius, HEIGHT - RINK_MARGIN - ai.radius);
  }

  function resolvePaddleCollision(paddle) {
    const dx = puck.x - paddle.x;
    const dy = puck.y - paddle.y;
    const dist = Math.hypot(dx, dy);
    const minDist = puck.radius + paddle.radius;

    if (dist === 0 || dist >= minDist) return;

    const nx = dx / dist;
    const ny = dy / dist;
    const overlap = minDist - dist;

    puck.x += nx * overlap;
    puck.y += ny * overlap;

    const relVx = puck.vx - paddle.vx;
    const relVy = puck.vy - paddle.vy;
    const sepVel = relVx * nx + relVy * ny;

    if (sepVel < 0) {
      const restitution = 0.92;
      const impulse = -(1 + restitution) * sepVel;
      puck.vx += impulse * nx + paddle.vx * 0.35;
      puck.vy += impulse * ny + paddle.vy * 0.35;
    }
  }

  function checkDefenderCollisions(prevX = puck.x, prevY = puck.y) {
    const steps = 4;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const sampleX = prevX + (puck.x - prevX) * t;
      const sampleY = prevY + (puck.y - prevY) * t;

      for (const defender of getActiveDefenders()) {
        const dx = sampleX - defender.x;
        const dy = sampleY - defender.y;
        const dist = Math.hypot(dx, dy);
        const minDist = puck.radius + defender.radius;

        if (dist < minDist) {
          state.lives = Math.max(0, state.lives - 1);
          state.collisions += 1;
          playCollisionSound();
          state.collisionMessage = `Collision! ${defender.label} — Lives left: ${state.lives}`;
          state.collisionTimer = 1.5;

          // Reset puck to the left side after collision
          puck.x = 160;
          puck.y = HEIGHT / 2;
          puckPosition.x = puck.x;
          puckPosition.y = puck.y;
          puck.vx = 0;
          puck.vy = 0;

          if (state.lives <= 0) {
            state.gameOver = true;
            state.levelComplete = true;
            if (overlayTitle) overlayTitle.textContent = "LEVEL ENDED";
            if (overlayMessage) overlayMessage.textContent = "All lives lost!";
            if (nextLevelBtn) nextLevelBtn.textContent = "Retry Level";
            if (state.level < 4) {
        state.unlockedLevel = Math.max(state.unlockedLevel, state.level + 1);
        updateLevelButtons();
        if (autoAdvanceTimer) clearTimeout(autoAdvanceTimer);
        autoAdvanceTimer = setTimeout(advanceToNextLevel, 2200);
      }

      if (levelOverlay) levelOverlay.classList.remove("hidden");
          }
          return;
        }
      }
    }
  }

  function checkObstacleCollisions() {
    if (state.level < 4) return;

    for (const obs of obstacles) {
      const dx = puck.x - obs.x;
      const dy = puck.y - obs.y;
      const dist = Math.hypot(dx, dy);
      const minDist = puck.radius + obs.radius;

      if (dist > 0 && dist < minDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;

        puck.x += nx * overlap;
        puck.y += ny * overlap;

        const dot = puck.vx * nx + puck.vy * ny;
        if (dot < 0) {
          puck.vx -= 1.85 * dot * nx;
          puck.vy -= 1.85 * dot * ny;
        }
      }
    }
  }

  function updatePuck(dt) {
    let moveX = 0;
    let moveY = 0;

    if (keys["w"] || keys["arrowup"]) moveY -= 1;
    if (keys["s"] || keys["arrowdown"]) moveY += 1;
    if (keys["a"] || keys["arrowleft"]) moveX -= 1;
    if (keys["d"] || keys["arrowright"]) moveX += 1;

    if (moveX !== 0 || moveY !== 0) {
      const len = Math.hypot(moveX, moveY);
      moveX /= len;
      moveY /= len;

      const accel = 18;
      const targetVx = moveX * puck.speed;
      const targetVy = moveY * puck.speed;
      const blend = Math.min(1, accel * dt);

      puck.vx += (targetVx - puck.vx) * blend;
      puck.vy += (targetVy - puck.vy) * blend;
    }

    const prevX = puck.x;
    const prevY = puck.y;

    puck.x += puck.vx * dt;
    puck.y += puck.vy * dt;
    puckPosition.x = puck.x;
    puckPosition.y = puck.y;

    const frameFriction = Math.pow(puck.friction, dt * 60);
    puck.vx *= frameFriction;
    puck.vy *= frameFriction;

    const speed = Math.hypot(puck.vx, puck.vy);
    if (speed > puck.maxSpeed) {
      const scale = puck.maxSpeed / speed;
      puck.vx *= scale;
      puck.vy *= scale;
    }

    // Top and bottom rink walls
    if (puck.y - puck.radius < RINK_MARGIN) {
      puck.y = RINK_MARGIN + puck.radius;
      puck.vy = Math.abs(puck.vy) * 0.9;
    } else if (puck.y + puck.radius > HEIGHT - RINK_MARGIN) {
      puck.y = HEIGHT - RINK_MARGIN - puck.radius;
      puck.vy = -Math.abs(puck.vy) * 0.9;
    }

    const inGoalMouth = puck.y > GOAL_TOP && puck.y < GOAL_BOTTOM;

    // Left wall / goal
    if (puck.x - puck.radius < RINK_MARGIN) {
      if (inGoalMouth) {
        state.aiScore += 1;
        state.lastScorer = "Red Scores!";
        state.goalBannerTimer = 1.6;
        resetPositions(1);
        return;
      }
      puck.x = RINK_MARGIN + puck.radius;
      puck.vx = Math.abs(puck.vx) * 0.9;
    }

    // Right goal area
    const rightGoalX = WIDTH - RINK_MARGIN - 58;
    if (puck.x + puck.radius >= rightGoalX && inGoalMouth) {
      const lifeBonus = state.lives * 25;
      const timeBonus = state.level >= 3 ? Math.ceil(state.timeLeft) * 2 : 0;
      const goalPoints = 100 + lifeBonus + timeBonus;

      state.playerScore += goalPoints;
      state.goals += 1;
      state.pointsPopupTimer = 1.6;
      state.lastScorer = `GOAL SCORED! +${goalPoints}`;
      state.goalBannerTimer = 2.0;
      state.goalAnimTimer = 1.2;
      spawnGoalParticles(rightGoalX, HEIGHT / 2);
      playGoalSound();

      state.levelComplete = true;
      if (state.level === 1) {
        if (overlayTitle) overlayTitle.textContent = "GOAL SCORED!";
        if (overlayMessage) {
          overlayMessage.textContent = `Level 1 Complete! (+${goalPoints} pts) Total Score: ${state.playerScore}`;
        }
        if (nextLevelBtn) nextLevelBtn.textContent = "Proceed to Level 2";
        if (mainMenuBtn) mainMenuBtn.classList.add("hidden");
      } else if (state.level === 2) {
        if (overlayTitle) overlayTitle.textContent = "GOAL SCORED!";
        if (overlayMessage) {
          overlayMessage.textContent = `Level 2 Complete! Level 3 Unlocked! Total Score: ${state.playerScore}`;
        }
        if (nextLevelBtn) nextLevelBtn.textContent = "Proceed to Level 3";
        if (mainMenuBtn) mainMenuBtn.classList.add("hidden");
      } else if (state.level === 3) {
        if (overlayTitle) overlayTitle.textContent = "GOAL SCORED!";
        if (overlayMessage) {
          overlayMessage.textContent = `Level 3 Complete! Championship Rush Unlocked! Total Score: ${state.playerScore}`;
        }
        if (nextLevelBtn) nextLevelBtn.textContent = "Enter Championship Rush";
        if (mainMenuBtn) mainMenuBtn.classList.add("hidden");
      } else {
        const rating =
          state.collisions === 0 ? "MVP" : state.collisions <= 2 ? "Pro" : "Finisher";
        if (overlayTitle) overlayTitle.textContent = "CHAMPIONSHIP VICTORY!";
        if (overlayMessage) {
          overlayMessage.textContent = `Final Score: ${state.playerScore} | Goals: ${state.goals} | Collisions: ${state.collisions} | Rank: ${rating}`;
        }
        if (nextLevelBtn) nextLevelBtn.textContent = "Play Again";
        if (mainMenuBtn) mainMenuBtn.classList.remove("hidden");
      }
      if (state.level < 4) {
        state.unlockedLevel = Math.max(state.unlockedLevel, state.level + 1);
        updateLevelButtons();
        if (autoAdvanceTimer) clearTimeout(autoAdvanceTimer);
        autoAdvanceTimer = setTimeout(advanceToNextLevel, 2200);
      }

      if (levelOverlay) levelOverlay.classList.remove("hidden");
      return;
    }

    // Right wall
    if (puck.x + puck.radius > WIDTH - RINK_MARGIN) {
      puck.x = WIDTH - RINK_MARGIN - puck.radius;
      puck.vx = -Math.abs(puck.vx) * 0.9;
    }

    resolvePaddleCollision(player);
    resolvePaddleCollision(ai);
    checkObstacleCollisions();
    checkDefenderCollisions(prevX, prevY);
  }

  function updateDefenders(dt) {
    if (state.level < 2) return;

    const speedMultiplier = 1 + Math.min(0.65, state.elapsedTime * 0.015);

    for (const defender of getActiveDefenders()) {
      defender.turnTimer -= dt;
      if (defender.turnTimer <= 0) {
        defender.turnTimer = 1.8 + Math.random() * 1.4;
        if (defender.axis === "circle") {
        defender.angle += defender.angularSpeed * speedMultiplier * defender.dir * dt;
        defender.x = clamp(
          defender.centerX + Math.cos(defender.angle) * defender.orbitRadius,
          RINK_MARGIN + defender.radius,
          WIDTH - RINK_MARGIN - defender.radius
        );
        defender.y = clamp(
          defender.centerY + Math.sin(defender.angle) * defender.orbitRadius,
          RINK_MARGIN + defender.radius,
          HEIGHT - RINK_MARGIN - defender.radius
        );
      } else if (defender.axis === "diag") {
          if (Math.random() < 0.5) defender.vxDir *= -1;
          else defender.vyDir *= -1;
        } else {
          defender.dir *= -1;
        }
      }

      if (defender.axis === "circle") {
        defender.angle += defender.angularSpeed * speedMultiplier * defender.dir * dt;
        defender.x = clamp(
          defender.centerX + Math.cos(defender.angle) * defender.orbitRadius,
          RINK_MARGIN + defender.radius,
          WIDTH - RINK_MARGIN - defender.radius
        );
        defender.y = clamp(
          defender.centerY + Math.sin(defender.angle) * defender.orbitRadius,
          RINK_MARGIN + defender.radius,
          HEIGHT - RINK_MARGIN - defender.radius
        );
      } else if (defender.axis === "diag") {
        const minX = Math.max(RINK_MARGIN + defender.radius, defender.minRange);
        const maxX = Math.min(WIDTH - RINK_MARGIN - defender.radius, defender.maxRange);
        const minY = Math.max(RINK_MARGIN + defender.radius, defender.minY);
        const maxY = Math.min(HEIGHT - RINK_MARGIN - defender.radius, defender.maxY);

        const diagStep = (defender.speed * speedMultiplier * dt) / Math.SQRT2;
        defender.x += diagStep * defender.vxDir;
        defender.y += diagStep * defender.vyDir;

        if (defender.x <= minX) {
          defender.x = minX;
          defender.vxDir = 1;
        } else if (defender.x >= maxX) {
          defender.x = maxX;
          defender.vxDir = -1;
        }

        if (defender.y <= minY) {
          defender.y = minY;
          defender.vyDir = 1;
        } else if (defender.y >= maxY) {
          defender.y = maxY;
          defender.vyDir = -1;
        }
      } else {
        const rinkMin = RINK_MARGIN + defender.radius;
        const rinkMax =
          (defender.axis === "x" ? WIDTH : HEIGHT) - RINK_MARGIN - defender.radius;
        const minBound = Math.max(rinkMin, defender.minRange);
        const maxBound = Math.min(rinkMax, defender.maxRange);

        defender[defender.axis] += defender.speed * speedMultiplier * defender.dir * dt;

        if (defender[defender.axis] <= minBound) {
          defender[defender.axis] = minBound;
          defender.dir = 1;
        } else if (defender[defender.axis] >= maxBound) {
          defender[defender.axis] = maxBound;
          defender.dir = -1;
        }
      }
    }
  }

  function updateObstacles(dt) {
    if (state.level < 4) return;

    const speedMultiplier = 1 + Math.min(0.65, state.elapsedTime * 0.015);

    for (const obs of obstacles) {
      if (obs.axis === "circle") {
        obs.angle += obs.angularSpeed * speedMultiplier * obs.dir * dt;
        obs.x = obs.centerX + Math.cos(obs.angle) * obs.orbitRadius;
        obs.y = obs.centerY + Math.sin(obs.angle) * obs.orbitRadius;
      } else {
        obs[obs.axis] += obs.speed * speedMultiplier * obs.dir * dt;
        if (obs[obs.axis] <= obs.minRange) {
          obs[obs.axis] = obs.minRange;
          obs.dir = 1;
        } else if (obs[obs.axis] >= obs.maxRange) {
          obs[obs.axis] = obs.maxRange;
          obs.dir = -1;
        }
      }
    }
  }

  function update(dt) {
    if (state.paused) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
      ctx.fillRect(WIDTH / 2 - 130, HEIGHT / 2 - 34, 260, 68);
      ctx.font = "bold 32px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#f8fafc";
      ctx.fillText("PAUSED", WIDTH / 2, HEIGHT / 2);
    }

    if (state.goalBannerTimer > 0) {
      state.goalBannerTimer = Math.max(0, state.goalBannerTimer - dt);
    }
    if (state.goalAnimTimer > 0) {
      state.goalAnimTimer = Math.max(0, state.goalAnimTimer - dt);
    }
    if (state.pointsPopupTimer > 0) {
      state.pointsPopupTimer = Math.max(0, state.pointsPopupTimer - dt);
    }

    for (let i = goalParticles.length - 1; i >= 0; i--) {
      const p = goalParticles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) {
        goalParticles.splice(i, 1);
      }
    }
    if (state.collisionTimer > 0) {
      state.collisionTimer = Math.max(0, state.collisionTimer - dt);
    }

    if (state.levelComplete || state.paused) return;

    state.elapsedTime += dt;

    if (state.level >= 3) {
      state.timeLeft = Math.max(0, state.timeLeft - dt);
      if (state.timeLeft <= 0) {
        state.gameOver = true;
        state.levelComplete = true;
        if (overlayTitle) overlayTitle.textContent = "TIME UP!";
        if (overlayMessage) {
          overlayMessage.textContent =
            state.level >= 4
              ? "45 seconds elapsed in Championship Rush!"
              : "60 seconds elapsed in Level 3!";
        }
        if (nextLevelBtn) nextLevelBtn.textContent = "Restart Level";
        if (state.level < 4) {
        state.unlockedLevel = Math.max(state.unlockedLevel, state.level + 1);
        updateLevelButtons();
        if (autoAdvanceTimer) clearTimeout(autoAdvanceTimer);
        autoAdvanceTimer = setTimeout(advanceToNextLevel, 2200);
      }

      if (levelOverlay) levelOverlay.classList.remove("hidden");
        return;
      }
    }

    updatePlayer(dt);
    updateAI(dt);
    updateObstacles(dt);
    updateDefenders(dt);
    updatePuck(dt);
  }

  function drawRink() {
    const rinkX = RINK_MARGIN;
    const rinkY = RINK_MARGIN;
    const rinkW = WIDTH - RINK_MARGIN * 2;
    const rinkH = HEIGHT - RINK_MARGIN * 2;
    const cornerRadius = 56;
    const goalLineOffset = 58;
    const leftGoalX = rinkX + goalLineOffset;
    const rightGoalX = rinkX + rinkW - goalLineOffset;

    // Outer arena surround
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Clip all rink markings inside the rounded boards
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(rinkX, rinkY, rinkW, rinkH, cornerRadius);
    ctx.clip();

    // Ice-colored background with subtle sheen
    const iceGrad = ctx.createLinearGradient(0, rinkY, 0, rinkY + rinkH);
    iceGrad.addColorStop(0, "#eef7fc");
    iceGrad.addColorStop(0.5, "#f8fcff");
    iceGrad.addColorStop(1, "#e5f2fa");
    ctx.fillStyle = iceGrad;
    ctx.fillRect(rinkX, rinkY, rinkW, rinkH);

    // Goal lines (red)
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(leftGoalX, rinkY);
    ctx.lineTo(leftGoalX, rinkY + rinkH);
    ctx.moveTo(rightGoalX, rinkY);
    ctx.lineTo(rightGoalX, rinkY + rinkH);
    ctx.stroke();

    // Blue lines
    const leftBlueX = rinkX + rinkW * 0.34;
    const rightBlueX = rinkX + rinkW * 0.66;
    ctx.fillStyle = "rgba(37, 99, 235, 0.78)";
    ctx.fillRect(leftBlueX - 4, rinkY, 8, rinkH);
    ctx.fillRect(rightBlueX - 4, rinkY, 8, rinkH);

    // Center red line
    ctx.fillStyle = "rgba(220, 38, 38, 0.85)";
    ctx.fillRect(WIDTH / 2 - 4, rinkY, 8, rinkH);

    // Center faceoff circle & dot
    ctx.beginPath();
    ctx.arc(WIDTH / 2, HEIGHT / 2, 74, 0, Math.PI * 2);
    ctx.strokeStyle = state.level >= 4 ? "rgba(202, 138, 4, 0.85)" : "rgba(37, 99, 235, 0.8)";
    ctx.lineWidth = 3;
    ctx.stroke();

    if (state.level >= 4) {
      ctx.font = "bold 18px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(180, 83, 9, 0.24)";
      ctx.fillText("CHAMPIONSHIP RUSH", WIDTH / 2, HEIGHT / 2 - 46);
    }

    ctx.beginPath();
    ctx.arc(WIDTH / 2, HEIGHT / 2, 7, 0, Math.PI * 2);
    ctx.fillStyle = "#2563eb";
    ctx.fill();

    // End-zone faceoff circles & dots
    const faceoffSpots = [
      { x: rinkX + rinkW * 0.2, y: rinkY + rinkH * 0.25 },
      { x: rinkX + rinkW * 0.2, y: rinkY + rinkH * 0.75 },
      { x: rinkX + rinkW * 0.8, y: rinkY + rinkH * 0.25 },
      { x: rinkX + rinkW * 0.8, y: rinkY + rinkH * 0.75 },
    ];

    faceoffSpots.forEach((spot) => {
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, 52, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(220, 38, 38, 0.75)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(spot.x, spot.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#dc2626";
      ctx.fill();
    });

    // Neutral-zone faceoff dots
    const neutralDots = [
      { x: leftBlueX + 38, y: rinkY + rinkH * 0.25 },
      { x: leftBlueX + 38, y: rinkY + rinkH * 0.75 },
      { x: rightBlueX - 38, y: rinkY + rinkH * 0.25 },
      { x: rightBlueX - 38, y: rinkY + rinkH * 0.75 },
    ];

    ctx.fillStyle = "#dc2626";
    neutralDots.forEach((dot) => {
      ctx.beginPath();
      ctx.arc(dot.x, dot.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    });

    // Goal creases
    ctx.fillStyle = "rgba(56, 189, 248, 0.35)";
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 2;

    ctx.beginPath();
    ctx.arc(leftGoalX, HEIGHT / 2, GOAL_WIDTH / 2, -Math.PI / 2, Math.PI / 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(rightGoalX, HEIGHT / 2, GOAL_WIDTH / 2, Math.PI / 2, -Math.PI / 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Goal nets inside the canvas
    const netDepth = 22;
    ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 3;

    ctx.fillRect(leftGoalX - netDepth, GOAL_TOP, netDepth, GOAL_WIDTH);
    ctx.strokeRect(leftGoalX - netDepth, GOAL_TOP, netDepth, GOAL_WIDTH);

    ctx.fillRect(rightGoalX, GOAL_TOP, netDepth, GOAL_WIDTH);
    ctx.strokeRect(rightGoalX, GOAL_TOP, netDepth, GOAL_WIDTH);

    // Right goal posts
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(rightGoalX, GOAL_TOP, 5, 0, Math.PI * 2);
    ctx.arc(rightGoalX, GOAL_BOTTOM, 5, 0, Math.PI * 2);
    ctx.fill();

    // Goal-scoring celebration ring animation
    if (state.goalAnimTimer > 0) {
      const progress = 1 - state.goalAnimTimer / 1.2;
      ctx.beginPath();
      ctx.arc(rightGoalX, HEIGHT / 2, 30 + progress * 90, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(250, 204, 21, ${1 - progress})`;
      ctx.lineWidth = 6;
      ctx.stroke();
    }

    ctx.restore();

    // Rink boards border
    ctx.beginPath();
    ctx.roundRect(rinkX, rinkY, rinkW, rinkH, cornerRadius);
    ctx.strokeStyle = state.level >= 4 ? "#b45309" : "#1e293b";
    ctx.lineWidth = 5;
    ctx.stroke();
  }

  function drawObstacles() {
    if (state.level < 4) return;

    for (const obs of obstacles) {
      ctx.save();
      ctx.shadowColor = "rgba(15, 23, 42, 0.35)";
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 3;

      ctx.beginPath();
      ctx.arc(obs.x, obs.y, obs.radius, 0, Math.PI * 2);
      ctx.fillStyle = "#334155";
      ctx.fill();

      ctx.shadowColor = "transparent";
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#f59e0b";
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(obs.x, obs.y, obs.radius * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = "#fbbf24";
      ctx.fill();
      ctx.restore();
    }
  }

  function drawPaddle(paddle) {
    ctx.beginPath();
    ctx.arc(paddle.x, paddle.y, paddle.radius, 0, Math.PI * 2);
    ctx.fillStyle = paddle.color;
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = paddle.stroke;
    ctx.stroke();

    // Inner highlight
    ctx.beginPath();
    ctx.arc(paddle.x, paddle.y, paddle.radius * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
    ctx.fill();
  }

  function drawDefenders() {
    for (const defender of getActiveDefenders()) {
      ctx.beginPath();
      ctx.arc(defender.x, defender.y, defender.radius, 0, Math.PI * 2);
      ctx.fillStyle = defender.color;
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = defender.stroke;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(defender.x, defender.y, defender.radius * 0.52, 0, Math.PI * 2);
      ctx.fillStyle = defender.accent;
      ctx.fill();

      ctx.font = "bold 12px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = defender.stroke;
      ctx.fillText(defender.label.split("#")[1], defender.x, defender.y);
    }
  }

  function drawPuck() {
    ctx.save();

    // Soft drop shadow on the ice
    ctx.shadowColor = "rgba(15, 23, 42, 0.45)";
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 4;

    // Circular black hockey puck
    ctx.beginPath();
    ctx.arc(puck.x, puck.y, puck.radius, 0, Math.PI * 2);
    ctx.fillStyle = "#0b0f17";
    ctx.fill();

    // Crisp rim for visibility on ice
    ctx.shadowColor = "transparent";
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#334155";
    ctx.stroke();

    // Subtle smooth top highlight
    ctx.beginPath();
    ctx.arc(puck.x - 3, puck.y - 3, puck.radius * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.14)";
    ctx.fill();

    ctx.restore();
  }

  function drawHUD() {
    ctx.font = "bold 24px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";

    ctx.fillStyle = "#1e3a8a";
    ctx.fillText(`Score: ${state.playerScore}`, WIDTH * 0.5, 24);

    ctx.font = "600 14px 'Segoe UI', sans-serif";
    ctx.fillStyle = "#475569";
    ctx.fillText(`Goals: ${state.goals}  |  Collisions: ${state.collisions}`, WIDTH * 0.5, 52);

    // Remaining lives display
    ctx.font = "bold 20px 'Segoe UI', sans-serif";
    ctx.textAlign = "left";
    ctx.fillStyle = "#dc2626";
    ctx.fillText(`Lives: ${"❤ ".repeat(state.lives).trim() || "0"}`, 32, 28);

    ctx.textAlign = "right";
    ctx.fillStyle = "#1e293b";
    ctx.fillText(
      state.level >= 4 ? "Championship Rush" : `Level ${state.level}`,
      WIDTH - 32,
      28
    );

    if (state.level >= 3) {
      const secs = Math.ceil(state.timeLeft);
      ctx.textAlign = "center";
      ctx.font = "bold 22px 'Segoe UI', sans-serif";
      ctx.fillStyle = secs <= 10 ? "#dc2626" : "#0f172a";
      ctx.fillText(`Time: ${secs}s`, WIDTH / 2, 74);
    }

    if (state.pointsPopupTimer > 0) {
      const progress = 1 - state.pointsPopupTimer / 1.6;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.font = "bold 28px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#16a34a";
      ctx.fillText("+100 PTS!", WIDTH - 120, HEIGHT / 2 - 40 - progress * 45);
      ctx.restore();
    }

    if (state.paused) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
      ctx.fillRect(WIDTH / 2 - 130, HEIGHT / 2 - 34, 260, 68);
      ctx.font = "bold 32px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#f8fafc";
      ctx.fillText("PAUSED", WIDTH / 2, HEIGHT / 2);
    }

    if (state.goalBannerTimer > 0) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
      ctx.fillRect(WIDTH / 2 - 160, HEIGHT / 2 - 36, 320, 72);
      ctx.font = "bold 34px 'Segoe UI', sans-serif";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#f8fafc";
      ctx.fillText(state.lastScorer, WIDTH / 2, HEIGHT / 2);
    }
    if (state.collisionTimer > 0 && state.collisionMessage) {
      ctx.fillStyle = "rgba(185, 28, 28, 0.9)";
      ctx.fillRect(WIDTH / 2 - 190, HEIGHT - 68, 380, 38);
      ctx.font = "bold 18px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#ffffff";
      ctx.fillText(state.collisionMessage, WIDTH / 2, HEIGHT - 49);
    }
  }

  function render() {
    drawRink();
    drawObstacles();
    drawDefenders();
    drawPaddle(player);
    drawPaddle(ai);
    drawPuck();

    for (const p of goalParticles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    drawHUD();
  }

  function gameLoop(timestamp) {
    if (!state.lastTime) {
      state.lastTime = timestamp;
    }

    const dt = Math.min((timestamp - state.lastTime) / 1000, 0.05);
    state.lastTime = timestamp;

    update(dt);
    render();

    requestAnimationFrame(gameLoop);
  }

  resetPositions(1);
  requestAnimationFrame(gameLoop);
})();
