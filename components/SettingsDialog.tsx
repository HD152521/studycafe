"use client";

import { useState } from "react";
import { Bell, Minus, Plus, Volume2 } from "lucide-react";
import Dialog from "./Dialog";
import { getEngine } from "@/lib/audio/engine";
import { dispatchTimer } from "@/lib/controller";
import { notificationPermission, requestNotificationPermission } from "@/lib/notify";
import { useStore } from "@/lib/storage";
import { settingsStore, type AppSettings } from "@/lib/stores";
import { LIMITS, clampInt } from "@/lib/timer";

type NumField = "focusMin" | "shortMin" | "longMin" | "longEvery";

function commit(patch: Partial<AppSettings>) {
  settingsStore.set((s) => ({ ...s, ...patch }));
  dispatchTimer({ type: "settings" });
}

function NumberField({ field, label, unit }: { field: NumField; label: string; unit: string }) {
  const settings = useStore(settingsStore);
  const [draft, setDraft] = useState<string | null>(null);
  const [min, max] = LIMITS[field];
  const value = settings[field];
  const id = `num-${field}`;

  const set = (n: number) => {
    const v = clampInt(n, min, max);
    if (v !== value) commit({ [field]: v, preset: "custom" });
  };

  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <label htmlFor={id} className="text-sm text-white/90">
        {label}
        <span className="mt-0.5 block text-xs text-white/55">
          {min}–{max}
          {unit}
        </span>
      </label>
      <div className="flex items-center gap-0.5 rounded-2xl border border-white/10 bg-black/25 p-1">
        <button
          type="button"
          onClick={() => set(value - 1)}
          disabled={value <= min}
          className="press grid size-10 place-items-center rounded-xl text-white/75 hover:bg-white/10 hover:text-white disabled:opacity-30"
          aria-label={`${label} 줄이기`}
        >
          <Minus className="size-4" aria-hidden="true" />
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={draft ?? String(value)}
          onChange={(e) => {
            setDraft(e.target.value);
            const n = Number(e.target.value);
            if (e.target.value !== "" && Number.isInteger(n) && n >= min && n <= max) set(n);
          }}
          onBlur={() => {
            if (draft !== null && draft !== "") set(Number(draft));
            setDraft(null);
          }}
          className="digits w-11 bg-transparent text-center font-display text-lg font-light text-white [appearance:textfield] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <button
          type="button"
          onClick={() => set(value + 1)}
          disabled={value >= max}
          className="press grid size-10 place-items-center rounded-xl text-white/75 hover:bg-white/10 hover:text-white disabled:opacity-30"
          aria-label={`${label} 늘리기`}
        >
          <Plus className="size-4" aria-hidden="true" />
        </button>
        <span className="pr-2 text-xs text-white/55" aria-hidden="true">
          {unit}
        </span>
      </div>
    </div>
  );
}

function Switch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-12 w-full items-center justify-between gap-4 rounded-xl py-2.5 text-left"
    >
      <span className="text-sm text-white/90">
        {label}
        {hint && <span className="mt-0.5 block text-xs text-white/55">{hint}</span>}
      </span>
      <span
        className={`relative h-[26px] w-[46px] shrink-0 rounded-full transition-colors duration-300 ${
          checked ? "bg-[var(--accent)] shadow-[0_0_16px_-4px_var(--accent)]" : "bg-white/15"
        }`}
        aria-hidden="true"
      >
        <span
          className={`absolute top-[3px] size-5 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.35)] transition-transform duration-300 ease-sheet ${
            checked ? "translate-x-[23px]" : "translate-x-[3px]"
          }`}
        />
      </span>
    </button>
  );
}

export default function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const settings = useStore(settingsStore);
  const [notifyMsg, setNotifyMsg] = useState("");

  const toggleNotifications = async (on: boolean) => {
    setNotifyMsg("");
    if (!on) return commit({ notifications: false });
    const current = notificationPermission();
    if (current === "unsupported") {
      setNotifyMsg("이 브라우저는 알림을 지원하지 않아요. 홈 화면에 추가하면 지원되는 경우도 있어요.");
      return;
    }
    const result = current === "granted" ? current : await requestNotificationPermission();
    if (result === "granted") {
      commit({ notifications: true });
      setNotifyMsg("좋아요! 탭을 보고 있지 않을 때 단계가 바뀌면 알려 드릴게요.");
    } else {
      commit({ notifications: false });
      setNotifyMsg("알림 권한이 꺼져 있어요. 브라우저 주소창의 사이트 설정에서 허용해 주세요.");
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="타이머 설정" description="바꾼 시간은 지금 대기 중인 단계부터 바로 반영돼요.">
      <section aria-labelledby="set-time">
        <h3 id="set-time" className="eyebrow mb-1">
          시간
        </h3>
        <div className="divide-y divide-white/8">
          <NumberField field="focusMin" label="집중" unit="분" />
          <NumberField field="shortMin" label="짧은 휴식" unit="분" />
          <NumberField field="longMin" label="긴 휴식" unit="분" />
          <NumberField field="longEvery" label="긴 휴식 간격" unit="회" />
        </div>
      </section>

      <section aria-labelledby="set-flow" className="mt-5">
        <h3 id="set-flow" className="eyebrow mb-1">
          흐름
        </h3>
        <Switch
          checked={settings.autoStartBreaks}
          onChange={(v) => commit({ autoStartBreaks: v })}
          label="휴식 자동 시작"
          hint="집중이 끝나면 바로 휴식 타이머가 돌아가요"
        />
        <Switch
          checked={settings.autoStartFocus}
          onChange={(v) => commit({ autoStartFocus: v })}
          label="집중 자동 시작"
          hint="휴식이 끝나면 바로 다음 집중을 시작해요"
        />
      </section>

      <section aria-labelledby="set-alert" className="mt-5">
        <h3 id="set-alert" className="eyebrow mb-1">
          알림
        </h3>
        <Switch
          checked={settings.chime}
          onChange={(v) => commit({ chime: v })}
          label="전환 알림음"
          hint="단계가 바뀔 때 맑은 종소리를 들려줘요"
        />
        {settings.chime && (
          <div className="flex items-center gap-3 pb-2">
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(settings.chimeVolume * 100)}
              onChange={(e) => commit({ chimeVolume: Number(e.target.value) / 100 })}
              className="slider flex-1"
              style={{ ["--fill" as string]: `${Math.round(settings.chimeVolume * 100)}%` }}
              aria-label="알림음 크기"
              aria-valuetext={`${Math.round(settings.chimeVolume * 100)}%`}
            />
            <button
              type="button"
              onClick={() => {
                const engine = getEngine();
                if (engine.ensure()) engine.chime("toBreak", settings.chimeVolume);
              }}
              className="press flex h-9 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs text-white hover:bg-white/20"
            >
              <Volume2 className="size-3.5" aria-hidden="true" />
              미리 듣기
            </button>
          </div>
        )}
        <Switch
          checked={settings.notifications}
          onChange={(v) => void toggleNotifications(v)}
          label="브라우저 알림"
          hint="다른 탭을 보고 있을 때 단계가 바뀌면 알려줘요"
        />
        {notifyMsg && (
          <p role="status" className="mt-1 flex items-start gap-2 rounded-xl bg-white/[0.06] px-3 py-2 text-xs text-white/75">
            <Bell className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {notifyMsg}
          </p>
        )}
      </section>

      <div className="mt-6 flex flex-wrap justify-between gap-2 border-t border-white/[0.08] pt-4">
        <button
          type="button"
          onClick={() => {
            dispatchTimer({ type: "resetCycle" });
            onClose();
          }}
          className="press h-11 rounded-xl px-3 text-sm text-white/70 hover:bg-white/10 hover:text-white"
        >
          사이클 처음부터 다시
        </button>
        <button
          type="button"
          onClick={onClose}
          className="press h-11 rounded-xl bg-[var(--accent)] px-5 text-sm font-medium text-[var(--accent-ink)] hover:brightness-105"
        >
          완료
        </button>
      </div>
    </Dialog>
  );
}
