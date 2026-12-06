(() => {
  const game = document.getElementById("rock-chopper-game");
  if (!game) return;

  let auth = null;
  let db = null;
  let currentUser = null;
  let activeRoomCode = null;
  let posRef = null;
  let roomPlayersRef = null;
  const remotePlayers = {};

  function initFirebase() {
    if (window.firebase && window.firebase.apps && window.firebase.apps.length > 0) {
      auth = firebase.auth();
      db = firebase.database();
      auth.onAuthStateChanged((user) => {
        currentUser = user;
        if (!user) detachPresence();
      });
    } else {
      setTimeout(initFirebase, 400);
    }
  }
  initFirebase();

  function getActiveRoomCodeFromDOM() {
    const card = game.querySelector("#mpActiveRoomCard");
    const codeEl = game.querySelector("#mpCurrentRoomCode");
    if (!card || card.style.display === "none") return null;
    const code = codeEl ? codeEl.textContent.trim().toUpperCase() : "";
    return code && code !== "------" ? code : null;
  }

  function detachPresence() {
    if (posRef) {
      posRef.remove().catch(() => {});
      posRef = null;
    }
    if (roomPlayersRef) {
      roomPlayersRef.off();
      roomPlayersRef = null;
    }
    activeRoomCode = null;
    for (const k of Object.keys(remotePlayers)) delete remotePlayers[k];
  }

  function attachToRoom(code) {
    if (!db || !currentUser || activeRoomCode === code) return;
    detachPresence();
    activeRoomCode = code;

    roomPlayersRef = db.ref(`multiplayerRooms/${code}/livePositions`);
    posRef = roomPlayersRef.child(currentUser.uid);
    posRef.onDisconnect().remove();

    roomPlayersRef.on("value", (snap) => {
      const data = snap.val() || {};
      for (const k of Object.keys(remotePlayers)) {
        if (!data[k]) delete remotePlayers[k];
      }
      for (const [uid, pData] of Object.entries(data)) {
        if (uid === currentUser.uid) continue;
        if (!remotePlayers[uid]) {
          remotePlayers[uid] = { ...pData, renderX: pData.x, renderY: pData.y };
        } else {
          Object.assign(remotePlayers[uid], pData);
        }
      }
    });
  }

  setInterval(() => {
    const code = getActiveRoomCodeFromDOM();
    if (!code || !currentUser || !db) {
      if (activeRoomCode) detachPresence();
      return;
    }
    if (activeRoomCode !== code) {
      attachToRoom(code);
    }

    const live = window.RockChopperLive;
    if (!live || !live.state || !live.state.started || !posRef) return;

    const st = live.state;
    const displayName =
      (currentUser.displayName && currentUser.displayName.trim()) ||
      (currentUser.email ? currentUser.email.split("@")[0] : "Miner");

    posRef
      .set({
        uid: currentUser.uid,
        name: displayName,
        selectedChar: st.selectedChar,
        goldenNeil: typeof live.isDiggy2Active === "function" ? live.isDiggy2Active() : false,
        pickTier: st.pickTier,
        zone: st.floor,
        parkourMaster: Boolean(st.parkourMaster),
        x: Math.round(st.player.x),
        y: Math.round(st.player.y),
        dirX: Number(st.player.dirX.toFixed(2)),
        dirY: Number(st.player.dirY.toFixed(2)),
        swinging: st.player.swingTimer > 0,
        updatedAt: Date.now()
      })
      .catch(() => {});
  }, 110);

  window.renderMultiplayerAvatars = function (ctx, camX, camY) {
    const live = window.RockChopperLive;
    if (!live || !live.state || !activeRoomCode) return;

    const now = Date.now();
    const myZone = live.state.floor;

    ctx.save();
    ctx.translate(-camX, -camY);

    for (const [uid, rp] of Object.entries(remotePlayers)) {
      if (now - (rp.updatedAt || 0) > 15000) continue;
      if ((rp.zone || 1) !== myZone) continue;

      rp.renderX += (rp.x - rp.renderX) * 0.28;
      rp.renderY += (rp.y - rp.renderY) * 0.28;

      const rx = Math.round(rp.renderX);
      const ry = Math.round(rp.renderY);

      if (rp.goldenNeil && typeof live.drawDiggy2 === "function") {
        const orbitAngle = now * 0.004;
        live.drawDiggy2(ctx, rx + Math.cos(orbitAngle) * 32, ry + Math.sin(orbitAngle) * 24);
      }

      ctx.save();
      ctx.translate(rx, ry);

      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(-12, 11, 24, 6);

      const spriteId = rp.goldenNeil ? "neil_gold" : rp.selectedChar || "neil";
      live.drawPixelSprite(ctx, spriteId, 0, 0, 2.4);

      const baseAng = Math.atan2(rp.dirY || 0, rp.dirX || 1);
      const swingOffset = rp.swinging ? Math.sin(now * 0.04) * 1.1 - 0.4 : -0.35;
      ctx.save();
      ctx.rotate(baseAng + swingOffset);
      ctx.fillStyle = "#78350f";
      ctx.fillRect(10, -2, 16, 4);
      ctx.fillStyle = rp.goldenNeil ? "#facc15" : "#38bdf8";
      ctx.fillRect(22, -10, 5, 20);
      ctx.restore();

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 10px 'Courier New', monospace";
      const label = (rp.name || "PLAYER").toUpperCase();

      if (rp.parkourMaster) {
        live.drawPixelSprite(ctx, "badge_star", -46, -34, 1.4);
        ctx.fillStyle = "#090d0a";
        ctx.fillText("PARKOUR MASTER", 7, -33);
        ctx.fillStyle = "#fde68a";
        ctx.fillText("PARKOUR MASTER", 6, -34);
      }

      ctx.fillStyle = "#090d0a";
      ctx.fillText(label, 1, -21);
      ctx.fillStyle = rp.goldenNeil ? "#facc15" : "#4ade80";
      ctx.fillText(label, 0, -22);

      ctx.restore();
    }

    ctx.restore();
  };
})();
