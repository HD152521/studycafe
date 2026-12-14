"use client";

import { useId, useState, useSyncExternalStore } from "react";
import { Crosshair, Pause, Play, RotateCcw, Settings2, SkipForward } from "lucide-react";
import { useNow } from "@/lib/clock";
import { userTimerAction } from "@/lib/controller";
import { useStore } from "@/lib/storage";
import { settingsStore, tasksStore, timerStore, type AppSettings } from "@/lib/stores";
import {
  PHASE_LABEL,
  PRESETS,
  formatClock,
  getProgress,
  getRemaining,
  type Phase,
  type PresetId,
} from "@/lib/timer";

export const PHASE_COLOR: Record<Phase, string> = {
  focus: "var(--color-focus)",
  short: "var(--color-short)",
  long: "var(--color-long)",
};

const PHASES: Phase[] = ["focus", "short", "long"];

const noopSubscribe = () => () => {};
/** 하이드레이션이 끝났는지 — 서버 렌더와 첫 클라이언트 렌더에서는 false */
function useHydrated(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}

/** 단계가 바뀐 횟수(첫 진입 제외). 완료 순간의 잔물결을 다시 틀 때 씁니다. */
function usePhaseChanges(phase: Phase): number {
  const hydrated = useHydrated();
  const [seen, setSeen] = useState<{ phase: Phase | null; n: number }>({ phase: null, n: 0 });
  if (hydrated && seen.phase !== phase) {
    setSeen({ phase, n: seen.phase === null ? 0 : seen.n + 1 });
  }
  return seen.n;
}

/** 큰 시계 숫자 — 글자마다 고정 폭이라 1초마다 흔들리지 않습니다. */
export function TimerDigits({ className = "", fit = false }: { className?: string; fit?: boolean }) {
  const timer = useStore(timerStore);
  const now = useNow();
  const text = formatClock(getRemaining(timer, now));
  const sizeClass = fit ? (text.length > 5 ? "dial-digits-long" : "dial-digits") : "";
  return (
    <span className={`digits inline-flex font-display leading-none ${sizeClass} ${className}`} suppressHydrationWarning>
      <span className="sr-only">{text}</span>
      {Array.from(text).map((ch, i) =>
        ch === ":" ? (
          <span key={i} aria-hidden="true" className="w-[0.3em] -translate-y-[0.05em] text-center opacity-60">
            :
          </span>
        ) : (
          <span key={i} aria-hidden="true" className="w-[0.6em] text-center">
            {ch}
          </span>
        ),
      )}
    </span>
  );
}

/* 시계판 눈금(1분 간격, 5분마다 길게) — 한 번만 계산합니다 */
function tickPath(major: boolean): string {
  let d = "";
  for (let i = 0; i < 60; i++) {
    if ((i % 5 === 0) !== major) continue;
    const a = (i / 60) * Math.PI * 2;
    const r1 = 96;
    const r2 = major ? 90.5 : 93.2;
    const s = Math.sin(a);
    const c = Math.cos(a);
    d += `M${(100 + r1 * s).toFixed(2)} ${(100 - r1 * c).toFixed(2)}L${(100 + r2 * s).toFixed(2)} ${(100 - r2 * c).toFixed(2)}`;
  }
  return d;
}
const MINOR_TICKS = tickPath(false);
const MAJOR_TICKS = tickPath(true);

const R = 84;
const C = 2 * Math.PI * R;

function Ring() {
  const timer = useStore(timerStore);
  const now = useNow();
  const glowId = `ring-glow${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const p = getProgress(timer, now);
  const running = timer.status === "running";
  // 흐르는 동안은 틱 간격에 맞춘 선형 보간, 초기화·전환 때는 천천히 차오르게
  const dur = running ? "260ms linear" : "900ms cubic-bezier(0.2, 0.8, 0.2, 1)";
  return (
    <svg viewBox="0 0 200 200" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
      <defs>
        <filter id={glowId} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="3.2" />
        </filter>
      </defs>
      <path d={MINOR_TICKS} stroke="rgba(255,255,255,0.1)" strokeWidth="0.8" strokeLinecap="round" />
      <path d={MAJOR_TICKS} stroke="rgba(255,255,255,0.24)" strokeWidth="1" strokeLinecap="round" />
      <circle cx="100" cy="100" r={R} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="1.2" />
      {/* 남은 시간만큼 남는 고리 — 시간이 흐르면 반시계 방향으로 줄어듭니다 */}
      <g transform="rotate(-90 100 100)">
        <circle
          cx="100"
          cy="100"
          r={R}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * p}
          opacity="0.32"
          filter={`url(#${glowId})`}
          style={{ transition: `stroke-dashoffset ${dur}` }}
        />
        <circle
          cx="100"
          cy="100"
          r={R}
          fill="none"
          stroke="var(--accent)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * p}
          style={{ transition: `stroke-dashoffset ${dur}` }}
        />
      </g>
      {/* 고리 끝의 작은 빛 */}
      <g
        style={{
          transform: `rotate(${(1 - p) * 360}deg)`,
          transformOrigin: "100px 100px",
          transition: `transform ${dur}`,
        }}
      >
        <circle cx="100" cy={100 - R} r="6" fill="var(--accent)" opacity="0.35" filter={`url(#${glowId})`} />
        <circle
          cx="100"
          cy={100 - R}
          r="3"
          fill="#fff"
          className="transition-opacity duration-700"
          opacity={timer.status === "idle" ? 0.55 : 1}
        />
      </g>
    </svg>
  );
}

function SessionDots() {
  const timer = useStore(timerStore);
  const settings = useStore(settingsStore);
  const total = settings.longEvery;
  const done = Math.min(total, timer.cycleCount);
  const inProgress = timer.phase === "focus" && timer.status !== "idle" ? done : -1;
  return (
    <div className="flex items-center gap-2" role="img" aria-label={`긴 휴식까지 집중 ${total}회 중 ${done}회 완료`}>
      {Array.from({ length: total }, (_, i) => (
        <span
          key={i}
          className={`size-1.5 rounded-full transition-all duration-700 ${
            i < done
              ? "bg-[var(--accent)] shadow-[0_0_8px_var(--accent)]"
              : i === inProgress
                ? "bg-transparent ring-1 ring-[var(--accent)] motion-safe:animate-soft-blink"
                : "bg-white/20"
          }`}
        />
      ))}
    </div>
  );
}

function CurrentTask() {
  const tasks = useStore(tasksStore);
  const current = tasks.items.find((t) => t.id === tasks.currentId && !t.done);
  return (
    <p className="flex h-5 max-w-[72%] items-center justify-center gap-1.5 text-[13px] text-white/72">
      {current ? (
        <>
          <Crosshair className="size-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
          <span className="sr-only">지금 할 일: </span>
          <span className="truncate">{current.text}</span>
        </>
      ) : null}
    </p>
  );
}

function statusLabel(status: string, phase: Phase): string {
  if (status === "paused") return "일시정지";
  if (status === "running") return `${PHASE_LABEL[phase]} 중`;
  return `${PHASE_LABEL[phase]} 준비`;
}

/** 고리와 시간 — 첫 화면과 집중 모드에서 함께 씁니다. */
export function TimerFace({ variant = "hero" }: { variant?: "hero" | "focus" }) {
  const timer = useStore(timerStore);
  const bloom = usePhaseChanges(timer.phase);
  const running = timer.status === "running";
  const paused = timer.status === "paused";
  const hero = variant === "hero";

  return (
    <div className={`relative grid aspect-square place-items-center ${hero ? "dial-hero" : "dial-focus"}`}>
      {/* 뒤에서 은은하게 번지는 빛 */}
      <div
        className="absolute inset-[-14%] rounded-full opacity-60 transition-opacity duration-1000"
        style={{ background: "radial-gradient(closest-side, color-mix(in oklab, var(--accent) 16%, transparent), transparent)" }}
        aria-hidden="true"
      />
      <div
        className={`absolute inset-[13%] rounded-full ${running ? "motion-safe:animate-breathe" : "opacity-70"}`}
        style={{
          background:
            "radial-gradient(closest-side, color-mix(in oklab, var(--accent) 9%, transparent) 0%, color-mix(in oklab, var(--accent) 4%, transparent) 60%, transparent 100%)",
        }}
        aria-hidden="true"
      />
      {bloom > 0 && (
        <span
          key={bloom}
          className="pointer-events-none absolute inset-[8%] rounded-full border border-[var(--accent)] motion-safe:animate-bloom motion-reduce:hidden"
          style={{ opacity: 0 }}
          aria-hidden="true"
        />
      )}
      <Ring />
      <div key={timer.phase} className="relative flex w-full flex-col items-center animate-phase-in">
        <span
          className={`mb-[4cqw] flex items-center gap-1.5 text-[12px] font-medium tracking-[0.18em] text-[var(--accent)] ${
            paused ? "motion-safe:animate-soft-blink" : ""
          }`}
          aria-hidden="true"
        >
          {hero ? statusLabel(timer.status, timer.phase) : paused ? "일시정지" : PHASE_LABEL[timer.phase]}
        </span>
        <div role="timer" aria-label="남은 시간">
          <TimerDigits
            fit
            className={`font-extralight text-white ${hero ? "" : "drop-shadow-[0_6px_40px_rgba(0,0,0,0.35)]"} ${
              paused ? "opacity-80" : ""
            }`}
          />
        </div>
        {hero && (
          <div className="mt-[4.5cqw] flex w-full flex-col items-center gap-3">
            <CurrentTask />
            <SessionDots />
          </div>
        )}
      </div>
    </div>
  );
}

/** 시작/일시정지 큰 버튼 */
function PrimaryButton({ size = "lg" }: { size?: "lg" | "sm" }) {
  const timer = useStore(timerStore);
  const running = timer.status === "running";
  const lg = size === "lg";
  return (
    <button
      type="button"
      onClick={() => userTimerAction({ type: "toggle" })}
      className={`press relative grid shrink-0 place-items-center rounded-full text-[var(--accent-ink)] hover:brightness-105 ${
        lg ? "size-[76px]" : "size-11"
      }`}
      style={{
        background: "linear-gradient(180deg, color-mix(in oklab, var(--accent) 82%, white) 0%, var(--accent) 100%)",
        boxShadow: lg
          ? "inset 0 1px 0 rgba(255,255,255,0.55), 0 14px 44px -12px var(--accent), 0 0 0 6px color-mix(in oklab, var(--accent) 12%, transparent)"
          : "inset 0 1px 0 rgba(255,255,255,0.5), 0 6px 18px -8px var(--accent)",
      }}
      aria-label={running ? "일시정지 (Space)" : "시작 (Space)"}
      title={running ? "일시정지 (Space)" : "시작 (Space)"}
    >
      <span key={running ? "pause" : "play"} className="grid place-items-center animate-fade-in">
        {running ? (
          <Pause className={lg ? "size-7" : "size-[18px]"} fill="currentColor" strokeWidth={0} aria-hidden="true" />
        ) : (
          <Play className={`${lg ? "size-7" : "size-[18px]"} translate-x-[2px]`} fill="currentColor" strokeWidth={0} aria-hidden="true" />
        )}
      </span>
    </button>
  );
}

/** 휴대폰에서 시트를 열었을 때 보이는 작은 타이머 */
export function MiniTimer() {
  const timer = useStore(timerStore);
  return (
    <div className="flex items-center gap-3">
      <span className="size-2 shrink-0 rounded-full bg-[var(--accent)] shadow-[0_0_10px_var(--accent)]" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-[11px] font-medium tracking-[0.14em] text-[var(--accent)]">{statusLabel(timer.status, timer.phase)}</p>
        <div role="timer" aria-label="남은 시간">
          <TimerDigits className="text-[26px] font-light text-white" />
        </div>
      </div>
      <span className="flex-1" />
      <PrimaryButton size="sm" />
    </div>
  );
}

function presetLabel(id: Exclude<PresetId, "custom">) {
  const p = PRESETS[id];
  return `${p.focusMin} · ${p.shortMin}`;
}

function applyPreset(id: Exclude<PresetId, "custom">) {
  settingsStore.set((s) => ({ ...s, ...PRESETS[id], autoStartBreaks: s.autoStartBreaks, autoStartFocus: s.autoStartFocus, preset: id }));
  userTimerAction({ type: "settings" });
}

const chip = (active: boolean) =>
  `press hit flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] ${
    active
      ? "border-white/25 bg-white/12 text-white"
      : "border-white/10 bg-white/[0.03] text-white/65 hover:border-white/20 hover:text-white"
  }`;

export default function TimerPanel({ onOpenSettings }: { onOpenSettings: () => void }) {
  const timer = useStore(timerStore);
  const settings: AppSettings = useStore(settingsStore);
  const locked = timer.status !== "idle";
  const phaseIndex = PHASES.indexOf(timer.phase);

  return (
    <section aria-labelledby="timer-heading" className="flex flex-col items-center">
      <h2 id="timer-heading" className="sr-only">
        타이머
      </h2>

      {/* 단계 표시/선택 */}
      <div className="glass relative grid grid-cols-3 rounded-full p-1" role="group" aria-label="타이머 단계">
        <span
          className="absolute inset-y-1 left-1 w-[calc((100%_-_0.5rem)/3)] rounded-full bg-white/[0.13] shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_14px_-6px_rgba(0,0,0,0.5)] transition-transform duration-500 ease-sheet"
          style={{ transform: `translateX(${phaseIndex * 100}%)` }}
          aria-hidden="true"
        />
        {PHASES.map((p) => {
          const active = timer.phase === p;
          return (
            <button
              key={p}
              type="button"
              aria-pressed={active}
              aria-disabled={locked && !active}
              title={locked && !active ? "타이머를 초기화하면 바꿀 수 있어요" : undefined}
              onClick={() => {
                if (locked || active) return;
                userTimerAction({ type: "select", phase: p });
              }}
              className={`relative z-10 flex h-10 min-w-[5.5rem] items-center justify-center gap-1.5 rounded-full px-3 text-[13px] transition-colors duration-300 sm:min-w-[6.25rem] ${
                active ? "font-medium text-white" : locked ? "cursor-default text-white/35" : "text-white/65 hover:text-white"
              }`}
            >
              <span
                className="size-1.5 rounded-full transition-opacity"
                style={{ background: PHASE_COLOR[p], opacity: active ? 1 : 0.45 }}
                aria-hidden="true"
              />
              {PHASE_LABEL[p]}
            </button>
          );
        })}
      </div>

      {/* 시계 */}
      <div className="my-6">
        <TimerFace variant="hero" />
      </div>

      {/* 조작 */}
      <div className="flex items-center gap-7">
        <button
          type="button"
          onClick={() => userTimerAction({ type: "reset" })}
          className="glass icon-btn size-12"
          aria-label="초기화 (R)"
          title="초기화 (R)"
        >
          <RotateCcw className="size-[19px]" aria-hidden="true" />
        </button>
        <PrimaryButton />
        <button
          type="button"
          onClick={() => userTimerAction({ type: "skip" })}
          className="glass icon-btn size-12"
          aria-label="다음 단계로 건너뛰기 (S)"
          title="건너뛰기 (S)"
        >
          <SkipForward className="size-[19px]" aria-hidden="true" />
        </button>
      </div>

      {/* 프리셋 */}
      <div className="mt-7 flex items-center gap-2" role="group" aria-label="시간 프리셋">
        {(["classic", "deep"] as const).map((id) => (
          <button key={id} type="button" aria-pressed={settings.preset === id} onClick={() => applyPreset(id)} className={chip(settings.preset === id)}>
            <span className="digits font-display">{presetLabel(id)}</span>
            <span className="sr-only">분 집중, 휴식</span>
          </button>
        ))}
        <button
          type="button"
          aria-haspopup="dialog"
          aria-label={
            settings.preset === "custom"
              ? `커스텀: 집중 ${settings.focusMin}분, 휴식 ${settings.shortMin}분 — 설정 열기`
              : "커스텀 시간 설정 열기"
          }
          onClick={onOpenSettings}
          className={chip(settings.preset === "custom")}
        >
          <Settings2 className="size-4" aria-hidden="true" />
          {settings.preset === "custom" ? (
            <span className="digits font-display">
              {settings.focusMin} · {settings.shortMin}
            </span>
          ) : (
            "커스텀"
          )}
        </button>
      </div>
    </section>
  );
}
