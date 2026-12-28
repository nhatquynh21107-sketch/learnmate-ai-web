import type { Metadata } from "next";
import { Geologica, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const geologica = Geologica({
  subsets: ["latin", "vietnamese"],
  weight: ["300", "400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LearnMate AI — Không gian học tập cá nhân",
  description:
    "Quản lý tài liệu, luyện tập theo chủ đề, hỏi đáp Gia sư AI có trang tham khảo và lập lịch ôn thi theo khung giờ rảnh.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={`${geologica.variable} ${jetbrainsMono.variable}`}>
      <body className="antialiased min-h-screen">{children}</body>
    </html>
  );
}
