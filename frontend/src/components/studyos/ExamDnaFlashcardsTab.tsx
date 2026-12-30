"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Brain, Dna, Plus, RotateCw, Sparkles } from "lucide-react";
import { apiRequest } from "@/lib/api";

interface ExamDnaProfile {
  id: string;
  source_name: string;
  topic_weights: Array<{ topic: string; weight_pct: number; priority: string }>;
  bloom_distribution: Record<string, number>;
  question_patterns: string[];
  study_recommendations: string[];
  created_at: string;
}

interface FlashcardItem {
  id: string;
  front: string;
  back: string;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  state: string;
  is_due: boolean;
  due_at: string;
  interval_previews: Record<string, string>;
}

export function ExamDnaFlashcardsTab({
  subjectId,
  subjectName,
  refreshSignal,
  onMutated,
}: {
  subjectId: string;
  subjectName: string;
  refreshSignal: number;
  onMutated: () => void;
}) {
  const [subTab, setSubTab] = useState<"dna" | "fsrs">("dna");

  const [dnaList, setDnaList] = useState<ExamDnaProfile[]>([]);
  const [dnaSource, setDnaSource] = useState(`Đề thi mẫu — ${subjectName}`);
  const [dnaText, setDnaText] = useState("");
  const [analyzingDna, setAnalyzingDna] = useState(false);

  const [cards, setCards] = useState<FlashcardItem[]>([]);
  const [dueCount, setDueCount] = useState(0);
  const [activeIdx, setActiveIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [generatingCards, setGeneratingCards] = useState(false);
  const [newFront, setNewFront] = useState("");
  const [newBack, setNewBack] = useState("");
  const [showAddCard, setShowAddCard] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [dnas, fc] = await Promise.all([
        apiRequest<ExamDnaProfile[]>(`/studyos/subjects/${subjectId}/exam-dna`),
        apiRequest<{ total: number; due_count: number; cards: FlashcardItem[] }>(
          `/studyos/subjects/${subjectId}/flashcards`
        ),
      ]);
      setDnaList(dnas);
      setCards(fc.cards);
      setDueCount(fc.due_count);
    } catch {
      // ignore
    }
  }, [subjectId]);

  useEffect(() => {
    setDnaSource(`Đề thi mẫu — ${subjectName}`);
    setActiveIdx(0);
    setFlipped(false);
    loadAll();
  }, [subjectId, subjectName, refreshSignal, loadAll]);

  async function handleAnalyzeDna(e: FormEvent) {
    e.preventDefault();
    setAnalyzingDna(true);
    try {
      await apiRequest(`/studyos/subjects/${subjectId}/exam-dna/analyze`, {
        method: "POST",
        body: JSON.stringify({ source_name: dnaSource, exam_text: dnaText }),
      });
      setDnaText("");
      await loadAll();
      onMutated();
    } finally {
      setAnalyzingDna(false);
    }
  }

  async function handleGenerateCards() {
    setGeneratingCards(true);
    try {
      await apiRequest(`/studyos/subjects/${subjectId}/flashcards/generate`, {
        method: "POST",
        body: JSON.stringify({ count: 5 }),
      });
      await loadAll();
      setActiveIdx(0);
      setFlipped(false);
      onMutated();
    } finally {
      setGeneratingCards(false);
    }
  }

  async function handleAddManualCard(e: FormEvent) {
    e.preventDefault();
    if (!newFront.trim() || !newBack.trim()) return;
    await apiRequest(`/studyos/subjects/${subjectId}/flashcards`, {
      method: "POST",
      body: JSON.stringify({ front: newFront.trim(), back: newBack.trim() }),
    });
    setNewFront("");
    setNewBack("");
    setShowAddCard(false);
    await loadAll();
  }

  async function handleRateCard(cardId: string, rating: number) {
    await apiRequest(`/studyos/flashcards/${cardId}/review`, {
      method: "POST",
      body: JSON.stringify({ rating }),
    });
    setFlipped(false);
    await loadAll();
    setActiveIdx((prev) => (cards.length > 1 ? (prev + 1) % cards.length : 0));
    onMutated();
  }

  const activeCard = cards[activeIdx] || null;

  return (
    <div className="space-y-6">
      <div className="glass-panel rounded-3xl p-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSubTab("dna")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-semibold transition cursor-pointer ${
            subTab === "dna"
              ? "bg-[#e6c87a] text-[#111711]"
              : "bg-white/5 text-stone-300 hover:bg-white/10"
          }`}
        >
          <Dna className="w-4 h-4" />
          Exam DNA (Phân tích cấu trúc đề)
        </button>
        <button
          type="button"
          onClick={() => setSubTab("fsrs")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-semibold transition cursor-pointer ${
            subTab === "fsrs"
              ? "bg-[#e6c87a] text-[#111711]"
              : "bg-white/5 text-stone-300 hover:bg-white/10"
          }`}
        >
          <Brain className="w-4 h-4" />
          Flashcards FSRS-6 ({dueCount} thẻ đến hạn)
        </button>
      </div>

      {subTab === "dna" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form
            onSubmit={handleAnalyzeDna}
            className="xl:col-span-5 glass-panel rounded-3xl p-5 space-y-4 h-fit"
          >
            <div>
              <h3 className="font-bold text-stone-100">Phân tích Exam DNA mới</h3>
              <p className="text-xs text-stone-400 mt-0.5">
                Dán nội dung đề thi các năm trước (hoặc để trống để AI phân tích trực tiếp từ tài liệu đã tải lên của môn {subjectName}).
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1">Tên bộ đề / Nguồn phân tích</label>
              <input
                type="text"
                value={dnaSource}
                onChange={(e) => setDnaSource(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl studyos-input text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-stone-300 mb-1">
                Nội dung đề thi mẫu (tùy chọn)
              </label>
              <textarea
                rows={6}
                value={dnaText}
                onChange={(e) => setDnaText(e.target.value)}
                placeholder="Dán các câu hỏi đề thi năm trước hoặc đề cương ôn tập vào đây..."
                className="w-full px-3.5 py-2.5 rounded-xl studyos-input text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={analyzingDna}
              className="w-full py-2.5 rounded-2xl btn-aurora text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Sparkles className="w-4 h-4" />
              {analyzingDna ? "Đang giải mã Exam DNA..." : "Phân tích Exam DNA"}
            </button>
          </form>

          <div className="xl:col-span-7 space-y-4">
            {dnaList.length === 0 ? (
              <div className="glass-panel rounded-3xl border-dashed border-white/20 p-10 text-center text-sm text-stone-400">
                Chưa có báo cáo Exam DNA nào. Hãy bấm &ldquo;Phân tích Exam DNA&rdquo; bên trái để trích xuất ma trận trọng số đề thi.
              </div>
            ) : (
              dnaList.map((dna) => (
                <div key={dna.id} className="glass-panel rounded-3xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-stone-100">{dna.source_name}</h4>
                    <span className="text-[11px] font-mono text-stone-400">{dna.created_at.slice(0, 10)}</span>
                  </div>

                  <div className="space-y-2.5">
                    <div className="text-xs font-semibold text-stone-300">Trọng số chủ đề trong đề thi</div>
                    {dna.topic_weights.map((tw, i) => (
                      <div key={i} className="space-y-1">
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-stone-200">{tw.topic}</span>
                          <span className="font-mono font-semibold text-[#e6c87a]">{tw.weight_pct}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#4a7c59] to-[#e6c87a]"
                            style={{ width: `${Math.min(100, tw.weight_pct)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div>
                    <div className="text-xs font-semibold text-stone-300 mb-2">Phân bổ thang tư duy Bloom</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {Object.entries(dna.bloom_distribution).map(([level, pct]) => (
                        <div key={level} className="rounded-2xl bg-black/30 border border-white/10 p-2.5 text-center">
                          <div className="text-[11px] text-stone-400">{level}</div>
                          <div className="text-base font-mono font-bold text-[#e6c87a]">{pct}%</div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 p-3.5 space-y-1.5">
                      <div className="text-xs font-bold text-amber-200">Dạng câu hỏi & Bẫy hay gặp</div>
                      <ul className="text-xs text-amber-100/85 space-y-1 list-disc pl-4">
                        {dna.question_patterns.map((p, i) => (
                          <li key={i}>{p}</li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-2xl bg-emerald-500/10 border border-emerald-400/25 p-3.5 space-y-1.5">
                      <div className="text-xs font-bold text-emerald-200">Chiến lược ôn tập đề xuất</div>
                      <ul className="text-xs text-emerald-100/85 space-y-1 list-disc pl-4">
                        {dna.study_recommendations.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === "fsrs" && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-stone-300">
              Tổng cộng <strong className="text-stone-100">{cards.length}</strong> thẻ • Đến hạn ôn:{" "}
              <strong className="text-[#e6c87a]">{dueCount}</strong> thẻ (FSRS-6 target retention 90%)
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddCard((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-stone-200 text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Thêm thẻ thủ công
              </button>
              <button
                type="button"
                onClick={handleGenerateCards}
                disabled={generatingCards}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-aurora text-xs cursor-pointer disabled:opacity-60"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {generatingCards ? "Đang tạo thẻ..." : "AI tạo 5 thẻ FSRS-6"}
              </button>
            </div>
          </div>

          {showAddCard && (
            <form onSubmit={handleAddManualCard} className="glass-panel rounded-3xl p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                type="text"
                required
                value={newFront}
                onChange={(e) => setNewFront(e.target.value)}
                placeholder="Mặt trước (Câu hỏi / Khái niệm)..."
                className="px-3.5 py-2.5 rounded-xl studyos-input text-sm"
              />
              <input
                type="text"
                required
                value={newBack}
                onChange={(e) => setNewBack(e.target.value)}
                placeholder="Mặt sau (Đáp án / Giải thích)..."
                className="px-3.5 py-2.5 rounded-xl studyos-input text-sm"
              />
              <div className="md:col-span-2 flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl btn-aurora text-xs cursor-pointer"
                >
                  Lưu thẻ mới
                </button>
              </div>
            </form>
          )}

          {!activeCard ? (
            <div className="glass-panel rounded-3xl border-dashed border-white/20 p-10 text-center space-y-3">
              <Brain className="w-10 h-10 text-[#e6c87a] mx-auto" />
              <p className="text-sm text-stone-400">Chưa có thẻ Flashcard FSRS-6 nào cho môn này.</p>
              <button
                type="button"
                onClick={handleGenerateCards}
                className="px-4 py-2 rounded-xl btn-aurora text-xs cursor-pointer"
              >
                Tạo nhanh 5 thẻ từ tài liệu
              </button>
            </div>
          ) : (
            <div className="max-w-2xl mx-auto space-y-4">
              <div
                onClick={() => setFlipped((f) => !f)}
                className="min-h-[250px] glass-panel glass-panel-hover rounded-3xl p-8 flex flex-col justify-between cursor-pointer"
              >
                <div className="flex items-center justify-between text-xs text-stone-400 font-mono">
                  <span>
                    CARD {activeIdx + 1}/{cards.length} • {flipped ? "ANSWER" : "PROMPT"}
                  </span>
                  <span>
                    S={activeCard.stability} • D={activeCard.difficulty}
                  </span>
                </div>

                <div className="py-6 text-center">
                  <p className="text-lg font-semibold text-stone-100 leading-relaxed">
                    {flipped ? activeCard.back : activeCard.front}
                  </p>
                </div>

                <div className="text-center text-xs text-[#e6c87a] flex items-center justify-center gap-1">
                  <RotateCw className="w-3.5 h-3.5" />
                  Nhấn vào thẻ để lật {flipped ? "xem câu hỏi" : "xem đáp án"}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2.5">
                {[
                  { rating: 1, label: "Quên", cls: "bg-red-500/15 hover:bg-red-500/25 text-red-200 border-red-400/30" },
                  { rating: 2, label: "Khó", cls: "bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-400/30" },
                  { rating: 3, label: "Tốt", cls: "bg-[#e6c87a]/15 hover:bg-[#e6c87a]/25 text-[#f8e7b8] border-[#e6c87a]/35" },
                  { rating: 4, label: "Dễ", cls: "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border-emerald-400/30" },
                ].map((btn) => (
                  <button
                    key={btn.rating}
                    type="button"
                    onClick={() => handleRateCard(activeCard.id, btn.rating)}
                    className={`py-3 px-2 rounded-2xl border text-center transition cursor-pointer ${btn.cls}`}
                  >
                    <div className="font-bold text-sm">{btn.label}</div>
                    <div className="text-[11px] opacity-80 font-mono mt-0.5">
                      {activeCard.interval_previews?.[String(btn.rating)] || "1 ngày"}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
