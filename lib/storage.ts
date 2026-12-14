"use client";

import { useSyncExternalStore } from "react";

// localStorage에 버전과 함께 저장되는 작은 외부 스토어.
// 서버 렌더링/하이드레이션 중에는 기본값을 돌려주고, 클라이언트에서만 저장소를 읽습니다.

export interface PersistentStore<T> {
  get: () => T;
  getServer: () => T;
  set: (next: T | ((prev: T) => T)) => void;
  subscribe: (listener: () => void) => () => void;
}

interface Options<T> {
  key: string;
  version: number;
  defaults: () => T;
  parse: (raw: unknown) => T | null;
  /** 이전 버전 데이터를 옮길 때 사용 */
  migrate?: (version: number, data: unknown) => T | null;
}

const PREFIX = "focus-room:";

export function createPersistentStore<T>(opts: Options<T>): PersistentStore<T> {
  const storageKey = PREFIX + opts.key;
  const serverState = opts.defaults();
  let state: T | undefined;
  const listeners = new Set<() => void>();
  let storageBound = false;

  const read = (): T => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (!raw) return opts.defaults();
      const obj = JSON.parse(raw) as { v?: unknown; data?: unknown };
      if (obj && obj.v === opts.version) return opts.parse(obj.data) ?? opts.defaults();
      if (obj && typeof obj.v === "number" && opts.migrate) {
        return opts.migrate(obj.v, obj.data) ?? opts.defaults();
      }
      return opts.defaults();
    } catch {
      return opts.defaults();
    }
  };

  const write = (value: T) => {
    try {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({ v: opts.version, data: value }),
      );
    } catch {
      // 저장 공간 부족·사생활 보호 모드 등: 메모리에서는 계속 동작합니다.
    }
  };

  const emit = () => listeners.forEach((l) => l());

  const bindStorageEvent = () => {
    if (storageBound || typeof window === "undefined") return;
    storageBound = true;
    // 다른 탭에서 바뀐 값을 따라갑니다.
    window.addEventListener("storage", (e) => {
      if (e.key !== storageKey) return;
      state = read();
      emit();
    });
  };

  const get = (): T => {
    if (typeof window === "undefined") return serverState;
    if (state === undefined) {
      state = read();
      bindStorageEvent();
    }
    return state;
  };

  return {
    get,
    getServer: () => serverState,
    set(next) {
      const prev = get();
      const value =
        typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      if (Object.is(value, prev)) return;
      state = value;
      write(value);
      emit();
    },
    subscribe(listener) {
      listeners.add(listener);
      bindStorageEvent();
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export function useStore<T>(store: PersistentStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.getServer);
}

export function uid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}
