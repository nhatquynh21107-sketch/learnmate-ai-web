"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { CheckCircle2, Coffee, Headphones, Pause, Play, Plus, RotateCcw, Sparkles, Trash2, Youtube } from "lucide-react";

interface AmbientScene {
  id: string;
  label: string;
  emoji: string;
  desc: string;
  youtubeId: string;
}

const PRESET_SCENES: AmbientScene[] = [
  {
    id: "lofi-cafe",
    label: "Lofi Girl — Study Beats",
    emoji: "☕",
    desc: "Nhạc Lofi êm dịu kinh điển để tập trung đọc bài & làm đề",
    youtubeId: "jfKfPfyJRdk",
  },
  {
    id: "tokyo-rain",
    label: "Quán Cà Phê Mưa — Study With Me",
    emoji: "🌧️",
    desc: "Tiếng mưa nhẹ bên cửa sổ cùng nhịp Pomodoro thư giãn",
    youtubeId: "4xDzrJKXOOY",
  },
  {
    id: "night-library",
    label: "Thư Viện Đêm Yên Tĩnh",
    emoji: "📚",
    desc: "Không gian thư viện đại học ban đêm, tiếng lật trang dịu nhẹ",
    youtubeId: "5qap5aO4i9A",
  },
  {
    id: "cozy-cabin",
    label: "Rừng Mưa & Lửa Trại Ấm",
    emoji: "🌲",
    desc: "Tiếng củi nổ tách tách & mưa rừng giúp vào trạng thái Deep Work",
    youtubeId: "rUxyKA_-grg",
  },
];

const POMODORO_MODES = [
  { id: "focus25", label: "Pomodoro 25p", minutes: 25, emoji: "🍅" },
  { id: "deep50", label: "Deep Focus 50p", minutes: 50, emoji: "🔥" },
  { id: "short5", label: "Nghỉ ngắn 5p", minutes: 5, emoji: "🍵" },
  { id: "long15", label: "Nghỉ dài 15p", minutes: 15, emoji: "🌿" },
] as const;

function extractYoutubeId(input: string): string | null {
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const patterns = [
    /[?&]v=([a-zA-Z0-9_-]{11})/,
    /youtu\.be\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/embed\/([a-zA-Z0-9_-]{11})/,
    /youtube\.com\/live\/([a-zA-Z0-9_-]{11})/,
  ];
  for (const p of patterns) {
    const m = trimmed.match(p);
    if (m?.[1]) return m[1];
  }
  return null;
}

export function StudySpaceTab({ subjectName }: { subjectName?: string | null }) {
  const [modeId, setModeId] = useState<(typeof POMODORO_MODES)[number]["id"]>("focus25");
  const activeMode = POMODORO_MODES.find((m) => m.id === modeId) || POMODORO_MODES[0];
  const totalSeconds = activeMode.minutes * 60;

  const [secondsLeft, setSecondsLeft] = useState(totalSeconds);
  const [running, setRunning] = useState(false);
  const [completedSessions, setCompletedSessions] = useState(0);

  const [activeScene, setActiveScene] = useState<AmbientScene>(PRESET_SCENES[0]);
  const [customUrl, setCustomUrl] = useState("");
  const [customVideoId, setCustomVideoId] = useState<string | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);

  const [todos, setTodos] = useState<Array<{ id: string; text: string; done: boolean }>>([
    { id: "t1", text: `Đọc tóm tắt chương trọng tâm ${subjectName || "hôm nay"}`, done: false },
    { id: "t2", text: "Ôn 5 thẻ Flashcard FSRS-6 đến hạn", done: false },
    { id: "t3", text: "Làm 1 lượt luyện đề 5 câu", done: false },
  ]);
  const [newTodo, setNewTodo] = useState("");
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    setRunning(false);
    setSecondsLeft(activeMode.minutes * 60);
  }, [activeMode.minutes]);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          if (modeId === "focus25" || modeId === "deep50") {
            setCompletedSessions((c) => c + 1);
          }
          // Play soft Web Audio bell chime
          try {
            const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            if (Ctx) {
              const ctx = audioCtxRef.current || new Ctx();
              audioCtxRef.current = ctx;
              const osc = ctx.createOscillator();
              const gain = ctx.createGain();
              osc.type = "sine";
              osc.frequency.setValueAtTime(528, ctx.currentTime);
              gain.gain.setValueAtTime(0.15, ctx.currentTime);
              gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);
              osc.connect(gain);
              gain.connect(ctx.destination);
              osc.start();
              osc.stop(ctx.currentTime + 1.2);
            }
          } catch {
            // ignore audio restrictions
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [running, modeId]);

  const progress = Math.max(0, Math.min(1, (totalSeconds - secondsLeft) / Math.max(1, totalSeconds)));
  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  // Cute growth companion based on session progress
  const companion =
    progress < 0.25
      ? { emoji: "🌱", stage: "Đang gieo hạt tập trung..." }
      : progress < 0.6
      ? { emoji: "🌿", stage: "Cây nhỏ đang lớn đều!" }
      : progress < 0.99
      ? { emoji: "🌷", stage: "Sắp nở hoa rồi, cố lên!" }
      : { emoji: "🌸", stage: "Tuyệt vời! Hoa đã nở rộ!" };

  const circumference = 2 * Math.PI * 76;
  const strokeOffset = circumference * (1 - progress);
  const currentYoutubeId = customVideoId || activeScene.youtubeId;

  function handleLoadCustomYoutube(e: FormEvent) {
    e.preventDefault();
    const id = extractYoutubeId(customUrl);
    if (!id) {
      setUrlError("Link YouTube chưa hợp lệ. Hãy dán link dạng https://www.youtube.com/watch?v=... hoặc https://youtu.be/...");
      return;
    }
    setUrlError(null);
    setCustomVideoId(id);
  }

  function handleAddTodo(e: FormEvent) {
    e.preventDefault();
    if (!newTodo.trim()) return;
    setTodos((prev) => [...prev, { id: `td-${Date.now()}`, text: newTodo.trim(), done: false }]);
    setNewTodo("");
  }

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="glass-panel rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Headphones className="w-5 h-5 text-[#e6c87a]" />
            <h2 className="text-lg font-bold text-stone-100">
              Study Space — Phòng học Tập trung &amp; Study With Me
            </h2>
          </div>
          <p className="text-xs text-stone-400 mt-0.5">
            Kết hợp đồng hồ Pomodoro nuôi cây dễ thương, danh sách việc cần làm và video cảnh quan Study With Me trực tiếp từ YouTube.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="px-3 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 font-semibold">
            🍅 Đã hoàn thành hôm nay: {completedSessions} phiên
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Cute Pomodoro Timer + Mini Session To-do */}
        <div className="xl:col-span-5 space-y-5">
          <div className="glass-panel rounded-3xl p-6 flex flex-col items-center text-center space-y-5">
            {/* Mode Pills */}
            <div className="flex flex-wrap justify-center gap-1.5">
              {POMODORO_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModeId(m.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    modeId === m.id
                      ? "bg-[#e6c87a] text-[#111711]"
                      : "bg-white/6 text-stone-300 hover:bg-white/12 border border-white/10"
                  }`}
                >
                  {m.emoji} {m.label}
                </button>
              ))}
            </div>

            {/* Cute Circular Timer Ring */}
            <div className="relative w-48 h-48 flex items-center justify-center">
              <svg viewBox="0 0 180 180" className="w-full h-full -rotate-90">
                <circle cx="90" cy="90" r="76" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
                <circle
                  cx="90"
                  cy="90"
                  r="76"
                  fill="none"
                  stroke="#e6c87a"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeOffset}
                  className="transition-all duration-700"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <div className={`text-3xl mb-1 ${running ? "animate-bounce" : ""}`}>{companion.emoji}</div>
                <div className="text-3xl font-extrabold font-mono text-stone-100 tracking-wider">
                  {mins}:{secs}
                </div>
                <div className="text-[11px] text-[#f8e7b8] mt-1">{companion.stage}</div>
              </div>
            </div>

            {/* Controls */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setRunning((r) => !r)}
                className="btn-aurora px-6 py-2.5 rounded-2xl text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                {running ? "Tạm dừng" : "Bắt đầu tập trung"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRunning(false);
                  setSecondsLeft(activeMode.minutes * 60);
                }}
                title="Đặt lại đồng hồ"
                className="p-2.5 rounded-2xl bg-white/8 hover:bg-white/15 border border-white/15 text-stone-200 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mini Focus To-do List */}
          <div className="glass-panel rounded-3xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-sm text-stone-100 flex items-center gap-1.5">
                <Coffee className="w-4 h-4 text-[#e6c87a]" />
                Mục tiêu phiên học này
              </h3>
              <span className="text-xs text-stone-400 font-mono">
                {todos.filter((t) => t.done).length}/{todos.length} xong
              </span>
            </div>

            <div className="space-y-2">
              {todos.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-black/30 border border-white/10 text-xs"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setTodos((prev) => prev.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))
                    }
                    className="flex items-center gap-2 text-left flex-1 cursor-pointer"
                  >
                    <CheckCircle2 className={`w-4 h-4 shrink-0 ${t.done ? "text-emerald-400" : "text-stone-500"}`} />
                    <span className={t.done ? "line-through text-stone-400" : "text-stone-100"}>{t.text}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTodos((prev) => prev.filter((x) => x.id !== t.id))}
                    className="p-1 text-stone-500 hover:text-red-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <form onSubmit={handleAddTodo} className="flex gap-2">
              <input
                type="text"
                value={newTodo}
                onChange={(e) => setNewTodo(e.target.value)}
                placeholder="Thêm việc nhỏ cần hoàn thành..."
                className="flex-1 px-3 py-2 rounded-xl studyos-input text-xs"
              />
              <button type="submit" className="px-3 py-2 rounded-xl btn-aurora text-xs inline-flex items-center gap-1 cursor-pointer">
                <Plus className="w-3.5 h-3.5" />
                Thêm
              </button>
            </form>
          </div>
        </div>

        {/* Right: YouTube Study With Me Ambience Player + Scene Picker + Custom Link */}
        <div className="xl:col-span-7 space-y-4">
          <div className="glass-panel rounded-3xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Youtube className="w-5 h-5 text-red-400" />
                <h3 className="font-bold text-sm text-stone-100">
                  {customVideoId ? "Video YouTube Study With Me của bạn" : `${activeScene.emoji} ${activeScene.label}`}
                </h3>
              </div>
              <span className="text-[11px] text-stone-400">Phát trực tiếp từ YouTube</span>
            </div>

            {/* Responsive 16:9 YouTube Embed */}
            <div className="relative w-full aspect-video rounded-2xl overflow-hidden border border-white/15 bg-black">
              <iframe
                key={currentYoutubeId}
                src={`https://www.youtube.com/embed/${currentYoutubeId}?rel=0`}
                title="Study With Me YouTube Player"
                className="absolute inset-0 w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>

            {/* Scene Preset Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PRESET_SCENES.map((scene) => {
                const isSelected = !customVideoId && activeScene.id === scene.id;
                return (
                  <button
                    key={scene.id}
                    type="button"
                    onClick={() => {
                      setCustomVideoId(null);
                      setActiveScene(scene);
                    }}
                    className={`p-3 rounded-2xl border text-left transition cursor-pointer ${
                      isSelected
                        ? "bg-[#e6c87a]/18 border-[#e6c87a]/50 text-[#fff8e1]"
                        : "bg-white/5 border-white/10 hover:bg-white/10 text-stone-300"
                    }`}
                  >
                    <div className="text-lg">{scene.emoji}</div>
                    <div className="text-xs font-bold mt-1 line-clamp-1">{scene.label}</div>
                  </button>
                );
              })}
            </div>

            {/* Paste Custom YouTube Study With Me Link */}
            <form onSubmit={handleLoadCustomYoutube} className="pt-2 border-t border-white/10 space-y-2">
              <label className="text-xs text-stone-300 font-semibold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#e6c87a]" />
                Hoặc dán link video Study With Me / Nhạc tập trung YouTube yêu thích của bạn:
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="flex-1 px-3.5 py-2 rounded-xl studyos-input text-xs"
                />
                <button type="submit" className="px-4 py-2 rounded-xl btn-aurora text-xs cursor-pointer">
                  Phát ngay
                </button>
              </div>
              {urlError && <div className="text-xs text-red-300">{urlError}</div>}
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
