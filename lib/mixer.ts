"use client";

import { getEngine } from "./audio/engine";
import { SOUND_IDS, zeroVolumes, type SoundId, type Volumes } from "./sounds";
import { mixerStore } from "./stores";

// 믹서 조작 — 모두 사용자 입력(클릭·키) 안에서 불리므로 여기서 오디오를 깨웁니다.

export function soundOn() {
  getEngine().ensure();
  mixerStore.set((m) => {
    const anyOn = SOUND_IDS.some((id) => m.volumes[id] > 0);
    return {
      ...m,
      muted: false,
      volumes: anyOn ? m.volumes : { ...zeroVolumes(), rain: 0.5 },
    };
  });
}

export function toggleMute() {
  const m = mixerStore.get();
  if (m.muted || getEngine().getStatus() !== "running") soundOn();
  else mixerStore.set({ ...m, muted: true });
}

export function setVolume(id: SoundId, value: number) {
  getEngine().ensure();
  const v = Math.min(1, Math.max(0, value));
  mixerStore.set((m) => ({
    ...m,
    muted: v > 0 ? false : m.muted,
    volumes: { ...m.volumes, [id]: v },
    memory: v > 0 ? { ...m.memory, [id]: v } : m.memory,
  }));
}

export function toggleSound(id: SoundId) {
  const m = mixerStore.get();
  if (m.volumes[id] > 0 && !m.muted) setVolume(id, 0);
  else setVolume(id, m.volumes[id] > 0 ? m.volumes[id] : m.memory[id] > 0 ? m.memory[id] : 0.5);
}

export function setMaster(value: number) {
  getEngine().ensure();
  mixerStore.set((m) => ({ ...m, master: Math.min(1, Math.max(0, value)), muted: false }));
}

export function applyMix(volumes: Partial<Volumes>) {
  getEngine().ensure();
  const next = { ...zeroVolumes(), ...volumes };
  mixerStore.set((m) => ({
    ...m,
    muted: false,
    volumes: next,
    memory: { ...m.memory, ...volumes },
  }));
}

export function stopAll() {
  mixerStore.set((m) => ({ ...m, volumes: zeroVolumes() }));
}

export function sameMix(a: Volumes, b: Partial<Volumes>): boolean {
  return SOUND_IDS.every((id) => Math.abs(a[id] - (b[id] ?? 0)) < 0.011);
}
