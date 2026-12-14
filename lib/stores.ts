"use client";

import { createPersistentStore } from "./storage";
import {
  PRESETS,
  initialTimerState,
  parseTimerState,
  sanitizeSettings,
  type PresetId,
  type TimerSettings,
  type TimerState,
} from "./timer";
import { emptyStats, parseStats, dayKey, type StatsData } from "./stats";
import { parseVolumes, zeroVolumes, type Volumes } from "./sounds";

/* ───────── 설정 ───────── */

export interface AppSettings extends TimerSettings {
  preset: PresetId;
  chime: boolean;
  chimeVolume: number;
  notifications: boolean;
}

export const defaultSettings = (): AppSettings => ({
  ...PRESETS.classic,
  preset: "classic",
  chime: true,
  chimeVolume: 0.6,
  notifications: false,
});

export const settingsStore = createPersistentStore<AppSettings>({
  key: "settings",
  version: 1,
  defaults: defaultSettings,
  parse(raw) {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Partial<AppSettings>;
    const d = defaultSettings();
    const timer = sanitizeSettings({
      focusMin: r.focusMin ?? d.focusMin,
      shortMin: r.shortMin ?? d.shortMin,
      longMin: r.longMin ?? d.longMin,
      longEvery: r.longEvery ?? d.longEvery,
      autoStartBreaks: r.autoStartBreaks ?? d.autoStartBreaks,
      autoStartFocus: r.autoStartFocus ?? d.autoStartFocus,
    });
    const preset: PresetId =
      r.preset === "classic" || r.preset === "deep" || r.preset === "custom"
        ? r.preset
        : "custom";
    return {
      ...timer,
      preset,
      chime: typeof r.chime === "boolean" ? r.chime : d.chime,
      chimeVolume:
        typeof r.chimeVolume === "number" && Number.isFinite(r.chimeVolume)
          ? Math.min(1, Math.max(0, r.chimeVolume))
          : d.chimeVolume,
      notifications: r.notifications === true,
    };
  },
});

/* ───────── 타이머 ───────── */

export const timerStore = createPersistentStore<TimerState>({
  key: "timer",
  version: 1,
  defaults: () => initialTimerState(defaultSettings()),
  parse: parseTimerState,
});

/* ───────── 소리 믹서 ───────── */

export interface MixerState {
  volumes: Volumes;
  /** 켜기/끄기 토글 시 되돌릴 이전 볼륨 */
  memory: Volumes;
  master: number;
  muted: boolean;
}

export const defaultMixer = (): MixerState => ({
  volumes: { ...zeroVolumes(), rain: 0.5 },
  memory: { ...zeroVolumes(), rain: 0.5 },
  master: 0.8,
  // 처음 방문하면 조용히 시작하고, "소리 켜기"를 눌러야 재생됩니다.
  muted: true,
});

export const mixerStore = createPersistentStore<MixerState>({
  key: "mixer",
  version: 1,
  defaults: defaultMixer,
  parse(raw) {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    const volumes = parseVolumes(r.volumes);
    if (!volumes) return null;
    return {
      volumes,
      memory: parseVolumes(r.memory) ?? volumes,
      master:
        typeof r.master === "number" && Number.isFinite(r.master)
          ? Math.min(1, Math.max(0, r.master))
          : 0.8,
      muted: r.muted === true,
    };
  },
});

/* ───────── 나만의 조합 ───────── */

export interface MixPreset {
  id: string;
  name: string;
  volumes: Volumes;
  createdAt: number;
}

export const MAX_PRESETS = 12;

export const presetsStore = createPersistentStore<MixPreset[]>({
  key: "mix-presets",
  version: 1,
  defaults: () => [],
  parse(raw) {
    if (!Array.isArray(raw)) return null;
    const out: MixPreset[] = [];
    for (const item of raw) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      const volumes = parseVolumes(r.volumes);
      if (typeof r.id !== "string" || typeof r.name !== "string" || !volumes) continue;
      out.push({
        id: r.id,
        name: r.name.slice(0, 30),
        volumes,
        createdAt: typeof r.createdAt === "number" ? r.createdAt : 0,
      });
    }
    return out.slice(0, MAX_PRESETS);
  },
});

/* ───────── 오늘의 할 일 ───────── */

export interface Task {
  id: string;
  text: string;
  done: boolean;
  /** 이 할 일에 집중하며 마친 세션 수 */
  sessions: number;
}

export interface TasksState {
  date: string;
  items: Task[];
  currentId: string | null;
}

export const MAX_TASKS = 30;

export const tasksStore = createPersistentStore<TasksState>({
  key: "tasks",
  version: 1,
  defaults: () => ({ date: "", items: [], currentId: null }),
  parse(raw) {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    if (!Array.isArray(r.items)) return null;
    let items: Task[] = [];
    for (const it of r.items) {
      if (!it || typeof it !== "object") continue;
      const t = it as Record<string, unknown>;
      if (typeof t.id !== "string" || typeof t.text !== "string") continue;
      items.push({
        id: t.id,
        text: t.text.slice(0, 120),
        done: t.done === true,
        sessions:
          typeof t.sessions === "number" && Number.isFinite(t.sessions)
            ? Math.max(0, Math.round(t.sessions))
            : 0,
      });
    }
    const date = typeof r.date === "string" ? r.date : "";
    let currentId = typeof r.currentId === "string" ? r.currentId : null;
    // 날짜가 바뀌면 끝낸 일은 정리하고, 못 끝낸 일은 오늘로 이어갑니다.
    const today = dayKey(new Date());
    if (date && date !== today) {
      items = items.filter((t) => !t.done).map((t) => ({ ...t, sessions: 0 }));
    }
    if (currentId && !items.some((t) => t.id === currentId && !t.done)) currentId = null;
    return { date: today, items: items.slice(0, MAX_TASKS), currentId };
  },
});

/* ───────── 통계 ───────── */

export const statsStore = createPersistentStore<StatsData>({
  key: "stats",
  version: 1,
  defaults: emptyStats,
  parse: parseStats,
});
