"use client";

import { useCallback, useEffect, useState } from "react";
import { BookOpen, CheckCircle2, Network, RefreshCw, Sparkles } from "lucide-react";
import { apiRequest } from "@/lib/api";

interface GraphNode {
  id: string;
  title: string;
  summary: string;
  importance: string;
  mastery_ema: number;
  mastery_pct: number;
  x_pos: number;
  y_pos: number;
  has_lesson: boolean;
}

interface GraphEdge {
  id: string;
  source: string;
  target: string;
  relation_type: string;
}

interface QuizQuestion {
  id: string;
  question: string;
  options: Record<string, string>;
  correct_option: string;
  explanation: string;
}

interface ConceptLesson {
  id: string;
  concept_id: string;
  title: string;
  summary_md: string;
  key_points: string[];
  mermaid_diagram: string;
  quiz_questions: QuizQuestion[];
  last_quiz_score_pct: number | null;
  mastery_pct: number;
}

interface QuizGradeResult {
  score_pct: number;
  correct_count: number;
  total_questions: number;
  new_mastery_pct: number;
  delta_pct: number;
  details: Array<{
    id: string;
    chosen: string;
    correct_option: string;
    is_correct: boolean;
    explanation: string;
  }>;
}

export function KnowledgeGraphTab({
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
  const [nodes, setNodes] = useState<GraphNode[]>([]);
  const [edges, setEdges] = useState<GraphEdge[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [building, setBuilding] = useState(false);

  const [lesson, setLesson] = useState<ConceptLesson | null>(null);
  const [loadingLesson, setLoadingLesson] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [gradeResult, setGradeResult] = useState<QuizGradeResult | null>(null);
  const [submittingQuiz, setSubmittingQuiz] = useState(false);

  const loadGraph = useCallback(async () => {
    try {
      const data = await apiRequest<{ nodes: GraphNode[]; edges: GraphEdge[] }>(
        `/studyos/subjects/${subjectId}/graph`
      );
      setNodes(data.nodes);
      setEdges(data.edges);
      if (data.nodes.length > 0 && !selectedNodeId) {
        setSelectedNodeId(data.nodes[0].id);
      }
    } catch {
      // ignore
    }
  }, [subjectId, selectedNodeId]);

  useEffect(() => {
    setSelectedNodeId(null);
    setLesson(null);
    setGradeResult(null);
    loadGraph();
  }, [subjectId, refreshSignal]);

  async function handleBuildGraph(rebuild: boolean) {
    setBuilding(true);
    try {
      const data = await apiRequest<{ nodes: GraphNode[]; edges: GraphEdge[] }>(
        `/studyos/subjects/${subjectId}/graph/build`,
        {
          method: "POST",
          body: JSON.stringify({ rebuild }),
        }
      );
      setNodes(data.nodes);
      setEdges(data.edges);
      if (data.nodes.length > 0) setSelectedNodeId(data.nodes[0].id);
      setLesson(null);
      setGradeResult(null);
      onMutated();
    } finally {
      setBuilding(false);
    }
  }

  async function handleOpenLesson(conceptId: string, force = false) {
    setLoadingLesson(true);
    setGradeResult(null);
    setAnswers({});
    try {
      const data = await apiRequest<ConceptLesson>(
        `/studyos/concepts/${conceptId}/lesson?force=${force}`
      );
      setLesson(data);
      await loadGraph();
    } finally {
      setLoadingLesson(false);
    }
  }

  async function handleSubmitQuiz() {
    if (!lesson) return;
    setSubmittingQuiz(true);
    try {
      const res = await apiRequest<QuizGradeResult>(
        `/studyos/concepts/${lesson.concept_id}/lesson/quiz`,
        {
          method: "POST",
          body: JSON.stringify({ answers }),
        }
      );
      setGradeResult(res);
      await loadGraph();
      onMutated();
    } finally {
      setSubmittingQuiz(false);
    }
  }

  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  function masteryColor(pct: number) {
    if (pct >= 75) return "#10b981";
    if (pct >= 45) return "#6366f1";
    return "#f59e0b";
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <Network className="w-5 h-5 text-indigo-600" />
            <h2 className="text-lg font-bold text-slate-900">
              Đồ thị Tri thức & Bài giảng 3-in-1 — {subjectName}
            </h2>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            Trực quan hóa mối quan hệ tiên quyết giữa các khái niệm, xem bài giảng tóm tắt kèm sơ đồ Mermaid và kiểm tra nhanh 4 câu để cập nhật mức nắm vững.
          </p>
        </div>

        <button
          type="button"
          onClick={() => handleBuildGraph(nodes.length > 0)}
          disabled={building}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium shadow-sm cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${building ? "animate-spin" : ""}`} />
          {building
            ? "Đang trích xuất..."
            : nodes.length > 0
            ? "Làm mới đồ thị"
            : "Tạo Đồ thị Tri thức"}
        </button>
      </div>

      {nodes.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-3">
          <Network className="w-10 h-10 text-indigo-400 mx-auto" />
          <h3 className="font-semibold text-slate-900">Chưa có Đồ thị Tri thức cho môn này</h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Nhấn &ldquo;Tạo Đồ thị Tri thức&rdquo; để AI trích xuất các khái niệm cốt lõi và liên kết tiên quyết từ tài liệu của bạn.
          </p>
          <button
            type="button"
            onClick={() => handleBuildGraph(false)}
            disabled={building}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Khởi tạo ngay
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Interactive SVG Graph Canvas */}
          <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
            <div className="flex items-center justify-between mb-3 px-1">
              <span className="text-xs font-semibold text-slate-600">
                Bản đồ khái niệm ({nodes.length} nút • {edges.length} liên kết)
              </span>
              <div className="flex items-center gap-3 text-[11px] text-slate-500">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-500" /> Cần ôn (&lt;45%)
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Đang học
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Vững (≥75%)
                </span>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-100 overflow-hidden">
              <svg viewBox="0 0 100 100" className="w-full h-[380px]">
                <defs>
                  <marker
                    id="arrow-edge"
                    viewBox="0 0 10 10"
                    refX="18"
                    refY="5"
                    markerWidth="4"
                    markerHeight="4"
                    orient="auto-start-reverse"
                  >
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
                  </marker>
                </defs>

                {edges.map((e) => {
                  const s = nodeMap.get(e.source);
                  const t = nodeMap.get(e.target);
                  if (!s || !t) return null;
                  return (
                    <line
                      key={e.id}
                      x1={s.x_pos}
                      y1={s.y_pos}
                      x2={t.x_pos}
                      y2={t.y_pos}
                      stroke={e.relation_type === "prerequisite" ? "#818cf8" : "#cbd5e1"}
                      strokeWidth={e.relation_type === "prerequisite" ? 0.65 : 0.45}
                      strokeDasharray={e.relation_type === "related" ? "1.5 1.2" : undefined}
                      markerEnd="url(#arrow-edge)"
                    />
                  );
                })}

                {nodes.map((n) => {
                  const isSelected = n.id === selectedNodeId;
                  const fill = masteryColor(n.mastery_pct);
                  return (
                    <g
                      key={n.id}
                      onClick={() => {
                        setSelectedNodeId(n.id);
                        setLesson(null);
                        setGradeResult(null);
                      }}
                      className="cursor-pointer"
                    >
                      {isSelected && (
                        <circle
                          cx={n.x_pos}
                          cy={n.y_pos}
                          r={6.6}
                          fill="none"
                          stroke="#4f46e5"
                          strokeWidth={0.7}
                          strokeDasharray="1.4 1"
                        />
                      )}
                      <circle cx={n.x_pos} cy={n.y_pos} r={4.6} fill={fill} opacity={0.95} />
                      <text
                        x={n.x_pos}
                        y={n.y_pos + 1.1}
                        textAnchor="middle"
                        fill="#ffffff"
                        fontSize="2.5"
                        fontWeight="bold"
                      >
                        {Math.round(n.mastery_pct)}%
                      </text>
                      <text
                        x={n.x_pos}
                        y={n.y_pos + 8.5}
                        textAnchor="middle"
                        fill="#1e293b"
                        fontSize="2.6"
                        fontWeight={isSelected ? "700" : "500"}
                      >
                        {n.title.length > 22 ? `${n.title.slice(0, 20)}…` : n.title}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </div>

          {/* Right Inspector: Concept Detail + 3-in-1 Lesson & 4Q Quiz */}
          <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4 max-h-[680px] overflow-y-auto">
            {selectedNode ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700">
                        {selectedNode.importance === "exam_hot" ? "Trọng tâm thi" : "Khái niệm cốt lõi"}
                      </span>
                      <span className="text-xs font-semibold text-slate-600">
                        Nắm vững: {selectedNode.mastery_pct}%
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900 mt-1.5">{selectedNode.title}</h3>
                    <p className="text-xs text-slate-500 mt-1">{selectedNode.summary}</p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenLesson(selectedNode.id, false)}
                  disabled={loadingLesson}
                  className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
                >
                  <BookOpen className="w-4 h-4" />
                  {loadingLesson
                    ? "Đang soạn bài giảng 3-in-1..."
                    : selectedNode.has_lesson
                    ? "Mở bài giảng 3-in-1 đã lưu"
                    : "Tạo bài giảng 3-in-1 + Quiz 4 câu"}
                </button>

                {lesson && lesson.concept_id === selectedNode.id && (
                  <div className="space-y-4 pt-2 border-t border-slate-100">
                    <div className="space-y-2">
                      <div className="text-xs font-bold uppercase tracking-wide text-indigo-600">
                        1. Tóm tắt trọng tâm
                      </div>
                      <div className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed bg-slate-50 p-3.5 rounded-xl border border-slate-100">
                        {lesson.summary_md}
                      </div>
                      <ul className="space-y-1 text-xs text-slate-700">
                        {lesson.key_points.map((kp, i) => (
                          <li key={i} className="flex items-start gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                            <span>{kp}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-xs font-bold uppercase tracking-wide text-indigo-600">
                        2. Sơ đồ tư duy (Mermaid)
                      </div>
                      <pre className="text-[11px] bg-slate-900 text-emerald-300 p-3 rounded-xl overflow-x-auto font-mono">
                        {lesson.mermaid_diagram}
                      </pre>
                    </div>

                    <div className="space-y-3">
                      <div className="text-xs font-bold uppercase tracking-wide text-indigo-600">
                        3. Kiểm tra nhanh 4 câu (Cập nhật Mastery EMA)
                      </div>
                      {lesson.quiz_questions.map((q, idx) => {
                        const detail = gradeResult?.details.find((d) => d.id === q.id);
                        return (
                          <div key={q.id} className="p-3 rounded-xl border border-slate-200 space-y-2">
                            <div className="text-xs font-semibold text-slate-900">
                              Câu {idx + 1}: {q.question}
                            </div>
                            <div className="grid grid-cols-1 gap-1.5">
                              {Object.entries(q.options).map(([key, val]) => {
                                const picked = answers[q.id] === key;
                                return (
                                  <button
                                    key={key}
                                    type="button"
                                    onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: key }))}
                                    className={`text-left text-xs px-3 py-2 rounded-lg border transition cursor-pointer ${
                                      picked
                                        ? "border-indigo-600 bg-indigo-50 text-indigo-900 font-medium"
                                        : "border-slate-200 hover:bg-slate-50 text-slate-700"
                                    }`}
                                  >
                                    <span className="font-bold mr-1.5">{key}.</span>
                                    {val}
                                  </button>
                                );
                              })}
                            </div>
                            {detail && (
                              <div
                                className={`text-[11px] px-2.5 py-1.5 rounded-lg ${
                                  detail.is_correct
                                    ? "bg-emerald-50 text-emerald-800"
                                    : "bg-red-50 text-red-700"
                                }`}
                              >
                                {detail.is_correct ? "Chính xác!" : `Đáp án đúng: ${detail.correct_option}.`}{" "}
                                {detail.explanation}
                              </div>
                            )}
                          </div>
                        );
                      })}

                      <button
                        type="button"
                        onClick={handleSubmitQuiz}
                        disabled={submittingQuiz}
                        className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                      >
                        {submittingQuiz ? "Đang chấm điểm..." : "Nộp bài & Cập nhật mức nắm vững"}
                      </button>

                      {gradeResult && (
                        <div className="rounded-xl bg-indigo-50 border border-indigo-200 p-3 text-xs text-indigo-900">
                          Kết quả: <strong>{gradeResult.correct_count}/{gradeResult.total_questions}</strong> ({gradeResult.score_pct}%) • Mức nắm vững mới: <strong>{gradeResult.new_mastery_pct}%</strong> ({gradeResult.delta_pct >= 0 ? "+" : ""}{gradeResult.delta_pct}%) — Đã tự động ghi vào Nhật ký học tập!
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div className="text-sm text-slate-400 py-10 text-center">
                Chọn một khái niệm trên đồ thị để xem chi tiết.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
