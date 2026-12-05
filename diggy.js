(() => {
  const DIGGY_STORAGE_KEY = "rockChopperDiggyCompanion_v2";
  const CORE_SAVE_KEYS = ["rockChopperSave_v4", "rockChopperSave_v3", "rockChopperSave_v2", "rockChopperSave"];

  const DIGGY_PET = {
    id: "diggy_calcite",
    name: "Diggy",
    species: "Cloudy Calcite",
    rarity: "Starter",
    perk: "+15% Bonus Stone & Iron drops + Active Rock Assist",
    quote: "\"I'm Diggy! Small, cloudy, parallelogram-shaped, and ready to help you smash rocks!\""
  };

  const DIGGY_PIXEL_SVG = `
    <svg width="28" height="28" viewBox="0 0 16 16" shape-rendering="crispEdges" style="display:inline-block;vertical-align:middle;flex-shrink:0;">
      <rect x="5" y="3" width="8" height="1" fill="#94a3b8"/>
      <rect x="4" y="4" width="1" height="2" fill="#94a3b8"/>
      <rect x="13" y="4" width="1" height="2" fill="#94a3b8"/>
      <rect x="3" y="6" width="1" height="3" fill="#64748b"/>
      <rect x="12" y="6" width="1" height="3" fill="#64748b"/>
      <rect x="2" y="9" width="1" height="2" fill="#64748b"/>
      <rect x="11" y="9" width="1" height="2" fill="#64748b"/>
      <rect x="2" y="11" width="9" height="1" fill="#475569"/>
      <rect x="5" y="4" width="8" height="2" fill="#f8fafc"/>
      <rect x="4" y="6" width="8" height="3" fill="#e2e8f0"/>
      <rect x="3" y="9" width="8" height="2" fill="#cbd5e1"/>
      <rect x="6" y="4" width="4" height="1" fill="#ffffff"/>
      <rect x="5" y="6" width="2" height="1" fill="#ffffff"/>
      <rect x="9" y="7" width="2" height="1" fill="#94a3b8"/>
      <rect x="4" y="9" width="3" height="1" fill="#f1f5f9"/>
      <rect x="6" y="7" width="1" height="2" fill="#0f172a"/>
      <rect x="9" y="7" width="1" height="2" fill="#0f172a"/>
    </svg>
  `;

  const diggyState = {
    unlocked: true,
    equipped: true,
    greeted: false
  };

  // Virtual miner position tracker so Diggy follows you even when script.js keeps player private
  const tracker = {
    x: 400,
    y: 270,
    facingX: 1,
    facingY: 0,
    keys: Object.create(null),
    touchDir: null,
    dashTimer: 0,
    dashX: 0,
    dashY: 0
  };

  function loadDiggyState() {
    try {
      const raw = localStorage.getItem(DIGGY_STORAGE_KEY);
      if (raw) {
        Object.assign(diggyState, JSON.parse(raw));
      }
    } catch (_) {}
    diggyState.unlocked = true;
    saveDiggyState();
    injectDiggyIntoCoreSave();
  }

  function saveDiggyState() {
    try {
      localStorage.setItem(DIGGY_STORAGE_KEY, JSON.stringify(diggyState));
    } catch (_) {}
  }

  function injectDiggyIntoCoreSave() {
    for (const key of CORE_SAVE_KEYS) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const save = JSON.parse(raw);
        if (!save || typeof save !== "object") continue;

        let changed = false;
        if (Array.isArray(save.unlockedPets) && !save.unlockedPets.includes(DIGGY_PET.id)) {
          save.unlockedPets.push(DIGGY_PET.id);
          changed = true;
        }
        if (Array.isArray(save.ownedPets) && !save.ownedPets.includes(DIGGY_PET.id)) {
          save.ownedPets.push(DIGGY_PET.id);
          changed = true;
        }
        if (save.pets && typeof save.pets === "object" && !Array.isArray(save.pets) && !save.pets[DIGGY_PET.id]) {
          save.pets[DIGGY_PET.id] = true;
          changed = true;
        }
        if (diggyState.equipped && (!save.equippedPet || save.equippedPet === "none")) {
          save.equippedPet = DIGGY_PET.id;
          changed = true;
        } else if (!diggyState.equipped && save.equippedPet === DIGGY_PET.id) {
          save.equippedPet = "none";
          changed = true;
        }

        if (changed) {
          localStorage.setItem(key, JSON.stringify(save));
        }
        break;
      } catch (_) {}
    }
  }

  function logToQuarry(msg, color = "#e2e8f0") {
    const log = document.getElementById("combatLog");
    if (!log) return;
    const line = document.createElement("div");
    line.style.color = color;
    line.style.fontWeight = "900";
    line.style.marginTop = "3px";
    line.textContent = msg;
    log.prepend(line);
  }

  function logDiggyGreeting() {
    if (diggyState.greeted) return;
    diggyState.greeted = true;
    saveDiggyState();
    logToQuarry("[*] Diggy (Cloudy Calcite) is hopping beside you! (+15% Stone & Iron perk active)", "#e2e8f0");
  }

  function syncDiggyLabels() {
    const sidePet = document.getElementById("sidePetLabel");
    const tabPet = document.getElementById("equippedPetName");

    if (diggyState.equipped) {
      if (sidePet && (sidePet.textContent === "None" || sidePet.textContent.includes("Diggy"))) {
        sidePet.innerHTML = `<span style="color:#e2e8f0;">Diggy (Calcite)</span>`;
      }
      if (tabPet && (tabPet.textContent === "None" || tabPet.textContent.includes("Diggy"))) {
        tabPet.innerHTML = `<span style="color:#e2e8f0;">Diggy (Cloudy Calcite)</span>`;
      }
    } else {
      if (sidePet && sidePet.textContent.includes("Diggy")) {
        sidePet.textContent = "None";
      }
      if (tabPet && tabPet.textContent.includes("Diggy")) {
        tabPet.textContent = "None";
      }
    }
  }

  function triggerDiggyRockAssist() {
    if (!diggyState.equipped) return;
    const quarryActive = document.getElementById("quarryTab")?.classList.contains("active");
    if (!quarryActive) return;

    // Dash Diggy forward toward the rock you're swinging at
    tracker.dashTimer = 14;
    tracker.dashX = tracker.x + tracker.facingX * 26;
    tracker.dashY = tracker.y + tracker.facingY * 26;

    // 15% chance to chip off a bonus Stone or Iron when near a target
    const targetText = document.getElementById("targetRockInfo")?.textContent || "";
    const nearTarget = targetText && !targetText.toLowerCase().includes("walk near");
    if (nearTarget && Math.random() < 0.15) {
      const giveIron = Math.random() < 0.35;
      const elId = giveIron ? "invIron" : "invStone";
      const el = document.getElementById(elId);
      if (el) {
        const next = (parseInt(el.textContent || "0", 10) || 0) + 1;
        el.textContent = String(next);
        logToQuarry(`[+] Diggy chipped +1 bonus ${giveIron ? "Iron" : "Stone"}!`, "#cbd5e1");
      }
    }
  }

  function renderDiggyRosterCard() {
    const grid = document.getElementById("petRosterGrid");
    if (!grid) return;

    let card = document.getElementById("diggyStarterPetCard");
    if (!card) {
      card = document.createElement("div");
      card.className = "shop-item";
      card.id = "diggyStarterPetCard";
      card.style.borderColor = "#cbd5e1";
      grid.prepend(card);
    } else if (grid.firstElementChild !== card) {
      grid.prepend(card);
    }

    card.innerHTML = `
      <div style="display:flex; gap:10px; align-items:flex-start;">
        <div style="background:#0c120e; border:2px solid #94a3b8; padding:8px;">
          ${DIGGY_PIXEL_SVG}
        </div>
        <div>
          <div style="font-weight:900; font-size:15px; color:#f8fafc;">
            DIGGY <span style="font-size:11px; color:#4ade80;">[OBTAINED • STARTER]</span>
          </div>
          <div style="font-size:12px; color:#cbd5e1; margin-top:3px;">
            <b>Form:</b> Tiny, cloudy parallelogram piece of calcite<br>
            <b>Bonus:</b> ${DIGGY_PET.perk}<br>
            <i style="color:#94a3b8;">${DIGGY_PET.quote}</i>
          </div>
        </div>
      </div>
      <button class="mini-btn ${diggyState.equipped ? "" : "secondary"}" id="toggleDiggyBtn">
        ${diggyState.equipped ? "EQUIPPED (CLICK TO UNEQUIP)" : "EQUIP DIGGY"}
      </button>
    `;

    const btn = document.getElementById("toggleDiggyBtn");
    if (btn) {
      btn.onclick = () => {
        diggyState.equipped = !diggyState.equipped;
        saveDiggyState();
        injectDiggyIntoCoreSave();
        syncDiggyLabels();
        renderDiggyRosterCard();
        logToQuarry(
          diggyState.equipped ? "[*] Diggy hopped out to follow you!" : "[*] Diggy returned to the Pet Pen.",
          "#cbd5e1"
        );
      };
    }
  }

  function installInputTracking() {
    window.addEventListener("keydown", (e) => {
      if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
      const k = e.key.toLowerCase();
      tracker.keys[k] = true;
      if (e.code === "Space") {
        triggerDiggyRockAssist();
      }
    });

    window.addEventListener("keyup", (e) => {
      tracker.keys[e.key.toLowerCase()] = false;
    });

    document.querySelectorAll(".dpad-btn").forEach((btn) => {
      const dir = btn.getAttribute("data-dir");
      const start = () => { tracker.touchDir = dir; };
      const stop = () => { if (tracker.touchDir === dir) tracker.touchDir = null; };
      btn.addEventListener("mousedown", start);
      btn.addEventListener("touchstart", start, { passive: true });
      btn.addEventListener("mouseup", stop);
      btn.addEventListener("mouseleave", stop);
      btn.addEventListener("touchend", stop);
    });

    document.getElementById("mineCanvas")?.addEventListener("mousedown", (e) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const clickX = ((e.clientX - rect.left) / rect.width) * 800;
      const clickY = ((e.clientY - rect.top) / rect.height) * 540;
      const dx = clickX - tracker.x;
      const dy = clickY - tracker.y;
      const len = Math.hypot(dx, dy) || 1;
      tracker.facingX = dx / len;
      tracker.facingY = dy / len;
      triggerDiggyRockAssist();
    });

    document.getElementById("touchChopBtn")?.addEventListener("click", triggerDiggyRockAssist);
    document.getElementById("newFloorBtn")?.addEventListener("click", () => {
      tracker.x = 400;
      tracker.y = 270;
    });
  }

  function installDiggyCanvasRenderer() {
    const canvas = document.getElementById("mineCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let hopPhase = 0;
    let diggyX = 374;
    let diggyY = 278;

    function updateVirtualPlayerPosition() {
      // If script.js ever exposes global player coordinates, sync directly to them
      const realPlayer = window.player || window.gameState?.player;
      if (realPlayer && typeof realPlayer.x === "number" && typeof realPlayer.y === "number") {
        tracker.x = realPlayer.x;
        tracker.y = realPlayer.y;
        return;
      }

      let vx = 0;
      let vy = 0;
      if (tracker.keys["w"] || tracker.keys["arrowup"] || tracker.touchDir === "up") vy -= 1;
      if (tracker.keys["s"] || tracker.keys["arrowdown"] || tracker.touchDir === "down") vy += 1;
      if (tracker.keys["a"] || tracker.keys["arrowleft"] || tracker.touchDir === "left") vx -= 1;
      if (tracker.keys["d"] || tracker.keys["arrowright"] || tracker.touchDir === "right") vx += 1;

      if (vx !== 0 || vy !== 0) {
        const len = Math.hypot(vx, vy);
        vx /= len;
        vy /= len;
        tracker.facingX = vx;
        tracker.facingY = vy;
        const speed = 3.2;
        tracker.x = Math.max(36, Math.min(764, tracker.x + vx * speed));
        tracker.y = Math.max(36, Math.min(504, tracker.y + vy * speed));
      }
    }

    function drawDiggySprite(x, y, hopOffset, tiltDir) {
      const px = Math.round(x);
      const py = Math.round(y - hopOffset);

      ctx.save();
      // Ground shadow stays on floor while Diggy hops
      ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
      ctx.fillRect(px - 6, Math.round(y) + 8, 12, 3);

      // Slanted parallelogram calcite body (flips slant direction when walking left/right)
      const s = tiltDir < 0 ? -1 : 1;
      ctx.fillStyle = "#64748b";
      ctx.fillRect(px - 4 * s, py - 6, 10, 2);
      ctx.fillRect(px - 5 * s, py - 4, 10, 3);
      ctx.fillRect(px - 6 * s, py - 1, 10, 3);
      ctx.fillRect(px - 7 * s, py + 2, 10, 2);

      // Cloudy translucent white-gray interior
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(px - 3 * s, py - 5, 8, 2);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(px - 4 * s, py - 3, 8, 3);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(px - 5 * s, py, 8, 2);

      // Cloudy internal crystal highlights
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(px - 2 * s, py - 4, 4, 1);
      ctx.fillRect(px - 3 * s, py - 2, 2, 1);

      // Tiny animated pixel eyes
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(px - 2, py - 2, 1, 2);
      ctx.fillRect(px + 1, py - 2, 1, 2);

      // Sparkle when dashing to help mine a rock
      if (tracker.dashTimer > 0) {
        ctx.fillStyle = "#fde047";
        ctx.fillRect(px + 7 * s, py - 5, 2, 2);
        ctx.fillRect(px + 9 * s, py - 3, 2, 2);
      }

      ctx.font = "bold 9px monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#f8fafc";
      ctx.fillText("DIGGY", px, py - 9);
      ctx.restore();
    }

    function overlayLoop() {
      const quarryActive = document.getElementById("quarryTab")?.classList.contains("active");
      if (quarryActive && diggyState.equipped) {
        updateVirtualPlayerPosition();

        const isMoving =
          tracker.keys["w"] || tracker.keys["a"] || tracker.keys["s"] || tracker.keys["d"] ||
          tracker.keys["arrowup"] || tracker.keys["arrowdown"] || tracker.keys["arrowleft"] || tracker.keys["arrowright"] ||
          Boolean(tracker.touchDir);

        // Faster energetic hops when moving, gentle bouncy hops when idle
        hopPhase += isMoving ? 0.24 : 0.11;
        const hopHeight = Math.abs(Math.sin(hopPhase)) * (isMoving ? 5.5 : 3.0);

        let targetX;
        let targetY;
        if (tracker.dashTimer > 0) {
          tracker.dashTimer -= 1;
          targetX = tracker.dashX;
          targetY = tracker.dashY;
        } else {
          // Trail behind the miner's facing direction + playful side orbit
          const orbitX = Math.cos(hopPhase * 0.35) * 8;
          const orbitY = Math.sin(hopPhase * 0.35) * 6;
          targetX = tracker.x - tracker.facingX * 24 + orbitX;
          targetY = tracker.y - tracker.facingY * 18 + 10 + orbitY;
        }

        diggyX += (targetX - diggyX) * 0.14;
        diggyY += (targetY - diggyY) * 0.14;

        drawDiggySprite(diggyX, diggyY, hopHeight, tracker.facingX);
      }
      requestAnimationFrame(overlayLoop);
    }

    requestAnimationFrame(overlayLoop);
  }

  document.addEventListener("DOMContentLoaded", () => {
    loadDiggyState();
    syncDiggyLabels();
    renderDiggyRosterCard();
    installInputTracking();
    installDiggyCanvasRenderer();

    const rosterGrid = document.getElementById("petRosterGrid");
    if (rosterGrid) {
      new MutationObserver(() => {
        if (!document.getElementById("diggyStarterPetCard")) {
          renderDiggyRosterCard();
        }
      }).observe(rosterGrid, { childList: true });
    }

    document.getElementById("startGameBtn")?.addEventListener("click", () => {
      injectDiggyIntoCoreSave();
      syncDiggyLabels();
      renderDiggyRosterCard();
      logDiggyGreeting();
    });

    document.getElementById("unequipPetBtn")?.addEventListener("click", () => {
      diggyState.equipped = false;
      saveDiggyState();
      injectDiggyIntoCoreSave();
      syncDiggyLabels();
      renderDiggyRosterCard();
    });

    // If the player equips another pet from the roster, automatically unequip Diggy
    document.getElementById("petRosterGrid")?.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn || btn.id === "toggleDiggyBtn") return;
      if (/equip/i.test(btn.textContent || "")) {
        diggyState.equipped = false;
        saveDiggyState();
        renderDiggyRosterCard();
      }
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        injectDiggyIntoCoreSave();
        syncDiggyLabels();
        renderDiggyRosterCard();
      });
    });

    setInterval(syncDiggyLabels, 1000);
  });

  window.rockChopperDiggy = {
    pet: DIGGY_PET,
    state: diggyState,
    equip: () => {
      diggyState.equipped = true;
      saveDiggyState();
      injectDiggyIntoCoreSave();
      syncDiggyLabels();
      renderDiggyRosterCard();
    }
  };
})();
