"use client";

import { useState, type ComponentType, type FormEvent, type ReactNode } from "react";
import {
  AudioLines,
  AudioWaveform,
  CloudRain,
  Coffee,
  Flame,
  Mountain,
  Plus,
  Trash2,
  Volume2,
  VolumeX,
  Waves,
  Wind,
} from "lucide-react";
import { useEngineStatus } from "./Effects";
import {
  applyMix,
  sameMix,
  setMaster,
  setVolume,
  soundOn,
  stopAll,
  toggleMute,
  toggleSound,
} from "@/lib/mixer";
import { useStore, uid } from "@/lib/storage";
import { BUILTIN_MIXES, SOUNDS, SOUND_IDS, type SoundId } from "@/lib/sounds";
import { MAX_PRESETS, mixerStore, presetsStore } from "@/lib/stores";

const ICONS: Record<SoundId, ComponentType<{ className?: string; "aria-hidden"?: boolean }>> = {
  rain: CloudRain,
  cafe: Coffee,
  waves: Waves,
  fire: Flame,
  wind: Wind,
  white: AudioLines,
  pink: AudioWaveform,
  brown: Mountain,
};

function Slider({
  value,
  onChange,
  label,
  disabled,
}: {
  value: number;
  onChange: (v: number) => void;
  label: string;
  disabled?: boolean;
}) {
  const pct = Math.round(value * 100);
  return (
    <input
      type="range"
      min={0}
      max={100}
      step={1}
      value={pct}
      disabled={disabled}
      aria-label={label}
      aria-valuetext={`${pct}%`}
      onChange={(e) => onChange(Number(e.target.value) / 100)}
      className="slider"
      style={{ ["--fill" as string]: `${pct}%` }}
    />
  );
}

/** 소리가 꺼져 있거나 브라우저가 오디오를 멈춰 둔 상태를 알려 주는 안내 */
export function SoundGate({ compact = false }: { compact?: boolean }) {
  const status = useEngineStatus();
  const mixer = useStore(mixerStore);
  if (status === "unsupported") {
    return compact ? null : (
      <p className="rounded-2xl border border-amber-200/20 bg-amber-200/10 px-4 py-3 text-sm leading-relaxed text-amber-50/90">
        이 브라우저는 Web Audio를 지원하지 않아 배경 소리를 낼 수 없어요. 타이머와 기록은 그대로 쓸 수 있어요.
      </p>
    );
  }
  const needsResume = !mixer.muted && status !== "running";
  if (!mixer.muted && !needsResume) return null;
  if (compact) {
    return (
      <button
        type="button"
        onClick={soundOn}
        className="press flex h-10 items-center gap-2 rounded-full bg-white/90 px-4 text-sm font-medium text-[#14110d] shadow-[0_10px_30px_-12px_rgba(0,0,0,0.6)] hover:bg-white animate-rise"
      >
        <Volume2 className="size-4" aria-hidden="true" />
        {needsResume ? "소리 다시 켜기" : "소리 켜기"}
      </button>
    );
  }
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--accent)]/25 bg-[var(--accent)]/[0.07] px-4 py-3">
      <p className="text-sm leading-relaxed text-white/80">
        {needsResume
          ? "브라우저가 소리를 잠시 멈췄어요. 버튼을 눌러 다시 들려 드릴게요."
          : "지금은 조용해요. 소리를 켜면 아래 조합이 천천히 들려요."}
      </p>
      <button
        type="button"
        onClick={soundOn}
        className="press flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 text-sm font-medium text-[var(--accent-ink)] hover:brightness-105"
      >
        <Volume2 className="size-4" aria-hidden="true" />
        소리 켜기
      </button>
    </div>
  );
}

/** 음량을 네 칸 막대로 — 재생 중이면 살짝 일렁입니다 */
function Level({ value, playing }: { value: number; playing: boolean }) {
  const filled = value > 0 ? Math.max(1, Math.ceil(value * 4)) : 0;
  return (
    <span className="flex h-4 items-end gap-[3px]" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => {
        const on = i < filled;
        return (
          <span
            key={i}
            className={`w-[3px] rounded-full transition-colors duration-300 ${on ? "bg-[var(--accent)]" : "bg-white/15"} ${
              on && playing ? "level-bar motion-reduce:animate-none" : ""
            }`}
            style={{ height: `${6 + i * 3}px`, animationDelay: on && playing ? `${i * 0.17}s` : undefined }}
          />
        );
      })}
    </span>
  );
}

function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-2">
      <h3 className="eyebrow">{children}</h3>
      {aside}
    </div>
  );
}

function MixIcons({ volumes }: { volumes: Partial<Record<SoundId, number>> }) {
  const ids = SOUND_IDS.filter((id) => (volumes[id] ?? 0) > 0).slice(0, 3);
  return (
    <span className="flex -space-x-1" aria-hidden="true">
      {ids.map((id) => {
        const Icon = ICONS[id];
        return (
          <span key={id} className="grid size-5 place-items-center rounded-full bg-white/10 ring-1 ring-black/20">
            <Icon className="size-3" aria-hidden={true} />
          </span>
        );
      })}
    </span>
  );
}

function BuiltinMixes() {
  const mixer = useStore(mixerStore);
  return (
    <section>
      <SectionTitle>추천 조합</SectionTitle>
      <div className="flex flex-wrap gap-2" role="group" aria-label="추천 조합">
        {BUILTIN_MIXES.map((m) => {
          const active = !mixer.muted && sameMix(mixer.volumes, m.volumes);
          return (
            <button
              key={m.id}
              type="button"
              aria-pressed={active}
              onClick={() => applyMix(m.volumes)}
              className={`press flex h-10 items-center gap-2 rounded-full border pl-1.5 pr-3.5 text-[13px] ${
                active
                  ? "border-[var(--accent)]/55 bg-[var(--accent)]/15 text-white shadow-[0_0_24px_-10px_var(--accent)]"
                  : "border-white/10 bg-white/[0.03] text-white/75 hover:border-white/20 hover:text-white"
              }`}
            >
              <MixIcons volumes={m.volumes} />
              {m.name}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function MyMixes() {
  const mixer = useStore(mixerStore);
  const presets = useStore(presetsStore);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const anyOn = SOUND_IDS.some((id) => mixer.volumes[id] > 0);

  const save = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!anyOn) return setError("먼저 소리를 하나 이상 켜 주세요.");
    if (!trimmed) return setError("조합 이름을 적어 주세요.");
    if (presets.length >= MAX_PRESETS) return setError(`조합은 ${MAX_PRESETS}개까지 저장할 수 있어요.`);
    presetsStore.set((list) => [
      { id: uid(), name: trimmed.slice(0, 30), volumes: { ...mixer.volumes }, createdAt: Date.now() },
      ...list,
    ]);
    setName("");
    setError("");
  };

  return (
    <section>
      <SectionTitle aside={presets.length > 0 ? <span className="digits font-display text-xs text-white/50">{presets.length}/{MAX_PRESETS}</span> : undefined}>
        나만의 조합
      </SectionTitle>
      <form onSubmit={save} className="flex gap-2">
        <label htmlFor="mix-name" className="sr-only">
          저장할 조합 이름
        </label>
        <input
          id="mix-name"
          value={name}
          maxLength={30}
          onChange={(e) => {
            setName(e.target.value);
            if (error) setError("");
          }}
          placeholder="예: 새벽 도서관"
          className="field h-11 flex-1 px-3.5"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "mix-error" : undefined}
        />
        <button
          type="submit"
          className="press flex h-11 shrink-0 items-center gap-1.5 rounded-[0.875rem] bg-white/[0.1] px-3.5 text-sm text-white hover:bg-white/[0.16]"
        >
          <Plus className="size-4" aria-hidden="true" />
          저장
          <span className="sr-only">: 지금 조합</span>
        </button>
      </form>
      {error && (
        <p id="mix-error" role="alert" className="mt-1.5 text-xs text-amber-200">
          {error}
        </p>
      )}
      {presets.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-white/12 px-4 py-4 text-center text-[13px] leading-relaxed text-white/60">
          마음에 드는 소리 조합을 만들고
          <br />
          이름을 붙여 저장해 두세요.
        </p>
      ) : (
        <ul className="mt-3 space-y-1.5">
          {presets.map((p) => {
            const active = !mixer.muted && sameMix(mixer.volumes, p.volumes);
            const parts = SOUND_IDS.filter((id) => p.volumes[id] > 0)
              .map((id) => SOUNDS[id].label)
              .join(" · ");
            return (
              <li
                key={p.id}
                className={`group flex items-center gap-2 rounded-2xl border py-1 pl-1 pr-1.5 transition animate-rise ${
                  active ? "border-[var(--accent)]/45 bg-[var(--accent)]/10" : "border-white/[0.07] bg-white/[0.03] hover:bg-white/[0.05]"
                }`}
              >
                <button
                  type="button"
                  onClick={() => applyMix(p.volumes)}
                  className="press flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 text-left"
                  aria-label={`${p.name} 조합 불러오기`}
                >
                  <MixIcons volumes={p.volumes} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm text-white">{p.name}</span>
                    <span className="block truncate text-xs text-white/55">{parts || "모든 소리 꺼짐"}</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => presetsStore.set((list) => list.filter((x) => x.id !== p.id))}
                  className="icon-btn size-10 shrink-0 text-white/50 hover:bg-white/10"
                  aria-label={`${p.name} 조합 삭제`}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default function SoundPanel() {
  const mixer = useStore(mixerStore);
  const status = useEngineStatus();
  const unsupported = status === "unsupported";
  const anyOn = SOUND_IDS.some((id) => mixer.volumes[id] > 0);
  const audible = !mixer.muted && status === "running";

  return (
    <div className="space-y-6">
      <SoundGate />

      {/* 전체 볼륨 */}
      <div className="flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-white/[0.035] py-2 pl-2 pr-4">
        <button
          type="button"
          onClick={toggleMute}
          disabled={unsupported}
          className={`press grid size-11 shrink-0 place-items-center rounded-xl disabled:opacity-40 ${
            audible ? "bg-[var(--accent)]/15 text-[var(--accent)]" : "bg-white/[0.07] text-white/75 hover:bg-white/[0.12]"
          }`}
          aria-label={mixer.muted ? "소리 켜기 (M)" : "음소거 (M)"}
          aria-pressed={!mixer.muted}
          title={mixer.muted ? "소리 켜기 (M)" : "음소거 (M)"}
        >
          {mixer.muted ? <VolumeX className="size-5" aria-hidden="true" /> : <Volume2 className="size-5" aria-hidden="true" />}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-white/80">전체 볼륨</span>
            <span className="digits font-display text-white/60">{Math.round(mixer.master * 100)}%</span>
          </div>
          <Slider value={mixer.master} onChange={setMaster} label="전체 볼륨" disabled={unsupported} />
        </div>
      </div>

      {!unsupported && <BuiltinMixes />}

      {/* 개별 소리 */}
      <section>
        <SectionTitle
          aside={
            anyOn ? (
              <button
                type="button"
                onClick={stopAll}
                className="hit rounded-md text-xs text-white/60 underline-offset-4 transition hover:text-white hover:underline"
              >
                모두 끄기
              </button>
            ) : undefined
          }
        >
          소리 섞기
        </SectionTitle>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1">
          {SOUND_IDS.map((id) => {
            const meta = SOUNDS[id];
            const Icon = ICONS[id];
            const v = mixer.volumes[id];
            const on = v > 0;
            const playing = on && audible;
            return (
              <li
                key={id}
                className={`relative overflow-hidden rounded-2xl border py-2 pl-2 pr-3.5 transition-[background-color,border-color,box-shadow] duration-300 ${
                  on
                    ? "border-[var(--accent)]/25 bg-white/[0.065] shadow-[0_14px_34px_-22px_var(--accent)]"
                    : "border-white/[0.06] bg-white/[0.025] hover:bg-white/[0.04]"
                }`}
              >
                {on && (
                  <span
                    className="pointer-events-none absolute -left-8 -top-10 size-28 rounded-full animate-fade-in"
                    style={{ background: "radial-gradient(closest-side, color-mix(in oklab, var(--accent) 22%, transparent), transparent)" }}
                    aria-hidden="true"
                  />
                )}
                <div className="relative flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => toggleSound(id)}
                    disabled={unsupported}
                    aria-pressed={on}
                    aria-label={`${meta.label} ${on ? "끄기" : "켜기"}`}
                    className={`press grid size-11 shrink-0 place-items-center rounded-xl disabled:opacity-40 ${
                      on
                        ? "bg-[var(--accent)]/[0.18] text-[var(--accent)] ring-1 ring-[var(--accent)]/35"
                        : "bg-white/[0.06] text-white/70 hover:bg-white/[0.11] hover:text-white"
                    }`}
                  >
                    <Icon className="size-5" aria-hidden={true} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <p className="flex min-w-0 items-baseline gap-2">
                        <span className={`shrink-0 text-sm font-medium ${on ? "text-white" : "text-white/85"}`}>{meta.label}</span>
                        <span className="truncate text-xs text-white/50 sm:max-lg:hidden">{meta.hint}</span>
                      </p>
                      <span className="flex shrink-0 items-center gap-2">
                        <Level value={v} playing={playing} />
                        <span className="digits w-6 text-right font-display text-xs text-white/60" aria-hidden="true">
                          {Math.round(v * 100)}
                        </span>
                      </span>
                    </div>
                    <Slider value={v} onChange={(val) => setVolume(id, val)} label={`${meta.label} 볼륨`} disabled={unsupported} />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {!unsupported && <MyMixes />}
    </div>
  );
}
