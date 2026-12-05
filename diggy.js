(() => {
  const DIGGY_STORAGE_KEY = "rockChopperDiggyCompanion_v1";
  const CORE_SAVE_KEYS = ["rockChopperSave_v4", "rockChopperSave_v3", "rockChopperSave_v2", "rockChopperSave"];

  const DIGGY_PET = {
    id: "diggy_calcite",
    name: "Diggy",
    species: "Cloudy Calcite",
    rarity: "Starter",
    perk: "+15% Stone & Iron drop chance + Starter Lucky Spark",
    quote: "\"I'm Diggy! Small, cloudy, parallelogram-shaped, and ready to help you smash rocks!\""
  };

  // Crisp pixel-art SVG of a tiny, cloudy, parallelogram-shaped piece of calcite
  const DIGGY_PIXEL_SVG = `
    <svg width="28" height="28" viewBox="0 0 16 16" shape-rendering="crispEdges" style="display:inline-block;vertical-align:middle;flex-shrink:0;">
      <!-- Parallelogram outer border (slanted right) -->
      <rect x="5" y="3" width="8" height="1" fill="#94a3b8"/>
      <rect x="4" y="4" width="1" height="2" fill="#94a3b8"/>
      <rect x="13" y="4" width="1" height="2" fill="#94a3b8"/>
      <rect x="3" y="6" width="1" height="3" fill="#64748b"/>
      <rect x="12" y="6" width="1" height="3" fill="#64748b"/>
      <rect x="2" y="9" width="1" height="2" fill="#64748b"/>
      <rect x="11" y="9" width="1" height="2" fill="#64748b"/>
      <rect x="2" y="11" width="9" height="1" fill="#475569"/>

      <!-- Cloudy translucent calcite body -->
      <rect x="5" y="4" width="8" height="2" fill="#f8fafc"/>
      <rect x="4" y="6" width="8" height="3" fill="#e2e8f0"/>
      <rect x="3" y="9" width="8" height="2" fill="#cbd5e1"/>

      <!-- Cloudy internal mineral veins & highlights -->
      <rect x="6" y="4" width="4" height="1" fill="#ffffff"/>
      <rect x="5" y="6" width="2" height="1" fill="#ffffff"/>
      <rect x="9" y="7" width="2" height="1" fill="#94a3b8"/>
      <rect x="4" y="9" width="3" height="1" fill="#f1f5f9"/>

      <!-- Cute tiny pixel eyes -->
      <rect x="6" y="7" width="1" height="2" fill="#0f172a"/>
      <rect x="9" y="7" width="1" height="2" fill="#0f172a"/>
    </svg>
  `;

  const diggyState = {
    unlocked: true,
    equipped: true,
    greeted: false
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

  // Automatically registers Diggy inside the main game's save file on startup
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
        }

        if (changed) {
          localStorage.setItem(key, JSON.stringify(save));
        }
        break;
      } catch (_) {}
    }

    // If script.js exposes a global pet array or state object, register Diggy there too
    if (Array.isArray(window.unlockedPets) && !window.unlockedPets.includes(DIGGY_PET.id)) {
      window.unlockedPets.push(DIGGY_PET.id);
    }
    if (window.gameState && Array.isArray(window.gameState.unlockedPets) && !window.gameState.unlockedPets.includes(DIGGY_PET.id)) {
      window.gameState.unlockedPets.push(DIGGY_PET.id);
    }
  }

  function logDiggyGreeting() {
    if (diggyState.greeted) return;
    const log = document.getElementById("combatLog");
    if (!log) return;
    diggyState.greeted = true;
    saveDiggyState();

    const line = document.createElement("div");
    line.style.color = "#e2e8f0";
    line.style.fontWeight = "900";
    line.style.marginTop = "4px";
    line.textContent = "[*] Obtained Diggy (Cloudy Calcite) in your Pets tab!";
    log.prepend(line);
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
      <button class="mini-btn" id="equipDiggyBtn">
        ${diggyState.equipped ? "EQUIPPED" : "EQUIP DIGGY"}
      </button>
    `;

    const btn = document.getElementById("equipDiggyBtn");
    if (btn) {
      btn.onclick = () => {
        diggyState.equipped = true;
        saveDiggyState();
        injectDiggyIntoCoreSave();
        syncDiggyLabels();
        renderDiggyRosterCard();
      };
    }
  }

  function installDiggyCanvasRenderer() {
    const canvas = document.getElementById("mineCanvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let bobTick = 0;
    let diggyX = 375;
    let diggyY = 255;

    function drawDiggySprite(x, y, bob) {
      const px = Math.round(x);
      const py = Math.round(y + bob);

      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
      ctx.fillRect(px - 6, py + 9, 12, 3);

      // Slanted parallelogram calcite body
      ctx.fillStyle = "#64748b";
      ctx.fillRect(px - 4, py - 6, 10, 2);
      ctx.fillRect(px - 5, py - 4, 10, 3);
      ctx.fillRect(px - 6, py - 1, 10, 3);
      ctx.fillRect(px - 7, py + 2, 10, 2);

      // Cloudy translucent interior
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(px - 3, py - 5, 8, 2);
      ctx.fillStyle = "#e2e8f0";
      ctx.fillRect(px - 4, py - 3, 8, 3);
      ctx.fillStyle = "#cbd5e1";
      ctx.fillRect(px - 5, py, 8, 2);

      // Cloudy highlights
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(px - 2, py - 4, 4, 1);
      ctx.fillRect(px - 3, py - 2, 2, 1);

      // Tiny pixel eyes
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(px - 2, py - 2, 1, 2);
      ctx.fillRect(px + 1, py - 2, 1, 2);

      // Name tag
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#f8fafc";
      ctx.fillText("DIGGY", px - 1, py - 9);
      ctx.restore();
    }

    function overlayLoop() {
      const quarryActive = document.getElementById("quarryTab")?.classList.contains("active");
      if (quarryActive && diggyState.equipped) {
        bobTick += 0.08;
        const bob = Math.sin(bobTick) * 2.2;

        const p = window.player || window.gameState?.player;
        const targetX = p && typeof p.x === "number" ? p.x - 24 : 372;
        const targetY = p && typeof p.y === "number" ? p.y + 8 : 258;

        diggyX += (targetX - diggyX) * 0.12;
        diggyY += (targetY - diggyY) * 0.12;

        drawDiggySprite(diggyX, diggyY, bob);
      }
      requestAnimationFrame(overlayLoop);
    }

    requestAnimationFrame(overlayLoop);
  }

  document.addEventListener("DOMContentLoaded", () => {
    loadDiggyState();
    syncDiggyLabels();
    renderDiggyRosterCard();
    installDiggyCanvasRenderer();

    // Watch #petRosterGrid so if script.js re-renders the Pets tab, Diggy stays pinned at the top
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
      renderDiggyRosterCard();
    });

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        injectDiggyIntoCoreSave();
        syncDiggyLabels();
        renderDiggyRosterCard();
      });
    });

    setInterval(() => {
      syncDiggyLabels();
    }, 1000);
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
