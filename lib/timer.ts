// 타이머 상태 로직 — 순수 함수만 둡니다 (브라우저 API에 의존하지 않음).
// 모든 시간 계산은 setInterval 누적이 아니라 절대 시각(타임스탬프) 기준이라
// 탭이 백그라운드에서 느려져도 오차가 쌓이지 않습니다.

export type Phase = "focus" | "short" | "long";
export type Status = "idle" | "running" | "paused";
export type PresetId = "classic" | "deep" | "custom";

export interface TimerSettings {
  focusMin: number;
  shortMin: number;
  longMin: number;
  /** 집중 N회마다 긴 휴식 */
  longEvery: number;
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
}

export interface TimerState {
  phase: Phase;
  status: Status;
  /** running 상태일 때 이 단계가 끝나는 절대 시각(ms) */
  endsAt: number | null;
  /** idle/paused 상태일 때 남은 시간(ms) */
  remainingMs: number;
  /** 이 단계가 시작될 때의 전체 길이(ms) — 진행률·집중 시간 계산용 */
  phaseTotalMs: number;
  /** 현재 사이클(긴 휴식까지)에서 끝낸 집중 횟수 */
  cycleCount: number;
}

export type TransitionReason = "complete" | "skip";

export interface Transition {
  /** 같은 전환을 두 번 기록하지 않기 위한 결정적 id */
  id: string;
  from: Phase;
  to: Phase;
  at: number;
  reason: TransitionReason;
}

export type TimerAction =
  | { type: "start"; now: number }
  | { type: "pause"; now: number }
  | { type: "toggle"; now: number }
  | { type: "reset"; now: number }
  | { type: "resetCycle"; now: number }
  | { type: "skip"; now: number }
  | { type: "tick"; now: number }
  | { type: "select"; phase: Phase; now: number }
  | { type: "settings"; now: number };

export interface StepResult {
  state: TimerState;
  transitions: Transition[];
  /** 이번 단계에서 새로 인정된 집중 시간(ms) */
  focusMs: number;
  /** 끝까지 마친 집중 세션 수 */
  completedFocus: number;
}

export const MINUTE = 60_000;
/** 이보다 오래 방치된 뒤에는 다음 단계를 자동으로 이어 가지 않습니다(며칠 뒤 다시 열었을 때 기록 부풀림 방지). */
export const STALE_MS = 30 * MINUTE;

export const PRESETS: Record<Exclude<PresetId, "custom">, TimerSettings> = {
  classic: {
    focusMin: 25,
    shortMin: 5,
    longMin: 15,
    longEvery: 4,
    autoStartBreaks: true,
    autoStartFocus: false,
  },
  deep: {
    focusMin: 50,
    shortMin: 10,
    longMin: 20,
    longEvery: 3,
    autoStartBreaks: true,
    autoStartFocus: false,
  },
};

export const LIMITS = {
  focusMin: [1, 180],
  shortMin: [1, 60],
  longMin: [1, 90],
  longEvery: [2, 10],
} as const;

export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function sanitizeSettings(s: TimerSettings): TimerSettings {
  return {
    focusMin: clampInt(s.focusMin, ...LIMITS.focusMin),
    shortMin: clampInt(s.shortMin, ...LIMITS.shortMin),
    longMin: clampInt(s.longMin, ...LIMITS.longMin),
    longEvery: clampInt(s.longEvery, ...LIMITS.longEvery),
    autoStartBreaks: Boolean(s.autoStartBreaks),
    autoStartFocus: Boolean(s.autoStartFocus),
  };
}

export function durationMs(phase: Phase, s: TimerSettings): number {
  const min =
    phase === "focus" ? s.focusMin : phase === "short" ? s.shortMin : s.longMin;
  return Math.max(1, min) * MINUTE;
}

export function initialTimerState(s: TimerSettings): TimerState {
  const total = durationMs("focus", s);
  return {
    phase: "focus",
    status: "idle",
    endsAt: null,
    remainingMs: total,
    phaseTotalMs: total,
    cycleCount: 0,
  };
}

/** 지금 시점의 남은 시간(ms). 0 미만으로 내려가지 않습니다. */
export function getRemaining(state: TimerState, now: number): number {
  if (state.status === "running" && state.endsAt !== null) {
    return Math.max(0, state.endsAt - now);
  }
  return Math.max(0, state.remainingMs);
}

/** 0 → 1 진행률 */
export function getProgress(state: TimerState, now: number): number {
  if (state.phaseTotalMs <= 0) return 0;
  const p = 1 - getRemaining(state, now) / state.phaseTotalMs;
  return Math.min(1, Math.max(0, p));
}

/** 다음 단계와 그때의 사이클 카운트 */
export function nextPhase(
  phase: Phase,
  cycleCount: number,
  s: TimerSettings,
): { phase: Phase; cycleCount: number } {
  if (phase === "focus") {
    const count = cycleCount + 1;
    return { phase: count >= s.longEvery ? "long" : "short", cycleCount: count };
  }
  if (phase === "long") return { phase: "focus", cycleCount: 0 };
  return { phase: "focus", cycleCount };
}

function elapsedInPhase(state: TimerState, now: number): number {
  return Math.max(0, state.phaseTotalMs - getRemaining(state, now));
}

/** 현재 단계를 끝내고 다음 단계로 넘어갑니다. */
function transition(
  state: TimerState,
  s: TimerSettings,
  at: number,
  reason: TransitionReason,
  forceIdle = false,
): { state: TimerState; transition: Transition } {
  const next = nextPhase(state.phase, state.cycleCount, s);
  const total = durationMs(next.phase, s);
  const auto = !forceIdle && (next.phase === "focus" ? s.autoStartFocus : s.autoStartBreaks);
  // 자동 시작이면 이전 단계가 끝난 정확한 시각부터 이어서 셉니다(밀림 없음).
  const nextState: TimerState = auto
    ? {
        phase: next.phase,
        status: "running",
        endsAt: at + total,
        remainingMs: total,
        phaseTotalMs: total,
        cycleCount: next.cycleCount,
      }
    : {
        phase: next.phase,
        status: "idle",
        endsAt: null,
        remainingMs: total,
        phaseTotalMs: total,
        cycleCount: next.cycleCount,
      };
  return {
    state: nextState,
    transition: {
      id: `${state.phase}>${next.phase}@${Math.round(at)}`,
      from: state.phase,
      to: next.phase,
      at,
      reason,
    },
  };
}

/** 기한이 지난 단계를 모두 처리합니다(탭이 오래 잠들어 있었어도 정확). */
function advance(state: TimerState, s: TimerSettings, now: number): StepResult {
  let current = state;
  const transitions: Transition[] = [];
  let focusMs = 0;
  let completedFocus = 0;
  let guard = 0;
  while (
    current.status === "running" &&
    current.endsAt !== null &&
    now >= current.endsAt &&
    guard < 1000
  ) {
    guard += 1;
    if (current.phase === "focus") {
      focusMs += current.phaseTotalMs;
      completedFocus += 1;
    }
    const stale = now - current.endsAt > STALE_MS;
    const r = transition(current, s, current.endsAt, "complete", stale);
    current = r.state;
    transitions.push(r.transition);
  }
  return { state: current, transitions, focusMs, completedFocus };
}

export function step(
  state: TimerState,
  settings: TimerSettings,
  action: TimerAction,
): StepResult {
  const s = sanitizeSettings(settings);
  const base = advance(state, s, action.now);
  const now = action.now;
  let cur = base.state;
  const transitions = [...base.transitions];
  let focusMs = base.focusMs;
  const completedFocus = base.completedFocus;

  const creditFocus = () => {
    if (cur.phase === "focus") focusMs += elapsedInPhase(cur, now);
  };

  const type =
    action.type === "toggle"
      ? cur.status === "running"
        ? "pause"
        : "start"
      : action.type;

  switch (type) {
    case "tick":
      break;
    case "start":
      if (cur.status !== "running") {
        cur = {
          ...cur,
          status: "running",
          endsAt: now + getRemaining(cur, now),
        };
      }
      break;
    case "pause":
      if (cur.status === "running") {
        cur = {
          ...cur,
          status: "paused",
          remainingMs: getRemaining(cur, now),
          endsAt: null,
        };
      }
      break;
    case "reset": {
      creditFocus();
      const total = durationMs(cur.phase, s);
      cur = {
        ...cur,
        status: "idle",
        endsAt: null,
        remainingMs: total,
        phaseTotalMs: total,
      };
      break;
    }
    case "resetCycle": {
      creditFocus();
      cur = initialTimerState(s);
      break;
    }
    case "skip": {
      creditFocus();
      const r = transition(cur, s, now, "skip");
      cur = r.state;
      transitions.push(r.transition);
      break;
    }
    case "select": {
      if (action.type !== "select") break;
      if (action.phase !== cur.phase || cur.status !== "idle") {
        creditFocus();
        const total = durationMs(action.phase, s);
        cur = {
          ...cur,
          phase: action.phase,
          status: "idle",
          endsAt: null,
          remainingMs: total,
          phaseTotalMs: total,
          cycleCount: action.phase === "focus" && cur.phase === "long" ? 0 : cur.cycleCount,
        };
      }
      break;
    }
    case "settings": {
      // 진행 중인 단계는 건드리지 않고, 대기 중일 때만 새 길이를 바로 반영합니다.
      if (cur.status === "idle") {
        const total = durationMs(cur.phase, s);
        cur = { ...cur, remainingMs: total, phaseTotalMs: total };
      }
      if (cur.cycleCount > s.longEvery) cur = { ...cur, cycleCount: s.longEvery };
      break;
    }
  }

  return { state: cur, transitions, focusMs, completedFocus };
}

/** 저장된 값이 올바른 타이머 상태인지 검사합니다. */
export function parseTimerState(raw: unknown): TimerState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const phases: Phase[] = ["focus", "short", "long"];
  const statuses: Status[] = ["idle", "running", "paused"];
  if (!phases.includes(r.phase as Phase)) return null;
  if (!statuses.includes(r.status as Status)) return null;
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!num(r.remainingMs) || !num(r.phaseTotalMs) || !num(r.cycleCount)) return null;
  if (r.status === "running" && !num(r.endsAt)) return null;
  return {
    phase: r.phase as Phase,
    status: r.status as Status,
    endsAt: r.status === "running" ? (r.endsAt as number) : null,
    remainingMs: Math.max(0, r.remainingMs as number),
    phaseTotalMs: Math.max(1, r.phaseTotalMs as number),
    cycleCount: Math.max(0, Math.round(r.cycleCount as number)),
  };
}

export function formatClock(ms: number): string {
  const totalSec = Math.ceil(Math.max(0, ms) / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const sec = totalSec % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

export const PHASE_LABEL: Record<Phase, string> = {
  focus: "집중",
  short: "짧은 휴식",
  long: "긴 휴식",
};
