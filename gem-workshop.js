(() => {
  const mpState = {
    roomCode: null,
    roomRootRef: null,
    playersRef: null,
    playerRef: null,
    heartbeatTimer: null,
    hostUid: null,
    members: {}
  };

  function getFirebase() {
    if (typeof window.firebase === "undefined" || !firebase.apps || !firebase.apps.length) {
      return null;
    }
    try {
      const auth = firebase.auth();
      const db = firebase.database();
      return { auth, db, user: auth.currentUser };
    } catch (_) {
      return null;
    }
  }

  function generateRoomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 5; i++) {
      code += chars[Math.floor(Math.random() * chars.length)];
    }
    return code;
  }

  function getLocalMinerSnapshot() {
    const fb = getFirebase();
    const user = fb?.user;
    const rawEmail = user?.email || "";
    const username = rawEmail.includes("@") ? rawEmail.split("@")[0] : "Miner";
    const minerClass = (document.getElementById("activeMinerBadge")?.textContent || "[NEIL]").replace(/[\[\]]/g, "");
    const zone = parseInt(document.getElementById("floorText")?.textContent || "1", 10) || 1;
    const level = parseInt(document.getElementById("rpgLevel")?.textContent || "1", 10) || 1;
    const gw = window.rockChopperGemWorkshop?.state;
    const toolLabel =
      gw && gw.workshopLevel >= 1 && gw.activeTool === "nail"
        ? `Rusty Nail LV. ${gw.nailLevel}`
        : document.getElementById("equippedPickLabel")?.textContent || "Wood Pickaxe";

    return {
      uid: user?.uid || "guest",
      username: username.toUpperCase(),
      minerClass,
      zone,
      level,
      tool: toolLabel,
      lastSeen: Date.now()
    };
  }

  function setMpStatus(msg, color = "#cbd5e1") {
    const el = document.getElementById("mpStatusMsg");
    if (el) {
      el.style.color = color;
      el.innerHTML = msg;
    }
  }

  function renderRoomRoster() {
    const body = document.getElementById("mpPlayersBody");
    const card = document.getElementById("mpActiveRoomCard");
    const codeLabel = document.getElementById("mpCurrentRoomCode");
    const leaveBtn = document.getElementById("mpLeaveRoomBtn");
    const deleteBtn = document.getElementById("mpDeleteRoomBtn");
    const createBtn = document.getElementById("mpCreateRoomBtn");
    const joinBtn = document.getElementById("mpJoinRoomBtn");
    const codeInput = document.getElementById("mpRoomCodeInput");

    if (!mpState.roomCode) {
      if (card) card.style.display = "none";
      if (leaveBtn) leaveBtn.style.display = "none";
      if (deleteBtn) deleteBtn.style.display = "none";
      if (createBtn) createBtn.style.display = "inline-block";
      if (joinBtn) joinBtn.style.display = "inline-block";
      if (codeInput) codeInput.style.display = "inline-block";
      return;
    }

    const fb = getFirebase();
    const myUid = fb?.user?.uid;
    const isHost = Boolean(myUid && mpState.hostUid && myUid === mpState.hostUid);

    if (card) card.style.display = "block";
    if (codeLabel) codeLabel.textContent = mpState.roomCode;
    if (leaveBtn) leaveBtn.style.display = "inline-block";
    if (deleteBtn) deleteBtn.style.display = isHost ? "inline-block" : "none";
    if (createBtn) createBtn.style.display = "none";
    if (joinBtn) joinBtn.style.display = "none";
    if (codeInput) codeInput.style.display = "none";

    if (!body) return;
    const list = Object.values(mpState.members || {}).filter((m) => Date.now() - (m.lastSeen || 0) < 45000);

    if (!list.length) {
      body.innerHTML = `<tr><td colspan="5" style="padding:10px; color:#9ca3af;">Waiting for miners...</td></tr>`;
      return;
    }

    body.innerHTML = list
      .map((m) => {
        const isYou = myUid && m.uid === myUid;
        const memberIsHost = mpState.hostUid && m.uid === mpState.hostUid;
        return `
          <tr style="border-bottom:1px solid #2b3d32; ${isYou ? "background:#14261c; font-weight:900;" : ""}">
            <td style="padding:8px; color:#4ade80;">
              [${m.username}] ${memberIsHost ? '<span style="color:#fbbf24;">[HOST]</span>' : ""} ${isYou ? "(YOU)" : ""}
            </td>
            <td style="padding:8px; color:#fde68a;">${m.minerClass}</td>
            <td style="padding:8px;">Zone ${m.zone}</td>
            <td style="padding:8px;">LV.${m.level}</td>
            <td style="padding:8px; color:#38bdf8;">${m.tool}</td>
          </tr>
        `;
      })
      .join("");
  }

  function cleanupLocalRoomSession() {
    if (mpState.heartbeatTimer) {
      clearInterval(mpState.heartbeatTimer);
      mpState.heartbeatTimer = null;
    }
    if (mpState.roomRootRef) {
      mpState.roomRootRef.off();
      mpState.roomRootRef = null;
    }
    mpState.playersRef = null;
    mpState.playerRef = null;
    mpState.roomCode = null;
    mpState.hostUid = null;
    mpState.members = {};
    renderRoomRoster();
  }

  async function leaveCurrentRoom() {
    const oldCode = mpState.roomCode;
    const pRef = mpState.playerRef;
    const rRef = mpState.roomRootRef;

    cleanupLocalRoomSession();

    if (pRef) {
      await pRef.remove().catch(() => {});
    }
    // If no players remain in the room, automatically remove the empty room
    if (rRef) {
      try {
        const snap = await rRef.child("players").once("value");
        if (!snap.exists() || snap.numChildren() === 0) {
          await rRef.remove();
        }
      } catch (_) {}
    }

    if (oldCode) {
      setMpStatus(`Left room <b>${oldCode}</b>. Create a new room or enter a code to join.`, "#9ca3af");
    }
  }

  async function deleteCurrentRoomAsHost() {
    const fb = getFirebase();
    if (!fb || !fb.user || !mpState.roomCode || !mpState.roomRootRef) return;

    if (fb.user.uid !== mpState.hostUid) {
      setMpStatus("Only the room host can delete this room.", "#f87171");
      return;
    }

    const oldCode = mpState.roomCode;
    const rRef = mpState.roomRootRef;

    cleanupLocalRoomSession();
    await rRef.remove().catch(() => {});
    setMpStatus(`Deleted room <b style="color:#f87171;">${oldCode}</b> for all players.`, "#f87171");
  }

  function connectToRoom(rawCode, isCreating = false) {
    const fb = getFirebase();
    if (!fb || !fb.user) {
      setMpStatus("Please <b>Log In</b> or <b>Create an Account</b> on the Leaderboard tab first!", "#f87171");
      return;
    }

    const code = (rawCode || "").trim().toUpperCase();
    if (code.length < 4) {
      setMpStatus("Enter a valid 5-character Room Code.", "#fbbf24");
      return;
    }

    cleanupLocalRoomSession();

    mpState.roomCode = code;
    mpState.roomRootRef = fb.db.ref(`rooms/${code}`);
    mpState.playersRef = mpState.roomRootRef.child("players");
    mpState.playerRef = mpState.playersRef.child(fb.user.uid);

    if (isCreating) {
      mpState.hostUid = fb.user.uid;
      mpState.roomRootRef.child("hostUid").set(fb.user.uid).catch(() => {});
    }

    const initialData = getLocalMinerSnapshot();
    mpState.playerRef.onDisconnect().remove();
    mpState.playerRef.set(initialData);

    mpState.roomRootRef.on("value", (snap) => {
      const roomData = snap.val();
      // If the host deleted the room while we were in it, exit cleanly
      if (!roomData) {
        if (mpState.roomCode === code) {
          cleanupLocalRoomSession();
          setMpStatus(`Room <b>${code}</b> was deleted by the host.`, "#fbbf24");
        }
        return;
      }

      mpState.hostUid = roomData.hostUid || mpState.hostUid;
      mpState.members = roomData.players || {};
      renderRoomRoster();
    });

    mpState.heartbeatTimer = setInterval(() => {
      if (mpState.playerRef) {
        mpState.playerRef.update(getLocalMinerSnapshot()).catch(() => {});
      }
    }, 3000);

    setMpStatus(
      `Connected to Multiplayer Room <b style="color:#4ade80;">${code}</b>! ${isCreating ? "You are the room <b>Host</b>." : "Share this code with friends."}`,
      "#4ade80"
    );
    renderRoomRoster();
  }

  document.addEventListener("DOMContentLoaded", () => {
    const mpTabBtn = document.querySelector('.tab-btn[data-tab="multiplayerTab"]');
    if (mpTabBtn) {
      mpTabBtn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
        mpTabBtn.classList.add("active");
        document.getElementById("multiplayerTab")?.classList.add("active");
        renderRoomRoster();
      });
    }

    document.getElementById("mpCreateRoomBtn")?.addEventListener("click", () => {
      const fb = getFirebase();
      if (!fb || !fb.user) {
        setMpStatus("Please <b>Log In</b> or <b>Create an Account</b> on the Leaderboard tab before creating a room!", "#f87171");
        return;
      }
      connectToRoom(generateRoomCode(), true);
    });

    document.getElementById("mpJoinRoomBtn")?.addEventListener("click", () => {
      const val = document.getElementById("mpRoomCodeInput")?.value || "";
      connectToRoom(val, false);
    });

    document.getElementById("mpLeaveRoomBtn")?.addEventListener("click", leaveCurrentRoom);
    document.getElementById("mpDeleteRoomBtn")?.addEventListener("click", deleteCurrentRoomAsHost);

    document.getElementById("mpCopyCodeBtn")?.addEventListener("click", () => {
      if (!mpState.roomCode) return;
      navigator.clipboard?.writeText(mpState.roomCode).catch(() => {});
      setMpStatus(`Copied Room Code <b style="color:#4ade80;">${mpState.roomCode}</b> to clipboard!`, "#38bdf8");
    });

    const fb = getFirebase();
    if (fb && fb.auth) {
      fb.auth.onAuthStateChanged((user) => {
        if (user) {
          const name = (user.email || "Miner").split("@")[0].toUpperCase();
          if (!mpState.roomCode) {
            setMpStatus(`Signed in as <b style="color:#4ade80;">[${name}]</b>. Click <b>Create Room</b> or enter a Room Code!`, "#cbd5e1");
          }
        } else {
          leaveCurrentRoom();
          setMpStatus("Log in on the Leaderboard tab first to create or join a Multiplayer Room!", "#fbbf24");
        }
      });
    }
  });

  window.rockChopperMultiplayer = {
    state: mpState,
    createRoom: () => connectToRoom(generateRoomCode(), true),
    joinRoom: (code) => connectToRoom(code, false),
    leaveRoom: leaveCurrentRoom,
    deleteRoom: deleteCurrentRoomAsHost
  };
})();
