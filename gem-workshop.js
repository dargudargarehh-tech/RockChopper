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
    { stone: 25, iron: 12, gems: 0,  desc: "Unlocks the Rusty Nail & bottom toolbar tool switcher." },
    { stone: 55, iron: 30, gems: 8,  desc: "+20% Rare Gem tier odds & +25% Chiseled Gem sell value." },
    { stone: 95, iron: 55, gems: 22, desc: "+45% Rare Gem tier odds, +50% sell value & double chisel chance." }
  ];

  const STORAGE_KEY = "rockChopperGemWorkshop_v2";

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
    return (level - 1) * 0.12; // +12% rarity luck per Rusty Nail level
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

  // --- FIREBASE REALTIME DATABASE CLOUD SYNC (leaderboard/{uid} & saves/{uid}/gemWorkshop) ---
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
        // First time syncing local gem progress to this Firebase account
        syncGemWorkshopToFirebase();
        return;
      }

      // Merge keeping whichever has higher Total Gem Rarity / Workshop progress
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

  function performRustyNailChisel() {
    if (gwState.workshopLevel < 1) {
      logToQuarry("[!] Build the Gem Workshop Add-On first to use the Rusty Nail!", "#f87171");
      return;
    }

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
    if (!hud || !btn) return;

    if (gwState.workshopLevel < 1) {
      hud.style.display = "none";
      btn.style.display = "none";
      return;
    }

    hud.style.display = "inline-block";
    btn.style.display = "inline-block";

    const nailName = getNailLabel();
    if (gwState.activeTool === "nail") {
      hud.textContent = `TOOL: ${nailName.toUpperCase()}`;
      hud.style.borderColor = "#38bdf8";
      hud.style.color = "#38bdf8";
      btn.textContent = "Switch to Pickaxe [Q]";
      if (touchLabel) touchLabel.textContent = "CHISEL";
    } else {
      hud.textContent = "TOOL: PICKAXE";
      hud.style.borderColor = "#f59e0b";
      hud.style.color = "#fde68a";
      btn.textContent = `Switch to ${nailName} [Q]`;
      if (touchLabel) touchLabel.textContent = "CHOP";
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
          <div style="font-size:12px; color:#cbd5e1; margin-top:4px;">Unlocks the Gem Workshop Add-On and your <b>Rusty Nail LV. 1</b> tool.</div>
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
          <div style="font-weight:900; font-size:15px; color:#c084fc;">LEVEL UP RUSTY NAIL</div>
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
            ? (gwState.blueprintOwned ? "Blueprint ready! Construct to receive Rusty Nail LV. 1." : "Buy the Gem Workshop Blueprint in Hudson's Shop first.")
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
        ${lvl > 0 ? `<button class="mini-btn secondary" id="workshopChiselBtn">CHISEL RAW GEM</button>` : ""}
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
          logToQuarry("[*] GEM WORKSHOP BUILT! Received Rusty Nail LV. 1! Switch tools in the bottom toolbar or press [Q].", "#4ade80");
        } else {
          logToQuarry(`[*] GEM WORKSHOP UPGRADED TO LV. ${gwState.workshopLevel}!`, "#38bdf8");
        }
        renderAllGemWorkshopUI();
      };
    }

    const chiselBtn = document.getElementById("workshopChiselBtn");
    if (chiselBtn) {
      chiselBtn.onclick = performRustyNailChisel;
    }
  }

  // --- LIVE FIREBASE LEADERBOARD RENDERER FOR TOTAL GEM RARITY (leaderboard/{uid}) ---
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

        // Ensure current player always appears even if not logged into Firebase yet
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
            `"Buy the <b>Gem Workshop Blueprint</b> from Hudson, build it in Add-Ons, and you'll get <b>Rusty Nail LV. 1</b>! ` +
            `Press <b>[Q]</b> or use the bottom toolbar to swap between your <b>Pickaxe</b> and <b>Rusty Nail</b>. ` +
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

    // Hook into the existing "SYNC SAVE & SCORE" button so Firebase gets Gem Workshop stats too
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
  }

  document.addEventListener("DOMContentLoaded", () => {
    loadGwState();
    renderAllGemWorkshopUI();
    setupProspectorPhilAndLeaderboard();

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
