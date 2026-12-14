"use client";

import { useSyncExternalStore } from "react";

// 화면 갱신용 시계. 시간 계산은 항상 Date.now() 기준이고, 이 시계는 "언제 다시 그릴지"만 정합니다.
// 메인 스레드 타이머는 백그라운드 탭에서 크게 느려질 수 있어서 가능하면 Web Worker로 틱을 받습니다.

const TICK_MS = 250;
const WORKER_SRC = `let id=null;onmessage=function(e){clearInterval(id);if(e.data==="start"){id=setInterval(function(){postMessage(0)},${TICK_MS})}}`;

let now = 0;
const listeners = new Set<() => void>();
let worker: Worker | null = null;
let intervalId: number | null = null;
let workerUrl: string | null = null;

function emit() {
  now = Date.now();
  listeners.forEach((l) => l());
}

function onVisibility() {
  emit();
}

function start() {
  now = Date.now();
  try {
    if (typeof Worker !== "undefined" && typeof Blob !== "undefined") {
      workerUrl = URL.createObjectURL(new Blob([WORKER_SRC], { type: "text/javascript" }));
      worker = new Worker(workerUrl);
      worker.onmessage = emit;
      worker.onerror = () => {
        stopWorker();
        startInterval();
      };
      worker.postMessage("start");
    } else {
      startInterval();
    }
  } catch {
    stopWorker();
    startInterval();
  }
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("focus", onVisibility);
}

function startInterval() {
  if (intervalId === null) intervalId = window.setInterval(emit, TICK_MS);
}

function stopWorker() {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  if (workerUrl) {
    URL.revokeObjectURL(workerUrl);
    workerUrl = null;
  }
}

function stop() {
  stopWorker();
  if (intervalId !== null) {
    window.clearInterval(intervalId);
    intervalId = null;
  }
  document.removeEventListener("visibilitychange", onVisibility);
  window.removeEventListener("focus", onVisibility);
}

export function subscribeClock(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) start();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stop();
  };
}

function getSnapshot() {
  if (now === 0) now = Date.now();
  return now;
}

const getServerSnapshot = () => 0;

/** 약 0.25초마다 갱신되는 현재 시각(ms). 서버 렌더링 중에는 0. */
export function useNow(): number {
  return useSyncExternalStore(subscribeClock, getSnapshot, getServerSnapshot);
}

let todayKey = "";
function computeToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function getTodaySnapshot() {
  const k = computeToday();
  if (k !== todayKey) todayKey = k;
  return todayKey;
}

/** 오늘 날짜 키(YYYY-MM-DD). 자정이 지나면 바뀝니다. 서버 렌더링 중에는 빈 문자열. */
export function useTodayKey(): string {
  return useSyncExternalStore(subscribeClock, getTodaySnapshot, () => "");
}

export function dateFromKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12);
}
