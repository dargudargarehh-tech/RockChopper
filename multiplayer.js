(() => {
  const mpState = {
    roomCode: null,
    roomRef: null,
    playerRef: null,
    heartbeatTimer: null,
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
    const createBtn = document.getElementById("mpCreateRoomBtn");
    const joinBtn = document.getElementById("mpJoinRoomBtn");
    const codeInput = document.getElementById("mpRoomCodeInput");

    if (!mpState.roomCode) {
      if (card) card.style.display = "none";
      if (leaveBtn) leaveBtn.style.display = "none";
      if (createBtn) createBtn.style.display = "inline-block";
      if (joinBtn) joinBtn.style.display = "inline-block";
      if (codeInput) codeInput.style.display = "inline-block";
      return;
    }

    if (card) card.style.display = "block";
    if (codeLabel) codeLabel.textContent = mpState.roomCode;
    if (leaveBtn) leaveBtn.style.display = "inline-block";
    if (createBtn) createBtn.style.display = "none";
    if (joinBtn) joinBtn.style.display = "none";
    if (codeInput) codeInput.style.display = "none";

    if (!body) return;
    const fb = getFirebase();
    const myUid = fb?.user?.uid;
    const list = Object.values(mpState.members || {}).filter((m) => Date.now() - (m.lastSeen || 0) < 45000);

    if (!list.length) {
      body.innerHTML = `<tr><td colspan="5" style="padding:10px; color:#9ca3af;">Waiting for miners...</td></tr>`;
      return;
    }

    body.innerHTML = list
      .map((m) => {
        const isYou = myUid && m.uid === myUid;
        return `
          <tr style="border-bottom:1px solid #2b3d32; ${isYou ? "background:#14261c; font-weight:900;" : ""}">
            <td style="padding:8px; color:#4ade80;">[${m.username}] ${isYou ? "(YOU)" : ""}</td>
            <td style="padding:8px; color:#fde68a;">${m.minerClass}</td>
            <td style="padding:8px;">Zone ${m.zone}</td>
            <td style="padding:8px;">LV.${m.level}</td>
            <td style="padding:8px; color:#38bdf8;">${m.tool}</td>
          </tr>
        `;
      })
      .join("");
  }

  function leaveCurrentRoom() {
    if (mpState.heartbeatTimer) {
      clearInterval(mpState.heartbeatTimer);
      mpState.heartbeatTimer = null;
    }
    if (mpState.playerRef) {
      mpState.playerRef.remove().catch(() => {});
      mpState.playerRef = null;
    }
    if (mpState.roomRef) {
      mpState.roomRef.off();
      mpState.roomRef = null;
    }
    const oldCode = mpState.roomCode;
    mpState.roomCode = null;
    mpState.members = {};
    renderRoomRoster();
    if (oldCode) {
      setMpStatus(`Left room <b>${oldCode}</b>. Create a new room or enter a code to join.`, "#9ca3af");
    }
  }

  function joinRoomByCode(rawCode) {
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

    leaveCurrentRoom();

    mpState.roomCode = code;
    mpState.roomRef = fb.db.ref(`rooms/${code}/players`);
    mpState.playerRef = mpState.roomRef.child(fb.user.uid);

    const initialData = getLocalMinerSnapshot();
    mpState.playerRef.onDisconnect().remove();
    mpState.playerRef.set(initialData);

    mpState.roomRef.on("value", (snap) => {
      mpState.members = snap.val() || {};
      renderRoomRoster();
    });

    mpState.heartbeatTimer = setInterval(() => {
      if (mpState.playerRef) {
        mpState.playerRef.update(getLocalMinerSnapshot()).catch(() => {});
      }
    }, 3000);

    setMpStatus(`Connected to Multiplayer Room <b style="color:#4ade80;">${code}</b>! Share this code with friends using their Miner Accounts.`, "#4ade80");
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

    const createBtn = document.getElementById("mpCreateRoomBtn");
    if (createBtn) {
      createBtn.addEventListener("click", () => {
        const fb = getFirebase();
        if (!fb || !fb.user) {
          setMpStatus("Please <b>Log In</b> or <b>Create an Account</b> on the Leaderboard tab before creating a room!", "#f87171");
          return;
        }
        joinRoomByCode(generateRoomCode());
      });
    }

    const joinBtn = document.getElementById("mpJoinRoomBtn");
    if (joinBtn) {
      joinBtn.addEventListener("click", () => {
        const val = document.getElementById("mpRoomCodeInput")?.value || "";
        joinRoomByCode(val);
      });
    }

    const leaveBtn = document.getElementById("mpLeaveRoomBtn");
    if (leaveBtn) {
      leaveBtn.addEventListener("click", leaveCurrentRoom);
    }

    const copyBtn = document.getElementById("mpCopyCodeBtn");
    if (copyBtn) {
      copyBtn.addEventListener("click", () => {
        if (!mpState.roomCode) return;
        navigator.clipboard?.writeText(mpState.roomCode).catch(() => {});
        setMpStatus(`Copied Room Code <b style="color:#4ade80;">${mpState.roomCode}</b> to clipboard!`, "#38bdf8");
      });
    }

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
    createRoom: () => joinRoomByCode(generateRoomCode()),
    joinRoom: joinRoomByCode,
    leaveRoom: leaveCurrentRoom
  };
})();
