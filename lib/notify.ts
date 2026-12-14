"use client";

export type NotifyPermission = NotificationPermission | "unsupported";

export function notificationPermission(): NotifyPermission {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotifyPermission> {
  if (notificationPermission() === "unsupported") return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return notificationPermission();
  }
}

/** 탭이 보이지 않을 때만 조용히 알려 줍니다. */
export async function showNotification(title: string, body: string): Promise<void> {
  if (notificationPermission() !== "granted") return;
  if (typeof document !== "undefined" && document.visibilityState === "visible") return;
  const options: NotificationOptions = { body, icon: "/icon.svg", tag: "focus-room", silent: true };
  try {
    // 모바일 크롬은 서비스 워커를 통해서만 알림을 띄울 수 있습니다.
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, options);
        return;
      }
    }
    const n = new Notification(title, options);
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    // 알림을 띄울 수 없는 환경이면 조용히 넘어갑니다.
  }
}
