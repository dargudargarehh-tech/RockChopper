(() => {
  // 7 Chiseled Gem Rarity Tiers (with Rarity Points for Leaderboard ranking)
  const CHISELED_GEM_TIERS = [
    { id: "cracked",   name: "Cracked",   color: "#9ca3af", value: 14,  weight: 34,  rarityPoints: 1  },
    { id: "cloudy",    name: "Cloudy",    color: "#4ade80", value: 28,  weight: 26,  rarityPoints: 2  },
    { id: "polished",  name: "Polished",  color: "#38bdf8", value: 55,  weight: 18,  rarityPoints: 4  },
    { id: "radiant",   name: "Radiant",   color: "#c084fc", value: 110, weight: 11,  rarityPoints: 8  },
    { id: "flawless",  name: "Flawless",  color: "#fbbf24", value: 225, weight: 6,   rarityPoints: 15 },
    { id: "prismatic", name: "Prismatic", color: "#22d3ee", value: 460, weight: 3.5, rarityPoints: 30 },
    { id: "sovereign", name: "Sovereign", color: "#f43f5e", value: 950, weight: 1.5, rarityPoints: 60 }
  ];

  const MAX_NAIL_LEVEL = 10;
  const WORKSHOP_MAX_LEVEL = 3;
  const BLUEPRINT_COST = 120;
  const WORKSHOP_COSTS = [
    { stone: 25, iron: 12, gems: 0,  desc: "Unlocks the Gem Workshop tab, Rusty Nail LV. 1 & bottom toolbar switcher." },
    { stone: 55, iron: 30, gems: 8,  desc: "+20% Rare Gem tier odds & +25% Chiseled Gem sell value." },
    { stone: 95, iron: 55, gems: 22, desc: "+45% Rare Gem tier odds, +50% sell value & double chisel chance." }
  ];

  const STORAGE_KEY = "rockChopperGemWorkshop_v2";

  // Crisp 16x16 Pixel-Art SVG Icons for Toolbar Buttons & Workshop UI
  const PICKAXE_PIXEL_SVG = `
    <svg width="16" height="16" viewBox="0 0 16 16" shape-rendering="crispEdges" style="display:inline-block;vertical-align:middle;flex-shrink:0;">
      <rect x="3" y="2" width="8" height="2" fill="#94a3b8"/>
      <rect x="2" y="3" width="2" height="3" fill="#64748b"/>
      <rect x="10" y="3" width="3" height="2" fill="#cbd5e1"/>
      <rect x="12" y="4" width="2" height="3" fill="#64748b"/>
      <rect x="7" y="4" width="2" height="2" fill="#78350f"/>
      <rect x="6" y="6" width="2" height="2" fill="#92400e"/>
      <rect x="5" y="8" width="2" height="2" fill="#78350f"/>
      <rect x="4" y="10" width="2" height="2" fill="#92400e"/>
      <rect x="3" y="12" width="2" height="2" fill="#451a03"/>
    </svg>
  `;

  const RUSTY_NAIL_PIXEL_SVG = `
    <svg width="16" height="16" viewBox="0 0 16 16" shape-rendering="crispEdges" style="display:inline-block;vertical-align:middle;flex-shrink:0;">
      <!-- Flat Nail Head (top-right diagonal) -->
      <rect x="9" y="1" width="5" height="2" fill="#78716c"/>
      <rect x="11" y="2" width="4" height="2" fill="#b45309"/>
      <rect x="10" y="3" width="3" height="2" fill="#57534e"/>
      <!-- Tapered Iron & Rust Shaft -->
      <rect x="8" y="4" width="3" height="3" fill="#9a3412"/>
      <rect x="7" y="6" width="3" height="2" fill="#78716c"/>
      <rect x="6" y="7" width="2" height="3" fill="#c2410c"/>
      <rect x="5" y="9" width="2" height="2" fill="#57534e"/>
      <rect x="4" y="10" width="2" height="2" fill="#9a3412"/>
      <!-- Sharp Nail Tip -->
      <rect x="3" y="12" width="2" height="2" fill="#a8a29e"/>
      <rect x="2" y="13" width="1" height="2" fill="#d6d3d1"/>
    </svg>
  `;

  const gwState = {
    blueprintOwned: false,
    workshopLevel: 0, // 0 = not built, 1..3 = built & upgraded
    nailLevel: 1,     // Rusty Nail LV. 1 .. LV. 10
    activeTool: "pickaxe", // "pickaxe" | "nail"
    chiseledGems: {
      cracked: 0,
      cloudy: 0,
      polished: 0,
      radiant: 0,
      flawless: 0,
      prismatic: 0,
      sovereign: 0
    },
    totalChiseled: 0,
    totalGemRarity: 0,
    bestGemTierIdx: -1
  };

  function getNailUpgradeCost(level) {
    return Math.round(35 * Math.pow(1.45, level - 1));
  }

  function getNailRarityBonus(level) {
    return (level - 1) * 0.12;
  }

  function getNailLabel() {
    return `Rusty Nail LV. ${gwState.nailLevel}`;
  }

  function loadGwState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        Object.assign(gwState, parsed);
        if (!gwState.nailLevel || gwState.nailLevel < 1) gwState.nailLevel = 1;
        if (typeof gwState.totalGemRarity !== "number") gwState.totalGemRarity = 0;
        if (!gwState.chiseledGems) {
          gwState.chiseledGems = { cracked: 0, cloudy: 0, polished: 0, radiant: 0, flawless: 0, prismatic: 0, sovereign: 0 };
        }
      }
    } catch (_) {}
  }

  function saveGwState(syncCloud = true) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(gwState));
    } catch (_) {}
    if (syncCloud) {
      syncGemWorkshopToFirebase();
    }
  }

  // --- FIREBASE REALTIME DATABASE CLOUD SYNC ---
  function getFirebaseUserAndDb() {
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

  function syncGemWorkshopToFirebase() {
    const fb = getFirebaseUserAndDb();
    if (!fb || !fb.user) return;

    const uid = fb.user.uid;
    const rawEmail = fb.user.email || "";
    const fallbackName = rawEmail.includes("@") ? rawEmail.split("@")[0] : "Miner";
    const minerBadge = document.getElementById("activeMinerBadge")?.textContent || `[${fallbackName.toUpperCase()}]`;

    const gemWorkshopSave = {
      blueprintOwned: gwState.blueprintOwned,
      workshopLevel: gwState.workshopLevel,
      nailLevel: gwState.nailLevel,
      chiseledGems: gwState.chiseledGems,
      totalChiseled: gwState.totalChiseled,
      totalGemRarity: gwState.totalGemRarity,
      bestGemTierIdx: gwState.bestGemTierIdx,
      updatedAt: Date.now()
    };

    const leaderboardUpdate = {
      username: fallbackName,
      minerTag: minerBadge,
      totalGemRarity: gwState.totalGemRarity,
      totalChiseled: gwState.totalChiseled,
      bestGemTierIdx: gwState.bestGemTierIdx,
      nailLevel: gwState.nailLevel,
      workshopLevel: gwState.workshopLevel
    };

    fb.db.ref(`leaderboard/${uid}`).update(leaderboardUpdate).catch((err) => {
      console.warn("Firebase Gem Workshop leaderboard sync skipped:", err.message);
    });

    fb.db.ref(`saves/${uid}/gemWorkshop`).set(gemWorkshopSave).catch((err) => {
      console.warn("Firebase Gem Workshop save sync skipped:", err.message);
    });
  }

  function loadGemWorkshopFromFirebase(user) {
    const fb = getFirebaseUserAndDb();
    if (!fb || !user) return;

    fb.db.ref(`saves/${user.uid}/gemWorkshop`).once("value").then((snap) => {
      const remote = snap.val();
      if (!remote) {
        syncGemWorkshopToFirebase();
        return;
      }

      if ((remote.totalGemRarity || 0) >= gwState.totalGemRarity) {
        gwState.blueprintOwned = Boolean(remote.blueprintOwned || gwState.blueprintOwned);
        gwState.workshopLevel = Math.max(gwState.workshopLevel, remote.workshopLevel || 0);
        gwState.nailLevel = Math.max(gwState.nailLevel, remote.nailLevel || 1);
        gwState.totalChiseled = Math.max(gwState.totalChiseled, remote.totalChiseled || 0);
        gwState.totalGemRarity = Math.max(gwState.totalGemRarity, remote.totalGemRarity || 0);
        gwState.bestGemTierIdx = Math.max(gwState.bestGemTierIdx, remote.bestGemTierIdx ?? -1);
        if (remote.chiseledGems) {
          gwState.chiseledGems = Object.assign({}, gwState.chiseledGems, remote.chiseledGems);
        }
        saveGwState(false);
        syncGemWorkshopToFirebase();
        renderAllGemWorkshopUI();
      } else {
        syncGemWorkshopToFirebase();
      }
    }).catch(() => {});
  }

  function logToQuarry(msg, color = "#38bdf8") {
    const log = document.getElementById("combatLog");
    if (!log) return;
    const line = document.createElement("div");
    line.style.color = color;
    line.style.fontWeight = "800";
    line.style.marginTop = "3px";
    line.textContent = msg;
    log.prepend(line);
  }

  function getGold() {
    const el = document.getElementById("goldText");
    return el ? parseInt(el.textContent.replace(/[^\d]/g, ""), 10) || 0 : 0;
  }

  function spendGold(amount) {
    const cur = getGold();
    if (cur < amount) return false;
    const next = cur - amount;
    const el = document.getElementById("goldText");
    if (el) el.textContent = String(next);
    syncCoreSaveField("gold", next);
    return true;
  }

  function addGold(amount) {
    const next = getGold() + amount;
    const el = document.getElementById("goldText");
    if (el) el.textContent = String(next);
    syncCoreSaveField("gold", next);
  }

  function getOreCounts() {
    return {
      stone: parseInt(document.getElementById("invStone")?.textContent || "0", 10) || 0,
      iron: parseInt(document.getElementById("invIron")?.textContent || "0", 10) || 0,
      gems: parseInt(document.getElementById("invGems")?.textContent || "0", 10) || 0
    };
  }

  function setOreCounts(stone, iron, gems) {
    if (document.getElementById("invStone")) document.getElementById("invStone").textContent = String(stone);
    if (document.getElementById("invIron")) document.getElementById("invIron").textContent = String(iron);
    if (document.getElementById("invGems")) document.getElementById("invGems").textContent = String(gems);
    syncCoreSaveOres(stone, iron, gems);
  }

  function syncCoreSaveField(field, value) {
    const keys = ["rockChopperSave_v4", "rockChopperSave_v3", "rockChopperSave_v2", "rockChopperSave"];
    for (const k of keys) {
      try {
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        const data = JSON.parse(raw);
        if (data && typeof data === "object") {
          data[field] = value;
          localStorage.setItem(k, JSON.stringify(data));
          break;
        }
      } catch (_) {}
    }
  }

  function syncCoreSaveOres(stone, iron, gems) {
    const keys = ["rockChopperSave_v4", "rockChopperSave_v3", "rockChopperSave_v2", "rockChopperSave"];
    for (const k of keys) {
      try {
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        const data = JSON.parse(raw);
        if (data && typeof data === "object") {
          data.stone = stone;
          data.iron = iron;
          data.gems = gems;
          localStorage.setItem(k, JSON.stringify(data));
          break;
        }
      } catch (_) {}
    }
  }

  function getValueMultiplier() {
    const workshopMult = gwState.workshopLevel >= 3 ? 1.5 : gwState.workshopLevel === 2 ? 1.25 : 1.0;
    const nailMult = 1 + (gwState.nailLevel - 1) * 0.08;
    return Number((workshopMult * nailMult).toFixed(2));
  }

  function getChiseledBagTotalValue() {
    const mult = getValueMultiplier();
    let total = 0;
    for (const tier of CHISELED_GEM_TIERS) {
      total += (gwState.chiseledGems[tier.id] || 0) * Math.round(tier.value * mult);
    }
    return total;
  }

  function rollChiseledGemTier() {
    const nailBonus = getNailRarityBonus(gwState.nailLevel);
    const workshopBonus = Math.max(0, gwState.workshopLevel - 1) * 0.22;
    const luckFactor = 1 + nailBonus + workshopBonus;

    const weighted = CHISELED_GEM_TIERS.map((t, idx) => {
      const tierBoost = idx === 0 ? Math.max(0.35, 1 / luckFactor) : Math.pow(luckFactor, idx * 0.55);
      return { tier: t, idx, w: t.weight * tierBoost };
    });

    const totalWeight = weighted.reduce((acc, item) => acc + item.w, 0);
    let r = Math.random() * totalWeight;
    for (const item of weighted) {
      r -= item.w;
      if (r <= 0) return item;
    }
    return weighted[0];
  }

  // Triggered when swinging the Rusty Nail in the Quarry or clicking Chisel in the Workshop
  let nailSwingAnim = 0;
  const nailSparks = [];

  function triggerNailSwingVisual() {
    nailSwingAnim = 12;
    for (let i = 0; i < 8; i++) {
      nailSparks.push({
        dx: 24 + Math.random() * 18,
        dy: -8 + (Math.random() - 0.5) * 20,
        vx: 1.5 + Math.random() * 2.5,
        vy: (Math.random() - 0.5) * 3,
        life: 14,
        color: Math.random() < 0.5 ? "#38bdf8" : "#fbbf24"
      });
    }
  }

  function performRustyNailChisel() {
    if (gwState.workshopLevel < 1) {
      logToQuarry("[!] Build the Gem Workshop Add-On first to use the Rusty Nail!", "#f87171");
      return;
    }

    triggerNailSwingVisual();

    const ores = getOreCounts();
    const targetText = (document.getElementById("targetRockInfo")?.textContent || "").toLowerCase();
    const nearGemRock = /rare|epic|mythic|exotic|secret|divine|galactic|glitched|apex|gem/i.test(targetText);

    if (!nearGemRock && ores.gems <= 0) {
      logToQuarry("[!] Walk near a Rare+ Gem Rock in the quarry or collect Raw Gems to chisel!", "#fbbf24");
      return;
    }

    if (ores.gems > 0) {
      setOreCounts(ores.stone, ores.iron, ores.gems - 1);
    }

    const drops = gwState.workshopLevel >= 3 && Math.random() < 0.35 ? 2 : 1;
    for (let i = 0; i < drops; i++) {
      const rolled = rollChiseledGemTier();
      gwState.chiseledGems[rolled.tier.id] = (gwState.chiseledGems[rolled.tier.id] || 0) + 1;
      gwState.totalChiseled += 1;
      gwState.totalGemRarity += rolled.tier.rarityPoints;
      if (rolled.idx > gwState.bestGemTierIdx) {
        gwState.bestGemTierIdx = rolled.idx;
      }

      const sellVal = Math.round(rolled.tier.value * getValueMultiplier());
      logToQuarry(
        `[+] ${getNailLabel()} chiseled a ${rolled.tier.name.toUpperCase()} GEM! (+${rolled.tier.rarityPoints} Total Gem Rarity | Est. ${sellVal}G)`,
        rolled.tier.color
      );
    }

    saveGwState(true);
    renderAllGemWorkshopUI();
  }

  function switchActiveTool(forceTool) {
    if (gwState.workshopLevel < 1) return;
    if (forceTool) {
      gwState.activeTool = forceTool;
    } else {
      gwState.activeTool = gwState.activeTool === "pickaxe" ? "nail" : "pickaxe";
    }
    saveGwState(false);
    updateBottomToolbar();
    const label = gwState.activeTool === "nail" ? getNailLabel() : "Pickaxe";
    logToQuarry(`[*] Switched active tool to: ${label}`, "#fde68a");
  }

  function updateBottomToolbar() {
    const hud = document.getElementById("activeToolHud");
    const btn = document.getElementById("switchToolBtn");
    const touchLabel = document.getElementById("touchActionLabel");
    const sidePickLabel = document.getElementById("equippedPickLabel");
    const tabBtn = document.getElementById("gemWorkshopTabBtn");

    if (tabBtn) {
      tabBtn.style.display = gwState.workshopLevel >= 1 ? "inline-block" : "none";
    }

    if (!hud || !btn) return;

    if (gwState.workshopLevel < 1) {
      hud.style.display = "none";
      btn.style.display = "none";
      return;
    }

    hud.style.display = "inline-flex";
    btn.style.display = "inline-flex";

    const nailName = getNailLabel();
    if (gwState.activeTool === "nail") {
      hud.innerHTML = `${RUSTY_NAIL_PIXEL_SVG}<span>TOOL: ${nailName.toUpperCase()}</span>`;
      hud.style.borderColor = "#38bdf8";
      hud.style.color = "#38bdf8";
      btn.innerHTML = `${PICKAXE_PIXEL_SVG}<span>Switch to Pickaxe [Q]</span>`;
      if (touchLabel) touchLabel.textContent = "CHISEL";
      if (sidePickLabel) {
        sidePickLabel.innerHTML = `${RUSTY_NAIL_PIXEL_SVG} <span style="color:#38bdf8;">${nailName}</span>`;
      }
    } else {
      hud.innerHTML = `${PICKAXE_PIXEL_SVG}<span>TOOL: PICKAXE</span>`;
      hud.style.borderColor = "#f59e0b";
      hud.style.color = "#fde68a";
      btn.innerHTML = `${RUSTY_NAIL_PIXEL_SVG}<span>Switch to ${nailName} [Q]</span>`;
      if (touchLabel) touchLabel.textContent = "CHOP";
    }
  }

  // --- EQUIPPED RUSTY NAIL OVERLAY ON QUARRY CANVAS ---
  // Draws a pixel-art Rusty Nail held by your miner whenever Rusty Nail is equipped
  function initQuarryNailOverlay() {
    const mineCanvas = document.getElementById("mineCanvas");
    if (!mineCanvas || !mineCanvas.parentElement) return;

    const parent = mineCanvas.parentElement;
    if (getComputedStyle(parent).position === "static") {
      parent.style.position = "relative";
    }

    const fxCanvas = document.createElement("canvas");
    fxCanvas.id = "gwNailOverlayCanvas";
    Object.assign(fxCanvas.style, {
      position: "absolute",
      left: mineCanvas.offsetLeft + "px",
      top: mineCanvas.offsetTop + "px",
      width: mineCanvas.clientWidth + "px",
      height: mineCanvas.clientHeight + "px",
      pointerEvents: "none",
      zIndex: "6"
    });
    parent.appendChild(fxCanvas);
    const ctx = fxCanvas.getContext("2d");

    // Track miner position from movement keys & clicks so the held Rusty Nail follows smoothly
    const minerPos = { x: 0.5, y: 0.52, facing: 1 };
    const heldKeys = {};

    window.addEventListener("keydown", (e) => {
      heldKeys[e.key.toLowerCase()] = true;
    });
    window.addEventListener("keyup", (e) => {
      heldKeys[e.key.toLowerCase()] = false;
    });

    mineCanvas.addEventListener("mousedown", (e) => {
      const r = mineCanvas.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        const cx = (e.clientX - r.left) / r.width;
        minerPos.facing = cx >= minerPos.x ? 1 : -1;
      }
    });

    function drawPixelRustyNail(g, px, py, facing, swingAngle) {
      g.save();
      g.translate(px, py);
      g.scale(facing, 1);
      g.rotate(swingAngle);

      const s = 3; // crisp 3px pixel block size
      const block = (bx, by, bw, bh, color) => {
        g.fillStyle = color;
        g.fillRect(bx * s, by * s, bw * s, bh * s);
      };

      // Dark pixel outline for high contrast on any quarry floor
      block(-1, -4, 4, 8, "#090d0a");
      block(2, -2, 9, 4, "#090d0a");

      // Flat Rusted Nail Head (grip end)
      block(0, -3, 2, 6, "#78716c");
      block(0, -2, 2, 2, "#b45309"); // rust patch on head
      block(1, 1, 1, 2, "#57534e");

      // Tapered Iron Shaft with Rust Oxidation Spots
      block(2, -1, 6, 2, "#a8a29e");
      block(3, -1, 2, 1, "#c2410c"); // orange rust blotch
      block(5, 0, 2, 1, "#9a3412");  // dark rust blotch
      block(8, -1, 2, 2, "#d6d3d1"); // honed chisel tip

      // Chisel Point
      block(10, 0, 2, 1, "#f8fafc");

      g.restore();
    }

    function renderOverlay() {
      if (fxCanvas.width !== mineCanvas.clientWidth || fxCanvas.height !== mineCanvas.clientHeight) {
        fxCanvas.width = mineCanvas.clientWidth || 640;
        fxCanvas.height = mineCanvas.clientHeight || 420;
        fxCanvas.style.left = mineCanvas.offsetLeft + "px";
        fxCanvas.style.top = mineCanvas.offsetTop + "px";
        fxCanvas.style.width = fxCanvas.width + "px";
        fxCanvas.style.height = fxCanvas.height + "px";
      }

      ctx.clearRect(0, 0, fxCanvas.width, fxCanvas.height);

      // Update tracked miner position when moving in Quarry tab
      if (document.getElementById("quarryTab")?.classList.contains("active")) {
        const spd = 0.0055;
        if (heldKeys["a"] || heldKeys["arrowleft"]) {
          minerPos.x = Math.max(0.08, minerPos.x - spd);
          minerPos.facing = -1;
        }
        if (heldKeys["d"] || heldKeys["arrowright"]) {
          minerPos.x = Math.min(0.92, minerPos.x + spd);
          minerPos.facing = 1;
        }
        if (heldKeys["w"] || heldKeys["arrowup"]) {
          minerPos.y = Math.max(0.12, minerPos.y - spd);
        }
        if (heldKeys["s"] || heldKeys["arrowdown"]) {
          minerPos.y = Math.min(0.88, minerPos.y + spd);
        }
      }

      if (gwState.workshopLevel >= 1 && gwState.activeTool === "nail") {
        const W = fxCanvas.width;
        const H = fxCanvas.height;
        const mx = minerPos.x * W + minerPos.facing * 18;
        const my = minerPos.y * H + 4;
        const swing = nailSwingAnim > 0 ? Math.sin((12 - nailSwingAnim) * 0.45) * 0.85 : -0.25;

        drawPixelRustyNail(ctx, mx, my, minerPos.facing, swing);

        // Equipped Rusty Nail badge in top-left of canvas so player clearly sees it equipped
        ctx.fillStyle = "rgba(12, 18, 14, 0.86)";
        ctx.fillRect(10, 10, 195, 28);
        ctx.strokeStyle = "#c2410c";
        ctx.lineWidth = 2;
        ctx.strokeRect(10, 10, 195, 28);
        drawPixelRustyNail(ctx, 20, 24, 1, -0.35);
        ctx.fillStyle = "#fde68a";
        ctx.font = "900 11px system-ui, sans-serif";
        ctx.fillText(`EQUIPPED: ${getNailLabel().toUpperCase()}`, 58, 28);

        // Chisel spark particles
        for (let i = nailSparks.length - 1; i >= 0; i--) {
          const sp = nailSparks[i];
          sp.dx += sp.vx;
          sp.dy += sp.vy;
          ctx.fillStyle = sp.color;
          ctx.fillRect(mx + minerPos.facing * sp.dx, my + sp.dy, 4, 4);
          if (--sp.life <= 0) nailSparks.splice(i, 1);
        }
      }

      if (nailSwingAnim > 0) nailSwingAnim--;
      requestAnimationFrame(renderOverlay);
    }

    requestAnimationFrame(renderOverlay);
  }

  // --- DEDICATED GEM WORKSHOP TOP-BAR TAB RENDERER ---
  function renderGemWorkshopTab() {
    const grid = document.getElementById("gemWorkshopMainGrid");
    if (!grid) return;

    const ores = getOreCounts();
    const nailLabelEl = document.getElementById("gwTabNailLabel");
    const rawGemsEl = document.getElementById("gwTabRawGems");
    const rarityEl = document.getElementById("gwTabTotalRarity");

    if (nailLabelEl) nailLabelEl.textContent = getNailLabel();
    if (rawGemsEl) rawGemsEl.textContent = String(ores.gems);
    if (rarityEl) rarityEl.textContent = gwState.totalGemRarity.toLocaleString();

    const isMaxNail = gwState.nailLevel >= MAX_NAIL_LEVEL;
    const nailCost = getNailUpgradeCost(gwState.nailLevel);
    const curBonus = Math.round(getNailRarityBonus(gwState.nailLevel) * 100);
    const bagVal = getChiseledBagTotalValue();
    const totalGemsInBag = Object.values(gwState.chiseledGems).reduce((a, b) => a + b, 0);

    const tierRowsHtml = CHISELED_GEM_TIERS.map((t) => {
      const count = gwState.chiseledGems[t.id] || 0;
      const unitVal = Math.round(t.value * getValueMultiplier());
      return `
        <div style="display:flex; justify-content:space-between; align-items:center; background:#0c120e; border-left:4px solid ${t.color}; padding:6px 10px; font-size:12px;">
          <span><b style="color:${t.color};">${t.name.toUpperCase()}</b> <span style="color:#9ca3af;">(+${t.rarityPoints} Rarity)</span></span>
          <span><b>${count}</b> in case &nbsp;|&nbsp; <span style="color:#fbbf24;">${unitVal}G ea</span></span>
        </div>
      `;
    }).join("");

    grid.innerHTML = `
      <div class="shop-item">
        <div style="display:flex; gap:10px; align-items:flex-start;">
          <div style="background:#0c120e; border:2px solid #c2410c; padding:10px;">
            ${RUSTY_NAIL_PIXEL_SVG.replace('width="16" height="16"', 'width="32" height="32"')}
          </div>
          <div>
            <div style="font-weight:900; font-size:15px; color:#fde68a;">${getNailLabel().toUpperCase()}</div>
            <div style="font-size:12px; color:#cbd5e1; margin-top:4px;">
              Rarity Luck Bonus: <b style="color:#4ade80;">+${curBonus}%</b> &nbsp;|&nbsp; Value Multiplier: <b style="color:#fbbf24;">${getValueMultiplier()}x</b><br>
              Equip your Rusty Nail in the Quarry to chisel Rare+ gem boulders directly!
            </div>
          </div>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px;">
          <button class="mini-btn" id="gwTabEquipNailBtn">
            ${gwState.activeTool === "nail" ? "EQUIPPED IN QUARRY" : "EQUIP RUSTY NAIL"}
          </button>
          <button class="mini-btn secondary" id="gwTabUpgNailBtn" ${isMaxNail ? "disabled" : ""}>
            ${isMaxNail ? "NAIL MAXED (LV. 10)" : `LEVEL UP (${nailCost}G)`}
          </button>
        </div>
      </div>

      <div class="shop-item">
        <div>
          <div style="font-weight:900; font-size:15px; color:#38bdf8;">WORKSHOP CHISEL ANVIL</div>
          <div style="font-size:12px; color:#cbd5e1; margin-top:4px;">
            Spend <b>1 Raw Gem</b> from your satchel to chisel a graded gem with your <b>${getNailLabel()}</b>.
          </div>
        </div>
        <div style="display:flex; flex-direction:column; gap:6px;">
          <button class="mini-btn" id="gwTabChiselBtn" ${ores.gems <= 0 ? "disabled" : ""}>
            CHISEL 1 RAW GEM (${ores.gems} LEFT)
          </button>
          <button class="mini-btn secondary" id="gwTabSellBtn" ${bagVal <= 0 ? "disabled" : ""}>
            SELL CASE (${totalGemsInBag} GEMS = ${bagVal}G)
          </button>
        </div>
      </div>

      <div class="shop-item" style="grid-column: 1 / -1; flex-direction:column; align-items:stretch;">
        <div style="font-weight:900; font-size:14px; color:#fbbf24; margin-bottom:8px;">
          CHISELED GEM DISPLAY CASE (7 RARITY TIERS)
        </div>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap:6px;">
          ${tierRowsHtml}
        </div>
      </div>
    `;

    const equipBtn = document.getElementById("gwTabEquipNailBtn");
    if (equipBtn) {
      equipBtn.onclick = () => {
        switchActiveTool("nail");
        renderAllGemWorkshopUI();
      };
    }

    const upgBtn = document.getElementById("gwTabUpgNailBtn");
    if (upgBtn && !isMaxNail) {
      upgBtn.onclick = () => {
        if (!spendGold(nailCost)) {
          logToQuarry(`[!] Need ${nailCost}G to level up Rusty Nail to LV. ${gwState.nailLevel + 1}!`, "#f87171");
          return;
        }
        gwState.nailLevel += 1;
        saveGwState(true);
        logToQuarry(`[+] Leveled up to Rusty Nail LV. ${gwState.nailLevel}!`, "#c084fc");
        renderAllGemWorkshopUI();
      };
    }

    const chiselBtn = document.getElementById("gwTabChiselBtn");
    if (chiselBtn) {
      chiselBtn.onclick = performRustyNailChisel;
    }

    const sellBtn = document.getElementById("gwTabSellBtn");
    if (sellBtn && bagVal > 0) {
      sellBtn.onclick = () => {
        addGold(bagVal);
        for (const t of CHISELED_GEM_TIERS) gwState.chiseledGems[t.id] = 0;
        saveGwState(true);
        logToQuarry(`[+] Sold chiseled gem collection for +${bagVal}G!`, "#fbbf24");
        renderAllGemWorkshopUI();
      };
    }
  }

  function renderHudsonShopExtensions() {
    const bpGrid = document.getElementById("hudsonBlueprintsGrid");
    if (bpGrid && !document.getElementById("gwBlueprintCard")) {
      const bpCard = document.createElement("div");
      bpCard.className = "shop-item";
      bpCard.id = "gwBlueprintCard";
      bpGrid.appendChild(bpCard);
    }

    const bpCard = document.getElementById("gwBlueprintCard");
    if (bpCard) {
      bpCard.innerHTML = `
        <div>
          <div style="font-weight:900; font-size:15px; color:#38bdf8;">GEM WORKSHOP BLUEPRINT</div>
          <div style="font-size:12px; color:#cbd5e1; margin-top:4px;">Unlocks the Gem Workshop top-bar tab and your <b>Rusty Nail LV. 1</b> tool.</div>
        </div>
        <button class="mini-btn" id="buyGwBlueprintBtn" ${gwState.blueprintOwned ? "disabled" : ""}>
          ${gwState.blueprintOwned ? "OWNED" : `BUY (${BLUEPRINT_COST}G)`}
        </button>
      `;
      const buyBtn = document.getElementById("buyGwBlueprintBtn");
      if (buyBtn && !gwState.blueprintOwned) {
        buyBtn.onclick = () => {
          if (!spendGold(BLUEPRINT_COST)) {
            logToQuarry(`[!] Need ${BLUEPRINT_COST}G for the Gem Workshop Blueprint!`, "#f87171");
            return;
          }
          gwState.blueprintOwned = true;
          saveGwState(true);
          logToQuarry("[+] Purchased Gem Workshop Blueprint! Build it in the Add-Ons tab.", "#4ade80");
          renderAllGemWorkshopUI();
        };
      }
    }

    const mainShopGrid = document.querySelector("#hudsonTab .shop-grid");
    if (mainShopGrid && !document.getElementById("gwNailUpgradeCard")) {
      const nailCard = document.createElement("div");
      nailCard.className = "shop-item";
      nailCard.id = "gwNailUpgradeCard";
      mainShopGrid.appendChild(nailCard);

      const sellGemsCard = document.createElement("div");
      sellGemsCard.className = "shop-item";
      sellGemsCard.id = "gwSellGemsCard";
      mainShopGrid.appendChild(sellGemsCard);
    }

    const nailCard = document.getElementById("gwNailUpgradeCard");
    if (nailCard) {
      const isMax = gwState.nailLevel >= MAX_NAIL_LEVEL;
      const curBonus = Math.round(getNailRarityBonus(gwState.nailLevel) * 100);
      const nextBonus = Math.round(getNailRarityBonus(gwState.nailLevel + 1) * 100);
      const cost = getNailUpgradeCost(gwState.nailLevel);

      nailCard.innerHTML = `
        <div>
          <div style="font-weight:900; font-size:15px; color:#c084fc; display:flex; align-items:center; gap:6px;">
            ${RUSTY_NAIL_PIXEL_SVG}<span>LEVEL UP RUSTY NAIL</span>
          </div>
          <div style="font-size:12px; color:#cbd5e1; margin-top:4px;">
            Current: <b style="color:#fde68a;">Rusty Nail LV. ${gwState.nailLevel}/${MAX_NAIL_LEVEL}</b> (+${curBonus}% Rarity)<br>
            Next: <b style="color:#4ade80;">${isMax ? "MAX LEVEL REACHED" : `Rusty Nail LV. ${gwState.nailLevel + 1} (+${nextBonus}% Rarity, +8% Value)`}</b>
          </div>
        </div>
        <button class="mini-btn" id="upgNailBtn" ${isMax || gwState.workshopLevel < 1 ? "disabled" : ""}>
          ${gwState.workshopLevel < 1 ? "BUILD WORKSHOP" : isMax ? "MAXED" : `LEVEL UP (${cost}G)`}
        </button>
      `;
      const upgNailBtn = document.getElementById("upgNailBtn");
      if (upgNailBtn && !isMax && gwState.workshopLevel >= 1) {
        upgNailBtn.onclick = () => {
          if (!spendGold(cost)) {
            logToQuarry(`[!] Need ${cost}G to level up Rusty Nail to LV. ${gwState.nailLevel + 1}!`, "#f87171");
            return;
          }
          gwState.nailLevel += 1;
          saveGwState(true);
          logToQuarry(`[+] Leveled up to Rusty Nail LV. ${gwState.nailLevel}!`, "#c084fc");
          renderAllGemWorkshopUI();
        };
      }
    }

    const sellGemsCard = document.getElementById("gwSellGemsCard");
    if (sellGemsCard) {
      const bagVal = getChiseledBagTotalValue();
      const totalGemsInBag = Object.values(gwState.chiseledGems).reduce((a, b) => a + b, 0);
      sellGemsCard.innerHTML = `
        <div>
          <div style="font-weight:900; font-size:15px; color:#22d3ee;">SELL CHISELED GEMS (${totalGemsInBag})</div>
          <div style="font-size:12px; color:#cbd5e1; margin-top:4px;">Cash in all graded gems from your Gem Workshop case (${getValueMultiplier()}x Multiplier).</div>
        </div>
        <button class="mini-btn" id="sellChiseledGemsBtn" ${bagVal <= 0 ? "disabled" : ""}>
          SELL GEMS (${bagVal}G)
        </button>
      `;
      const sellBtn = document.getElementById("sellChiseledGemsBtn");
      if (sellBtn && bagVal > 0) {
        sellBtn.onclick = () => {
          addGold(bagVal);
          for (const t of CHISELED_GEM_TIERS) gwState.chiseledGems[t.id] = 0;
          saveGwState(true);
          logToQuarry(`[+] Sold chiseled gem collection for +${bagVal}G!`, "#fbbf24");
          renderAllGemWorkshopUI();
        };
      }
    }
  }

  function renderAddonsWorkshopCard() {
    const grid = document.getElementById("addonsWorkshopGrid");
    if (!grid) return;

    let card = document.getElementById("gwWorkshopAddonCard");
    if (!card) {
      card = document.createElement("div");
      card.className = "shop-item";
      card.id = "gwWorkshopAddonCard";
      grid.appendChild(card);
    }

    const lvl = gwState.workshopLevel;
    const nextCfg = WORKSHOP_COSTS[lvl];
    const tierSummary = CHISELED_GEM_TIERS.map(
      (t) => `<span style="color:${t.color}; font-weight:800;">${t.name}: ${gwState.chiseledGems[t.id] || 0}</span>`
    ).join(" &bull; ");

    card.innerHTML = `
      <div style="flex:1;">
        <div style="font-weight:900; font-size:15px; color:#38bdf8;">
          GEM WORKSHOP (LV. ${lvl}/${WORKSHOP_MAX_LEVEL}) &nbsp;|&nbsp; <span style="color:#fbbf24; font-size:12px;">Total Gem Rarity: ${gwState.totalGemRarity}</span>
        </div>
        <div style="font-size:12px; color:#cbd5e1; margin-top:4px;">
          ${lvl === 0
            ? (gwState.blueprintOwned ? "Blueprint ready! Construct to unlock the Gem Workshop tab & Rusty Nail LV. 1." : "Buy the Gem Workshop Blueprint in Hudson's Shop first.")
            : WORKSHOP_COSTS[lvl - 1].desc}
        </div>
        <div style="font-size:11px; margin-top:6px; background:#0c120e; border:1px solid #34493b; padding:6px;">
          <b>Gem Case:</b> ${tierSummary}
        </div>
      </div>
      <div style="display:flex; flex-direction:column; gap:6px;">
        <button class="mini-btn" id="buildGwAddonBtn" ${!gwState.blueprintOwned || !nextCfg ? "disabled" : ""}>
          ${!gwState.blueprintOwned
            ? "LOCKED (NEED BLUEPRINT)"
            : nextCfg
              ? `${lvl === 0 ? "BUILD" : "UPGRADE"} (${nextCfg.stone} STN, ${nextCfg.iron} IRN${nextCfg.gems ? `, ${nextCfg.gems} GEM` : ""})`
              : "MAX LEVEL"}
        </button>
        ${lvl > 0 ? `<button class="mini-btn secondary" id="openGwTabQuickBtn">OPEN WORKSHOP TAB</button>` : ""}
      </div>
    `;

    const buildBtn = document.getElementById("buildGwAddonBtn");
    if (buildBtn && gwState.blueprintOwned && nextCfg) {
      buildBtn.onclick = () => {
        const ores = getOreCounts();
        if (ores.stone < nextCfg.stone || ores.iron < nextCfg.iron || ores.gems < nextCfg.gems) {
          logToQuarry(`[!] Need ${nextCfg.stone} STN, ${nextCfg.iron} IRN, ${nextCfg.gems} GEM to build/upgrade Gem Workshop!`, "#f87171");
          return;
        }
        setOreCounts(ores.stone - nextCfg.stone, ores.iron - nextCfg.iron, ores.gems - nextCfg.gems);
        gwState.workshopLevel += 1;
        saveGwState(true);

        if (gwState.workshopLevel === 1) {
          logToQuarry("[*] GEM WORKSHOP BUILT! Top-bar tab unlocked & received Rusty Nail LV. 1!", "#4ade80");
        } else {
          logToQuarry(`[*] GEM WORKSHOP UPGRADED TO LV. ${gwState.workshopLevel}!`, "#38bdf8");
        }
        renderAllGemWorkshopUI();
      };
    }

    const openTabBtn = document.getElementById("openGwTabQuickBtn");
    if (openTabBtn) {
      openTabBtn.onclick = () => {
        document.getElementById("gemWorkshopTabBtn")?.click();
      };
    }
  }

  // --- LIVE FIREBASE LEADERBOARD RENDERER FOR TOTAL GEM RARITY ---
  function renderGemRarityLeaderboard() {
    const head = document.getElementById("leaderboardHead");
    const body = document.getElementById("leaderboardBody");
    if (!head || !body) return;

    head.innerHTML = `
      <tr style="border-bottom:2px solid #3f5747; color:#38bdf8;">
        <th style="padding:8px;">RANK</th>
        <th style="padding:8px;">MINER TAG</th>
        <th style="padding:8px;">CHISEL TOOL</th>
        <th style="padding:8px;">GEMS CHISELED</th>
        <th style="padding:8px;">TOTAL GEM RARITY</th>
        <th style="padding:8px;">RAREST CUT</th>
      </tr>
    `;

    const fb = getFirebaseUserAndDb();
    const currentUid = fb?.user?.uid || null;
    const localMinerTag = document.getElementById("activeMinerBadge")?.textContent || "[NEIL]";
    const localBestTier = gwState.bestGemTierIdx >= 0 ? CHISELED_GEM_TIERS[gwState.bestGemTierIdx] : null;

    const renderRows = (rows) => {
      rows.sort((a, b) => (b.rarity - a.rarity) || (b.count - a.count));
      body.innerHTML = rows
        .slice(0, 25)
        .map(
          (r, i) => `
          <tr style="border-bottom:1px solid #2b3d32; ${r.isYou ? "background:#14261c; font-weight:900;" : ""}">
            <td style="padding:8px; color:#fbbf24;">#${i + 1}</td>
            <td style="padding:8px;">${r.tag} ${r.isYou ? "(YOU)" : ""}</td>
            <td style="padding:8px; color:#cbd5e1;">${r.tool}</td>
            <td style="padding:8px; color:#4ade80;">${r.count}</td>
            <td style="padding:8px; color:#fbbf24; font-weight:900;">${r.rarity.toLocaleString()}</td>
            <td style="padding:8px; color:${r.color}; font-weight:900;">${r.best}</td>
          </tr>
        `
        )
        .join("");
    };

    if (!fb) {
      renderRows([
        {
          tag: localMinerTag,
          tool: getNailLabel(),
          count: gwState.totalChiseled,
          rarity: gwState.totalGemRarity,
          best: localBestTier ? localBestTier.name : "None",
          color: localBestTier ? localBestTier.color : "#9ca3af",
          isYou: true
        }
      ]);
      return;
    }

    body.innerHTML = `<tr><td colspan="6" style="padding:12px; color:#9ca3af;">Loading Firebase Gem Rarity rankings...</td></tr>`;

    fb.db.ref("leaderboard").orderByChild("totalGemRarity").limitToLast(25).once("value")
      .then((snap) => {
        const list = [];
        let foundCurrentUser = false;

        snap.forEach((child) => {
          const uid = child.key;
          const val = child.val() || {};
          const isYou = currentUid && uid === currentUid;
          if (isYou) foundCurrentUser = true;

          const rarity = isYou
            ? Math.max(gwState.totalGemRarity, val.totalGemRarity ?? 0)
            : (val.totalGemRarity ?? 0);
          const count = isYou
            ? Math.max(gwState.totalChiseled, val.totalChiseled ?? 0)
            : (val.totalChiseled ?? 0);
          const nailLv = isYou
            ? Math.max(gwState.nailLevel, val.nailLevel ?? 1)
            : (val.nailLevel ?? 1);
          const bestIdx = isYou
            ? Math.max(gwState.bestGemTierIdx, val.bestGemTierIdx ?? -1)
            : (val.bestGemTierIdx ?? -1);

          const tierObj = bestIdx >= 0 && CHISELED_GEM_TIERS[bestIdx] ? CHISELED_GEM_TIERS[bestIdx] : null;
          const displayTag = val.minerTag || (val.username ? `[${val.username.toUpperCase()}]` : "[MINER]");

          list.push({
            tag: displayTag,
            tool: `Rusty Nail LV. ${nailLv}`,
            count,
            rarity,
            best: tierObj ? tierObj.name : "None",
            color: tierObj ? tierObj.color : "#9ca3af",
            isYou
          });
        });

        if (!foundCurrentUser) {
          list.push({
            tag: localMinerTag,
            tool: getNailLabel(),
            count: gwState.totalChiseled,
            rarity: gwState.totalGemRarity,
            best: localBestTier ? localBestTier.name : "None",
            color: localBestTier ? localBestTier.color : "#9ca3af",
            isYou: true
          });
        }

        renderRows(list);
      })
      .catch(() => {
        renderRows([
          {
            tag: localMinerTag,
            tool: getNailLabel(),
            count: gwState.totalChiseled,
            rarity: gwState.totalGemRarity,
            best: localBestTier ? localBestTier.name : "None",
            color: localBestTier ? localBestTier.color : "#9ca3af",
            isYou: true
          }
        ]);
      });
  }

  function setupProspectorPhilAndLeaderboard() {
    const philTopicBtn = document.querySelector('#philTab .topic-btn[data-topic="gemworkshop"]');
    if (philTopicBtn) {
      philTopicBtn.addEventListener("click", () => {
        const speech = document.getElementById("philSpeech");
        if (speech) {
          speech.innerHTML =
            `"Buy the <b>Gem Workshop Blueprint</b> from Hudson and build it in Add-Ons to unlock the <b>Gem Workshop</b> tab in the top bar and your <b>Rusty Nail LV. 1</b>! ` +
            `Press <b>[Q]</b> or click the bottom toolbar button to swap between your <b>Pickaxe</b> and <b>Rusty Nail</b>. ` +
            `Every cut adds to your <b>Total Gem Rarity</b> on the Firebase Leaderboard (1 pt Cracked up to 60 pts Sovereign)!"`;
        }
      });
    }

    const gemLbBtn = document.querySelector('#leaderboardTab .lb-subtab[data-lbmode="gems"]');
    if (gemLbBtn) {
      gemLbBtn.addEventListener("click", () => {
        document.querySelectorAll("#leaderboardTab .lb-subtab").forEach((b) => b.classList.add("secondary"));
        gemLbBtn.classList.remove("secondary");
        renderGemRarityLeaderboard();
      });
    }

    const syncBtn = document.getElementById("syncScoreBtn");
    if (syncBtn) {
      syncBtn.addEventListener("click", () => {
        syncGemWorkshopToFirebase();
        if (!gemLbBtn?.classList.contains("secondary")) {
          setTimeout(renderGemRarityLeaderboard, 350);
        }
      });
    }
  }

  function renderAllGemWorkshopUI() {
    updateBottomToolbar();
    renderHudsonShopExtensions();
    renderAddonsWorkshopCard();
    renderGemWorkshopTab();
  }

  document.addEventListener("DOMContentLoaded", () => {
    loadGwState();
    renderAllGemWorkshopUI();
    setupProspectorPhilAndLeaderboard();
    initQuarryNailOverlay();

    // Ensure the new top-bar Gem Workshop tab switches panels even if script.js bound tabs earlier
    const gwTabBtn = document.getElementById("gemWorkshopTabBtn");
    if (gwTabBtn) {
      gwTabBtn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
        gwTabBtn.classList.add("active");
        document.getElementById("gemWorkshopTab")?.classList.add("active");
        renderAllGemWorkshopUI();
      });
    }

    // Listen for Firebase Auth state changes to sync & load cloud Gem Workshop progress
    const fb = getFirebaseUserAndDb();
    if (fb && fb.auth) {
      fb.auth.onAuthStateChanged((user) => {
        if (user) {
          loadGemWorkshopFromFirebase(user);
        }
      });
    }

    const switchBtn = document.getElementById("switchToolBtn");
    if (switchBtn) {
      switchBtn.addEventListener("click", () => switchActiveTool());
    }

    window.addEventListener("keydown", (e) => {
      if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
      if (e.key.toLowerCase() === "q" && gwState.workshopLevel >= 1) {
        switchActiveTool();
      }
      if (e.code === "Space" && gwState.activeTool === "nail" && document.getElementById("quarryTab")?.classList.contains("active")) {
        performRustyNailChisel();
      }
    });

    const canvas = document.getElementById("mineCanvas");
    if (canvas) {
      canvas.addEventListener("mousedown", () => {
        if (gwState.activeTool === "nail") performRustyNailChisel();
      });
    }
    const touchChopBtn = document.getElementById("touchChopBtn");
    if (touchChopBtn) {
      touchChopBtn.addEventListener("click", () => {
        if (gwState.activeTool === "nail") performRustyNailChisel();
      });
    }

    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", renderAllGemWorkshopUI);
    });
  });

  window.rockChopperGemWorkshop = {
    state: gwState,
    chisel: performRustyNailChisel,
    switchTool: switchActiveTool,
    syncFirebase: syncGemWorkshopToFirebase,
    refresh: renderAllGemWorkshopUI
  };
})();
