"use client";

import { FormEvent, useRef, useState } from "react";
import { CheckCircle2, Send, Sparkles, Wand2, X } from "lucide-react";
import { AgentOrbProposal, apiRequest, streamAgentOrb } from "@/lib/api";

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
}: {
  subjectId: string;
  subjectName: string;
  onMutated: () => void;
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
          className="fixed bottom-6 right-6 z-40 flex items-center gap-2.5 px-5 py-3.5 rounded-full bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 text-white shadow-xl shadow-indigo-600/30 hover:scale-105 transition cursor-pointer"
        >
          <Sparkles className="w-5 h-5" />
          <span className="font-semibold text-sm">Agent Orb</span>
        </button>
      )}

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/25 backdrop-blur-[2px]">
          <div className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col border-l border-slate-200">
            <div className="px-5 py-4 bg-gradient-to-r from-indigo-600 via-violet-600 to-fuchsia-600 text-white flex items-center justify-between">
              <div>
                <div className="font-bold text-sm flex items-center gap-2">
                  <Sparkles className="w-4 h-4" />
                  Agent Orb — {subjectName}
                </div>
                <div className="text-[11px] text-indigo-100">
                  Dual-Channel SSE • Đọc tài liệu & Nhật ký • HITL Proposals
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs text-slate-500">Model AI:</span>
              <select
                value={modelName}
                onChange={(e) => setModelName(e.target.value)}
                className="text-xs bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700"
              >
                <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Nhanh)</option>
                <option value="gemini-3.8-flash">Gemini 3.8 Flash (Suy luận sâu)</option>
              </select>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/50">
              {messages.length === 0 && !streaming && (
                <div className="py-6 space-y-3">
                  <p className="text-xs text-slate-500 text-center">
                    Hỏi bất kỳ điều gì về môn <strong>{subjectName}</strong>. Agent Orb có thể phân tích tài liệu, đối chiếu nhật ký và đề xuất hành động để bạn duyệt 1 chạm.
                  </p>
                  {QUICK_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      className="w-full text-left text-xs px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 text-slate-700 transition cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}

              {messages.map((m) => (
                <div key={m.id} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"} gap-2`}>
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      m.role === "user"
                        ? "bg-indigo-600 text-white rounded-br-sm"
                        : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm shadow-xs"
                    }`}
                  >
                    {m.content}
                    {m.model && (
                      <div className="mt-2 pt-1.5 border-t border-slate-100 text-[10px] text-slate-400">
                        {m.model}
                      </div>
                    )}
                  </div>

                  {/* HITL Proposal Card */}
                  {m.proposal && (
                    <div className="max-w-[88%] rounded-2xl border border-indigo-200 bg-indigo-50/70 p-3.5 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-900">
                        <Wand2 className="w-3.5 h-3.5 text-indigo-600" />
                        Đề xuất hành động (Duyệt để thực thi)
                      </div>
                      <div className="text-xs font-semibold text-slate-900">{m.proposal.title}</div>
                      <p className="text-[11px] text-slate-600">{m.proposal.description}</p>
                      {m.proposalApplied ? (
                        <div className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" />
                          {m.proposalApplied}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleApproveProposal(m.id, m.proposal!)}
                          className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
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
                    <div className="rounded-xl bg-indigo-50 border border-indigo-200/80 p-3 space-y-1">
                      {liveSteps.map((s, idx) => (
                        <div key={idx} className="flex items-center gap-2 text-xs text-indigo-900">
                          <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span>{s}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {streamingText && (
                    <div className="max-w-[88%] rounded-2xl bg-white border border-slate-200 px-4 py-3 text-sm text-slate-800 whitespace-pre-wrap">
                      {streamingText}
                      <span className="inline-block w-1.5 h-4 bg-indigo-500 ml-1 animate-pulse align-middle" />
                    </div>
                  )}
                </div>
              )}

              <div ref={bottomRef} />
            </div>

            <form onSubmit={handleSubmit} className="p-3.5 bg-white border-t border-slate-200 flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Hỏi Agent Orb hoặc yêu cầu tạo Flashcard / Exam DNA..."
                disabled={streaming}
                className="flex-1 px-4 py-2.5 rounded-xl bg-slate-100 text-sm focus:outline-none focus:bg-white border border-transparent focus:border-indigo-400"
              />
              <button
                type="submit"
                disabled={streaming || !input.trim()}
                className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white cursor-pointer"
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
