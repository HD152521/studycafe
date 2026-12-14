"use client";

import Dialog from "./Dialog";

const SHORTCUTS: Array<[string[], string]> = [
  [["Space"], "시작 / 일시정지"],
  [["R"], "현재 단계 초기화"],
  [["S"], "다음 단계로 건너뛰기"],
  [["M"], "배경 소리 켜기 / 음소거"],
  [["F"], "집중 모드 켜기 / 끄기"],
  [["Esc"], "집중 모드 나가기"],
  [["?"], "이 도움말 열기"],
];

export default function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="키보드 단축키"
      description="입력창에 글을 쓰는 중에는 단축키가 동작하지 않아요. 한글 입력 상태에서도 그대로 쓸 수 있어요."
    >
      <dl className="divide-y divide-white/[0.07]">
        {SHORTCUTS.map(([keys, desc]) => (
          <div key={desc} className="flex items-center justify-between gap-4 py-3">
            <dt className="text-sm text-white/80">{desc}</dt>
            <dd className="flex gap-1">
              {keys.map((k) => (
                <kbd
                  key={k}
                  className="min-w-8 rounded-lg border border-white/15 border-b-[3px] border-b-white/20 bg-white/[0.07] px-2 py-1 text-center font-display text-xs text-white"
                >
                  {k}
                </kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
