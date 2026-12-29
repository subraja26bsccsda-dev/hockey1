(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const WIDTH = canvas.width;   // 1000
  const HEIGHT = canvas.height; // 600

  const GOAL_WIDTH = 140;
  const GOAL_TOP = (HEIGHT - GOAL_WIDTH) / 2;
  const GOAL_BOTTOM = GOAL_TOP + GOAL_WIDTH;
  const RINK_MARGIN = 16;

  const keys = Object.create(null);

  const state = {
    playerScore: 0,
    aiScore: 0,
    goalBannerTimer: 0,
    lastScorer: "",
    lastTime: 0,
  };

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

  const puck = {
    x: WIDTH / 2,
    y: HEIGHT / 2,
    vx: 0,
    vy: 0,
    radius: 12,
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

    puck.x = WIDTH / 2;
    puck.y = HEIGHT / 2;
    puck.vx = 180 * serveDirection;
    puck.vy = (Math.random() - 0.5) * 140;
  }

  function resetGame() {
    state.playerScore = 0;
    state.aiScore = 0;
    state.goalBannerTimer = 0;
    state.lastScorer = "";
    resetPositions(Math.random() < 0.5 ? 1 : -1);
  }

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

  function updatePuck(dt) {
    puck.x += puck.vx * dt;
    puck.y += puck.vy * dt;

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

    // Right wall / goal
    if (puck.x + puck.radius > WIDTH - RINK_MARGIN) {
      if (inGoalMouth) {
        state.playerScore += 1;
        state.lastScorer = "Blue Scores!";
        state.goalBannerTimer = 1.6;
        resetPositions(-1);
        return;
      }
      puck.x = WIDTH - RINK_MARGIN - puck.radius;
      puck.vx = -Math.abs(puck.vx) * 0.9;
    }

    resolvePaddleCollision(player);
    resolvePaddleCollision(ai);
  }

  function update(dt) {
    if (state.goalBannerTimer > 0) {
      state.goalBannerTimer = Math.max(0, state.goalBannerTimer - dt);
    }

    updatePlayer(dt);
    updateAI(dt);
    updatePuck(dt);
  }

  function drawRink() {
    // Ice surface
    ctx.fillStyle = "#e6f2fa";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Rink boards
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 4;
    ctx.strokeRect(RINK_MARGIN, RINK_MARGIN, WIDTH - RINK_MARGIN * 2, HEIGHT - RINK_MARGIN * 2);

    // Blue lines
    ctx.fillStyle = "rgba(37, 99, 235, 0.35)";
    ctx.fillRect(WIDTH * 0.32 - 3, RINK_MARGIN, 6, HEIGHT - RINK_MARGIN * 2);
    ctx.fillRect(WIDTH * 0.68 - 3, RINK_MARGIN, 6, HEIGHT - RINK_MARGIN * 2);

    // Center red line
    ctx.fillStyle = "rgba(220, 38, 38, 0.45)";
    ctx.fillRect(WIDTH / 2 - 3, RINK_MARGIN, 6, HEIGHT - RINK_MARGIN * 2);

    // Center faceoff circle
    ctx.beginPath();
    ctx.arc(WIDTH / 2, HEIGHT / 2, 72, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(37, 99, 235, 0.45)";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Center dot
    ctx.beginPath();
    ctx.arc(WIDTH / 2, HEIGHT / 2, 6, 0, Math.PI * 2);
    ctx.fillStyle = "#2563eb";
    ctx.fill();

    // Goal creases
    ctx.fillStyle = "rgba(56, 189, 248, 0.28)";
    ctx.strokeStyle = "#dc2626";
    ctx.lineWidth = 2;

    // Left goal crease
    ctx.beginPath();
    ctx.arc(RINK_MARGIN, HEIGHT / 2, GOAL_WIDTH / 2, -Math.PI / 2, Math.PI / 2);
    ctx.fill();
    ctx.stroke();

    // Right goal crease
    ctx.beginPath();
    ctx.arc(WIDTH - RINK_MARGIN, HEIGHT / 2, GOAL_WIDTH / 2, Math.PI / 2, -Math.PI / 2);
    ctx.fill();
    ctx.stroke();

    // Goal mouths
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, GOAL_TOP, RINK_MARGIN, GOAL_WIDTH);
    ctx.fillRect(WIDTH - RINK_MARGIN, GOAL_TOP, RINK_MARGIN, GOAL_WIDTH);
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

  function drawPuck() {
    ctx.beginPath();
    ctx.arc(puck.x, puck.y, puck.radius, 0, Math.PI * 2);
    ctx.fillStyle = "#0f172a";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#475569";
    ctx.stroke();
  }

  function drawHUD() {
    ctx.font = "bold 28px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";

    ctx.fillStyle = "#1e3a8a";
    ctx.fillText(`BLUE ${state.playerScore}`, WIDTH * 0.38, 26);

    ctx.fillStyle = "#334155";
    ctx.fillText("-", WIDTH * 0.5, 26);

    ctx.fillStyle = "#991b1b";
    ctx.fillText(`${state.aiScore} RED`, WIDTH * 0.62, 26);

    if (state.goalBannerTimer > 0) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
      ctx.fillRect(WIDTH / 2 - 160, HEIGHT / 2 - 36, 320, 72);
      ctx.font = "bold 34px 'Segoe UI', sans-serif";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#f8fafc";
      ctx.fillText(state.lastScorer, WIDTH / 2, HEIGHT / 2);
    }
  }

  function render() {
    drawRink();
    drawPaddle(player);
    drawPaddle(ai);
    drawPuck();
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
