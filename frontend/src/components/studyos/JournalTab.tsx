"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { BookMarked, Plus } from "lucide-react";
import { apiRequest } from "@/lib/api";

interface JournalEntry {
  id: string;
  entry_type: string;
  title: string;
  summary: string;
  score_delta: number | null;
  created_at: string;
}

const BADGE_MAP: Record<string, { label: string; cls: string }> = {
  lesson_done: { label: "Bài giảng & Quiz", cls: "bg-indigo-50 text-indigo-700" },
  flashcard_session: { label: "Ôn FSRS-6", cls: "bg-emerald-50 text-emerald-700" },
  exam_dna: { label: "Exam DNA", cls: "bg-violet-50 text-violet-700" },
  exam_result: { label: "Đề thi thử", cls: "bg-amber-50 text-amber-800" },
  manual: { label: "Ghi chú cá nhân", cls: "bg-slate-100 text-slate-700" },
};

export function JournalTab({
  subjectId,
  subjectName,
  refreshSignal,
}: {
  subjectId: string;
  subjectName: string;
  refreshSignal: number;
}) {
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [saving, setSaving] = useState(false);

  const loadJournals = useCallback(async () => {
    try {
      const data = await apiRequest<JournalEntry[]>(`/studyos/subjects/${subjectId}/journals`);
      setEntries(data);
    } catch {
      // ignore
    }
  }, [subjectId]);

  useEffect(() => {
    loadJournals();
  }, [loadJournals, refreshSignal]);

  async function handleAddNote(e: FormEvent) {
    e.preventDefault();
    if (!title.trim() || !summary.trim()) return;
    setSaving(true);
    try {
      await apiRequest(`/studyos/subjects/${subjectId}/journals`, {
        method: "POST",
        body: JSON.stringify({ title: title.trim(), summary: summary.trim() }),
      });
      setTitle("");
      setSummary("");
      await loadJournals();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
      <form
        onSubmit={handleAddNote}
        className="xl:col-span-4 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-3 h-fit"
      >
        <div className="flex items-center gap-2">
          <BookMarked className="w-5 h-5 text-indigo-600" />
          <h3 className="font-bold text-slate-900">Ghi nhật ký học tập</h3>
        </div>
        <p className="text-xs text-slate-500">
          Hệ thống tự động ghi lại mỗi khi bạn làm Quiz, phân tích Exam DNA hoặc ôn thẻ FSRS-6. Bạn cũng có thể thêm ghi chú rút kinh nghiệm cho môn {subjectName}.
        </p>
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Tiêu đề ngắn (VD: Lỗi hay sai ở chương 3)..."
          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
        />
        <textarea
          rows={4}
          required
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          placeholder="Ghi lại điều vừa hiểu ra hoặc phần cần ôn kỹ hơn..."
          className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
        />
        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          {saving ? "Đang lưu..." : "Lưu vào Nhật ký"}
        </button>
      </form>

      <div className="xl:col-span-8 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
        <h3 className="font-bold text-slate-900">Dòng thời gian Auto-Journal ({entries.length})</h3>
        {entries.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-400">
            Chưa có nhật ký nào. Hãy hoàn thành 1 bài Quiz hoặc ôn thẻ FSRS-6 để hệ thống tự động ghi nhận!
          </div>
        ) : (
          <div className="space-y-3">
            {entries.map((entry) => {
              const badge = BADGE_MAP[entry.entry_type] || BADGE_MAP.manual;
              return (
                <div key={entry.id} className="p-4 rounded-xl border border-slate-100 bg-slate-50/60 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="font-semibold text-sm text-slate-900">{entry.title}</span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400">
                      {entry.score_delta !== null && (
                        <span
                          className={`font-bold ${
                            entry.score_delta >= 0 ? "text-emerald-600" : "text-red-600"
                          }`}
                        >
                          {entry.score_delta >= 0 ? "+" : ""}
                          {entry.score_delta}%
                        </span>
                      )}
                      <span>{new Date(entry.created_at).toLocaleString("vi-VN")}</span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">{entry.summary}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
