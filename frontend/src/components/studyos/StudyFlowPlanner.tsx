"use client";

import { FormEvent, useMemo, useState } from "react";
import {
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  LayoutGrid,
  List,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { apiRequest } from "@/lib/api";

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
  { key: 0, label: "Chủ nhật" },
  { key: 1, label: "Thứ 2" },
  { key: 2, label: "Thứ 3" },
  { key: 3, label: "Thứ 4" },
  { key: 4, label: "Thứ 5" },
  { key: 5, label: "Thứ 6" },
  { key: 6, label: "Thứ 7" },
];

const TASK_TYPE_STYLES: Record<string, { label: string; cls: string; border: string }> = {
  review: { label: "Ôn tập", cls: "bg-sky-500/20 text-sky-200", border: "border-sky-400/30" },
  practice: { label: "Luyện đề", cls: "bg-[#e6c87a]/20 text-[#fff3cc]", border: "border-[#e6c87a]/35" },
  reading: { label: "Đọc tài liệu", cls: "bg-emerald-500/20 text-emerald-200", border: "border-emerald-400/30" },
  quiz: { label: "Kiểm tra", cls: "bg-purple-500/20 text-purple-200", border: "border-purple-400/30" },
  self_study: { label: "Tự học", cls: "bg-pink-500/20 text-pink-200", border: "border-pink-400/30" },
};

function nextDateForWeekday(targetDayOfWeek: number): string {
  const now = new Date();
  const diff = (targetDayOfWeek - now.getDay() + 7) % 7;
  const d = new Date(now);
  d.setDate(now.getDate() + diff);
  return d.toISOString().slice(0, 10);
}

export function StudyFlowPlanner({
  subjectId,
  subjectName,
  daysUntilExam,
  weakestTopicTitle,
  tasks,
  icsUrl,
  generating,
  onGenerate,
  onToggleTask,
  onTasksMutated,
}: {
  subjectId: string;
  subjectName: string;
  daysUntilExam: number | null;
  weakestTopicTitle?: string | null;
  tasks: PlannerTaskItem[];
  icsUrl?: string | null;
  generating: boolean;
  onGenerate: () => void;
  onToggleTask: (task: PlannerTaskItem) => void;
  onTasksMutated: () => void;
}) {
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");

  // Google-Calendar-style Add / Edit Event Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<PlannerTaskItem | null>(null);
  const [title, setTitle] = useState("");
  const [taskType, setTaskType] = useState("review");
  const [dateStr, setDateStr] = useState(new Date().toISOString().slice(0, 10));
  const [timeStr, setTimeStr] = useState("19:00");
  const [duration, setDuration] = useState("60");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const tasksByDay = useMemo(() => {
    const grouped: Record<number, PlannerTaskItem[]> = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
    for (const tk of tasks) {
      const dt = new Date(tk.scheduled_start);
      const dayIdx = Number.isNaN(dt.getTime()) ? 1 : dt.getDay();
      grouped[dayIdx].push(tk);
    }
    return grouped;
  }, [tasks]);

  function openAddModal(weekday?: number) {
    setEditingTask(null);
    setTitle("");
    setTaskType("review");
    setDateStr(weekday !== undefined ? nextDateForWeekday(weekday) : new Date().toISOString().slice(0, 10));
    setTimeStr("19:00");
    setDuration("60");
    setNote("");
    setModalOpen(true);
  }

  function openEditModal(e: React.MouseEvent, tk: PlannerTaskItem) {
    e.stopPropagation();
    setEditingTask(tk);
    setTitle(tk.title);
    setTaskType(tk.task_type || "review");
    const dt = new Date(tk.scheduled_start);
    if (!Number.isNaN(dt.getTime())) {
      setDateStr(dt.toISOString().slice(0, 10));
      const hh = String(dt.getHours()).padStart(2, "0");
      const mm = String(dt.getMinutes()).padStart(2, "0");
      setTimeStr(`${hh}:${mm}`);
    }
    setDuration(String(tk.duration_minutes || 60));
    setNote(tk.priority_reason || "");
    setModalOpen(true);
  }

  async function handleSaveTask(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      const isoStart = new Date(`${dateStr}T${timeStr}:00`).toISOString();
      const body = {
        title: title.trim(),
        task_type: taskType,
        scheduled_start: isoStart,
        duration_minutes: Math.max(15, parseInt(duration, 10) || 60),
        priority_reason: note.trim() || null,
      };
      if (editingTask) {
        await apiRequest(`/studyos/planner/tasks/${editingTask.id}`, {
          method: "PUT",
          body: JSON.stringify(body),
        });
      } else {
        await apiRequest(`/studyos/subjects/${subjectId}/planner/tasks`, {
          method: "POST",
          body: JSON.stringify(body),
        });
      }
      setModalOpen(false);
      onTasksMutated();
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteTask(e: React.MouseEvent, taskId: string) {
    e.stopPropagation();
    await apiRequest(`/studyos/planner/tasks/${taskId}`, { method: "DELETE" }).catch(() => {});
    onTasksMutated();
  }

  function fmtTime(iso: string) {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return "--:--";
    return dt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  }

  return (
    <div className="space-y-4">
      {/* StudyFlow Header Bar (Self-Customizable + Optional AI Assist) */}
      <div className="glass-panel rounded-3xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <CalendarDays className="w-5 h-5 text-[#e6c87a]" />
            <h2 className="text-base font-bold text-stone-100">
              Lịch học cá nhân (StudyFlow Calendar) — {subjectName}
            </h2>
          </div>
          <p className="text-xs text-stone-400 mt-0.5">
            Tự do thêm, sửa, xóa lịch như Google Calendar — hoặc bấm &ldquo;AI gợi ý lịch&rdquo; bất cứ lúc nào
            {daysUntilExam !== null ? ` • Còn ${daysUntilExam} ngày đến kỳ thi` : ""}
            {weakestTopicTitle ? ` • Ưu tiên: "${weakestTopicTitle}"` : ""}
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
            onClick={() => openAddModal()}
            className="btn-aurora px-3.5 py-2 rounded-xl text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm buổi học
          </button>

          <button
            type="button"
            onClick={onGenerate}
            disabled={generating}
            className="px-3.5 py-2 rounded-xl border border-[#e6c87a]/40 bg-[#e6c87a]/12 hover:bg-[#e6c87a]/20 text-[#fff3cc] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
          >
            {generating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            {generating ? "AI đang xếp lịch..." : "AI gợi ý lịch"}
          </button>

          {icsUrl && (
            <a
              href={icsUrl}
              className="px-3 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-stone-200 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              .ics
            </a>
          )}
        </div>
      </div>

      {/* GRID VIEW (7-day Google Calendar / StudyFlow board) */}
      {viewMode === "grid" ? (
        <div className="overflow-x-auto pb-2">
          <div className="grid grid-cols-7 gap-3 min-w-[980px]">
            {WEEK_DAYS.map((day) => {
              const dayTasks = tasksByDay[day.key] || [];
              const isOff = dayTasks.length === 0;
              return (
                <div
                  key={day.key}
                  className="glass-panel rounded-2xl p-3 flex flex-col gap-2.5 min-h-[300px]"
                >
                  <div className="flex items-center justify-between pb-2 border-b border-white/10">
                    <div>
                      <div className="text-xs font-bold text-stone-100">{day.label}</div>
                      <div className="text-[11px] text-stone-400">{dayTasks.length} buổi học</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openAddModal(day.key)}
                      title={`Thêm buổi học vào ${day.label}`}
                      className="p-1 rounded-lg bg-white/6 hover:bg-[#e6c87a] hover:text-[#111711] text-stone-300 transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {isOff ? (
                    <button
                      type="button"
                      onClick={() => openAddModal(day.key)}
                      className="flex-1 flex flex-col items-center justify-center text-center py-6 rounded-xl border border-dashed border-white/10 hover:border-[#e6c87a]/40 text-stone-500 hover:text-[#e6c87a] text-xs gap-1.5 transition cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Thêm lịch {day.label}</span>
                    </button>
                  ) : (
                    <div className="space-y-2">
                      {dayTasks.map((tk) => {
                        const st = TASK_TYPE_STYLES[tk.task_type] || TASK_TYPE_STYLES.review;
                        const done = tk.status === "completed";
                        return (
                          <div
                            key={tk.id}
                            onClick={() => onToggleTask(tk)}
                            className={`group p-2.5 rounded-xl bg-black/35 border transition cursor-pointer space-y-1.5 ${
                              done ? "border-emerald-400/45 opacity-75" : `${st.border} hover:bg-white/8`
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1">
                              <div className="flex items-start gap-1.5 min-w-0">
                                <CheckCircle2
                                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                                    done ? "text-emerald-400" : "text-stone-500"
                                  }`}
                                />
                                <div className={`text-xs font-semibold leading-snug ${done ? "line-through text-stone-400" : "text-stone-100"}`}>
                                  {tk.title}
                                </div>
                              </div>
                              <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 shrink-0 transition">
                                <button
                                  type="button"
                                  onClick={(e) => openEditModal(e, tk)}
                                  title="Sửa buổi học"
                                  className="p-1 rounded hover:bg-[#e6c87a]/20 text-stone-300 hover:text-[#e6c87a] cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => handleDeleteTask(e, tk.id)}
                                  title="Xóa buổi học"
                                  className="p-1 rounded hover:bg-red-500/20 text-stone-400 hover:text-red-300 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 text-[11px] text-stone-400 font-mono pl-5">
                              <Clock className="w-3 h-3" />
                              {fmtTime(tk.scheduled_start)} – {fmtTime(tk.scheduled_end)}
                            </div>
                            <div className="flex flex-wrap items-center gap-1 pl-5">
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
        <div className="glass-panel rounded-3xl p-5 space-y-2.5">
          {tasks.length === 0 ? (
            <p className="text-xs text-stone-400 py-6 text-center">
              Chưa có buổi học nào. Bấm &ldquo;+ Thêm buổi học&rdquo; để tự lên lịch hoặc &ldquo;AI gợi ý lịch&rdquo; để hệ thống hỗ trợ.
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
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleTask(tk)}
                    className={`px-3 py-1.5 rounded-full font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      tk.status === "completed"
                        ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/35"
                        : "bg-white/10 border border-white/15 text-stone-200"
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {tk.status === "completed" ? "Hoàn thành" : "Xong"}
                  </button>
                  <button
                    type="button"
                    onClick={(e) => openEditModal(e, tk)}
                    className="p-1.5 rounded-lg text-stone-300 hover:text-[#e6c87a] hover:bg-white/10 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteTask(e, tk.id)}
                    className="p-1.5 rounded-lg text-stone-400 hover:text-red-300 hover:bg-red-500/15 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ADD / EDIT STUDY EVENT MODAL (GOOGLE CALENDAR STYLE) */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-md glass-panel rounded-3xl border border-white/15 overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-white/10 bg-[#0b120d]/90 flex items-center justify-between">
              <h3 className="font-bold text-sm text-stone-100">
                {editingTask ? "Chỉnh sửa buổi học" : "Thêm buổi học mới vào lịch"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 rounded-lg text-stone-400 hover:text-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveTask} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block text-stone-300 font-semibold mb-1">Tên buổi học / Việc cần làm</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="VD: Ôn Chương 5 + Làm 10 câu trắc nghiệm"
                  className="w-full px-3.5 py-2.5 rounded-xl studyos-input text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-semibold mb-1">Ngày học</label>
                  <input
                    type="date"
                    required
                    value={dateStr}
                    onChange={(e) => setDateStr(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl studyos-input"
                  />
                </div>
                <div>
                  <label className="block text-stone-300 font-semibold mb-1">Giờ bắt đầu</label>
                  <input
                    type="time"
                    required
                    value={timeStr}
                    onChange={(e) => setTimeStr(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl studyos-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-semibold mb-1">Thời lượng (phút)</label>
                  <input
                    type="number"
                    min={15}
                    max={360}
                    step={15}
                    value={duration}
                    onChange={(e) => setDuration(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl studyos-input font-mono"
                  />
                </div>
                <div>
                  <label className="block text-stone-300 font-semibold mb-1">Loại hoạt động</label>
                  <select
                    value={taskType}
                    onChange={(e) => setTaskType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl studyos-input"
                  >
                    <option value="review">Ôn tập</option>
                    <option value="practice">Luyện đề</option>
                    <option value="reading">Đọc tài liệu</option>
                    <option value="quiz">Kiểm tra</option>
                    <option value="self_study">Tự học</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-stone-300 font-semibold mb-1">Ghi chú (tùy chọn)</label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Mục tiêu cụ thể của buổi này..."
                  className="w-full px-3.5 py-2 rounded-xl studyos-input"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-white/15 text-stone-300 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl btn-aurora inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {saving ? "Đang lưu..." : editingTask ? "Lưu thay đổi" : "Thêm vào lịch"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
