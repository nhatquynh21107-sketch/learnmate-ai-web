"use client";

import React from "react";
import {
  BookMarked,
  BookOpen,
  CalendarDays,
  Dna,
  FolderKanban,
  GraduationCap,
  LayoutGrid,
  Network,
} from "lucide-react";

export type StudyOSTabId =
  | "dashboard"
  | "portfolio"
  | "study"
  | "graph"
  | "exam_fsrs"
  | "journal"
  | "gpa"
  | "planner";

const DOCK_ITEMS: Array<{
  id: StudyOSTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "dashboard", label: "1. Tổng quan & Second Brain", icon: LayoutGrid },
  { id: "portfolio", label: "2. Hồ sơ môn học", icon: FolderKanban },
  { id: "study", label: "3. Học & Luyện tập (NotebookLM)", icon: BookOpen },
  { id: "graph", label: "4. Bản đồ Tri thức & Bài giảng 3-in-1", icon: Network },
  { id: "exam_fsrs", label: "5. Exam DNA & Flashcards FSRS-6", icon: Dna },
  { id: "journal", label: "6. Nhật ký học tập (Auto-Journal)", icon: BookMarked },
  { id: "gpa", label: "7. Theo dõi GPA (Chuẩn FTU2)", icon: GraduationCap },
  { id: "planner", label: "8. Kế hoạch & Lịch ôn tập", icon: CalendarDays },
];

export function RightFeatureDock({
  activeTab,
  onSelect,
}: {
  activeTab: StudyOSTabId;
  onSelect: (tab: StudyOSTabId) => void;
}) {
  return (
    <aside
      aria-label="Thanh công cụ tính năng StudyOS"
      className="hidden md:flex fixed right-4 top-1/2 z-30 -translate-y-1/2 flex-col items-center gap-1.5 rounded-full glass-pill p-2 shadow-2xl"
    >
      {DOCK_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = activeTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            className={`group relative flex h-10 w-10 items-center justify-center rounded-full transition-all cursor-pointer ${
              active
                ? "bg-[#e6c87a] text-[#131912] shadow-md shadow-[#e6c87a]/30"
                : "text-stone-400 hover:bg-white/10 hover:text-stone-100"
            }`}
          >
            <Icon className="h-4 w-4" />
            <span className="pointer-events-none absolute right-12 translate-x-1 whitespace-nowrap rounded-xl border border-white/15 bg-[#0f1711]/95 px-3 py-1.5 text-xs font-medium text-stone-100 opacity-0 shadow-xl backdrop-blur-md transition-all group-hover:translate-x-0 group-hover:opacity-100">
              {item.label}
            </span>
          </button>
        );
      })}
    </aside>
  );
}
