import type { Metadata, Viewport } from "next";
import { Noto_Sans_KR, Outfit } from "next/font/google";
import "./globals.css";

// 숫자·제목용 기하학적 산세리프
const display = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

// 본문용 한글 글꼴
const body = Noto_Sans_KR({
  subsets: ["latin"],
  variable: "--font-noto-kr",
  display: "swap",
});

const title = "집중의 방 — 뽀모도로 타이머와 생성형 백색소음";
const description =
  "빗소리·카페·파도·모닥불을 실시간으로 만들어 들려주는 뽀모도로 집중 타이머. 할 일과 집중 기록까지 한곳에서, 설치 없이 바로.";

export const metadata: Metadata = {
  title: { default: "집중의 방", template: "%s · 집중의 방" },
  description,
  applicationName: "집중의 방",
  keywords: ["뽀모도로", "집중 타이머", "백색소음", "빗소리", "카페 소음", "공부 타이머"],
  openGraph: {
    title,
    description,
    type: "website",
    locale: "ko_KR",
    siteName: "집중의 방",
  },
  twitter: { card: "summary", title, description },
  appleWebApp: { capable: true, title: "집중의 방", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#080b16",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${display.variable} ${body.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
