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
  lesson_done: { label: "Bài giảng & Quiz", cls: "bg-[#e6c87a]/15 text-[#f8e7b8] border border-[#e6c87a]/30" },
  flashcard_session: { label: "Ôn FSRS-6", cls: "bg-emerald-500/15 text-emerald-200 border border-emerald-400/30" },
  exam_dna: { label: "Exam DNA", cls: "bg-amber-500/15 text-amber-200 border border-amber-400/30" },
  exam_result: { label: "Đề thi thử", cls: "bg-sky-500/15 text-sky-200 border border-sky-400/30" },
  manual: { label: "Ghi chú cá nhân", cls: "bg-white/10 text-stone-200 border border-white/15" },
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
        className="xl:col-span-4 glass-panel rounded-3xl p-5 space-y-3 h-fit"
      >
        <div className="flex items-center gap-2">
          <BookMarked className="w-5 h-5 text-[#e6c87a]" />
          <h3 className="font-bold text-stone-100">Ghi nhật ký học tập</h3>
        </div>
        <p className="text-xs text-stone-400">
          Hệ thống tự động ghi lại mỗi khi bạn làm Quiz, phân tích Exam DNA hoặc ôn thẻ FSRS-6. Bạn cũng có thể thêm ghi chú rút kinh nghiệm cho môn {subjectName}.
        </p>
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Tiêu đề ngắn (VD: Lỗi hay sai ở chương 3)..."
          className="w-full px-3.5 py-2.5 rounded-xl studyos-input text-sm"
        />
        <textarea
          rows={4}
          required
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          placeholder="Ghi lại điều vừa hiểu ra hoặc phần cần ôn kỹ hơn..."
          className="w-full px-3.5 py-2.5 rounded-xl studyos-input text-sm"
        />
        <button
          type="submit"
          disabled={saving}
          className="w-full py-2.5 rounded-2xl btn-aurora text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          <Plus className="w-4 h-4" />
          {saving ? "Đang lưu..." : "Lưu vào Nhật ký"}
        </button>
      </form>

      <div className="xl:col-span-8 glass-panel rounded-3xl p-5 space-y-4">
        <h3 className="font-bold text-stone-100">Dòng thời gian Auto-Journal ({entries.length})</h3>
        {entries.length === 0 ? (
          <div className="py-10 text-center text-sm text-stone-400">
            Chưa có nhật ký nào. Hãy hoàn thành 1 bài Quiz hoặc ôn thẻ FSRS-6 để hệ thống tự động ghi nhận!
          </div>
        ) : (
          <div className="space-y-3">
            {entries.map((entry) => {
              const badge = BADGE_MAP[entry.entry_type] || BADGE_MAP.manual;
              return (
                <div key={entry.id} className="p-4 rounded-2xl border border-white/10 bg-black/25 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span className="font-semibold text-sm text-stone-100">{entry.title}</span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-stone-400 font-mono">
                      {entry.score_delta !== null && (
                        <span
                          className={`font-bold ${
                            entry.score_delta >= 0 ? "text-emerald-300" : "text-red-300"
                          }`}
                        >
                          {entry.score_delta >= 0 ? "+" : ""}
                          {entry.score_delta}%
                        </span>
                      )}
                      <span>{new Date(entry.created_at).toLocaleString("vi-VN")}</span>
                    </div>
                  </div>
                  <p className="text-xs text-stone-300 leading-relaxed">{entry.summary}</p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
