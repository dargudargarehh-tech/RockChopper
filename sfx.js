(() => {
  const STORAGE_KEY = "rockChopperSfxMuted_v1";
  let muted = localStorage.getItem(STORAGE_KEY) === "true";
  let audioCtx = null;

  function getCtx() {
    if (muted) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone({ type = "square", startFreq = 440, endFreq = 220, duration = 0.08, gain = 0.14, delay = 0 }) {
    const ctx = getCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    vol.gain.setValueAtTime(gain, now);
    vol.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(vol);
    vol.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration);
  }

  function playNoise({ duration = 0.06, gain = 0.12, filterFreq = 900, delay = 0 }) {
    const ctx = getCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const bufferSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(filterFreq, now);

    const vol = ctx.createGain();
    vol.gain.setValueAtTime(gain, now);
    vol.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(filter);
    filter.connect(vol);
    vol.connect(ctx.destination);

    noise.start(now);
    noise.stop(now + duration);
  }

  const sfx = {
    isMuted() {
      return muted;
    },

    setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      try {
        localStorage.setItem(STORAGE_KEY, String(muted));
      } catch (_) {}
      const btn = document.getElementById("toggleSfxBtn");
      if (btn) btn.textContent = muted ? "SFX: OFF" : "SFX: ON";
    },

    toggleMute() {
      this.setMuted(!muted);
      if (!muted) this.click();
    },

    click() {
      playTone({ type: "square", startFreq: 660, endFreq: 880, duration: 0.045, gain: 0.08 });
    },

    swing() {
      playTone({ type: "triangle", startFreq: 260, endFreq: 110, duration: 0.07, gain: 0.11 });
    },

    rockHit() {
      playNoise({ duration: 0.055, gain: 0.15, filterFreq: 750 });
      playTone({ type: "square", startFreq: 190, endFreq: 85, duration: 0.065, gain: 0.13 });
    },

    rockBreak() {
      playNoise({ duration: 0.14, gain: 0.2, filterFreq: 520 });
      playTone({ type: "sawtooth", startFreq: 160, endFreq: 48, duration: 0.16, gain: 0.16 });
    },

    gemBreak() {
      playTone({ type: "sine", startFreq: 780, endFreq: 1180, duration: 0.08, gain: 0.13, delay: 0 });
      playTone({ type: "triangle", startFreq: 1180, endFreq: 1560, duration: 0.12, gain: 0.12, delay: 0.05 });
    },

    nailChisel() {
      playTone({ type: "square", startFreq: 1320, endFreq: 620, duration: 0.045, gain: 0.12, delay: 0 });
      playTone({ type: "sine", startFreq: 1680, endFreq: 2100, duration: 0.09, gain: 0.11, delay: 0.04 });
    },

    coins() {
      playTone({ type: "square", startFreq: 987.77, endFreq: 987.77, duration: 0.06, gain: 0.11, delay: 0 });
      playTone({ type: "square", startFreq: 1318.51, endFreq: 1318.51, duration: 0.14, gain: 0.11, delay: 0.06 });
    },

    levelUp() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        playTone({ type: "square", startFreq: freq, endFreq: freq, duration: 0.09, gain: 0.12, delay: i * 0.07 });
      });
    },

    bossAlert() {
      playTone({ type: "sawtooth", startFreq: 140, endFreq: 95, duration: 0.18, gain: 0.18, delay: 0 });
      playTone({ type: "sawtooth", startFreq: 120, endFreq: 75, duration: 0.24, gain: 0.18, delay: 0.18 });
    },

    error() {
      playTone({ type: "sawtooth", startFreq: 180, endFreq: 120, duration: 0.11, gain: 0.12 });
    }
  };

  function watchStatChanges() {
    let lastGold = null;
    let lastLevel = null;
    let lastStone = null;
    let lastIron = null;
    let lastGems = null;

    const readNum = (id) => {
      const el = document.getElementById(id);
      return el ? parseInt(String(el.textContent || "").replace(/[^\d]/g, ""), 10) || 0 : 0;
    };

    const observer = new MutationObserver(() => {
      const gold = readNum("goldText");
      const level = readNum("rpgLevel");
      const stone = readNum("invStone");
      const iron = readNum("invIron");
      const gems = readNum("invGems");

      if (lastGold !== null && gold > lastGold) sfx.coins();
      if (lastLevel !== null && level > lastLevel) sfx.levelUp();

      if (lastGems !== null && gems > lastGems) {
        sfx.gemBreak();
      } else if (
        (lastStone !== null && stone > lastStone) ||
        (lastIron !== null && iron > lastIron)
      ) {
        sfx.rockBreak();
      }

      lastGold = gold;
      lastLevel = level;
      lastStone = stone;
      lastIron = iron;
      lastGems = gems;
    });

    ["goldText", "rpgLevel", "invStone", "invIron", "invGems"].forEach((id) => {
      const el = document.getElementById(id);
      if (el) observer.observe(el, { childList: true, characterData: true, subtree: true });
    });

    lastGold = readNum("goldText");
    lastLevel = readNum("rpgLevel");
    lastStone = readNum("invStone");
    lastIron = readNum("invIron");
    lastGems = readNum("invGems");
  }

  function wireQuarryTriggers() {
    const isNailEquipped = () => window.equippedQuarryTool === "nail";

    const triggerSwingSound = () => {
      const targetText = String(document.getElementById("targetRockInfo")?.textContent || "").toLowerCase();
      const nearTarget = targetText && !targetText.includes("walk near");

      if (isNailEquipped()) {
        sfx.nailChisel();
      } else if (nearTarget) {
        sfx.rockHit();
      } else {
        sfx.swing();
      }
    };

    const canvas = document.getElementById("mineCanvas");
    if (canvas) {
      canvas.addEventListener("mousedown", triggerSwingSound);
    }

    const touchChopBtn = document.getElementById("touchChopBtn");
    if (touchChopBtn) {
      touchChopBtn.addEventListener("click", triggerSwingSound);
    }

    window.addEventListener("keydown", (e) => {
      if (!e || ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
      if (e.code === "Space" && document.getElementById("quarryTab")?.classList.contains("active")) {
        triggerSwingSound();
      }
    });

    const bossBtn = document.getElementById("summonBossBtn");
    if (bossBtn) {
      bossBtn.addEventListener("click", () => sfx.bossAlert());
    }

    document.addEventListener("click", (e) => {
      const btn = e.target?.closest("button");
      if (!btn || btn.id === "touchChopBtn" || btn.id === "summonBossBtn" || btn.id === "toggleSfxBtn") return;
      sfx.click();
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    const toggleBtn = document.getElementById("toggleSfxBtn");
    if (toggleBtn) {
      toggleBtn.textContent = muted ? "SFX: OFF" : "SFX: ON";
      toggleBtn.addEventListener("click", () => sfx.toggleMute());
    }
    watchStatChanges();
    wireQuarryTriggers();
  });

  window.rockChopperSfx = sfx;
})();
