(() => {
  const SYNC_INTERVAL_MS = 90;
  const remotePlayers = Object.create(null); // uid -> { x, y, targetX, targetY, tag, charClass, tool, zone, lastSeen }
  let activeRoomCode = null;
  let roomPlayersRef = null;
  let lastSentPayload = "";
  let lastSyncTime = 0;

  // Fallback local position tracker if script.js keeps player coords inside its closure
  const fallbackPos = { x: 400, y: 270, facing: 1, swinging: 0 };
  const keysHeld = Object.create(null);

  const CLASS_COLORS = {
    neil:   { body: "#38bdf8", hat: "#fbbf24", trim: "#0284c7" },
    xavier: { body: "#f87171", hat: "#94a3b8", trim: "#b91c1c" },
    carter: { body: "#4ade80", hat: "#fde047", trim: "#15803d" }
  };

  function getFirebase() {
    if (typeof window.firebase === "undefined" || !firebase.apps || !firebase.apps.length) return null;
    try {
      const auth = firebase.auth();
      const db = firebase.database();
      return auth.currentUser ? { auth, db, user: auth.currentUser } : null;
    } catch (_) {
      return null;
    }
  }

  function getLocalPlayerState() {
    // Prefer global player object if script.js exposes one, otherwise use fallback tracker
    const p = window.player || window.quarryPlayer || null;
    const x = p && typeof p.x === "number" ? Math.round(p.x) : Math.round(fallbackPos.x);
    const y = p && typeof p.y === "number" ? Math.round(p.y) : Math.round(fallbackPos.y);
    const facing = p && typeof p.facing === "number" ? p.facing : fallbackPos.facing;

    const badgeText = document.getElementById("activeMinerBadge")?.textContent || "[NEIL]";
    const rawTag = badgeText.trim();
    const selectedChar = document.querySelector(".char-card.selected")?.dataset?.char || "neil";
    const zone = parseInt(document.getElementById("floorText")?.textContent || "1", 10) || 1;
    const tool = window.equippedQuarryTool === "nail" ? "nail" : "pickaxe";

    return {
      x,
      y,
      facing,
      tag: rawTag,
      charClass: selectedChar.toLowerCase(),
      zone,
      tool,
      swinging: fallbackPos.swinging > 0,
      updatedAt: Date.now()
    };
  }

  function updateFallbackMovement(dt) {
    if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
    const speed = 185 * dt;
    if (keysHeld["KeyW"] || keysHeld["ArrowUp"]) fallbackPos.y -= speed;
    if (keysHeld["KeyS"] || keysHeld["ArrowDown"]) fallbackPos.y += speed;
    if (keysHeld["KeyA"] || keysHeld["ArrowLeft"]) {
      fallbackPos.x -= speed;
      fallbackPos.facing = -1;
    }
    if (keysHeld["KeyD"] || keysHeld["ArrowRight"]) {
      fallbackPos.x += speed;
      fallbackPos.facing = 1;
    }
    fallbackPos.x = Math.max(24, Math.min(776, fallbackPos.x));
    fallbackPos.y = Math.max(24, Math.min(516, fallbackPos.y));
    if (fallbackPos.swinging > 0) fallbackPos.swinging = Math.max(0, fallbackPos.swinging - dt);
  }

  function detachRoomListener() {
    if (roomPlayersRef) {
      roomPlayersRef.off();
      roomPlayersRef = null;
    }
    for (const k of Object.keys(remotePlayers)) {
      delete remotePlayers[k];
    }
    activeRoomCode = null;
  }

  function attachToRoom(roomCode) {
    const fb = getFirebase();
    if (!fb || !roomCode || roomCode === "------") {
      detachRoomListener();
      return;
    }
    if (activeRoomCode === roomCode && roomPlayersRef) return;

    detachRoomListener();
    activeRoomCode = roomCode;
    const myUid = fb.user.uid;

    roomPlayersRef = fb.db.ref(`multiplayerRooms/${roomCode}/players`);
    roomPlayersRef.on("value", (snap) => {
      const all = snap.val() || {};
      const seenUids = new Set();

      Object.keys(all).forEach((uid) => {
        if (uid === myUid) return;
        const data = all[uid];
        if (!data || typeof data.x !== "number" || typeof data.y !== "number") return;

        seenUids.add(uid);
        if (!remotePlayers[uid]) {
          remotePlayers[uid] = {
            x: data.x,
            y: data.y,
            targetX: data.x,
            targetY: data.y,
            facing: data.facing || 1,
            tag: data.tag || data.minerTag || "[MINER]",
            charClass: data.charClass || "neil",
            tool: data.tool || "pickaxe",
            zone: data.zone || 1,
            swinging: Boolean(data.swinging),
            swingTimer: 0
          };
        } else {
          const rp = remotePlayers[uid];
          rp.targetX = data.x;
          rp.targetY = data.y;
          rp.facing = data.facing || rp.facing;
          rp.tag = data.tag || data.minerTag || rp.tag;
          rp.charClass = data.charClass || rp.charClass;
          rp.tool = data.tool || rp.tool;
          rp.zone = data.zone || rp.zone;
          if (data.swinging) rp.swingTimer = 0.22;
        }
      });

      Object.keys(remotePlayers).forEach((uid) => {
        if (!seenUids.has(uid)) delete remotePlayers[uid];
      });
    });
  }

  function checkActiveRoomFromDom() {
    const card = document.getElementById("mpActiveRoomCard");
    const codeEl = document.getElementById("mpCurrentRoomCode");
    const isVisible = card && card.style.display !== "none";
    const code = codeEl ? codeEl.textContent.trim().toUpperCase() : "";

    if (isVisible && code && code !== "------") {
      attachToRoom(code);
    } else if (activeRoomCode) {
      detachRoomListener();
    }
  }

  function syncLocalPositionToFirebase(now) {
    if (!activeRoomCode || now - lastSyncTime < SYNC_INTERVAL_MS) return;
    const fb = getFirebase();
    if (!fb) return;

    const state = getLocalPlayerState();
    const fingerprint = `${state.x},${state.y},${state.facing},${state.tool},${state.zone},${state.swinging}`;
    if (fingerprint === lastSentPayload && now - lastSyncTime < 1500) return;

    lastSentPayload = fingerprint;
    lastSyncTime = now;

    fb.db
      .ref(`multiplayerRooms/${activeRoomCode}/players/${fb.user.uid}`)
      .update(state)
      .catch(() => {});
  }

  function drawPixelAvatar(ctx, rp) {
    const palette = CLASS_COLORS[rp.charClass] || CLASS_COLORS.neil;
    const x = Math.round(rp.x);
    const y = Math.round(rp.y);

    ctx.save();

    // Ground shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.beginPath();
    ctx.ellipse(x, y + 16, 12, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Boots
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(x - 8, y + 10, 6, 5);
    ctx.fillRect(x + 2, y + 10, 6, 5);

    // Torso
    ctx.fillStyle = palette.body;
    ctx.fillRect(x - 9, y - 4, 18, 14);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 9, y - 4, 18, 14);

    // Head
    ctx.fillStyle = "#fde68a";
    ctx.fillRect(x - 7, y - 16, 14, 12);
    ctx.strokeRect(x - 7, y - 16, 14, 12);

    // Miner Helmet + Headlamp
    ctx.fillStyle = palette.hat;
    ctx.fillRect(x - 8, y - 20, 16, 6);
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(rp.facing >= 0 ? x + 3 : x - 7, y - 19, 4, 3);

    // Eyes
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(rp.facing >= 0 ? x + 2 : x - 5, y - 12, 2, 3);

    // Equipped Tool (Pickaxe or Rusty Nail)
    ctx.save();
    ctx.translate(x + (rp.facing >= 0 ? 10 : -10), y + 2);
    const swingAngle = rp.swingTimer > 0 ? Math.sin(rp.swingTimer * 24) * 0.9 : 0;
    ctx.rotate((rp.facing >= 0 ? 1 : -1) * (0.35 + swingAngle));

    if (rp.tool === "nail") {
      ctx.fillStyle = "#b45309";
      ctx.fillRect(-2, -12, 4, 14);
      ctx.fillStyle = "#78716c";
      ctx.fillRect(-4, -14, 8, 3);
    } else {
      ctx.fillStyle = "#78350f";
      ctx.fillRect(-2, -12, 4, 15);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(-8, -14, 16, 4);
    }
    ctx.restore();

    // Floating Name Tag & Zone Pill
    const label = `${rp.tag} • Z${rp.zone}`;
    ctx.font = "bold 11px monospace";
    const textW = ctx.measureText(label).width;
    const pillW = textW + 10;

    ctx.fillStyle = "rgba(10, 14, 22, 0.85)";
    ctx.fillRect(x - pillW / 2, y - 38, pillW, 15);
    ctx.strokeStyle = palette.hat;
    ctx.lineWidth = 1;
    ctx.strokeRect(x - pillW / 2, y - 38, pillW, 15);

    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "center";
    ctx.fillText(label, x, y - 27);

    ctx.restore();
  }

  let lastFrameTime = performance.now();
  function renderLoop(now) {
    const dt = Math.min(0.1, (now - lastFrameTime) / 1000);
    lastFrameTime = now;

    checkActiveRoomFromDom();
    updateFallbackMovement(dt);
    syncLocalPositionToFirebase(now);

    const quarryVisible = document.getElementById("quarryTab")?.classList.contains("active");
    const canvas = document.getElementById("mineCanvas");

    if (quarryVisible && canvas && activeRoomCode) {
      const ctx = canvas.getContext("2d");
      if (ctx) {
        Object.values(remotePlayers).forEach((rp) => {
          rp.x += (rp.targetX - rp.x) * 0.25;
          rp.y += (rp.targetY - rp.y) * 0.25;
          if (rp.swingTimer > 0) rp.swingTimer = Math.max(0, rp.swingTimer - dt);
          drawPixelAvatar(ctx, rp);
        });
      }
    }

    requestAnimationFrame(renderLoop);
  }

  document.addEventListener("DOMContentLoaded", () => {
    window.addEventListener("keydown", (e) => {
      if (!e) return;
      keysHeld[e.code] = true;
      if (e.code === "Space") fallbackPos.swinging = 0.22;
    });

    window.addEventListener("keyup", (e) => {
      if (!e) return;
      keysHeld[e.code] = false;
    });

    const canvas = document.getElementById("mineCanvas");
    if (canvas) {
      canvas.addEventListener("mousedown", () => {
        fallbackPos.swinging = 0.22;
      });
    }

    requestAnimationFrame(renderLoop);
  });
})();
