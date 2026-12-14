"use client";

import { useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Check, Crosshair, Plus, Trash2 } from "lucide-react";
import { dayKey } from "@/lib/stats";
import { useStore, uid } from "@/lib/storage";
import { MAX_TASKS, tasksStore, type TasksState } from "@/lib/stores";

function update(fn: (s: TasksState) => TasksState) {
  tasksStore.set((s) => fn({ ...s, date: dayKey(new Date()) }));
}

export default function TasksPanel() {
  const tasks = useStore(tasksStore);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const remaining = tasks.items.filter((t) => !t.done).length;
  const doneCount = tasks.items.length - remaining;

  const add = (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value) return setError("할 일을 적어 주세요.");
    if (tasks.items.length >= MAX_TASKS) return setError(`할 일은 ${MAX_TASKS}개까지 담을 수 있어요.`);
    update((s) => {
      const id = uid();
      return {
        ...s,
        items: [...s.items, { id, text: value.slice(0, 120), done: false, sessions: 0 }],
        // 첫 할 일은 자동으로 "지금 할 일"로 지정
        currentId: s.currentId ?? id,
      };
    });
    setText("");
    setError("");
  };

  const toggleDone = (id: string) =>
    update((s) => {
      const items = s.items.map((t) => (t.id === id ? { ...t, done: !t.done } : t));
      let currentId = s.currentId;
      if (currentId === id && items.find((t) => t.id === id)?.done) {
        currentId = items.find((t) => !t.done)?.id ?? null;
      }
      return { ...s, items, currentId };
    });

  const move = (index: number, dir: -1 | 1) =>
    update((s) => {
      const j = index + dir;
      if (j < 0 || j >= s.items.length) return s;
      const items = [...s.items];
      [items[index], items[j]] = [items[j], items[index]];
      return { ...s, items };
    });

  const remove = (id: string) =>
    update((s) => ({
      ...s,
      items: s.items.filter((t) => t.id !== id),
      currentId: s.currentId === id ? null : s.currentId,
    }));

  const setCurrent = (id: string) =>
    update((s) => ({ ...s, currentId: s.currentId === id ? null : id }));

  const clearDone = () => update((s) => ({ ...s, items: s.items.filter((t) => !t.done) }));

  const total = tasks.items.length;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;

  return (
    <div className="space-y-4">
      <form onSubmit={add} className="flex gap-2">
        <label htmlFor="task-input" className="sr-only">
          새 할 일
        </label>
        <input
          id="task-input"
          value={text}
          maxLength={120}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError("");
          }}
          placeholder="이번 세션에 끝낼 한 가지"
          autoComplete="off"
          enterKeyHint="done"
          className="field h-12 flex-1 px-4"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "task-error" : undefined}
        />
        <button
          type="submit"
          className="press grid size-12 shrink-0 place-items-center rounded-[0.875rem] bg-[var(--accent)] text-[var(--accent-ink)] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_8px_22px_-12px_var(--accent)] hover:brightness-105"
          aria-label="할 일 추가"
        >
          <Plus className="size-5" strokeWidth={2.4} aria-hidden="true" />
        </button>
      </form>
      {error && (
        <p id="task-error" role="alert" className="-mt-2 text-xs text-amber-200">
          {error}
        </p>
      )}

      {tasks.items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/12 px-5 py-9 text-center">
          <span className="mx-auto mb-3 grid size-11 place-items-center rounded-full bg-[var(--accent)]/12 text-[var(--accent)]">
            <Crosshair className="size-5" aria-hidden="true" />
          </span>
          <p className="text-sm font-medium text-white/85">오늘의 할 일이 비어 있어요</p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-white/60">
            작게 쪼갠 한 가지를 적고 <Crosshair className="inline size-3.5 -translate-y-px" aria-hidden="true" /> 로 지금 할 일을 고르면
            <br />
            집중을 마칠 때마다 그 일에 기록돼요.
          </p>
        </div>
      ) : (
        <>
          <div aria-live="polite">
            <div className="mb-1.5 flex items-center justify-between text-xs text-white/60">
              <span>
                남은 일 <span className="digits font-display text-white/85">{remaining}</span>개 · 끝낸 일{" "}
                <span className="digits font-display text-white/85">{doneCount}</span>개
              </span>
              <span className="digits font-display" aria-hidden="true">
                {pct}%
              </span>
            </div>
            <div className="h-1 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-700 ease-sheet"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
          <ul className="space-y-1.5">
            {tasks.items.map((t, i) => {
              const current = tasks.currentId === t.id && !t.done;
              return (
                <li
                  key={t.id}
                  className={`group relative flex items-center gap-1.5 overflow-hidden rounded-2xl border py-1.5 pl-2 pr-1 transition-colors duration-300 animate-rise ${
                    current
                      ? "border-[var(--accent)]/40 bg-[var(--accent)]/[0.09]"
                      : "border-white/[0.07] bg-white/[0.03] hover:bg-white/[0.05]"
                  }`}
                >
                  {current && <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-[var(--accent)]" aria-hidden="true" />}
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={t.done}
                    aria-label={`${t.text} ${t.done ? "완료 취소" : "완료"}`}
                    onClick={() => toggleDone(t.id)}
                    className="press hit grid size-9 shrink-0 place-items-center rounded-full"
                  >
                    <span
                      className={`grid size-[22px] place-items-center rounded-full border-[1.5px] transition-all duration-300 ${
                        t.done
                          ? "border-transparent bg-[var(--accent)] text-[var(--accent-ink)] shadow-[0_0_14px_-2px_var(--accent)]"
                          : "border-white/35 text-transparent group-hover:border-white/60"
                      }`}
                    >
                      <Check className={`size-3.5 transition-transform duration-300 ${t.done ? "scale-100" : "scale-50"}`} strokeWidth={3} aria-hidden="true" />
                    </span>
                  </button>
                  <div className="min-w-0 flex-1 py-1">
                    <p className={`break-words text-sm leading-snug transition-colors duration-300 ${t.done ? "text-white/45 line-through decoration-white/30" : "text-white"}`}>
                      {t.text}
                    </p>
                    {(current || t.sessions > 0) && (
                      <p className="mt-0.5 flex items-center gap-2 text-xs text-white/55">
                        {current && <span className="font-medium text-[var(--accent)]">지금 하는 일</span>}
                        {t.sessions > 0 && (
                          <span>
                            집중 <span className="digits font-display">{t.sessions}</span>회
                          </span>
                        )}
                      </p>
                    )}
                  </div>
                  {!t.done && (
                    <button
                      type="button"
                      onClick={() => setCurrent(t.id)}
                      aria-pressed={current}
                      aria-label={current ? `${t.text}: 지금 할 일 해제` : `${t.text}: 지금 할 일로 지정`}
                      title={current ? "지금 할 일 해제" : "지금 할 일로 지정"}
                      className={`icon-btn size-10 shrink-0 ${current ? "text-[var(--accent)]" : "text-white/50 hover:bg-white/10"}`}
                    >
                      <Crosshair className="size-[18px]" aria-hidden="true" />
                    </button>
                  )}
                  <div className="flex shrink-0 flex-col">
                    <button
                      type="button"
                      onClick={() => move(i, -1)}
                      disabled={i === 0}
                      aria-label={`${t.text} 위로 옮기기`}
                      className="grid h-[22px] w-8 place-items-center rounded-md text-white/50 transition hover:bg-white/10 hover:text-white disabled:opacity-20 disabled:hover:bg-transparent"
                    >
                      <ArrowUp className="size-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(i, 1)}
                      disabled={i === tasks.items.length - 1}
                      aria-label={`${t.text} 아래로 옮기기`}
                      className="grid h-[22px] w-8 place-items-center rounded-md text-white/50 transition hover:bg-white/10 hover:text-white disabled:opacity-20 disabled:hover:bg-transparent"
                    >
                      <ArrowDown className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => remove(t.id)}
                    aria-label={`${t.text} 삭제`}
                    className="icon-btn size-10 shrink-0 text-white/50 hover:bg-white/10"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
          {doneCount > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={clearDone}
                className="hit rounded-md text-xs text-white/60 underline-offset-4 transition hover:text-white hover:underline"
              >
                끝낸 일 정리하기
              </button>
            </div>
          )}
        </>
      )}
      <p className="text-xs leading-relaxed text-white/50">끝내지 못한 일은 내일로 이어지고, 끝낸 일은 날짜가 바뀌면 정리돼요.</p>
    </div>
  );
}
