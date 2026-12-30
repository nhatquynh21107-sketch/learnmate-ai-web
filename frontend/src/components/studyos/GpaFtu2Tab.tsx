"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { AlertTriangle, GraduationCap, Loader2, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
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

export function GpaFtu2Tab() {
  const [data, setData] = useState<GpaSummaryPayload | null>(null);
  const [targetScore, setTargetScore] = useState("8.5");
  const [customGoal10, setCustomGoal10] = useState("9.0");
  const [semesterFilter, setSemesterFilter] = useState("ALL");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Form fields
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

  const loadGpa = useCallback(async (tgt: string) => {
    try {
      const res = await apiRequest<GpaSummaryPayload>(`/studyos/gpa/summary?target_score=${tgt}`);
      setData(res);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    loadGpa(targetScore);
  }, [loadGpa, targetScore]);

  async function handleSeedSample() {
    setSeeding(true);
    try {
      await apiRequest("/studyos/gpa/seed", { method: "POST" });
      await loadGpa(targetScore);
    } finally {
      setSeeding(false);
    }
  }

  function startEditGrade(row: GpaGradeRow) {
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
    setShowForm(true);
  }

  async function handleAddGrade(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const w1 = parseFloat(wCc);
    const w2 = parseFloat(wGk);
    const w3 = parseFloat(wCk);
    if (Math.abs(w1 + w2 + w3 - 1.0) > 0.001) {
      setFormError(`Tổng tỷ trọng điểm thành phần đang là ${(w1 + w2 + w3).toFixed(2)} — bắt buộc phải bằng đúng 1.0.`);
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
      } else {
        await apiRequest("/studyos/gpa/grades", {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }
      setEditingId(null);
      setCourseCode("");
      setCourseName("");
      setCc("");
      setGk("");
      setCk("");
      setSpecialGrade("");
      setShowForm(false);
      await loadGpa(targetScore);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Không thể lưu điểm học phần.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteGrade(id: string) {
    await apiRequest(`/studyos/gpa/grades/${id}`, { method: "DELETE" }).catch(() => {});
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

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="glass-panel rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-[#e6c87a]" />
            <h2 className="text-lg font-bold text-stone-100">Theo dõi Điểm số &amp; GPA (Chuẩn quy chế FTU2)</h2>
          </div>
          <p className="text-xs text-stone-400 mt-0.5">
            Quy đổi hệ 4 chuẩn FTU2 (A/B/C/D/F, không dùng B+/C+), tự động lấy điểm cao nhất khi học cải thiện, cảnh báo vùng 8.0–8.4 và mô phỏng điểm cuối kỳ What-If.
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
              <Sparkles className="w-3.5 h-3.5" />
              {seeding ? "Đang nạp mẫu..." : "Nạp bảng điểm mẫu FTU2"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-aurora text-xs cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Nhập điểm học phần
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel rounded-3xl p-4">
          <div className="text-xs text-stone-400">GPA tích lũy hệ 4 (FTU2)</div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-extrabold font-mono text-[#e6c87a]">
              {(data?.kpis.cumulative_gpa_4 ?? 0).toFixed(2)}
            </span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200">
              {data?.kpis.academic_rank || "—"}
            </span>
          </div>
          <div className="text-[11px] text-stone-400 mt-1">Đạt ≥ 3.60 Xuất sắc • ≥ 3.20 Giỏi</div>
        </div>

        <div className="glass-panel rounded-3xl p-4">
          <div className="flex items-center justify-between text-xs text-stone-400">
            <span>GPA tích lũy hệ 10</span>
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
          <div className="text-xs text-stone-400">Tín chỉ tích lũy / Đăng ký GPA</div>
          <div className="text-2xl font-extrabold font-mono text-emerald-300 mt-1">
            {data?.kpis.earned_credits ?? 0} / {data?.kpis.gpa_registered_credits ?? 0} TC
          </div>
          <div className="text-[11px] text-stone-400 mt-1">Đã lọc môn đặc thù &amp; lấy max học lại</div>
        </div>

        <div className="glass-panel rounded-3xl p-4">
          <div className="text-xs text-stone-400">Môn đang học &amp; Vùng rủi ro 8.0–8.4</div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl font-extrabold font-mono text-sky-300">
              {data?.kpis.in_progress_count ?? 0}
            </span>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200">
              {data?.kpis.near_a_risk_count ?? 0} rủi ro mất A
            </span>
          </div>
          <div className="text-[11px] text-stone-400 mt-1">8.4 vẫn là B (3.0), chênh 0.1 mất 1.0 hệ 4</div>
        </div>
      </div>

      {/* Add Grade Form */}
      {showForm && (
        <form onSubmit={handleAddGrade} className="glass-panel rounded-3xl p-5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <input value={semester} onChange={(e) => setSemester(e.target.value)} placeholder="Học kỳ (2026-2027_HK1)" required className="px-3 py-2 rounded-xl studyos-input" />
          <input value={courseCode} onChange={(e) => setCourseCode(e.target.value)} placeholder="Mã HP (VD: MKT101)" required className="px-3 py-2 rounded-xl studyos-input" />
          <input value={courseName} onChange={(e) => setCourseName(e.target.value)} placeholder="Tên học phần" required className="px-3 py-2 rounded-xl studyos-input" />
          <input type="number" min={1} max={12} value={credits} onChange={(e) => setCredits(e.target.value)} placeholder="Số tín chỉ" required className="px-3 py-2 rounded-xl studyos-input" />

          <input type="number" step="0.05" value={wCc} onChange={(e) => setWCc(e.target.value)} placeholder="Tỷ trọng CC (0.1)" required className="px-3 py-2 rounded-xl studyos-input" />
          <input type="number" step="0.05" value={wGk} onChange={(e) => setWGk(e.target.value)} placeholder="Tỷ trọng GK (0.3)" required className="px-3 py-2 rounded-xl studyos-input" />
          <input type="number" step="0.05" value={wCk} onChange={(e) => setWCk(e.target.value)} placeholder="Tỷ trọng CK (0.6)" required className="px-3 py-2 rounded-xl studyos-input" />
          <select value={specialGrade} onChange={(e) => setSpecialGrade(e.target.value)} className="px-3 py-2 rounded-xl studyos-input">
            <option value="">Không có điểm đặc thù</option>
            <option value="P">P (Đạt — không tính GPA)</option>
            <option value="I">I (Chưa hoàn tất)</option>
            <option value="X">X (Chưa có điểm)</option>
            <option value="R">R (Rút học phần)</option>
          </select>

          <input type="number" step="0.1" min={0} max={10} value={cc} onChange={(e) => setCc(e.target.value)} placeholder="Điểm CC (0–10)" className="px-3 py-2 rounded-xl studyos-input" />
          <input type="number" step="0.1" min={0} max={10} value={gk} onChange={(e) => setGk(e.target.value)} placeholder="Điểm GK (0–10)" className="px-3 py-2 rounded-xl studyos-input" />
          <input type="number" step="0.1" min={0} max={10} value={ck} onChange={(e) => setCk(e.target.value)} placeholder="Điểm CK (trống nếu đang học)" className="px-3 py-2 rounded-xl studyos-input" />

          <label className="flex items-center gap-2 text-stone-300 px-2">
            <input type="checkbox" checked={countsTowardGpa} onChange={(e) => setCountsTowardGpa(e.target.checked)} className="accent-[#e6c87a]" />
            Tính vào GPA
          </label>

          {formError && <div className="col-span-full text-red-300 font-semibold">{formError}</div>}

          <div className="col-span-full flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingId(null);
              }}
              className="px-4 py-2 rounded-xl border border-white/15 text-stone-300 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl btn-aurora inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {saving ? "Đang lưu..." : editingId ? "Cập nhật điểm" : "Lưu học phần"}
            </button>
          </div>
        </form>
      )}

      {/* Charts + What-If Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 glass-panel rounded-3xl p-5 space-y-3">
          <h3 className="font-bold text-sm text-stone-100">Phân bố điểm chữ FTU2 (A, B, C, D, F)</h3>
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
              <div className="text-xs font-semibold text-stone-300">Xu hướng GPA theo học kỳ</div>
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

        {/* What-If Simulator */}
        <div className="lg:col-span-7 glass-panel rounded-3xl p-5 space-y-4 border border-[#e6c87a]/25">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-bold text-sm text-[#fff3cc]">Mô phỏng &ldquo;What-If&rdquo; — Điểm cuối kỳ tối thiểu</h3>
              <p className="text-xs text-stone-400">Ưu tiên các môn nhiều tín chỉ (3–4 TC) có điểm quá trình sát ngưỡng 8.5</p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-stone-400">Mục tiêu tự nhập:</span>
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
              Chưa có môn nào đang học (chưa có điểm cuối kỳ) để mô phỏng What-If. Hãy nhập 1 môn để trống điểm CK!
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
                      {w.course_name} ({w.credits} TC)
                    </span>
                    {w.impossible_for_target ? (
                      <span className="px-2 py-0.5 rounded-full bg-red-500/20 text-red-200 font-bold">
                        IMPOSSIBLE_FOR_TARGET (&gt;10.0)
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-[#e6c87a]/20 text-[#fff3cc] font-mono font-bold">
                        Cần CK ≥ {Math.max(0, w.required_final).toFixed(2)}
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
          <h3 className="font-bold text-sm text-stone-100">Bảng điểm thành phần ({visibleGrades.length} bản ghi)</h3>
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
                <th className="py-2 pr-3">Học kỳ</th>
                <th className="py-2 pr-3">Học phần</th>
                <th className="py-2 pr-3 text-center">TC</th>
                <th className="py-2 pr-3 text-center">CC / GK / CK</th>
                <th className="py-2 pr-3 text-center">Hệ 10</th>
                <th className="py-2 pr-3 text-center">Điểm chữ</th>
                <th className="py-2 pr-3">Trạng thái</th>
                <th className="py-2 text-right">Sửa / Xóa</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {visibleGrades.map((row) => {
                const nearA = row.flags.includes("NEAR_GRADE_A_RISK") && !row.is_superseded;
                return (
                  <tr key={row.id} className={nearA ? "bg-amber-500/10" : ""}>
                    <td className="py-2.5 pr-3 font-mono text-stone-400">{row.semester}</td>
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold text-stone-100">{row.course_name}</div>
                      <div className="text-[11px] font-mono text-stone-400">{row.course_code}</div>
                    </td>
                    <td className="py-2.5 pr-3 text-center font-mono">{row.credits}</td>
                    <td className="py-2.5 pr-3 text-center font-mono text-stone-300">
                      {row.score_attendance ?? "—"} / {row.score_midterm ?? "—"} / {row.score_final ?? "—"}
                    </td>
                    <td className="py-2.5 pr-3 text-center font-mono font-bold text-stone-100">
                      {row.score_10 !== null ? row.score_10.toFixed(1) : "—"}
                    </td>
                    <td className="py-2.5 pr-3 text-center font-mono font-bold text-[#e6c87a]">
                      {row.letter || "—"}
                      {row.gpa_4 !== null ? ` (${row.gpa_4.toFixed(1)})` : ""}
                    </td>
                    <td className="py-2.5 pr-3">
                      {nearA ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 font-semibold">
                          <AlertTriangle className="w-3 h-3" /> Vùng 8.0–8.4
                        </span>
                      ) : row.is_superseded ? (
                        <span className="px-2 py-0.5 rounded-full bg-white/10 text-stone-400">Lịch sử cũ</span>
                      ) : row.status === "in_progress" ? (
                        <span className="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-200">Đang học</span>
                      ) : row.status === "special" ? (
                        <span className="px-2 py-0.5 rounded-full bg-white/10 text-stone-300">Không tính GPA</span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200">Đạt</span>
                      )}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => startEditGrade(row)}
                        title="Chỉnh sửa điểm trực tiếp"
                        className="p-1.5 rounded-lg text-stone-300 hover:text-[#e6c87a] hover:bg-[#e6c87a]/15 cursor-pointer mr-1"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteGrade(row.id)}
                        title="Xóa bản ghi"
                        className="p-1.5 rounded-lg text-stone-400 hover:text-red-300 hover:bg-red-500/15 cursor-pointer"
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
    </div>
  );
}
