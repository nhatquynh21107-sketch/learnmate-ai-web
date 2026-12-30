"use client";

import React, { useRef } from "react";

interface GlowCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

export function GlowCard({ children, className = "", ...props }: GlowCardProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);

  function handleMouseMove(e: React.MouseEvent<HTMLDivElement>) {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    el.style.setProperty("--mx", `${x}px`);
    el.style.setProperty("--my", `${y}px`);
  }

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMouseMove}
      className={`glass-panel glass-panel-hover relative overflow-hidden rounded-3xl text-stone-100 ${className}`}
      style={{
        backgroundImage:
          "radial-gradient(280px circle at var(--mx, -200px) var(--my, -200px), rgba(230, 200, 122, 0.08), transparent 70%)",
      }}
      {...props}
    >
      {children}
    </div>
  );
}
