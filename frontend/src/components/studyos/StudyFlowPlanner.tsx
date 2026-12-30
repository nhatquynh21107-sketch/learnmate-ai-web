"use client";

import { useMemo, useState } from "react";
import { CalendarDays, CheckCircle2, Clock, Download, LayoutGrid, List, Loader2, Sparkles } from "lucide-react";

export interface PlannerTaskItem {
  id: string;
  title: string;
  task_type: string;
  scheduled_start: string;
  scheduled_end: string;
  duration_minutes: number;
  status: string;
  priority_reason: string | null;
}

const WEEK_DAYS = [
  { key: 0, label: "Chủ nhật", short: "CN" },
  { key: 1, label: "Thứ 2", short: "T2" },
  { key: 2, label: "Thứ 3", short: "T3" },
  { key: 3, label: "Thứ 4", short: "T4" },
  { key: 4, label: "Thứ 5", short: "T5" },
  { key: 5, label: "Thứ 6", short: "T6" },
  { key: 6, label: "Thứ 7", short: "T7" },
];

const TASK_TYPE_STYLES: Record<string, { label: string; cls: string; border: string }> = {
  review: { label: "Ôn tập", cls: "bg-sky-500/20 text-sky-200", border: "border-sky-400/30" },
  practice: { label: "Luyện đề", cls: "bg-[#e6c87a]/20 text-[#fff3cc]", border: "border-[#e6c87a]/35" },
  reading: { label: "Đọc tài liệu", cls: "bg-emerald-500/20 text-emerald-200", border: "border-emerald-400/30" },
  quiz: { label: "Kiểm tra", cls: "bg-purple-500/20 text-purple-200", border: "border-purple-400/30" },
};

export function StudyFlowPlanner({
  subjectName,
  daysUntilExam,
  weakestTopicTitle,
  tasks,
  icsUrl,
  generating,
  onGenerate,
  onToggleTask,
}: {
  subjectName: string;
  daysUntilExam: number | null;
  weakestTopicTitle?: string | null;
  tasks: PlannerTaskItem[];
  icsUrl?: string | null;
  generating: boolean;
  onGenerate: () => void;
  onToggleTask: (task: PlannerTaskItem) => void;
}) {
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  const tasksByDay = useMemo(() => {
    const grouped: Record<number, PlannerTaskItem[]> = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
    for (const tk of tasks) {
      const dt = new Date(tk.scheduled_start);
      const dayIdx = Number.isNaN(dt.getTime()) ? 1 : dt.getDay();
      grouped[dayIdx].push(tk);
    }
    return grouped;
  }, [tasks]);

  function fmtTime(iso: string) {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return "--:--";
    return dt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  }

  return (
    <div className="space-y-4">
      {/* StudyFlow Header Bar */}
      <div className="glass-panel rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-[#e6c87a]" />
            <h2 className="text-base font-bold text-stone-100">
              Lịch ôn tập tuần (StudyFlow) — {subjectName}
            </h2>
          </div>
          <p className="text-xs text-stone-400 mt-0.5">
            {daysUntilExam !== null
              ? `Còn ${daysUntilExam} ngày đến kỳ thi`
              : "Lịch được sắp xếp tự động theo khung giờ rảnh"}
            {weakestTopicTitle ? ` • Gợi ý ưu tiên: "${weakestTopicTitle}"` : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-black/45 border border-white/10 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                viewMode === "grid" ? "bg-[#e6c87a] text-[#111711]" : "text-stone-300"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Lưới tuần
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                viewMode === "list" ? "bg-[#e6c87a] text-[#111711]" : "text-stone-300"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              Danh sách
            </button>
          </div>

          <button
            type="button"
            onClick={onGenerate}
            disabled={generating}
            className="btn-aurora px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
          >
            {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {generating ? "Đang xếp lịch AI..." : "Tạo gợi ý lịch mới"}
          </button>

          {icsUrl && (
            <a
              href={icsUrl}
              className="px-3 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-stone-200 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất .ics
            </a>
          )}
        </div>
      </div>

      {/* GRID VIEW (StudyFlow 7-day horizontal scrollable grid) */}
      {viewMode === "grid" ? (
        <div className="overflow-x-auto pb-2">
          <div className="grid grid-cols-7 gap-3 min-w-[980px]">
            {WEEK_DAYS.map((day) => {
              const dayTasks = tasksByDay[day.key] || [];
              const isOff = dayTasks.length === 0;
              return (
                <div
                  key={day.key}
                  className="glass-panel rounded-2xl p-3 flex flex-col gap-2.5 min-h-[280px]"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-white/10">
                    <div>
                      <div className="text-xs font-bold text-stone-100">{day.label}</div>
                      <div className="text-[11px] text-stone-400">{dayTasks.length} buổi học</div>
                    </div>
                    {isOff && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-300 border border-amber-400/25">
                        OFF
                      </span>
                    )}
                  </div>

                  {isOff ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-center py-6 text-stone-500 text-xs gap-1">
                      <CalendarDays className="w-5 h-5 opacity-40" />
                      <span>Không có lịch</span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {dayTasks.map((tk) => {
                        const st = TASK_TYPE_STYLES[tk.task_type] || TASK_TYPE_STYLES.review;
                        const done = tk.status === "completed";
                        return (
                          <div
                            key={tk.id}
                            onClick={() => onToggleTask(tk)}
                            className={`p-2.5 rounded-xl bg-black/35 border transition cursor-pointer space-y-1.5 ${
                              done ? "border-emerald-400/45 opacity-75" : `${st.border} hover:bg-white/8`
                            }`}
                          >
                            <div className="flex items-start gap-2">
                              <CheckCircle2
                                className={`w-4 h-4 shrink-0 mt-0.5 ${
                                  done ? "text-emerald-400" : "text-stone-500"
                                }`}
                              />
                              <div className={`text-xs font-semibold leading-snug ${done ? "line-through text-stone-400" : "text-stone-100"}`}>
                                {tk.title}
                              </div>
                            </div>
                            <div className="flex items-center gap-1 text-[11px] text-stone-400 font-mono pl-6">
                              <Clock className="w-3 h-3" />
                              {fmtTime(tk.scheduled_start)} – {fmtTime(tk.scheduled_end)}
                            </div>
                            <div className="flex flex-wrap items-center gap-1 pl-6">
                              <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${st.cls}`}>
                                {st.label}
                              </span>
                              <span className="px-2 py-0.5 rounded-md text-[10px] bg-white/8 text-stone-300 font-mono">
                                {tk.duration_minutes}p
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        /* LIST VIEW */
        <div className="glass-panel rounded-3xl p-5 space-y-2.5">
          {tasks.length === 0 ? (
            <p className="text-xs text-stone-400 py-6 text-center">
              Chưa có lịch ôn tập đang áp dụng. Hãy bấm &ldquo;Tạo gợi ý lịch mới&rdquo; để AI sắp xếp theo hiệu suất &amp; ngày thi.
            </p>
          ) : (
            tasks.map((tk) => (
              <div
                key={tk.id}
                className="p-3.5 rounded-2xl bg-black/30 border border-white/10 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-stone-100">{tk.title}</div>
                  <div className="text-stone-400 mt-0.5 font-mono">
                    {new Date(tk.scheduled_start).toLocaleString("vi-VN")} • {tk.duration_minutes} phút
                  </div>
                  {tk.priority_reason && <div className="text-stone-300 mt-1">{tk.priority_reason}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => onToggleTask(tk)}
                  className={`px-3 py-1.5 rounded-full font-semibold shrink-0 inline-flex items-center gap-1 cursor-pointer ${
                    tk.status === "completed"
                      ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/35"
                      : "bg-white/10 border border-white/15 text-stone-200"
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {tk.status === "completed" ? "Hoàn thành" : "Xong"}
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
