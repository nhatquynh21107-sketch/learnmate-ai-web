"use client";

import { FormEvent, useRef, useState } from "react";
import { CheckCircle2, Send, Sparkles, Wand2, X } from "lucide-react";
import { AgentOrbProposal, apiRequest, streamAgentOrb } from "@/lib/api";
import { MarkdownContent } from "@/components/studyos/MarkdownContent";

interface OrbMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  model?: string;
  proposal?: AgentOrbProposal | null;
  proposalApplied?: string | null;
}

const QUICK_PROMPTS = [
  "Tóm tắt những phần tôi còn yếu nhất trong môn này",
  "Đề xuất tạo bộ Flashcard FSRS-6 cho các khái niệm trọng tâm",
  "Phân tích Exam DNA và chiến lược ôn thi đạt điểm A",
];

export function AgentOrbDrawer({
  subjectId,
  subjectName,
  onMutated,
  onNavigateTab,
}: {
  subjectId: string;
  subjectName: string;
  onMutated: () => void;
  onNavigateTab?: (tab: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<OrbMessage[]>([]);
  const [input, setInput] = useState("");
  const [modelName, setModelName] = useState("gemini-3.5-flash-lite");
  const [streaming, setStreaming] = useState(false);
  const [liveSteps, setLiveSteps] = useState<string[]>([]);
  const [streamingText, setStreamingText] = useState("");
  const bottomRef = useRef<HTMLDivElement | null>(null);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || streaming || !subjectId) return;
    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", content: trimmed }]);
    setInput("");
    setStreaming(true);
    setLiveSteps([]);
    setStreamingText("");

    let acc = "";
    let pendingProposal: AgentOrbProposal | null = null;

    try {
      await streamAgentOrb(subjectId, trimmed, modelName, {
        onStep: (s) => setLiveSteps((prev) => [...prev, s.label]),
        onToken: (chunk) => {
          acc += chunk;
          setStreamingText(acc);
          bottomRef.current?.scrollIntoView({ behavior: "smooth" });
        },
        onProposal: (p) => {
          pendingProposal = p;
        },
        onDone: (meta) => {
          setMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: "assistant",
              content: acc,
              model: meta.model,
              proposal: pendingProposal,
            },
          ]);
          setStreamingText("");
          setLiveSteps([]);
        },
      });
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          content: err instanceof Error ? err.message : "Đã xảy ra lỗi khi gọi Agent Orb.",
        },
      ]);
      setStreamingText("");
      setLiveSteps([]);
    } finally {
      setStreaming(false);
    }
  }

  async function handleApproveProposal(msgId: string, proposal: AgentOrbProposal) {
    const res = await apiRequest<{ message: string }>("/studyos/proposals/apply", {
      method: "POST",
      body: JSON.stringify({ action: proposal.action, payload: proposal.payload }),
    });
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, proposalApplied: res.message } : m))
    );
    onMutated();
    if (onNavigateTab) {
      if (proposal.action === "build_graph") onNavigateTab("graph");
      else if (proposal.action === "generate_flashcards" || proposal.action === "analyze_exam_dna") {
        onNavigateTab("exam_fsrs");
      }
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    sendMessage(input);
  }

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed bottom-6 right-6 z-40 flex items-center gap-2.5 px-5 py-3.5 rounded-full bg-gradient-to-br from-[#e6c87a] via-[#d2af5a] to-[#4a7c59] text-[#0e1510] shadow-2xl shadow-[#e6c87a]/25 hover:scale-105 transition cursor-pointer font-bold"
        >
          <Sparkles className="w-4 h-4" />
          <span className="text-sm">Agent Orb</span>
        </button>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-xs">
          <div className="w-full max-w-lg glass-panel h-full shadow-2xl flex flex-col border-l border-white/15">
            <div className="px-5 py-4 border-b border-white/10 bg-[#0d1510]/90 flex items-center justify-between">
              <div>
                <div className="font-bold text-sm text-stone-100 flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-[#e6c87a] to-[#b59142] text-[#111711] flex items-center justify-center">
                    <Sparkles className="w-3.5 h-3.5" />
                  </span>
                  Agent Orb — {subjectName}
                </div>
                <div className="text-[11px] text-stone-400 mt-0.5">
                  Dual-Channel SSE • RAG + Auto-Journal • HITL Proposals
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-100 hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 py-2.5 bg-black/25 border-b border-white/10 flex items-center justify-between">
              <span className="text-xs text-stone-400">Model Gemini:</span>
              <select
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                className="text-xs studyos-input rounded-lg px-2.5 py-1.5"
              >
                <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Nhanh)</option>
                <option value="gemini-3.8-flash">Gemini 3.8 Flash (Suy luận sâu)</option>
              </select>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {messages.length === 0 && !streaming && (
                <div className="py-6 space-y-3">
                  <p className="text-xs text-stone-400 text-center">
                    Hỏi bất kỳ điều gì về môn <strong className="text-[#e6c87a]">{subjectName}</strong>. Agent Orb tự động đối chiếu tài liệu, nhật ký học tập và đề xuất hành động để bạn duyệt 1 chạm.
                  </p>
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="w-full text-left text-xs px-3.5 py-2.5 rounded-2xl bg-white/5 border border-white/10 hover:border-[#e6c87a]/40 hover:bg-white/10 text-stone-200 transition cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}

              {messages.map((m) => (
                <div key={m.id} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"} gap-2`}>
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                      m.role === "user"
                        ? "bg-[#e6c87a] text-[#111711] font-medium rounded-br-sm whitespace-pre-wrap"
                        : "bg-white/5 border border-white/10 text-stone-100 rounded-bl-sm"
                    }`}
                  >
                    {m.role === "assistant" ? <MarkdownContent content={m.content} /> : m.content}
                    {m.model && (
                      <div className="mt-2 pt-1.5 border-t border-white/10 text-[10px] text-stone-400 font-mono">
                        {m.model}
                      </div>
                    )}
                  </div>

                  {m.proposal && (
                    <div className="max-w-[88%] rounded-2xl border border-[#e6c87a]/35 bg-[#e6c87a]/10 p-3.5 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-[#f8e7b8]">
                        <Wand2 className="w-3.5 h-3.5 text-[#e6c87a]" />
                        Đề xuất hành động (Duyệt để thực thi)
                      </div>
                      <div className="text-xs font-semibold text-stone-100">{m.proposal.title}</div>
                      <p className="text-[11px] text-stone-300">{m.proposal.description}</p>
                      {m.proposalApplied ? (
                        <div className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300">
                          <CheckCircle2 className="w-4 h-4" />
                          {m.proposalApplied}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleApproveProposal(m.id, m.proposal!)}
                          className="px-3.5 py-1.5 rounded-xl bg-[#e6c87a] hover:bg-[#f2d68a] text-[#111711] text-xs font-bold cursor-pointer"
                        >
                          Duyệt & Thực hiện ngay
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {streaming && (
                <div className="space-y-2">
                  {liveSteps.length > 0 && (
                    <div className="rounded-2xl bg-emerald-950/50 border border-emerald-500/25 p-3 space-y-1">
                      {liveSteps.map((s, idx) => (
                        <div key={idx} className="flex items-center gap-2 text-xs text-emerald-200">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#e6c87a] shrink-0" />
                          <span>{s}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {streamingText && (
                    <div className="max-w-[88%] rounded-2xl bg-white/5 border border-white/10 px-4 py-3 text-sm text-stone-100">
                      <MarkdownContent content={streamingText} />
                      <span className="inline-block w-1.5 h-4 bg-[#e6c87a] ml-1 animate-pulse align-middle" />
                    </div>
                  )}
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            <form onSubmit={handleSubmit} className="p-3.5 bg-[#0d1510]/90 border-t border-white/10 flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Hỏi Agent Orb hoặc yêu cầu tạo Flashcard / Exam DNA..."
                disabled={streaming}
                className="flex-1 px-4 py-2.5 rounded-xl studyos-input text-sm"
              />
              <button
                type="submit"
                disabled={streaming || !input.trim()}
                className="p-2.5 rounded-xl bg-[#e6c87a] hover:bg-[#f2d68a] disabled:opacity-40 text-[#111711] cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
