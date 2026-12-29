import "./style.css";
import { NadirGame, type HudSnapshot, type RunResult } from "./game/game";
import type { GameMode } from "./game/adaptive";
import {
  BOOKS,
  coverHTML,
  esc,
  loadUnlocked,
  readerHTML,
  saveUnlocked,
  shelfHTML,
  unlockNext,
  vaultHTML,
  type Book,
} from "./ui/books";

const I = {
  soundOn: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
  soundOff: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`,
  book: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
  exit: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>`,
};

const ui = document.getElementById("ui")!;
const vignette = document.getElementById("vignette")!;
const glCanvas = document.getElementById("gl") as HTMLCanvasElement;

let unlocked = loadUnlocked();
let selectedMode: GameMode = "palung";
let toastTimer: number | null = null;
let freshIds: number[] = [];

ui.innerHTML = `
  <section class="screen" id="title-screen">
    <div class="title-top">
      <span class="brand-chip"><i></i>SEMUAIDE GITHUB</span>
      <div class="title-actions">
        <button class="round-btn" id="t-sound" aria-label="Suara">${I.soundOn}</button>
        <button class="round-btn" id="t-books" aria-label="Pustaka Nadir">${I.book}<span class="badge-dot" id="t-book-count">0</span></button>
      </div>
    </div>

    <div class="title-card">
      <p class="eyebrow">THALASSOPHOBIA · SONAR 3D</p>
      <h1>Kapal Selam Nadir</h1>
      <p class="sub">Kemudikan kapal selam mini menuruni palung gelap 3.000m. Pindai dengan <b>Ping Sonar 3D</b>, pulihkan 5 Kotak Hitam, dan aktifkan <b>Mode Senyap</b> saat Leviathan melintas.</p>
      <div class="stat-strip">
        <span class="stat-pill" id="t-adapt">Adaptif Lv.2.5</span>
        <span class="stat-pill amber" id="t-best">Rekor 0m</span>
        <span class="stat-pill" id="t-vault-pill">0/18 Buku</span>
      </div>
      <div class="mode-grid" id="mode-grid">
        <button class="mode-btn active" data-mode="palung"><b>Palung 3000m</b><small>5 Kotak Hitam</small></button>
        <button class="mode-btn" data-mode="ekstrem"><b>Tekanan Ekstrem</b><small>Tegang · 2× Skor</small></button>
        <button class="mode-btn" data-mode="bebas"><b>Selam Bebas</b><small>Jelajah Abisal</small></button>
      </div>
      <button class="cta-btn" id="btn-start">MULAI SELAM</button>
      <p class="title-rules"><b>Joystick</b> kemudi · <b>Ping Sonar</b> pindai 3D · <b>Mode Senyap</b> sembunyi</p>
    </div>
  </section>

  <section class="screen hidden" id="hud-screen">
    <div class="hud-top">
      <div class="hud-left">
        <div class="hud-depth">
          <strong id="h-depth">0m</strong>
          <span id="h-adapt">Lv.2.5</span>
        </div>
        <div class="hud-row">
          <span>Kotak Hitam <b id="h-beacons">0/5</b></span>
          <span id="h-dist">—</span>
        </div>
        <div class="hud-row">
          <span>Lambung</span>
          <div class="hull-pips" id="h-hull"></div>
        </div>
        <div class="depth-prog" aria-label="Progres kedalaman">
          <div class="depth-prog-fill" id="h-depth-bar"></div>
          <span class="depth-tick" style="left:15%"></span>
          <span class="depth-tick" style="left:35%"></span>
          <span class="depth-tick" style="left:55%"></span>
          <span class="depth-tick" style="left:75%"></span>
          <span class="depth-tick" style="left:95%"></span>
        </div>
      </div>

      <div class="hud-right">
        <div class="hud-right-btns">
          <span class="hud-brand">SEMUAIDE GITHUB</span>
          <button class="round-btn" id="h-sound" aria-label="Suara">${I.soundOn}</button>
          <button class="round-btn" id="h-exit" aria-label="Kembali ke menu">${I.exit}</button>
        </div>
        <div class="radar-box">
          <canvas id="radar" width="152" height="152"></canvas>
          <div class="noise-bar"><div class="noise-fill" id="h-noise"></div></div>
          <span class="noise-label" id="h-noise-txt">SUARA RENDAH</span>
        </div>
      </div>
    </div>

    <div class="hud-mid">
      <div class="toast" id="h-toast"><b id="toast-t"></b><small id="toast-d"></small></div>
      <div class="perk-strip" id="h-perks"></div>
    </div>

    <div class="hud-bottom">
      <div class="joy-zone" id="joy-zone" aria-label="Joystick kemudi">
        <div class="joy-knob" id="joy-knob"></div>
        <span class="joy-hint">KEMUDI</span>
      </div>
      <div class="action-stack">
        <button class="act-btn" id="btn-sonar">
          <b>PING SONAR</b>
          <small id="sonar-sub">Pindai 3D siap</small>
          <div class="act-meter"><i id="sonar-meter"></i></div>
        </button>
        <button class="act-btn silent-btn" id="btn-silent">
          <b>MODE SENYAP</b>
          <small id="silent-sub">Matikan mesin &amp; lampu</small>
          <div class="act-meter"><i id="silent-meter"></i></div>
        </button>
      </div>
    </div>
  </section>

  <div id="overlay"></div>
`;

const titleScreen = document.getElementById("title-screen")!;
const hudScreen = document.getElementById("hud-screen")!;
const overlay = document.getElementById("overlay")!;

const elDepth = document.getElementById("h-depth")!;
const elAdapt = document.getElementById("h-adapt")!;
const elBeacons = document.getElementById("h-beacons")!;
const elDist = document.getElementById("h-dist")!;
const elHull = document.getElementById("h-hull")!;
const elNoise = document.getElementById("h-noise")!;
const elNoiseTxt = document.getElementById("h-noise-txt")!;
const elToast = document.getElementById("h-toast")!;
const elToastT = document.getElementById("toast-t")!;
const elToastD = document.getElementById("toast-d")!;
const elPerks = document.getElementById("h-perks")!;
const btnSonar = document.getElementById("btn-sonar")!;
const elSonarSub = document.getElementById("sonar-sub")!;
const elSonarMeter = document.getElementById("sonar-meter")!;
const btnSilent = document.getElementById("btn-silent")!;
const elSilentSub = document.getElementById("silent-sub")!;
const elSilentMeter = document.getElementById("silent-meter")!;

const game = new NadirGame(glCanvas, {
  onHud: updateHud,
  onToast: showToast,
  onEnd: showEndModal,
});
game.setRadarCanvas(document.getElementById("radar") as HTMLCanvasElement);

function syncTitleStats() {
  document.getElementById("t-book-count")!.textContent = String(unlocked.length);
  document.getElementById("t-vault-pill")!.textContent = `${unlocked.length}/${BOOKS.length} Buku`;
  document.getElementById("t-adapt")!.textContent = `Adaptif Lv.${game.adaptive.getDisplayLevel(selectedMode)}`;
  document.getElementById("t-best")!.textContent = `Rekor ${game.adaptive.state.bestDepth}m`;
}
syncTitleStats();

function syncSoundIcons() {
  const icon = game.audio.isMuted() ? I.soundOff : I.soundOn;
  document.getElementById("t-sound")!.innerHTML = icon;
  document.getElementById("h-sound")!.innerHTML = icon;
}

document.getElementById("t-sound")!.addEventListener("click", () => {
  game.audio.toggleMute();
  syncSoundIcons();
});
document.getElementById("h-sound")!.addEventListener("click", () => {
  game.audio.toggleMute();
  syncSoundIcons();
});

document.querySelectorAll<HTMLButtonElement>("#mode-grid .mode-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    selectedMode = (btn.dataset.mode as GameMode) || "palung";
    document.querySelectorAll("#mode-grid .mode-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    syncTitleStats();
  });
});

document.getElementById("btn-start")!.addEventListener("click", () => {
  titleScreen.classList.add("hidden");
  hudScreen.classList.remove("hidden");
  overlay.innerHTML = "";
  game.startRun(selectedMode);
});

document.getElementById("h-exit")!.addEventListener("click", () => {
  game.stopRun();
  vignette.classList.remove("silent", "danger");
  hudScreen.classList.add("hidden");
  titleScreen.classList.remove("hidden");
  syncTitleStats();
});

btnSonar.addEventListener("click", () => game.triggerSonar());
btnSilent.addEventListener("click", () => game.toggleSilent());

// One-finger Touch Joystick
const joyZone = document.getElementById("joy-zone")!;
const joyKnob = document.getElementById("joy-knob")!;
let joyPointer: number | null = null;

function handleJoyMove(clientX: number, clientY: number) {
  const rect = joyZone.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxR = rect.width * 0.36;
  let dx = clientX - cx;
  let dy = clientY - cy;
  const len = Math.hypot(dx, dy);
  if (len > maxR) {
    dx = (dx / len) * maxR;
    dy = (dy / len) * maxR;
  }
  joyKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  game.setJoystick(dx / maxR, -dy / maxR);
}

joyZone.addEventListener("pointerdown", (e) => {
  joyPointer = e.pointerId;
  joyZone.setPointerCapture(e.pointerId);
  handleJoyMove(e.clientX, e.clientY);
});
joyZone.addEventListener("pointermove", (e) => {
  if (e.pointerId !== joyPointer) return;
  handleJoyMove(e.clientX, e.clientY);
});
const resetJoy = (e: PointerEvent) => {
  if (e.pointerId !== joyPointer) return;
  joyPointer = null;
  joyKnob.style.transform = "translate(-50%, -50%)";
  game.setJoystick(0, 0);
};
joyZone.addEventListener("pointerup", resetJoy);
joyZone.addEventListener("pointercancel", resetJoy);

function showToast(title: string, detail: string, tone: "cyan" | "amber" | "crimson" | "emerald") {
  elToast.className = `toast show ${tone}`;
  elToastT.textContent = title;
  elToastD.textContent = detail;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    elToast.classList.remove("show");
  }, 2700);
}

function updateHud(h: HudSnapshot) {
  elDepth.textContent = `${h.depthM}m`;
  const dBar = document.getElementById("h-depth-bar");
  if (dBar) dBar.style.width = `${Math.min(100, (h.depthM / 3000) * 100)}%`;
  elAdapt.textContent = `Lv.${h.adaptiveLevel}`;
  elBeacons.textContent = `${h.beaconsFound}/${h.beaconsTotal}`;
  elDist.textContent = h.nextBeaconDist > 0 ? `Suar ${h.nextBeaconDist}m` : "Tuntas";

  let pips = "";
  for (let i = 0; i < h.maxHull; i++) {
    const on = i < h.hull;
    const low = on && h.hull === 1;
    pips += `<span class="hull-pip${on ? (low ? " low" : " on") : ""}"></span>`;
  }
  elHull.innerHTML = pips;

  elNoise.style.width = `${Math.round(h.noise01 * 100)}%`;
  elNoise.style.background =
    h.noise01 > 0.65 ? "#fb3b5c" : h.noise01 > 0.35 ? "#f59e0b" : h.silentMode ? "#34d399" : "#22d3ee";
  elNoiseTxt.textContent =
    h.leviathanState === "hunt"
      ? "LEVIATHAN MEMBURU!"
      : h.silentMode
        ? "SENYAP AKTIF"
        : h.noise01 > 0.6
          ? "BISING TINGGI"
          : "SUARA AMAN";
  elNoiseTxt.style.color = h.leviathanState === "hunt" ? "#fda4af" : h.silentMode ? "#6ee7b7" : "#8ab4c9";

  elSonarMeter.style.width = `${Math.round(h.sonarCd01 * 100)}%`;
  elSonarSub.textContent = h.sonarReady ? "Pindai 3D siap" : "Mengisi sonar…";

  btnSilent.classList.toggle("on", h.silentMode);
  elSilentMeter.style.width = `${Math.round(h.silentBuf01 * 100)}%`;
  elSilentSub.textContent = h.silentMode ? "Mesin & lampu mati" : "Matikan mesin & lampu";

  vignette.classList.toggle("silent", h.silentMode);
  vignette.classList.toggle("danger", h.leviathanState === "hunt" || h.danger01 > 0.65);

  elPerks.innerHTML = h.activePerks.map((p) => `<span class="perk-chip">★ ${esc(p)}</span>`).join("");
}

function showEndModal(res: RunResult) {
  vignette.classList.remove("silent", "danger");
  hudScreen.classList.add("hidden");

  // Book rewards: 2-3 books on victory, 1 consolation book on loss!
  const grantCount = res.won
    ? res.mode === "ekstrem"
      ? 3
      : res.mode === "bebas"
        ? 1
        : 2
    : 1;
  const newlyUnlocked = unlockNext(unlocked, grantCount);
  if (newlyUnlocked.length) {
    unlocked = [...unlocked, ...newlyUnlocked.map((b) => b.id)];
    freshIds = newlyUnlocked.map((b) => b.id);
    saveUnlocked(unlocked);
  }
  syncTitleStats();

  const freeWin = res.won && res.mode === "bebas";
  const heading = freeWin
    ? "Penyelaman Bebas Tuntas!"
    : res.won
      ? "Penyelaman Tuntas!"
      : "Lambung Retak di Palung";
  const freeText =
    (res.depthM >= 3000
      ? "Kamu mencapai dasar 3000m."
      : `Penjelajahan selesai di kedalaman ${res.depthM}m.`) +
    (res.beaconsFound > 0
      ? ` Kamu mengumpulkan ${res.beaconsFound}/5 Kotak Hitam.`
      : "");
  const sub = freeWin
    ? freeText
    : res.won
      ? "Semua data Kotak Hitam berhasil diamankan sebelum tekanan abisal menelan kapal selam."
      : "Tekanan palung terlalu berat kali ini — satu buku penghibur tetap berhasil diselamatkan ke Pustaka Nadir.";

  overlay.innerHTML = `
    <div class="end-wrap">
      <div class="end-card">
        <p class="eyebrow">${res.won ? "MISI BERHASIL" : "PENYELAMAN BERAKHIR"} · ADAPTIF LV.${res.adaptiveLevel}</p>
        <h2>${heading}</h2>
        <p class="sub">${sub}</p>
        <div class="end-stats">
          <div class="end-stat"><b>${res.depthM}m</b><small>Kedalaman</small></div>
          <div class="end-stat"><b>${res.beaconsFound}/5</b><small>Kotak Hitam</small></div>
          <div class="end-stat"><b>${res.stealthEscapes}</b><small>Lolos Senyap</small></div>
        </div>
        ${
          newlyUnlocked.length
            ? `<div class="reward-box">
                <h3>${res.won ? "Arsip Pustaka Terbuka!" : "Hadiah Buku Penghibur"}</h3>
                <div class="reward-row">
                  ${newlyUnlocked.map((b) => `<button class="slot" data-open-book="${b.id}">${coverHTML(b)}</button>`).join("")}
                </div>
              </div>`
            : `<div class="reward-box"><h3>Semua 18 Buku Pustaka Nadir Sudah Terbuka!</h3></div>`
        }
        <div class="end-actions">
          <button class="sec-btn" id="end-books">Pustaka (${unlocked.length}/18)</button>
          <button class="cta-btn" style="flex:1.3;padding:12px" id="end-retry">SELAM LAGI</button>
        </div>
      </div>
    </div>
  `;

  overlay.querySelectorAll<HTMLButtonElement>("[data-open-book]").forEach((el) => {
    el.addEventListener("click", () => {
      const b = BOOKS.find((x) => x.id === Number(el.dataset.openBook));
      if (b) openReader(b);
    });
  });

  document.getElementById("end-books")!.addEventListener("click", () => openVault());
  document.getElementById("end-retry")!.addEventListener("click", () => {
    overlay.innerHTML = "";
    hudScreen.classList.remove("hidden");
    game.startRun(selectedMode);
  });
}

// Pustaka Nadir Vault + 6-Chapter Reader
function openVault() {
  titleScreen.classList.add("hidden");
  hudScreen.classList.add("hidden");
  overlay.innerHTML = vaultHTML(unlocked, freshIds);

  let curCat = "Semua";
  let curQ = "";
  const shelf = overlay.querySelector("[data-shelf]")!;

  const drawShelf = () => {
    shelf.innerHTML = shelfHTML(unlocked, freshIds, curCat, curQ);
    shelf.querySelectorAll<HTMLButtonElement>("[data-book]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const b = BOOKS.find((x) => x.id === Number(btn.dataset.book));
        if (b) openReader(b);
      });
    });
  };
  drawShelf();

  overlay.querySelector("[data-vault-back]")!.addEventListener("click", () => {
    freshIds = [];
    overlay.innerHTML = "";
    titleScreen.classList.remove("hidden");
    syncTitleStats();
  });

  overlay.querySelector<HTMLInputElement>("[data-vault-q]")!.addEventListener("input", (e) => {
    curQ = (e.target as HTMLInputElement).value.trim();
    drawShelf();
  });

  overlay.querySelectorAll<HTMLButtonElement>(".chip").forEach((c) => {
    c.addEventListener("click", () => {
      curCat = c.dataset.cat || "Semua";
      overlay.querySelectorAll(".chip").forEach((x) => x.classList.remove("on"));
      c.classList.add("on");
      drawShelf();
    });
  });
}

function openReader(b: Book) {
  const holder = document.createElement("div");
  holder.innerHTML = readerHTML(b);
  const wrap = holder.firstElementChild as HTMLElement;
  document.body.appendChild(wrap);
  wrap.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    if (t === wrap || t.closest("[data-close-reader]")) {
      wrap.remove();
    }
  });
}

document.getElementById("t-books")!.addEventListener("click", () => openVault());
