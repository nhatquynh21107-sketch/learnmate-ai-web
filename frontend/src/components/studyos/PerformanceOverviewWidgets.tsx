"use client";

import { useEffect, useState } from "react";
import { Flame, Headphones, Sparkles, Target, TrendingUp } from "lucide-react";
import { apiRequest } from "@/lib/api";

interface HeatmapDay {
  date: string;
  count: number;
  level: number;
}

interface HeatmapData {
  weeks: number;
  streak_days: number;
  total_active_days: number;
  total_actions: number;
  days: HeatmapDay[];
}

export function PerformanceOverviewWidgets({
  subjectName,
  overallMasteryPct,
  taskAdherencePct,
  averageScaledScore,
  scoreScale,
  daysUntilExam,
  scoreTrend,
  onOpenStudySpace,
}: {
  subjectName: string;
  overallMasteryPct: number;
  taskAdherencePct: number;
  averageScaledScore: number | null;
  scoreScale: number;
  daysUntilExam: number | null;
  scoreTrend: Array<{ attempt_id: string; score_pct: number; scaled_score: number }>;
  onOpenStudySpace: () => void;
}) {
  const [heatmap, setHeatmap] = useState<HeatmapData | null>(null);

  useEffect(() => {
    apiRequest<HeatmapData>("/studyos/analytics/heatmap?weeks=16")
      .then(setHeatmap)
      .catch(() => {});
  }, []);

  // Compute Exam Readiness composite index (0-100)
  const avgScorePct =
    averageScaledScore !== null && scoreScale > 0
      ? Math.min(100, (averageScaledScore / scoreScale) * 100)
      : overallMasteryPct;
  const readiness = Math.round(0.45 * overallMasteryPct + 0.35 * avgScorePct + 0.2 * taskAdherencePct);

  const levelColors = [
    "bg-white/6 border-white/8",
    "bg-emerald-900/70 border-emerald-700/50",
    "bg-emerald-700/80 border-emerald-500/50",
    "bg-emerald-500/90 border-emerald-300/60",
    "bg-[#e6c87a] border-[#fff3cc]",
  ];

  // Group heatmap days into columns of 7 (weeks)
  const weekColumns: HeatmapDay[][] = [];
  if (heatmap?.days) {
    for (let i = 0; i < heatmap.days.length; i += 7) {
      weekColumns.push(heatmap.days.slice(i, i + 7));
    }
  }

  // Score Trend SVG polyline points
  const chartPoints =
    scoreTrend.length > 0
      ? scoreTrend.map((pt, idx) => {
          const x =
            scoreTrend.length === 1
              ? 180
              : 38 + (idx * (340 - 38)) / Math.max(1, scoreTrend.length - 1);
          const y = 115 - (Math.max(0, Math.min(100, pt.score_pct)) / 100) * 90;
          return { x, y, ...pt, idx: idx + 1 };
        })
      : [];

  const circumference = 2 * Math.PI * 36;
  const dashOffset = circumference - (readiness / 100) * circumference;

  return (
    <div className="space-y-5">
      {/* Row 1: GitHub Activity Heatmap + Exam Readiness & Cozy Study Hub Launcher */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* GitHub-style Activity Heatmap */}
        <div className="xl:col-span-8 glass-panel rounded-3xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-sm text-stone-100 flex items-center gap-2">
                <Flame className="w-4 h-4 text-orange-400" />
                Nhiệt độ học tập 16 tuần qua (Study Heatmap)
              </h3>
              <p className="text-xs text-stone-400 mt-0.5">
                Ghi nhận tự động từ mọi phiên đọc tài liệu, luyện đề, ôn Flashcards FSRS-6 và hoàn thành lịch học.
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-mono">
              <span className="px-2.5 py-1 rounded-full bg-orange-500/15 border border-orange-400/30 text-orange-200 font-bold">
                🔥 {heatmap?.streak_days ?? 0} ngày liên tiếp
              </span>
              <span className="text-stone-400">
                {heatmap?.total_active_days ?? 0} ngày hoạt động
              </span>
            </div>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="inline-flex gap-1.5 p-3 rounded-2xl bg-black/35 border border-white/10">
              {weekColumns.length === 0 ? (
                <div className="text-xs text-stone-400 py-6 px-4">Đang tải bản đồ hoạt động...</div>
              ) : (
                weekColumns.map((week, wi) => (
                  <div key={wi} className="flex flex-col gap-1.5">
                    {week.map((day) => (
                      <div
                        key={day.date}
                        title={`${day.date}: ${day.count} hoạt động học tập`}
                        className={`w-3.5 h-3.5 rounded-[4px] border transition-transform hover:scale-125 ${
                          levelColors[day.level] || levelColors[0]
                        }`}
                      />
                    ))}
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] text-stone-400">
            <span>Tổng cộng: <strong className="text-stone-200">{heatmap?.total_actions ?? 0}</strong> hoạt động trong 16 tuần</span>
            <div className="flex items-center gap-1.5">
              <span>Ít</span>
              {levelColors.map((cls, i) => (
                <span key={i} className={`w-3 h-3 rounded-[3px] border ${cls}`} />
              ))}
              <span>Nhiều</span>
            </div>
          </div>
        </div>

        {/* Exam Readiness Gauge + Quick Launch Study Space */}
        <div className="xl:col-span-4 glass-panel rounded-3xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-stone-100 flex items-center gap-1.5">
                <Target className="w-4 h-4 text-[#e6c87a]" />
                Chỉ số Sẵn sàng kỳ thi
              </h3>
              <p className="text-xs text-stone-400 mt-0.5">{subjectName}</p>
            </div>
            {daysUntilExam !== null && (
              <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-full bg-[#e6c87a]/15 text-[#fff3cc] border border-[#e6c87a]/30">
                T-{daysUntilExam}d
              </span>
            )}
          </div>

          <div className="flex items-center gap-5">
            <div className="relative w-24 h-24 shrink-0">
              <svg viewBox="0 0 88 88" className="w-full h-full -rotate-90">
                <circle cx="44" cy="44" r="36" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="8" />
                <circle
                  cx="44"
                  cy="44"
                  r="36"
                  fill="none"
                  stroke={readiness >= 75 ? "#34d399" : "#e6c87a"}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-lg font-extrabold font-mono text-stone-100">{readiness}%</span>
              </div>
            </div>
            <div className="space-y-1.5 text-xs">
              <div className="text-stone-300">
                Nắm vững kiến thức: <strong className="text-[#e6c87a]">{overallMasteryPct}%</strong>
              </div>
              <div className="text-stone-300">
                Tuân thủ lịch ôn: <strong className="text-emerald-300">{taskAdherencePct}%</strong>
              </div>
              <div className="text-stone-300">
                Điểm TB gần đây:{" "}
                <strong className="text-sky-300">
                  {averageScaledScore !== null ? `${averageScaledScore}/${scoreScale}` : "Chưa có"}
                </strong>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenStudySpace}
            className="w-full py-2.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-500/20 to-[#e6c87a]/20 hover:from-emerald-500/30 hover:to-[#e6c87a]/30 border border-[#e6c87a]/35 text-[#fff3cc] text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Headphones className="w-4 h-4 text-[#e6c87a]" />
            Vào Study Space (Pomodoro &amp; YouTube Chill)
          </button>
        </div>
      </div>

      {/* Row 2: Score Trend Line Graph */}
      <div className="glass-panel rounded-3xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-stone-100 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              Biểu đồ tiến bộ điểm số — {subjectName}
            </h3>
            <p className="text-xs text-stone-400 mt-0.5">
              Theo dõi phong độ qua từng lượt làm bài kiểm tra để phát hiện sớm phần cần bứt tốc.
            </p>
          </div>
          <span className="text-xs font-mono text-stone-400">
            {scoreTrend.length} lượt kiểm tra
          </span>
        </div>

        {chartPoints.length === 0 ? (
          <div className="rounded-2xl bg-black/25 border border-dashed border-white/15 py-8 text-center text-xs text-stone-400 flex flex-col items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#e6c87a]" />
            <span>Hoàn thành bài kiểm tra đầu tiên trong tab Học &amp; Luyện tập để vẽ đường cong phong độ điểm số!</span>
          </div>
        ) : (
          <div className="w-full overflow-x-auto">
            <svg viewBox="0 0 380 140" className="w-full min-w-[320px] h-40">
              <defs>
                <linearGradient id="scoreGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#e6c87a" stopOpacity="0.35" />
                  <stop offset="100%" stopColor="#e6c87a" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              {/* Grid lines */}
              {[0, 50, 100].map((v) => {
                const y = 115 - (v / 100) * 90;
                return (
                  <g key={v}>
                    <line x1="34" y1={y} x2="365" y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 3" />
                    <text x="6" y={y + 4} fill="#a8a29e" fontSize="10">
                      {v}%
                    </text>
                  </g>
                );
              })}

              {chartPoints.length > 1 && (
                <>
                  <polygon
                    fill="url(#scoreGrad)"
                    points={`${chartPoints[0].x},115 ${chartPoints.map((p) => `${p.x},${p.y}`).join(" ")} ${chartPoints[chartPoints.length - 1].x},115`}
                  />
                  <polyline
                    fill="none"
                    stroke="#e6c87a"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={chartPoints.map((p) => `${p.x},${p.y}`).join(" ")}
                  />
                </>
              )}

              {chartPoints.map((p) => (
                <g key={p.attempt_id}>
                  <circle cx={p.x} cy={p.y} r="4.5" fill="#101711" stroke="#e6c87a" strokeWidth="2.2" />
                  <text x={p.x} y={p.y - 8} textAnchor="middle" fill="#fff3cc" fontSize="10" fontWeight="bold">
                    {p.scaled_score}
                  </text>
                  <text x={p.x} y="132" textAnchor="middle" fill="#a8a29e" fontSize="10">
                    Lần {p.idx}
                  </text>
                </g>
              ))}
            </svg>
          </div>
        )}
      </div>
    </div>
  );
}
