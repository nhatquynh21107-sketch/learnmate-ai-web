"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BookMarked,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Dna,
  Download,
  FileText,
  Flame,
  FolderKanban,
  LayoutGrid,
  LogOut,
  Menu,
  MessageSquareText,
  Network,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { apiRequest, getIcsDownloadUrl, getToken, setToken } from "@/lib/api";
import { GlowCard } from "@/components/GlowCard";
import { KnowledgeGraphTab } from "@/components/studyos/KnowledgeGraphTab";
import { ExamDnaFlashcardsTab } from "@/components/studyos/ExamDnaFlashcardsTab";
import { JournalTab } from "@/components/studyos/JournalTab";
import { AgentOrbDrawer } from "@/components/studyos/AgentOrbDrawer";
import { RightFeatureDock } from "@/components/studyos/RightFeatureDock";

interface SubjectSummary {
  id: string;
  code: string | null;
  name: string;
  target_score: number | null;
  score_scale: number;
  exam_date: string | null;
  days_until_exam: number | null;
  materials_count: number;
  overall_mastery_pct: number;
}

interface ProfilePayload {
  user: { id: string; email: string; full_name: string | null };
  profile: {
    major: string | null;
    academic_year: number | null;
    daily_study_minutes: number;
    onboarding_completed: boolean;
  };
  subjects: SubjectSummary[];
}

interface TopicMastery {
  topic_id: string;
  title: string;
  mastery_score: number | null;
  mastery_status: string;
  confidence_level: string;
  total_questions: number;
  attempt_count: number;
}

interface StudyTask {
  id: string;
  title: string;
  task_type: string;
  scheduled_start: string;
  scheduled_end: string;
  duration_minutes: number;
  status: string;
  priority_reason: string | null;
}

interface StudyPlan {
  id: string;
  version_number: number;
  status: string;
  trigger_reason: string;
  rationale_summary: string | null;
  capacity_warning: boolean;
  warning_message: string | null;
  tasks: StudyTask[];
}

interface DashboardPayload {
  subject: SubjectSummary;
  kpis: {
    materials_count: number;
    ready_materials_count: number;
    attempts_count: number;
    average_score_pct: number | null;
    average_scaled_score: number | null;
    overall_mastery_pct: number;
    task_adherence_pct: number;
    needs_focus_count: number;
  };
  score_trend: { attempt_id: string; score_pct: number; scaled_score: number }[];
  topic_mastery: TopicMastery[];
  upcoming_tasks: StudyTask[];
  pending_plan_proposal: { id: string; rationale_summary: string | null } | null;
}

interface MaterialItem {
  id: string;
  file_name: string;
  page_count: number;
  processing_status: string;
  error_message: string | null;
}

interface MaterialDetail extends MaterialItem {
  summary: {
    overview: string;
    structured_sections: { heading: string; key_points: string[]; page_numbers: number[] }[];
  } | null;
}

interface QuestionItem {
  id: string;
  order_index: number;
  question_text: string;
  options: Record<string, string>;
}

interface AssessmentDetail {
  id: string;
  title: string;
  questions: QuestionItem[];
}

interface AttemptResult {
  attempt_id: string;
  total_questions: number;
  correct_count: number;
  score_pct: number;
  scaled_score: number;
  question_results: {
    question_id: string;
    order_index: number;
    question_text: string;
    selected_option: string | null;
    correct_option: string;
    is_correct: boolean;
    explanation: string;
    citation: { file_name: string; page_number: number | null };
  }[];
}

interface TutorMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  insufficient_evidence: boolean;
  citations: { file_name: string; page_number: number; excerpt: string }[];
  suggested_action?: { type: string; topic_id: string; label: string } | null;
}

const MASTERY_LABELS: Record<string, { label: string; bg: string; text: string; bar: string }> = {
  insufficient_data: { label: "Chưa đủ dữ liệu", bg: "#f1f5f9", text: "#475569", bar: "#94a3b8" },
  needs_focus: { label: "Cần tập trung", bg: "#fef2f2", text: "#dc2626", bar: "#ef4444" },
  developing: { label: "Đang tiến bộ", bg: "#fffbeb", text: "#b45309", bar: "#f59e0b" },
  proficient: { label: "Khá vững", bg: "#eff6ff", text: "#1d4ed8", bar: "#2557e5" },
  mastered: { label: "Thành thạo", bg: "#ecfdf3", text: "#047857", bar: "#10b981" },
};

const CONFIDENCE_LABELS: Record<string, string> = {
  none: "Chưa có dữ liệu",
  low: "Sơ bộ",
  medium: "Khá ổn định",
  high: "Tin cậy cao",
};

const DOC_STATUS_LABELS: Record<string, string> = {
  uploaded: "Đã tải lên",
  extracting: "Đang đọc tài liệu",
  chunking: "Đang sắp xếp nội dung",
  embedding: "Đang chuẩn bị tìm kiếm",
  summarizing: "Đang tạo tóm tắt",
  ready: "Sẵn sàng",
  failed: "Chưa xử lý được",
};

export default function WorkspacePage() {
  const router = useRouter();
  const [profileData, setProfileData] = useState<ProfilePayload | null>(null);
  const [activeSubjectId, setActiveSubjectId] = useState<string | null>(null);
  const [dashboard, setDashboard] = useState<DashboardPayload | null>(null);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [selectedMaterial, setSelectedMaterial] = useState<MaterialDetail | null>(null);
  const [plansData, setPlansData] = useState<{ active_plan: StudyPlan | null; draft_proposal: StudyPlan | null }>({
    active_plan: null,
    draft_proposal: null,
  });

  const [tab, setTab] = useState<
    "dashboard" | "portfolio" | "study" | "graph" | "exam_fsrs" | "journal" | "planner"
  >("dashboard");
  const [studyosRefresh, setStudyosRefresh] = useState(0);
  const [studySubtab, setStudySubtab] = useState<"docs" | "tutor" | "quiz">("docs");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerInfo, setBannerInfo] = useState<string | null>(null);

  // Add Subject Form
  const [showAddSubject, setShowAddSubject] = useState(false);
  const [newSubjName, setNewSubjName] = useState("");
  const [newSubjCode, setNewSubjCode] = useState("");
  const [newSubjTarget, setNewSubjTarget] = useState("9.0");
  const [newSubjExam, setNewSubjExam] = useState("");

  // Quiz state
  const [activeAttemptId, setActiveAttemptId] = useState<string | null>(null);
  const [activeAssessment, setActiveAssessment] = useState<AssessmentDetail | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [attemptResult, setAttemptResult] = useState<AttemptResult | null>(null);

  // Tutor state
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [tutorMessages, setTutorMessages] = useState<TutorMessage[]>([]);
  const [tutorInput, setTutorInput] = useState("");
  const [tutorMode, setTutorMode] = useState<"standard" | "simple" | "detailed" | "socratic">("standard");

  const loadSubjectDetails = useCallback(async (subjectId: string) => {
    const [dash, mats, plans] = await Promise.all([
      apiRequest<DashboardPayload>(`/subjects/${subjectId}/dashboard`),
      apiRequest<MaterialItem[]>(`/subjects/${subjectId}/materials`),
      apiRequest<{ active_plan: StudyPlan | null; draft_proposal: StudyPlan | null }>(
        `/subjects/${subjectId}/plans/current`
      ),
    ]);
    setDashboard(dash);
    setMaterials(mats);
    setPlansData(plans);

    if (mats.length > 0) {
      const detail = await apiRequest<MaterialDetail>(`/materials/${mats[0].id}`).catch(() => null);
      setSelectedMaterial(detail);
    } else {
      setSelectedMaterial(null);
    }

    // Load or reset tutor conversation for this subject
    const convs = await apiRequest<{ id: string }[]>(`/tutor/conversations?subject_id=${subjectId}`).catch(() => []);
    if (convs.length > 0) {
      setConversationId(convs[0].id);
      const msgs = await apiRequest<TutorMessage[]>(`/tutor/conversations/${convs[0].id}/messages`).catch(() => []);
      setTutorMessages(msgs);
    } else {
      setConversationId(null);
      setTutorMessages([]);
    }
  }, []);

  const refreshProfile = useCallback(
    async (preferSubjectId?: string) => {
      try {
        const data = await apiRequest<ProfilePayload>("/profile");
        setProfileData(data);
        const chosen = preferSubjectId || activeSubjectId || data.subjects[0]?.id || null;
        setActiveSubjectId(chosen);
        if (chosen) {
          await loadSubjectDetails(chosen);
        } else {
          setDashboard(null);
          setMaterials([]);
          setPlansData({ active_plan: null, draft_proposal: null });
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes("đăng nhập")) {
          setToken(null);
          router.push("/auth?mode=login");
          return;
        }
        setBannerError(err instanceof Error ? err.message : "Không thể tải dữ liệu.");
      } finally {
        setLoading(false);
      }
    },
    [activeSubjectId, loadSubjectDetails, router]
  );

  useEffect(() => {
    if (!getToken()) {
      router.push("/auth?mode=login");
      return;
    }
    refreshProfile();
  }, [router, refreshProfile]);

  async function handleSelectSubject(id: string) {
    setActiveSubjectId(id);
    setAttemptResult(null);
    setActiveAssessment(null);
    setBannerError(null);
    await loadSubjectDetails(id);
  }

  async function handleSeedDemo() {
    setBusyMessage("Đang tạo dữ liệu môn học mẫu...");
    setBannerError(null);
    try {
      const res = await apiRequest<{ subjects: SubjectSummary[] }>("/demo/seed", { method: "POST" });
      setBannerInfo("Đã tạo xong 2 hồ sơ môn học mẫu để bạn trải nghiệm ngay.");
      await refreshProfile(res.subjects[0]?.id);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Không thể tạo dữ liệu mẫu.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleCreateSubject(e: React.FormEvent) {
    e.preventDefault();
    if (!newSubjName.trim()) return;
    setBusyMessage("Đang tạo hồ sơ môn học...");
    setBannerError(null);
    try {
      const created = await apiRequest<SubjectSummary>("/subjects", {
        method: "POST",
        body: JSON.stringify({
          name: newSubjName.trim(),
          code: newSubjCode.trim() || null,
          target_score: parseFloat(newSubjTarget) || 8.5,
          score_scale: 10,
          exam_date: newSubjExam || null,
        }),
      });
      setShowAddSubject(false);
      setNewSubjName("");
      setNewSubjCode("");
      setNewSubjExam("");
      setBannerInfo(`Đã thêm môn học "${created.name}".`);
      await refreshProfile(created.id);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Không thể thêm môn học.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleUploadPdf(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activeSubjectId) return;
    setBusyMessage("Đang đọc và tóm tắt tài liệu... Việc này có thể mất vài giây.");
    setBannerError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      await apiRequest(`/subjects/${activeSubjectId}/materials`, {
        method: "POST",
        body: formData,
      });
      setBannerInfo(`Tài liệu "${file.name}" đã sẵn sàng để tóm tắt và luyện tập.`);
      await refreshProfile(activeSubjectId);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Chưa xử lý được tệp này.");
    } finally {
      setBusyMessage(null);
      e.target.value = "";
    }
  }

  async function handleDeleteMaterial(matId: string) {
    if (!activeSubjectId) return;
    setBusyMessage("Đang xóa tài liệu...");
    try {
      await apiRequest(`/materials/${matId}`, { method: "DELETE" });
      setBannerInfo("Đã xóa tài liệu.");
      await refreshProfile(activeSubjectId);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Không thể xóa tài liệu.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleStartQuiz(assessmentType: "diagnostic" | "mini_test" = "mini_test") {
    if (!activeSubjectId) return;
    setTab("study");
    setStudySubtab("quiz");
    setBusyMessage("Đang soạn câu hỏi từ tài liệu của bạn...");
    setBannerError(null);
    setAttemptResult(null);
    setAnswers({});
    try {
      const generated = await apiRequest<AssessmentDetail>("/assessments/generate", {
        method: "POST",
        body: JSON.stringify({
          subject_id: activeSubjectId,
          assessment_type: assessmentType,
          question_count: 5,
        }),
      });
      const started = await apiRequest<{ attempt_id: string; assessment: AssessmentDetail }>(
        `/assessments/${generated.id}/attempts`,
        { method: "POST" }
      );
      setActiveAttemptId(started.attempt_id);
      setActiveAssessment(started.assessment);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Không thể tạo bài kiểm tra.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleSubmitQuiz() {
    if (!activeAttemptId || !activeSubjectId) return;
    setBusyMessage("Đang chấm điểm và cập nhật tiến độ...");
    setBannerError(null);
    try {
      const res = await apiRequest<AttemptResult>(`/attempts/${activeAttemptId}/submit`, {
        method: "POST",
        idempotencyKey: `submit-${activeAttemptId}`,
        body: JSON.stringify({ answers }),
      });
      setAttemptResult(res);
      setActiveAssessment(null);
      await loadSubjectDetails(activeSubjectId);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Không thể nộp bài.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleSendTutor(e: React.FormEvent) {
    e.preventDefault();
    if (!tutorInput.trim() || !activeSubjectId) return;
    const question = tutorInput.trim();
    setTutorInput("");
    setBusyMessage("Gia sư AI đang tìm thông tin trong tài liệu của bạn...");
    setBannerError(null);
    try {
      let convId = conversationId;
      if (!convId) {
        const created = await apiRequest<{ id: string }>("/tutor/conversations", {
          method: "POST",
          body: JSON.stringify({ subject_id: activeSubjectId, default_mode: tutorMode }),
        });
        convId = created.id;
        setConversationId(convId);
      }
      setTutorMessages((prev) => [
        ...prev,
        {
          id: `temp-${Date.now()}`,
          role: "user",
          content: question,
          insufficient_evidence: false,
          citations: [],
        },
      ]);
      const reply = await apiRequest<TutorMessage>(`/tutor/conversations/${convId}/messages`, {
        method: "POST",
        body: JSON.stringify({ content: question, mode: tutorMode }),
      });
      setTutorMessages((prev) => [...prev, reply]);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Không thể gửi câu hỏi lúc này.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleGeneratePlan() {
    if (!activeSubjectId) return;
    setBusyMessage("Đang sắp xếp lịch ôn tập theo khung giờ rảnh...");
    setBannerError(null);
    try {
      await apiRequest(`/subjects/${activeSubjectId}/plans/generate`, { method: "POST" });
      setBannerInfo("Đã tạo gợi ý lịch học mới. Hãy xem lại và xác nhận để áp dụng.");
      await loadSubjectDetails(activeSubjectId);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Chưa thể tạo lịch học.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handlePlanDecision(planId: string, approve: boolean) {
    if (!activeSubjectId) return;
    setBusyMessage(approve ? "Đang áp dụng lịch học mới..." : "Đang giữ lại lịch hiện tại...");
    try {
      await apiRequest(`/plans/${planId}/${approve ? "confirm" : "reject"}`, { method: "POST" });
      setBannerInfo(
        approve
          ? "Đã áp dụng lịch học mới. Phiên bản cũ vẫn được lưu trong lịch sử thay đổi."
          : "Đã giữ nguyên lịch học hiện tại."
      );
      await loadSubjectDetails(activeSubjectId);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Không thể cập nhật lịch học.");
    } finally {
      setBusyMessage(null);
    }
  }

  async function handleToggleTask(task: StudyTask) {
    if (!activeSubjectId) return;
    const nextStatus = task.status === "completed" ? "pending" : "completed";
    try {
      await apiRequest(`/tasks/${task.id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadSubjectDetails(activeSubjectId);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Không thể cập nhật trạng thái buổi học.");
    }
  }

  function handleLogout() {
    setToken(null);
    router.push("/auth?mode=login");
  }

  if (loading) {
    return (
      <div className="min-h-screen second-brain-bg flex items-center justify-center text-sm text-stone-300">
        Đang tải không gian Second Brain StudyOS...
      </div>
    );
  }

  const activeSubject = profileData?.subjects.find((s) => s.id === activeSubjectId) || null;
  const userName = profileData?.user.full_name || profileData?.user.email.split("@")[0] || "Bạn";
  const weakestTopic = dashboard?.topic_mastery.find((t) => t.mastery_status === "needs_focus");

  return (
    <div className="min-h-screen second-brain-bg brain-grid-overlay studyos-dark flex relative pr-0 md:pr-16">
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 bg-black/60 z-30 lg:hidden"
        />
      )}

      {/* SIDEBAR — Canderes Frosted Dark Glass */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 w-64 h-screen shrink-0 glass-panel border-r border-white/10 flex flex-col justify-between p-4 transition-transform lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="space-y-5 overflow-y-auto">
          <div className="flex items-center justify-between px-2 pt-1">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#e6c87a] to-[#b59142] text-[#111711] flex items-center justify-center font-extrabold text-sm shadow-md">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-base tracking-tight text-stone-100">
                  LearnMate<span className="text-[#e6c87a]">.</span>
                </div>
                <div className="text-[11px] text-stone-400 font-mono">Second Brain OS</div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span
                title="Chuỗi ngày học liên tục"
                className="glass-pill inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold text-orange-300"
              >
                <Flame className="w-3.5 h-3.5 fill-orange-400 text-orange-400" />
                7
              </span>
              <button onClick={() => setMobileMenuOpen(false)} className="lg:hidden p-1 text-stone-400">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <nav className="space-y-1.5 text-sm font-medium">
            {[
              { id: "dashboard", label: "Tổng quan", icon: LayoutGrid },
              { id: "portfolio", label: "Hồ sơ môn học", icon: FolderKanban },
              { id: "study", label: "Học & Luyện tập", icon: BookOpen },
              { id: "graph", label: "Đồ thị & Bài giảng", icon: Network },
              { id: "exam_fsrs", label: "Exam DNA & FSRS-6", icon: Dna },
              { id: "journal", label: "Nhật ký học tập", icon: BookMarked },
              { id: "planner", label: "Kế hoạch & Tiến độ", icon: CalendarDays },
            ].map((item) => {
              const Icon = item.icon;
              const isActive = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setTab(item.id as typeof tab);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-left transition ${
                    isActive ? "nav-active" : "text-slate-600 hover:bg-[#f4f7fc]"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                  {item.id === "planner" && plansData.draft_proposal && (
                    <span className="ml-auto w-2 h-2 rounded-full bg-purple-400" />
                  )}
                </button>
              );
            })}
          </nav>

          {profileData && profileData.subjects.length > 0 && (
            <div className="pt-3 border-t border-[#e4ecf7]">
              <div className="px-3 mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                Môn học của bạn
              </div>
              <div className="space-y-1 text-xs">
                {profileData.subjects.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => handleSelectSubject(s.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl transition ${
                      s.id === activeSubjectId
                        ? "bg-[#eef4ff] text-[#0d2357] font-bold"
                        : "text-slate-600 hover:bg-[#f4f7fc]"
                    }`}
                  >
                    <span className="truncate">{s.name}</span>
                    <span className="tabular-nums font-bold text-[#2557e5]">{s.overall_mastery_pct}%</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="pt-4 border-t border-[#e4ecf7] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-bold text-[#0d2357] truncate">{userName}</div>
            <div className="text-xs text-slate-500 truncate">{profileData?.user.email}</div>
          </div>
          <button
            onClick={handleLogout}
            title="Đăng xuất"
            className="p-2 rounded-xl text-slate-500 hover:bg-red-50 hover:text-red-600 transition"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="bg-white/85 backdrop-blur-md border-b border-[#e4ecf7] px-4 md:px-7 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl border border-[#e4ecf7] bg-white text-slate-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold text-[#0d2357]">
                  {tab === "dashboard" && "Tổng quan học tập"}
                  {tab === "portfolio" && "Hồ sơ môn học"}
                  {tab === "study" && "Học & Luyện tập"}
                  {tab === "planner" && "Kế hoạch & Tiến độ"}
                </h1>
                {activeSubject && (
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#eef4ff] text-[#2557e5]">
                    {activeSubject.name}
                  </span>
                )}
              </div>
              {activeSubject && (
                <p className="text-xs text-slate-500 mt-0.5">
                  Mục tiêu {activeSubject.target_score ?? "—"}/{activeSubject.score_scale}
                  {activeSubject.days_until_exam !== null &&
                    ` • Còn ${activeSubject.days_until_exam} ngày đến kỳ thi`}
                </p>
              )}
            </div>
          </div>

          <button
            onClick={() => {
              setTab("portfolio");
              setShowAddSubject(true);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl border border-[#e4ecf7] bg-white hover:bg-[#f4f7fc] text-[#0d2357] transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm môn học
          </button>
        </header>

        <main className="p-4 md:p-7 space-y-5 flex-1 max-w-[1360px] w-full mx-auto">
          {busyMessage && (
            <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-800">
              {busyMessage}
            </div>
          )}
          {bannerError && (
            <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700 flex items-center justify-between">
              <span>{bannerError}</span>
              <button onClick={() => setBannerError(null)} className="font-bold ml-3">
                Đóng
              </button>
            </div>
          )}
          {bannerInfo && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center justify-between">
              <span>{bannerInfo}</span>
              <button onClick={() => setBannerInfo(null)} className="font-bold ml-3">
                Đóng
              </button>
            </div>
          )}

          {/* EMPTY STATE IF USER HAS NO SUBJECTS YET */}
          {!activeSubject && tab !== "portfolio" && (
            <GlowCard className="p-8 text-center max-w-xl mx-auto space-y-4">
              <h2 className="text-xl font-extrabold text-[#0d2357]">Chưa có môn học nào</h2>
              <p className="text-sm text-slate-600">
                Tạo hồ sơ môn học đầu tiên hoặc khởi tạo nhanh dữ liệu mẫu để trải nghiệm toàn bộ quy trình học tập.
              </p>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <button onClick={handleSeedDemo} className="btn-aurora px-5 py-2.5 rounded-xl text-xs font-bold">
                  Tạo dữ liệu mẫu để trải nghiệm
                </button>
                <button
                  onClick={() => {
                    setTab("portfolio");
                    setShowAddSubject(true);
                  }}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold border border-[#e4ecf7] bg-white hover:bg-[#f4f7fc] text-[#0d2357]"
                >
                  Tự thêm môn học mới
                </button>
              </div>
            </GlowCard>
          )}

          {/* ==================== VIEW 1: DASHBOARD ==================== */}
          {tab === "dashboard" && activeSubject && dashboard && (
            <div className="space-y-6">
              <div
                className="aurora-hero p-6 md:p-7 text-white"
                onMouseMove={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.style.setProperty("--hx", `${((e.clientX - r.left) / r.width) * 100}%`);
                  e.currentTarget.style.setProperty("--hy", `${((e.clientY - r.top) / r.height) * 100}%`);
                }}
              >
                <div className="aurora-blob aurora-blob-1" />
                <div className="aurora-blob aurora-blob-2" />
                <div className="aurora-blob aurora-blob-3" />

                <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                  <div className="max-w-xl space-y-2.5">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-medium">
                      <span className="w-2 h-2 rounded-full bg-cyan-300" />
                      <span>Gợi ý hôm nay • {activeSubject.name}</span>
                    </div>
                    <h2 className="text-2xl md:text-3xl font-extrabold tracking-tight leading-snug">
                      {weakestTopic
                        ? `Chào ${userName}, hôm nay tập trung ôn ${weakestTopic.title} nhé`
                        : `Chào ${userName}, tiếp tục giữ nhịp ôn ${activeSubject.name} nhé`}
                    </h2>
                    <p className="text-sm text-blue-100/95 leading-relaxed">
                      {weakestTopic
                        ? `${weakestTopic.title} hiện ở mức ${weakestTopic.mastery_score ?? 0}%. Bạn nên xem lại ý chính và làm nhanh 5 câu hỏi để cải thiện điểm số.`
                        : "Tải thêm tài liệu hoặc làm bài kiểm tra nhanh để hệ thống cập nhật mức độ nắm vững từng chương."}
                    </p>
                    <div className="pt-2 flex flex-wrap gap-3">
                      <button
                        onClick={() => handleStartQuiz("mini_test")}
                        className="bg-white text-[#0d2357] font-bold text-xs px-5 py-2.5 rounded-xl shadow-md hover:bg-blue-50 transition inline-flex items-center gap-2"
                      >
                        Làm bài kiểm tra nhanh
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => {
                          setTab("study");
                          setStudySubtab("tutor");
                        }}
                        className="bg-white/15 hover:bg-white/25 text-white font-semibold text-xs px-4 py-2.5 rounded-xl border border-white/25 transition"
                      >
                        Hỏi Gia sư AI
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3.5 sm:min-w-[320px]">
                    <div className="glass-metric p-4">
                      <div className="text-xs text-blue-100">Thời gian tới kỳ thi</div>
                      <div className="text-2xl font-extrabold tabular-nums mt-1">
                        {activeSubject.days_until_exam !== null ? `${activeSubject.days_until_exam} ngày` : "Chưa đặt"}
                      </div>
                      <div className="text-xs text-cyan-200 font-semibold mt-1">
                        Mục tiêu: {activeSubject.target_score ?? "—"}/{activeSubject.score_scale}
                      </div>
                    </div>
                    <div className="glass-metric p-4">
                      <div className="text-xs text-blue-100">Mức độ nắm vững</div>
                      <div className="text-2xl font-extrabold tabular-nums mt-1">
                        {dashboard.kpis.overall_mastery_pct}%
                      </div>
                      <div className="text-xs text-emerald-300 font-semibold mt-1">
                        Điểm TB:{" "}
                        {dashboard.kpis.average_scaled_score !== null
                          ? `${dashboard.kpis.average_scaled_score}/${activeSubject.score_scale}`
                          : "Chưa có"}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3 STREAMLINED WORKFLOW CARDS */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <GlowCard
                  onClick={() => {
                    setTab("study");
                    setStudySubtab("docs");
                  }}
                  className="p-5 cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-2xl bg-blue-50 text-[#2557e5] flex items-center justify-center">
                      <FileText className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-blue-50 text-blue-700">
                      {dashboard.kpis.ready_materials_count} tài liệu
                    </span>
                  </div>
                  <div className="mt-4 font-bold text-sm text-[#0d2357]">Tài liệu &amp; Tóm tắt</div>
                  <p className="text-xs text-slate-500 mt-1">Xem tóm tắt ý chính và đối chiếu theo số trang gốc</p>
                </GlowCard>

                <GlowCard
                  onClick={() => {
                    setTab("study");
                    setStudySubtab("quiz");
                  }}
                  className="p-5 cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-2xl bg-purple-50 text-purple-700 flex items-center justify-center">
                      <MessageSquareText className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-purple-50 text-purple-700">
                      {dashboard.kpis.attempts_count} lượt luyện
                    </span>
                  </div>
                  <div className="mt-4 font-bold text-sm text-[#0d2357]">Luyện tập &amp; Gia sư AI</div>
                  <p className="text-xs text-slate-500 mt-1">
                    {dashboard.kpis.needs_focus_count > 0
                      ? `${dashboard.kpis.needs_focus_count} chủ đề cần ôn thêm`
                      : "Hỏi đáp theo tài liệu và kiểm tra nhanh"}
                  </p>
                </GlowCard>

                <GlowCard onClick={() => setTab("planner")} className="p-5 cursor-pointer">
                  <div className="flex items-center justify-between">
                    <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                      <CalendarDays className="w-5 h-5" />
                    </div>
                    <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700">
                      {dashboard.kpis.task_adherence_pct}% hoàn thành
                    </span>
                  </div>
                  <div className="mt-4 font-bold text-sm text-[#0d2357]">Kế hoạch ôn tập</div>
                  <p className="text-xs text-slate-500 mt-1">
                    {dashboard.pending_plan_proposal
                      ? "Có 1 gợi ý điều chỉnh lịch học đang chờ bạn xem"
                      : "Xem lịch ôn tập theo khung giờ rảnh"}
                  </p>
                </GlowCard>
              </div>

              {/* TOPIC MASTERY + UPCOMING TASKS */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                <GlowCard className="xl:col-span-7 p-5 space-y-4">
                  <div>
                    <h3 className="font-bold text-sm text-[#0d2357]">Mức độ nắm vững theo chương</h3>
                    <p className="text-xs text-slate-500">
                      Đánh giá được cập nhật qua nhiều lần luyện tập để phản ánh đúng mức độ hiểu bài.
                    </p>
                  </div>
                  {dashboard.topic_mastery.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">
                      Chưa có chủ đề nào. Hãy tải tài liệu PDF lên để hệ thống tự động phân mục.
                    </p>
                  ) : (
                    <div className="space-y-3 text-xs">
                      {dashboard.topic_mastery.map((tm) => {
                        const style = MASTERY_LABELS[tm.mastery_status] || MASTERY_LABELS.insufficient_data;
                        return (
                          <div key={tm.topic_id} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-slate-800">{tm.title}</span>
                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className="px-2 py-0.5 rounded-full font-semibold"
                                  style={{ background: style.bg, color: style.text }}
                                >
                                  {style.label}
                                </span>
                                <span className="tabular-nums font-bold text-slate-800">
                                  {tm.mastery_score !== null ? `${tm.mastery_score}%` : "—"}
                                </span>
                              </div>
                            </div>
                            <div className="w-full h-2 rounded-full bg-[#edf2fa] overflow-hidden">
                              <div
                                className="h-full rounded-full transition-all"
                                style={{
                                  width: `${tm.mastery_score ?? 6}%`,
                                  background: style.bar,
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </GlowCard>

                <div className="xl:col-span-5 space-y-4">
                  {dashboard.pending_plan_proposal && (
                    <GlowCard
                      className="p-5 border-purple-200"
                      style={{ background: "linear-gradient(145deg, #faf8ff 0%, #f3f0ff 100%)" }}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold text-purple-900">Gợi ý cập nhật lịch học</span>
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-purple-200 text-purple-900">
                          Chờ xác nhận
                        </span>
                      </div>
                      <p className="text-xs text-purple-950 leading-relaxed">
                        {dashboard.pending_plan_proposal.rationale_summary}
                      </p>
                      <button
                        onClick={() => setTab("planner")}
                        className="mt-3 w-full py-2 px-3 rounded-xl text-xs font-bold text-white bg-gradient-to-r from-purple-600 to-indigo-600"
                      >
                        Xem thay đổi
                      </button>
                    </GlowCard>
                  )}

                  <GlowCard className="p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-bold text-sm text-[#0d2357]">Buổi học sắp tới</h3>
                      <button
                        onClick={() => setTab("planner")}
                        className="text-xs font-semibold text-[#2557e5] hover:underline"
                      >
                        Xem tất cả
                      </button>
                    </div>
                    {dashboard.upcoming_tasks.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        Chưa có buổi học nào đang áp dụng. Vào mục Kế hoạch để xác nhận lịch ôn tập.
                      </p>
                    ) : (
                      <div className="space-y-2 text-xs">
                        {dashboard.upcoming_tasks.slice(0, 4).map((tk) => (
                          <div
                            key={tk.id}
                            className="p-3 rounded-xl bg-[#f8fafd] border border-[#e4ecf7] flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-800 truncate">{tk.title}</div>
                              <div className="text-slate-500 tabular-nums mt-0.5">
                                {new Date(tk.scheduled_start).toLocaleDateString("vi-VN")} • {tk.duration_minutes} phút
                              </div>
                            </div>
                            <button
                              onClick={() => handleToggleTask(tk)}
                              className={`px-2.5 py-1 rounded-full font-semibold shrink-0 ${
                                tk.status === "completed"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : "bg-blue-50 text-blue-700"
                              }`}
                            >
                              {tk.status === "completed" ? "Hoàn thành" : "Đánh dấu xong"}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </GlowCard>
                </div>
              </div>
            </div>
          )}

          {/* ==================== VIEW 2: SUBJECT PORTFOLIOS ==================== */}
          {tab === "portfolio" && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-extrabold text-[#0d2357]">Hồ sơ môn học</h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Theo dõi riêng tài liệu, mức độ nắm vững và lịch ôn tập cho từng môn học của bạn.
                  </p>
                </div>
                <div className="flex gap-2">
                  {(!profileData || profileData.subjects.length === 0) && (
                    <button
                      onClick={handleSeedDemo}
                      className="px-4 py-2 rounded-xl text-xs font-bold border border-[#e4ecf7] bg-white hover:bg-[#f4f7fc] text-[#0d2357]"
                    >
                      Tạo dữ liệu mẫu
                    </button>
                  )}
                  <button
                    onClick={() => setShowAddSubject((v) => !v)}
                    className="btn-aurora px-4 py-2 rounded-xl text-xs font-bold"
                  >
                    Thêm môn học
                  </button>
                </div>
              </div>

              {showAddSubject && (
                <GlowCard className="p-5">
                  <form onSubmit={handleCreateSubject} className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Tên môn học</label>
                      <input
                        required
                        value={newSubjName}
                        onChange={(e) => setNewSubjName(e.target.value)}
                        placeholder="Ví dụ: Kinh tế học vi mô"
                        className="w-full px-3 py-2 rounded-xl border border-[#e4ecf7] bg-[#f8fafd]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Mã môn (tùy chọn)</label>
                      <input
                        value={newSubjCode}
                        onChange={(e) => setNewSubjCode(e.target.value)}
                        placeholder="ECO201"
                        className="w-full px-3 py-2 rounded-xl border border-[#e4ecf7] bg-[#f8fafd]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Điểm mục tiêu (/10)</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="10"
                        value={newSubjTarget}
                        onChange={(e) => setNewSubjTarget(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#e4ecf7] bg-[#f8fafd]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Ngày thi</label>
                      <input
                        type="date"
                        value={newSubjExam}
                        onChange={(e) => setNewSubjExam(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#e4ecf7] bg-[#f8fafd]"
                      />
                    </div>
                    <div className="md:col-span-4 flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setShowAddSubject(false)}
                        className="px-4 py-2 rounded-xl border border-[#e4ecf7] text-slate-600 font-semibold"
                      >
                        Hủy
                      </button>
                      <button type="submit" className="btn-aurora px-5 py-2 rounded-xl font-bold">
                        Lưu môn học
                      </button>
                    </div>
                  </form>
                </GlowCard>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {profileData?.subjects.map((s) => (
                  <GlowCard
                    key={s.id}
                    onClick={() => handleSelectSubject(s.id)}
                    className={`p-5 cursor-pointer space-y-4 ${
                      s.id === activeSubjectId ? "ring-2 ring-[#2557e5]" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        {s.code && (
                          <span className="text-xs font-mono font-semibold px-2.5 py-0.5 rounded-lg bg-[#eef4ff] text-[#2557e5]">
                            {s.code}
                          </span>
                        )}
                        <h3 className="font-extrabold text-base text-[#0d2357] mt-2">{s.name}</h3>
                      </div>
                      {s.days_until_exam !== null && (
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                          Còn {s.days_until_exam} ngày
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="flex justify-between text-xs mb-1.5">
                        <span className="text-slate-500">Mức độ nắm vững</span>
                        <strong className="tabular-nums text-[#0d2357]">{s.overall_mastery_pct}%</strong>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-[#edf2fa] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-[#2557e5] to-indigo-500"
                          style={{ width: `${s.overall_mastery_pct}%` }}
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#e4ecf7] text-xs">
                      <div>
                        <span className="text-slate-400">Mục tiêu: </span>
                        <strong className="text-[#0d2357]">
                          {s.target_score ?? "—"}/{s.score_scale}
                        </strong>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-400">Tài liệu: </span>
                        <strong className="text-[#0d2357]">{s.materials_count} tệp</strong>
                      </div>
                    </div>
                  </GlowCard>
                ))}
              </div>
            </div>
          )}

          {/* ==================== VIEW 3: STUDY & PRACTICE ==================== */}
          {tab === "study" && activeSubject && (
            <div className="space-y-5">
              <div className="inline-flex p-1 rounded-2xl bg-white border border-[#e4ecf7] shadow-sm text-xs font-semibold">
                {[
                  { id: "docs", label: "Tài liệu & Tóm tắt" },
                  { id: "tutor", label: "Gia sư AI" },
                  { id: "quiz", label: "Kiểm tra nhanh" },
                ].map((st) => (
                  <button
                    key={st.id}
                    onClick={() => setStudySubtab(st.id as typeof studySubtab)}
                    className={`px-4 py-2 rounded-xl transition ${
                      studySubtab === st.id ? "bg-[#2557e5] text-white" : "text-slate-600 hover:text-[#0d2357]"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              {/* SUBTAB: DOCS */}
              {studySubtab === "docs" && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  <GlowCard className="lg:col-span-6 p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-sm text-[#0d2357]">Tài liệu môn {activeSubject.name}</h3>
                        <p className="text-xs text-slate-500">Hỗ trợ tệp PDF văn bản, tối đa 20 MB và 100 trang.</p>
                      </div>
                      <label className="btn-aurora px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 shrink-0">
                        <Upload className="w-3.5 h-3.5" />
                        Tải PDF
                        <input type="file" accept="application/pdf" className="hidden" onChange={handleUploadPdf} />
                      </label>
                    </div>

                    {materials.length === 0 ? (
                      <p className="text-xs text-slate-500 py-6 text-center">
                        Chưa có tài liệu nào cho môn này. Hãy tải giáo trình PDF để tạo tóm tắt và câu hỏi luyện tập.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#e4ecf7] text-xs">
                        {materials.map((m) => (
                          <div
                            key={m.id}
                            onClick={async () => {
                              const d = await apiRequest<MaterialDetail>(`/materials/${m.id}`);
                              setSelectedMaterial(d);
                            }}
                            className="py-3 flex items-center justify-between gap-3 cursor-pointer hover:bg-[#f8fafd] px-2 rounded-xl"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-800 truncate">{m.file_name}</div>
                              <div className="text-slate-500 mt-0.5">{m.page_count} trang</div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span
                                className={`px-2.5 py-1 rounded-full font-semibold ${
                                  m.processing_status === "ready"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : m.processing_status === "failed"
                                      ? "bg-red-50 text-red-700"
                                      : "bg-blue-50 text-blue-700"
                                }`}
                              >
                                {DOC_STATUS_LABELS[m.processing_status] || m.processing_status}
                              </span>
                              <button
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  handleDeleteMaterial(m.id);
                                }}
                                className="p-1.5 text-slate-400 hover:text-red-600"
                                title="Xóa tài liệu"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </GlowCard>

                  <GlowCard className="lg:col-span-6 p-5 space-y-3">
                    <h3 className="font-bold text-sm text-[#0d2357]">Tóm tắt chính</h3>
                    {!selectedMaterial?.summary ? (
                      <p className="text-xs text-slate-500">Chọn một tài liệu bên trái để xem tóm tắt theo chương.</p>
                    ) : (
                      <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
                        <p>{selectedMaterial.summary.overview}</p>
                        <div className="space-y-2.5">
                          {selectedMaterial.summary.structured_sections.map((sec, idx) => (
                            <div key={idx} className="p-3 rounded-xl bg-[#f8fafd] border border-[#e4ecf7] space-y-1">
                              <div className="flex items-center justify-between gap-2">
                                <strong className="text-[#0d2357]">{sec.heading}</strong>
                                {sec.page_numbers?.length > 0 && (
                                  <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-medium shrink-0">
                                    Trang {sec.page_numbers[0]}
                                  </span>
                                )}
                              </div>
                              {sec.key_points?.map((kp, i) => (
                                <p key={i} className="text-slate-600">
                                  {kp}
                                </p>
                              ))}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </GlowCard>
                </div>
              )}

              {/* SUBTAB: AI TUTOR */}
              {studySubtab === "tutor" && (
                <GlowCard className="p-5 max-w-4xl space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#e4ecf7]">
                    <div>
                      <h3 className="font-bold text-sm text-[#0d2357]">Gia sư AI • {activeSubject.name}</h3>
                      <p className="text-xs text-slate-500">
                        Ưu tiên trả lời theo tài liệu bạn đã tải lên (kèm số trang đối chiếu); với câu hỏi ngoài tài liệu,
                        Gia sư AI vẫn hỗ trợ bằng kiến thức tổng quát.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      {[
                        { id: "standard", label: "Cơ bản" },
                        { id: "simple", label: "Dễ hiểu" },
                        { id: "detailed", label: "Chi tiết" },
                        { id: "socratic", label: "Gợi mở tư duy" },
                      ].map((m) => (
                        <button
                          key={m.id}
                          onClick={() => setTutorMode(m.id as typeof tutorMode)}
                          className={`px-2.5 py-1 rounded-lg font-semibold transition ${
                            tutorMode === m.id ? "bg-[#eef4ff] text-[#2557e5]" : "bg-[#f4f7fc] text-slate-600"
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3 min-h-[220px] max-h-[420px] overflow-y-auto pr-1 text-xs">
                    {tutorMessages.length === 0 ? (
                      <p className="text-slate-500 py-8 text-center">
                        Đặt câu hỏi về bất kỳ khái niệm nào trong tài liệu môn {activeSubject.name}.
                      </p>
                    ) : (
                      tutorMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                        >
                          <div
                            className={`max-w-xl p-3.5 rounded-2xl space-y-2 leading-relaxed ${
                              msg.role === "user"
                                ? "btn-aurora rounded-tr-sm text-white"
                                : msg.insufficient_evidence
                                  ? "bg-amber-50 border border-amber-300 text-amber-950 rounded-tl-sm"
                                  : "bg-[#f8fafd] border border-[#e4ecf7] text-slate-700 rounded-tl-sm"
                            }`}
                          >
                            {msg.insufficient_evidence && (
                              <div className="inline-block px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 font-semibold">
                                Kiến thức tổng quát • Ngoài tài liệu đã tải lên
                              </div>
                            )}
                            <p>{msg.content}</p>
                            {msg.citations?.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {msg.citations.map((c, i) => (
                                  <span
                                    key={i}
                                    className="px-2 py-0.5 rounded-lg bg-[#eef4ff] text-[#2557e5] font-medium"
                                  >
                                    Tham khảo: {c.file_name}, trang {c.page_number}
                                  </span>
                                ))}
                              </div>
                            )}
                            {msg.suggested_action && (
                              <button
                                onClick={() => handleStartQuiz("mini_test")}
                                className="mt-1 px-3 py-1.5 rounded-lg bg-purple-600 text-white font-semibold"
                              >
                                {msg.suggested_action.label}
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={handleSendTutor} className="flex gap-2 pt-2 border-t border-[#e4ecf7]">
                    <input
                      value={tutorInput}
                      onChange={(e) => setTutorInput(e.target.value)}
                      placeholder="Đặt câu hỏi về khái niệm hoặc phần bài bạn chưa rõ..."
                      className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#e4ecf7] bg-[#f8fafd] focus:bg-white focus:border-[#2557e5] outline-none text-xs"
                    />
                    <button
                      type="submit"
                      className="btn-aurora px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Gửi
                    </button>
                  </form>
                </GlowCard>
              )}

              {/* SUBTAB: QUIZ */}
              {studySubtab === "quiz" && (
                <GlowCard className="p-6 max-w-3xl space-y-5">
                  {!activeAssessment && !attemptResult && (
                    <div className="text-center py-6 space-y-3">
                      <h3 className="text-base font-extrabold text-[#0d2357]">
                        Luyện tập theo tài liệu môn {activeSubject.name}
                      </h3>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        Câu hỏi được soạn trực tiếp từ tài liệu bạn đã tải lên và chấm điểm tự động theo đáp án chuẩn.
                      </p>
                      <div className="flex flex-wrap justify-center gap-3 pt-2">
                        <button
                          onClick={() => handleStartQuiz("diagnostic")}
                          className="btn-aurora px-5 py-2.5 rounded-xl text-xs font-bold"
                        >
                          Làm bài kiểm tra đầu vào (5 câu)
                        </button>
                        <button
                          onClick={() => handleStartQuiz("mini_test")}
                          className="px-5 py-2.5 rounded-xl text-xs font-bold border border-[#e4ecf7] bg-white hover:bg-[#f4f7fc] text-[#0d2357]"
                        >
                          Kiểm tra nhanh (5 câu)
                        </button>
                      </div>
                    </div>
                  )}

                  {activeAssessment && (
                    <div className="space-y-5">
                      <div className="flex items-center justify-between pb-3 border-b border-[#e4ecf7]">
                        <h3 className="font-bold text-sm text-[#0d2357]">{activeAssessment.title}</h3>
                        <span className="text-xs text-slate-500">Chấm điểm theo đáp án chuẩn</span>
                      </div>

                      {activeAssessment.questions.map((q) => (
                        <div key={q.id} className="space-y-2.5 pb-4 border-b border-[#e4ecf7] last:border-0">
                          <p className="text-sm font-semibold text-[#0d2357]">
                            Câu {q.order_index}. {q.question_text}
                          </p>
                          <div className="grid grid-cols-1 gap-2 text-xs">
                            {(["A", "B", "C", "D"] as const).map((opt) => {
                              const picked = answers[q.id] === opt;
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                                  className={`text-left p-3 rounded-xl border transition flex items-center gap-3 ${
                                    picked
                                      ? "border-2 border-[#2557e5] bg-[#eef4ff]"
                                      : "border-[#e4ecf7] bg-white hover:bg-[#f8fafd]"
                                  }`}
                                >
                                  <span className="w-6 h-6 rounded-lg bg-[#f1f5fa] font-bold text-[#0d2357] flex items-center justify-center shrink-0">
                                    {opt}
                                  </span>
                                  <span>{q.options[opt]}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}

                      <div className="flex justify-end">
                        <button onClick={handleSubmitQuiz} className="btn-aurora px-6 py-2.5 rounded-xl text-xs font-bold">
                          Nộp bài
                        </button>
                      </div>
                    </div>
                  )}

                  {attemptResult && (
                    <div className="space-y-4">
                      <div className="p-4 rounded-2xl bg-[#eef4ff] border border-blue-200 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="text-xs text-blue-800 font-semibold">Kết quả bài làm</div>
                          <div className="text-2xl font-extrabold text-[#0d2357] tabular-nums">
                            {attemptResult.scaled_score}/{activeSubject.score_scale} ({attemptResult.correct_count}/
                            {attemptResult.total_questions} câu đúng)
                          </div>
                        </div>
                        <button
                          onClick={() => handleStartQuiz("mini_test")}
                          className="btn-aurora px-4 py-2 rounded-xl text-xs font-bold"
                        >
                          Làm lượt mới
                        </button>
                      </div>

                      <div className="space-y-3 text-xs">
                        {attemptResult.question_results.map((qr) => (
                          <div
                            key={qr.question_id}
                            className={`p-4 rounded-xl border space-y-1.5 ${
                              qr.is_correct
                                ? "bg-emerald-50/70 border-emerald-200"
                                : "bg-red-50/70 border-red-200"
                            }`}
                          >
                            <div className="font-bold text-slate-900">
                              Câu {qr.order_index}. {qr.question_text}
                            </div>
                            <div className="font-semibold">
                              {qr.is_correct
                                ? `Chính xác (Đáp án ${qr.correct_option}).`
                                : `Chưa chính xác. Bạn chọn ${qr.selected_option || "bỏ trống"} • Đáp án đúng: ${qr.correct_option}.`}
                            </div>
                            <p className="text-slate-700">{qr.explanation}</p>
                            {qr.citation.page_number && (
                              <div className="text-[#2557e5] font-medium">
                                Tham khảo: {qr.citation.file_name}, trang {qr.citation.page_number}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </GlowCard>
              )}
            </div>
          )}

          {/* ==================== VIEW 4: PLANNER & PROGRESS ==================== */}
          {tab === "planner" && activeSubject && (
            <div className="space-y-5">
              {plansData.draft_proposal && (
                <GlowCard
                  className="p-5 border-purple-200 space-y-3"
                  style={{ background: "linear-gradient(135deg, #faf8ff 0%, #f3efff 100%)" }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-sm text-purple-950">Gợi ý điều chỉnh lịch học</div>
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-purple-200 text-purple-900 font-semibold">
                      Chờ bạn xác nhận
                    </span>
                  </div>
                  <p className="text-xs text-purple-950 leading-relaxed">
                    {plansData.draft_proposal.rationale_summary}
                  </p>
                  <p className="text-xs text-purple-800">
                    Lịch hiện tại sẽ không bị thay đổi cho đến khi bạn đồng ý áp dụng.
                  </p>
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      onClick={() => handlePlanDecision(plansData.draft_proposal!.id, true)}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700"
                    >
                      Áp dụng lịch mới
                    </button>
                    <button
                      onClick={() => handlePlanDecision(plansData.draft_proposal!.id, false)}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-slate-700 bg-white border border-slate-300"
                    >
                      Giữ lịch hiện tại
                    </button>
                  </div>
                </GlowCard>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <GlowCard className="lg:col-span-6 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-sm text-[#0d2357]">Lịch ôn tập • {activeSubject.name}</h3>
                    <div className="flex gap-2">
                      <button
                        onClick={handleGeneratePlan}
                        className="text-xs font-semibold px-3 py-1.5 rounded-xl bg-[#eef4ff] text-[#2557e5]"
                      >
                        Tạo gợi ý lịch mới
                      </button>
                      {plansData.active_plan && (
                        <a
                          href={getIcsDownloadUrl(plansData.active_plan.id)}
                          className="text-xs font-semibold px-3 py-1.5 rounded-xl border border-[#e4ecf7] text-[#0d2357] inline-flex items-center gap-1"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Tải tệp lịch (.ics)
                        </a>
                      )}
                    </div>
                  </div>

                  {!plansData.active_plan ? (
                    <p className="text-xs text-slate-500 py-4">
                      Chưa có lịch ôn tập đang áp dụng. Hãy bấm &ldquo;Áp dụng lịch mới&rdquo; ở khung gợi ý phía trên
                      hoặc bấm &ldquo;Tạo gợi ý lịch mới&rdquo;.
                    </p>
                  ) : (
                    <div className="space-y-2.5 text-xs">
                      {plansData.active_plan.tasks.map((tk) => (
                        <div
                          key={tk.id}
                          className="p-3.5 rounded-xl bg-[#f8fafd] border border-[#e4ecf7] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-800">{tk.title}</div>
                            <div className="text-slate-500 mt-0.5 tabular-nums">
                              {new Date(tk.scheduled_start).toLocaleString("vi-VN")} • {tk.duration_minutes} phút
                            </div>
                            {tk.priority_reason && (
                              <div className="text-slate-500 mt-1">{tk.priority_reason}</div>
                            )}
                          </div>
                          <button
                            onClick={() => handleToggleTask(tk)}
                            className={`px-3 py-1.5 rounded-full font-semibold shrink-0 inline-flex items-center gap-1 ${
                              tk.status === "completed"
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-white border border-[#e4ecf7] text-slate-700"
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {tk.status === "completed" ? "Hoàn thành" : "Xong"}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </GlowCard>

                <GlowCard className="lg:col-span-6 p-5 space-y-3.5">
                  <div>
                    <h3 className="font-bold text-sm text-[#0d2357]">Mức độ nắm vững theo chủ đề</h3>
                    <p className="text-xs text-slate-500">
                      Đánh giá được cập nhật qua nhiều lần luyện tập để phản ánh đúng mức độ hiểu bài.
                    </p>
                  </div>
                  <div className="space-y-2.5 text-xs">
                    {dashboard?.topic_mastery.map((tm) => {
                      const style = MASTERY_LABELS[tm.mastery_status] || MASTERY_LABELS.insufficient_data;
                      return (
                        <div
                          key={tm.topic_id}
                          className="p-3 rounded-xl bg-[#f8fafd] border border-[#e4ecf7] flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="font-bold text-slate-800">{tm.title}</div>
                            <div className="text-slate-500 mt-0.5">
                              {CONFIDENCE_LABELS[tm.confidence_level] || tm.confidence_level} • {tm.total_questions} câu
                              qua {tm.attempt_count} lần làm
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-extrabold tabular-nums" style={{ color: style.text }}>
                              {tm.mastery_score !== null ? `${tm.mastery_score}%` : "—"}
                            </div>
                            <span
                              className="inline-block mt-0.5 px-2 py-0.5 rounded-full font-semibold"
                              style={{ background: style.bg, color: style.text }}
                            >
                              {style.label}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </GlowCard>
              </div>
            </div>
          )}

          {tab === "graph" && activeSubject && (
            <KnowledgeGraphTab
              subjectId={activeSubject.id}
              subjectName={activeSubject.name}
              refreshSignal={studyosRefresh}
              onMutated={() => setStudyosRefresh((n) => n + 1)}
            />
          )}

          {tab === "exam_fsrs" && activeSubject && (
            <ExamDnaFlashcardsTab
              subjectId={activeSubject.id}
              subjectName={activeSubject.name}
              refreshSignal={studyosRefresh}
              onMutated={() => setStudyosRefresh((n) => n + 1)}
            />
          )}

          {tab === "journal" && activeSubject && (
            <JournalTab
              subjectId={activeSubject.id}
              subjectName={activeSubject.name}
              refreshSignal={studyosRefresh}
            />
          )}
        </main>
      </div>

      <RightFeatureDock activeTab={tab} onSelect={setTab} />

      {activeSubject && (
        <AgentOrbDrawer
          subjectId={activeSubject.id}
          subjectName={activeSubject.name}
          onMutated={() => setStudyosRefresh((n) => n + 1)}
        />
      )}
    </div>
  );
}
