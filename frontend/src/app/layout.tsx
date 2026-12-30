import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "katex/dist/katex.min.css";
import "./globals.css";

const inter = Inter({
  subsets: ["latin", "vietnamese"],
  variable: "--font-inter",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin", "vietnamese"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LearnMate StudyOS — Second Brain cho Hành trình Học tập",
  description:
    "Không gian quản lý toàn bộ quá trình học tập cá nhân hóa: Bản đồ Tri thức, Bài giảng 3-in-1, Exam DNA, Flashcards FSRS-6, Nhật ký tự động và Agent Orb.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={`${inter.variable} ${jetbrains.variable} dark`}>
      <body className="second-brain-bg brain-grid-overlay studyos-dark text-stone-100 antialiased selection:bg-[#e6c87a]/30 selection:text-[#f8e7b8]">
        {children}
      </body>
    </html>
  );
}
