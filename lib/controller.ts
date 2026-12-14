"use client";

import { getEngine } from "./audio/engine";
import { showNotification } from "./notify";
import { recordFocus } from "./stats";
import { settingsStore, statsStore, tasksStore, timerStore } from "./stores";
import { PHASE_LABEL, step, type TimerAction, type Transition } from "./timer";

// 타이머 동작을 한곳에서 처리합니다: 순수 리듀서(step) → 저장 → 부수효과(기록·알림음·알림).

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
export type TimerCommand = DistributiveOmit<TimerAction, "now">;

/* 화면 낭독기용 알림 문구 */
let liveMessage = "";
const liveListeners = new Set<() => void>();
export const live = {
  subscribe(l: () => void) {
    liveListeners.add(l);
    return () => {
      liveListeners.delete(l);
    };
  },
  get: () => liveMessage,
  getServer: () => "",
  announce(msg: string) {
    // 같은 문구도 다시 읽히도록 보이지 않는 문자를 덧붙여 바꿉니다.
    liveMessage = msg === liveMessage ? msg + "​" : msg;
    liveListeners.forEach((l) => l());
  },
};

function describe(t: Transition): { title: string; body: string } {
  if (t.from === "focus") {
    return {
      title: t.reason === "complete" ? "집중 시간이 끝났어요" : "집중을 건너뛰었어요",
      body:
        t.to === "long"
          ? "잘했어요. 긴 휴식으로 몸을 풀어 주세요."
          : "잠깐 일어나 스트레칭하고 물 한 잔 어때요?",
    };
  }
  return {
    title: "휴식이 끝났어요",
    body: "다시 집중할 시간이에요. 천천히 시작해 볼까요?",
  };
}

export function dispatchTimer(cmd: TimerCommand, opts: { silent?: boolean } = {}) {
  const now = Date.now();
  const settings = settingsStore.get();
  const prev = timerStore.get();
  const result = step(prev, settings, { ...cmd, now } as TimerAction);
  if (result.state !== prev) timerStore.set(result.state);

  // 집중 기록
  if (result.focusMs > 0 || result.completedFocus > 0) {
    const done = result.transitions.find((t) => t.reason === "complete" && t.from === "focus");
    // 끝난 시각 기준으로 그날에 기록합니다(자정을 넘겨 다시 열어도 정확).
    statsStore.set((s) => recordFocus(s, done?.at ?? now, result.focusMs, result.completedFocus, done?.id));
    if (result.completedFocus > 0) {
      tasksStore.set((ts) =>
        ts.currentId
          ? {
              ...ts,
              items: ts.items.map((it) =>
                it.id === ts.currentId ? { ...it, sessions: it.sessions + result.completedFocus } : it,
              ),
            }
          : ts,
      );
    }
  }

  const last = result.transitions[result.transitions.length - 1];
  if (!last) return result;

  // 페이지를 다시 열었을 때 오래전에 끝난 전환까지 소리를 내지는 않습니다.
  const fresh = now - last.at < 10_000;
  const { title, body } = describe(last);
  live.announce(`${title} 지금은 ${PHASE_LABEL[result.state.phase]} 시간이에요.`);
  if (opts.silent || !fresh) return result;

  if (settings.chime) {
    getEngine().chime(last.to === "focus" ? "toFocus" : "toBreak", settings.chimeVolume);
  }
  if (settings.notifications) void showNotification(title, body);
  return result;
}

/** 사용자 제스처 안에서 호출: 알림음이 나올 수 있도록 오디오를 깨웁니다. */
export function userTimerAction(cmd: TimerCommand) {
  getEngine().ensure();
  return dispatchTimer(cmd);
}
