"use client";

import Link from "next/link";
import { BookOpen, CalendarDays, CheckCircle2, FolderKanban, MessageSquareText, ArrowRight } from "lucide-react";
import { GlowCard } from "@/components/GlowCard";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#f4f7fc] text-slate-700">
      <header className="max-w-6xl mx-auto px-5 py-5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl btn-aurora flex items-center justify-center font-extrabold text-sm">
            LM
          </div>
          <div>
            <div className="font-extrabold text-base text-[#0d2357]">LearnMate AI</div>
            <div className="text-xs text-slate-500">Không gian học tập cá nhân</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/auth?mode=login"
            className="text-sm font-semibold text-[#0d2357] px-4 py-2 rounded-xl hover:bg-white transition"
          >
            Đăng nhập
          </Link>
          <Link
            href="/auth?mode=register"
            className="btn-aurora text-sm font-bold px-5 py-2.5 rounded-xl inline-flex items-center gap-1.5"
          >
            Bắt đầu miễn phí
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-5 pt-6 pb-16 space-y-12">
        <section
          className="aurora-hero p-8 md:p-12 text-white"
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            e.currentTarget.style.setProperty("--hx", `${((e.clientX - r.left) / r.width) * 100}%`);
            e.currentTarget.style.setProperty("--hy", `${((e.clientY - r.top) / r.height) * 100}%`);
          }}
        >
          <div className="aurora-blob aurora-blob-1" />
          <div className="aurora-blob aurora-blob-2" />
          <div className="aurora-blob aurora-blob-3" />

          <div className="relative z-10 max-w-2xl space-y-5">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-white/15 border border-white/20 text-xs font-medium">
              <span className="w-2 h-2 rounded-full bg-cyan-300" />
              <span>Dành cho sinh viên đại học</span>
            </div>
            <h1 className="text-3xl md:text-5xl font-extrabold tracking-tight leading-tight">
              Tổ chức tài liệu, luyện tập đúng trọng tâm và giữ nhịp ôn thi mỗi ngày
            </h1>
            <p className="text-sm md:text-base text-blue-100 leading-relaxed">
              LearnMate AI kết nối tài liệu môn học, bài kiểm tra theo chủ đề, Gia sư AI có số trang đối chiếu
              và lịch ôn tập theo khung giờ rảnh trong cùng một không gian gọn gàng.
            </p>
            <div className="pt-2 flex flex-wrap gap-3">
              <Link
                href="/auth?mode=register"
                className="bg-white text-[#0d2357] font-bold text-sm px-6 py-3 rounded-xl shadow-md hover:bg-blue-50 transition inline-flex items-center gap-2"
              >
                Tạo tài khoản ngay
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                href="/auth?mode=login"
                className="bg-white/15 hover:bg-white/25 text-white font-semibold text-sm px-6 py-3 rounded-xl border border-white/25 transition"
              >
                Vào không gian học
              </Link>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          <GlowCard className="p-6 space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-blue-50 text-[#2557e5] flex items-center justify-center">
              <FolderKanban className="w-5 h-5" />
            </div>
            <h2 className="font-bold text-base text-[#0d2357]">Hồ sơ từng môn học</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Quản lý tách biệt mục tiêu điểm, ngày thi, tài liệu và mức độ nắm vững cho từng môn học.
            </p>
          </GlowCard>

          <GlowCard className="p-6 space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-purple-50 text-purple-700 flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </div>
            <h2 className="font-bold text-base text-[#0d2357]">Tóm tắt &amp; Kiểm tra nhanh</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Tải giáo trình PDF để nhận tóm tắt theo chương, câu hỏi trắc nghiệm và giải thích kèm số trang.
            </p>
          </GlowCard>

          <GlowCard className="p-6 space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-cyan-50 text-cyan-700 flex items-center justify-center">
              <MessageSquareText className="w-5 h-5" />
            </div>
            <h2 className="font-bold text-base text-[#0d2357]">Gia sư AI theo tài liệu</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Giải đáp dễ hiểu hoặc gợi mở tư duy dựa trên tài liệu bạn tải lên, nói rõ khi tài liệu chưa đề cập.
            </p>
          </GlowCard>

          <GlowCard className="p-6 space-y-3">
            <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <CalendarDays className="w-5 h-5" />
            </div>
            <h2 className="font-bold text-base text-[#0d2357]">Lịch ôn tập linh hoạt</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Gợi ý lịch học bám sát khung giờ rảnh, luôn chờ bạn xác nhận trước khi áp dụng và hỗ trợ xuất .ics.
            </p>
          </GlowCard>
        </section>

        <footer className="border-t border-[#e4ecf7] pt-6 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
          <div className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            <span>Điểm mục tiêu giúp sắp xếp mức độ ưu tiên ôn tập, không phải cam kết kết quả thi.</span>
          </div>
          <span>LearnMate AI • Phiên bản MVP</span>
        </footer>
      </main>
    </div>
  );
}
