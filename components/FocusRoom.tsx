"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { BarChart3, ChevronDown, Focus, Keyboard, ListTodo, Minimize2, Settings, Volume2, VolumeX } from "lucide-react";
import Scene from "./Scene";
import TimerPanel, { MiniTimer, TimerFace } from "./TimerPanel";
import SoundPanel, { SoundGate } from "./SoundPanel";
import TasksPanel from "./TasksPanel";
import StatsPanel from "./StatsPanel";
import SettingsDialog from "./SettingsDialog";
import ShortcutsDialog from "./ShortcutsDialog";
import { AudioSync, ServiceWorkerRegister, TimerRunner, useEngineStatus } from "./Effects";
import { live, userTimerAction } from "@/lib/controller";
import { toggleMute } from "@/lib/mixer";
import { SOUND_IDS, dominantScene } from "@/lib/sounds";
import { useStore } from "@/lib/storage";
import { mixerStore, tasksStore, timerStore } from "@/lib/stores";

type Tab = "sound" | "tasks" | "stats";

const TABS: Array<{ id: Tab; label: string; Icon: typeof Volume2 }> = [
  { id: "sound", label: "소리", Icon: Volume2 },
  { id: "tasks", label: "할 일", Icon: ListTodo },
  { id: "stats", label: "기록", Icon: BarChart3 },
];

/* 휴대폰·태블릿(데스크톱 레이아웃 미만)인지 — 서버와 첫 렌더에서는 false */
const COMPACT_QUERY = "(max-width: 1023.98px)";
function subscribeCompact(cb: () => void) {
  const mq = window.matchMedia(COMPACT_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
function useCompact(): boolean {
  return useSyncExternalStore(
    subscribeCompact,
    () => window.matchMedia(COMPACT_QUERY).matches,
    () => false,
  );
}

function isTextEntry(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement) {
    return !["range", "checkbox", "radio", "button", "submit", "reset"].includes(el.type);
  }
  return false;
}

function isActivatable(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  return Boolean(el.closest("button, a, [role='button'], [role='switch'], [role='checkbox'], [role='tab'], input, summary"));
}

function LiveRegion() {
  const msg = useSyncExternalStore(live.subscribe, live.get, live.getServer);
  return (
    <div className="sr-only" aria-live="polite" aria-atomic="true">
      {msg}
    </div>
  );
}

function MuteButton() {
  const mixer = useStore(mixerStore);
  const status = useEngineStatus();
  if (status === "unsupported") return null;
  const silent = mixer.muted || status !== "running";
  return (
    <button
      type="button"
      onClick={toggleMute}
      className="glass icon-btn"
      aria-label={silent ? "배경 소리 켜기 (M)" : "배경 소리 음소거 (M)"}
      aria-pressed={!silent}
      title={silent ? "소리 켜기 (M)" : "음소거 (M)"}
    >
      {silent ? <VolumeX className="size-[18px]" aria-hidden="true" /> : <Volume2 className="size-[18px]" aria-hidden="true" />}
    </button>
  );
}

function BrandMark() {
  return (
    <svg viewBox="0 0 32 32" className="size-8" aria-hidden="true">
      <defs>
        <radialGradient id="brand-glow" cx="50%" cy="55%" r="50%">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="16" cy="16" r="15" fill="url(#brand-glow)" />
      <circle cx="16" cy="16.5" r="10" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.4" />
      <path d="M16 6.5a10 10 0 1 1-8.7 14.9" fill="none" stroke="var(--accent)" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M16 11.2c-1.6 2.4-2.2 3.9-2.2 5.2a2.2 2.2 0 0 0 4.4 0c0-1.3-.6-2.8-2.2-5.2z" fill="var(--accent)" />
    </svg>
  );
}

/** 탭에 붙는 작은 상태 표시: 소리 재생 중 / 남은 할 일 수 */
function TabBadge({ id }: { id: Tab }) {
  const mixer = useStore(mixerStore);
  const tasks = useStore(tasksStore);
  const status = useEngineStatus();
  if (id === "sound") {
    const playing = !mixer.muted && status === "running" && SOUND_IDS.some((s) => mixer.volumes[s] > 0);
    return playing ? (
      <span className="size-1.5 rounded-full bg-[var(--accent)] shadow-[0_0_8px_var(--accent)]" aria-label="재생 중" role="img" />
    ) : null;
  }
  if (id === "tasks") {
    const left = tasks.items.filter((t) => !t.done).length;
    return left > 0 ? (
      <span className="digits min-w-5 rounded-full bg-white/12 px-1.5 text-center font-display text-[11px] leading-5 text-white/85">
        <span className="sr-only">남은 일 </span>
        {left}
      </span>
    ) : null;
  }
  return null;
}

export default function FocusRoom() {
  const timer = useStore(timerStore);
  const mixer = useStore(mixerStore);
  const compact = useCompact();
  const [tab, setTab] = useState<Tab>("sound");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [focusMode, setFocusMode] = useState(false);
  const [hintVisible, setHintVisible] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const hintTimer = useRef<number | null>(null);
  const dragStart = useRef<number | null>(null);
  const focusToggleRef = useRef<HTMLButtonElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ sound: null, tasks: null, stats: null });

  const scene = dominantScene(mixer.volumes);
  const sheetShown = compact && sheetOpen;

  const revealHint = () => {
    setHintVisible(true);
    if (hintTimer.current !== null) window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => setHintVisible(false), 2600);
  };

  const enterFocus = () => {
    setFocusMode(true);
    revealHint();
  };

  const exitFocus = () => {
    setFocusMode(false);
    setHintVisible(false);
  };

  const closeSheet = (returnFocus = false) => {
    setSheetOpen(false);
    setDragY(0);
    if (returnFocus) tabRefs.current[tab]?.focus({ preventScroll: true });
  };

  // 집중 모드 진입/종료 시 포커스 이동
  const wasFocusMode = useRef(false);
  useEffect(() => {
    if (focusMode) {
      overlayRef.current?.focus();
      wasFocusMode.current = true;
    } else if (wasFocusMode.current) {
      wasFocusMode.current = false;
      focusToggleRef.current?.focus({ preventScroll: true });
    }
  }, [focusMode]);

  // 휴대폰에서 시트가 열려 있는 동안 뒤 화면이 스크롤되지 않게
  useEffect(() => {
    if (!sheetShown) return;
    const root = document.documentElement;
    const prev = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = prev;
    };
  }, [sheetShown]);

  useEffect(
    () => () => {
      if (hintTimer.current !== null) window.clearTimeout(hintTimer.current);
    },
    [],
  );

  // 전역 키보드 단축키 (e.code 기준이라 한글 입력 상태에서도 동작)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector("dialog[open]")) return;
      if (e.code === "Escape" && sheetShown && !focusMode) {
        e.preventDefault();
        setSheetOpen(false);
        tabRefs.current[tab]?.focus({ preventScroll: true });
        return;
      }
      if (isTextEntry(e.target)) return;
      if (e.code === "Escape" && focusMode) {
        e.preventDefault();
        exitFocus();
        return;
      }
      if (e.repeat) return;
      switch (e.code) {
        case "Space":
          if (isActivatable(e.target)) return; // 버튼 위에서는 그 버튼을 누르도록
          e.preventDefault();
          userTimerAction({ type: "toggle" });
          break;
        case "KeyR":
          e.preventDefault();
          userTimerAction({ type: "reset" });
          break;
        case "KeyS":
          e.preventDefault();
          userTimerAction({ type: "skip" });
          break;
        case "KeyM":
          e.preventDefault();
          toggleMute();
          break;
        case "KeyF":
          e.preventDefault();
          if (focusMode) exitFocus();
          else enterFocus();
          break;
        case "Slash":
          if (e.shiftKey || e.key === "?") {
            e.preventDefault();
            setHelpOpen(true);
          }
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // enterFocus/exitFocus는 상태 setter만 쓰므로 아래 값만 의존합니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusMode, sheetShown, tab]);

  const selectTab = (id: Tab) => {
    if (compact) {
      if (sheetOpen && tab === id) {
        closeSheet();
        return;
      }
      setSheetOpen(true);
    }
    setTab(id);
  };

  const onTabKey = (e: ReactKeyboardEvent, index: number) => {
    let next = index;
    if (e.key === "ArrowRight") next = (index + 1) % TABS.length;
    else if (e.key === "ArrowLeft") next = (index - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    else return;
    e.preventDefault();
    const id = TABS[next].id;
    setTab(id);
    tabRefs.current[id]?.focus();
  };

  // 시트 손잡이를 아래로 쓸어 닫기
  const onHandleDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button")) return;
    dragStart.current = e.clientY;
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onHandleMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStart.current === null) return;
    setDragY(Math.max(0, e.clientY - dragStart.current));
  };
  const onHandleUp = () => {
    if (dragStart.current === null) return;
    dragStart.current = null;
    if (dragY > 70) closeSheet(true);
    else setDragY(0);
  };

  return (
    <div data-phase={timer.phase} className="phase-root relative min-h-dvh overflow-x-clip">
      <Scene scene={scene} phase={timer.phase} dimmed={focusMode} />
      <TimerRunner />
      <AudioSync />
      <ServiceWorkerRegister />
      <LiveRegion />

      <div
        inert={focusMode}
        aria-hidden={focusMode || undefined}
        className={`mx-auto flex min-h-dvh max-w-6xl flex-col px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(0.5rem,env(safe-area-inset-top))] transition-opacity duration-700 sm:px-6 ${
          focusMode ? "pointer-events-none opacity-0" : "opacity-100"
        }`}
      >
        <header className="flex items-center justify-between gap-3 py-3">
          <h1 className="flex items-center gap-2.5 font-display text-[17px] font-medium tracking-tight text-white">
            <BrandMark />
            집중의 방
          </h1>
          <nav className="flex items-center gap-1.5 sm:gap-2" aria-label="도구">
            <MuteButton />
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="glass icon-btn max-sm:hidden"
              aria-label="키보드 단축키 보기 (?)"
              aria-haspopup="dialog"
              title="단축키 (?)"
            >
              <Keyboard className="size-[18px]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="glass icon-btn"
              aria-label="타이머 설정"
              aria-haspopup="dialog"
              title="설정"
            >
              <Settings className="size-[18px]" aria-hidden="true" />
            </button>
            <button
              ref={focusToggleRef}
              type="button"
              onClick={enterFocus}
              className="glass press flex h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 text-sm text-white/85 hover:text-white sm:px-4"
              aria-label="집중 모드 (F)"
              title="집중 모드 (F)"
            >
              <Focus className="size-[18px]" aria-hidden="true" />
              <span className="hidden sm:inline">집중 모드</span>
            </button>
          </nav>
        </header>

        <main className="grid flex-1 grid-cols-1 items-center gap-10 pb-20 pt-2 lg:grid-cols-[minmax(0,1fr)_25rem] lg:gap-12 lg:pb-4 lg:pt-4">
          <div
            className={`flex flex-col items-center transition-[opacity,scale] duration-500 ease-sheet ${
              sheetShown ? "scale-[0.94] opacity-30" : ""
            }`}
          >
            <TimerPanel onOpenSettings={() => setSettingsOpen(true)} />
            <div className="mt-5 h-10">
              <SoundGate compact />
            </div>
          </div>

          {/* 휴대폰: 바닥에 떠 있는 탭 막대가 위로 펼쳐지는 시트 / 데스크톱: 오른쪽 패널 */}
          <aside
            aria-label="소리, 할 일, 기록"
            style={
              {
                "--sheet-h": "min(64dvh, 34rem)",
                transform: dragY ? `translateY(${dragY}px)` : undefined,
              } as CSSProperties
            }
            className={`glass-strong flex flex-col overflow-hidden max-lg:fixed max-lg:inset-x-3 max-lg:bottom-[max(0.75rem,env(safe-area-inset-bottom))] max-lg:z-30 max-lg:mx-auto max-lg:max-w-[36rem] max-lg:rounded-[26px] lg:h-[min(calc(100dvh_-_9rem),46rem)] lg:min-h-[30rem] lg:self-center lg:rounded-[28px] ${
              dragY ? "" : "max-lg:transition-[height,transform] max-lg:duration-500 max-lg:ease-sheet"
            } ${sheetOpen ? "max-lg:h-[calc(4rem_+_var(--sheet-h))]" : "max-lg:h-16"}`}
          >
            <div role="tablist" aria-label="패널" className="flex h-16 shrink-0 gap-1 p-2 lg:border-b lg:border-white/8">
              {TABS.map(({ id, label, Icon }, i) => {
                const selected = tab === id;
                const highlighted = selected && (!compact || sheetOpen);
                return (
                  <button
                    key={id}
                    ref={(el) => {
                      tabRefs.current[id] = el;
                    }}
                    type="button"
                    role="tab"
                    id={`tab-${id}`}
                    aria-selected={selected}
                    aria-controls={`panel-${id}`}
                    aria-expanded={compact ? sheetOpen && selected : undefined}
                    tabIndex={selected ? 0 : -1}
                    onClick={() => selectTab(id)}
                    onKeyDown={(e) => onTabKey(e, i)}
                    className={`press flex flex-1 items-center justify-center gap-2 rounded-[18px] text-sm ${
                      highlighted
                        ? "bg-white/[0.11] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                        : "text-white/65 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    <Icon className={`size-[18px] ${highlighted ? "text-[var(--accent)]" : ""}`} aria-hidden="true" />
                    {label}
                    <TabBadge id={id} />
                  </button>
                );
              })}
            </div>

            <div
              inert={compact && !sheetOpen}
              className="flex min-h-0 flex-col max-lg:h-[var(--sheet-h)] max-lg:shrink-0 max-lg:border-t max-lg:border-white/8 lg:flex-1"
            >
              {/* 휴대폰 시트 머리: 작은 타이머 + 닫기 (아래로 쓸어도 닫혀요) */}
              <div
                className="relative shrink-0 touch-none px-4 pb-3 pt-4 lg:hidden"
                onPointerDown={onHandleDown}
                onPointerMove={onHandleMove}
                onPointerUp={onHandleUp}
                onPointerCancel={onHandleUp}
              >
                <span className="absolute left-1/2 top-1.5 h-1 w-9 -translate-x-1/2 rounded-full bg-white/20" aria-hidden="true" />
                <div className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <MiniTimer />
                  </div>
                  <button
                    type="button"
                    onClick={() => closeSheet(true)}
                    className="icon-btn shrink-0 bg-white/[0.06] hover:bg-white/12"
                    aria-label="패널 닫기"
                  >
                    <ChevronDown className="size-5" aria-hidden="true" />
                  </button>
                </div>
              </div>
              {TABS.map(({ id }) => (
                <div
                  key={id}
                  role="tabpanel"
                  id={`panel-${id}`}
                  aria-labelledby={`tab-${id}`}
                  hidden={tab !== id}
                  tabIndex={0}
                  className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 focus-visible:outline-offset-[-2px] max-lg:border-t max-lg:border-white/[0.06] sm:p-5"
                >
                  {id === "sound" && <SoundPanel />}
                  {id === "tasks" && <TasksPanel />}
                  {id === "stats" && tab === "stats" && <StatsPanel />}
                </div>
              ))}
            </div>
          </aside>
        </main>

        <footer className="hidden pt-2 text-center text-xs text-white/50 lg:block">
          모든 소리는 브라우저에서 실시간으로 만들어지고, 기록은 이 기기에만 저장돼요. ·{" "}
          <button type="button" onClick={() => setHelpOpen(true)} className="underline-offset-4 hover:text-white hover:underline">
            단축키
          </button>
        </footer>
      </div>

      {/* 휴대폰 시트 뒤 배경: 누르면 닫혀요 */}
      {sheetShown && !focusMode && (
        <div className="fixed inset-0 z-20 bg-black/40 animate-fade-in lg:hidden" onClick={() => closeSheet(true)} aria-hidden="true" />
      )}

      {focusMode && (
        <div
          ref={overlayRef}
          tabIndex={-1}
          role="region"
          aria-label="집중 모드"
          onPointerMove={revealHint}
          onPointerDown={revealHint}
          className={`fixed inset-0 z-40 flex flex-col items-center justify-center overflow-hidden outline-none animate-fade-in ${
            hintVisible ? "" : "cursor-none"
          }`}
        >
          <div className="animate-phase-in">
            <TimerFace variant="focus" />
          </div>
          <button
            type="button"
            onClick={exitFocus}
            onFocus={revealHint}
            className={`glass press absolute bottom-[max(2rem,env(safe-area-inset-bottom))] flex h-11 items-center gap-2 rounded-full px-5 text-sm text-white/85 hover:text-white focus-visible:opacity-100 ${
              hintVisible ? "opacity-100" : "opacity-0"
            }`}
            style={{ transition: "opacity 0.6s ease, transform 0.18s ease" }}
          >
            <Minimize2 className="size-4" aria-hidden="true" />
            집중 모드 나가기 <kbd className="rounded-md border border-white/15 px-1.5 font-sans text-[11px] text-white/65">Esc</kbd>
          </button>
        </div>
      )}

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ShortcutsDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}
