(() => {
  const copy = (value) => JSON.parse(JSON.stringify(value));
  const LIMIT = 500000;

  function json(value) {
    const text = JSON.stringify(value);
    if (text === undefined || new TextEncoder().encode(text).length > LIMIT) {
      throw new Error("Session data must be JSON and smaller than 500 KB.");
    }
    return JSON.parse(text);
  }

  function settings(input = {}) {
    const maxPlayers = Number(input.maxPlayers ?? 4);
    if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 8) {
      throw new Error("Player limit must be an integer from 2 to 8.");
    }
    return {
      name: String(input.name || "Multiplayer").trim().slice(0, 48) || "Multiplayer",
      isPublic: input.isPublic === true,
      maxPlayers
    };
  }

  function randomCode(length = 6) {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    return Array.from(crypto.getRandomValues(new Uint8Array(length)), (b) => alphabet[b % 32]).join("");
  }

  class Multiplayer {
    constructor({
      db,
      rtdb = null,
      auth,
      collection = "multiplayerRooms",
      storageKey = "rockchopper.multiplayer.v1",
      storage = globalThis.localStorage,
      protocol = 1,
      onChange = () => {},
      onError = () => {}
    }) {
      if ((!db && !rtdb) || !auth) {
        throw new Error("Pass your own Firebase DB and Firebase Auth instances.");
      }
      this.db = db;
      this.rtdb = rtdb;
      this.useFirestore = Boolean(db && typeof db.collection === "function");
      this.auth = auth;
      this.collection = collection;
      this.storageKey = storageKey;
      this.storage = storage;
      this.protocol = protocol;
      this.onChange = onChange;
      this.onError = onError;

      this.room = null;
      this.unsubscribe = null;
      this.heartbeatTimer = null;
    }

    get currentUser() {
      return this.auth.currentUser || null;
    }

    get isHost() {
      return Boolean(this.room && this.currentUser && this.room.hostUid === this.currentUser.uid);
    }

    _saveSession(code) {
      try {
        if (code) {
          this.storage?.setItem(this.storageKey, JSON.stringify({ code, protocol: this.protocol }));
        } else {
          this.storage?.removeItem(this.storageKey);
        }
      } catch (_) {}
    }

    _loadSession() {
      try {
        const raw = this.storage?.getItem(this.storageKey);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed && parsed.protocol === this.protocol ? parsed.code : null;
      } catch (_) {
        return null;
      }
    }

    _emit() {
      this.onChange(this.room ? copy(this.room) : null);
    }

    _fail(err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.onError(error);
      throw error;
    }

    _stopSync() {
      if (this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      if (typeof this.unsubscribe === "function") {
        this.unsubscribe();
        this.unsubscribe = null;
      }
    }

    async createRoom(rawSettings = {}, playerProfile = {}, initialWorld = {}) {
      try {
        const user = this.currentUser;
        if (!user) throw new Error("Log in with your Miner Account before creating a room.");

        const cfg = settings(rawSettings);
        const world = json(initialWorld);
        const member = json({
          uid: user.uid,
          joinedAt: Date.now(),
          lastSeen: Date.now(),
          ...playerProfile
        });

        await this.leaveRoom(true);

        let code = randomCode(6);
        if (this.useFirestore) {
          const colRef = this.db.collection(this.collection);
          for (let attempt = 0; attempt < 5; attempt++) {
            const snap = await colRef.doc(code).get();
            if (!snap.exists) break;
            code = randomCode(6);
          }
          const payload = {
            code,
            protocol: this.protocol,
            hostUid: user.uid,
            settings: cfg,
            world,
            members: { [user.uid]: member },
            createdAt: Date.now(),
            updatedAt: Date.now()
          };
          await colRef.doc(code).set(payload);
        } else {
          const rootRef = this.rtdb.ref(this.collection);
          for (let attempt = 0; attempt < 5; attempt++) {
            const snap = await rootRef.child(code).once("value");
            if (!snap.exists()) break;
            code = randomCode(6);
          }
          const payload = {
            code,
            protocol: this.protocol,
            hostUid: user.uid,
            settings: cfg,
            world,
            members: { [user.uid]: member },
            createdAt: Date.now(),
            updatedAt: Date.now()
          };
          await rootRef.child(code).set(payload);
        }

        this._saveSession(code);
        this._subscribeRoom(code, () => playerProfile);
        return code;
      } catch (err) {
        this._fail(err);
      }
    }

    async joinRoom(rawCode, playerProfile = {}, getProfileFn = null) {
      try {
        const user = this.currentUser;
        if (!user) throw new Error("Log in with your Miner Account before joining a room.");

        const code = String(rawCode || "").trim().toUpperCase();
        if (!/^[A-Z0-9]{4,8}$/.test(code)) {
          throw new Error("Enter a valid 6-character room code.");
        }

        await this.leaveRoom(true);

        const member = json({
          uid: user.uid,
          joinedAt: Date.now(),
          lastSeen: Date.now(),
          ...playerProfile
        });

        if (this.useFirestore) {
          const docRef = this.db.collection(this.collection).doc(code);
          await this.db.runTransaction(async (tx) => {
            const snap = await tx.get(docRef);
            if (!snap.exists) throw new Error(`Room ${code} does not exist.`);
            const data = snap.data();
            if (data.protocol !== this.protocol) throw new Error("Room version mismatch.");

            const members = data.members || {};
            const activeCount = Object.values(members).filter((m) => Date.now() - (m.lastSeen || 0) < 45000).length;
            const maxPlayers = data.settings?.maxPlayers || 4;
            if (!members[user.uid] && activeCount >= maxPlayers) {
              throw new Error(`Room ${code} is full (${activeCount}/${maxPlayers}).`);
            }

            tx.update(docRef, {
              [`members.${user.uid}`]: member,
              updatedAt: Date.now()
            });
          });
        } else {
          const roomRef = this.rtdb.ref(`${this.collection}/${code}`);
          const snap = await roomRef.once("value");
          if (!snap.exists()) throw new Error(`Room ${code} does not exist.`);
          const data = snap.val();
          if (data.protocol !== this.protocol) throw new Error("Room version mismatch.");

          const members = data.members || {};
          const activeCount = Object.values(members).filter((m) => Date.now() - (m.lastSeen || 0) < 45000).length;
          const maxPlayers = data.settings?.maxPlayers || 4;
          if (!members[user.uid] && activeCount >= maxPlayers) {
            throw new Error(`Room ${code} is full (${activeCount}/${maxPlayers}).`);
          }

          await roomRef.child(`members/${user.uid}`).set(member);
          await roomRef.update({ updatedAt: Date.now() });
        }

        this._saveSession(code);
        this._subscribeRoom(code, getProfileFn || (() => playerProfile));
        return code;
      } catch (err) {
        this._fail(err);
      }
    }

    _subscribeRoom(code, getProfileFn) {
      this._stopSync();
      const user = this.currentUser;

      if (this.useFirestore) {
        const docRef = this.db.collection(this.collection).doc(code);
        this.unsubscribe = docRef.onSnapshot(
          (snap) => {
            if (!snap.exists) {
              this._stopSync();
              this._saveSession(null);
              this.room = null;
              this._emit();
              return;
            }
            this.room = snap.data();
            this._emit();
          },
          (err) => this.onError(err)
        );

        this.heartbeatTimer = setInterval(() => {
          if (!this.currentUser || !this.room) return;
          const patch = json({
            uid: this.currentUser.uid,
            lastSeen: Date.now(),
            ...(typeof getProfileFn === "function" ? getProfileFn() : {})
          });
          docRef.update({ [`members.${this.currentUser.uid}`]: patch }).catch(() => {});
        }, 3500);
      } else {
        const roomRef = this.rtdb.ref(`${this.collection}/${code}`);
        if (user) {
          roomRef.child(`members/${user.uid}`).onDisconnect().remove();
        }
        const listener = roomRef.on(
          "value",
          (snap) => {
            if (!snap.exists()) {
              this._stopSync();
              this._saveSession(null);
              this.room = null;
              this._emit();
              return;
            }
            this.room = snap.val();
            this._emit();
          },
          (err) => this.onError(err)
        );
        this.unsubscribe = () => roomRef.off("value", listener);

        this.heartbeatTimer = setInterval(() => {
          if (!this.currentUser || !this.room) return;
          const patch = json({
            uid: this.currentUser.uid,
            lastSeen: Date.now(),
            ...(typeof getProfileFn === "function" ? getProfileFn() : {})
          });
          roomRef.child(`members/${this.currentUser.uid}`).update(patch).catch(() => {});
        }, 3500);
      }
    }

    async updateWorld(patch) {
      if (!this.room || !this.currentUser) return;
      const cleanPatch = json(patch);
      if (this.useFirestore) {
        await this.db.collection(this.collection).doc(this.room.code).update({
          world: cleanPatch,
          updatedAt: Date.now()
        });
      } else {
        await this.rtdb.ref(`${this.collection}/${this.room.code}`).update({
          world: cleanPatch,
          updatedAt: Date.now()
        });
      }
    }

    async leaveRoom(silent = false) {
      const activeRoom = this.room;
      const user = this.currentUser;
      this._stopSync();
      this._saveSession(null);
      this.room = null;
      if (!silent) this._emit();

      if (!activeRoom || !user) return;
      const code = activeRoom.code;

      try {
        if (this.useFirestore) {
          const docRef = this.db.collection(this.collection).doc(code);
          const snap = await docRef.get();
          if (!snap.exists) return;
          const members = snap.data().members || {};
          delete members[user.uid];
          if (Object.keys(members).length === 0) {
            await docRef.delete();
          } else {
            const nextHost = activeRoom.hostUid === user.uid ? Object.keys(members)[0] : activeRoom.hostUid;
            await docRef.update({ members, hostUid: nextHost, updatedAt: Date.now() });
          }
        } else {
          const roomRef = this.rtdb.ref(`${this.collection}/${code}`);
          await roomRef.child(`members/${user.uid}`).remove();
          const snap = await roomRef.child("members").once("value");
          if (!snap.exists() || snap.numChildren() === 0) {
            await roomRef.remove();
          } else if (activeRoom.hostUid === user.uid) {
            const remainingUids = Object.keys(snap.val() || {});
            if (remainingUids.length > 0) {
              await roomRef.child("hostUid").set(remainingUids[0]);
            }
          }
        }
      } catch (_) {}
    }

    async deleteRoom() {
      if (!this.room || !this.currentUser) return;
      if (this.room.hostUid !== this.currentUser.uid) {
        throw new Error("Only the room host can delete this room.");
      }
      const code = this.room.code;
      this._stopSync();
      this._saveSession(null);
      this.room = null;
      this._emit();

      if (this.useFirestore) {
        await this.db.collection(this.collection).doc(code).delete();
      } else {
        await this.rtdb.ref(`${this.collection}/${code}`).remove();
      }
    }

    async listPublicRooms() {
      if (!this.currentUser) return [];
      const now = Date.now();
      const results = [];

      if (this.useFirestore) {
        const snap = await this.db
          .collection(this.collection)
          .where("settings.isPublic", "==", true)
          .limit(20)
          .get();
        snap.forEach((doc) => {
          const data = doc.data();
          const activeMembers = Object.values(data.members || {}).filter((m) => now - (m.lastSeen || 0) < 45000);
          if (activeMembers.length > 0) {
            results.push({ ...data, activeCount: activeMembers.length });
          }
        });
      } else {
        const snap = await this.rtdb.ref(this.collection).limitToLast(30).once("value");
        snap.forEach((child) => {
          const data = child.val();
          if (!data || !data.settings?.isPublic) return;
          const activeMembers = Object.values(data.members || {}).filter((m) => now - (m.lastSeen || 0) < 45000);
          if (activeMembers.length > 0) {
            results.push({ ...data, activeCount: activeMembers.length });
          }
        });
      }

      return results;
    }

    async resumeSession(playerProfile = {}, getProfileFn = null) {
      const savedCode = this._loadSession();
      if (!savedCode || !this.currentUser) return null;
      try {
        return await this.joinRoom(savedCode, playerProfile, getProfileFn);
      } catch (_) {
        this._saveSession(null);
        return null;
      }
    }
  }

  window.Multiplayer = Multiplayer;

  // --- ROCK CHOPPER UI ADAPTER ---
  let mpClient = null;

  function getMinerProfile() {
    const auth = typeof firebase !== "undefined" && firebase.apps?.length ? firebase.auth() : null;
    const user = auth?.currentUser;
    const rawEmail = user?.email || "";
    const username = rawEmail.includes("@") ? rawEmail.split("@")[0] : "Miner";
    const minerClass = (document.getElementById("activeMinerBadge")?.textContent || "[NEIL]").replace(/[\[\]]/g, "");
    const zone = parseInt(document.getElementById("floorText")?.textContent || "1", 10) || 1;
    const level = parseInt(document.getElementById("rpgLevel")?.textContent || "1", 10) || 1;
    const gw = window.rockChopperGemWorkshop?.state;
    const tool =
      gw && gw.workshopLevel >= 1 && gw.activeTool === "nail"
        ? `Rusty Nail LV. ${gw.nailLevel}`
        : document.getElementById("equippedPickLabel")?.textContent || "Wood Pickaxe";

    return {
      username: username.toUpperCase(),
      minerClass,
      zone,
      level,
      tool
    };
  }

  function setMpStatus(msg, color = "#cbd5e1") {
    const el = document.getElementById("mpStatusMsg");
    if (el) {
      el.style.color = color;
      el.innerHTML = msg;
    }
  }

  function renderRoomUI(room) {
    const activeCard = document.getElementById("mpActiveRoomCard");
    const publicCard = document.getElementById("mpPublicRoomsCard");
    const leaveBtn = document.getElementById("mpLeaveRoomBtn");
    const deleteBtn = document.getElementById("mpDeleteRoomBtn");
    const createBtn = document.getElementById("mpCreateRoomBtn");
    const joinBtn = document.getElementById("mpJoinRoomBtn");
    const codeInput = document.getElementById("mpRoomCodeInput");
    const nameInput = document.getElementById("mpRoomNameInput");
    const maxSelect = document.getElementById("mpMaxPlayersSelect");
    const publicCheck = document.getElementById("mpIsPublicCheck");

    if (!room) {
      if (activeCard) activeCard.style.display = "none";
      if (publicCard) publicCard.style.display = "block";
      if (leaveBtn) leaveBtn.style.display = "none";
      if (deleteBtn) deleteBtn.style.display = "none";
      if (createBtn) createBtn.style.display = "inline-block";
      if (joinBtn) joinBtn.style.display = "inline-block";
      if (codeInput) codeInput.style.display = "inline-block";
      if (nameInput) nameInput.style.display = "inline-block";
      if (maxSelect) maxSelect.style.display = "inline-block";
      if (publicCheck?.parentElement) publicCheck.parentElement.style.display = "inline-flex";
      refreshPublicRoomsUI();
      return;
    }

    const myUid = mpClient?.currentUser?.uid;
    const isHost = Boolean(myUid && room.hostUid === myUid);
    const activeMembers = Object.values(room.members || {}).filter((m) => Date.now() - (m.lastSeen || 0) < 45000);
    const maxPlayers = room.settings?.maxPlayers || 4;
    const visibility = room.settings?.isPublic ? "Public" : "Private";

    if (activeCard) activeCard.style.display = "block";
    if (publicCard) publicCard.style.display = "none";
    if (leaveBtn) leaveBtn.style.display = "inline-block";
    if (deleteBtn) deleteBtn.style.display = isHost ? "inline-block" : "none";
    if (createBtn) createBtn.style.display = "none";
    if (joinBtn) joinBtn.style.display = "none";
    if (codeInput) codeInput.style.display = "none";
    if (nameInput) nameInput.style.display = "none";
    if (maxSelect) maxSelect.style.display = "none";
    if (publicCheck?.parentElement) publicCheck.parentElement.style.display = "none";

    const nameLabel = document.getElementById("mpCurrentRoomName");
    const metaLabel = document.getElementById("mpCurrentRoomMeta");
    const codeLabel = document.getElementById("mpCurrentRoomCode");
    if (nameLabel) nameLabel.textContent = room.settings?.name || "Multiplayer";
    if (metaLabel) metaLabel.textContent = `(${visibility} • ${activeMembers.length}/${maxPlayers} Players)`;
    if (codeLabel) codeLabel.textContent = room.code;

    const body = document.getElementById("mpPlayersBody");
    if (!body) return;

    if (!activeMembers.length) {
      body.innerHTML = `<tr><td colspan="5" style="padding:10px; color:#9ca3af;">Waiting for miners...</td></tr>`;
      return;
    }

    body.innerHTML = activeMembers
      .map((m) => {
        const isYou = myUid && m.uid === myUid;
        const memberIsHost = room.hostUid === m.uid;
        return `
          <tr style="border-bottom:1px solid #2b3d32; ${isYou ? "background:#14261c; font-weight:900;" : ""}">
            <td style="padding:8px; color:#4ade80;">
              [${m.username || "MINER"}] ${memberIsHost ? '<span style="color:#fbbf24;">[HOST]</span>' : ""} ${isYou ? "(YOU)" : ""}
            </td>
            <td style="padding:8px; color:#fde68a;">${m.minerClass || "NEIL"}</td>
            <td style="padding:8px;">Zone ${m.zone || 1}</td>
            <td style="padding:8px;">LV.${m.level || 1}</td>
            <td style="padding:8px; color:#38bdf8;">${m.tool || "Pickaxe"}</td>
          </tr>
        `;
      })
      .join("");
  }

  async function refreshPublicRoomsUI() {
    const listEl = document.getElementById("mpPublicRoomsList");
    if (!listEl) return;
    if (!mpClient || !mpClient.currentUser) {
      listEl.innerHTML = "Log in on the Leaderboard tab to browse public rooms.";
      return;
    }

    try {
      const rooms = await mpClient.listPublicRooms();
      if (!rooms.length) {
        listEl.innerHTML = "No public rooms open right now. Create one above!";
        return;
      }
      listEl.innerHTML = rooms
        .map(
          (r) => `
          <div style="background:#0c120e; border:2px solid #34493b; padding:8px; display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div>
              <div style="font-weight:900; color:#fde68a;">${r.settings?.name || "Multiplayer"}</div>
              <div style="font-size:11px; color:#9ca3af;">Code: <b style="color:#4ade80;">${r.code}</b> • ${r.activeCount}/${r.settings?.maxPlayers || 4} Miners</div>
            </div>
            <button class="mini-btn" data-join-code="${r.code}">JOIN</button>
          </div>
        `
        )
        .join("");

      listEl.querySelectorAll("button[data-join-code]").forEach((btn) => {
        btn.addEventListener("click", async () => {
          const code = btn.getAttribute("data-join-code");
          await mpClient.joinRoom(code, getMinerProfile(), getMinerProfile);
          setMpStatus(`Joined public room <b style="color:#4ade80;">${code}</b>!`, "#4ade80");
        });
      });
    } catch (_) {
      listEl.innerHTML = "Unable to load public rooms right now.";
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    if (typeof window.firebase === "undefined" || !firebase.apps?.length) return;

    const auth = firebase.auth();
    const firestore = typeof firebase.firestore === "function" ? firebase.firestore() : null;
    const rtdb = typeof firebase.database === "function" ? firebase.database() : null;

    mpClient = new Multiplayer({
      db: firestore,
      rtdb,
      auth,
      collection: "multiplayerRooms",
      storageKey: "rockchopper.multiplayer.v1",
      protocol: 1,
      onChange: (room) => {
        renderRoomUI(room);
        if (!room && auth.currentUser) {
          setMpStatus("Room closed or left. Create a new room or join an open one below!", "#9ca3af");
        }
      },
      onError: (err) => {
        setMpStatus(err.message || "Multiplayer connection error.", "#f87171");
      }
    });

    window.rockChopperMultiplayer = mpClient;

    document.getElementById("mpCreateRoomBtn")?.addEventListener("click", async () => {
      const name = document.getElementById("mpRoomNameInput")?.value || "Smashcenter Quarry";
      const maxPlayers = parseInt(document.getElementById("mpMaxPlayersSelect")?.value || "4", 10);
      const isPublic = Boolean(document.getElementById("mpIsPublicCheck")?.checked);
      const code = await mpClient.createRoom(
        { name, maxPlayers, isPublic },
        getMinerProfile(),
        { zone: parseInt(document.getElementById("floorText")?.textContent || "1", 10) || 1 }
      );
      if (code) {
        setMpStatus(`Created room <b style="color:#4ade80;">${code}</b>! You are the <b>Host</b>.`, "#4ade80");
      }
    });

    document.getElementById("mpJoinRoomBtn")?.addEventListener("click", async () => {
      const code = document.getElementById("mpRoomCodeInput")?.value || "";
      const joined = await mpClient.joinRoom(code, getMinerProfile(), getMinerProfile);
      if (joined) {
        setMpStatus(`Connected to room <b style="color:#4ade80;">${joined}</b>!`, "#4ade80");
      }
    });

    document.getElementById("mpRefreshRoomsBtn")?.addEventListener("click", refreshPublicRoomsUI);
    document.getElementById("mpLeaveRoomBtn")?.addEventListener("click", () => mpClient.leaveRoom());
    document.getElementById("mpDeleteRoomBtn")?.addEventListener("click", async () => {
      const oldCode = mpClient.room?.code;
      await mpClient.deleteRoom();
      if (oldCode) {
        setMpStatus(`Deleted room <b style="color:#f87171;">${oldCode}</b> for all players.`, "#f87171");
      }
    });

    document.getElementById("mpCopyCodeBtn")?.addEventListener("click", () => {
      const code = mpClient.room?.code;
      if (!code) return;
      navigator.clipboard?.writeText(code).catch(() => {});
      setMpStatus(`Copied room code <b style="color:#4ade80;">${code}</b> to clipboard!`, "#38bdf8");
    });

    auth.onAuthStateChanged(async (user) => {
      if (user) {
        const name = (user.email || "Miner").split("@")[0].toUpperCase();
        setMpStatus(`Signed in as <b style="color:#4ade80;">[${name}]</b>. Create a room, join by code, or pick a public room!`, "#cbd5e1");
        const resumed = await mpClient.resumeSession(getMinerProfile(), getMinerProfile);
        if (!resumed) {
          refreshPublicRoomsUI();
        }
      } else {
        await mpClient.leaveRoom(true);
        renderRoomUI(null);
        setMpStatus("Log in on the Leaderboard tab first to create or join a Multiplayer Room!", "#fbbf24");
      }
    });
  });
})();
