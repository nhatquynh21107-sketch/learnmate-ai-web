"use client";

import React from "react";
import katex from "katex";

function renderKatexHtml(tex: string, displayMode: boolean): string {
  const cleaned = tex
    .trim()
    // Repair any accidentally double-escaped LaTeX commands like \\frac -> \frac
    .replace(/\\\\([A-Za-z]+)/g, "\\$1");
  try {
    return katex.renderToString(cleaned, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    return cleaned;
  }
}

function normalizeMathDelimiters(raw: string): string {
  if (!raw) return "";
  return (
    raw
      // Repair control-char corrupted LaTeX commands if any slipped through from older DB rows
      .replace(/\x0c(?=[A-Za-z])/g, "\\f")
      .replace(/\x08(?=[A-Za-z])/g, "\\b")
      // Normalize \[ ... \] display math to $$ ... $$
      .replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner) => `\n$$\n${inner.trim()}\n$$\n`)
      // Normalize \( ... \) inline math to $ ... $
      .replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner) => `$${inner.trim()}$`)
  );
}

function renderInline(text: string): React.ReactNode[] {
  // Match inline math ($...$ without leading space after $ and not currency like $100),
  // bold (**...**), italic (*...*), inline code (`...`), citations ([Trang X], [Page X], [Slide X]),
  // and missing-source tags.
  const tokenRegex =
    /(\$\$[^$]+\$\$|\$(?!\s)(?:\\.|[^$\n])+?(?<!\s)\$|\*\*[^*]+\*\*|`[^`]+`|\[Trang [^\]]+\]|\[Page [^\]]+\]|\[Slide [^\]]+\]|\[không có trong nguồn\]|\[not in source\])/g;

  const parts = text.split(tokenRegex);
  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith("$$") && part.endsWith("$$") && part.length > 4) {
      const html = renderKatexHtml(part.slice(2, -2), true);
      return (
        <span
          key={idx}
          className="block my-2 py-2 px-3 rounded-xl bg-black/35 border border-white/10 overflow-x-auto text-center text-stone-100"
          dangerouslySetInnerHTML={{ __html: html }}
        />
      );
    }

    if (part.startsWith("$") && part.endsWith("$") && part.length > 2) {
      const inner = part.slice(1, -1);
      // Avoid treating plain currency amounts like "$50" or "$1,200" as LaTeX math
      const looksLikeCurrency = /^\d[\d,.\s]*(?:k|m|b|usd|vnd)?$/i.test(inner.trim());
      if (!looksLikeCurrency) {
        const html = renderKatexHtml(inner, false);
        return (
          <span
            key={idx}
            className="inline-block align-middle mx-0.5 text-[#fef3c7]"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      }
    }

    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-[#fff8e1]">
          {renderInline(part.slice(2, -2))}
        </strong>
      );
    }

    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-black/40 border border-white/10 text-[#e6c87a] text-[11px] font-mono"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    if (
      (part.startsWith("[Trang ") || part.startsWith("[Page ") || part.startsWith("[Slide ")) &&
      part.endsWith("]")
    ) {
      return (
        <span
          key={idx}
          className="ml-1 inline-block px-1.5 py-0.5 rounded-md bg-sky-500/20 text-sky-200 border border-sky-400/30 text-[10px] font-mono"
        >
          {part}
        </span>
      );
    }

    if (part === "[không có trong nguồn]" || part === "[not in source]") {
      return (
        <span
          key={idx}
          className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 text-[10px] font-semibold"
        >
          {part}
        </span>
      );
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function MarkdownContent({
  content,
  inline = false,
}: {
  content: string;
  inline?: boolean;
}) {
  const normalized = normalizeMathDelimiters(content || "");

  if (inline) {
    return <>{renderInline(normalized)}</>;
  }

  // Split out multi-line display math blocks ($$ ... $$) first so formulas spanning multiple lines stay intact
  const blocks = normalized.split(/(\$\$[\s\S]*?\$\$)/g);

  return (
    <div className="space-y-1.5 leading-relaxed">
      {blocks.map((block, bIdx) => {
        const trimmedBlock = block.trim();
        if (!trimmedBlock) return null;

        if (trimmedBlock.startsWith("$$") && trimmedBlock.endsWith("$$") && trimmedBlock.length > 4) {
          const html = renderKatexHtml(trimmedBlock.slice(2, -2), true);
          return (
            <div
              key={`math-${bIdx}`}
              className="my-2 py-2.5 px-3.5 rounded-2xl bg-black/40 border border-[#e6c87a]/25 overflow-x-auto text-center text-stone-100"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        const lines = block.split("\n");
        return (
          <React.Fragment key={`txt-${bIdx}`}>
            {lines.map((raw, idx) => {
              const line = raw.trim();
              if (!line) return <div key={idx} className="h-1" />;
              if (line.startsWith("### ")) {
                return (
                  <h4 key={idx} className="font-bold text-[#f8e7b8] text-[13px] pt-1.5">
                    {renderInline(line.slice(4))}
                  </h4>
                );
              }
              if (line.startsWith("## ")) {
                return (
                  <h3 key={idx} className="font-bold text-[#e6c87a] text-sm pt-1.5">
                    {renderInline(line.slice(3))}
                  </h3>
                );
              }
              if (line.startsWith("- ") || line.startsWith("* ")) {
                return (
                  <div key={idx} className="flex items-start gap-2 pl-1">
                    <span className="text-[#e6c87a] mt-0.5 shrink-0">•</span>
                    <span className="flex-1">{renderInline(line.slice(2))}</span>
                  </div>
                );
              }
              const numbered = line.match(/^(\d+\.)\s+(.*)$/);
              if (numbered) {
                return (
                  <div key={idx} className="flex items-start gap-2 pl-1">
                    <span className="text-[#e6c87a] font-mono font-bold shrink-0">{numbered[1]}</span>
                    <span className="flex-1">{renderInline(numbered[2])}</span>
                  </div>
                );
              }
              return <p key={idx}>{renderInline(line)}</p>;
            })}
          </React.Fragment>
        );
      })}
    </div>
  );
}
