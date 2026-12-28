export type GameMode = "palung" | "ekstrem" | "bebas";

export interface AdaptiveState {
  level: number; // 1.0 .. 10.0
  beaconCount: number;
  avgBeaconSec: number;
  stealthEscapes: number;
  hullHits: number;
  consecutiveMistakes: number;
  consecutiveClean: number;
  runsCompleted: number;
  runsFailed: number;
  bestDepth: number;
  bestScore: number;
}

export interface AdaptiveParams {
  effectiveLevel: number;
  trenchHalfWidth: number;
  leviathanHearing: number;
  leviathanSpeed: number;
  silentBufferSec: number;
  guideBrightness: number;
  sonarCooldownSec: number;
  pressureCreakInterval: number;
  fogDensity: number;
}

export interface AdaptiveShift {
  direction: "up" | "down";
  level: number;
  title: string;
  detail: string;
}

export const ADAPTIVE_KEY = "nadir-adaptive-v1";

const DEFAULT_STATE: AdaptiveState = {
  level: 2.5,
  beaconCount: 0,
  avgBeaconSec: 26,
  stealthEscapes: 0,
  hullHits: 0,
  consecutiveMistakes: 0,
  consecutiveClean: 0,
  runsCompleted: 0,
  runsFailed: 0,
  bestDepth: 0,
  bestScore: 0,
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export class AdaptiveEngine {
  state: AdaptiveState;

  constructor() {
    this.state = this.load();
  }

  private load(): AdaptiveState {
    try {
      const raw = JSON.parse(localStorage.getItem(ADAPTIVE_KEY) || "null");
      if (raw && typeof raw === "object") {
        return {
          level: clamp(Number(raw.level) || 2.5, 1, 10),
          beaconCount: Number(raw.beaconCount) || 0,
          avgBeaconSec: Number(raw.avgBeaconSec) || 26,
          stealthEscapes: Number(raw.stealthEscapes) || 0,
          hullHits: Number(raw.hullHits) || 0,
          consecutiveMistakes: Number(raw.consecutiveMistakes) || 0,
          consecutiveClean: Number(raw.consecutiveClean) || 0,
          runsCompleted: Number(raw.runsCompleted) || 0,
          runsFailed: Number(raw.runsFailed) || 0,
          bestDepth: Number(raw.bestDepth) || 0,
          bestScore: Number(raw.bestScore) || 0,
        };
      }
    } catch {
      /* ignore */
    }
    return { ...DEFAULT_STATE };
  }

  save() {
    try {
      localStorage.setItem(ADAPTIVE_KEY, JSON.stringify(this.state));
    } catch {
      /* ignore */
    }
  }

  getDisplayLevel(mode: GameMode): number {
    const raw =
      mode === "ekstrem"
        ? clamp(this.state.level + 2.0, 1, 10)
        : mode === "bebas"
          ? 1.0
          : this.state.level;
    return Math.round(raw * 10) / 10;
  }

  getParams(mode: GameMode): AdaptiveParams {
    const eff =
      mode === "ekstrem"
        ? clamp(this.state.level + 2.0, 1, 10)
        : mode === "bebas"
          ? 1.0
          : this.state.level;
    const t = (eff - 1) / 9; // 0..1

    return {
      effectiveLevel: eff,
      trenchHalfWidth: 16.5 - t * 4.8, // 16.5m down to 11.7m
      leviathanHearing: 0.55 + t * 0.95, // acoustic multiplier
      leviathanSpeed: mode === "bebas" ? 6.5 : 8.2 + t * 7.2,
      silentBufferSec: mode === "bebas" ? 45 : 15.5 - t * 5.0, // 15.5s down to 10.5s
      guideBrightness: 1.55 - t * 0.85, // brighter when lower level
      sonarCooldownSec: mode === "bebas" ? 2.2 : 2.5 + t * 1.4, // 2.5s..3.9s
      pressureCreakInterval: 11.5 - t * 6.0,
      fogDensity: mode === "bebas" ? 0.015 : 0.019 + t * 0.012,
    };
  }

  recordBeaconRecovered(secElapsed: number, hadRecentHit: boolean, mode: GameMode): AdaptiveShift | null {
    const prevInt = Math.floor(this.state.level);
    this.state.beaconCount += 1;
    this.state.avgBeaconSec = this.state.avgBeaconSec * 0.72 + secElapsed * 0.28;

    let shift: AdaptiveShift | null = null;
    if (mode !== "bebas") {
      if (!hadRecentHit && secElapsed < 28) {
        this.state.consecutiveClean += 1;
        this.state.consecutiveMistakes = 0;
        const delta = secElapsed < 18 ? 0.65 : 0.45;
        this.state.level = clamp(this.state.level + delta, 1, 10);
        if (Math.floor(this.state.level) > prevInt || this.state.consecutiveClean >= 2) {
          this.state.consecutiveClean = 0;
          shift = {
            direction: "up",
            level: Math.round(this.state.level * 10) / 10,
            title: "Kedalaman Adaptif Naik",
            detail: "Palung menyempit · Leviathan makin peka suara",
          };
        }
      } else if (secElapsed > 42) {
        this.state.level = clamp(this.state.level - 0.3, 1, 10);
      }
    }
    this.save();
    return shift;
  }

  recordStealthEscape(mode: GameMode): AdaptiveShift | null {
    this.state.stealthEscapes += 1;
    this.state.consecutiveMistakes = 0;
    let shift: AdaptiveShift | null = null;
    if (mode !== "bebas") {
      const prevInt = Math.floor(this.state.level);
      this.state.level = clamp(this.state.level + 0.35, 1, 10);
      if (Math.floor(this.state.level) > prevInt) {
        shift = {
          direction: "up",
          level: Math.round(this.state.level * 10) / 10,
          title: "Kedalaman Adaptif Naik",
          detail: "Navigasi senyap mantap · Tekanan meningkat",
        };
      }
    }
    this.save();
    return shift;
  }

  recordHullHit(mode: GameMode): AdaptiveShift | null {
    this.state.hullHits += 1;
    this.state.consecutiveClean = 0;
    this.state.consecutiveMistakes += 1;
    let shift: AdaptiveShift | null = null;
    if (mode !== "bebas" && this.state.consecutiveMistakes >= 2) {
      this.state.consecutiveMistakes = 0;
      const before = this.state.level;
      this.state.level = clamp(this.state.level - 0.9, 1, 10);
      if (this.state.level < before) {
        shift = {
          direction: "down",
          level: Math.round(this.state.level * 10) / 10,
          title: "Arus Penuntun Aktif",
          detail: "Mode Senyap lebih lega · Arus bioluminesens lebih terang",
        };
      }
    }
    this.save();
    return shift;
  }

  recordRunEnd(won: boolean, depth: number, score: number, mode: GameMode): AdaptiveShift | null {
    this.state.bestDepth = Math.max(this.state.bestDepth, Math.round(depth));
    this.state.bestScore = Math.max(this.state.bestScore, Math.round(score));
    let shift: AdaptiveShift | null = null;

    if (mode !== "bebas") {
      if (won) {
        this.state.runsCompleted += 1;
        this.state.consecutiveMistakes = 0;
        const before = this.state.level;
        this.state.level = clamp(this.state.level + 0.7, 1, 10);
        if (this.state.level > before) {
          shift = {
            direction: "up",
            level: Math.round(this.state.level * 10) / 10,
            title: "Kedalaman Adaptif Naik",
            detail: "Penyelaman tuntas · Palung berikutnya lebih menegangkan",
          };
        }
      } else {
        this.state.runsFailed += 1;
        this.state.consecutiveClean = 0;
        const drop = depth < 1200 ? 1.0 : 0.6;
        const before = this.state.level;
        this.state.level = clamp(this.state.level - drop, 1, 10);
        if (this.state.level < before) {
          shift = {
            direction: "down",
            level: Math.round(this.state.level * 10) / 10,
            title: "Kalibrasi Kedalaman Turun",
            detail: "Sonar lebih cepat · Arus bioluminesens diperkuat",
          };
        }
      }
    }
    this.save();
    return shift;
  }
}
