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
  Eye,
  EyeOff,
  FileText,
  Flame,
  FolderKanban,
  GraduationCap,
  LayoutGrid,
  Loader2,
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
import { GpaFtu2Tab } from "@/components/studyos/GpaFtu2Tab";
import { MarkdownContent } from "@/components/studyos/MarkdownContent";
import { StudyFlowPlanner } from "@/components/studyos/StudyFlowPlanner";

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
    "dashboard" | "portfolio" | "study" | "graph" | "exam_fsrs" | "journal" | "gpa" | "planner"
  >("dashboard");
  const [studyosRefresh, setStudyosRefresh] = useState(0);
  const [uiLang, setUiLang] = useState<"vi" | "en">("vi");
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [sendingTutor, setSendingTutor] = useState(false);
  const [blurSummary, setBlurSummary] = useState(false);
  const [masteredSections, setMasteredSections] = useState<Record<string, boolean>>({});
  const [examQuestionCount, setExamQuestionCount] = useState(5);
  const [examMcqRatio, setExamMcqRatio] = useState(80);
  const [sampleExamName, setSampleExamName] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [selectedMaterialIds, setSelectedMaterialIds] = useState<string[]>([]);
  const [generatingPlan, setGeneratingPlan] = useState(false);

  function showToast(message: string) {
    setToastMsg(message);
    setTimeout(() => {
      setToastMsg((curr) => (curr === message ? null : curr));
    }, 2000);
  }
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

  async function handleDeleteSubject(e: React.MouseEvent, subjectId: string, subjectName: string) {
    e.stopPropagation();
    if (!window.confirm(`Bạn có chắc chắn muốn xóa môn "${subjectName}" khỏi hồ sơ không?`)) return;
    setBannerError(null);
    // Optimistically remove from UI immediately so "Không tìm thấy môn học" never flashes
    const remaining = (profileData?.subjects || []).filter((s) => s.id !== subjectId);
    const nextId = activeSubjectId === subjectId ? (remaining[0]?.id ?? null) : activeSubjectId;
    if (profileData) {
      setProfileData({ ...profileData, subjects: remaining });
    }
    setActiveSubjectId(nextId);
    if (!nextId) {
      setDashboard(null);
      setMaterials([]);
      setSelectedMaterial(null);
    }
    showToast(`Đã xóa môn học "${subjectName}"`);
    try {
      await apiRequest(`/subjects/${subjectId}`, { method: "DELETE" });
      if (nextId) {
        await loadSubjectDetails(nextId);
      }
    } catch {
      // ignore if already deleted
    }
  }

  async function handleUploadPdf(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0 || !activeSubjectId) return;
    setUploadingPdf(true);
    setBannerError(null);
    try {
      for (const file of files) {
        const formData = new FormData();
        formData.append("file", file);
        await apiRequest(`/subjects/${activeSubjectId}/materials`, {
          method: "POST",
          body: formData,
        });
      }
      showToast(
        files.length === 1
          ? `Đã tải xong "${files[0].name}"`
          : `Đã tải xong ${files.length} tài liệu PDF`
      );
      await refreshProfile(activeSubjectId);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Chưa xử lý được tệp này.");
    } finally {
      setUploadingPdf(false);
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
    setGeneratingQuiz(true);
    setBannerError(null);
    setAttemptResult(null);
    setAnswers({});
    try {
      const generated = await apiRequest<AssessmentDetail>("/assessments/generate", {
        method: "POST",
        body: JSON.stringify({
          subject_id: activeSubjectId,
          assessment_type: assessmentType,
          question_count: examQuestionCount,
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
      setGeneratingQuiz(false);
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
    if (!tutorInput.trim() || !activeSubjectId || sendingTutor) return;
    const question = tutorInput.trim();
    setTutorInput("");
    setSendingTutor(true);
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
      setSendingTutor(false);
    }
  }

  async function handleGeneratePlan() {
    if (!activeSubjectId) return;
    setGeneratingPlan(true);
    setBannerError(null);
    try {
      await apiRequest(`/subjects/${activeSubjectId}/plans/generate`, { method: "POST" });
      showToast("Đã tạo gợi ý lịch học mới!");
      await loadSubjectDetails(activeSubjectId);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : "Chưa thể tạo lịch học.");
    } finally {
      setGeneratingPlan(false);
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

      {/* SIDEBAR — Canderes Frosted Dark Glass (Collapsible on Desktop & Mobile) */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-40 h-screen shrink-0 glass-panel border-r border-white/10 flex flex-col justify-between transition-all duration-200 ${
          sidebarCollapsed ? "lg:w-0 lg:p-0 lg:overflow-hidden lg:border-0" : "w-64 p-4"
        } ${mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`}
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
              { id: "dashboard", label: uiLang === "en" ? "Overview" : "Tổng quan", icon: LayoutGrid },
              { id: "portfolio", label: uiLang === "en" ? "Subjects" : "Hồ sơ môn học", icon: FolderKanban },
              { id: "study", label: uiLang === "en" ? "Study & Practice" : "Học & Luyện tập", icon: BookOpen },
              { id: "graph", label: uiLang === "en" ? "Knowledge Graph" : "Đồ thị & Bài giảng", icon: Network },
              { id: "exam_fsrs", label: "Exam DNA & FSRS-6", icon: Dna },
              { id: "journal", label: uiLang === "en" ? "Learning Journal" : "Nhật ký học tập", icon: BookMarked },
              { id: "gpa", label: uiLang === "en" ? "GPA Tracker (FTU2)" : "Theo dõi GPA (FTU2)", icon: GraduationCap },
              { id: "planner", label: uiLang === "en" ? "Study Plan" : "Kế hoạch & Tiến độ", icon: CalendarDays },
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
                  <div
                    key={s.id}
                    onClick={() => handleSelectSubject(s.id)}
                    className={`group w-full flex items-center justify-between gap-1.5 px-3 py-2 rounded-xl transition cursor-pointer ${
                      s.id === activeSubjectId
                        ? "bg-[#e6c87a]/20 border border-[#e6c87a]/45 text-[#fff8e1] font-bold"
                        : "text-stone-300 hover:bg-white/10"
                    }`}
                  >
                    <span className="truncate">{s.name}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="tabular-nums font-bold text-[#e6c87a]">{s.overall_mastery_pct}%</span>
                      <button
                        type="button"
                        onClick={(ev) => handleDeleteSubject(ev, s.id, s.name)}
                        title="Xóa môn học"
                        className="opacity-50 group-hover:opacity-100 p-0.5 rounded hover:bg-red-500/25 hover:text-red-300 text-stone-400 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="pt-4 border-t border-white/10 space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[11px] text-stone-400">{uiLang === "en" ? "Language" : "Ngôn ngữ"}</span>
            <div className="inline-flex rounded-lg bg-black/45 border border-white/10 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setUiLang("vi")}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                  uiLang === "vi" ? "bg-[#e6c87a] text-[#111711]" : "text-stone-400"
                }`}
              >
                VI
              </button>
              <button
                type="button"
                onClick={() => setUiLang("en")}
                className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                  uiLang === "en" ? "bg-[#e6c87a] text-[#111711]" : "text-stone-400"
                }`}
              >
                EN
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-bold text-stone-100 truncate">{userName}</div>
              <div className="text-xs text-stone-400 truncate">{profileData?.user.email}</div>
            </div>
            <button
              onClick={handleLogout}
              title="Đăng xuất"
              className="p-2 rounded-xl text-stone-400 hover:bg-red-500/20 hover:text-red-300 transition cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 bg-[#0b120d]/90 backdrop-blur-xl border-b border-white/10 px-4 md:px-7 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 1024) setMobileMenuOpen(true);
                else setSidebarCollapsed((c) => !c);
              }}
              title="Thu gọn / Mở rộng thanh điều hướng"
              className="p-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/12 text-stone-100 transition cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold text-stone-100">
                  {tab === "dashboard" && (uiLang === "en" ? "Learning Overview" : "Tổng quan học tập")}
                  {tab === "portfolio" && (uiLang === "en" ? "Subject Portfolio" : "Hồ sơ môn học")}
                  {tab === "study" && (uiLang === "en" ? "Study & Practice" : "Học & Luyện tập")}
                  {tab === "graph" && (uiLang === "en" ? "Knowledge Graph & Lessons" : "Đồ thị & Bài giảng 3-in-1")}
                  {tab === "exam_fsrs" && "Exam DNA & Flashcards FSRS-6"}
                  {tab === "journal" && (uiLang === "en" ? "Learning Journal" : "Nhật ký học tập")}
                  {tab === "gpa" && (uiLang === "en" ? "GPA Tracker (FTU2)" : "Theo dõi GPA (FTU2)")}
                  {tab === "planner" && (uiLang === "en" ? "Study Plan & Progress" : "Kế hoạch & Tiến độ")}
                </h1>
                {activeSubject && (
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#e6c87a]/20 border border-[#e6c87a]/40 text-[#fff3cc]">
                    {activeSubject.name}
                  </span>
                )}
              </div>
              {activeSubject && (
                <p className="text-xs text-stone-300 mt-0.5">
                  Mục tiêu {activeSubject.target_score ?? "—"}/{activeSubject.score_scale}
                  {activeSubject.days_until_exam !== null &&
                    ` • Còn ${activeSubject.days_until_exam} ngày đến kỳ thi`}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setTab("portfolio");
              setShowAddSubject(true);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-2 rounded-xl border border-white/20 bg-white/10 hover:bg-white/15 text-stone-100 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm môn học
          </button>
        </header>

        <main className="p-4 md:p-7 space-y-5 flex-1 max-w-[1360px] w-full mx-auto">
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
          {!activeSubject && tab !== "portfolio" && tab !== "gpa" && (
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
                    onClick={async () => {
                      await handleSelectSubject(s.id);
                      setTab("study");
                    }}
                    className={`p-5 cursor-pointer space-y-4 ${
                      s.id === activeSubjectId ? "ring-2 ring-[#e6c87a]" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        {s.code && (
                          <span className="text-xs font-mono font-semibold px-2.5 py-0.5 rounded-lg bg-[#e6c87a]/15 text-[#fff3cc]">
                            {s.code}
                          </span>
                        )}
                        <h3 className="font-extrabold text-base text-stone-100 mt-2">{s.name}</h3>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {s.days_until_exam !== null && (
                          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white/10 text-stone-200">
                            Còn {s.days_until_exam} ngày
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(ev) => handleDeleteSubject(ev, s.id, s.name)}
                          title="Xóa môn học"
                          className="p-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/30 text-red-300 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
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

              {/* SUBTAB: DOCS (NOTEBOOKLM LAYOUT + COGNITIVE SUMMARY + INLINE CHAT) */}
              {studySubtab === "docs" && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  <GlowCard className="lg:col-span-4 p-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-sm text-stone-100">Nguồn tài liệu</h3>
                        <p className="text-xs text-stone-400">PDF tối đa 20 MB • 100 trang</p>
                      </div>
                      <label className="btn-aurora px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 shrink-0">
                        {uploadingPdf ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Upload className="w-3.5 h-3.5" />
                        )}
                        {uploadingPdf ? "Đang đọc..." : "Tải PDF"}
                        <input
                          type="file"
                          accept="application/pdf"
                          multiple
                          disabled={uploadingPdf}
                          className="hidden"
                          onChange={handleUploadPdf}
                        />
                      </label>
                    </div>

                    {materials.length === 0 ? (
                      <p className="text-xs text-stone-400 py-6 text-center">
                        Chưa có tài liệu nào cho môn này. Hãy tải giáo trình PDF để tạo tóm tắt trực quan và luyện tập.
                      </p>
                    ) : (
                      <div className="space-y-2 text-xs">
                        {materials.map((m) => {
                          const isSel = selectedMaterial?.id === m.id;
                          const isChecked =
                            selectedMaterialIds.length === 0 || selectedMaterialIds.includes(m.id);
                          return (
                            <div
                              key={m.id}
                              onClick={async () => {
                                const d = await apiRequest<MaterialDetail>(`/materials/${m.id}`);
                                setSelectedMaterial(d);
                              }}
                              className={`p-3 flex items-center justify-between gap-2 cursor-pointer rounded-2xl border transition ${
                                isSel
                                  ? "bg-[#e6c87a]/18 border-[#e6c87a]/45 text-[#fff8e1]"
                                  : "bg-white/5 border-white/10 hover:border-white/25 text-stone-200"
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onClick={(ev) => ev.stopPropagation()}
                                  onChange={(ev) => {
                                    const checked = ev.target.checked;
                                    setSelectedMaterialIds((prev) => {
                                      const base = prev.length === 0 ? materials.map((x) => x.id) : prev;
                                      return checked
                                        ? Array.from(new Set([...base, m.id]))
                                        : base.filter((id) => id !== m.id);
                                    });
                                  }}
                                  className="accent-[#e6c87a] shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="font-bold truncate">{m.file_name}</div>
                                  <div className="text-[11px] text-stone-400 mt-0.5">{m.page_count} trang</div>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/20 text-emerald-200">
                                  {DOC_STATUS_LABELS[m.processing_status] || m.processing_status}
                                </span>
                                <button
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    handleDeleteMaterial(m.id);
                                  }}
                                  className="p-1 text-stone-400 hover:text-red-300 cursor-pointer"
                                  title="Xóa tài liệu"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </GlowCard>

                  <div className="lg:col-span-8 space-y-5">
                    <GlowCard className={`p-5 space-y-4 ${blurSummary ? "blur-active" : ""}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-bold text-sm text-stone-100">Tóm tắt chính (Cognitive Summary)</h3>
                          <p className="text-xs text-stone-400">
                            Phân màu theo nhận thức • Bật Che từ khóa để tự kiểm tra chủ động
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setBlurSummary((b) => !b)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                            blurSummary
                              ? "bg-[#e6c87a] text-[#111711] border-[#e6c87a]"
                              : "bg-white/5 text-stone-200 border-white/15 hover:border-[#e6c87a]/45"
                          }`}
                        >
                          {blurSummary ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          {blurSummary ? "Che từ khóa: BẬT" : "Che từ khóa: TẮT"}
                        </button>
                      </div>

                      {!selectedMaterial?.summary ? (
                        <p className="text-xs text-stone-400 py-4">
                          Chọn một tài liệu bên trái để xem bản tóm tắt trực quan theo chương.
                        </p>
                      ) : (
                        <div className="space-y-3 text-xs leading-relaxed">
                          <div className="rounded-2xl bg-[#e6c87a]/12 border border-[#e6c87a]/35 p-3.5 text-stone-100">
                            <span className="font-bold text-[#fff3cc] mr-1.5">⚡ TL;DR:</span>
                            {selectedMaterial.summary.overview}
                          </div>

                          <div className="space-y-2.5">
                            {selectedMaterial.summary.structured_sections.map((sec, idx) => {
                              const palettes = [
                                { box: "bg-sky-500/10 border-sky-400/25", tag: "bg-sky-500/20 text-sky-200", label: "Khái niệm" },
                                { box: "bg-emerald-500/10 border-emerald-400/25", tag: "bg-emerald-500/20 text-emerald-200", label: "Quy trình / Ý chính" },
                                { box: "bg-amber-500/10 border-amber-400/25", tag: "bg-amber-500/20 text-amber-200", label: "Trọng tâm thi" },
                                { box: "bg-purple-500/10 border-purple-400/25", tag: "bg-purple-500/20 text-purple-200", label: "Phân loại / So sánh" },
                              ];
                              const p = palettes[idx % palettes.length];
                              const secKey = `${selectedMaterial.id}-${idx}`;
                              const isMastered = !!masteredSections[secKey];
                              return (
                                <div
                                  key={idx}
                                  className={`p-3.5 rounded-2xl border space-y-2 transition ${p.box} ${
                                    isMastered ? "ring-1 ring-emerald-400/50 opacity-85" : ""
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${p.tag}`}>
                                        {p.label}
                                      </span>
                                      <strong className="text-stone-100">{sec.heading}</strong>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      {sec.page_numbers?.length > 0 && (
                                        <span className="px-2 py-0.5 rounded-full bg-black/35 text-stone-300 font-mono text-[11px]">
                                          Trang {sec.page_numbers[0]}
                                        </span>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setMasteredSections((prev) => ({ ...prev, [secKey]: !prev[secKey] }))
                                        }
                                        className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                          isMastered
                                            ? "bg-emerald-500/25 border-emerald-400/50 text-emerald-200"
                                            : "bg-black/30 border-white/15 text-stone-300"
                                        }`}
                                      >
                                        {isMastered ? "☑ Đã thuộc" : "☐ Đã thuộc"}
                                      </button>
                                    </div>
                                  </div>
                                  <ul className="space-y-1.5 text-stone-200 pl-1">
                                    {sec.key_points?.map((kp, i) => (
                                      <li key={i} className="flex items-start gap-2">
                                        <span className="text-[#e6c87a] mt-0.5">•</span>
                                        <span
                                          className={blurSummary ? "blur-kw" : ""}
                                          onClick={(ev) => ev.currentTarget.classList.toggle("revealed")}
                                        >
                                          {kp}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                  <div className="flex items-center gap-2 pt-1">
                                    <button
                                      type="button"
                                      onClick={() => setTutorInput(`Giải thích dễ hiểu phần "${sec.heading}" kèm ví dụ thực tế nhé!`)}
                                      className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-stone-200 text-[11px] cursor-pointer"
                                    >
                                      💬 Hỏi Gia sư AI
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleStartQuiz("mini_test")}
                                      className="px-2.5 py-1 rounded-lg bg-[#e6c87a]/15 hover:bg-[#e6c87a]/25 text-[#fff3cc] text-[11px] cursor-pointer"
                                    >
                                      ⚡ Luyện câu hỏi phần này
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </GlowCard>

                    {/* INLINE NOTEBOOKLM CHAT DIRECTLY BELOW MAIN SUMMARY */}
                    <GlowCard className="p-4 space-y-3 border border-[#e6c87a]/25">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-7 h-7 rounded-lg btn-aurora flex items-center justify-center text-xs">AI</span>
                          <div>
                            <div className="text-xs font-bold text-stone-100">Hỏi nhanh tài liệu môn {activeSubject.name}</div>
                            <div className="text-[11px] text-stone-400">Hỏi trực tiếp ngay dưới tóm tắt giống NotebookLM</div>
                          </div>
                        </div>
                        <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10 text-[#e6c87a]">
                          {materials.length} nguồn
                        </span>
                      </div>

                      {tutorMessages.length > 0 && (
                        <div className="space-y-2 max-h-56 overflow-y-auto pr-1 text-xs">
                          {tutorMessages.slice(-4).map((msg) => (
                            <div
                              key={msg.id}
                              className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                            >
                              <div
                                className={`max-w-[88%] px-3.5 py-2.5 rounded-2xl leading-relaxed ${
                                  msg.role === "user"
                                    ? "bg-[#e6c87a] text-[#111711] font-medium rounded-br-sm"
                                    : "bg-white/5 border border-white/10 text-stone-200 rounded-bl-sm"
                                }`}
                              >
                                {msg.role === "assistant" ? <MarkdownContent content={msg.content} /> : msg.content}
                              </div>
                            </div>
                          ))}
                          {sendingTutor && (
                            <div className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-white/8 border border-white/10">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#e6c87a] typing-dot-1" />
                              <span className="w-1.5 h-1.5 rounded-full bg-[#e6c87a] typing-dot-2" />
                              <span className="w-1.5 h-1.5 rounded-full bg-[#e6c87a] typing-dot-3" />
                            </div>
                          )}
                        </div>
                      )}

                      {tutorMessages.length === 0 && sendingTutor && (
                        <div className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-white/8 border border-white/10">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#e6c87a] typing-dot-1" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#e6c87a] typing-dot-2" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#e6c87a] typing-dot-3" />
                        </div>
                      )}

                      <form onSubmit={handleSendTutor} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={tutorInput}
                          onChange={(e) => setTutorInput(e.target.value)}
                          placeholder={`Đặt câu hỏi về tài liệu môn ${activeSubject.name}...`}
                          disabled={sendingTutor}
                          className="flex-1 px-4 py-2.5 rounded-2xl studyos-input text-xs"
                        />
                        <button
                          type="submit"
                          disabled={sendingTutor || !tutorInput.trim()}
                          className="px-4 py-2.5 rounded-2xl btn-aurora text-xs inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Gửi
                        </button>
                      </form>
                    </GlowCard>

                    {/* NOTEBOOKLM STUDIO QUICK ACTIONS (MINDMAP / FLASHCARDS / EXAM DNA / QUIZ) */}
                    <GlowCard className="p-4 space-y-3">
                      <div className="text-xs font-bold text-stone-200">Studio Học tập nhanh (Liên kết trực tiếp từ tài liệu)</div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setTab("graph")}
                          className="p-3 rounded-2xl bg-sky-500/12 border border-sky-400/25 hover:border-sky-300 text-left space-y-1 cursor-pointer transition"
                        >
                          <Network className="w-4 h-4 text-sky-300" />
                          <div className="font-semibold text-sky-100">Mindmap &amp; Bài giảng</div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setTab("exam_fsrs")}
                          className="p-3 rounded-2xl bg-emerald-500/12 border border-emerald-400/25 hover:border-emerald-300 text-left space-y-1 cursor-pointer transition"
                        >
                          <Dna className="w-4 h-4 text-emerald-300" />
                          <div className="font-semibold text-emerald-100">Flashcards FSRS-6</div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setStudySubtab("quiz")}
                          className="p-3 rounded-2xl bg-amber-500/12 border border-amber-400/25 hover:border-amber-300 text-left space-y-1 cursor-pointer transition"
                        >
                          <Sparkles className="w-4 h-4 text-amber-300" />
                          <div className="font-semibold text-amber-100">Tạo đề kiểm tra</div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setTab("gpa")}
                          className="p-3 rounded-2xl bg-purple-500/12 border border-purple-400/25 hover:border-purple-300 text-left space-y-1 cursor-pointer transition"
                        >
                          <GraduationCap className="w-4 h-4 text-purple-300" />
                          <div className="font-semibold text-purple-100">Mô phỏng GPA</div>
                        </button>
                      </div>
                    </GlowCard>
                  </div>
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
                            {msg.role === "assistant" ? <MarkdownContent content={msg.content} /> : <p>{msg.content}</p>}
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
                    {sendingTutor && (
                      <div className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl bg-white/8 border border-white/10">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#e6c87a] typing-dot-1" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[#e6c87a] typing-dot-2" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[#e6c87a] typing-dot-3" />
                      </div>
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

              {/* SUBTAB: QUIZ (SMART EXAM CONFIGURATOR + SAMPLE EXAM + CONTEXTUAL SPINNER) */}
              {studySubtab === "quiz" && (
                <GlowCard className="p-6 max-w-3xl space-y-5">
                  {!activeAssessment && !attemptResult && (
                    <div className="space-y-5">
                      <div>
                        <h3 className="text-base font-extrabold text-stone-100">
                          Tạo đề &amp; Luyện tập thông minh — {activeSubject.name}
                        </h3>
                        <p className="text-xs text-stone-400 mt-0.5">
                          Tùy chỉnh số câu, tỷ lệ trắc nghiệm/tự luận hoặc tải đề thi mẫu (PDF/ảnh) để AI sinh đề bám sát cấu trúc đề trường.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div className="p-3 rounded-2xl bg-black/30 border border-white/10 space-y-1.5">
                          <label className="text-stone-400">Số lượng câu hỏi (3 – 15)</label>
                          <input
                            type="number"
                            min={3}
                            max={15}
                            value={examQuestionCount}
                            onChange={(e) => setExamQuestionCount(Math.max(3, Math.min(15, Number(e.target.value) || 5)))}
                            className="w-full px-3 py-1.5 rounded-xl studyos-input font-bold"
                          />
                        </div>
                        <div className="p-3 rounded-2xl bg-black/30 border border-white/10 space-y-1.5">
                          <div className="flex justify-between">
                            <span className="text-stone-400">Tỷ lệ Trắc nghiệm / Tự luận</span>
                            <span className="font-mono font-bold text-[#e6c87a]">{examMcqRatio}% / {100 - examMcqRatio}%</span>
                          </div>
                          <input
                            type="range"
                            min={20}
                            max={100}
                            step={10}
                            value={examMcqRatio}
                            onChange={(e) => setExamMcqRatio(Number(e.target.value))}
                            className="w-full accent-[#e6c87a]"
                          />
                        </div>
                      </div>

                      <div className="p-3.5 rounded-2xl border border-dashed border-[#e6c87a]/40 bg-[#e6c87a]/8 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-stone-300">
                          {sampleExamName ? `✓ Đã chọn đề mẫu: ${sampleExamName}` : "Tải file đề thi mẫu (PDF / Ảnh) để AI học cấu trúc đề"}
                        </span>
                        <label className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-stone-100 font-semibold cursor-pointer">
                          Chọn đề mẫu
                          <input
                            type="file"
                            accept="application/pdf,image/*"
                            className="hidden"
                            onChange={(e) => setSampleExamName(e.target.files?.[0]?.name || null)}
                          />
                        </label>
                      </div>

                      <div className="flex flex-wrap gap-3 pt-1">
                        <button
                          onClick={() => handleStartQuiz("diagnostic")}
                          disabled={generatingQuiz}
                          className="btn-aurora px-5 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                        >
                          {generatingQuiz && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          {generatingQuiz ? "Đang soạn đề..." : `Kiểm tra đầu vào (${examQuestionCount} câu)`}
                        </button>
                        <button
                          onClick={() => handleStartQuiz("mini_test")}
                          disabled={generatingQuiz}
                          className="px-5 py-2.5 rounded-xl text-xs font-bold border border-white/15 bg-white/5 hover:bg-white/10 text-stone-100 inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                        >
                          {generatingQuiz && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          Luyện tập nhanh ({examQuestionCount} câu)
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

          {/* ==================== VIEW 4: PLANNER & PROGRESS (STUDYFLOW WEEKLY GRID) ==================== */}
          {tab === "planner" && activeSubject && (
            <div className="space-y-5">
              {plansData.draft_proposal && (
                <GlowCard className="p-5 border border-[#e6c87a]/40 bg-[#e6c87a]/10 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-bold text-sm text-[#fff3cc]">Gợi ý điều chỉnh lịch học từ AI</div>
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#e6c87a]/20 text-[#fff3cc] font-semibold">
                      Chờ bạn xác nhận
                    </span>
                  </div>
                  <p className="text-xs text-stone-200 leading-relaxed">
                    {plansData.draft_proposal.rationale_summary}
                  </p>
                  <p className="text-xs text-stone-400">
                    Lịch hiện tại sẽ không bị thay đổi cho đến khi bạn đồng ý áp dụng.
                  </p>
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      onClick={() => handlePlanDecision(plansData.draft_proposal!.id, true)}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-[#09120c] bg-emerald-400 hover:bg-emerald-300 cursor-pointer"
                    >
                      Áp dụng lịch mới
                    </button>
                    <button
                      onClick={() => handlePlanDecision(plansData.draft_proposal!.id, false)}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-stone-200 bg-white/10 border border-white/15 cursor-pointer"
                    >
                      Giữ lịch hiện tại
                    </button>
                  </div>
                </GlowCard>
              )}

              <StudyFlowPlanner
                subjectName={activeSubject.name}
                daysUntilExam={activeSubject.days_until_exam}
                weakestTopicTitle={weakestTopic?.title}
                tasks={plansData.active_plan?.tasks || []}
                icsUrl={plansData.active_plan ? getIcsDownloadUrl(plansData.active_plan.id) : null}
                generating={generatingPlan}
                onGenerate={handleGeneratePlan}
                onToggleTask={handleToggleTask}
              />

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

          {tab === "gpa" && <GpaFtu2Tab />}
        </main>
      </div>

      <RightFeatureDock activeTab={tab} onSelect={setTab} />

      {activeSubject && (
        <AgentOrbDrawer
          subjectId={activeSubject.id}
          subjectName={activeSubject.name}
          onMutated={() => setStudyosRefresh((n) => n + 1)}
          onNavigateTab={(t) => setTab(t as typeof tab)}
        />
      )}

      {/* 2-Second Corner Toast Notification */}
      {toastMsg && (
        <div className="fixed top-5 right-5 z-50 px-4 py-2.5 rounded-2xl glass-panel border border-emerald-400/45 bg-[#0f1f16]/95 text-emerald-200 text-xs font-semibold shadow-2xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
