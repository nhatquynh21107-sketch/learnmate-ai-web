"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, GraduationCap, Loader2, Pencil, Plus, Sparkles, Trash2, X } from "lucide-react";
import { apiRequest } from "@/lib/api";

interface GpaGradeRow {
  id: string;
  semester: string;
  course_code: string;
  course_name: string;
  credits: number;
  counts_toward_gpa: boolean;
  w_attendance: number;
  w_midterm: number;
  w_final: number;
  score_attendance: number | null;
  score_midterm: number | null;
  score_final: number | null;
  special_grade: string | null;
  is_superseded: boolean;
  status: string;
  score_10: number | null;
  letter: string | null;
  gpa_4: number | null;
  flags: string[];
}

interface GpaSummaryPayload {
  kpis: {
    cumulative_gpa_4: number;
    academic_rank: string;
    cumulative_gpa_10: number;
    target_gpa_10: number;
    earned_credits: number;
    gpa_registered_credits: number;
    in_progress_count: number;
    near_a_risk_count: number;
  };
  letter_distribution: Record<string, number>;
  semester_trend: Array<{ semester: string; semester_gpa_4: number; cumulative_gpa_4: number }>;
  what_if: Array<{
    id: string;
    course_code: string;
    course_name: string;
    credits: number;
    score_attendance: number | null;
    score_midterm: number | null;
    target_score_10: number;
    required_final: number;
    impossible_for_target: boolean;
    priority: string;
    advice: string;
  }>;
  grades: GpaGradeRow[];
}

function previewFtu2(ccStr: string, gkStr: string, ckStr: string, w1Str: string, w2Str: string, w3Str: string) {
  const cc = parseFloat(ccStr);
  const gk = parseFloat(gkStr);
  const ck = parseFloat(ckStr);
  const w1 = parseFloat(w1Str);
  const w2 = parseFloat(w2Str);
  const w3 = parseFloat(w3Str);
  if ([cc, gk, ck, w1, w2, w3].some((n) => Number.isNaN(n))) return null;
  const s10 = Math.round((cc * w1 + gk * w2 + ck * w3) * 10) / 10;
  const letter = s10 >= 8.5 ? "A (4.0)" : s10 >= 7.0 ? "B (3.0)" : s10 >= 5.5 ? "C (2.0)" : s10 >= 4.0 ? "D (1.0)" : "F (0.0)";
  return { s10, letter, nearA: s10 >= 8.0 && s10 <= 8.4 };
}

export function GpaFtu2Tab() {
  const [data, setData] = useState<GpaSummaryPayload | null>(null);
  const [targetScore, setTargetScore] = useState("8.5");
  const [customGoal10, setCustomGoal10] = useState("9.0");
  const [semesterFilter, setSemesterFilter] = useState("ALL");

  // Centered Modal for Add / Edit Grade (always visible immediately!)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [semester, setSemester] = useState("2026-2027_HK1");
  const [courseCode, setCourseCode] = useState("");
  const [courseName, setCourseName] = useState("");
  const [credits, setCredits] = useState("3");
  const [wCc, setWCc] = useState("0.1");
  const [wGk, setWGk] = useState("0.3");
  const [wCk, setWCk] = useState("0.6");
  const [cc, setCc] = useState("");
  const [gk, setGk] = useState("");
  const [ck, setCk] = useState("");
  const [countsTowardGpa, setCountsTowardGpa] = useState(true);
  const [specialGrade, setSpecialGrade] = useState("");

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast((c) => (c === msg ? null : c)), 2200);
  }

  const loadGpa = useCallback(async (tgt: string) => {
    try {
      const safeTarget = Number.isFinite(parseFloat(tgt)) ? parseFloat(tgt) : 8.5;
      const res = await apiRequest<GpaSummaryPayload>(`/studyos/gpa/summary?target_score=${safeTarget}`);
      setData(res);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadGpa(targetScore);
  }, [loadGpa, targetScore]);

  function openCreateModal() {
    setEditingId(null);
    setSemester("2026-2027_HK1");
    setCourseCode("");
    setCourseName("");
    setCredits("3");
    setWCc("0.1");
    setWGk("0.3");
    setWCk("0.6");
    setCc("");
    setGk("");
    setCk("");
    setCountsTowardGpa(true);
    setSpecialGrade("");
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(row: GpaGradeRow) {
    setEditingId(row.id);
    setSemester(row.semester);
    setCourseCode(row.course_code);
    setCourseName(row.course_name);
    setCredits(String(row.credits));
    setWCc(String(row.w_attendance));
    setWGk(String(row.w_midterm));
    setWCk(String(row.w_final));
    setCc(row.score_attendance !== null ? String(row.score_attendance) : "");
    setGk(row.score_midterm !== null ? String(row.score_midterm) : "");
    setCk(row.score_final !== null ? String(row.score_final) : "");
    setCountsTowardGpa(row.counts_toward_gpa);
    setSpecialGrade(row.special_grade || "");
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSeedSample() {
    setSeeding(true);
    try {
      await apiRequest("/studyos/gpa/seed", { method: "POST" });
      await loadGpa(targetScore);
      notify("Đã nạp bảng điểm mẫu FTU2!");
    } finally {
      setSeeding(false);
    }
  }

  async function handleSaveGrade(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const w1 = parseFloat(wCc);
    const w2 = parseFloat(wGk);
    const w3 = parseFloat(wCk);
    if (Number.isNaN(w1) || Number.isNaN(w2) || Number.isNaN(w3) || Math.abs(w1 + w2 + w3 - 1.0) > 0.001) {
      setFormError(`Tổng tỷ trọng CC + GK + CK phải bằng đúng 1.0 (hiện tại: ${(w1 + w2 + w3).toFixed(2)}).`);
      return;
    }
    setSaving(true);
    try {
      const payload = {
        semester: semester.trim(),
        course_code: courseCode.trim().toUpperCase(),
        course_name: courseName.trim(),
        credits: parseInt(credits, 10) || 3,
        counts_toward_gpa: countsTowardGpa,
        w_attendance: w1,
        w_midterm: w2,
        w_final: w3,
        score_attendance: cc.trim() === "" ? null : parseFloat(cc),
        score_midterm: gk.trim() === "" ? null : parseFloat(gk),
        score_final: ck.trim() === "" ? null : parseFloat(ck),
        special_grade: specialGrade || null,
      };
      if (editingId) {
        await apiRequest(`/studyos/gpa/grades/${editingId}`, {
          method: "PUT",
          body: JSON.stringify(payload),
        });
        notify(`Đã cập nhật điểm môn "${payload.course_name}"`);
      } else {
        await apiRequest("/studyos/gpa/grades", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        notify(`Đã thêm môn "${payload.course_name}"`);
      }
      setModalOpen(false);
      setEditingId(null);
      await loadGpa(targetScore);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Không thể lưu điểm học phần.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteGrade(id: string, name: string) {
    await apiRequest(`/studyos/gpa/grades/${id}`, { method: "DELETE" }).catch(() => {});
    notify(`Đã xóa "${name}"`);
    await loadGpa(targetScore);
  }

  const semesters = Array.from(new Set((data?.grades || []).map((g) => g.semester)));
  const visibleGrades =
    semesterFilter === "ALL"
      ? data?.grades || []
      : (data?.grades || []).filter((g) => g.semester === semesterFilter);

  const dist = data?.letter_distribution || { A: 0, B: 0, C: 0, D: 0, F: 0 };
  const maxDist = Math.max(1, ...Object.values(dist));
  const distColors: Record<string, string> = {
    A: "#34d399",
    B: "#e6c87a",
    C: "#38bdf8",
    D: "#fb923c",
    F: "#f87171",
  };
  const livePreview = previewFtu2(cc, gk, ck, wCc, wGk, wCk);

  return (
    <div className="space-y-5 relative">
      {toast && (
        <div className="fixed top-5 right-5 z-50 px-4 py-2.5 rounded-2xl glass-panel border border-emerald-400/45 bg-[#0f1f16]/95 text-emerald-200 text-xs font-semibold shadow-2xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Friendly Header */}
      <div className="glass-panel rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-[#e6c87a]" />
            <h2 className="text-lg font-bold text-stone-100">Góc Theo dõi Điểm số &amp; GPA (Chuẩn FTU2)</h2>
          </div>
          <p className="text-xs text-stone-400 mt-0.5">
            Tự động quy đổi thang điểm chữ A/B/C/D/F, giữ điểm cao nhất khi học cải thiện và tính điểm cuối kỳ tối thiểu cho từng môn đang học.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(!data || data.grades.length === 0) && (
            <button
              type="button"
              onClick={handleSeedSample}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#e6c87a]/40 bg-[#e6c87a]/15 text-[#fff3cc] text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {seeding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              {seeding ? "Đang nạp mẫu..." : "Tạo bảng điểm mẫu"}
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-aurora text-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm học phần mới
          </button>
        </div>
      </div>

      {/* 4 Friendly KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-xs text-stone-400">GPA tích lũy (Hệ 4)</div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-extrabold font-mono text-[#e6c87a]">
              {(data?.kpis.cumulative_gpa_4 ?? 0).toFixed(2)}
            </span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200">
              {data?.kpis.academic_rank || "—"}
            </span>
          </div>
          <div className="text-[11px] text-stone-400 mt-1">Xuất sắc ≥ 3.60 • Giỏi ≥ 3.20</div>
        </div>

        <div className="glass-panel rounded-3xl p-4">
          <div className="flex items-center justify-between text-xs text-stone-400">
            <span>GPA hệ 10</span>
            <label className="inline-flex items-center gap-1">
              <span>Mục tiêu:</span>
              <input
                type="number"
                step="0.1"
                min={5}
                max={10}
                value={customGoal10}
                onChange={(e) => setCustomGoal10(e.target.value)}
                className="w-14 px-1.5 py-0.5 rounded-lg studyos-input text-xs font-mono font-bold text-[#e6c87a] text-center"
              />
            </label>
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-extrabold font-mono text-stone-100">
              {(data?.kpis.cumulative_gpa_10 ?? 0).toFixed(2)}
            </span>
            <span className="text-xs text-stone-400">/ {customGoal10 || "9.0"}</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-white/10 mt-2 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 to-[#e6c87a]"
              style={{
                width: `${Math.min(
                  100,
                  ((data?.kpis.cumulative_gpa_10 ?? 0) / Math.max(1, parseFloat(customGoal10) || 9.0)) * 100
                )}%`,
              }}
            />
          </div>
        </div>

        <div className="glass-panel rounded-3xl p-4">
          <div className="text-xs text-stone-400">Tín chỉ đã tích lũy</div>
          <div className="text-2xl font-extrabold font-mono text-emerald-300 mt-1">
            {data?.kpis.earned_credits ?? 0} / {data?.kpis.gpa_registered_credits ?? 0} TC
          </div>
          <div className="text-[11px] text-stone-400 mt-1">Tự loại Thể chất, QP-AN &amp; môn P/I/X/R</div>
        </div>

        <div className="glass-panel rounded-3xl p-4">
          <div className="text-xs text-stone-400">Đang học &amp; Môn sát ngưỡng A</div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-extrabold font-mono text-sky-300">
              {data?.kpis.in_progress_count ?? 0} môn
            </span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200">
              {data?.kpis.near_a_risk_count ?? 0} sát A
            </span>
          </div>
          <div className="text-[11px] text-stone-400 mt-1">Lưu ý: 8.4 vẫn là B (3.0) theo quy chế FTU2</div>
        </div>
      </div>

      {/* Charts + What-If Simulator */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 glass-panel rounded-3xl p-5 space-y-3">
          <h3 className="font-bold text-sm text-stone-100">Phân bố điểm chữ (A, B, C, D, F)</h3>
          <div className="space-y-2.5 pt-1">
            {(["A", "B", "C", "D", "F"] as const).map((g) => (
              <div key={g} className="flex items-center gap-3 text-xs">
                <span className="w-6 font-mono font-bold text-stone-200">{g}</span>
                <div className="flex-1 h-2.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${((dist[g] || 0) / maxDist) * 100}%`, backgroundColor: distColors[g] }}
                  />
                </div>
                <span className="w-12 text-right font-mono text-stone-300">{dist[g] || 0} môn</span>
              </div>
            ))}
          </div>
          {data && data.semester_trend.length > 0 && (
            <div className="pt-3 border-t border-white/10 space-y-1.5">
              <div className="text-xs font-semibold text-stone-300">Tiến độ qua từng học kỳ</div>
              {data.semester_trend.map((st) => (
                <div key={st.semester} className="flex items-center justify-between text-xs font-mono">
                  <span className="text-stone-400">{st.semester}</span>
                  <span className="text-emerald-300">HK: {st.semester_gpa_4.toFixed(2)}</span>
                  <span className="text-[#e6c87a]">Tích lũy: {st.cumulative_gpa_4.toFixed(2)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-7 glass-panel rounded-3xl p-5 space-y-4 border border-[#e6c87a]/25">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-sm text-[#fff3cc]">Tính nhanh điểm cuối kỳ cần đạt (What-If)</h3>
              <p className="text-xs text-stone-400">Tự nhập mục tiêu bạn muốn để xem mỗi môn đang học cần bao nhiêu điểm thi cuối kỳ</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-stone-400">Mục tiêu:</span>
              <input
                type="number"
                step="0.1"
                min={4.0}
                max={10.0}
                value={targetScore}
                onChange={(e) => setTargetScore(e.target.value)}
                className="w-16 px-2 py-1 rounded-xl studyos-input text-xs font-mono font-bold text-[#e6c87a] text-center"
              />
              {(["7.0", "8.5", "9.0"] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setTargetScore(preset)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-mono cursor-pointer ${
                    targetScore === preset
                      ? "bg-[#e6c87a] text-[#111711] font-bold"
                      : "bg-white/8 text-stone-300 hover:bg-white/15"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {!data || data.what_if.length === 0 ? (
            <div className="py-6 text-center text-xs text-stone-400">
              Chưa có môn nào đang học (để trống điểm cuối kỳ). Thêm 1 môn đang học để xem ngay điểm cuối kỳ cần đạt!
            </div>
          ) : (
            <div className="space-y-2.5">
              {data.what_if.map((w) => (
                <div
                  key={w.id}
                  className={`p-3.5 rounded-2xl bg-black/30 border text-xs space-y-1 ${
                    w.impossible_for_target ? "border-red-400/35" : "border-white/10"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-stone-100">
                      {w.course_name} ({w.credits} tín chỉ)
                    </span>
                    {w.impossible_for_target ? (
                      <span className="px-2.5 py-0.5 rounded-full bg-red-500/20 text-red-200 font-semibold">
                        Vượt 10.0 — Nên điều chỉnh mục tiêu
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full bg-[#e6c87a]/20 text-[#fff3cc] font-mono font-bold">
                        Cần thi cuối kỳ ≥ {Math.max(0, w.required_final).toFixed(2)}
                      </span>
                    )}
                  </div>
                  <p className="text-stone-300 leading-relaxed">{w.advice}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Grades Table */}
      <div className="glass-panel rounded-3xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-stone-100">Bảng điểm thành phần ({visibleGrades.length} môn)</h3>
            <p className="text-[11px] text-stone-400">Bấm nút <strong>Sửa</strong> ở cuối mỗi dòng để cập nhật điểm bất kỳ lúc nào</p>
          </div>
          <select
            value={semesterFilter}
            onChange={(e) => setSemesterFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl studyos-input text-xs"
          >
            <option value="ALL">Tất cả học kỳ</option>
            {semesters.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-stone-400">
                <th className="py-2.5 pr-3">Học kỳ</th>
                <th className="py-2.5 pr-3">Học phần</th>
                <th className="py-2.5 pr-3 text-center">TC</th>
                <th className="py-2.5 pr-3 text-center">CC / GK / CK</th>
                <th className="py-2.5 pr-3 text-center">Hệ 10</th>
                <th className="py-2.5 pr-3 text-center">Điểm chữ</th>
                <th className="py-2.5 pr-3">Ghi chú</th>
                <th className="py-2.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {visibleGrades.map((row) => {
                const nearA = row.flags.includes("NEAR_GRADE_A_RISK") && !row.is_superseded;
                return (
                  <tr key={row.id} className={nearA ? "bg-amber-500/10" : "hover:bg-white/4"}>
                    <td className="py-3 pr-3 font-mono text-stone-400">{row.semester}</td>
                    <td className="py-3 pr-3">
                      <div className="font-semibold text-stone-100">{row.course_name}</div>
                      <div className="text-[11px] font-mono text-stone-400">{row.course_code}</div>
                    </td>
                    <td className="py-3 pr-3 text-center font-mono">{row.credits}</td>
                    <td className="py-3 pr-3 text-center font-mono text-stone-300">
                      {row.score_attendance ?? "—"} / {row.score_midterm ?? "—"} / {row.score_final ?? "—"}
                    </td>
                    <td className="py-3 pr-3 text-center font-mono font-bold text-stone-100">
                      {row.score_10 !== null ? row.score_10.toFixed(1) : "—"}
                    </td>
                    <td className="py-3 pr-3 text-center font-mono font-bold text-[#e6c87a]">
                      {row.letter || "—"}
                      {row.gpa_4 !== null ? ` (${row.gpa_4.toFixed(1)})` : ""}
                    </td>
                    <td className="py-3 pr-3">
                      {nearA ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 font-semibold">
                          <AlertTriangle className="w-3 h-3" /> Sát điểm A (8.0–8.4)
                        </span>
                      ) : row.is_superseded ? (
                        <span className="px-2 py-0.5 rounded-full bg-white/10 text-stone-400">Lần học trước</span>
                      ) : row.status === "in_progress" ? (
                        <span className="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-200">Đang học</span>
                      ) : row.status === "special" ? (
                        <span className="px-2 py-0.5 rounded-full bg-white/10 text-stone-300">Không tính GPA</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200">Hoàn thành</span>
                      )}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditModal(row)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#e6c87a]/15 hover:bg-[#e6c87a]/25 text-[#fff3cc] font-semibold cursor-pointer mr-1.5"
                      >
                        <Pencil className="w-3 h-3" />
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteGrade(row.id, row.course_name)}
                        title="Xóa môn này"
                        className="p-1.5 rounded-lg text-stone-400 hover:text-red-300 hover:bg-red-500/15 cursor-pointer align-middle"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* CENTERED ADD / EDIT GRADE MODAL WITH LIVE PREVIEW */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-xl glass-panel rounded-3xl border border-white/15 overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-white/10 bg-[#0b120d]/95 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-stone-100">
                  {editingId ? "Chỉnh sửa điểm học phần" : "Thêm học phần mới"}
                </h3>
                <p className="text-[11px] text-stone-400">Để trống điểm Cuối kỳ nếu môn này bạn đang học trong kỳ hiện tại</p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-xl text-stone-400 hover:text-stone-100 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGrade} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-stone-300 font-semibold mb-1">Học kỳ</label>
                  <input value={semester} onChange={(e) => setSemester(e.target.value)} required placeholder="2026-2027_HK1" className="w-full px-3 py-2 rounded-xl studyos-input" />
                </div>
                <div>
                  <label className="block text-stone-300 font-semibold mb-1">Mã học phần</label>
                  <input value={courseCode} onChange={(e) => setCourseCode(e.target.value)} required placeholder="VD: MKT101" className="w-full px-3 py-2 rounded-xl studyos-input" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-stone-300 font-semibold mb-1">Tên học phần</label>
                  <input value={courseName} onChange={(e) => setCourseName(e.target.value)} required placeholder="VD: Nguyên lý Marketing" className="w-full px-3 py-2 rounded-xl studyos-input" />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-stone-300 font-semibold mb-1">Số tín chỉ</label>
                  <input type="number" min={1} max={12} value={credits} onChange={(e) => setCredits(e.target.value)} required className="w-full px-3 py-2 rounded-xl studyos-input font-mono" />
                </div>
                <div>
                  <label className="block text-stone-300 font-semibold mb-1">Tỷ trọng CC</label>
                  <input type="number" step="0.05" value={wCc} onChange={(e) => setWCc(e.target.value)} required className="w-full px-3 py-2 rounded-xl studyos-input font-mono" />
                </div>
                <div>
                  <label className="block text-stone-300 font-semibold mb-1">Tỷ trọng GK</label>
                  <input type="number" step="0.05" value={wGk} onChange={(e) => setWGk(e.target.value)} required className="w-full px-3 py-2 rounded-xl studyos-input font-mono" />
                </div>
                <div>
                  <label className="block text-stone-300 font-semibold mb-1">Tỷ trọng CK</label>
                  <input type="number" step="0.05" value={wCk} onChange={(e) => setWCk(e.target.value)} required className="w-full px-3 py-2 rounded-xl studyos-input font-mono" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-stone-300 font-semibold mb-1">Điểm Chuyên cần</label>
                  <input type="number" step="0.1" min={0} max={10} value={cc} onChange={(e) => setCc(e.target.value)} placeholder="0–10" className="w-full px-3 py-2 rounded-xl studyos-input font-mono" />
                </div>
                <div>
                  <label className="block text-stone-300 font-semibold mb-1">Điểm Giữa kỳ</label>
                  <input type="number" step="0.1" min={0} max={10} value={gk} onChange={(e) => setGk(e.target.value)} placeholder="0–10" className="w-full px-3 py-2 rounded-xl studyos-input font-mono" />
                </div>
                <div>
                  <label className="block text-stone-300 font-semibold mb-1">Điểm Cuối kỳ</label>
                  <input type="number" step="0.1" min={0} max={10} value={ck} onChange={(e) => setCk(e.target.value)} placeholder="Trống nếu đang học" className="w-full px-3 py-2 rounded-xl studyos-input font-mono" />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-stone-300 font-semibold mb-1">Điểm đặc thù (nếu có)</label>
                  <select value={specialGrade} onChange={(e) => setSpecialGrade(e.target.value)} className="w-full px-3 py-2 rounded-xl studyos-input">
                    <option value="">Không có (Môn tính điểm bình thường)</option>
                    <option value="P">P — Đạt (Không tính GPA)</option>
                    <option value="I">I — Chưa hoàn tất</option>
                    <option value="X">X — Chưa có điểm</option>
                    <option value="R">R — Rút học phần</option>
                  </select>
                </div>
                <label className="flex items-center gap-2 text-stone-200 pt-4 cursor-pointer">
                  <input type="checkbox" checked={countsTowardGpa} onChange={(e) => setCountsTowardGpa(e.target.checked)} className="accent-[#e6c87a]" />
                  Tính học phần này vào GPA tích lũy
                </label>
              </div>

              {/* Live FTU2 Calculation Preview */}
              {livePreview && (
                <div className="rounded-2xl bg-[#e6c87a]/12 border border-[#e6c87a]/35 px-4 py-2.5 flex items-center justify-between text-xs">
                  <span className="text-stone-200">
                    Xem trước kết quả FTU2: <strong className="text-[#fff3cc] font-mono">{livePreview.s10.toFixed(1)}</strong> →{" "}
                    <strong className="text-[#e6c87a] font-mono">{livePreview.letter}</strong>
                  </span>
                  {livePreview.nearA && (
                    <span className="text-amber-200 font-semibold">⚠️ Sát ngưỡng điểm A!</span>
                  )}
                </div>
              )}

              {formError && (
                <div className="rounded-xl bg-red-500/15 border border-red-400/35 px-3.5 py-2 text-red-200 font-semibold">
                  {formError}
                </div>
              )}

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
                  {saving ? "Đang lưu..." : editingId ? "Lưu thay đổi" : "Thêm vào bảng điểm"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
