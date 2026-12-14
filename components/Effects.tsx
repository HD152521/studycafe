"use client";

import { useEffect, useSyncExternalStore } from "react";
import { getEngine, type EngineStatus } from "@/lib/audio/engine";
import { subscribeClock } from "@/lib/clock";
import { dispatchTimer } from "@/lib/controller";
import { mixerStore, timerStore } from "@/lib/stores";
import { PHASE_LABEL, formatClock, getRemaining } from "@/lib/timer";

const BASE_TITLE = "집중의 방";

/** 시간이 다 된 단계를 처리하고, 남은 시간을 문서 제목에 보여 줍니다. */
export function TimerRunner() {
  useEffect(() => {
    let lastTitle = "";
    const update = () => {
      const s = timerStore.get();
      const now = Date.now();
      if (s.status === "running" && s.endsAt !== null && now >= s.endsAt) {
        dispatchTimer({ type: "tick" });
      }
      const cur = timerStore.get();
      const title =
        cur.status === "idle"
          ? BASE_TITLE
          : `${cur.status === "paused" ? "⏸ " : ""}${formatClock(getRemaining(cur, now))} · ${PHASE_LABEL[cur.phase]} — ${BASE_TITLE}`;
      if (title !== lastTitle) {
        document.title = title;
        lastTitle = title;
      }
    };
    update();
    const unsubClock = subscribeClock(update);
    const unsubTimer = timerStore.subscribe(update);
    return () => {
      unsubClock();
      unsubTimer();
      document.title = BASE_TITLE;
    };
  }, []);
  return null;
}

/** 믹서 상태를 오디오 엔진에 반영합니다. */
export function AudioSync() {
  useEffect(() => {
    const engine = getEngine();
    const apply = () => {
      const m = mixerStore.get();
      engine.setVolumes(m.volumes);
      engine.setMaster(m.master, m.muted);
    };
    apply();
    return mixerStore.subscribe(apply);
  }, []);
  return null;
}

/** 배포 환경에서만 서비스 워커를 등록합니다(오프라인 재방문·홈 화면 설치). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    const register = () => {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    };
    if (document.readyState === "complete") register();
    else {
      window.addEventListener("load", register, { once: true });
      return () => window.removeEventListener("load", register);
    }
  }, []);
  return null;
}

const serverStatus = (): EngineStatus => "idle";

export function useEngineStatus(): EngineStatus {
  const engine = getEngine();
  return useSyncExternalStore(engine.subscribe, engine.getStatus, serverStatus);
}
