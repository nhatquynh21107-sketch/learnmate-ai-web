"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { apiRequest, setToken } from "@/lib/api";
import { GlowCard } from "@/components/GlowCard";

interface AuthResponse {
  access_token: string;
  user: { id: string; email: string; full_name: string };
}

function AuthFormInner() {
  const router = useRouter();
  const params = useSearchParams();
  const initialMode = params.get("mode") === "register" ? "register" : "login";

  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === "register" ? "/auth/register" : "/auth/login";
      const payload =
        mode === "register" ? { full_name: fullName, email, password } : { email, password };
      const data = await apiRequest<AuthResponse>(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setToken(data.access_token);
      router.push("/workspace");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể đăng nhập. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f4f7fc] flex flex-col items-center justify-center px-4 py-10">
      <Link href="/" className="flex items-center gap-2.5 mb-6">
        <div className="w-10 h-10 rounded-2xl btn-aurora flex items-center justify-center font-extrabold text-sm">
          LM
        </div>
        <span className="font-extrabold text-lg text-[#0d2357]">LearnMate AI</span>
      </Link>

      <GlowCard className="w-full max-w-md p-7 space-y-5">
        <div className="flex p-1 rounded-xl bg-[#f4f7fc] border border-[#e4ecf7] text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`flex-1 py-2 rounded-lg transition ${
              mode === "login" ? "bg-white text-[#0d2357] shadow-sm" : "text-slate-500"
            }`}
          >
            Đăng nhập
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`flex-1 py-2 rounded-lg transition ${
              mode === "register" ? "bg-white text-[#0d2357] shadow-sm" : "text-slate-500"
            }`}
          >
            Tạo tài khoản
          </button>
        </div>

        <div>
          <h1 className="text-xl font-extrabold text-[#0d2357]">
            {mode === "login" ? "Chào mừng bạn trở lại" : "Bắt đầu không gian học tập"}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {mode === "login"
              ? "Đăng nhập để tiếp tục lịch ôn tập và tài liệu môn học của bạn."
              : "Tạo tài khoản riêng để lưu trữ tài liệu, điểm luyện tập và kế hoạch học."}
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          {mode === "register" && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Họ và tên</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nguyễn Minh Anh"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#e4ecf7] bg-[#f8fafd] focus:bg-white focus:border-[#2557e5] outline-none text-sm"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="sinhvien@university.edu.vn"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#e4ecf7] bg-[#f8fafd] focus:bg-white focus:border-[#2557e5] outline-none text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Mật khẩu</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#e4ecf7] bg-[#f8fafd] focus:bg-white focus:border-[#2557e5] outline-none text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn-aurora w-full py-3 rounded-xl font-bold text-sm disabled:opacity-60"
          >
            {loading
              ? "Đang xử lý..."
              : mode === "login"
                ? "Đăng nhập"
                : "Tạo tài khoản"}
          </button>
        </form>
      </GlowCard>
    </div>
  );
}

export default function AuthPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#f4f7fc]" />}>
      <AuthFormInner />
    </Suspense>
  );
}
