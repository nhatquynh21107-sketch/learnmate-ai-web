const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") || "http://localhost:8000/api/v1";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem("learnmate_token");
}

export function setToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) localStorage.setItem("learnmate_token", token);
  else localStorage.removeItem("learnmate_token");
}

export interface ApiEnvelope<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
    retryable: boolean;
    details?: Record<string, unknown>;
  };
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { idempotencyKey?: string } = {}
): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers || {});
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (options.idempotencyKey) headers.set("Idempotency-Key", options.idempotencyKey);
  if (!(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  } catch {
    throw new Error("Không thể kết nối tới máy chủ. Hệ thống có thể đang khởi động, vui lòng thử lại sau vài giây.");
  }

  const json = (await res.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!res.ok || !json.success) {
    throw new Error(json.error?.message || "Đã xảy ra lỗi. Vui lòng thử lại.");
  }
  return json.data as T;
}

export function getIcsDownloadUrl(planId: string): string {
  return `${API_BASE}/plans/${planId}/export.ics`;
}

export interface AgentOrbProposal {
  action: string;
  title: string;
  description: string;
  payload: Record<string, unknown>;
}

export async function streamAgentOrb(
  subjectId: string,
  message: string,
  modelName: string,
  callbacks: {
    onStep?: (step: { stage: string; label: string }) => void;
    onToken?: (chunk: string) => void;
    onProposal?: (proposal: AgentOrbProposal) => void;
    onDone?: (meta: { model: string; response_time_ms: number; has_proposal: boolean }) => void;
  }
) {
  const token = getToken();
  const res = await fetch(`${API_BASE}/studyos/agent-orb/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ subject_id: subjectId, message, model_name: modelName }),
  });
  if (!res.ok || !res.body) {
    throw new Error("Không thể kết nối luồng Agent Orb.");
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() || "";
    for (const block of blocks) {
      let eventType = "message";
      let dataLine = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) eventType = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLine += line.slice(5).trim();
      }
      if (!dataLine) continue;
      try {
        const parsed = JSON.parse(dataLine);
        if (eventType === "step") callbacks.onStep?.(parsed);
        else if (eventType === "token") callbacks.onToken?.(parsed.chunk || "");
        else if (eventType === "proposal") callbacks.onProposal?.(parsed);
        else if (eventType === "done") callbacks.onDone?.(parsed);
      } catch {
        // ignore partial chunk
      }
    }
  }
}
