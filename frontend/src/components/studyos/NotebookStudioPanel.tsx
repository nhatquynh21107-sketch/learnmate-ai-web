"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Brain,
  ClipboardCheck,
  Dna,
  Maximize2,
  Network,
  Sparkles,
  X,
} from "lucide-react";
import { apiRequest } from "@/lib/api";
import { KnowledgeGraphTab } from "@/components/studyos/KnowledgeGraphTab";
import { ExamDnaFlashcardsTab } from "@/components/studyos/ExamDnaFlashcardsTab";

interface StudioHistoryPayload {
  materials_count: number;
  flashcards: { total: number; latest_at: string | null };
  graph: { nodes_count: number; edges_count: number };
  assessments: Array<{
    id: string;
    title: string;
    question_count: number;
    assessment_type: string;
    created_at: string;
  }>;
  exam_dnas: Array<{
    id: string;
    source_name: string;
    topics_count: number;
    created_at: string;
  }>;
}

type ExpandedModalMode = null | "graph" | "flashcards" | "exam_dna";

export function NotebookStudioPanel({
  subjectId,
  subjectName,
  refreshSignal,
  onStartQuiz,
  onMutated,
}: {
  subjectId: string;
  subjectName: string;
  refreshSignal: number;
  onStartQuiz: () => void;
  onMutated: () => void;
}) {
  const [history, setHistory] = useState<StudioHistoryPayload | null>(null);
  const [expanded, setExpanded] = useState<ExpandedModalMode>(null);

  const loadHistory = useCallback(async () => {
    try {
      const data = await apiRequest<StudioHistoryPayload>(
        `/studyos/subjects/${subjectId}/studio-history`
      );
      setHistory(data);
    } catch {
      // ignore
    }
  }, [subjectId]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, refreshSignal]);

  const srcCount = history?.materials_count ?? 0;

  return (
    <>
      <div className="glass-panel rounded-3xl p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-stone-100">Studio</h3>
          <span className="text-[11px] text-stone-400 font-mono">NotebookLM</span>
        </div>

        {/* 2-Column Studio Action Grid (matches NotebookLM right panel) */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <button
            type="button"
            onClick={() => setExpanded("graph")}
            className="p-3 rounded-2xl bg-sky-500/12 border border-sky-400/25 hover:border-sky-300 text-left space-y-1.5 transition cursor-pointer"
          >
            <Network className="w-4 h-4 text-sky-300" />
            <div className="font-semibold text-sky-100 leading-tight">Bản đồ tư duy</div>
          </button>

          <button
            type="button"
            onClick={() => setExpanded("flashcards")}
            className="p-3 rounded-2xl bg-amber-500/12 border border-amber-400/25 hover:border-amber-300 text-left space-y-1.5 transition cursor-pointer"
          >
            <Brain className="w-4 h-4 text-amber-300" />
            <div className="font-semibold text-amber-100 leading-tight">Thẻ ghi nhớ</div>
          </button>

          <button
            type="button"
            onClick={onStartQuiz}
            className="p-3 rounded-2xl bg-emerald-500/12 border border-emerald-400/25 hover:border-emerald-300 text-left space-y-1.5 transition cursor-pointer"
          >
            <ClipboardCheck className="w-4 h-4 text-emerald-300" />
            <div className="font-semibold text-emerald-100 leading-tight">Bài kiểm tra</div>
          </button>

          <button
            type="button"
            onClick={() => setExpanded("exam_dna")}
            className="p-3 rounded-2xl bg-purple-500/12 border border-purple-400/25 hover:border-purple-300 text-left space-y-1.5 transition cursor-pointer"
          >
            <Dna className="w-4 h-4 text-purple-300" />
            <div className="font-semibold text-purple-100 leading-tight">Exam DNA</div>
          </button>
        </div>

        {/* Generated Studio History List (Click any item to expand fullscreen!) */}
        <div className="pt-3 border-t border-white/10 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-stone-400">
            <span>Lịch sử đã tạo</span>
            <span className="text-[#e6c87a]">Bấm để phóng to</span>
          </div>

          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-0.5 text-xs">
            {/* Mindmap / Knowledge Graph entry */}
            <button
              type="button"
              onClick={() => setExpanded("graph")}
              className="w-full p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-[#e6c87a]/40 flex items-center justify-between gap-2 text-left transition cursor-pointer group"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-sky-500/20 text-sky-300 flex items-center justify-center shrink-0">
                  <Network className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-stone-100 truncate">Bản đồ Tri thức &amp; Bài giảng</div>
                  <div className="text-[11px] text-stone-400">
                    {history?.graph.nodes_count
                      ? `${history.graph.nodes_count} khái niệm • ${srcCount} nguồn`
                      : "Chưa tạo • Bấm để sinh ngay"}
                  </div>
                </div>
              </div>
              <Maximize2 className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#e6c87a] shrink-0" />
            </button>

            {/* Flashcards FSRS-6 entry */}
            <button
              type="button"
              onClick={() => setExpanded("flashcards")}
              className="w-full p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-[#e6c87a]/40 flex items-center justify-between gap-2 text-left transition cursor-pointer group"
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
                  <Brain className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-stone-100 truncate">Tập Flashcards FSRS-6</div>
                  <div className="text-[11px] text-stone-400">
                    {history?.flashcards.total
                      ? `${history.flashcards.total} thẻ ghi nhớ • ${srcCount} nguồn`
                      : "Chưa có thẻ • Bấm để tạo"}
                  </div>
                </div>
              </div>
              <Maximize2 className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#e6c87a] shrink-0" />
            </button>

            {/* Generated Assessments / Quizzes */}
            {(history?.assessments || []).map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={onStartQuiz}
                className="w-full p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-[#e6c87a]/40 flex items-center justify-between gap-2 text-left transition cursor-pointer group"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                    <ClipboardCheck className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-stone-100 truncate">{a.title}</div>
                    <div className="text-[11px] text-stone-400">
                      {a.question_count} câu • {new Date(a.created_at).toLocaleDateString("vi-VN")}
                    </div>
                  </div>
                </div>
                <Maximize2 className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#e6c87a] shrink-0" />
              </button>
            ))}

            {/* Generated Exam DNA Reports */}
            {(history?.exam_dnas || []).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setExpanded("exam_dna")}
                className="w-full p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-[#e6c87a]/40 flex items-center justify-between gap-2 text-left transition cursor-pointer group"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-purple-500/20 text-purple-300 flex items-center justify-center shrink-0">
                    <Dna className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-stone-100 truncate">{d.source_name}</div>
                    <div className="text-[11px] text-stone-400">
                      {d.topics_count} chủ đề ma trận • {new Date(d.created_at).toLocaleDateString("vi-VN")}
                    </div>
                  </div>
                </div>
                <Maximize2 className="w-3.5 h-3.5 text-stone-400 group-hover:text-[#e6c87a] shrink-0" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* EXPANDED FULLSCREEN STUDIO VIEWER MODAL (NotebookLM-style zoom-in!) */}
      {expanded && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-6">
          <div className="w-full max-w-6xl max-h-[92vh] glass-panel rounded-3xl border border-white/15 flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 bg-[#0b120d]/95 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-xl btn-aurora flex items-center justify-center text-xs">
                  <Sparkles className="w-4 h-4" />
                </span>
                <div>
                  <div className="font-bold text-sm text-stone-100">
                    {expanded === "graph" && `Bản đồ Tri thức & Bài giảng 3-in-1 — ${subjectName}`}
                    {expanded === "flashcards" && `Tập Thẻ Ghi Nhớ FSRS-6 — ${subjectName}`}
                    {expanded === "exam_dna" && `Phân tích Cấu trúc Đề (Exam DNA) — ${subjectName}`}
                  </div>
                  <div className="text-[11px] text-stone-400">Chế độ phóng to toàn màn hình Studio</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setExpanded(null);
                  loadHistory();
                }}
                className="p-2 rounded-xl bg-white/8 hover:bg-white/15 text-stone-200 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              {expanded === "graph" && (
                <KnowledgeGraphTab
                  subjectId={subjectId}
                  subjectName={subjectName}
                  refreshSignal={refreshSignal}
                  onMutated={() => {
                    onMutated();
                    loadHistory();
                  }}
                />
              )}
              {(expanded === "flashcards" || expanded === "exam_dna") && (
                <ExamDnaFlashcardsTab
                  subjectId={subjectId}
                  subjectName={subjectName}
                  refreshSignal={refreshSignal}
                  initialSubTab={expanded === "flashcards" ? "fsrs" : "dna"}
                  onMutated={() => {
                    onMutated();
                    loadHistory();
                  }}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
