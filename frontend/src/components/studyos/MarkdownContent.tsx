"use client";

import React from "react";

function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[Trang [^\]]+\]|\[Slide [^\]]+\]|\[không có trong nguồn\])/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-[#fff8e1]">
          {part.slice(2, -2)}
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
      (part.startsWith("[Trang ") || part.startsWith("[Slide ")) &&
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
    if (part === "[không có trong nguồn]") {
      return (
        <span
          key={idx}
          className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 text-[10px] font-semibold"
        >
          [không có trong nguồn]
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function MarkdownContent({ content }: { content: string }) {
  const lines = (content || "").split("\n");
  return (
    <div className="space-y-1.5 leading-relaxed">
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
    </div>
  );
}
